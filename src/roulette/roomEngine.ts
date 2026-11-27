import {
  ALL_BETS,
  clearBets,
  evaluateSpin,
  getTotalBetAmount,
  placeBet,
  rebetPrevious,
  undoLastBet,
  type BettingState,
} from './bets.ts';
import {
  INITIAL_BALANCE,
  MAX_DEFAULT_BALANCE,
  MAX_PLAYER_BALANCE,
  MIN_DEFAULT_BALANCE,
  getChipDenominations,
  isValidChipPreset,
} from './constants.ts';
import {
  FRIEND_SEATS,
  SEAT_BY_ID,
  isValidSeatId,
  type ActiveSpinInfo,
  type PlayerLastSettlement,
  type PlayerStats,
  type PublicPlayerState,
  type PublicRoomState,
  type RoomPhase,
  type RoomSettings,
  type RoundSummary,
  type RoundSummaryEntry,
  type SeatId,
} from './multiplayer.ts';

const MAX_ROUND_HISTORY = 20;

export interface AdminCredentialHash {
  salt: string;
  hash: string;
}

export interface StoredPlayerRecord {
  id: SeatId;
  bettingState: BettingState;
  lastSettlement: PlayerLastSettlement | null;
  stats: PlayerStats;
}

export interface PersistedRoomSnapshot {
  version: 1;
  roundId: number;
  recentNumbers: number[];
  players: Record<SeatId, StoredPlayerRecord>;
  lastRoundSummary: RoundSummary | null;
  roundHistory?: RoundSummary[];
  settings?: RoomSettings;
  adminCredential?: AdminCredentialHash | null;
}

export interface ServerRoomState {
  roundId: number;
  phase: RoomPhase;
  recentNumbers: number[];
  players: Record<SeatId, StoredPlayerRecord>;
  activeSpin: ActiveSpinInfo | null;
  lastRoundSummary: RoundSummary | null;
  roundHistory: RoundSummary[];
  readySeats: Set<SeatId>;
  settings: RoomSettings;
  adminCredential: AdminCredentialHash | null;
}

export function createDefaultRoomSettings(): RoomSettings {
  return {
    defaultBalance: INITIAL_BALANCE,
    chipPreset: 'standard',
    maxBetPerRound: 0,
    requireAllReady: true,
  };
}

function createEmptyStats(): PlayerStats {
  return {
    roundsPlayed: 0,
    roundsWon: 0,
    totalWagered: 0,
    totalReturned: 0,
    netProfit: 0,
    rechargeCount: 0,
    rechargeTotal: 0,
  };
}

function createDefaultPlayerRecord(
  id: SeatId,
  defaultBalance = INITIAL_BALANCE
): StoredPlayerRecord {
  return {
    id,
    bettingState: {
      balance: defaultBalance,
      bets: {},
      history: [],
      lastSpinBets: {},
    },
    lastSettlement: null,
    stats: createEmptyStats(),
  };
}

export function createInitialServerRoomState(): ServerRoomState {
  const settings = createDefaultRoomSettings();
  const players = {} as Record<SeatId, StoredPlayerRecord>;
  for (const seat of FRIEND_SEATS) {
    players[seat.id] = createDefaultPlayerRecord(seat.id, settings.defaultBalance);
  }
  return {
    roundId: 1,
    phase: 'betting',
    recentNumbers: [],
    players,
    activeSpin: null,
    lastRoundSummary: null,
    roundHistory: [],
    readySeats: new Set<SeatId>(),
    settings,
    adminCredential: null,
  };
}

function sanitizeStats(raw: unknown): PlayerStats {
  const empty = createEmptyStats();
  if (!raw || typeof raw !== 'object') return empty;
  const s = raw as Partial<PlayerStats>;
  const safeNonNeg = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  const totalWagered = safeNonNeg(s.totalWagered);
  const totalReturned = safeNonNeg(s.totalReturned);
  return {
    roundsPlayed: safeNonNeg(s.roundsPlayed),
    roundsWon: safeNonNeg(s.roundsWon),
    totalWagered,
    totalReturned,
    netProfit:
      typeof s.netProfit === 'number' && Number.isFinite(s.netProfit)
        ? Math.trunc(s.netProfit)
        : totalReturned - totalWagered,
    rechargeCount: safeNonNeg(s.rechargeCount),
    rechargeTotal: safeNonNeg(s.rechargeTotal),
  };
}

