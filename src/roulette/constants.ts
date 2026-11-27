export type PocketColor = 'green' | 'red' | 'black';

/**
 * Exact authentic European Single-Zero (0–36) Roulette Wheel sequence (clockwise from 0).
 */
export const EUROPEAN_WHEEL_SEQUENCE: readonly number[] = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24,
  16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
] as const;

export const POCKET_COUNT = 37;
export const POCKET_ARC = (Math.PI * 2) / POCKET_COUNT;

export const RED_NUMBERS = new Set<number>([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export const BLACK_NUMBERS = new Set<number>([
  2, 4, 6, 8, 10, 11, 13, 15, 17, 20, 22, 24, 26, 28, 29, 31, 33, 35,
]);

export function getPocketColor(num: number): PocketColor {
  if (num === 0) return 'green';
  return RED_NUMBERS.has(num) ? 'red' : 'black';
}

export function getPocketIndex(num: number): number {
  return EUROPEAN_WHEEL_SEQUENCE.indexOf(num);
}

export interface ChipDenomination {
  value: number;
  shortLabel: string;
  ariaLabel: string;
  baseColor: string;
  rimColor: string;
  accentColor: string;
  textColor: string;
}

export type ChipPresetId = 'mini' | 'standard' | 'high' | 'vip';

export const CHIP_DENOMINATIONS: readonly ChipDenomination[] = [
  {
    value: 1_000,
    shortLabel: '1천',
    ariaLabel: '1천원 칩',
    baseColor: '#d9dde3',
    rimColor: '#9aa3b2',
    accentColor: '#1f4f9c',
    textColor: '#141820',
  },
  {
    value: 5_000,
    shortLabel: '5천',
    ariaLabel: '5천원 칩',
    baseColor: '#b91c24',
    rimColor: '#f4e7c3',
    accentColor: '#7c1016',
    textColor: '#fff9ec',
  },
  {
    value: 10_000,
    shortLabel: '1만',
    ariaLabel: '1만원 칩',
    baseColor: '#184b8c',
    rimColor: '#e8d7a6',
    accentColor: '#0e2c54',
    textColor: '#fff9ec',
  },
  {
    value: 50_000,
    shortLabel: '5만',
    ariaLabel: '5만원 칩',
    baseColor: '#116843',
    rimColor: '#e6c86e',
    accentColor: '#093c26',
    textColor: '#fff9ec',
  },
  {
    value: 100_000,
    shortLabel: '10만',
    ariaLabel: '10만원 칩',
    baseColor: '#1a191c',
    rimColor: '#d4af37',
    accentColor: '#8f6b18',
    textColor: '#f5df93',
  },
] as const;

export interface ChipPresetConfig {
  id: ChipPresetId;
  labelKo: string;
  rangeKo: string;
  denominations: readonly ChipDenomination[];
}

export const CHIP_PRESETS: Record<ChipPresetId, ChipPresetConfig> = {
  mini: {
    id: 'mini',
    labelKo: '소액',
    rangeKo: '100원 ~ 1만원',
    denominations: [
      {
        value: 100,
        shortLabel: '100',
        ariaLabel: '100원 칩',
        baseColor: '#d9dde3',
        rimColor: '#9aa3b2',
        accentColor: '#1f4f9c',
        textColor: '#141820',
      },
      {
        value: 500,
        shortLabel: '500',
        ariaLabel: '500원 칩',
        baseColor: '#b91c24',
        rimColor: '#f4e7c3',
        accentColor: '#7c1016',
        textColor: '#fff9ec',
      },
      {
        value: 1_000,
        shortLabel: '1천',
        ariaLabel: '1천원 칩',
        baseColor: '#184b8c',
        rimColor: '#e8d7a6',
        accentColor: '#0e2c54',
        textColor: '#fff9ec',
      },
      {
        value: 5_000,
        shortLabel: '5천',
        ariaLabel: '5천원 칩',
        baseColor: '#116843',
        rimColor: '#e6c86e',
        accentColor: '#093c26',
        textColor: '#fff9ec',
      },
      {
        value: 10_000,
        shortLabel: '1만',
        ariaLabel: '1만원 칩',
        baseColor: '#1a191c',
        rimColor: '#d4af37',
        accentColor: '#8f6b18',
        textColor: '#f5df93',
      },
    ],
  },
  standard: {
    id: 'standard',
    labelKo: '기본',
    rangeKo: '1천원 ~ 10만원',
    denominations: CHIP_DENOMINATIONS,
  },
  high: {
    id: 'high',
    labelKo: '고액',
    rangeKo: '5천원 ~ 50만원',
    denominations: [
      {
        value: 5_000,
        shortLabel: '5천',
        ariaLabel: '5천원 칩',
        baseColor: '#d9dde3',
        rimColor: '#9aa3b2',
        accentColor: '#1f4f9c',
        textColor: '#141820',
      },
      {
        value: 10_000,
        shortLabel: '1만',
        ariaLabel: '1만원 칩',
        baseColor: '#b91c24',
        rimColor: '#f4e7c3',
        accentColor: '#7c1016',
        textColor: '#fff9ec',
      },
      {
        value: 50_000,
        shortLabel: '5만',
        ariaLabel: '5만원 칩',
        baseColor: '#184b8c',
        rimColor: '#e8d7a6',
        accentColor: '#0e2c54',
        textColor: '#fff9ec',
      },
      {
        value: 100_000,
        shortLabel: '10만',
        ariaLabel: '10만원 칩',
        baseColor: '#116843',
        rimColor: '#e6c86e',
        accentColor: '#093c26',
        textColor: '#fff9ec',
      },
      {
        value: 500_000,
        shortLabel: '50만',
        ariaLabel: '50만원 칩',
        baseColor: '#1a191c',
        rimColor: '#d4af37',
        accentColor: '#8f6b18',
        textColor: '#f5df93',
      },
    ],
  },
  vip: {
    id: 'vip',
    labelKo: 'VIP',
    rangeKo: '1만원 ~ 100만원',
    denominations: [
      {
        value: 10_000,
        shortLabel: '1만',
        ariaLabel: '1만원 칩',
        baseColor: '#d9dde3',
        rimColor: '#9aa3b2',
        accentColor: '#1f4f9c',
        textColor: '#141820',
      },
      {
        value: 50_000,
        shortLabel: '5만',
        ariaLabel: '5만원 칩',
        baseColor: '#b91c24',
        rimColor: '#f4e7c3',
        accentColor: '#7c1016',
        textColor: '#fff9ec',
      },
      {
        value: 100_000,
        shortLabel: '10만',
        ariaLabel: '10만원 칩',
        baseColor: '#184b8c',
        rimColor: '#e8d7a6',
        accentColor: '#0e2c54',
        textColor: '#fff9ec',
      },
      {
        value: 500_000,
        shortLabel: '50만',
        ariaLabel: '50만원 칩',
        baseColor: '#116843',
        rimColor: '#e6c86e',
        accentColor: '#093c26',
        textColor: '#fff9ec',
      },
      {
        value: 1_000_000,
        shortLabel: '100만',
        ariaLabel: '100만원 칩',
        baseColor: '#1a191c',
        rimColor: '#d4af37',
        accentColor: '#8f6b18',
        textColor: '#f5df93',
      },
    ],
  },
};

export function isValidChipPreset(value: unknown): value is ChipPresetId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CHIP_PRESETS, value);
}

