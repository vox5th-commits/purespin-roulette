import { Play } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { soundEngine } from '../audio/rouletteAudio';

export interface SpinPowerButtonProps {
  onSpin: (power: number) => void;
  disabled?: boolean;
  className?: string;
  testId?: string;
  idleLabel?: string;
}

const MIN_POWER = 0.12;
const MAX_POWER = 1.0;
const DEFAULT_TAP_POWER = 0.55;
const HOLD_THRESHOLD_MS = 140;
const SWEEP_HALF_PERIOD_MS = 1150;

function computePingPongPower(heldMs: number): number {
  const chargeElapsed = Math.max(0, heldMs - HOLD_THRESHOLD_MS);
  const fullCycle = SWEEP_HALF_PERIOD_MS * 2;
  const phaseMs = chargeElapsed % fullCycle;
  const t =
    phaseMs <= SWEEP_HALF_PERIOD_MS
      ? phaseMs / SWEEP_HALF_PERIOD_MS
      : 1 - (phaseMs - SWEEP_HALF_PERIOD_MS) / SWEEP_HALF_PERIOD_MS;
  return MIN_POWER + t * (MAX_POWER - MIN_POWER);
}

function getChargeTier(power: number): {
  label: string;
  barColor: string;
} {
  if (power < 0.38) {
    return { label: '약함', barColor: '#3f8a63' };
  }
  if (power < 0.72) {
    return { label: '보통', barColor: '#d4af37' };
  }
  return { label: '강함', barColor: '#f39c2b' };
}

export function SpinPowerButton({
  onSpin,
  disabled = false,
  className = '',
  testId,
  idleLabel = '스핀 시작',
}: SpinPowerButtonProps) {
  const [isCharging, setIsCharging] = useState(false);
  const [chargePower, setChargePower] = useState(DEFAULT_TAP_POWER);

  const onSpinRef = useRef(onSpin);
  onSpinRef.current = onSpin;

  const isPressedRef = useRef(false);
  const pressStartMsRef = useRef(0);
  const currentPowerRef = useRef(DEFAULT_TAP_POWER);
  const lastAudioBucketRef = useRef(-1);
  const rafIdRef = useRef<number | null>(null);
  const suppressClickTimerRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);

  const cleanupListenersRef = useRef<(() => void) | null>(null);

  const stopChargeLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    cleanupListenersRef.current?.();
    cleanupListenersRef.current = null;
    isPressedRef.current = false;
    lastAudioBucketRef.current = -1;
    setIsCharging(false);
  }, []);

  useEffect(() => {
    return () => {
      stopChargeLoop();
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
    };
  }, [stopChargeLoop]);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (disabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      soundEngine.unlockIfEnabled();
      stopChargeLoop();

      isPressedRef.current = true;
      pressStartMsRef.current = performance.now();
      currentPowerRef.current = MIN_POWER;
      lastAudioBucketRef.current = -1;

      const stepLoop = () => {
        if (!isPressedRef.current) return;
        const heldMs = performance.now() - pressStartMsRef.current;

        if (heldMs >= HOLD_THRESHOLD_MS) {
          const nextPower = computePingPongPower(heldMs);
          currentPowerRef.current = nextPower;
          setIsCharging(true);
          setChargePower(nextPower);

          const bucket = Math.floor(nextPower * 8);
          if (bucket !== lastAudioBucketRef.current) {
            lastAudioBucketRef.current = bucket;
            soundEngine.playChargeStep(nextPower);
          }
        }

        rafIdRef.current = window.requestAnimationFrame(stepLoop);
      };

      const handleWindowPointerUp = () => {
        if (!isPressedRef.current) return;
        const heldMs = performance.now() - pressStartMsRef.current;
        const finalPower =
          heldMs >= HOLD_THRESHOLD_MS
            ? computePingPongPower(heldMs)
            : DEFAULT_TAP_POWER;

        stopChargeLoop();
        suppressNextClickRef.current = true;
        if (suppressClickTimerRef.current !== null) {
          window.clearTimeout(suppressClickTimerRef.current);
        }
        suppressClickTimerRef.current = window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 120);

        soundEngine.playBallRelease(finalPower);
        onSpinRef.current(finalPower);
      };

      const handleWindowPointerCancel = () => {
        stopChargeLoop();
      };

      window.addEventListener('pointerup', handleWindowPointerUp);
      window.addEventListener('pointercancel', handleWindowPointerCancel);
      cleanupListenersRef.current = () => {
        window.removeEventListener('pointerup', handleWindowPointerUp);
        window.removeEventListener('pointercancel', handleWindowPointerCancel);
      };

      rafIdRef.current = window.requestAnimationFrame(stepLoop);
    },
    [disabled, stopChargeLoop]
  );

  const handleClick = useCallback(() => {
    if (disabled) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    soundEngine.unlockIfEnabled();
    soundEngine.playBallRelease(DEFAULT_TAP_POWER);
    onSpinRef.current(DEFAULT_TAP_POWER);
  }, [disabled]);

  const pct = Math.round(chargePower * 100);
  const tier = getChargeTier(chargePower);

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onContextMenu={(e) => e.preventDefault()}
      data-testid={testId}
      data-charging={isCharging ? 'true' : 'false'}
      data-charge-power={
        isCharging ? chargePower.toFixed(2) : DEFAULT_TAP_POWER.toFixed(2)
      }
      data-charge-tier={isCharging ? tier.label : '기본'}
      aria-label="스핀 시작"
      title="짧게 탭하면 기본 스핀, 길게 누르면 강도를 조절합니다"
      className={`relative select-none touch-none overflow-hidden transition-transform ${
        disabled
          ? 'cursor-not-allowed bg-[#3d3124] text-[#9b8d7a] opacity-70'
          : isCharging
            ? 'cursor-pointer scale-[0.98] bg-[#221712] text-[#fff8e7] ring-2 ring-[#f5df93]'
            : 'cursor-pointer bg-[#d4af37] text-[#140e0a] hover:bg-[#e3c04f] active:scale-[0.98]'
      } ${className}`}
    >
      {/* Dynamic Hold-to-Charge Gauge Fill */}
      {isCharging ? (
        <>
          <span
            aria-hidden="true"
            style={{
              width: `${pct}%`,
              backgroundColor: tier.barColor,
            }}
            className="pointer-events-none absolute inset-y-0 left-0 opacity-90"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1.5 left-1/3 w-px bg-black/25"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1.5 left-2/3 w-px bg-black/25"
          />
        </>
      ) : null}

      <span className="relative z-10 flex items-center justify-center gap-1.5 whitespace-nowrap">
        <Play className="h-4 w-4 shrink-0 fill-current" aria-hidden="true" />
        {isCharging ? (
          <span className="font-extrabold tracking-tight font-numeric drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
            {tier.label} · {pct}%
          </span>
        ) : (
          <span className="font-extrabold tracking-tight">{idleLabel}</span>
        )}
      </span>
    </button>
  );
}