function sanitizeBetsRecord(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (ALL_BETS[k] && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      result[k] = Math.floor(v);
    }
  }
  return result;
}

function sanitizeRoomSettings(raw: unknown): RoomSettings {
  const defaults = createDefaultRoomSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const s = raw as Partial<RoomSettings>;
  const defaultBalance =
    typeof s.defaultBalance === 'number' &&
    Number.isFinite(s.defaultBalance) &&
    s.defaultBalance >= MIN_DEFAULT_BALANCE &&
    s.defaultBalance <= MAX_DEFAULT_BALANCE
      ? Math.floor(s.defaultBalance)
      : defaults.defaultBalance;
  const chipPreset = isValidChipPreset(s.chipPreset) ? s.chipPreset : defaults.chipPreset;
  const maxBetPerRound =
    typeof s.maxBetPerRound === 'number' &&
    Number.isFinite(s.maxBetPerRound) &&
    s.maxBetPerRound >= 0 &&
    s.maxBetPerRound <= MAX_DEFAULT_BALANCE
      ? Math.floor(s.maxBetPerRound)
      : defaults.maxBetPerRound;
  const requireAllReady =
    typeof s.requireAllReady === 'boolean' ? s.requireAllReady : defaults.requireAllReady;

  return {
    defaultBalance,
    chipPreset,
    maxBetPerRound,
    requireAllReady,
  };
}

function sanitizeAdminCredential(raw: unknown): AdminCredentialHash | null {
  if (!raw || typeof raw !== 'object') return null;
  const cred = raw as Partial<AdminCredentialHash>;
  if (
    typeof cred.salt === 'string' &&
    cred.salt.length >= 16 &&
    typeof cred.hash === 'string' &&
    cred.hash.length >= 32
  ) {
    return { salt: cred.salt, hash: cred.hash };
  }
  return null;
}

export function hydrateRoomFromSnapshot(raw: unknown): ServerRoomState {
  const base = createInitialServerRoomState();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Partial<PersistedRoomSnapshot>;

  base.settings = sanitizeRoomSettings(data.settings);
  base.adminCredential = sanitizeAdminCredential(data.adminCredential);

  if (typeof data.roundId === 'number' && Number.isInteger(data.roundId) && data.roundId >= 1) {
    base.roundId = data.roundId;
  }
  if (Array.isArray(data.recentNumbers)) {
    base.recentNumbers = data.recentNumbers
      .filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 36)
      .slice(0, 14);
  }
  if (data.lastRoundSummary && typeof data.lastRoundSummary === 'object') {
    base.lastRoundSummary = data.lastRoundSummary;
  }
  if (Array.isArray(data.roundHistory)) {
    base.roundHistory = data.roundHistory
      .filter(
        (r): r is RoundSummary =>
          Boolean(r) &&
          typeof r === 'object' &&
          typeof r.roundId === 'number' &&
          typeof r.winningNumber === 'number' &&
          Array.isArray(r.entries)
      )
      .slice(0, MAX_ROUND_HISTORY);
  } else if (base.lastRoundSummary) {
    base.roundHistory = [base.lastRoundSummary];
  }

  if (data.players && typeof data.players === 'object') {
    for (const seat of FRIEND_SEATS) {
      const saved = (data.players as Record<string, unknown>)[seat.id];
      if (!saved || typeof saved !== 'object') {
        base.players[seat.id] = createDefaultPlayerRecord(
          seat.id,
          base.settings.defaultBalance
        );
        continue;
      }
      const rec = saved as Partial<StoredPlayerRecord>;
      const bs = rec.bettingState;
      if (bs && typeof bs === 'object') {
        const balance =
          typeof bs.balance === 'number' && Number.isFinite(bs.balance) && bs.balance >= 0
            ? Math.floor(bs.balance)
            : base.settings.defaultBalance;
        const bets = sanitizeBetsRecord(bs.bets);
        const lastSpinBets = sanitizeBetsRecord(bs.lastSpinBets);
        const history = Array.isArray(bs.history)
          ? bs.history.filter(
              (h): h is { betId: string; amount: number } =>
                Boolean(h) &&
                typeof h === 'object' &&
                typeof h.betId === 'string' &&
                Boolean(ALL_BETS[h.betId]) &&
                typeof h.amount === 'number' &&
                Number.isFinite(h.amount) &&
                h.amount > 0
            )
          : [];
        base.players[seat.id] = {
          id: seat.id,
          bettingState: {
            balance,
            bets,
            history,
            lastSpinBets,
          },
          lastSettlement: rec.lastSettlement ?? null,
          stats: sanitizeStats(rec.stats),
        };
      }
    }
  }

  return base;
}