export function getChipDenominations(preset: ChipPresetId = 'standard'): readonly ChipDenomination[] {
  return CHIP_PRESETS[preset]?.denominations ?? CHIP_DENOMINATIONS;
}

export const INITIAL_BALANCE = 1_000_000;
export const MIN_DEFAULT_BALANCE = 10_000;
export const MAX_DEFAULT_BALANCE = 100_000_000;
export const MAX_PLAYER_BALANCE = 1_000_000_000;

export function formatKRW(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('ko-KR');
  return amount < 0 ? `-₩${formatted}` : `₩${formatted}`;
}

export function formatCompactKRW(amount: number): string {
  if (amount >= 100_000_000) {
    const eok = amount / 100_000_000;
    return `${Number.isInteger(eok) ? eok : eok.toFixed(1)}억`;
  }
  if (amount >= 10_000_000) {
    const cm = amount / 10_000_000;
    return `${Number.isInteger(cm) ? cm : cm.toFixed(1)}천만`;
  }
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}백만`;
  }
  if (amount >= 10_000) {
    const man = amount / 10_000;
    return `${Number.isInteger(man) ? man : man.toFixed(1)}만`;
  }
  if (amount >= 1_000) {
    const k = amount / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}천`;
  }
  return String(amount);
}

export function getColorLabelKo(color: PocketColor): string {
  if (color === 'green') return '그린';
  if (color === 'red') return '레드';
  return '블랙';
}
