import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isValidSeatId,
  type ClientToServerMessage,
  type PublicRoomState,
  type SeatId,
  type ServerToClientMessage,
} from '../roulette/multiplayer';

const SEAT_STORAGE_KEY = 'monte_carlo_roulette_seat_id';

export interface UseRouletteSocketResult {
  roomState: PublicRoomState | null;
  selectedSeatId: SeatId | null;
  connected: boolean;
  errorMessage: string | null;
  selectSeat: (seatId: SeatId) => void;
  leaveSeat: () => void;
  placeBet: (betId: string, chipValue: number) => void;
  undoBet: () => void;
  clearBets: () => void;
  rebet: () => void;
  recharge: () => void;
  setReady: (ready: boolean) => void;
  startSpin: (power: number) => void;
}

function readStoredSeatId(): SeatId | null {
  try {
    const val = window.localStorage.getItem(SEAT_STORAGE_KEY);
    return isValidSeatId(val) ? val : null;
  } catch {
    return null;
  }
}

function writeStoredSeatId(seatId: SeatId | null): void {
  try {
    if (seatId) {
      window.localStorage.setItem(SEAT_STORAGE_KEY, seatId);
    } else {
      window.localStorage.removeItem(SEAT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function useRouletteSocket(): UseRouletteSocketResult {
  const [roomState, setRoomState] = useState<PublicRoomState | null>(null);
  const [selectedSeatId, setSelectedSeatId] = useState<SeatId | null>(() =>
    typeof window !== 'undefined' ? readStoredSeatId() : null
  );
  const [connected, setConnected] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const selectedSeatRef = useRef<SeatId | null>(selectedSeatId);
  selectedSeatRef.current = selectedSeatId;

  const sendMessage = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let backoffMs = 500;

    // Fetch initial HTTP room snapshot immediately so lobby renders without waiting for WS handshake
    void fetch('/api/room')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicRoomState | null) => {
        if (!disposed && data) {
          setRoomState((prev) => prev ?? data);
        }
      })
      .catch(() => {
        // WS will deliver initial state
      });

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        backoffMs = 500;
        setConnected(true);
        setErrorMessage(null);
        // Re-claim remembered seat automatically after page refresh / reconnect
        const storedSeat = selectedSeatRef.current;
        if (storedSeat) {
          ws.send(JSON.stringify({ type: 'seat:select', seatId: storedSeat }));
        }
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(String(event.data)) as ServerToClientMessage;
          if (msg.type === 'room:state') {
            setRoomState(msg.state);
          } else if (msg.type === 'seat:selected') {
            setSelectedSeatId(msg.seatId);
            writeStoredSeatId(msg.seatId);
          } else if (msg.type === 'seat:left') {
            setSelectedSeatId(null);
            writeStoredSeatId(null);
          } else if (msg.type === 'error') {
            setErrorMessage(msg.message);
          }
        } catch {
          // Ignore malformed server frame
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        wsRef.current = null;
        reconnectTimer = setTimeout(() => {
          backoffMs = Math.min(4000, backoffMs * 1.5);
          connect();
        }, backoffMs);
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  const selectSeat = useCallback(
    (seatId: SeatId) => {
      setSelectedSeatId(seatId);
      writeStoredSeatId(seatId);
      sendMessage({ type: 'seat:select', seatId });
    },
    [sendMessage]
  );

  const leaveSeat = useCallback(() => {
    setSelectedSeatId(null);
    writeStoredSeatId(null);
    sendMessage({ type: 'seat:leave' });
  }, [sendMessage]);

  const makeReqId = () =>
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const placeBet = useCallback(
    (betId: string, chipValue: number) => {
      sendMessage({
        type: 'bet:place',
        betId,
        chipValue,
        requestId: makeReqId(),
      });
    },
    [sendMessage]
  );

  const undoBet = useCallback(() => {
    sendMessage({ type: 'bet:undo', requestId: makeReqId() });
  }, [sendMessage]);

  const clearBets = useCallback(() => {
    sendMessage({ type: 'bet:clear', requestId: makeReqId() });
  }, [sendMessage]);

  const rebet = useCallback(() => {
    sendMessage({ type: 'bet:rebet', requestId: makeReqId() });
  }, [sendMessage]);

  const recharge = useCallback(() => {
    sendMessage({ type: 'player:recharge', requestId: makeReqId() });
  }, [sendMessage]);

  const setReady = useCallback(
    (ready: boolean) => {
      sendMessage({ type: 'player:ready', ready, requestId: makeReqId() });
    },
    [sendMessage]
  );

  const startSpin = useCallback(
    (power: number) => {
      sendMessage({ type: 'spin:start', power, requestId: makeReqId() });
    },
    [sendMessage]
  );

  return {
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
  };
}