export function serializeRoomSnapshot(room: ServerRoomState): PersistedRoomSnapshot {
  return {
    version: 1,
    roundId: room.roundId,
    recentNumbers: room.recentNumbers,
    players: room.players,
    lastRoundSummary: room.lastRoundSummary,
    roundHistory: room.roundHistory,
    settings: room.settings,
    adminCredential: room.adminCredential,
  };
}

export function toPublicRoomState(
  room: ServerRoomState,
  onlineSeatIds: ReadonlySet<SeatId>
): PublicRoomState {
  let readyCount = 0;
  const players: PublicPlayerState[] = FRIEND_SEATS.map((seat) => {
    const rec = room.players[seat.id];
    const bs = rec.bettingState;
    const totalBet = getTotalBetAmount(bs.bets);
    const lastSpinTotal = getTotalBetAmount(bs.lastSpinBets);
    const online = onlineSeatIds.has(seat.id);
    const ready = online && room.readySeats.has(seat.id);
    if (ready) readyCount += 1;
    return {
      id: seat.id,
      name: seat.name,
      shortName: seat.shortName,
      color: seat.color,
      bgHex: seat.bgHex,
      textHex: seat.textHex,
      balance: bs.balance,
      bets: bs.bets,
      totalBet,
      online,
      canUndo: bs.history.length > 0,
      canRebet:
        lastSpinTotal > 0 &&
        bs.balance + totalBet >= lastSpinTotal &&
        (room.settings.maxBetPerRound === 0 || lastSpinTotal <= room.settings.maxBetPerRound),
      ready,
      lastSettlement: rec.lastSettlement,
      stats: rec.stats,
    };
  });

  const onlineCount = onlineSeatIds.size;
  const allOnlineReady =
    onlineCount > 0 && (!room.settings.requireAllReady || readyCount === onlineCount);

  return {
    roundId: room.roundId,
    phase: room.phase,
    recentNumbers: room.recentNumbers,
    players,
    activeSpin: room.activeSpin,
    lastRoundSummary: room.lastRoundSummary,
    roundHistory: room.roundHistory,
    readyCount,
    onlineCount,
    allOnlineReady,
    settings: { ...room.settings },
  };
}

export function applyRoomPlaceBet(
  room: ServerRoomState,
  seatId: SeatId,
  betId: string,
  chipValue: number
): boolean {
  if (room.phase !== 'betting') return false;
  if (!isValidSeatId(seatId) || !ALL_BETS[betId]) {
    return false;
  }
  const activeChips = getChipDenominations(room.settings.chipPreset);
  if (!activeChips.some((c) => c.value === chipValue)) {
    return false;
  }
  const rec = room.players[seatId];
  const currentTotalBet = getTotalBetAmount(rec.bettingState.bets);
  if (
    room.settings.maxBetPerRound > 0 &&
    currentTotalBet + chipValue > room.settings.maxBetPerRound
  ) {
    return false;
  }

  const next = placeBet(rec.bettingState, betId, chipValue);
  if (next === rec.bettingState) return false;
  rec.bettingState = next;
  room.readySeats.delete(seatId);
  return true;
}

