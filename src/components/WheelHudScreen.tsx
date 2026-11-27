import { ArrowLeft, Camera, Check } from 'lucide-react';
import {
  formatKRW,
  getColorLabelKo,
  getPocketColor,
} from '../roulette/constants';
import type {
  PlayerLastSettlement,
  RoundSummary,
} from '../roulette/multiplayer';
import type { SpinPhase } from '../roulette/physics';
import type { CameraMode } from '../three/RouletteCanvas';
import { SpinPowerButton } from './SpinPowerButton';

interface WheelHudScreenProps {
  spinPhase: SpinPhase;
  totalBet: number;
  balance: number;
  cameraMode: CameraMode;
  triggeredByName: string | null;
  fallbackWinningNumber: number | null;
  playerSettlement: PlayerLastSettlement | null;
  roundSummary: RoundSummary | null;
  showResultCard: boolean;
  isReady: boolean;
  allOnlineReady: boolean;
  requireAllReady: boolean;
  readyCount: number;
  onlineCount: number;
  onChangeCamera: (mode: CameraMode) => void;
  onReturnToTable: () => void;
  onToggleReady: () => void;
  onQuickSpin: (power: number) => void;
}

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'topdown', label: 'Top-Down' },
  { id: 'lowangle', label: 'Low Angle' },
];

function getStatusText(phase: SpinPhase, triggeredByName: string | null): string {
  switch (phase) {
    case 'idle':
      return '대기 중 · 3D 룰렛 휠';
    case 'rim_orbit':
    case 'gravity_drop':
    case 'deflector_chaos':
      return triggeredByName
        ? `${triggeredByName} 스핀 · 배팅 마감`
        : '배팅 마감 - No More Bets';
    case 'settled':
      return '결과 발표';
  }
}

