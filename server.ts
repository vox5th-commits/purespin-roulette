import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  isValidSeatId,
  type ClientToServerMessage,
  type SeatId,
  type ServerToClientMessage,
} from './src/roulette/multiplayer.ts';
import { RapierRouletteSimulation } from './src/roulette/rapierPhysics.ts';
import {
  createAdminSessionSecret,
  createAdminSessionToken,
  extractBearerToken,
  getAdminAuthStatus,
  hashAdminPassword,
  isValidAdminPasswordFormat,
  verifyAdminPasscode,
  verifyAdminSessionToken,
} from './src/roulette/adminAuth.ts';
import { getTotalBetAmount } from './src/roulette/bets.ts';
import {
  applyAdminAdjustPlayerBalance,
  applyAdminResetRoom,
  applyAdminSetPlayerBalance,
  applyAdminUpdateSettings,
  applyRoomClearBets,
  applyRoomPlaceBet,
  applyRoomRebet,
  applyRoomRecharge,
  applyRoomUndoBet,
  canStartRoomSpin,
  createInitialServerRoomState,
  hydrateRoomFromSnapshot,
  pruneOfflineReadySeats,
  serializeRoomSnapshot,
  settleRoomSpin,
  startRoomSpin,
  toggleRoomReady,
  toPublicRoomState,
  type ServerRoomState,
} from './src/roulette/roomEngine.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'roulette-state.json');

function loadPersistedRoom(): ServerRoomState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      return hydrateRoomFromSnapshot(JSON.parse(raw));
    }
  } catch (err) {
    console.warn('[roulette] Failed to read persisted room state, starting fresh:', err);
  }
  return createInitialServerRoomState();
}

function savePersistedRoom(room: ServerRoomState): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(serializeRoomSnapshot(room), null, 2), 'utf8');
    fs.renameSync(tmpFile, STATE_FILE);
  } catch (err) {
    console.error('[roulette] Failed to persist room state:', err);
  }
}

async function runAuthoritativeSpin(
  sim: RapierRouletteSimulation,
  seed: number,
  power: number,
  startWheelAngle: number
): Promise<{
  winningNumber: number;
  settledPocketIndex: number;
  durationMs: number;
}> {
  sim.launchSpin({ seed, power, startWheelAngle });
  const dt = 1 / 60;
  let elapsed = 0;
  while (sim.state.phase !== 'settled' && elapsed < 26) {
    sim.step(dt);
    elapsed += dt;
  }
  const winningNumber = sim.state.winningNumber ?? 0;
  const settledPocketIndex = sim.state.settledPocketIndex ?? 0;
  return {
    winningNumber,
    settledPocketIndex,
    durationMs: Math.round(elapsed * 1000),
  };
}

