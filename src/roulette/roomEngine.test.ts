import test from 'node:test';
import assert from 'node:assert/strict';
import { FRIEND_SEATS } from './multiplayer.ts';
import {
  createAdminSessionSecret,
  createAdminSessionToken,
  getAdminAuthStatus,
  hashAdminPassword,
  verifyAdminPasscode,
  verifyAdminSessionToken,
} from './adminAuth.ts';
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
} from './roomEngine.ts';

test('8 named friend seats initialize with 1,000,000 KRW each', () => {
  const room = createInitialServerRoomState();
  const names = FRIEND_SEATS.map((s) => s.name);
  assert.deepEqual(names, [
    '황경민',
    '오명탁',
    '이현호',
    '이광호',
    '박영선',
    '김춘동',
    '황병국',
    '최경호',
  ]);
  for (const seat of FRIEND_SEATS) {
    assert.equal(room.players[seat.id].bettingState.balance, 1_000_000);
  }
});

test('multiplayer room validates bets, updates all 8 players simultaneously, settles, and persists across snapshot hydration', () => {
  const room = createInitialServerRoomState();

  assert.equal(applyRoomPlaceBet(room, 'seat-0', 'straight-17', 10_000), true);
  assert.equal(applyRoomPlaceBet(room, 'seat-1', 'red', 50_000), true);
  assert.equal(applyRoomPlaceBet(room, 'seat-7', 'black', 100_000), true);

  // Reject invalid bet ID or invalid chip value
  assert.equal(applyRoomPlaceBet(room, 'seat-0', 'invalid-spot', 10_000), false);
  assert.equal(applyRoomPlaceBet(room, 'seat-0', 'straight-17', 12_345), false);

  assert.equal(room.players['seat-0'].bettingState.balance, 990_000);
  assert.equal(room.players['seat-1'].bettingState.balance, 950_000);
  assert.equal(room.players['seat-7'].bettingState.balance, 900_000);

  // Serialize & hydrate before spin (simulates refresh / server restart mid-betting)
  const midSnap = JSON.parse(JSON.stringify(serializeRoomSnapshot(room)));
  const restoredMid = hydrateRoomFromSnapshot(midSnap);
  assert.equal(restoredMid.players['seat-0'].bettingState.balance, 990_000);
  assert.equal(restoredMid.players['seat-0'].bettingState.bets['straight-17'], 10_000);

  // Start spin (17 is Black)
  const started = startRoomSpin(restoredMid, {
    roundId: restoredMid.roundId,
    seed: 12345,
    power: 0.65,
    startWheelAngle: 0.4,
    startedAt: 1000,
    durationMs: 8500,
    winningNumber: 17,
    settledPocketIndex: 13,
    triggeredBySeatId: 'seat-0',
  });
  assert.equal(started, true);
  // Bets are locked during spin
  assert.equal(applyRoomPlaceBet(restoredMid, 'seat-2', 'straight-0', 10_000), false);

  const summary = settleRoomSpin(restoredMid);
  assert.ok(summary !== null);
  assert.equal(summary.winningNumber, 17);
  // seat-0 won 36x 10,000 = 360,000 -> balance = 990,000 + 360,000 = 1,350,000
  assert.equal(restoredMid.players['seat-0'].bettingState.balance, 1_350_000);
  // seat-1 (red) lost -> stays 950,000
  assert.equal(restoredMid.players['seat-1'].bettingState.balance, 950_000);
  // seat-7 (black) won 2x 100,000 = 200,000 -> balance = 1,100,000
  assert.equal(restoredMid.players['seat-7'].bettingState.balance, 1_100_000);

  // Rebet on next round
  assert.equal(applyRoomRebet(restoredMid, 'seat-0'), true);
  assert.equal(restoredMid.players['seat-0'].bettingState.bets['straight-17'], 10_000);
  assert.equal(applyRoomUndoBet(restoredMid, 'seat-0'), true);
  assert.equal(restoredMid.players['seat-0'].bettingState.balance, 1_350_000);

  assert.equal(applyRoomPlaceBet(restoredMid, 'seat-2', 'straight-5', 100_000), true);
  assert.equal(applyRoomClearBets(restoredMid, 'seat-2'), true);
  assert.equal(restoredMid.players['seat-2'].bettingState.balance, 1_000_000);

  const pub = toPublicRoomState(restoredMid, new Set(['seat-0', 'seat-1']));
  assert.equal(pub.players[0].online, true);
  assert.equal(pub.players[2].online, false);
  assert.equal(pub.recentNumbers[0], 17);
  assert.equal(pub.players[0].stats.roundsPlayed, 1);
  assert.equal(pub.players[0].stats.roundsWon, 1);
  assert.equal(pub.players[0].stats.netProfit, 350_000);
  assert.equal(pub.players[1].stats.roundsPlayed, 1);
  assert.equal(pub.players[1].stats.roundsWon, 0);
  assert.equal(pub.players[1].stats.netProfit, -50_000);
  assert.equal(pub.roundHistory.length, 1);
  assert.equal(pub.roundHistory[0].winningNumber, 17);

  // Verify cumulative stats survive another serialize/hydrate round
  const postSnap = JSON.parse(JSON.stringify(serializeRoomSnapshot(restoredMid)));
  const restoredPost = hydrateRoomFromSnapshot(postSnap);
  assert.equal(restoredPost.players['seat-0'].stats.netProfit, 350_000);
  assert.equal(restoredPost.roundHistory.length, 1);
});

