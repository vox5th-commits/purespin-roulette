import type { ChipPresetId } from './constants.ts';

export const FRIEND_SEATS = [
  {
    id: 'seat-0',
    name: '황경민',
    shortName: '경민',
    color: '#e5b84b',
    bgHex: '#b3831e',
    textHex: '#140e0a',
  },
  {
    id: 'seat-1',
    name: '오명탁',
    shortName: '명탁',
    color: '#f87171',
    bgHex: '#b91c1c',
    textHex: '#ffffff',
  },
  {
    id: 'seat-2',
    name: '이현호',
    shortName: '현호',
    color: '#38bdf8',
    bgHex: '#0369a1',
    textHex: '#ffffff',
  },
  {
    id: 'seat-3',
    name: '이광호',
    shortName: '광호',
    color: '#34d399',
    bgHex: '#047857',
    textHex: '#ffffff',
  },
  {
    id: 'seat-4',
    name: '박영선',
    shortName: '영선',
    color: '#a78bfa',
    bgHex: '#6d28d9',
    textHex: '#ffffff',
  },
  {
    id: 'seat-5',
    name: '김춘동',
    shortName: '춘동',
    color: '#fb923c',
    bgHex: '#c2410c',
    textHex: '#ffffff',
  },
  {
    id: 'seat-6',
    name: '황병국',
    shortName: '병국',
    color: '#f472b6',
    bgHex: '#be185d',
    textHex: '#ffffff',
  },
  {
    id: 'seat-7',
    name: '최경호',
    shortName: '경호',
    color: '#2dd4bf',
    bgHex: '#0f766e',
    textHex: '#ffffff',
  },
] as const;

export type SeatId = (typeof FRIEND_SEATS)[number]['id'];

export const SEAT_BY_ID: Readonly<Record<string, (typeof FRIEND_SEATS)[number]>> =
  Object.fromEntries(FRIEND_SEATS.map((s) => [s.id, s]));

export function isValidSeatId(value: unknown): value is SeatId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SEAT_BY_ID, value);
}

export interface PlayerLastSettlement {
  roundId: number;
  winningNumber: number;
  totalStake: number;
  totalReturn: number;
  netProfit: number;
  winningLabels: string[];
}

export interface PlayerStats {
  roundsPlayed: number;
  roundsWon: number;
  totalWagered: number;
  totalReturned: number;
  netProfit: number;
  rechargeCount: number;
  rechargeTotal: number;
}

export interface PublicPlayerState {
  id: SeatId;
  name: string;
  shortName: string;
  color: string;
  bgHex: string;
  textHex: string;
  balance: number;
  bets: Record<string, number>;
  totalBet: number;
  online: boolean;
  canUndo: boolean;
  canRebet: boolean;
  ready: boolean;
  lastSettlement: PlayerLastSettlement | null;
  stats: PlayerStats;
}

export interface ActiveSpinInfo {
  roundId: number;
  seed: number;
  power: number;
  startWheelAngle: number;
  startedAt: number;
  durationMs: number;
  winningNumber: number;
  settledPocketIndex: number;
  triggeredBySeatId: SeatId;
}

export interface RoundSummaryEntry {
  seatId: SeatId;
  name: string;
  color: string;
  totalStake: number;
  totalReturn: number;
  netProfit: number;
}

export interface RoundSummary {
  roundId: number;
  winningNumber: number;
  settledAt: number;
  entries: RoundSummaryEntry[];
}

export type RoomPhase = 'betting' | 'spinning';

export interface RoomSettings {
  defaultBalance: number;
  chipPreset: ChipPresetId;
  maxBetPerRound: number;
  requireAllReady: boolean;
}

export interface PublicRoomState {
  roundId: number;
  phase: RoomPhase;
  recentNumbers: number[];
  players: PublicPlayerState[];
  activeSpin: ActiveSpinInfo | null;
  lastRoundSummary: RoundSummary | null;
  roundHistory: RoundSummary[];
  readyCount: number;
  onlineCount: number;
  allOnlineReady: boolean;
  settings: RoomSettings;
}

export type ClientToServerMessage =
  | { type: 'seat:select'; seatId: SeatId }
  | { type: 'seat:leave' }
  | { type: 'bet:place'; betId: string; chipValue: number; requestId?: string }
  | { type: 'bet:undo'; requestId?: string }
  | { type: 'bet:clear'; requestId?: string }
  | { type: 'bet:rebet'; requestId?: string }
  | { type: 'player:recharge'; requestId?: string }
  | { type: 'player:ready'; ready: boolean; requestId?: string }
  | { type: 'spin:start'; power: number; requestId?: string };

export type ServerToClientMessage =
  | { type: 'room:state'; state: PublicRoomState }
  | { type: 'seat:selected'; seatId: SeatId }
  | { type: 'seat:left' }
  | { type: 'error'; message: string };
