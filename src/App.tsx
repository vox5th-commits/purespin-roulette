import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/rouletteAudio';
import { BettingTableScreen } from './components/BettingTableScreen';
import { TopHeader, type ActiveScreen } from './components/TopHeader';
import { WheelHudScreen } from './components/WheelHudScreen';
import {
  clearBets,
  getTotalBetAmount,
  placeBet,
  rebetPrevious,
  settleBettingState,
  undoLastBet,
  type BettingState,
  type SpinSettlement,
} from './roulette/bets';
import { INITIAL_BALANCE } from './roulette/constants';
import type { SpinPhase } from './roulette/physics';
import { RouletteCanvas, type CameraMode } from './three/RouletteCanvas';

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('table');
  const [bettingState, setBettingState] = useState<BettingState>({
    balance: INITIAL_BALANCE,
    bets: {},
    history: [],
    lastSpinBets: {},
  });
  const [selectedChip, setSelectedChip] = useState<number>(10_000);
  const [lastPlacedBetId, setLastPlacedBetId] = useState<string | null>(null);
  const [recentNumbers, setRecentNumbers] = useState<number[]>([]);

  const [spinTrigger, setSpinTrigger] = useState<number>(0);
  const [spinPhase, setSpinPhase] = useState<SpinPhase>('idle');
  const [cameraMode, setCameraMode] = useState<CameraMode>('cinematic');
  const [settlement, setSettlement] = useState<SpinSettlement | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  // Keep latest bettingState in a ref for settlement callback without causing canvas re-binds
  const bettingStateRef = useRef(bettingState);
  bettingStateRef.current = bettingState;

  const isSpinning =
    spinPhase === 'rim_orbit' ||
    spinPhase === 'gravity_drop' ||
    spinPhase === 'deflector_chaos';

  // Mirror discrete app state to document.body for clean testability
  useEffect(() => {
    document.body.dataset.screen = activeScreen;
    document.body.dataset.spinPhase = spinPhase;
  }, [activeScreen, spinPhase]);

  useEffect(() => {
    return () => {
      soundEngine.dispose();
    };
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.setEnabled(next);
      if (next) {
        soundEngine.playUiTick();
      }
      return next;
    });
  }, []);

  const handleSelectChip = useCallback((value: number) => {
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setSelectedChip(value);
  }, []);

  const handlePlaceBet = useCallback(
    (betId: string) => {
      if (isSpinning) return;
      soundEngine.unlockIfEnabled();
      setBettingState((prev) => {
        const next = placeBet(prev, betId, selectedChip);
        if (next !== prev) {
          const stackCount = Math.max(
            1,
            Math.round((next.bets[betId] ?? selectedChip) / selectedChip)
          );
          soundEngine.playChipPlace(stackCount);
          setLastPlacedBetId(betId);
        }
        return next;
      });
    },
    [isSpinning, selectedChip]
  );

  const handleUndo = useCallback(() => {
    if (isSpinning) return;
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setBettingState((prev) => undoLastBet(prev));
  }, [isSpinning]);

  const handleClear = useCallback(() => {
    if (isSpinning) return;
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setBettingState((prev) => clearBets(prev));
    setLastPlacedBetId(null);
  }, [isSpinning]);

  const handleRebet = useCallback(() => {
    if (isSpinning) return;
    soundEngine.unlockIfEnabled();
    setBettingState((prev) => {
      const next = rebetPrevious(prev);
      if (next !== prev) {
        soundEngine.playChipPlace(2);
      }
      return next;
    });
  }, [isSpinning]);

  const handleStartSpin = useCallback(() => {
    if (isSpinning) return;
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setSettlement(null);
    setActiveScreen('wheel');
    setSpinPhase('rim_orbit');
    setSpinTrigger((c) => c + 1);
  }, [isSpinning]);

  const handleSwitchScreen = useCallback(
    (screen: ActiveScreen) => {
      if (isSpinning && screen === 'table') return;
      soundEngine.unlockIfEnabled();
      soundEngine.playUiTick();
      setActiveScreen(screen);
    },
    [isSpinning]
  );

  const handleReturnToTable = useCallback(() => {
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setActiveScreen('table');
    setSpinPhase('idle');
    setSettlement(null);
  }, []);

  const handleChangeCamera = useCallback((mode: CameraMode) => {
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setCameraMode(mode);
  }, []);

  const handlePhaseChange = useCallback((phase: SpinPhase) => {
    setSpinPhase(phase);
  }, []);

  const handleSettled = useCallback((winningNumber: number) => {
    const { nextState, settlement: result } = settleBettingState(
      bettingStateRef.current,
      winningNumber
    );
    setBettingState(nextState);
    setSettlement(result);
    setRecentNumbers((prev) => [winningNumber, ...prev].slice(0, 14));
    if (result.totalReturn > 0) {
      soundEngine.playWinChime();
    }
  }, []);

  const totalBet = getTotalBetAmount(bettingState.bets);
  const lastSpinTotal = getTotalBetAmount(bettingState.lastSpinBets);
  const canRebet =
    lastSpinTotal > 0 &&
    bettingState.balance + totalBet >= lastSpinTotal;

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#0d0a08]">
      {/* Persistent Sleek Top Header with Segmented Switcher & Sound Toggle */}
      <TopHeader
        activeScreen={activeScreen}
        onSwitchScreen={handleSwitchScreen}
        balance={bettingState.balance}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        isSpinning={isSpinning}
      />

      {/* Separated 2-Screen Viewport Container */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Screen A: Betting Table View (배팅 테이블) */}
        <div
          aria-hidden={activeScreen !== 'table'}
          className={`flex h-full w-full flex-col ${
            activeScreen === 'table' ? 'flex' : 'hidden'
          }`}
        >
          <BettingTableScreen
            bets={bettingState.bets}
            balance={bettingState.balance}
            selectedChip={selectedChip}
            canUndo={bettingState.history.length > 0}
            canRebet={canRebet}
            recentNumbers={recentNumbers}
            lastPlacedBetId={lastPlacedBetId}
            onSelectChip={handleSelectChip}
            onPlaceBet={handlePlaceBet}
            onUndo={handleUndo}
            onClear={handleClear}
            onRebet={handleRebet}
            onStartSpin={handleStartSpin}
          />
        </div>

        {/* Screen B: 3D Roulette Wheel View (3D 룰렛 휠) — Mounted once for zero WebGL teardown */}
        <div
          aria-hidden={activeScreen !== 'wheel'}
          className={`relative h-full w-full ${
            activeScreen === 'wheel' ? 'block' : 'hidden'
          }`}
        >
          <RouletteCanvas
            active={activeScreen === 'wheel'}
            spinTrigger={spinTrigger}
            cameraMode={cameraMode}
            onPhaseChange={handlePhaseChange}
            onSettled={handleSettled}
          />

          <WheelHudScreen
            spinPhase={spinPhase}
            totalBet={totalBet}
            balance={bettingState.balance}
            cameraMode={cameraMode}
            settlement={settlement}
            onChangeCamera={handleChangeCamera}
            onReturnToTable={handleReturnToTable}
            onQuickSpin={handleStartSpin}
          />
        </div>
      </div>
    </div>
  );
}