test('recharge restores busted player back to 1,000,000 KRW only when broke and records recharge stats', () => {
  const room = createInitialServerRoomState();
  assert.equal(applyRoomRecharge(room, 'seat-3'), false);
  room.players['seat-3'].bettingState.balance = 500;
  assert.equal(applyRoomRecharge(room, 'seat-3'), true);
  assert.equal(room.players['seat-3'].bettingState.balance, 1_000_000);
  assert.equal(room.players['seat-3'].stats.rechargeCount, 1);
  assert.equal(room.players['seat-3'].stats.rechargeTotal, 999_500);
});

test('all online players must press Ready before spin can start, bet edits auto-unready, and disconnect unblocks', () => {
  const room = createInitialServerRoomState();
  const online = new Set(['seat-0', 'seat-1'] as const);

  // Neither ready -> cannot spin
  assert.equal(canStartRoomSpin(room, online), false);

  // seat-0 ready -> still 1/2
  assert.equal(toggleRoomReady(room, 'seat-0', true, online), true);
  assert.equal(canStartRoomSpin(room, online), false);
  let pub = toPublicRoomState(room, online);
  assert.equal(pub.readyCount, 1);
  assert.equal(pub.onlineCount, 2);
  assert.equal(pub.allOnlineReady, false);

  // seat-1 ready -> 2/2 -> can spin
  assert.equal(toggleRoomReady(room, 'seat-1', true, online), true);
  assert.equal(canStartRoomSpin(room, online), true);
  pub = toPublicRoomState(room, online);
  assert.equal(pub.allOnlineReady, true);

  // seat-0 modifies a bet -> automatically clears seat-0 ready
  assert.equal(applyRoomPlaceBet(room, 'seat-0', 'red', 10_000), true);
  assert.equal(canStartRoomSpin(room, online), false);
  assert.equal(toPublicRoomState(room, online).players[0].ready, false);

  // If seat-0 disconnects while unready and seat-1 is still ready -> seat-1 can spin alone
  const afterLeave = new Set(['seat-1'] as const);
  pruneOfflineReadySeats(room, afterLeave);
  assert.equal(canStartRoomSpin(room, afterLeave), true);
});

