import { SlidersHorizontal, Users } from 'lucide-react';
import { INITIAL_BALANCE, formatKRW } from '../roulette/constants';
import { FRIEND_SEATS, type PublicPlayerState, type SeatId } from '../roulette/multiplayer';

interface SeatLobbyModalProps {
  players: PublicPlayerState[] | undefined;
  connected: boolean;
  defaultBalance?: number;
  onSelectSeat: (seatId: SeatId) => void;
  onOpenAdmin: () => void;
}

export function SeatLobbyModal({
  players,
  connected,
  defaultBalance = INITIAL_BALANCE,
  onSelectSeat,
  onOpenAdmin,
}: SeatLobbyModalProps) {
  const playerMap = new Map(players?.map((p) => [p.id, p]));

  return (
    <main
      data-testid="seat-lobby"
      className="casino-felt-bg flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-y-auto px-4 py-6"
    >
      <section className="mahogany-surface w-full max-w-[480px] rounded-2xl border border-[#d4af37]/40 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.75)] sm:p-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-widest text-[#e6c86e] uppercase">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>MONTE CARLO 8P TABLE</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#fff8eb]">
            유러피안 룰렛 라운지
          </h1>
          <p className="mt-1.5 break-keep text-xs text-[#cbbda9] sm:text-sm">
            본인의 이름을 선택해 입장하세요. 보유 머니는 새로고침 후에도 유지됩니다.
          </p>
        </div>

        <div
          role="list"
          aria-label="참여자 이름 선택"
          className="mt-5 grid grid-cols-2 gap-2 sm:gap-3"
        >
          {FRIEND_SEATS.map((seat) => {
            const state = playerMap.get(seat.id);
            const balance = state?.balance ?? defaultBalance;
            const online = state?.online ?? false;

            return (
              <button
                key={seat.id}
                type="button"
                data-testid={`seat-btn-${seat.id}`}
                onClick={() => onSelectSeat(seat.id)}
                className="group flex min-h-[66px] cursor-pointer items-center justify-between gap-1.5 rounded-xl border border-[#d4af37]/25 bg-[#120c09]/90 px-2.5 py-2.5 text-left transition-all hover:border-[#d4af37]/75 hover:bg-[#1d1410] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#f5df93] sm:gap-2.5 sm:px-3"
              >
                <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-white/25 text-[11px] font-extrabold shadow-inner sm:h-9 sm:w-9 sm:text-xs"
                    style={{
                      backgroundColor: seat.bgHex,
                      color: seat.textHex,
                    }}
                  >
                    {seat.shortName}
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-[13px] font-bold text-[#fff8eb] group-hover:text-[#f6e3a8] sm:text-sm">
                      {seat.name}
                    </span>
                    <span className="whitespace-nowrap text-[11px] font-semibold tracking-tight text-[#e6c86e] font-numeric sm:text-xs">
                      {formatKRW(balance)}
                    </span>
                  </div>
                </div>

                <span
                  aria-label={online ? '접속 중' : '대기 중'}
                  className={`h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5 ${
                    online
                      ? 'bg-[#34d399] shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                      : 'bg-white/20'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-[#b8a995]">
          <span className={connected ? 'text-[#6ee7b7]' : 'text-[#fcd34d]'}>
            {connected ? '서버 연결됨 · 실시간 동기화' : '연결 중...'}
          </span>
          <button
            type="button"
            data-testid="lobby-admin-btn"
            onClick={onOpenAdmin}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-[#d4af37]/30 bg-[#18110d] px-2.5 py-1 text-[11px] font-semibold text-[#e6c86e] transition-colors hover:border-[#d4af37]/75 hover:bg-[#241913]"
          >
            <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
            <span>관리자 설정</span>
          </button>
        </div>
      </section>
    </main>
  );
}