export function applyRoomUndoBet(room: ServerRoomState, seatId: SeatId): boolean {
  if (room.phase !== 'betting' || !isValidSeatId(seatId)) return false;
  const rec = room.players[seatId];
  const next = undoLastBet(rec.bettingState);
  if (next === rec.bettingState) return false;
  rec.bettingState = next;
  room.readySeats.delete(seatId);
  return true;
}

export function applyRoomClearBets(room: ServerRoomState, seatId: SeatId): boolean {
  if (room.phase !== 'betting' || !isValidSeatId(seatId)) return false;
  const rec = room.players[seatId];
  const next = clearBets(rec.bettingState);
  if (next === rec.bettingState) return false;
  rec.bettingState = next;
  room.readySeats.delete(seatId);
  return true;
}

export function applyRoomRebet(room: ServerRoomState, seatId: SeatId): boolean {
  if (room.phase !== 'betting' || !isValidSeatId(seatId)) return false;
  const rec = room.players[seatId];
  const prevTotal = getTotalBetAmount(rec.bettingState.lastSpinBets);
  if (
    room.settings.maxBetPerRound > 0 &&
    prevTotal > room.settings.maxBetPerRound
  ) {
    return false;
  }
  const next = rebetPrevious(rec.bettingState);
  if (next === rec.bettingState) return false;
  rec.bettingState = next;
  room.readySeats.delete(seatId);
  return true;
}

export function toggleRoomReady(
  room: ServerRoomState,
  seatId: SeatId,
  ready: boolean,
  onlineSeatIds: ReadonlySet<SeatId>
): boolean {
  if (room.phase !== 'betting' || !isValidSeatId(seatId) || !onlineSeatIds.has(seatId)) {
    return false;
  }
  const had = room.readySeats.has(seatId);
  if (ready === had) return false;
  if (ready) {
    room.readySeats.add(seatId);
  } else {
    room.readySeats.delete(seatId);
  }
  return true;
}

export function pruneOfflineReadySeats(
  room: ServerRoomState,
  onlineSeatIds: ReadonlySet<SeatId>
): void {
  for (const seatId of room.readySeats) {
    if (!onlineSeatIds.has(seatId)) {
      room.readySeats.delete(seatId);
    }
  }
}

export function canStartRoomSpin(
  room: ServerRoomState,
  onlineSeatIds: ReadonlySet<SeatId>
): boolean {
  if (room.phase !== 'betting' || onlineSeatIds.size === 0) return false;
  if (!room.settings.requireAllReady) return true;
  for (const seatId of onlineSeatIds) {
    if (!room.readySeats.has(seatId)) return false;
  }
  return true;
}

export function applyRoomRecharge(room: ServerRoomState, seatId: SeatId): boolean {
  if (room.phase !== 'betting' || !isValidSeatId(seatId)) return false;
  const rec = room.players[seatId];
  const totalBet = getTotalBetAmount(rec.bettingState.bets);
  const minChip = getChipDenominations(room.settings.chipPreset)[0].value;
  if (rec.bettingState.balance + totalBet >= minChip) {
    return false;
  }
  const nextBalance = Math.max(0, room.settings.defaultBalance - totalBet);
  const added = Math.max(0, nextBalance - rec.bettingState.balance);
  rec.bettingState = {
    ...rec.bettingState,
    balance: nextBalance,
  };
  rec.stats = {
    ...rec.stats,
    rechargeCount: rec.stats.rechargeCount + 1,
    rechargeTotal: rec.stats.rechargeTotal + added,
  };
  return true;
}

