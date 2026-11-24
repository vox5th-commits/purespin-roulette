import { RotateCcw, Trash2, Undo2, Play } from 'lucide-react';
import { ALL_BETS, getTotalBetAmount } from '../roulette/bets';
import {
  CHIP_DENOMINATIONS,
  formatKRW,
  getPocketColor,
} from '../roulette/constants';
import { ChipSelectorButton, PlacedChipStack } from './CasinoChip';

interface BettingTableScreenProps {
  bets: Record<string, number>;
  balance: number;
  selectedChip: number;
  canUndo: boolean;
  canRebet: boolean;
  recentNumbers: number[];
  lastPlacedBetId: string | null;
  onSelectChip: (value: number) => void;
  onPlaceBet: (betId: string) => void;
  onUndo: () => void;
  onClear: () => void;
  onRebet: () => void;
  onStartSpin: () => void;
}

const ROWS = Array.from({ length: 12 }, (_, idx) => idx);

export function BettingTableScreen({
  bets,
  balance,
  selectedChip,
  canUndo,
  canRebet,
  recentNumbers,
  lastPlacedBetId,
  onSelectChip,
  onPlaceBet,
  onUndo,
  onClear,
  onRebet,
  onStartSpin,
}: BettingTableScreenProps) {
  const totalBet = getTotalBetAmount(bets);
  const lastBetDef = lastPlacedBetId ? ALL_BETS[lastPlacedBetId] : null;

  return (
    <main className="flex min-h-0 flex-1 flex-col bg-[#0d0907]">
      {/* Scrollable Vertical Casino Felt Area */}
      <div className="felt-scroll casino-felt-bg flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-2.5 pb-3 pt-2 sm:px-6 sm:pt-3">
        <div className="flex w-full max-w-[460px] flex-col gap-2">
          {/* Compact Recent Winning Numbers Strip */}
          <div className="flex items-center justify-between gap-2 border-b border-[#d4af37]/25 pb-1.5">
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
                  onClick={() => onPlaceBet('straight-0')}
                  aria-label="스트레이트 0"
                  className="relative flex h-12 w-full cursor-pointer items-center justify-center rounded-t-xl border border-[#d4af37]/65 bg-[#0e7340] text-lg font-bold text-[#fff8e7] transition-colors hover:bg-[#128b4d] active:bg-[#149a56] focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93]"
                >
                  <span className="font-display text-xl">0</span>
                  {bets['straight-0'] ? (
                    <span className="absolute inset-0 flex items-center justify-center">
                      <PlacedChipStack amount={bets['straight-0']} />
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
                      onClick={() => onPlaceBet(id)}
                      aria-label={ALL_BETS[id].labelKo}
                      style={{ left: `${leftPct}%` }}
                      className="absolute -bottom-2.5 z-20 flex h-5 w-7 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/35 focus-visible:bg-[#e6c86e]/45 focus-visible:outline-1 focus-visible:outline-[#f5df93]"
                    >
                      {bets[id] ? (
                        <PlacedChipStack amount={bets[id]} compact />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* MAIN BODY: Left Even-Money Column | Middle Dozens Column | Right 1..36 Inside Grid */}
              {/* Column 1: 6 Even-Money Outside Bets (each spans 2 number rows) */}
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
                    onClick={() => onPlaceBet(item.id)}
                    aria-label={ALL_BETS[item.id].labelKo}
                    className={`relative flex min-h-[44px] cursor-pointer items-center justify-center border-[#d4af37]/55 px-1 text-center text-xs font-bold text-[#f7f0df] transition-colors hover:bg-white/10 active:bg-white/15 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] ${
                      idx > 0 ? 'border-t' : ''
                    } ${item.extraClass}`}
                  >
                    <span className="leading-tight">{item.label}</span>
                    {bets[item.id] ? (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <PlacedChipStack amount={bets[item.id]} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              {/* Column 2: 3 Dozen Bets (each spans 4 number rows) */}
              <div className="grid grid-rows-3 border-y border-l border-[#d4af37]/60">
                {[
                  { id: 'dozen-1', label: '1st\n12' },
                  { id: 'dozen-2', label: '2nd\n12' },
                  { id: 'dozen-3', label: '3rd\n12' },
                ].map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onPlaceBet(item.id)}
                    aria-label={ALL_BETS[item.id].labelKo}
                    className={`relative flex cursor-pointer items-center justify-center border-[#d4af37]/55 px-0.5 text-center text-[11px] font-bold leading-tight text-[#f7f0df] transition-colors hover:bg-white/10 active:bg-white/15 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] ${
                      idx > 0 ? 'border-t' : ''
                    }`}
                  >
                    <span className="whitespace-pre-line">{item.label}</span>
                    {bets[item.id] ? (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <PlacedChipStack amount={bets[item.id]} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              {/* Column 3: 12x3 Numbers Grid with Straight, Split, Street, Corner, Six-Line Hotspots */}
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
                        className={`relative h-[40px] border-[#d4af37]/45 sm:h-[44px] ${
                          col > 0 ? 'border-l' : ''
                        } ${row > 0 ? 'border-t' : ''}`}
                      >
                        {/* Straight Up Hit Target */}
                        <button
                          type="button"
                          onClick={() => onPlaceBet(straightId)}
                          aria-label={ALL_BETS[straightId].labelKo}
                          className={`relative flex h-full w-full cursor-pointer items-center justify-center transition-colors focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] ${cellBg}`}
                        >
                          <span className="font-display text-base font-bold text-[#fff8eb] sm:text-lg">
                            {num}
                          </span>
                          {bets[straightId] ? (
                            <span className="absolute inset-0 flex items-center justify-center">
                              <PlacedChipStack amount={bets[straightId]} />
                            </span>
                          ) : null}
                        </button>

                        {/* Street Hotspot on Left Edge of Col 0 */}
                        {col === 0 ? (
                          <button
                            type="button"
                            onClick={() => onPlaceBet(streetId)}
                            aria-label={ALL_BETS[streetId].labelKo}
                            className="absolute -left-2.5 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/40 focus-visible:bg-[#e6c86e]/50"
                          >
                            {bets[streetId] ? (
                              <PlacedChipStack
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
                            onClick={() => onPlaceBet(sixlineId)}
                            aria-label={ALL_BETS[sixlineId].labelKo}
                            className="absolute -bottom-2.5 -left-2.5 z-25 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/45 focus-visible:bg-[#e6c86e]/55"
                          >
                            {bets[sixlineId] ? (
                              <PlacedChipStack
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
                            onClick={() => onPlaceBet(hSplitId)}
                            aria-label={ALL_BETS[hSplitId].labelKo}
                            className="absolute -right-2.5 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/40 focus-visible:bg-[#e6c86e]/50"
                          >
                            {bets[hSplitId] ? (
                              <PlacedChipStack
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
                            onClick={() => onPlaceBet(vSplitId)}
                            aria-label={ALL_BETS[vSplitId].labelKo}
                            className="absolute -bottom-2.5 left-1/2 z-20 flex h-5 w-6 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/40 focus-visible:bg-[#e6c86e]/50"
                          >
                            {bets[vSplitId] ? (
                              <PlacedChipStack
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
                            onClick={() => onPlaceBet(cornerId)}
                            aria-label={ALL_BETS[cornerId].labelKo}
                            className="absolute -bottom-2.5 -right-2.5 z-25 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[#e6c86e]/50 focus-visible:bg-[#e6c86e]/60"
                          >
                            {bets[cornerId] ? (
                              <PlacedChipStack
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
                    onClick={() => onPlaceBet(colId)}
                    aria-label={ALL_BETS[colId].labelKo}
                    className={`relative flex h-11 cursor-pointer items-center justify-center border-[#d4af37]/50 text-xs font-bold text-[#f7f0df] transition-colors hover:bg-white/10 active:bg-white/15 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f5df93] ${
                      idx > 0 ? 'border-l' : ''
                    }`}
                  >
                    <span>2:1</span>
                    {bets[colId] ? (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <PlacedChipStack amount={bets[colId]} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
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
          <div className="flex items-center justify-between text-xs">
            <span className="truncate text-[#cbbda9]">
              {lastBetDef
                ? `${lastBetDef.labelKo} · ${lastBetDef.payoutMultiplier}:1`
                : '테이블을 탭하여 칩을 배팅하세요'}
            </span>
            <span
              data-testid="total-bet-amount"
              className="shrink-0 font-bold text-[#f6e3a8] font-numeric"
            >
              총 배팅 {formatKRW(totalBet)}
            </span>
          </div>

          {/* Chip Denomination Selector */}
          <div
            role="group"
            aria-label="칩 단위 선택"
            className="flex items-center justify-between gap-2 px-1 py-0.5"
          >
            {CHIP_DENOMINATIONS.map((chip) => (
              <ChipSelectorButton
                key={chip.value}
                chip={chip}
                selected={selectedChip === chip.value}
                disabled={balance < chip.value && selectedChip !== chip.value}
                onSelect={onSelectChip}
              />
            ))}
          </div>

          {/* Action Row: Undo / Clear / Rebet + Prominent Gold SPIN CTA */}
          <div className="grid grid-cols-[auto_auto_auto_1fr] items-center gap-1.5">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-[#231915] px-2.5 text-xs font-semibold text-[#e6ddd0] transition-colors hover:bg-[#31231d] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>실행취소</span>
            </button>

            <button
              type="button"
              onClick={onClear}
              disabled={totalBet === 0}
              className="flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-[#231915] px-2.5 text-xs font-semibold text-[#e6ddd0] transition-colors hover:bg-[#31231d] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>초기화</span>
            </button>

            <button
              type="button"
              onClick={onRebet}
              disabled={!canRebet}
              className="flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-[#231915] px-2.5 text-xs font-semibold text-[#e6ddd0] transition-colors hover:bg-[#31231d] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>재배팅</span>
            </button>

            <button
              type="button"
              onClick={onStartSpin}
              data-testid="spin-start-btn"
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#d4af37] px-4 text-sm font-extrabold tracking-tight text-[#140e0a] shadow-[0_4px_14px_rgba(212,175,55,0.35)] transition-transform hover:bg-[#e3c04f] active:scale-[0.98] cursor-pointer"
            >
              <Play className="h-4 w-4 shrink-0 fill-current" aria-hidden="true" />
              <span>스핀 시작</span>
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
