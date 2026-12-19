import { useCallback, useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../lib/api.ts';

export type RealtimeEvent = Record<string, unknown> & { type: string };

export function useRealtime(
  enabled: boolean,
  onEvent: (event: RealtimeEvent) => void
) {
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) {
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;
    let attempt = 0;

    function connect() {
      if (cancelled) return;
      const token = getAuthToken();
      if (!token) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(String(ev.data)) as RealtimeEvent;
          if (data.type === 'auth:ok') {
            setConnected(true);
          }
          onEventRef.current(data);
        } catch {
          // Ignore malformed event
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!cancelled) {
          attempt += 1;
          const delay = Math.min(15000, 1200 * attempt);
          reconnectTimer = window.setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
    };
  }, [enabled]);

  const sendTyping = useCallback((conversationId: string, isTyping: boolean) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'typing:update', conversationId, isTyping }));
    }
  }, []);

  return { connected, sendTyping };
}
