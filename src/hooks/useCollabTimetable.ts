import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClientMessage,
  Collaborator,
  FocusTarget,
  HistoryEntry,
  PresenceState,
  ServerMessage,
  SnapshotSummary,
  TimetableAction,
  TimetableState,
} from '../../shared/types.ts';
import { applyAction } from '../../shared/reducer.ts';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface UseCollabResult {
  state: TimetableState | null;
  version: number;
  history: HistoryEntry[];
  snapshots: SnapshotSummary[];
  presences: PresenceState[];
  status: ConnectionStatus;
  toast: { id: number; text: string; tone: 'info' | 'error' } | null;
  dispatch: (action: TimetableAction, summary: string) => void;
  setFocus: (focus: FocusTarget | null) => void;
  undo: (historyId: string) => void;
  saveSnapshot: (name: string) => void;
  loadSnapshot: (snapshotId: string) => void;
  deleteSnapshot: (snapshotId: string) => void;
  notifyError: (message: string) => void;
  clearToast: () => void;
}

export function useCollabTimetable(
  boardId: string,
  user: Collaborator | null,
): UseCollabResult {
  const [state, setState] = useState<TimetableState | null>(null);
  const [version, setVersion] = useState<number>(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([]);
  const [presences, setPresences] = useState<PresenceState[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [toast, setToast] = useState<{ id: number; text: string; tone: 'info' | 'error' } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const userRef = useRef<Collaborator | null>(user);
  userRef.current = user;
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), tone === 'error' ? 4800 : 3200);
  }, []);

  const notifyError = useCallback((message: string) => {
    showToast(message, 'error');
  }, [showToast]);

  const clearToast = useCallback(() => setToast(null), []);

  const sendRaw = useCallback((msg: ClientMessage): boolean => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  // Fetch initial state via HTTP as fast boot fallback
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/room/${boardId}/state`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setState((prev) => prev ?? data.state);
        setVersion((prev) => (prev === 0 ? data.version : prev));
        setHistory((prev) => (prev.length === 0 ? data.history : prev));
        setSnapshots((prev) => (prev.length === 0 ? data.snapshots : prev));
      })
      .catch(() => {
        // WS will retry
      });
    return () => {
      cancelled = true;
    };
  }, [boardId]);

  // Manage WebSocket lifecycle
  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      setStatus('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/room/${boardId}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) {
          ws.close();
          return;
        }
        attemptRef.current = 0;
        setStatus('connected');
        if (userRef.current) {
          ws.send(JSON.stringify({ type: 'join', user: userRef.current } satisfies ClientMessage));
        }
        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' } satisfies ClientMessage));
          }
        }, 25000);
      };

      ws.onmessage = (ev) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(ev.data)) as ServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'init') {
          setState(msg.state);
          setVersion(msg.version);
          setHistory(msg.history);
          setSnapshots(msg.snapshots);
          setPresences(msg.presences);
        } else if (msg.type === 'state_update') {
          setState(msg.state);
          setVersion(msg.version);
          setHistory(msg.history);
          if (msg.snapshots) setSnapshots(msg.snapshots);
          if (msg.actorName && userRef.current && msg.actorName !== userRef.current.name && msg.summary) {
            showToast(`${msg.actorName}: ${msg.summary}`, 'info');
          }
        } else if (msg.type === 'snapshots_update') {
          setSnapshots(msg.snapshots);
        } else if (msg.type === 'presence_update') {
          setPresences(msg.presences);
        } else if (msg.type === 'error') {
          showToast(msg.message, 'error');
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        if (unmounted) return;
        setStatus('disconnected');
        const delay = Math.min(8000, 800 * Math.pow(1.6, attemptRef.current++));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      wsRef.current?.close();
    };
  }, [boardId, showToast]);

  // Re-announce join when user identity changes
  useEffect(() => {
    if (user && status === 'connected') {
      sendRaw({ type: 'join', user });
    }
  }, [user, status, sendRaw]);

  const dispatch = useCallback(
    (action: TimetableAction, summary: string) => {
      const actor = userRef.current ?? { id: 'anon', name: '협업자', role: '편집', color: '#6366F1' };
      // Optimistic local update
      setState((prev) => (prev ? applyAction(prev, action) : prev));
      const sent = sendRaw({ type: 'mutate', action, summary, actor });
      if (!sent) {
        // HTTP fallback
        fetch(`/api/room/${boardId}/mutate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, summary, actor }),
        })
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error('동기화 실패'))))
          .then((data) => {
            setState(data.state);
            setVersion(data.version);
            setHistory(data.history);
          })
          .catch(() => showToast('오프라인 상태입니다. 연결 후 다시 시도해 주세요.', 'error'));
      }
    },
    [boardId, sendRaw, showToast],
  );

  const setFocus = useCallback(
    (focus: FocusTarget | null) => {
      sendRaw({ type: 'focus', focus });
    },
    [sendRaw],
  );

  const undo = useCallback(
    (historyId: string) => {
      const actor = userRef.current ?? { id: 'anon', name: '협업자', role: '편집', color: '#6366F1' };
      if (!sendRaw({ type: 'undo', historyId, actor })) {
        showToast('실시간 연결 중일 때만 되돌리기를 사용할 수 있습니다.', 'error');
      }
    },
    [sendRaw, showToast],
  );

  const saveSnapshot = useCallback(
    (name: string) => {
      const actor = userRef.current ?? { id: 'anon', name: '협업자', role: '편집', color: '#6366F1' };
      if (sendRaw({ type: 'snapshot_save', name, actor })) {
        showToast(`버전 "${name}"이 저장되었습니다.`, 'info');
      } else {
        showToast('실시간 연결 후 버전을 저장해 주세요.', 'error');
      }
    },
    [sendRaw, showToast],
  );

  const loadSnapshot = useCallback(
    (snapshotId: string) => {
      const actor = userRef.current ?? { id: 'anon', name: '협업자', role: '편집', color: '#6366F1' };
      sendRaw({ type: 'snapshot_load', snapshotId, actor });
    },
    [sendRaw],
  );

  const deleteSnapshot = useCallback(
    (snapshotId: string) => {
      sendRaw({ type: 'snapshot_delete', snapshotId });
    },
    [sendRaw],
  );

  return {
    state,
    version,
    history,
    snapshots,
    presences,
    status,
    toast,
    dispatch,
    setFocus,
    undo,
    saveSnapshot,
    loadSnapshot,
    deleteSnapshot,
    notifyError,
    clearToast,
  };
}