test('admin settings control defaultBalance, chipPreset, maxBetPerRound, requireAllReady, player balances, and room reset', () => {
  const room = createInitialServerRoomState();

  // Invalid defaultBalance rejected
  assert.equal(applyAdminUpdateSettings(room, { defaultBalance: 500 }).ok, false);

  // Update settings to mini stake (100k default, 100~10k chips, max 20k/round, free spin) and apply to all
  const res = applyAdminUpdateSettings(
    room,
    {
      defaultBalance: 100_000,
      chipPreset: 'mini',
      maxBetPerRound: 20_000,
      requireAllReady: false,
    },
    { applyDefaultBalanceToAll: true }
  );
  assert.equal(res.ok, true);
  assert.equal(room.players['seat-0'].bettingState.balance, 100_000);

  // Mini chip (100) accepted, standard-only 50,000 chip rejected
  assert.equal(applyRoomPlaceBet(room, 'seat-0', 'red', 50_000), false);
  assert.equal(applyRoomPlaceBet(room, 'seat-0', 'red', 10_000), true);
  assert.equal(applyRoomPlaceBet(room, 'seat-0', 'black', 10_000), true);
  // Exceeds maxBetPerRound (20,000)
  assert.equal(applyRoomPlaceBet(room, 'seat-0', 'even', 1_000), false);

  // Free spin allowed without pressing Ready
  const online = new Set(['seat-0', 'seat-1'] as const);
  assert.equal(canStartRoomSpin(room, online), true);

  // Recharge uses new defaultBalance (100,000) and mini minChip (100)
  room.players['seat-4'].bettingState.balance = 50;
  assert.equal(applyRoomRecharge(room, 'seat-4'), true);
  assert.equal(room.players['seat-4'].bettingState.balance, 100_000);

  // Admin player balance adjustment & set
  assert.equal(applyAdminSetPlayerBalance(room, 'seat-1', 250_000).ok, true);
  assert.equal(room.players['seat-1'].bettingState.balance, 250_000);
  assert.equal(applyAdminAdjustPlayerBalance(room, 'seat-1', -50_000).ok, true);
  assert.equal(room.players['seat-1'].bettingState.balance, 200_000);

  // Reset room keeps/resets stats cleanly
  room.recentNumbers = [7, 17];
  room.roundId = 5;
  assert.equal(applyAdminResetRoom(room, { resetStats: true }).ok, true);
  assert.equal(room.roundId, 1);
  assert.deepEqual(room.recentNumbers, []);
  assert.equal(room.players['seat-1'].bettingState.balance, 100_000);

  // Settings survive snapshot hydration
  const snap = JSON.parse(JSON.stringify(serializeRoomSnapshot(room)));
  const restored = hydrateRoomFromSnapshot(snap);
  assert.equal(restored.settings.defaultBalance, 100_000);
  assert.equal(restored.settings.chipPreset, 'mini');
  assert.equal(restored.settings.maxBetPerRound, 20_000);
  assert.equal(restored.settings.requireAllReady, false);
});

test('admin auth supports first-run claim, scrypt verification, env override, and Bearer token verification without leaking hash', () => {
  const room = createInitialServerRoomState();
  assert.deepEqual(getAdminAuthStatus(room, ''), { configured: false, source: 'unconfigured' });

  // Claim first-run admin credential
  room.adminCredential = hashAdminPassword('casino777');
  assert.deepEqual(getAdminAuthStatus(room, ''), { configured: true, source: 'claimed' });
  assert.equal(verifyAdminPasscode('casino777', room, ''), true);
  assert.equal(verifyAdminPasscode('wrongpass', room, ''), false);

  // Env passcode overrides claimed credential
  assert.deepEqual(getAdminAuthStatus(room, 'envSecret!'), { configured: true, source: 'env' });
  assert.equal(verifyAdminPasscode('casino777', room, 'envSecret!'), false);
  assert.equal(verifyAdminPasscode('envSecret!', room, 'envSecret!'), true);

  // Public state never exposes adminCredential
  const pub = toPublicRoomState(room, new Set(['seat-0']));
  assert.equal('adminCredential' in pub, false);

  // Session token creation & verification
  const secret = createAdminSessionSecret();
  const token = createAdminSessionToken(secret, 60_000);
  assert.equal(verifyAdminSessionToken(token, secret), true);
  assert.equal(verifyAdminSessionToken(`${token}tampered`, secret), false);
  const expired = createAdminSessionToken(secret, -10);
  assert.equal(verifyAdminSessionToken(expired, secret), false);
});
