import { Check, RotateCcw, Trash2, Trophy, Undo2 } from 'lucide-react';
import { useMemo } from 'react';
import { ALL_BETS, getTotalBetAmount } from '../roulette/bets';
import {
  formatKRW,
  getPocketColor,
  type ChipDenomination,
} from '../roulette/constants';
import type { PublicPlayerState, SeatId } from '../roulette/multiplayer';
import { ChipSelectorButton, PlacedChipStack } from './CasinoChip';
import { SpinPowerButton } from './SpinPowerButton';

interface FriendBetMarker {
  seatId: SeatId;
  name: string;
  color: string;
  amount: number;
}

interface BettingTableScreenProps {
  players: PublicPlayerState[];
  currentSeatId: SeatId;
  bets: Record<string, number>;
  balance: number;
  selectedChip: number;
  canUndo: boolean;
  canRebet: boolean;
  isTableSpinning: boolean;
  recentNumbers: number[];
  lastPlacedBetId: string | null;
  isReady: boolean;
  allOnlineReady: boolean;
  requireAllReady: boolean;
  readyCount: number;
  onlineCount: number;
  chipDenominations: readonly ChipDenomination[];
  maxBetPerRound: number;
  onSelectChip: (value: number) => void;
  onPlaceBet: (betId: string) => void;
  onUndo: () => void;
  onClear: () => void;
  onRebet: () => void;
  onToggleReady: () => void;
  onStartSpin: (power: number) => void;
  onOpenStats: () => void;
}

const ROWS = Array.from({ length: 12 }, (_, idx) => idx);

function formatCompactKRW(amount: number): string {
  if (amount <= 0) return '-';
  if (amount >= 10_000) {
    const man = amount / 10_000;
    return Number.isInteger(man) ? `${man}만` : `${man.toFixed(1)}만`;
  }
  if (amount >= 1_000) {
    const k = amount / 1_000;
    return Number.isInteger(k) ? `${k}천` : `${k.toFixed(1)}천`;
  }
  return `${amount}`;
}

function FriendMarkers({
  markers,
  compact = false,
}: {
  markers: FriendBetMarker[] | undefined;
  compact?: boolean;
}) {
  if (!markers || markers.length === 0) return null;
  return (
    <span
      className={`pointer-events-none absolute z-15 flex items-center gap-0.5 ${
        compact ? '-top-1 -right-1' : 'top-0.5 right-0.5'
      }`}
    >
      {markers.slice(0, compact ? 3 : 4).map((m) => (
        <span
          key={m.seatId}
          title={`${m.name}: ${formatKRW(m.amount)}`}
          className={`${
            compact ? 'h-2 w-2' : 'h-2.5 w-2.5'
          } rounded-full border border-black/70 shadow-sm`}
          style={{ backgroundColor: m.color }}
        />
      ))}
      {markers.length > (compact ? 3 : 4) ? (
        <span className="rounded bg-black/75 px-0.5 text-[8px] font-bold text-white">
          +{markers.length - (compact ? 3 : 4)}
        </span>
      ) : null}
    </span>
  );
}

