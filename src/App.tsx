import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from './audio/rouletteAudio';
import { AdminPage } from './components/AdminPage';
import { BettingTableScreen } from './components/BettingTableScreen';
import { SeatLobbyModal } from './components/SeatLobbyModal';
import { StatsModal } from './components/StatsModal';
import { TopHeader, type ActiveScreen } from './components/TopHeader';
import { WheelHudScreen } from './components/WheelHudScreen';
import { useRouletteSocket } from './hooks/useRouletteSocket';
import { getChipDenominations } from './roulette/constants';
import { SEAT_BY_ID } from './roulette/multiplayer';
import type { SpinPhase } from './roulette/physics';
import {
  RouletteCanvas,
  type CameraMode,
  type SpinLaunchConfig,
} from './three/RouletteCanvas';

function isAdminPathname(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/');
}

export default function App() {
  const {
    roomState,
    selectedSeatId,
    connected,
    errorMessage,
    selectSeat,
    leaveSeat,
    placeBet,
    undoBet,
    clearBets,
    rebet,
    recharge,
    setReady,
    startSpin,
  } = useRouletteSocket();

  const [adminMode, setAdminMode] = useState<boolean>(() => isAdminPathname());
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('table');
  const [selectedChip, setSelectedChip] = useState<number>(10_000);
  const [lastPlacedBetId, setLastPlacedBetId] = useState<string | null>(null);
  const [spinPhase, setSpinPhase] = useState<SpinPhase>('idle');
  const [cameraMode, setCameraMode] = useState<CameraMode>('cinematic');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [statsOpen, setStatsOpen] = useState<boolean>(false);
  const [dismissedError, setDismissedError] = useState<string | null>(null);

  const [activeSpinConfig, setActiveSpinConfig] = useState<SpinLaunchConfig | null>(null);
  const [viewingRoundId, setViewingRoundId] = useState<number | null>(null);
  const [locallySettledRoundId, setLocallySettledRoundId] = useState<number | null>(null);
  const [localWinningNumber, setLocalWinningNumber] = useState<number | null>(null);
  const lastSeenRoundIdRef = useRef<number>(-1);
  const winChimePlayedRoundRef = useRef<number>(-1);

  const chipDenominations = useMemo(
    () => getChipDenominations(roomState?.settings?.chipPreset),
    [roomState?.settings?.chipPreset]
  );

  // Keep selectedChip aligned with active room chip preset
  useEffect(() => {
    if (!chipDenominations.some((c) => c.value === selectedChip)) {
      const midChip = chipDenominations[Math.min(2, chipDenominations.length - 1)];
      if (midChip) setSelectedChip(midChip.value);
    }
  }, [chipDenominations, selectedChip]);

  // Sync browser back/forward navigation with /admin view
  useEffect(() => {
    const onPopState = () => {
      setAdminMode(isAdminPathname());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (errorMessage) {
      setDismissedError(null);
    }
  }, [errorMessage]);

  const openAdminPage = useCallback(() => {
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    if (!isAdminPathname()) {
      window.history.pushState(null, '', '/admin');
    }
    setAdminMode(true);
  }, []);

  const closeAdminPage = useCallback(() => {
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    if (isAdminPathname()) {
      window.history.pushState(null, '', '/');
    }
    setAdminMode(false);
  }, []);

  const currentPlayer = useMemo(() => {
    if (!roomState || !selectedSeatId) return null;
    return roomState.players.find((p) => p.id === selectedSeatId) ?? null;
  }, [roomState, selectedSeatId]);

  const currentPlayerRef = useRef(currentPlayer);
  currentPlayerRef.current = currentPlayer;

  const isLocalSpinning =
    spinPhase === 'rim_orbit' ||
    spinPhase === 'gravity_drop' ||
    spinPhase === 'deflector_chaos';

  const isTableSpinning = roomState?.phase === 'spinning' || isLocalSpinning;

  // Synchronize shared server spin launch across all connected players
  useEffect(() => {
    const spin = roomState?.activeSpin;
    if (!spin || !selectedSeatId) return;
    if (spin.roundId !== lastSeenRoundIdRef.current) {
      lastSeenRoundIdRef.current = spin.roundId;
      setViewingRoundId(spin.roundId);
      setLocallySettledRoundId(null);
      setLocalWinningNumber(null);
      setSpinPhase('rim_orbit');
      setActiveSpinConfig({
        roundId: spin.roundId,
        seed: spin.seed,
        power: spin.power,
        startWheelAngle: spin.startWheelAngle,
        startedAt: spin.startedAt,
      });
      setActiveScreen('wheel');
    }
  }, [roomState?.activeSpin, selectedSeatId]);

  // Mirror discrete app state to document.body for clean testability
  useEffect(() => {
    document.body.dataset.screen = adminMode ? 'admin' : activeScreen;
    document.body.dataset.spinPhase = spinPhase;
    document.body.dataset.seatId = selectedSeatId ?? '';
  }, [adminMode, activeScreen, spinPhase, selectedSeatId]);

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
      if (isTableSpinning || !currentPlayer) return;
      if (currentPlayer.balance < selectedChip) return;
      soundEngine.unlockIfEnabled();
      const nextCount = Math.max(
        1,
        Math.round(((currentPlayer.bets[betId] ?? 0) + selectedChip) / selectedChip)
      );
      soundEngine.playChipPlace(nextCount);
      setLastPlacedBetId(betId);
      placeBet(betId, selectedChip);
    },
    [isTableSpinning, currentPlayer, selectedChip, placeBet]
  );

  const handleUndo = useCallback(() => {
    if (isTableSpinning) return;
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    undoBet();
  }, [isTableSpinning, undoBet]);

  const handleClear = useCallback(() => {
    if (isTableSpinning) return;
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setLastPlacedBetId(null);
    clearBets();
  }, [isTableSpinning, clearBets]);

  const handleRebet = useCallback(() => {
    if (isTableSpinning) return;
    soundEngine.unlockIfEnabled();
    soundEngine.playChipPlace(2);
    rebet();
  }, [isTableSpinning, rebet]);

  const handleToggleReady = useCallback(() => {
    if (isTableSpinning || !currentPlayerRef.current) return;
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setReady(!currentPlayerRef.current.ready);
  }, [isTableSpinning, setReady]);

  const handleStartSpin = useCallback(
    (power = 0.55) => {
      if (isTableSpinning) return;
      soundEngine.unlockIfEnabled();
      startSpin(power);
    },
    [isTableSpinning, startSpin]
  );

  const handleSwitchScreen = useCallback(
    (screen: ActiveScreen) => {
      if (isTableSpinning && screen === 'table') return;
      soundEngine.unlockIfEnabled();
      soundEngine.playUiTick();
      setActiveScreen(screen);
    },
    [isTableSpinning]
  );

  const handleReturnToTable = useCallback(() => {
    if (isTableSpinning) return;
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setActiveScreen('table');
    setSpinPhase('idle');
    setViewingRoundId(null);
  }, [isTableSpinning]);

  const handleChangeCamera = useCallback((mode: CameraMode) => {
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    setCameraMode(mode);
  }, []);

  const handlePhaseChange = useCallback((phase: SpinPhase) => {
    setSpinPhase(phase);
  }, []);

  const handleSettled = useCallback(
    (winningNumber: number, _pocketIndex: number, roundId: number) => {
      setLocalWinningNumber(winningNumber);
      setLocallySettledRoundId(roundId);
    },
    []
  );

  const handleSelectSeat = useCallback(
    (seatId: Parameters<typeof selectSeat>[0]) => {
      soundEngine.unlockIfEnabled();
      soundEngine.playUiTick();
      lastSeenRoundIdRef.current = -1;
      setActiveScreen('table');
      setSpinPhase('idle');
      setViewingRoundId(null);
      setLocallySettledRoundId(null);
      setLocalWinningNumber(null);
      setLastPlacedBetId(null);
      selectSeat(seatId);
    },
    [selectSeat]
  );

  const handleLeaveSeat = useCallback(() => {
    soundEngine.unlockIfEnabled();
    soundEngine.playUiTick();
    lastSeenRoundIdRef.current = -1;
    setActiveScreen('table');
    setSpinPhase('idle');
    setViewingRoundId(null);
    setLocallySettledRoundId(null);
    setLocalWinningNumber(null);
    setLastPlacedBetId(null);
    leaveSeat();
  }, [leaveSeat]);

  const players = roomState?.players ?? [];
  const bets = currentPlayer?.bets ?? {};
  const balance = currentPlayer?.balance ?? 0;
  const totalBet = currentPlayer?.totalBet ?? 0;
  const minChipValue = chipDenominations[0]?.value ?? 1000;
  const canRecharge = balance + totalBet < minChipValue;
  const requireAllReady = roomState?.settings?.requireAllReady ?? true;
  const maxBetPerRound = roomState?.settings?.maxBetPerRound ?? 0;

  const triggeredByName =
    roomState?.activeSpin?.triggeredBySeatId
      ? SEAT_BY_ID[roomState.activeSpin.triggeredBySeatId]?.name ?? null
      : null;

  const matchingRoundSummary =
    viewingRoundId !== null &&
    roomState?.lastRoundSummary?.roundId === viewingRoundId
      ? roomState.lastRoundSummary
      : null;

  const matchingPlayerSettlement =
    viewingRoundId !== null &&
    currentPlayer?.lastSettlement?.roundId === viewingRoundId
      ? currentPlayer.lastSettlement
      : null;

  const showResultCard =
    spinPhase === 'settled' &&
    viewingRoundId !== null &&
    locallySettledRoundId === viewingRoundId;

  useEffect(() => {
    if (
      showResultCard &&
      viewingRoundId !== null &&
      matchingPlayerSettlement &&
      matchingPlayerSettlement.totalReturn > 0 &&
      winChimePlayedRoundRef.current !== viewingRoundId
    ) {
      winChimePlayedRoundRef.current = viewingRoundId;
      soundEngine.playWinChime();
    }
  }, [showResultCard, viewingRoundId, matchingPlayerSettlement]);

  if (adminMode) {
    return (
      <AdminPage
        roomState={roomState}
        token={adminToken}
        onTokenChange={setAdminToken}
        onBackToGame={closeAdminPage}
      />
    );
  }

  if (!selectedSeatId) {
    return (
      <SeatLobbyModal
        players={roomState?.players}
        connected={connected}
        defaultBalance={roomState?.settings?.defaultBalance}
        onSelectSeat={handleSelectSeat}
        onOpenAdmin={openAdminPage}
      />
    );
  }

  const visibleError =
    errorMessage && errorMessage !== dismissedError ? errorMessage : null;

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#0d0a08]">
      {/* Persistent Top Header */}
      <TopHeader
        activeScreen={activeScreen}
        onSwitchScreen={handleSwitchScreen}
        currentPlayer={currentPlayer}
        onOpenSeatPicker={handleLeaveSeat}
        onOpenStats={() => setStatsOpen(true)}
        onOpenAdmin={openAdminPage}
        canRecharge={canRecharge}
        onRecharge={recharge}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        isSpinning={isTableSpinning}
      />

      {visibleError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-red-400/35 bg-red-950/90 px-3 py-1.5 text-xs text-red-100"
        >
          <span>{visibleError}</span>
          <button
            type="button"
            onClick={() => setDismissedError(visibleError)}
            className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-bold text-red-200 hover:bg-red-900/60"
          >
            닫기
          </button>
        </div>
      ) : null}

      {/* Separated 2-Screen Viewport Container */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Screen A: Shared 8-Player Betting Table */}
        <div
          aria-hidden={activeScreen !== 'table'}
          className={`flex h-full w-full flex-col ${
            activeScreen === 'table' ? 'flex' : 'hidden'
          }`}
        >
          <BettingTableScreen
            players={players}
            currentSeatId={selectedSeatId}
            bets={bets}
            balance={balance}
            selectedChip={selectedChip}
            canUndo={currentPlayer?.canUndo ?? false}
            canRebet={currentPlayer?.canRebet ?? false}
            isTableSpinning={isTableSpinning}
            recentNumbers={roomState?.recentNumbers ?? []}
            lastPlacedBetId={lastPlacedBetId}
            isReady={currentPlayer?.ready ?? false}
            allOnlineReady={roomState?.allOnlineReady ?? false}
            requireAllReady={requireAllReady}
            readyCount={roomState?.readyCount ?? 0}
            onlineCount={roomState?.onlineCount ?? 1}
            chipDenominations={chipDenominations}
            maxBetPerRound={maxBetPerRound}
            onSelectChip={handleSelectChip}
            onPlaceBet={handlePlaceBet}
            onUndo={handleUndo}
            onClear={handleClear}
            onRebet={handleRebet}
            onToggleReady={handleToggleReady}
            onStartSpin={handleStartSpin}
            onOpenStats={() => setStatsOpen(true)}
          />
        </div>

        {/* Screen B: Synchronized 3D Roulette Wheel View */}
        <div
          aria-hidden={activeScreen !== 'wheel'}
          className={`relative h-full w-full ${
            activeScreen === 'wheel' ? 'block' : 'hidden'
          }`}
        >
          <RouletteCanvas
            active={activeScreen === 'wheel'}
            spinConfig={activeSpinConfig}
            cameraMode={cameraMode}
            onPhaseChange={handlePhaseChange}
            onSettled={handleSettled}
          />

          <WheelHudScreen
            spinPhase={spinPhase}
            totalBet={totalBet}
            balance={balance}
            cameraMode={cameraMode}
            triggeredByName={triggeredByName}
            fallbackWinningNumber={localWinningNumber}
            playerSettlement={matchingPlayerSettlement}
            roundSummary={matchingRoundSummary}
            showResultCard={showResultCard}
            isReady={currentPlayer?.ready ?? false}
            allOnlineReady={roomState?.allOnlineReady ?? false}
            requireAllReady={requireAllReady}
            readyCount={roomState?.readyCount ?? 0}
            onlineCount={roomState?.onlineCount ?? 1}
            onChangeCamera={handleChangeCamera}
            onReturnToTable={handleReturnToTable}
            onToggleReady={handleToggleReady}
            onQuickSpin={handleStartSpin}
          />
        </div>
      </div>

      <StatsModal
        open={statsOpen}
        players={players}
        roundHistory={roomState?.roundHistory ?? []}
        currentSeatId={selectedSeatId}
        onClose={() => setStatsOpen(false)}
      />
    </div>
  );
}
