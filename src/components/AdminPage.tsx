import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  CHIP_PRESETS,
  MAX_DEFAULT_BALANCE,
  MIN_DEFAULT_BALANCE,
  formatCompactKRW,
  formatKRW,
  type ChipPresetId,
} from '../roulette/constants';
import type { PublicRoomState, SeatId } from '../roulette/multiplayer';

interface AdminPageProps {
  roomState: PublicRoomState | null;
  token: string | null;
  onTokenChange: (token: string | null) => void;
  onBackToGame: () => void;
}

interface AdminStatusResponse {
  configured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  authenticated: boolean;
}

const DEFAULT_BALANCE_PRESETS = [
  100_000,
  500_000,
  1_000_000,
  3_000_000,
  5_000_000,
  10_000_000,
] as const;

const MAX_BET_PRESETS = [0, 100_000, 500_000, 1_000_000] as const;

export function AdminPage({
  roomState,
  token,
  onTokenChange,
  onBackToGame,
}: AdminPageProps) {
  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [defaultBalanceInput, setDefaultBalanceInput] = useState<string>('1000000');
  const [chipPreset, setChipPreset] = useState<ChipPresetId>('standard');
  const [maxBetInput, setMaxBetInput] = useState<string>('0');
  const [requireAllReady, setRequireAllReady] = useState<boolean>(true);
  const [settingsSyncedRound, setSettingsSyncedRound] = useState<string>('');

  const [editingSeatId, setEditingSeatId] = useState<SeatId | null>(null);
  const [seatBalanceInput, setSeatBalanceInput] = useState<string>('');
  const [confirmResetMode, setConfirmResetMode] = useState<'balances' | 'all' | null>(null);

  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/admin/status', { headers });
      if (res.ok) {
        const data = (await res.json()) as AdminStatusResponse;
        setStatus(data);
        if (token && !data.authenticated) {
          onTokenChange(null);
        }
      }
    } catch {
      setAuthError('서버 상태를 불러오지 못했습니다.');
    } finally {
      setStatusLoading(false);
    }
  }, [token, onTokenChange]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const s = roomState?.settings;
    if (!s) return;
    const key = `${s.defaultBalance}-${s.chipPreset}-${s.maxBetPerRound}-${s.requireAllReady}`;
    if (key !== settingsSyncedRound) {
      setDefaultBalanceInput(String(s.defaultBalance));
      setChipPreset(s.chipPreset);
      setMaxBetInput(String(s.maxBetPerRound));
      setRequireAllReady(s.requireAllReady);
      setSettingsSyncedRound(key);
    }
  }, [roomState?.settings, settingsSyncedRound]);

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcodeInput.length < 4) {
      setAuthError('비밀번호는 4자 이상 입력해 주세요.');
      return;
    }
    if (passcodeInput !== confirmInput) {
      setAuthError('비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error ?? '비밀번호 설정에 실패했습니다.');
        return;
      }
      setPasscodeInput('');
      setConfirmInput('');
      onTokenChange(data.token);
      setStatus({ configured: true, source: 'claimed', authenticated: true });
    } catch {
      setAuthError('네트워크 오류가 발생했습니다.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passcodeInput) {
      setAuthError('관리자 비밀번호를 입력해 주세요.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error ?? '인증에 실패했습니다.');
        return;
      }
      setPasscodeInput('');
      onTokenChange(data.token);
      setStatus((prev) =>
        prev ? { ...prev, authenticated: true } : { configured: true, source: 'claimed', authenticated: true }
      );
    } catch {
      setAuthError('네트워크 오류가 발생했습니다.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const callAdminPost = async (
    url: string,
    payload: Record<string, unknown>,
    successMessage: string
  ) => {
    if (!token) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (res.status === 401) {
        onTokenChange(null);
        setStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
        setAuthError(data.error ?? '세션이 만료되었습니다. 다시 로그인해 주세요.');
        return;
      }
      if (!res.ok) {
        setFeedback({ kind: 'err', text: data.error ?? '요청 처리에 실패했습니다.' });
        return;
      }
      setFeedback({ kind: 'ok', text: successMessage });
    } catch {
      setFeedback({ kind: 'err', text: '서버 통신 중 오류가 발생했습니다.' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveSettings = async (applyDefaultBalanceToAll: boolean) => {
    const parsedDefault = Number(defaultBalanceInput.replace(/[^0-9]/g, ''));
    const parsedMaxBet = Number(maxBetInput.replace(/[^0-9]/g, '') || '0');
    if (
      !Number.isFinite(parsedDefault) ||
      parsedDefault < MIN_DEFAULT_BALANCE ||
      parsedDefault > MAX_DEFAULT_BALANCE
    ) {
      setFeedback({
        kind: 'err',
        text: `기본 판돈은 ${formatKRW(MIN_DEFAULT_BALANCE)} ~ ${formatKRW(MAX_DEFAULT_BALANCE)} 사이여야 합니다.`,
      });
      return;
    }

    await callAdminPost(
      '/api/admin/settings',
      {
        defaultBalance: parsedDefault,
        chipPreset,
        maxBetPerRound: parsedMaxBet,
        requireAllReady,
        applyDefaultBalanceToAll,
      },
      applyDefaultBalanceToAll
        ? `설정을 저장하고 모든 친구의 보유 머니를 ${formatKRW(parsedDefault)}으로 맞췄습니다.`
        : '테이블 설정이 저장되었습니다.'
    );
  };

  const handleSetSeatBalance = async (seatId: SeatId) => {
    const parsed = Number(seatBalanceInput.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(parsed)) {
      setFeedback({ kind: 'err', text: '유효한 금액을 입력해 주세요.' });
      return;
    }
    await callAdminPost(
      '/api/admin/player-balance',
      { seatId, mode: 'set', amount: parsed },
      `보유 머니를 ${formatKRW(parsed)}으로 설정했습니다.`
    );
    setEditingSeatId(null);
  };

  const isSpinning = roomState?.phase === 'spinning';
  const currentDefaultBalance = roomState?.settings?.defaultBalance ?? 1_000_000;
  const players = roomState?.players ?? [];
  const isAuthenticated = Boolean(token && status?.authenticated);

  return (
    <main
      data-testid="admin-page"
      className="casino-felt-bg flex min-h-[100dvh] w-full flex-col overflow-y-auto bg-[#0d0907] text-[#fff8eb]"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex h-14 w-full items-center justify-between border-b border-[#d4af37]/30 bg-[#120c09]/95 px-3 backdrop-blur-sm sm:px-6">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="admin-back-btn"
            onClick={onBackToGame}
            className="flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#d4af37]/35 bg-[#1b130f] px-2.5 py-1 text-xs font-semibold text-[#f6e3a8] transition-colors hover:border-[#d4af37]/75 hover:bg-[#271b16]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>게임으로</span>
          </button>
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="h-4 w-4 text-[#e6c86e]" aria-hidden="true" />
            <h1 className="font-display text-sm font-bold text-[#fff8eb] sm:text-base">
              방장 · 관리자 설정
            </h1>
          </div>
        </div>

        {isAuthenticated ? (
          <button
            type="button"
            data-testid="admin-logout-btn"
            onClick={() => {
              onTokenChange(null);
              setStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
            }}
            className="flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#1f1612] px-2.5 py-1 text-xs font-semibold text-[#d7cab8] transition-colors hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>잠금</span>
          </button>
        ) : null}
      </header>

      <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-4 px-3 py-5 sm:px-6">
        {statusLoading ? (
          <section className="mahogany-surface flex flex-col items-center justify-center rounded-2xl border border-[#d4af37]/30 p-8 text-center">
            <p className="text-sm text-[#cbbda9]">관리자 설정 상태를 확인하는 중...</p>
          </section>
        ) : !isAuthenticated ? (
          <section className="mahogany-surface mx-auto w-full max-w-[420px] rounded-2xl border border-[#d4af37]/40 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.75)] sm:p-6">
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-[#d4af37]/45 bg-[#1b130e] text-[#e6c86e]">
                {status?.configured ? (
                  <Lock className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                )}
              </div>
              <h2 className="font-display text-lg font-bold text-[#fff8eb]">
                {status?.configured ? '관리자 비밀번호 인증' : '최초 관리자 비밀번호 설정'}
              </h2>
              <p className="mt-1.5 break-keep text-xs text-[#cbbda9]">
                {status?.configured
                  ? '기본 판돈, 칩 단위, 플레이어 머니를 관리하려면 비밀번호를 입력하세요.'
                  : '아직 관리자 비밀번호가 설정되지 않았습니다. 앞으로 사용할 비밀번호(4자 이상)를 먼저 등록하세요.'}
              </p>
            </div>

            <form
              onSubmit={status?.configured ? handleLoginSubmit : handleSetupSubmit}
              className="mt-5 flex flex-col gap-3"
            >
              <label className="flex flex-col gap-1 text-xs font-semibold text-[#e8dcc8]">
                <span>{status?.configured ? '비밀번호' : '새 관리자 비밀번호'}</span>
                <input
                  type="password"
                  data-testid="admin-password-input"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="4자 이상 입력"
                  autoComplete={status?.configured ? 'current-password' : 'new-password'}
                  className="h-11 rounded-lg border border-[#d4af37]/30 bg-[#0d0907] px-3 text-sm text-white outline-none focus:border-[#e6c86e]"
                />
              </label>

              {!status?.configured ? (
                <label className="flex flex-col gap-1 text-xs font-semibold text-[#e8dcc8]">
                  <span>비밀번호 확인</span>
                  <input
                    type="password"
                    data-testid="admin-password-confirm-input"
                    value={confirmInput}
                    onChange={(e) => setConfirmInput(e.target.value)}
                    placeholder="한 번 더 입력"
                    autoComplete="new-password"
                    className="h-11 rounded-lg border border-[#d4af37]/30 bg-[#0d0907] px-3 text-sm text-white outline-none focus:border-[#e6c86e]"
                  />
                </label>
              ) : null}

              {authError ? (
                <p
                  role="alert"
                  className="rounded-lg border border-red-400/35 bg-red-950/50 px-3 py-2 text-xs text-red-200"
                >
                  {authError}
                </p>
              ) : null}

              <button
                type="submit"
                data-testid="admin-auth-submit-btn"
                disabled={authSubmitting}
                className="mt-1 flex h-11 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-b from-[#f0d174] to-[#c49326] text-sm font-extrabold text-[#140e0a] shadow-md transition-opacity hover:brightness-105 disabled:opacity-50"
              >
                {authSubmitting
                  ? '확인 중...'
                  : status?.configured
                    ? '관리자 입장'
                    : '비밀번호 등록 후 입장'}
              </button>
            </form>
          </section>
        ) : (
          <>
            {feedback ? (
              <div
                role="status"
                data-testid="admin-feedback"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold sm:text-sm ${
                  feedback.kind === 'ok'
                    ? 'border-[#34d399]/50 bg-[#064e3b]/80 text-[#d1fae5]'
                    : 'border-red-400/50 bg-red-950/70 text-red-200'
                }`}
              >
                {feedback.text}
              </div>
            ) : null}

            {isSpinning ? (
              <div className="rounded-xl border border-amber-400/40 bg-amber-950/50 px-3.5 py-2.5 text-xs text-amber-200">
                현재 룰렛 스핀이 진행 중입니다. 정산이 완료되면 보유 머니·판돈 일괄 변경을 할 수 있습니다.
              </div>
            ) : null}

            {/* Section 1: Base Buy-in & Table Rules */}
            <section className="mahogany-surface rounded-2xl border border-[#d4af37]/35 p-4 shadow-lg sm:p-5">
              <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
                <div>
                  <h2 className="text-sm font-bold text-[#f6e3a8] sm:text-base">
                    기본 판돈 · 테이블 규칙
                  </h2>
                  <p className="text-[11px] text-[#cbbda9]">
                    시작 금액, 리필 기준 금액, 칩 단위, 스핀 규칙을 조절합니다.
                  </p>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-md border border-[#d4af37]/30 bg-[#120c09] px-2 py-0.5 text-[11px] font-semibold text-[#e6c86e] font-numeric">
                  현재 {formatCompactKRW(currentDefaultBalance)}
                </span>
              </div>

              {/* Default Balance */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="default-balance-input"
                  className="text-xs font-semibold text-[#ede3d2]"
                >
                  기본 판돈 (시작 / 리필 머니)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_BALANCE_PRESETS.map((amount) => {
                    const active = Number(defaultBalanceInput) === amount;
                    return (
                      <button
                        key={amount}
                        type="button"
                        onClick={() => setDefaultBalanceInput(String(amount))}
                        className={`min-h-[34px] cursor-pointer rounded-lg border px-2.5 text-xs font-bold font-numeric transition-colors ${
                          active
                            ? 'border-[#e6c86e] bg-[#d4af37] text-[#140e0a]'
                            : 'border-[#d4af37]/25 bg-[#120c09] text-[#e6ddd0] hover:border-[#d4af37]/60'
                        }`}
                      >
                        {formatCompactKRW(amount)}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="default-balance-input"
                    type="number"
                    min={MIN_DEFAULT_BALANCE}
                    max={MAX_DEFAULT_BALANCE}
                    step={10000}
                    data-testid="admin-default-balance-input"
                    value={defaultBalanceInput}
                    onChange={(e) => setDefaultBalanceInput(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#d4af37]/30 bg-[#0d0907] px-3 text-sm font-bold text-[#f6e3a8] font-numeric outline-none focus:border-[#e6c86e]"
                  />
                  <span className="shrink-0 text-xs font-semibold text-[#cbbda9]">원</span>
                </div>
              </div>

              {/* Chip Preset */}
              <div className="mt-4 flex flex-col gap-2">
                <span className="text-xs font-semibold text-[#ede3d2]">칩 단위 세트</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(Object.keys(CHIP_PRESETS) as ChipPresetId[]).map((presetId) => {
                    const preset = CHIP_PRESETS[presetId];
                    const selected = chipPreset === presetId;
                    return (
                      <button
                        key={presetId}
                        type="button"
                        data-testid={`admin-chip-preset-${presetId}`}
                        onClick={() => setChipPreset(presetId)}
                        className={`flex cursor-pointer flex-col items-start rounded-xl border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-[#e6c86e] bg-[#2c1f14]'
                            : 'border-white/12 bg-[#120c09]/90 hover:border-[#d4af37]/45'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="text-xs font-extrabold text-[#fff8eb]">
                            {preset.labelKo}
                          </span>
                          {selected ? (
                            <Check className="h-3.5 w-3.5 text-[#e6c86e]" aria-hidden="true" />
                          ) : null}
                        </div>
                        <span className="mt-0.5 text-[10px] text-[#cbbda9] font-numeric">
                          {preset.rangeKo}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Max Bet Per Round & Require All Ready */}
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="max-bet-input"
                    className="text-xs font-semibold text-[#ede3d2]"
                  >
                    판당 최대 배팅 한도 (0 = 무제한)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {MAX_BET_PRESETS.map((cap) => {
                      const active = Number(maxBetInput || 0) === cap;
                      return (
                        <button
                          key={cap}
                          type="button"
                          onClick={() => setMaxBetInput(String(cap))}
                          className={`min-h-[30px] cursor-pointer rounded-md border px-2 text-[11px] font-bold font-numeric transition-colors ${
                            active
                              ? 'border-[#e6c86e] bg-[#d4af37] text-[#140e0a]'
                              : 'border-white/15 bg-[#120c09] text-[#d7cab8] hover:border-[#d4af37]/50'
                          }`}
                        >
                          {cap === 0 ? '무제한' : formatCompactKRW(cap)}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    id="max-bet-input"
                    type="number"
                    min={0}
                    max={MAX_DEFAULT_BALANCE}
                    step={10000}
                    data-testid="admin-max-bet-input"
                    value={maxBetInput}
                    onChange={(e) => setMaxBetInput(e.target.value)}
                    className="h-10 rounded-lg border border-[#d4af37]/30 bg-[#0d0907] px-3 text-sm font-bold text-[#fff8eb] font-numeric outline-none focus:border-[#e6c86e]"
                  />
                </div>

                <div className="flex flex-col justify-between gap-2">
                  <span className="text-xs font-semibold text-[#ede3d2]">
                    스핀 시작 레디 규칙
                  </span>
                  <button
                    type="button"
                    data-testid="admin-require-ready-toggle"
                    aria-pressed={requireAllReady}
                    onClick={() => setRequireAllReady((prev) => !prev)}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                      requireAllReady
                        ? 'border-[#34d399]/60 bg-[#082f21] text-[#d1fae5]'
                        : 'border-white/15 bg-[#120c09] text-[#d7cab8]'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold">
                        {requireAllReady ? '접속자 전원 레디 필수' : '레디 없이 자유 스핀'}
                      </span>
                      <span className="text-[10px] opacity-80">
                        {requireAllReady
                          ? '모두 레디해야 스핀 시작 가능'
                          : '누구나 바로 스핀을 시작할 수 있음'}
                      </span>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                        requireAllReady
                          ? 'bg-[#10b981] text-[#052015]'
                          : 'bg-white/15 text-white'
                      }`}
                    >
                      {requireAllReady ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Save Actions */}
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  data-testid="admin-save-settings-btn"
                  disabled={busyAction}
                  onClick={() => void handleSaveSettings(false)}
                  className="flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-[#d4af37]/45 bg-[#231812] px-3 text-xs font-bold text-[#f6e3a8] transition-colors hover:bg-[#312119] disabled:opacity-50 sm:text-sm"
                >
                  설정만 저장 (다음 리필부터 반영)
                </button>
                <button
                  type="button"
                  data-testid="admin-apply-all-btn"
                  disabled={busyAction || isSpinning}
                  onClick={() => void handleSaveSettings(true)}
                  className="flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-gradient-to-b from-[#f0d174] to-[#c49326] px-3 text-xs font-extrabold text-[#140e0a] shadow-md transition-opacity hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                >
                  저장 + 전원 보유머니 즉시 맞춤
                </button>
              </div>
            </section>

            {/* Section 2: Per-Player Balance & Seat Control */}
            <section className="mahogany-surface rounded-2xl border border-[#d4af37]/35 p-4 shadow-lg sm:p-5">
              <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#e6c86e]" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-[#f6e3a8] sm:text-base">
                    친구별 보유 머니 · 자리 관리
                  </h2>
                </div>
                <span className="text-[11px] text-[#cbbda9]">
                  접속 중 {roomState?.onlineCount ?? 0}명
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {players.map((p) => {
                  const isEditing = editingSeatId === p.id;
                  return (
                    <div
                      key={p.id}
                      data-testid={`admin-player-row-${p.id}`}
                      className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#110b09]/95 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full border border-white/25"
                            style={{ backgroundColor: p.color }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-[#fff8eb] sm:text-sm">
                                {p.name}
                              </span>
                              {p.online ? (
                                <span className="rounded bg-[#064e3b] px-1.5 py-0.5 text-[10px] font-bold text-[#6ee7b7]">
                                  접속중{p.ready ? '·레디' : ''}
                                </span>
                              ) : null}
                            </div>
                            <span className="text-[11px] text-[#cbbda9] font-numeric">
                              순손익 {p.stats.netProfit > 0 ? '+' : ''}
                              {formatKRW(p.stats.netProfit)}
                            </span>
                          </div>
                        </div>

                        <span
                          data-testid={`admin-player-balance-${p.id}`}
                          className="shrink-0 text-sm font-extrabold text-[#f6e3a8] font-numeric sm:ml-3"
                        >
                          {formatKRW(p.balance)}
                        </span>
                      </div>

                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step={10000}
                            value={seatBalanceInput}
                            onChange={(e) => setSeatBalanceInput(e.target.value)}
                            className="h-8 w-28 rounded-lg border border-[#e6c86e]/60 bg-[#090605] px-2 text-xs font-bold text-white font-numeric outline-none"
                          />
                          <button
                            type="button"
                            disabled={busyAction || isSpinning}
                            onClick={() => void handleSetSeatBalance(p.id)}
                            className="h-8 cursor-pointer rounded-lg bg-[#d4af37] px-2.5 text-xs font-bold text-[#140e0a]"
                          >
                            적용
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSeatId(null)}
                            className="h-8 cursor-pointer rounded-lg border border-white/15 px-2 text-xs text-[#cbbda9]"
                          >
                            취소
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            disabled={busyAction || isSpinning}
                            onClick={() =>
                              void callAdminPost(
                                '/api/admin/player-balance',
                                { seatId: p.id, mode: 'add', amount: 100_000 },
                                `${p.name}님에게 10만원을 지급했습니다.`
                              )
                            }
                            className="min-h-[30px] cursor-pointer rounded-md border border-[#34d399]/35 bg-[#082f21] px-2 text-[11px] font-bold text-[#a7f3d0] hover:bg-[#0b3e2b] disabled:opacity-40"
                          >
                            +10만
                          </button>
                          <button
                            type="button"
                            disabled={busyAction || isSpinning}
                            onClick={() =>
                              void callAdminPost(
                                '/api/admin/player-balance',
                                { seatId: p.id, mode: 'add', amount: -100_000 },
                                `${p.name}님 보유 머니에서 10만원을 차감했습니다.`
                              )
                            }
                            className="min-h-[30px] cursor-pointer rounded-md border border-white/15 bg-[#1b1411] px-2 text-[11px] font-bold text-[#e6ddd0] hover:bg-[#281e1a] disabled:opacity-40"
                          >
                            -10만
                          </button>
                          <button
                            type="button"
                            disabled={busyAction || isSpinning}
                            onClick={() =>
                              void callAdminPost(
                                '/api/admin/player-balance',
                                {
                                  seatId: p.id,
                                  mode: 'set',
                                  amount: currentDefaultBalance,
                                },
                                `${p.name}님 보유 머니를 기본 판돈(${formatKRW(currentDefaultBalance)})으로 맞췄습니다.`
                              )
                            }
                            className="min-h-[30px] cursor-pointer rounded-md border border-[#d4af37]/30 bg-[#1d1510] px-2 text-[11px] font-semibold text-[#e6c86e] hover:bg-[#2a1e17] disabled:opacity-40"
                          >
                            기본판돈
                          </button>
                          <button
                            type="button"
                            disabled={busyAction || isSpinning}
                            onClick={() => {
                              setEditingSeatId(p.id);
                              setSeatBalanceInput(String(p.balance));
                            }}
                            className="min-h-[30px] cursor-pointer rounded-md border border-white/15 bg-[#1b1411] px-2 text-[11px] font-semibold text-[#cbbda9] hover:text-white disabled:opacity-40"
                          >
                            직접입력
                          </button>
                          {p.online ? (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void callAdminPost(
                                  '/api/admin/kick-seat',
                                  { seatId: p.id },
                                  `${p.name}님 연결을 자리에서 해제했습니다.`
                                )
                              }
                              title="자리 비우기 (미접속/방치 상태 해제)"
                              className="flex min-h-[30px] cursor-pointer items-center gap-1 rounded-md border border-red-400/35 bg-red-950/50 px-2 text-[11px] font-semibold text-red-200 hover:bg-red-900/60 disabled:opacity-40"
                            >
                              <UserMinus className="h-3 w-3" aria-hidden="true" />
                              <span>내보내기</span>
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Section 3: Table Reset */}
            <section className="mahogany-surface rounded-2xl border border-red-400/25 p-4 shadow-lg sm:p-5">
              <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2.5">
                <RotateCcw className="h-4 w-4 text-red-300" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#fff8eb] sm:text-base">
                  새 판 시작 · 방 초기화
                </h2>
              </div>

              {confirmResetMode ? (
                <div className="flex flex-col gap-2.5 rounded-xl border border-red-400/40 bg-red-950/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs font-semibold text-red-100">
                    {confirmResetMode === 'all'
                      ? '정말 8명의 보유 머니와 모든 누적 전적·라운드 기록을 초기화할까요?'
                      : `8명의 보유 머니를 모두 기본 판돈(${formatKRW(currentDefaultBalance)})으로 되돌릴까요?`}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      data-testid="admin-confirm-reset-btn"
                      disabled={busyAction || isSpinning}
                      onClick={() => {
                        const mode = confirmResetMode;
                        setConfirmResetMode(null);
                        void callAdminPost(
                          '/api/admin/reset-room',
                          { resetStats: mode === 'all' },
                          mode === 'all'
                            ? '보유 머니와 누적 전적을 모두 초기화했습니다.'
                            : '모든 친구의 보유 머니를 기본 판돈으로 리셋했습니다.'
                        );
                      }}
                      className="min-h-[36px] cursor-pointer rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-500"
                    >
                      확인 초기화
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetMode(null)}
                      className="min-h-[36px] cursor-pointer rounded-lg border border-white/20 px-3 text-xs text-[#e6ddd0]"
                    >
                      취소
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    data-testid="admin-reset-balances-btn"
                    disabled={busyAction || isSpinning}
                    onClick={() => setConfirmResetMode('balances')}
                    className="flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#d4af37]/35 bg-[#1b130f] px-3 text-xs font-bold text-[#f6e3a8] transition-colors hover:bg-[#281c16] disabled:opacity-45"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>전원 보유 머니만 리셋 (전적 유지)</span>
                  </button>
                  <button
                    type="button"
                    data-testid="admin-reset-all-btn"
                    disabled={busyAction || isSpinning}
                    onClick={() => setConfirmResetMode('all')}
                    className="flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-400/35 bg-red-950/45 px-3 text-xs font-bold text-red-200 transition-colors hover:bg-red-900/55 disabled:opacity-45"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>머니 + 전적 · 기록 전체 초기화</span>
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
