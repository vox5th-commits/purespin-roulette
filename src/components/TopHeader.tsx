import { RefreshCw, SlidersHorizontal, Trophy, Users, Volume2, VolumeX } from 'lucide-react';
import { formatKRW } from '../roulette/constants';
import type { PublicPlayerState } from '../roulette/multiplayer';

export type ActiveScreen = 'table' | 'wheel';

interface TopHeaderProps {
  activeScreen: ActiveScreen;
  onSwitchScreen: (screen: ActiveScreen) => void;
  currentPlayer: PublicPlayerState | null;
  onOpenSeatPicker: () => void;
  onOpenStats: () => void;
  onOpenAdmin: () => void;
  canRecharge: boolean;
  onRecharge: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isSpinning: boolean;
}

export function TopHeader({
  activeScreen,
  onSwitchScreen,
  currentPlayer,
  onOpenSeatPicker,
  onOpenStats,
  onOpenAdmin,
  canRecharge,
  onRecharge,
  soundEnabled,
  onToggleSound,
  isSpinning,
}: TopHeaderProps) {
  const balance = currentPlayer?.balance ?? 0;

  return (
    <header className="z-30 flex h-[52px] w-full shrink-0 items-center justify-between gap-1 border-b border-[#d4af37]/25 bg-[#120c09]/95 px-2 sm:gap-2 sm:px-5">
      {/* Segmented View Switcher: 배팅 테이블 | 3D 룰렛 휠 */}
      <nav
        role="tablist"
        aria-label="화면 전환"
        className="flex shrink-0 items-center rounded-lg border border-[#d4af37]/25 bg-[#090605] p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeScreen === 'table'}
          disabled={isSpinning}
          onClick={() => onSwitchScreen('table')}
          className={`min-h-[34px] whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors sm:px-3.5 sm:text-sm ${
            activeScreen === 'table'
              ? 'bg-[#d4af37] text-[#140e0a] shadow-sm'
              : 'text-[#cfc3b2] hover:text-white'
          } ${isSpinning ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
        >
          배팅 테이블
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeScreen === 'wheel'}
          onClick={() => onSwitchScreen('wheel')}
          className={`min-h-[34px] whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors sm:px-3.5 sm:text-sm ${
            activeScreen === 'wheel'
              ? 'bg-[#d4af37] text-[#140e0a] shadow-sm'
              : 'text-[#cfc3b2] hover:text-white'
          } cursor-pointer`}
        >
          3D 룰렛 휠
        </button>
      </nav>

      {/* Right Zone: Stats + Seat Switcher + Balance + Sound */}
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        <button
          type="button"
          data-testid="stats-btn"
          onClick={onOpenStats}
          aria-label="누적 정산표 및 전적 보기"
          className="flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-[#d4af37]/30 bg-[#1b130f] px-1.5 py-1 text-[11px] font-semibold text-[#e6c86e] transition-colors hover:border-[#d4af37]/75 hover:bg-[#261b15] sm:px-2.5 sm:text-xs"
        >
          <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>전적</span>
        </button>

        <button
          type="button"
          data-testid="header-admin-btn"
          onClick={onOpenAdmin}
          aria-label="관리자 설정 열기"
          title="관리자 설정"
          className="flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-[#1b130f] px-1.5 py-1 text-[11px] font-semibold text-[#d7cab8] transition-colors hover:border-[#d4af37]/60 hover:text-[#f6e3a8] sm:px-2 sm:text-xs"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline">관리</span>
        </button>

        {currentPlayer ? (
          <button
            type="button"
            data-testid="current-seat-btn"
            disabled={isSpinning}
            onClick={onOpenSeatPicker}
            aria-label={`현재 플레이어 ${currentPlayer.name}, 자리 변경`}
            className={`flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#d4af37]/35 bg-[#1b130f] px-1.5 py-1 text-[11px] font-bold text-[#fff8eb] transition-colors sm:gap-1.5 sm:px-2.5 sm:text-xs ${
              isSpinning
                ? 'cursor-not-allowed opacity-55'
                : 'cursor-pointer hover:border-[#d4af37]/75 hover:bg-[#261b15]'
            }`}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5"
              style={{ backgroundColor: currentPlayer.color }}
            />
            <span>{currentPlayer.shortName}</span>
            <span className="hidden sm:inline">
              {currentPlayer.name.slice(currentPlayer.shortName.length)}
            </span>
            <Users className="hidden h-3 w-3 text-[#cbbda9] sm:inline" aria-hidden="true" />
          </button>
        ) : null}

        <div className="flex shrink-0 flex-col items-end leading-tight">
          <span className="text-[9px] font-medium text-[#b5a38d] sm:text-[10px]">보유</span>
          <span
            data-testid="header-balance"
            className="text-[11px] font-bold text-[#f6e3a8] font-numeric sm:text-sm"
          >
            {formatKRW(balance)}
          </span>
        </div>

        {canRecharge && !isSpinning ? (
          <button
            type="button"
            data-testid="recharge-btn"
            onClick={onRecharge}
            aria-label="보유 머니 기본 판돈으로 리필"
            className="flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-[#34d399]/50 bg-[#064e3b]/80 px-1.5 py-1 text-[11px] font-bold text-[#a7f3d0] transition-colors hover:bg-[#065f46] sm:px-2"
          >
            <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>리필</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggleSound}
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? '사운드 끄기' : '사운드 켜기'}
          className={`flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-1.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer sm:px-2.5 sm:text-xs ${
            soundEnabled
              ? 'border-[#d4af37]/60 bg-[#d4af37]/15 text-[#f6e3a8]'
              : 'border-white/15 bg-[#1d1512] text-[#b5a38d] hover:text-white'
          }`}
        >
          {soundEnabled ? (
            <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">사운드 {soundEnabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>
    </header>
  );
}
