import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EUROPEAN_WHEEL_SEQUENCE,
  INITIAL_BALANCE,
  POCKET_COUNT,
  getPocketColor,
  formatKRW,
  formatCompactKRW,
} from './constants';
import {
  ALL_BETS,
  clearBets,
  decomposeChipStack,
  evaluateSpin,
  getTotalBetAmount,
  placeBet,
  rebetPrevious,
  settleBettingState,
  undoLastBet,
  type BettingState,
} from './bets';

test('authentic European wheel sequence has 37 unique numbers in exact Monte Carlo order', () => {
  assert.equal(EUROPEAN_WHEEL_SEQUENCE.length, POCKET_COUNT);
  assert.equal(EUROPEAN_WHEEL_SEQUENCE[0], 0);
  assert.equal(EUROPEAN_WHEEL_SEQUENCE[1], 32);
  assert.equal(EUROPEAN_WHEEL_SEQUENCE[36], 26);

  const unique = new Set(EUROPEAN_WHEEL_SEQUENCE);
  assert.equal(unique.size, 37);
  for (let n = 0; n <= 36; n++) {
    assert.ok(unique.has(n), `Missing pocket number ${n}`);
  }

  // Alternating red/black after green 0
  assert.equal(getPocketColor(0), 'green');
  let redCount = 0;
  let blackCount = 0;
  for (let i = 1; i < EUROPEAN_WHEEL_SEQUENCE.length; i++) {
    const color = getPocketColor(EUROPEAN_WHEEL_SEQUENCE[i]);
    if (color === 'red') redCount++;
    if (color === 'black') blackCount++;
    const prevColor = getPocketColor(EUROPEAN_WHEEL_SEQUENCE[i - 1]);
    assert.notEqual(
      color,
      prevColor,
      `Adjacent pockets ${EUROPEAN_WHEEL_SEQUENCE[i - 1]} and ${EUROPEAN_WHEEL_SEQUENCE[i]} should not share color`
    );
  }
  assert.equal(redCount, 18);
  assert.equal(blackCount, 18);
});

test('all inside and outside bet payouts compute exact European roulette returns', () => {
  // Straight up (35:1)
  const straightWin = evaluateSpin({ 'straight-17': 10_000 }, 17);
  assert.equal(straightWin.totalStake, 10_000);
  assert.equal(straightWin.totalReturn, 360_000);
  assert.equal(straightWin.netProfit, 350_000);

  // Split (17:1)
  const splitWin = evaluateSpin({ 'split-17-20': 10_000 }, 20);
  assert.equal(splitWin.totalReturn, 180_000);
  assert.equal(splitWin.netProfit, 170_000);

  // Street (11:1)
  const streetWin = evaluateSpin({ 'street-1-3': 5_000 }, 2);
  assert.equal(streetWin.totalReturn, 60_000);
  assert.equal(streetWin.netProfit, 55_000);

  // Corner (8:1)
  const cornerWin = evaluateSpin({ 'corner-1-2-4-5': 10_000 }, 5);
  assert.equal(cornerWin.totalReturn, 90_000);
  assert.equal(cornerWin.netProfit, 80_000);

  // Six-line (5:1)
  const sixlineWin = evaluateSpin({ 'sixline-1-6': 10_000 }, 6);
  assert.equal(sixlineWin.totalReturn, 60_000);
  assert.equal(sixlineWin.netProfit, 50_000);

  // Dozen & Column (2:1)
  const dozenWin = evaluateSpin({ 'dozen-2': 50_000, 'col-2': 50_000 }, 17);
  assert.equal(dozenWin.totalReturn, 300_000);
  assert.equal(dozenWin.netProfit, 200_000);

  // Outside even-money bets (1:1)
  const outsideWin = evaluateSpin(
    { red: 10_000, odd: 10_000, low: 10_000, black: 10_000 },
    7
  );
  // 7 is Red, Odd, Low (1-18) -> 3 wins (20k each = 60k), 1 loss (black)
  assert.equal(outsideWin.totalStake, 40_000);
  assert.equal(outsideWin.totalReturn, 60_000);
  assert.equal(outsideWin.netProfit, 20_000);
});

test('zero (0) loses all outside bets and wins inside bets containing 0', () => {
  const zeroResult = evaluateSpin(
    {
      'straight-0': 10_000,
      'split-0-2': 10_000,
      red: 50_000,
      black: 50_000,
      even: 50_000,
      odd: 50_000,
      low: 50_000,
      high: 50_000,
      'dozen-1': 50_000,
      'col-1': 50_000,
    },
    0
  );
  // Only straight-0 (360k) and split-0-2 (180k) win -> 540k return on 420k stake
  assert.equal(zeroResult.totalStake, 420_000);
  assert.equal(zeroResult.totalReturn, 540_000);
  assert.equal(zeroResult.winningBets.length, 2);
});

test('betting state place, undo, clear, settle, and rebet work cleanly', () => {
  let state: BettingState = {
    balance: INITIAL_BALANCE,
    bets: {},
    history: [],
    lastSpinBets: {},
  };

  state = placeBet(state, 'straight-17', 50_000);
  state = placeBet(state, 'red', 100_000);
  assert.equal(state.balance, 850_000);
  assert.equal(getTotalBetAmount(state.bets), 150_000);

  // Undo removes last bet (red 100k)
  state = undoLastBet(state);
  assert.equal(state.balance, 950_000);
  assert.equal(state.bets['red'], undefined);
  assert.equal(state.bets['straight-17'], 50_000);

  // Clear refunds everything
  state = clearBets(state);
  assert.equal(state.balance, INITIAL_BALANCE);
  assert.equal(getTotalBetAmount(state.bets), 0);

  // Place bet, settle win on 17, then rebet
  state = placeBet(state, 'straight-17', 10_000);
  const { nextState, settlement } = settleBettingState(state, 17);
  assert.equal(settlement.totalReturn, 360_000);
  assert.equal(nextState.balance, INITIAL_BALANCE - 10_000 + 360_000);
  assert.equal(getTotalBetAmount(nextState.bets), 0);

  const rebetState = rebetPrevious(nextState);
  assert.equal(rebetState.bets['straight-17'], 10_000);
  assert.equal(rebetState.balance, nextState.balance - 10_000);

  // Verify chip stack decomposition & formatting
  const stack = decomposeChipStack(165_000);
  assert.deepEqual(
    stack.map((c) => c.value),
    [100_000, 50_000, 10_000, 5_000]
  );
  assert.equal(formatKRW(350_000), '₩350,000');
  assert.equal(formatCompactKRW(50_000), '5만');
  assert.ok(Object.keys(ALL_BETS).length > 140);
});
