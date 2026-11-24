import { Volume2, VolumeX } from 'lucide-react';
import { formatKRW } from '../roulette/constants';

export type ActiveScreen = 'table' | 'wheel';

interface TopHeaderProps {
  activeScreen: ActiveScreen;
  onSwitchScreen: (screen: ActiveScreen) => void;
  balance: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isSpinning: boolean;
}

export function TopHeader({
  activeScreen,
  onSwitchScreen,
  balance,
  soundEnabled,
  onToggleSound,
  isSpinning,
}: TopHeaderProps) {
  return (
    <header className="z-30 flex h-[54px] w-full shrink-0 items-center justify-between gap-2 border-b border-[#d4af37]/25 bg-[#120c09]/95 px-3 sm:px-5">
      {/* Segmented View Switcher: 배팅 테이블 | 3D 룰렛 휠 */}
      <nav
        role="tablist"
        aria-label="화면 전환"
        className="flex items-center rounded-lg border border-[#d4af37]/25 bg-[#090605] p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeScreen === 'table'}
          disabled={isSpinning}
          onClick={() => onSwitchScreen('table')}
          className={`min-h-[36px] whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3.5 sm:text-sm ${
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
          className={`min-h-[36px] whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3.5 sm:text-sm ${
            activeScreen === 'wheel'
              ? 'bg-[#d4af37] text-[#140e0a] shadow-sm'
              : 'text-[#cfc3b2] hover:text-white'
          } cursor-pointer`}
        >
          3D 룰렛 휠
        </button>
      </nav>

      {/* Right Zone: Balance Readout + Prominent Sound ON/OFF Toggle */}
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="flex flex-col items-end leading-tight">
          <span className="text-[10px] font-medium text-[#b5a38d]">보유</span>
          <span
            data-testid="header-balance"
            className="text-xs font-bold text-[#f6e3a8] font-numeric sm:text-sm"
          >
            {formatKRW(balance)}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? '사운드 끄기' : '사운드 켜기'}
          className={`flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer sm:px-2.5 sm:text-xs ${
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
          <span>사운드 {soundEnabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>
    </header>
  );
}