export function BettingTableScreen({
  players,
  currentSeatId,
  bets,
  balance,
  selectedChip,
  canUndo,
  canRebet,
  isTableSpinning,
  recentNumbers,
  lastPlacedBetId,
  isReady,
  allOnlineReady,
  requireAllReady,
  readyCount,
  onlineCount,
  chipDenominations,
  maxBetPerRound,
  onSelectChip,
  onPlaceBet,
  onUndo,
  onClear,
  onRebet,
  onToggleReady,
  onStartSpin,
  onOpenStats,
}: BettingTableScreenProps) {
  const totalBet = getTotalBetAmount(bets);
  const tableTotalBet = useMemo(
    () => players.reduce((acc, p) => acc + p.totalBet, 0),
    [players]
  );
  const lastBetDef = lastPlacedBetId ? ALL_BETS[lastPlacedBetId] : null;

  const otherBetsBySpot = useMemo(() => {
    const map: Record<string, FriendBetMarker[]> = {};
    for (const player of players) {
      if (player.id === currentSeatId) continue;
      for (const [betId, amount] of Object.entries(player.bets)) {
        if (amount <= 0) continue;
        if (!map[betId]) map[betId] = [];
        map[betId].push({
          seatId: player.id,
          name: player.name,
          color: player.color,
          amount,
        });
      }
    }
    return map;
  }, [players, currentSeatId]);

  return (
    <main className="flex min-h-0 flex-1 flex-col bg-[#0d0907]">
      {/* Scrollable Vertical Casino Felt Area: Betting Table First! */}
      <div className="felt-scroll casino-felt-bg flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-2.5 pb-3 pt-1.5 sm:px-6 sm:pt-3">
        <div className="flex w-full max-w-[460px] flex-col gap-1.5 sm:gap-2">
          {/* Compact Recent Winning Numbers Strip */}
          <div className="flex items-center justify-between gap-2 border-b border-[#d4af37]/25 pb-1">
            <span className="shrink-0 text-[11px] font-medium text-[#d7e8dc]/80">
              최근 번호
            </span>
            <div
              data-testid="recent-numbers"
              className="flex items-center gap-1.5 overflow-x-auto"
            >
              {recentNumbers.length === 0 ? (
                <span className="text-[11px] text-[#d7e8dc]/55">
                  배팅 후 스핀을 시작하세요
                </span>
              ) : (
                recentNumbers.slice(0, 10).map((num, idx) => {
                  const color = getPocketColor(num);
                  const bgClass =
                    color === 'green'
                      ? 'bg-[#0e7c44] text-white'
                      : color === 'red'
                        ? 'bg-[#b31b24] text-white'
                        : 'bg-[#16181e] text-[#f5efe6]';
                  return (
                    <span
                      key={`${num}-${idx}`}
                      className={`inline-flex h-6 min-w-6 items-center justify-center rounded text-[11px] font-bold font-numeric ${bgClass} ${
                        idx === 0
                          ? 'ring-1 ring-[#e6c86e] shadow-sm'
                          : 'opacity-85'
                      }`}
                    >
                      {num}
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {/* Vertical European Roulette Felt Layout */}
          <div
            aria-label="유러피안 룰렛 배팅 테이블"
            className="select-none rounded-xl border border-[#d4af37]/45 bg-[#0a4a2b]/65 p-1.5 shadow-[inset_0_0_28px_rgba(0,0,0,0.4)]"
          >
            {/* Grid Structure: [Outside Left (2 cols)] + [Numbers Right (3 cols)] */}
            <div className="grid grid-cols-[20%_15%_65%] gap-0">
              {/* TOP ROW: Empty spacer over outside bets + Full-width 0 Cell */}
              <div className="col-span-2 flex items-end justify-start pb-1 pl-1">
                <span className="font-display text-[11px] font-semibold tracking-wider text-[#e6c86e]/85">
                  EUROPEAN 0
                </span>
              </div>

              {/* Zero (0) Emerald Cell + Zero Splits (0-1, 0-2, 0-3) */}
              <div className="relative">
                <button
                  type="button"
                  disabled={isTableSpinning}
                  onClick={() => onPlaceBet('straight-0')}
                  aria-label="스트레이트 0"
                  className="relative flex h-11 w-full cursor-pointer items-center justify-center rounded-t-xl border border-[#d4af37]/65 bg-[#0e7340] text-lg font-bold text-[#fff8e7] transition-colors hover:bg-[#128b4d] active:bg-[#149a56] focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] disabled:cursor-not-allowed sm:h-12"
                >
                  <span className="font-display text-xl">0</span>
                  <FriendMarkers markers={otherBetsBySpot['straight-0']} />
                  {bets['straight-0'] ? (
                    <span className="absolute inset-0 flex items-center justify-center">
                      <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets['straight-0']} />
                    </span>
                  ) : null}
                </button>

                {/* Zero Split Hotspots along bottom edge of 0 (0-1, 0-2, 0-3) */}
                {[1, 2, 3].map((n, colIdx) => {
                  const id = `split-0-${n}`;
                  const leftPct = colIdx * 33.333 + 16.666;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={isTableSpinning}
                      onClick={() => onPlaceBet(id)}
                      aria-label={ALL_BETS[id].labelKo}
                      style={{ left: `${leftPct}%` }}
                      className="absolute -bottom-2.5 z-20 flex h-5 w-7 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/35 focus-visible:bg-[#e6c86e]/45 focus-visible:outline-1 focus-visible:outline-[#f5df93]"
                    >
                      <FriendMarkers markers={otherBetsBySpot[id]} compact />
                      {bets[id] ? (
                        <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[id]} compact />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* MAIN BODY: Left Even-Money Column | Middle Dozens Column | Right 1..36 Inside Grid */}
              {/* Column 1: 6 Even-Money Outside Bets */}
              <div className="grid grid-rows-6 border-y border-l border-[#d4af37]/60">
                {[
                  { id: 'low', label: '1-18', extraClass: '' },
                  { id: 'even', label: '짝수', extraClass: '' },
                  {
                    id: 'red',
                    label: '레드',
                    extraClass: 'bg-[#a61922]/85 hover:bg-[#be1e28]',
                  },
                  {
                    id: 'black',
                    label: '블랙',
                    extraClass: 'bg-[#15171d]/90 hover:bg-[#22252f]',
                  },
                  { id: 'odd', label: '홀수', extraClass: '' },
                  { id: 'high', label: '19-36', extraClass: '' },
                ].map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isTableSpinning}
                    onClick={() => onPlaceBet(item.id)}
                    aria-label={ALL_BETS[item.id].labelKo}
                    className={`relative flex min-h-[38px] cursor-pointer items-center justify-center border-[#d4af37]/55 px-1 text-center text-xs font-bold text-[#f7f0df] transition-colors hover:bg-white/10 active:bg-white/15 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] disabled:cursor-not-allowed sm:min-h-[44px] ${
                      idx > 0 ? 'border-t' : ''
                    } ${item.extraClass}`}
                  >
                    <span className="leading-tight">{item.label}</span>
                    <FriendMarkers markers={otherBetsBySpot[item.id]} />
                    {bets[item.id] ? (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[item.id]} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              {/* Column 2: 3 Dozen Bets */}
              <div className="grid grid-rows-3 border-y border-l border-[#d4af37]/60">
                {[
                  { id: 'dozen-1', label: '1st\n12' },
                  { id: 'dozen-2', label: '2nd\n12' },
                  { id: 'dozen-3', label: '3rd\n12' },
                ].map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isTableSpinning}
                    onClick={() => onPlaceBet(item.id)}
                    aria-label={ALL_BETS[item.id].labelKo}
                    className={`relative flex cursor-pointer items-center justify-center border-[#d4af37]/55 px-0.5 text-center text-[11px] font-bold leading-tight text-[#f7f0df] transition-colors hover:bg-white/10 active:bg-white/15 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] disabled:cursor-not-allowed ${
                      idx > 0 ? 'border-t' : ''
                    }`}
                  >
                    <span className="whitespace-pre-line">{item.label}</span>
                    <FriendMarkers markers={otherBetsBySpot[item.id]} />
                    {bets[item.id] ? (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[item.id]} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              {/* Column 3: 12x3 Numbers Grid */}
              <div className="relative grid grid-cols-3 border border-[#d4af37]/65">
                {ROWS.map((row) => {
                  const n1 = row * 3 + 1;
                  const n2 = row * 3 + 2;
                  const n3 = row * 3 + 3;
                  const nums = [n1, n2, n3];
                  const streetId = `street-${n1}-${n3}`;
                  const hasNextRow = row < 11;
                  const sixlineId = hasNextRow
                    ? `sixline-${n1}-${n3 + 3}`
                    : null;

                  return nums.map((num, col) => {
                    const straightId = `straight-${num}`;
                    const color = getPocketColor(num);
                    const cellBg =
                      color === 'red'
                        ? 'bg-[#a61922] hover:bg-[#be1e28]'
                        : 'bg-[#14161c] hover:bg-[#222630]';

                    const hSplitId =
                      col < 2 ? `split-${num}-${num + 1}` : null;
                    const vSplitId = hasNextRow
                      ? `split-${num}-${num + 3}`
                      : null;
                    const cornerId =
                      col < 2 && hasNextRow
                        ? `corner-${num}-${num + 1}-${num + 3}-${num + 4}`
                        : null;

                    return (
                      <div
                        key={num}
                        className={`relative h-[37px] border-[#d4af37]/45 sm:h-[44px] ${
                          col > 0 ? 'border-l' : ''
                        } ${row > 0 ? 'border-t' : ''}`}
                      >
                        {/* Straight Up Hit Target */}
                        <button
                          type="button"
                          disabled={isTableSpinning}
                          onClick={() => onPlaceBet(straightId)}
                          aria-label={ALL_BETS[straightId].labelKo}
                          className={`relative flex h-full w-full cursor-pointer items-center justify-center transition-colors focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] disabled:cursor-not-allowed ${cellBg}`}
                        >
                          <span className="font-display text-base font-bold text-[#fff8eb] sm:text-lg">
                            {num}
                          </span>
                          <FriendMarkers markers={otherBetsBySpot[straightId]} />
                          {bets[straightId] ? (
                            <span className="absolute inset-0 flex items-center justify-center">
                              <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[straightId]} />
                            </span>
                          ) : null}
                        </button>

                        {/* Street Hotspot on Left Edge of Col 0 */}
                        {col === 0 ? (
                          <button
                            type="button"
                            disabled={isTableSpinning}
                            onClick={() => onPlaceBet(streetId)}
                            aria-label={ALL_BETS[streetId].labelKo}
                            className="absolute -left-2.5 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/40 focus-visible:bg-[#e6c86e]/50"
                          >
                            <FriendMarkers markers={otherBetsBySpot[streetId]} compact />
                            {bets[streetId] ? (
                              <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[streetId]}
                                compact
                              />
                            ) : null}
                          </button>
                        ) : null}

                        {/* Six-Line Hotspot on Bottom-Left Intersection of Col 0 */}
                        {col === 0 && sixlineId ? (
                          <button
                            type="button"
                            disabled={isTableSpinning}
                            onClick={() => onPlaceBet(sixlineId)}
                            aria-label={ALL_BETS[sixlineId].labelKo}
                            className="absolute -bottom-2.5 -left-2.5 z-25 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/45 focus-visible:bg-[#e6c86e]/55"
                          >
                            <FriendMarkers markers={otherBetsBySpot[sixlineId]} compact />
                            {bets[sixlineId] ? (
                              <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[sixlineId]}
                                compact
                              />
                            ) : null}
                          </button>
                        ) : null}

                        {/* Horizontal Split Hotspot on Right Border */}
                        {hSplitId ? (
                          <button
                            type="button"
                            disabled={isTableSpinning}
                            onClick={() => onPlaceBet(hSplitId)}
                            aria-label={ALL_BETS[hSplitId].labelKo}
                            className="absolute -right-2.5 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/40 focus-visible:bg-[#e6c86e]/50"
                          >
                            <FriendMarkers markers={otherBetsBySpot[hSplitId]} compact />
                            {bets[hSplitId] ? (
                              <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[hSplitId]}
                                compact
                              />
                            ) : null}
                          </button>
                        ) : null}

                        {/* Vertical Split Hotspot on Bottom Border */}
                        {vSplitId ? (
                          <button
                            type="button"
                            disabled={isTableSpinning}
                            onClick={() => onPlaceBet(vSplitId)}
                            aria-label={ALL_BETS[vSplitId].labelKo}
                            className="absolute -bottom-2.5 left-1/2 z-20 flex h-5 w-6 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/40 focus-visible:bg-[#e6c86e]/50"
                          >
                            <FriendMarkers markers={otherBetsBySpot[vSplitId]} compact />
                            {bets[vSplitId] ? (
                              <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[vSplitId]}
                                compact
                              />
                            ) : null}
                          </button>
                        ) : null}

                        {/* Corner Hotspot on Bottom-Right 4-Way Intersection */}
                        {cornerId ? (
                          <button
                            type="button"
                            disabled={isTableSpinning}
                            onClick={() => onPlaceBet(cornerId)}
                            aria-label={ALL_BETS[cornerId].labelKo}
                            className="absolute -bottom-2.5 -right-2.5 z-25 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/50 focus-visible:bg-[#e6c86e]/60"
                          >
                            <FriendMarkers markers={otherBetsBySpot[cornerId]} compact />
                            {bets[cornerId] ? (
                              <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[cornerId]}
                                compact
                              />
                            ) : null}
                          </button>
                        ) : null}
                      </div>
                    );
                  });
                })}
              </div>

              {/* BOTTOM ROW: Spacer under Outside Bets + 2:1 Column Bets */}
              <div className="col-span-2 flex items-center pl-1 pt-1.5 text-[10px] text-[#cfe3d4]/65">
                경계선 탭: 스플릿 · 코너
              </div>
              <div className="grid grid-cols-3 border-x border-b border-[#d4af37]/65">
                {(['col-1', 'col-2', 'col-3'] as const).map((colId, idx) => (
                  <button
                    key={colId}
                    type="button"
                    disabled={isTableSpinning}
                    onClick={() => onPlaceBet(colId)}
                    aria-label={ALL_BETS[colId].labelKo}
                    className={`relative flex h-10 cursor-pointer items-center justify-center border-[#d4af37]/50 text-xs font-bold text-[#f7f0df] transition-colors hover:bg-white/10 active:bg-white/15 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] disabled:cursor-not-allowed sm:h-11 ${
                      idx > 0 ? 'border-l' : ''
                    }`}
                  >
                    <span>2:1</span>
                    <FriendMarkers markers={otherBetsBySpot[colId]} />
                    {bets[colId] ? (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <PlacedChipStack
                                denominations={chipDenominations}
                                amount={bets[colId]} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Secondary Section Below Table: 8-Player Live Bets & Stats Shortcut */}
          <div className="mt-1 flex flex-col gap-1.5 rounded-xl border border-white/10 bg-[#082c1b]/70 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#cfe3d4]/85">
                이번 판 친구 현황
                {requireAllReady
                  ? ` · 레디 ${readyCount}/${Math.max(1, onlineCount)}`
                  : ' · 자유 스핀'}
              </span>
              <button
                type="button"
                onClick={onOpenStats}
                className="flex cursor-pointer items-center gap-1 rounded-md border border-[#d4af37]/30 bg-[#1a130e]/90 px-2 py-0.5 text-[10px] font-bold text-[#e6c86e] transition-colors hover:border-[#d4af37]/70"
              >
                <Trophy className="h-3 w-3" aria-hidden="true" />
                <span>누적 손익 · 전적</span>
              </button>
            </div>

            <div
              data-testid="players-strip"
              aria-label="참여자 현황"
              className="grid grid-cols-4 gap-1 sm:grid-cols-8"
            >
              {players.map((player) => {
                const isMe = player.id === currentSeatId;
                return (
                  <div
                    key={player.id}
                    data-testid={`player-card-${player.id}`}
                    className={`flex items-center justify-between gap-1 rounded-lg border px-1.5 py-1 text-[10px] sm:flex-col sm:items-start sm:gap-0.5 ${
                      player.ready
                        ? 'border-[#34d399]/75 bg-[#083021]/95'
                        : isMe
                          ? 'border-[#d4af37]/80 bg-[#1a130e]/95'
                          : 'border-white/10 bg-[#0b1f15]/80'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          player.online ? 'ring-1 ring-[#34d399]/70' : 'opacity-45'
                        }`}
                        style={{ backgroundColor: player.color }}
                      />
                      <span
                        className={`truncate font-semibold ${
                          isMe
                            ? 'text-[#f6e3a8]'
                            : player.online
                              ? 'text-[#f5efe6]'
                              : 'text-[#9fb3a5]/65'
                        }`}
                      >
                        {player.shortName}
                      </span>
                      {player.ready ? (
                        <Check
                          className="h-2.5 w-2.5 shrink-0 text-[#34d399]"
                          aria-label="레디 완료"
                        />
                      ) : null}
                    </div>
                    <span
                      className={`shrink-0 font-numeric font-bold ${
                        player.totalBet > 0 ? 'text-[#fde68a]' : 'text-white/35'
                      }`}
                    >
                      {formatCompactKRW(player.totalBet)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Control Bar (Thumb-Zone Ergonomics) */}
      <section
        aria-label="배팅 컨트롤 바"
        className="mahogany-surface z-20 shrink-0 border-t border-[#d4af37]/30 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_rgba(0,0,0,0.55)]"
      >
        <div className="mx-auto flex w-full max-w-[460px] flex-col gap-2">
          {/* Compact Wager Summary Line */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-[#cbbda9]">
              {lastBetDef
                ? `${lastBetDef.labelKo} · ${lastBetDef.payoutMultiplier}:1`
                : maxBetPerRound > 0
                  ? `한도 ${formatCompactKRW(maxBetPerRound)} · 테이블을 탭해 배팅`
                  : '테이블을 탭하여 칩을 배팅하세요'}
            </span>
            <span
              data-testid="total-bet-amount"
              className="shrink-0 font-bold text-[#f6e3a8] font-numeric"
            >
              내 배팅 {formatKRW(totalBet)}
              {tableTotalBet > totalBet ? ` · 전체 ${formatKRW(tableTotalBet)}` : ''}
            </span>
          </div>

          {/* Chip Denomination Selector */}
          <div
            role="group"
            aria-label="칩 단위 선택"
            className="flex items-center justify-between gap-2 px-1 py-0.5"
          >
            {chipDenominations.map((chip) => (
              <ChipSelectorButton
                key={chip.value}
                chip={chip}
                selected={selectedChip === chip.value}
                disabled={balance < chip.value && selectedChip !== chip.value}
                onSelect={onSelectChip}
              />
            ))}
          </div>

          {/* Action Row: Undo / Clear / Rebet + Ready + Spin CTA */}
          <div
            className={`grid items-center gap-1 sm:gap-1.5 ${
              requireAllReady
                ? 'grid-cols-[auto_auto_auto_1fr_1.1fr]'
                : 'grid-cols-[auto_auto_auto_1fr]'
            }`}
          >
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo || isTableSpinning}
              aria-label="실행취소"
              title="실행취소"
              className="flex min-h-[44px] min-w-[38px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-[#231915] px-2 text-xs font-semibold text-[#e6ddd0] transition-colors hover:bg-[#31231d] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer sm:px-2.5"
            >
              <Undo2 className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">실행취소</span>
            </button>

            <button
              type="button"
              onClick={onClear}
              disabled={totalBet === 0 || isTableSpinning}
              aria-label="초기화"
              title="초기화"
              className="flex min-h-[44px] min-w-[38px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-[#231915] px-2 text-xs font-semibold text-[#e6ddd0] transition-colors hover:bg-[#31231d] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer sm:px-2.5"
            >
              <Trash2 className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">초기화</span>
            </button>

            <button
              type="button"
              onClick={onRebet}
              disabled={!canRebet || isTableSpinning}
              aria-label="재배팅"
              title="재배팅"
              className="flex min-h-[44px] min-w-[38px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-[#231915] px-2 text-xs font-semibold text-[#e6ddd0] transition-colors hover:bg-[#31231d] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer sm:px-2.5"
            >
              <RotateCcw className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">재배팅</span>
            </button>

            {requireAllReady ? (
              <button
                type="button"
                data-testid="ready-btn"
                data-ready={isReady ? 'true' : 'false'}
                disabled={isTableSpinning}
                onClick={onToggleReady}
                className={`flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-extrabold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 sm:px-3 sm:text-sm ${
                  isReady
                    ? 'border-[#34d399] bg-[#10b981] text-[#071f16] shadow-[0_4px_14px_rgba(16,185,129,0.3)] hover:bg-[#34d399]'
                    : 'border-[#34d399]/55 bg-[#092a1e] text-[#a7f3d0] hover:bg-[#0d3b2b]'
                }`}
              >
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isReady ? '레디 완료' : '레디'}</span>
              </button>
            ) : null}

            <SpinPowerButton
              onSpin={onStartSpin}
              disabled={isTableSpinning || (requireAllReady && !allOnlineReady)}
              idleLabel={
                !requireAllReady || allOnlineReady
                  ? '스핀 시작'
                  : `대기 ${readyCount}/${Math.max(1, onlineCount)}`
              }
              testId="spin-start-btn"
              className="flex min-h-[44px] w-full items-center justify-center rounded-lg px-2.5 text-xs shadow-[0_4px_14px_rgba(212,175,55,0.28)] sm:px-4 sm:text-sm"
            />
          </div>
        </div>
      </section>
    </main>
  );
}
