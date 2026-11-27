import {
  BLACK_NUMBERS,
  CHIP_DENOMINATIONS,
  RED_NUMBERS,
  type ChipDenomination,
} from './constants.ts';

export type BetCategory =
  | 'straight'
  | 'split'
  | 'street'
  | 'corner'
  | 'sixline'
  | 'dozen'
  | 'column'
  | 'red'
  | 'black'
  | 'even'
  | 'odd'
  | 'low'
  | 'high';

export interface BetDefinition {
  id: string;
  category: BetCategory;
  labelKo: string;
  numbers: number[];
  /** Net profit multiplier (e.g. Straight = 35 -> total return = 36x stake) */
  payoutMultiplier: number;
}

export interface PlacedBet {
  betId: string;
  amount: number;
}

export interface BetAction {
  betId: string;
  amount: number;
}

export interface BettingState {
  balance: number;
  /** Map of betId -> total amount wagered on that spot */
  bets: Record<string, number>;
  /** History stack for Undo */
  history: BetAction[];
  /** Snapshot of previous spin's bets for Rebet */
  lastSpinBets: Record<string, number>;
}

export interface BetPayoutItem {
  betId: string;
  labelKo: string;
  category: BetCategory;
  stake: number;
  won: boolean;
  /** Total returned to player (stake + profit if won, 0 if lost) */
  totalReturn: number;
  /** Net profit (stake * payoutMultiplier if won, -stake if lost) */
  netProfit: number;
}

export interface SpinSettlement {
  winningNumber: number;
  totalStake: number;
  totalReturn: number;
  netProfit: number;
  winningBets: BetPayoutItem[];
  allBets: BetPayoutItem[];
}

export const PAYOUT_MULTIPLIERS: Record<BetCategory, number> = {
  straight: 35,
  split: 17,
  street: 11,
  corner: 8,
  sixline: 5,
  dozen: 2,
  column: 2,
  red: 1,
  black: 1,
  even: 1,
  odd: 1,
  low: 1,
  high: 1,
};

