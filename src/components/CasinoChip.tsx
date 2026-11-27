import { decomposeChipStack } from '../roulette/bets';
import {
  formatCompactKRW,
  type ChipDenomination,
} from '../roulette/constants';

interface ChipSelectorButtonProps {
  chip: ChipDenomination;
  selected: boolean;
  disabled?: boolean;
  onSelect: (value: number) => void;
}

/**
 * Tactile 3D-styled casino chip button for the denomination selector bar.
 */
export function ChipSelectorButton({
  chip,
  selected,
  disabled = false,
  onSelect,
}: ChipSelectorButtonProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(chip.value)}
      disabled={disabled}
      aria-label={chip.ariaLabel}
      aria-pressed={selected}
      className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6c86e] ${
        selected
          ? '-translate-y-1.5 scale-105 shadow-[0_10px_18px_rgba(0,0,0,0.65),0_0_0_2px_#e6c86e]'
          : 'shadow-[0_4px_10px_rgba(0,0,0,0.55)] hover:-translate-y-0.5 active:scale-95'
      } ${disabled ? 'cursor-not-allowed opacity-35' : 'cursor-pointer'}`}
      style={{
        background: `radial-gradient(circle at 32% 28%, ${chip.baseColor}, ${chip.accentColor})`,
      }}
    >
      {/* Authentic Casino Edge Stripes (dashed ring) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[2px] rounded-full border-[3px] border-dashed"
        style={{ borderColor: chip.rimColor }}
      />
      {/* Recessed Inner Inlay Medallion */}
      <span
        className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full border text-[11px] font-bold tracking-tight font-numeric shadow-inner"
        style={{
          backgroundColor: chip.baseColor,
          borderColor: `${chip.rimColor}aa`,
          color: chip.textColor,
        }}
      >
        {chip.shortLabel}
      </span>
    </button>
  );
}

interface PlacedChipStackProps {
  amount: number;
  compact?: boolean;
  denominations?: readonly ChipDenomination[];
}

/**
 * Renders 3D-styled stacked casino chips directly onto a wagered spot on the felt.
 */
export function PlacedChipStack({
  amount,
  compact = false,
  denominations,
}: PlacedChipStackProps) {
  if (amount <= 0) return null;
  const stack = decomposeChipStack(amount, denominations);
  const sizeClass = compact ? 'h-5 w-5 text-[8px]' : 'h-6 w-6 text-[9px]';

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none relative inline-flex items-center justify-center"
    >
      {stack.map((chip, idx) => {
        const isTop = idx === stack.length - 1;
        const offsetY = -idx * 2.5;
        return (
          <span
            key={`${chip.value}-${idx}`}
            className={`absolute flex items-center justify-center rounded-full border border-dashed font-bold leading-none font-numeric ${sizeClass}`}
            style={{
              transform: `translateY(${offsetY}px)`,
              backgroundColor: chip.baseColor,
              borderColor: chip.rimColor,
              color: chip.textColor,
              boxShadow:
                idx === 0
                  ? '0 3px 6px rgba(0,0,0,0.68)'
                  : '0 1.5px 2px rgba(0,0,0,0.5)',
              zIndex: idx + 1,
            }}
          >
            {isTop ? (
              <span className="whitespace-nowrap px-0.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]">
                {formatCompactKRW(amount)}
              </span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}
