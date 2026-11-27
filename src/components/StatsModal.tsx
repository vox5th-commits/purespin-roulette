import { History, Trophy, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatKRW,
  getColorLabelKo,
  getPocketColor,
} from '../roulette/constants';
import type {
  PublicPlayerState,
  RoundSummary,
  SeatId,
} from '../roulette/multiplayer';

interface StatsModalProps {
  open: boolean;
  players: PublicPlayerState[];
  roundHistory: RoundSummary[];
  currentSeatId: SeatId;
  onClose: () => void;
}

type StatsTab = 'ranking' | 'history';

export function StatsModal({
  open,
  players,
  roundHistory,
  currentSeatId,
  onClose,
}: StatsModalProps) {
  const [tab, setTab] = useState<StatsTab>('ranking');

  const rankedPlayers = useMemo(() => {
    return [...players].sort((a, b) => {
      if (b.stats.netProfit !== a.stats.netProfit) {
        return b.stats.netProfit - a.stats.netProfit;
      }
      return b.balance - a.balance;
    });
  }, [players]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="친구들 누적 정산표"
      data-testid="stats-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="mahogany-surface flex max-h-[85dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border border-[#d4af37]/45 shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#d4af37]/25 px-4 py-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#e6c86e]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[#fff8eb]">
              누적 정산 · 전적
            </h2>
          </div>
          <button
            type="button"
            data-testid="stats-close-btn"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#1b130f] text-[#cfc3b2] transition-colors hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-white/10 bg-[#0d0907]/70 px-4 py-2">
          <button
            type="button"
            data-testid="stats-tab-ranking"
            onClick={() => setTab('ranking')}
            className={`flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'ranking'
                ? 'bg-[#d4af37] text-[#140e0a]'
                : 'bg-[#1a130e] text-[#cbbda9] hover:text-white'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>누적 순위</span>
          </button>
          <button
            type="button"
            data-testid="stats-tab-history"
            onClick={() => setTab('history')}
            className={`flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'history'
                ? 'bg-[#d4af37] text-[#140e0a]'
                : 'bg-[#1a130e] text-[#cbbda9] hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>최근 라운드 ({roundHistory.length})</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="felt-scroll flex-1 overflow-y-auto p-3.5 sm:p-4">
          {tab === 'ranking' ? (
            <div className="space-y-2">
              {rankedPlayers.map((player, idx) => {
                const isMe = player.id === currentSeatId;
                const { roundsPlayed, roundsWon, netProfit, rechargeCount } =
                  player.stats;
                const winRate =
                  roundsPlayed > 0
                    ? Math.round((roundsWon / roundsPlayed) * 100)
                    : 0;

                return (
                  <div
                    key={player.id}
                    data-testid={`stats-player-${player.id}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                      isMe
                        ? 'border-[#d4af37]/75 bg-[#201610]'
                        : 'border-white/10 bg-[#120c09]/85'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="w-4 shrink-0 text-center text-xs font-bold text-[#9c8c78] font-numeric">
                        {idx + 1}
                      </span>
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/25 text-[10px] font-extrabold"
                        style={{
                          backgroundColor: player.bgHex,
                          color: player.textHex,
                        }}
                      >
                        {player.shortName}
                      </span>
                      <div className="flex min-w-0 flex-col">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[#fff8eb]">
                            {player.name}
                          </span>
                          {isMe ? (
                            <span className="rounded bg-[#d4af37]/20 px-1 py-0.5 text-[9px] font-bold text-[#f6e3a8]">
                              나
                            </span>
                          ) : null}
                          {player.online ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#34d399]" />
                          ) : null}
                        </div>
                        <span className="text-[11px] text-[#a99a86] font-numeric">
                          {roundsPlayed}판 · 승률 {winRate}%
                          {rechargeCount > 0 ? ` · 리필 ${rechargeCount}회` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end font-numeric">
                      <span
                        className={`text-sm font-extrabold ${
                          netProfit > 0
                            ? 'text-[#6ee7b7]'
                            : netProfit < 0
                              ? 'text-[#fca5a5]'
                              : 'text-[#d7cab8]'
                        }`}
                      >
                        {netProfit > 0 ? '+' : ''}
                        {formatKRW(netProfit)}
                      </span>
                      <span className="text-[11px] text-[#cbbda9]">
                        보유 {formatKRW(player.balance)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : roundHistory.length === 0 ? (
            <div className="flex min-h-[180px] items-center justify-center text-center text-xs text-[#b8a995]">
              아직 완료된 라운드가 없습니다.
              <br />
              스핀을 완료하면 친구별 손익 기록이 여기에 쌓입니다.
            </div>
          ) : (
            <div className="space-y-2.5">
              {roundHistory.map((round) => {
                const color = getPocketColor(round.winningNumber);
                const badgeBg =
                  color === 'green'
                    ? 'bg-[#0e7c44] text-white'
                    : color === 'red'
                      ? 'bg-[#b31b24] text-white'
                      : 'bg-[#171920] text-[#fff8eb]';
                return (
                  <div
                    key={round.roundId}
                    className="rounded-xl border border-white/10 bg-[#120c09]/90 p-3"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-bold text-[#cbbda9] font-numeric">
                        라운드 #{round.roundId}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded px-1.5 text-xs font-extrabold font-numeric ${badgeBg}`}
                        >
                          {round.winningNumber}
                        </span>
                        <span className="text-xs font-semibold text-[#f5efe6]">
                          {getColorLabelKo(color)}
                        </span>
                      </div>
                    </div>

                    {round.entries.length === 0 ? (
                      <p className="pt-2 text-[11px] text-[#8f806e]">
                        관전 라운드 (배팅 없음)
                      </p>
                    ) : (
                      <div className="mt-2 space-y-1">
                        {round.entries.map((entry) => (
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
                              {entry.netProfit > 0 ? '+' : ''}
                              {formatKRW(entry.netProfit)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