export function applyAdminUpdateSettings(
  room: ServerRoomState,
  patch: Partial<RoomSettings>,
  options: { applyDefaultBalanceToAll?: boolean } = {}
): { ok: boolean; error?: string } {
  const nextSettings: RoomSettings = { ...room.settings };

  if (patch.defaultBalance !== undefined) {
    if (
      typeof patch.defaultBalance !== 'number' ||
      !Number.isFinite(patch.defaultBalance) ||
      patch.defaultBalance < MIN_DEFAULT_BALANCE ||
      patch.defaultBalance > MAX_DEFAULT_BALANCE
    ) {
      return {
        ok: false,
        error: `기본 판돈은 ${MIN_DEFAULT_BALANCE.toLocaleString('ko-KR')}원 ~ ${MAX_DEFAULT_BALANCE.toLocaleString('ko-KR')}원 사이여야 합니다.`,
      };
    }
    nextSettings.defaultBalance = Math.floor(patch.defaultBalance);
  }

  if (patch.chipPreset !== undefined) {
    if (!isValidChipPreset(patch.chipPreset)) {
      return { ok: false, error: '유효하지 않은 칩 단위입니다.' };
    }
    nextSettings.chipPreset = patch.chipPreset;
  }

  if (patch.maxBetPerRound !== undefined) {
    if (
      typeof patch.maxBetPerRound !== 'number' ||
      !Number.isFinite(patch.maxBetPerRound) ||
      patch.maxBetPerRound < 0 ||
      patch.maxBetPerRound > MAX_DEFAULT_BALANCE
    ) {
      return {
        ok: false,
        error: '판당 최대 배팅 한도는 0(무제한) 또는 1억원 이하이어야 합니다.',
      };
    }
    nextSettings.maxBetPerRound = Math.floor(patch.maxBetPerRound);
  }

  if (patch.requireAllReady !== undefined) {
    if (typeof patch.requireAllReady !== 'boolean') {
      return { ok: false, error: '레디 필수 옵션 값이 올바르지 않습니다.' };
    }
    nextSettings.requireAllReady = patch.requireAllReady;
  }

  if (options.applyDefaultBalanceToAll && room.phase !== 'betting') {
    return { ok: false, error: '스핀 진행 중에는 전체 판돈을 일괄 초기화할 수 없습니다.' };
  }

  room.settings = nextSettings;

  if (options.applyDefaultBalanceToAll) {
    for (const seat of FRIEND_SEATS) {
      const rec = room.players[seat.id];
      rec.bettingState = {
        ...rec.bettingState,
        balance: room.settings.defaultBalance,
        bets: {},
        history: [],
      };
    }
    room.readySeats.clear();
  }

  return { ok: true };
}

export function applyAdminSetPlayerBalance(
  room: ServerRoomState,
  seatId: SeatId,
  balance: number
): { ok: boolean; error?: string } {
  if (room.phase !== 'betting') {
    return { ok: false, error: '스핀 진행 중에는 보유 머니를 변경할 수 없습니다.' };
  }
  if (!isValidSeatId(seatId)) {
    return { ok: false, error: '유효하지 않은 플레이어입니다.' };
  }
  if (
    typeof balance !== 'number' ||
    !Number.isFinite(balance) ||
    balance < 0 ||
    balance > MAX_PLAYER_BALANCE
  ) {
    return {
      ok: false,
      error: `보유 머니는 0원 ~ ${MAX_PLAYER_BALANCE.toLocaleString('ko-KR')}원 사이여야 합니다.`,
    };
  }
  const rec = room.players[seatId];
  rec.bettingState = {
    ...rec.bettingState,
    balance: Math.floor(balance),
  };
  return { ok: true };
}