export function WheelHudScreen({
  spinPhase,
  totalBet,
  balance,
  cameraMode,
  triggeredByName,
  fallbackWinningNumber,
  playerSettlement,
  roundSummary,
  showResultCard,
  isReady,
  allOnlineReady,
  requireAllReady,
  readyCount,
  onlineCount,
  onChangeCamera,
  onReturnToTable,
  onToggleReady,
  onQuickSpin,
}: WheelHudScreenProps) {
  const isSpinning =
    spinPhase === 'rim_orbit' ||
    spinPhase === 'gravity_drop' ||
    spinPhase === 'deflector_chaos';

  const winningNumber =
    roundSummary?.winningNumber ??
    playerSettlement?.winningNumber ??
    fallbackWinningNumber ??
    null;
  const winColor = winningNumber !== null ? getPocketColor(winningNumber) : null;

  const medallionBg =
    winColor === 'green'
      ? 'bg-[#0e7c44] border-[#4ade80]/50 text-white'
      : winColor === 'red'
        ? 'bg-[#b31b24] border-[#f87171]/50 text-white'
        : 'bg-[#15171d] border-[#d4af37]/55 text-[#f7f0df]';

  const myStake =
    showResultCard && playerSettlement ? playerSettlement.totalStake : totalBet;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
      {/* Minimal Top HUD Strip */}
      <div className="mx-auto flex w-full max-w-[560px] items-center justify-between gap-3 rounded-xl border border-[#d4af37]/25 bg-[#120c09]/85 px-3.5 py-2 shadow-lg">
        <div className="flex items-center gap-2.5 text-xs">
          <span
            data-testid="wheel-status-text"
            className={`font-semibold tracking-tight ${
              spinPhase === 'settled'
                ? 'text-[#f6e3a8]'
                : isSpinning
                  ? 'text-[#f2c464]'
                  : 'text-[#d7cab8]'
            }`}
          >
            {getStatusText(spinPhase, triggeredByName)}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs font-numeric">
          <span className="text-[#b8a995]">
            내 배팅{' '}
            <strong className="font-bold text-[#f7f0df]">
              {formatKRW(myStake)}
            </strong>
          </span>
          <span aria-hidden="true" className="hidden text-white/20 sm:inline">
            /
          </span>
          <span className="hidden text-[#b8a995] sm:inline">
            잔액{' '}
            <strong className="font-bold text-[#f6e3a8]">
              {formatKRW(balance)}
            </strong>
          </span>
        </div>
      </div>

      {/* Bottom Dock */}
      <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-2.5 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
        {/* Camera Angle Toggle */}
        <div
          role="group"
          aria-label="카메라 앵글 전환"
          className="pointer-events-auto flex items-center gap-1 rounded-xl border border-[#d4af37]/25 bg-[#120c09]/88 p-1 shadow-lg"
        >
          <span className="flex items-center pl-2 pr-1 text-[#b8a995]">
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          {CAMERA_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeCamera(opt.id)}
              aria-pressed={cameraMode === opt.id}
              className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                cameraMode === opt.id
                  ? 'bg-[#d4af37] text-[#140e0a]'
                  : 'text-[#cfc3b2] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Idle Action Bar if user switched manually to 3D Wheel before spinning */}
        {spinPhase === 'idle' ? (
          <div className="pointer-events-auto flex w-full items-center gap-1.5">
            <button
              type="button"
              onClick={onReturnToTable}
              className="flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-white/15 bg-[#16100d]/92 px-3 text-xs font-semibold text-[#e6ddd0] transition-colors hover:bg-[#231915] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>테이블</span>
            </button>
            {requireAllReady ? (
              <button
                type="button"
                onClick={onToggleReady}
                className={`flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-3 text-xs font-extrabold transition-colors cursor-pointer ${
                  isReady
                    ? 'border-[#34d399] bg-[#10b981] text-[#071f16]'
                    : 'border-[#34d399]/55 bg-[#092a1e]/92 text-[#a7f3d0]'
                }`}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>{isReady ? '레디 완료' : '레디'}</span>
              </button>
            ) : null}
            <SpinPowerButton
              onSpin={onQuickSpin}
              disabled={requireAllReady && !allOnlineReady}
              idleLabel={
                !requireAllReady || allOnlineReady
                  ? '스핀 시작'
                  : `대기 ${readyCount}/${Math.max(1, onlineCount)}`
              }
              testId="wheel-spin-start-btn"
              className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl px-3 text-xs shadow-[0_6px_18px_rgba(212,175,55,0.3)] sm:text-sm"
            />
          </div>
        ) : null}

        {/* Post-Spin Result Card with Multi-Player Round Summary */}
        {showResultCard && winningNumber !== null && winColor !== null ? (
          <section
            data-testid="spin-result-card"
            aria-label="스핀 결과"
            className="pointer-events-auto w-full rounded-2xl border border-[#d4af37]/40 bg-[#120c09]/92 p-4 shadow-[0_16px_40px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between gap-3">
              {/* Winning Number Medallion + Attributes */}
              <div className="flex items-center gap-3">
                <div
                  data-testid="winning-number-value"
                  className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 font-display text-3xl font-bold shadow-inner ${medallionBg}`}
                >
                  {winningNumber}
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium text-[#cbbda9]">
                    당첨 번호
                  </span>
                  <span className="text-sm font-bold text-[#f7f0df]">
                    {getColorLabelKo(winColor)}
                    {winningNumber === 0
                      ? ' · 제로 (0)'
                      : ` · ${winningNumber % 2 === 0 ? '짝수' : '홀수'} · ${
                          winningNumber <= 18 ? '1-18' : '19-36'
                        }`}
                  </span>
                </div>
              </div>

              {/* Personal Payout Highlight */}
              <div className="flex flex-col items-end font-numeric">
                <span className="text-[11px] text-[#b8a995]">
                  {!playerSettlement || playerSettlement.totalStake === 0
                    ? '관전 스핀'
                    : playerSettlement.totalReturn > 0
                      ? '내 당첨금'
                      : '내 결과'}
                </span>
                <span
                  data-testid="payout-amount"
                  className={`text-lg font-extrabold ${
                    playerSettlement && playerSettlement.totalReturn > 0
                      ? 'text-[#f6d978]'
                      : 'text-[#b8a995]'
                  }`}
                >
                  {!playerSettlement || playerSettlement.totalStake === 0
                    ? '₩0'
                    : playerSettlement.totalReturn > 0
                      ? `+${formatKRW(playerSettlement.totalReturn)}`
                      : formatKRW(-playerSettlement.totalStake)}
                </span>
              </div>
            </div>

            {/* Personal Winning Bets Breakdown */}
            {playerSettlement && playerSettlement.totalStake > 0 ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-white/10 pt-2 text-xs">
                <span className="text-[#b8a995]">
                  {playerSettlement.winningLabels.length > 0
                    ? playerSettlement.winningLabels.slice(0, 3).join(' · ')
                    : '당첨된 배팅이 없습니다'}
                </span>
                <span
                  className={`font-semibold font-numeric ${
                    playerSettlement.netProfit >= 0
                      ? 'text-[#6ee7b7]'
                      : 'text-[#fca5a5]'
                  }`}
                >
                  순수익 {playerSettlement.netProfit >= 0 ? '+' : ''}
                  {formatKRW(playerSettlement.netProfit)}
                </span>
              </div>
            ) : null}

            {/* Participating Friends Leaderboard */}
            {roundSummary && roundSummary.entries.length > 0 ? (
              <div
                data-testid="round-friends-summary"
                className="mt-2.5 max-h-[110px] space-y-1 overflow-y-auto border-t border-white/10 pt-2"
              >
                <div className="text-[11px] font-semibold text-[#cbbda9]">
                  참여 친구 정산
                </div>
                {roundSummary.entries.map((entry) => (
                  <div
                    key={entry.seatId}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="flex items-center gap-1.5 text-[#f7f0df]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="font-semibold">{entry.name}</span>
                      <span className="text-[11px] text-[#9b8d7a] font-numeric">
                        ({formatKRW(entry.totalStake)})
                      </span>
                    </span>
                    <span
                      className={`font-bold font-numeric ${
                        entry.netProfit > 0
                          ? 'text-[#6ee7b7]'
                          : entry.netProfit < 0
                            ? 'text-[#fca5a5]'
                            : 'text-[#d7cab8]'
                      }`}
                    >
                      {entry.netProfit >= 0 ? '+' : ''}
                      {formatKRW(entry.netProfit)}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Primary CTA: Return to Betting Table (Screen A) */}
            <button
              type="button"
              onClick={onReturnToTable}
              data-testid="return-to-table-btn"
              className="mt-3.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-4 text-sm font-extrabold text-[#140e0a] shadow-[0_6px_18px_rgba(212,175,55,0.3)] transition-transform hover:bg-[#e3c04f] active:scale-[0.98] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>다시 배팅하기</span>
            </button>
          </section>
        ) : null}
      </div>
    </div>
  );
}