function buildAllBetDefinitions(): Record<string, BetDefinition> {
  const map: Record<string, BetDefinition> = {};

  const register = (def: BetDefinition) => {
    map[def.id] = def;
  };

  // 1. Straight Up (0..36)
  for (let n = 0; n <= 36; n++) {
    register({
      id: `straight-${n}`,
      category: 'straight',
      labelKo: `스트레이트 ${n}`,
      numbers: [n],
      payoutMultiplier: 35,
    });
  }

  // 2. Zero Splits (0-1, 0-2, 0-3)
  for (const n of [1, 2, 3]) {
    register({
      id: `split-0-${n}`,
      category: 'split',
      labelKo: `스플릿 0·${n}`,
      numbers: [0, n],
      payoutMultiplier: 17,
    });
  }

  // 3. Horizontal Splits within each row (e.g. 1-2, 2-3) & Vertical Splits between adjacent rows (e.g. 1-4)
  for (let row = 0; row < 12; row++) {
    const n1 = row * 3 + 1;
    const n2 = row * 3 + 2;
    const n3 = row * 3 + 3;

    // Horizontal splits
    register({
      id: `split-${n1}-${n2}`,
      category: 'split',
      labelKo: `스플릿 ${n1}·${n2}`,
      numbers: [n1, n2],
      payoutMultiplier: 17,
    });
    register({
      id: `split-${n2}-${n3}`,
      category: 'split',
      labelKo: `스플릿 ${n2}·${n3}`,
      numbers: [n2, n3],
      payoutMultiplier: 17,
    });

    // Street (3 numbers in the row)
    register({
      id: `street-${n1}-${n3}`,
      category: 'street',
      labelKo: `스트리트 ${n1}-${n3}`,
      numbers: [n1, n2, n3],
      payoutMultiplier: 11,
    });

    if (row < 11) {
      const next1 = n1 + 3;
      const next2 = n2 + 3;
      const next3 = n3 + 3;

      // Vertical splits
      register({
        id: `split-${n1}-${next1}`,
        category: 'split',
        labelKo: `스플릿 ${n1}·${next1}`,
        numbers: [n1, next1],
        payoutMultiplier: 17,
      });
      register({
        id: `split-${n2}-${next2}`,
        category: 'split',
        labelKo: `스플릿 ${n2}·${next2}`,
        numbers: [n2, next2],
        payoutMultiplier: 17,
      });
      register({
        id: `split-${n3}-${next3}`,
        category: 'split',
        labelKo: `스플릿 ${n3}·${next3}`,
        numbers: [n3, next3],
        payoutMultiplier: 17,
      });

      // Corners (4 numbers)
      register({
        id: `corner-${n1}-${n2}-${next1}-${next2}`,
        category: 'corner',
        labelKo: `코너 ${n1}·${n2}·${next1}·${next2}`,
        numbers: [n1, n2, next1, next2],
        payoutMultiplier: 8,
      });
      register({
        id: `corner-${n2}-${n3}-${next2}-${next3}`,
        category: 'corner',
        labelKo: `코너 ${n2}·${n3}·${next2}·${next3}`,
        numbers: [n2, n3, next2, next3],
        payoutMultiplier: 8,
      });

      // Six-line (6 numbers across 2 adjacent rows)
      register({
        id: `sixline-${n1}-${next3}`,
        category: 'sixline',
        labelKo: `식스라인 ${n1}-${next3}`,
        numbers: [n1, n2, n3, next1, next2, next3],
        payoutMultiplier: 5,
      });
    }
  }

  // 4. Dozens
  register({
    id: 'dozen-1',
    category: 'dozen',
    labelKo: '1st 12 (1-12)',
    numbers: Array.from({ length: 12 }, (_, i) => i + 1),
    payoutMultiplier: 2,
  });
  register({
    id: 'dozen-2',
    category: 'dozen',
    labelKo: '2nd 12 (13-24)',
    numbers: Array.from({ length: 12 }, (_, i) => i + 13),
    payoutMultiplier: 2,
  });
  register({
    id: 'dozen-3',
    category: 'dozen',
    labelKo: '3rd 12 (25-36)',
    numbers: Array.from({ length: 12 }, (_, i) => i + 25),
    payoutMultiplier: 2,
  });

  // 5. Columns (2:1)
  register({
    id: 'col-1',
    category: 'column',
    labelKo: '1열 (2:1)',
    numbers: Array.from({ length: 12 }, (_, i) => i * 3 + 1),
    payoutMultiplier: 2,
  });
  register({
    id: 'col-2',
    category: 'column',
    labelKo: '2열 (2:1)',
    numbers: Array.from({ length: 12 }, (_, i) => i * 3 + 2),
    payoutMultiplier: 2,
  });
  register({
    id: 'col-3',
    category: 'column',
    labelKo: '3열 (2:1)',
    numbers: Array.from({ length: 12 }, (_, i) => i * 3 + 3),
    payoutMultiplier: 2,
  });

  // 6. Even-Money Outside Bets
  register({
    id: 'low',
    category: 'low',
    labelKo: '1 - 18',
    numbers: Array.from({ length: 18 }, (_, i) => i + 1),
    payoutMultiplier: 1,
  });
  register({
    id: 'high',
    category: 'high',
    labelKo: '19 - 36',
    numbers: Array.from({ length: 18 }, (_, i) => i + 19),
    payoutMultiplier: 1,
  });
  register({
    id: 'even',
    category: 'even',
    labelKo: '짝수 (EVEN)',
    numbers: Array.from({ length: 18 }, (_, i) => (i + 1) * 2),
    payoutMultiplier: 1,
  });
  register({
    id: 'odd',
    category: 'odd',
    labelKo: '홀수 (ODD)',
    numbers: Array.from({ length: 18 }, (_, i) => i * 2 + 1),
    payoutMultiplier: 1,
  });
  register({
    id: 'red',
    category: 'red',
    labelKo: '레드 (RED)',
    numbers: Array.from(RED_NUMBERS).sort((a, b) => a - b),
    payoutMultiplier: 1,
  });
  register({
    id: 'black',
    category: 'black',
    labelKo: '블랙 (BLACK)',
    numbers: Array.from(BLACK_NUMBERS).sort((a, b) => a - b),
    payoutMultiplier: 1,
  });

  return map;
}

export const ALL_BETS: Readonly<Record<string, BetDefinition>> = buildAllBetDefinitions();

export function getTotalBetAmount(bets: Record<string, number>): number {
  let sum = 0;
  for (const val of Object.values(bets)) {
    sum += val;
  }
  return sum;
}