export function applyAdminAdjustPlayerBalance(
  room: ServerRoomState,
  seatId: SeatId,
  delta: number
): { ok: boolean; error?: string } {
  if (room.phase !== 'betting') {
    return { ok: false, error: '스핀 진행 중에는 보유 머니를 변경할 수 없습니다.' };
  }
  if (!isValidSeatId(seatId)) {
    return { ok: false, error: '유효하지 않은 플레이어입니다.' };
  }
  if (typeof delta !== 'number' || !Number.isFinite(delta)) {
    return { ok: false, error: '변경 금액이 올바르지 않습니다.' };
  }
  const rec = room.players[seatId];
  const next = Math.max(0, Math.min(MAX_PLAYER_BALANCE, Math.floor(rec.bettingState.balance + delta)));
  rec.bettingState = {
    ...rec.bettingState,
    balance: next,
  };
  return { ok: true };
}

export function applyAdminResetRoom(
  room: ServerRoomState,
  options: { resetStats: boolean }
): { ok: boolean; error?: string } {
  if (room.phase !== 'betting') {
    return { ok: false, error: '스핀 진행 중에는 방을 초기화할 수 없습니다.' };
  }
  for (const seat of FRIEND_SEATS) {
    const prev = room.players[seat.id];
    room.players[seat.id] = {
      id: seat.id,
      bettingState: {
        balance: room.settings.defaultBalance,
        bets: {},
        history: [],
        lastSpinBets: {},
      },
      lastSettlement: null,
      stats: options.resetStats ? createEmptyStats() : prev.stats,
    };
  }
  room.readySeats.clear();
  if (options.resetStats) {
    room.roundId = 1;
    room.recentNumbers = [];
    room.lastRoundSummary = null;
    room.roundHistory = [];
  }
  return { ok: true };
}

export function startRoomSpin(
  room: ServerRoomState,
  spin: ActiveSpinInfo
): boolean {
  if (room.phase !== 'betting') return false;
  room.phase = 'spinning';
  room.activeSpin = spin;
  room.readySeats.clear();
  return true;
}

export function settleRoomSpin(room: ServerRoomState): RoundSummary | null {
  if (room.phase !== 'spinning' || !room.activeSpin) return null;
  const { roundId, winningNumber } = room.activeSpin;
  const entries: RoundSummaryEntry[] = [];

  for (const seat of FRIEND_SEATS) {
    const rec = room.players[seat.id];
    const settlement = evaluateSpin(rec.bettingState.bets, winningNumber);
    const hasBets = settlement.totalStake > 0;

    rec.bettingState = {
      balance: rec.bettingState.balance + settlement.totalReturn,
      bets: {},
      history: [],
      lastSpinBets: hasBets ? { ...rec.bettingState.bets } : rec.bettingState.lastSpinBets,
    };

    rec.lastSettlement = {
      roundId,
      winningNumber,
      totalStake: settlement.totalStake,
      totalReturn: settlement.totalReturn,
      netProfit: settlement.netProfit,
      winningLabels: settlement.winningBets.map((b) => b.labelKo),
    };

    if (hasBets) {
      rec.stats = {
        ...rec.stats,
        roundsPlayed: rec.stats.roundsPlayed + 1,
        roundsWon: rec.stats.roundsWon + (settlement.totalReturn > 0 ? 1 : 0),
        totalWagered: rec.stats.totalWagered + settlement.totalStake,
        totalReturned: rec.stats.totalReturned + settlement.totalReturn,
        netProfit: rec.stats.netProfit + settlement.netProfit,
      };
      const info = SEAT_BY_ID[seat.id];
      entries.push({
        seatId: seat.id,
        name: info.name,
        color: info.color,
        totalStake: settlement.totalStake,
        totalReturn: settlement.totalReturn,
        netProfit: settlement.netProfit,
      });
    }
  }

  entries.sort((a, b) => b.netProfit - a.netProfit);

  const summary: RoundSummary = {
    roundId,
    winningNumber,
    settledAt: Date.now(),
    entries,
  };

  room.recentNumbers = [winningNumber, ...room.recentNumbers].slice(0, 14);
  room.lastRoundSummary = summary;
  room.roundHistory = [summary, ...room.roundHistory].slice(0, MAX_ROUND_HISTORY);
  room.activeSpin = null;
  room.phase = 'betting';
  room.roundId += 1;
  room.readySeats.clear();
  return summary;
}