async function startServer() {
  const room = loadPersistedRoom();
  const sim = await RapierRouletteSimulation.create(1337);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 16 * 1024,
  });

  const socketSeatMap = new Map<WebSocket, SeatId>();
  const recentRequestIds = new Map<WebSocket, Set<string>>();
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  let isLaunchingSpin = false;

  const getOnlineSeatIds = (): Set<SeatId> => {
    const online = new Set<SeatId>();
    for (const [sock, seatId] of socketSeatMap.entries()) {
      if (sock.readyState === WebSocket.OPEN) {
        online.add(seatId);
      }
    }
    return online;
  };

  const sendToSocket = (ws: WebSocket, msg: ServerToClientMessage) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  };

  const broadcastState = () => {
    const payload = JSON.stringify({
      type: 'room:state',
      state: toPublicRoomState(room, getOnlineSeatIds()),
    } satisfies ServerToClientMessage);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      roundId: room.roundId,
      phase: room.phase,
      onlineCount: getOnlineSeatIds().size,
    });
  });

  app.get('/api/room', (_req, res) => {
    res.json(toPublicRoomState(room, getOnlineSeatIds()));
  });

  const adminSessionSecret = createAdminSessionSecret();
  const loginRateMap = new Map<string, { count: number; resetAt: number }>();

  const requireAdminAuth: express.RequestHandler = (req, res, next) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!verifyAdminSessionToken(token, adminSessionSecret)) {
      res.status(401).json({ error: '관리자 인증이 만료되었거나 유효하지 않습니다.' });
      return;
    }
    next();
  };

  app.get('/api/admin/status', (req, res) => {
    const status = getAdminAuthStatus(room);
    const token = extractBearerToken(req.headers.authorization);
    const authenticated = status.configured && verifyAdminSessionToken(token, adminSessionSecret);
    res.json({
      configured: status.configured,
      source: status.source,
      authenticated,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const status = getAdminAuthStatus(room);
    if (status.configured) {
      res.status(409).json({ error: '이미 관리자 비밀번호가 설정되어 있습니다.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!isValidAdminPasswordFormat(passcode)) {
      res.status(400).json({ error: '비밀번호는 4자 이상 64자 이하로 입력해 주세요.' });
      return;
    }
    room.adminCredential = hashAdminPassword(passcode);
    savePersistedRoom(room);
    const token = createAdminSessionToken(adminSessionSecret);
    res.json({ ok: true, token });
  });

  app.post('/api/admin/login', (req, res) => {
    const status = getAdminAuthStatus(room);
    if (!status.configured) {
      res.status(400).json({ error: '먼저 최초 관리자 비밀번호를 설정해 주세요.' });
      return;
    }

    const clientIp = req.ip || 'unknown';
    const now = Date.now();
    const entry = loginRateMap.get(clientIp);
    if (entry && entry.resetAt > now && entry.count >= 10) {
      res.status(429).json({ error: '로그인 시도가 너무 많습니다. 1분 후 다시 시도해 주세요.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!verifyAdminPasscode(passcode, room)) {
      if (!entry || entry.resetAt <= now) {
        loginRateMap.set(clientIp, { count: 1, resetAt: now + 60_000 });
      } else {
        entry.count += 1;
      }
      res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
      return;
    }

    loginRateMap.delete(clientIp);
    const token = createAdminSessionToken(adminSessionSecret);
    res.json({ ok: true, token });
  });

  app.get('/api/admin/state', requireAdminAuth, (_req, res) => {
    res.json({ room: toPublicRoomState(room, getOnlineSeatIds()) });
  });

  app.post('/api/admin/settings', requireAdminAuth, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = applyAdminUpdateSettings(
      room,
      {
        defaultBalance:
          typeof body.defaultBalance === 'number' ? body.defaultBalance : undefined,
        chipPreset: body.chipPreset as typeof room.settings.chipPreset | undefined,
        maxBetPerRound:
          typeof body.maxBetPerRound === 'number' ? body.maxBetPerRound : undefined,
        requireAllReady:
          typeof body.requireAllReady === 'boolean' ? body.requireAllReady : undefined,
      },
      { applyDefaultBalanceToAll: body.applyDefaultBalanceToAll === true }
    );

    if (!result.ok) {
      res.status(400).json({ error: result.error ?? '설정을 저장할 수 없습니다.' });
      return;
    }
    savePersistedRoom(room);
    broadcastState();
    res.json({ ok: true, room: toPublicRoomState(room, getOnlineSeatIds()) });
  });

  app.post('/api/admin/player-balance', requireAdminAuth, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidSeatId(body.seatId)) {
      res.status(400).json({ error: '유효하지 않은 플레이어입니다.' });
      return;
    }
    const mode = body.mode === 'add' ? 'add' : 'set';
    const amount = typeof body.amount === 'number' ? body.amount : NaN;
    const result =
      mode === 'add'
        ? applyAdminAdjustPlayerBalance(room, body.seatId, amount)
        : applyAdminSetPlayerBalance(room, body.seatId, amount);

    if (!result.ok) {
      res.status(400).json({ error: result.error ?? '금액을 변경할 수 없습니다.' });
      return;
    }
    savePersistedRoom(room);
    broadcastState();
    res.json({ ok: true, room: toPublicRoomState(room, getOnlineSeatIds()) });
  });

  app.post('/api/admin/kick-seat', requireAdminAuth, (req, res) => {
    const seatId = req.body?.seatId;
    if (!isValidSeatId(seatId)) {
      res.status(400).json({ error: '유효하지 않은 플레이어입니다.' });
      return;
    }
    for (const [sock, mappedSeatId] of socketSeatMap.entries()) {
      if (mappedSeatId === seatId) {
        socketSeatMap.delete(sock);
        sendToSocket(sock, { type: 'seat:left' });
      }
    }
    pruneOfflineReadySeats(room, getOnlineSeatIds());
    broadcastState();
    res.json({ ok: true, room: toPublicRoomState(room, getOnlineSeatIds()) });
  });

  app.post('/api/admin/reset-room', requireAdminAuth, (req, res) => {
    const resetStats = req.body?.resetStats === true;
    const result = applyAdminResetRoom(room, { resetStats });
    if (!result.ok) {
      res.status(400).json({ error: result.error ?? '초기화에 실패했습니다.' });
      return;
    }
    savePersistedRoom(room);
    broadcastState();
    res.json({ ok: true, room: toPublicRoomState(room, getOnlineSeatIds()) });
  });

  wss.on('connection', (ws) => {
    recentRequestIds.set(ws, new Set());
    let isAlive = true;
    ws.on('pong', () => {
      isAlive = true;
    });

    const pingInterval = setInterval(() => {
      if (!isAlive) {
        ws.terminate();
        return;
      }
      isAlive = false;
      ws.ping();
    }, 25_000);

    // Send immediate initial room snapshot
    sendToSocket(ws, {
      type: 'room:state',
      state: toPublicRoomState(room, getOnlineSeatIds()),
    });

    ws.on('message', async (rawData) => {
      let msg: ClientToServerMessage;
      try {
        const parsed = JSON.parse(rawData.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
          sendToSocket(ws, { type: 'error', message: '잘못된 요청 형식입니다.' });
          return;
        }
        msg = parsed as ClientToServerMessage;
      } catch {
        sendToSocket(ws, { type: 'error', message: 'JSON 파싱에 실패했습니다.' });
        return;
      }

      // Idempotency guard for duplicate client retries
      const reqId = 'requestId' in msg && typeof msg.requestId === 'string' ? msg.requestId : null;
      if (reqId) {
        const seen = recentRequestIds.get(ws);
        if (seen) {
          if (seen.has(reqId)) return;
          seen.add(reqId);
          if (seen.size > 100) {
            const first = seen.values().next().value;
            if (first !== undefined) seen.delete(first);
          }
        }
      }

      if (msg.type === 'seat:select') {
        if (!isValidSeatId(msg.seatId)) {
          sendToSocket(ws, { type: 'error', message: '유효하지 않은 플레이어입니다.' });
          return;
        }
        socketSeatMap.set(ws, msg.seatId);
        sendToSocket(ws, { type: 'seat:selected', seatId: msg.seatId });
        broadcastState();
        return;
      }

      if (msg.type === 'seat:leave') {
        if (socketSeatMap.delete(ws)) {
          pruneOfflineReadySeats(room, getOnlineSeatIds());
          sendToSocket(ws, { type: 'seat:left' });
          broadcastState();
        }
        return;
      }

      const seatId = socketSeatMap.get(ws);
      if (!seatId) {
        sendToSocket(ws, { type: 'error', message: '먼저 플레이어 이름을 선택해 주세요.' });
        return;
      }

      if (msg.type === 'bet:place') {
        if (typeof msg.betId !== 'string' || typeof msg.chipValue !== 'number') return;
        if (applyRoomPlaceBet(room, seatId, msg.betId, msg.chipValue)) {
          savePersistedRoom(room);
          broadcastState();
        } else if (
          room.phase === 'betting' &&
          room.settings.maxBetPerRound > 0 &&
          getTotalBetAmount(room.players[seatId].bettingState.bets) + msg.chipValue >
            room.settings.maxBetPerRound
        ) {
          sendToSocket(ws, {
            type: 'error',
            message: `판당 최대 배팅 한도(${room.settings.maxBetPerRound.toLocaleString('ko-KR')}원)를 초과했습니다.`,
          });
        }
        return;
      }

      if (msg.type === 'bet:undo') {
        if (applyRoomUndoBet(room, seatId)) {
          savePersistedRoom(room);
          broadcastState();
        }
        return;
      }

      if (msg.type === 'bet:clear') {
        if (applyRoomClearBets(room, seatId)) {
          savePersistedRoom(room);
          broadcastState();
        }
        return;
      }

      if (msg.type === 'bet:rebet') {
        if (applyRoomRebet(room, seatId)) {
          savePersistedRoom(room);
          broadcastState();
        }
        return;
      }

      if (msg.type === 'player:recharge') {
        if (applyRoomRecharge(room, seatId)) {
          savePersistedRoom(room);
          broadcastState();
        }
        return;
      }

      if (msg.type === 'player:ready') {
        if (typeof msg.ready !== 'boolean') return;
        if (toggleRoomReady(room, seatId, msg.ready, getOnlineSeatIds())) {
          broadcastState();
        }
        return;
      }

      if (msg.type === 'spin:start') {
        if (room.phase !== 'betting' || isLaunchingSpin) return;
        if (!canStartRoomSpin(room, getOnlineSeatIds())) {
          sendToSocket(ws, {
            type: 'error',
            message: '접속한 모든 친구가 레디해야 스핀을 시작할 수 있습니다.',
          });
          return;
        }
        isLaunchingSpin = true;
        try {
          const rawPower = typeof msg.power === 'number' && Number.isFinite(msg.power) ? msg.power : 0.55;
          const power = Math.min(1.0, Math.max(0.1, rawPower));
          const seed = crypto.randomInt(1, 0x7fffffff);
          const startWheelAngle = Number(((crypto.randomInt(0, 6283) / 1000)).toFixed(4));

          const outcome = await runAuthoritativeSpin(sim, seed, power, startWheelAngle);
          const startedAt = Date.now();

          const started = startRoomSpin(room, {
            roundId: room.roundId,
            seed,
            power,
            startWheelAngle,
            startedAt,
            durationMs: outcome.durationMs,
            winningNumber: outcome.winningNumber,
            settledPocketIndex: outcome.settledPocketIndex,
            triggeredBySeatId: seatId,
          });

          if (!started) return;
          broadcastState();

          if (settleTimer) clearTimeout(settleTimer);
          settleTimer = setTimeout(() => {
            settleTimer = null;
            settleRoomSpin(room);
            savePersistedRoom(room);
            broadcastState();
          }, outcome.durationMs + 120);
        } finally {
          isLaunchingSpin = false;
        }
      }
    });

    ws.on('close', () => {
      clearInterval(pingInterval);
      recentRequestIds.delete(ws);
      if (socketSeatMap.delete(ws)) {
        pruneOfflineReadySeats(room, getOnlineSeatIds());
        broadcastState();
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[roulette-server] Listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });
}

void startServer();