export function placeBet(
  state: BettingState,
  betId: string,
  chipValue: number
): BettingState {
  if (!ALL_BETS[betId] || chipValue <= 0 || state.balance < chipValue) {
    return state;
  }
  const current = state.bets[betId] ?? 0;
  return {
    ...state,
    balance: state.balance - chipValue,
    bets: {
      ...state.bets,
      [betId]: current + chipValue,
    },
    history: [...state.history, { betId, amount: chipValue }],
  };
}

export function undoLastBet(state: BettingState): BettingState {
  if (state.history.length === 0) return state;
  const last = state.history[state.history.length - 1];
  const nextBets = { ...state.bets };
  const remaining = (nextBets[last.betId] ?? 0) - last.amount;
  if (remaining <= 0) {
    delete nextBets[last.betId];
  } else {
    nextBets[last.betId] = remaining;
  }
  return {
    ...state,
    balance: state.balance + last.amount,
    bets: nextBets,
    history: state.history.slice(0, -1),
  };
}

export function clearBets(state: BettingState): BettingState {
  const refund = getTotalBetAmount(state.bets);
  if (refund === 0) return state;
  return {
    ...state,
    balance: state.balance + refund,
    bets: {},
    history: [],
  };
}

export function rebetPrevious(state: BettingState): BettingState {
  const prevTotal = getTotalBetAmount(state.lastSpinBets);
  if (prevTotal === 0) return state;

  // Refund any currently placed bets first, then apply previous spin's bets if affordable
  const clearedBalance = state.balance + getTotalBetAmount(state.bets);
  if (clearedBalance < prevTotal) return state;

  const nextBets: Record<string, number> = { ...state.lastSpinBets };
  const nextHistory: BetAction[] = Object.entries(nextBets).map(([betId, amount]) => ({
    betId,
    amount,
  }));

  return {
    ...state,
    balance: clearedBalance - prevTotal,
    bets: nextBets,
    history: nextHistory,
  };
}

export function evaluateSpin(
  bets: Record<string, number>,
  winningNumber: number
): SpinSettlement {
  let totalStake = 0;
  let totalReturn = 0;
  const allBets: BetPayoutItem[] = [];
  const winningBets: BetPayoutItem[] = [];

  for (const [betId, stake] of Object.entries(bets)) {
    if (stake <= 0) continue;
    const def = ALL_BETS[betId];
    if (!def) continue;

    totalStake += stake;
    const won = def.numbers.includes(winningNumber);
    const betReturn = won ? stake * (def.payoutMultiplier + 1) : 0;
    const betProfit = won ? stake * def.payoutMultiplier : -stake;

    totalReturn += betReturn;
    const item: BetPayoutItem = {
      betId,
      labelKo: def.labelKo,
      category: def.category,
      stake,
      won,
      totalReturn: betReturn,
      netProfit: betProfit,
    };
    allBets.push(item);
    if (won) {
      winningBets.push(item);
    }
  }

  return {
    winningNumber,
    totalStake,
    totalReturn,
    netProfit: totalReturn - totalStake,
    winningBets,
    allBets,
  };
}

export function settleBettingState(
  state: BettingState,
  winningNumber: number
): { nextState: BettingState; settlement: SpinSettlement } {
  const settlement = evaluateSpin(state.bets, winningNumber);
  const nextState: BettingState = {
    balance: state.balance + settlement.totalReturn,
    bets: {},
    history: [],
    lastSpinBets: { ...state.bets },
  };
  return { nextState, settlement };
}

/**
 * Decomposes a wager amount into a visual stack of up to 5 casino chips (highest denomination first).
 */
export function decomposeChipStack(
  amount: number,
  denominations: readonly ChipDenomination[] = CHIP_DENOMINATIONS
): ChipDenomination[] {
  if (amount <= 0) return [];
  const activeDenoms = denominations.length > 0 ? denominations : CHIP_DENOMINATIONS;
  const sorted = [...activeDenoms].sort((a, b) => b.value - a.value);
  const chips: ChipDenomination[] = [];
  let remaining = amount;

  for (const denom of sorted) {
    while (remaining >= denom.value && chips.length < 5) {
      chips.push(denom);
      remaining -= denom.value;
    }
    if (chips.length >= 5) break;
  }

  if (chips.length === 0) {
    chips.push(activeDenoms[0]);
  }
  return chips;
}
