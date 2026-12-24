import { DurableObject } from 'cloudflare:workers';
import {
  ClientMessage,
  HistoryEntry,
  PresenceState,
  ServerMessage,
  SnapshotSummary,
  TimetableAction,
  TimetableState,
} from '../shared/types.ts';
import { applyAction } from '../shared/reducer.ts';
import { detectConflicts } from '../shared/conflicts.ts';
import {
  ROLE_TEACHER_NAME_BY_ID,
  create2026AssignedState,
  createInitialState,
} from '../shared/seed2026.ts';

export interface Env {
  ASSETS: Fetcher;
  TIMETABLE_ROOM: DurableObjectNamespace;
}

const MAX_HISTORY = 80;

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function build2026ReferenceSnapshotState(): TimetableState {
  return create2026AssignedState();
}

export class TimetableRoom extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;

    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS kv_state (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS history_log (
          id TEXT PRIMARY KEY,
          version INTEGER NOT NULL,
          actor_name TEXT NOT NULL,
          actor_color TEXT NOT NULL,
          summary TEXT NOT NULL,
          created_at TEXT NOT NULL,
          state_before TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS snapshots (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          actor_name TEXT NOT NULL,
          created_at TEXT NOT NULL,
          lesson_count INTEGER NOT NULL,
          conflict_count INTEGER NOT NULL,
          state_json TEXT NOT NULL
        );
      `);

      const existing = this.sql
        .exec(`SELECT value FROM kv_state WHERE key = 'current_state'`)
        .toArray();
      if (existing.length === 0) {
        const initState = createInitialState();
        this.saveStateAndVersion(initState, 1);

        const refState = build2026ReferenceSnapshotState();
        const refConflicts = detectConflicts(refState).filter((c) => c.severity === 'error').length;
        this.sql.exec(
          `INSERT INTO snapshots (id, name, actor_name, created_at, lesson_count, conflict_count, state_json)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          'snap-2026-ref',
          '2026 실제 기준안 (구글시트 반영)',
          '시스템',
          new Date().toISOString(),
          refState.lessons.length,
          refConflicts,
          JSON.stringify(refState),
        );
      } else {
        // Upgrade legacy snap-2026-ref if missing real Google Sheet rooms or still containing personal teacher names
        const anonymizeTeachers = (st: TimetableState): { state: TimetableState; changed: boolean } => {
          let changed = false;
          const teachers = st.teachers.map((t) => {
            const roleName = ROLE_TEACHER_NAME_BY_ID[t.id];
            if (roleName && t.name !== roleName) {
              changed = true;
              return { ...t, name: roleName };
            }
            return t;
          });
          return changed ? { state: { ...st, teachers }, changed: true } : { state: st, changed: false };
        };

        try {
          const curParsed = JSON.parse(String(existing[0].value)) as TimetableState;
          const mig = anonymizeTeachers(curParsed);
          if (mig.changed) {
            const vRow = this.sql.exec(`SELECT value FROM kv_state WHERE key = 'version'`).toArray();
            const curVer = vRow.length > 0 ? Number(vRow[0].value) : 1;
            this.saveStateAndVersion(mig.state, curVer);
          }
        } catch {
          // ignore corrupted state json
        }

        const refRow = this.sql
          .exec(`SELECT state_json FROM snapshots WHERE id = 'snap-2026-ref'`)
          .toArray();
        if (refRow.length > 0) {
          try {
            const parsedRef = JSON.parse(String(refRow[0].state_json)) as TimetableState;
            const hasRealRooms = parsedRef.rooms.some((r) => r.id === 'gym-1')
              && parsedRef.rooms.some((r) => r.id === 'gym-2')
              && parsedRef.rooms.some((r) => r.id === 'futsal-1')
              && parsedRef.rooms.some((r) => r.id === 'futsal-2');
            const hasUnassigned = parsedRef.lessons.some((l) => l.roomId === null);
            const hasLegacyName = parsedRef.teachers.some(
              (t) => ROLE_TEACHER_NAME_BY_ID[t.id] && t.name !== ROLE_TEACHER_NAME_BY_ID[t.id],
            );
            if (hasUnassigned || !hasRealRooms || hasLegacyName) {
              const upgraded = build2026ReferenceSnapshotState();
              const upgradedConflicts = detectConflicts(upgraded).filter((c) => c.severity === 'error').length;
              this.sql.exec(
                `UPDATE snapshots SET name = ?, state_json = ?, lesson_count = ?, conflict_count = ? WHERE id = 'snap-2026-ref'`,
                '2026 실제 기준안 (구글시트 반영)',
                JSON.stringify(upgraded),
                upgraded.lessons.length,
                upgradedConflicts,
              );
            }
          } catch {
            // ignore corrupted snapshot json
          }
        }
      }
    });
  }

  private getCurrentState(): { state: TimetableState; version: number } {
    const stateRow = this.sql
      .exec(`SELECT value FROM kv_state WHERE key = 'current_state'`)
      .toArray();
    const versionRow = this.sql
      .exec(`SELECT value FROM kv_state WHERE key = 'version'`)
      .toArray();
    const state = stateRow.length > 0
      ? (JSON.parse(String(stateRow[0].value)) as TimetableState)
      : createInitialState();
    const version = versionRow.length > 0 ? Number(versionRow[0].value) : 1;
    return { state, version };
  }

  private saveStateAndVersion(state: TimetableState, version: number): void {
    this.sql.exec(
      `INSERT INTO kv_state (key, value) VALUES ('current_state', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      JSON.stringify(state),
    );
    this.sql.exec(
      `INSERT INTO kv_state (key, value) VALUES ('version', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      String(version),
    );
  }

  private getHistory(): HistoryEntry[] {
    const rows = this.sql
      .exec(
        `SELECT id, version, actor_name, actor_color, summary, created_at
         FROM history_log ORDER BY version DESC LIMIT 50`,
      )
      .toArray();
    return rows.map((r) => ({
      id: String(r.id),
      version: Number(r.version),
      actorName: String(r.actor_name),
      actorColor: String(r.actor_color),
      summary: String(r.summary),
      createdAt: String(r.created_at),
      canUndo: true,
    }));
  }

  private getSnapshots(): SnapshotSummary[] {
    const rows = this.sql
      .exec(
        `SELECT id, name, actor_name, created_at, lesson_count, conflict_count
         FROM snapshots ORDER BY created_at DESC`,
      )
      .toArray();
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      actorName: String(r.actor_name),
      createdAt: String(r.created_at),
      lessonCount: Number(r.lesson_count),
      conflictCount: Number(r.conflict_count),
    }));
  }

  private getPresences(): PresenceState[] {
    const list: PresenceState[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      try {
        const raw = ws.deserializeAttachment() as PresenceState | null;
        if (raw && raw.id) list.push(raw);
      } catch {
        // ignore corrupted attachment
      }
    }
    return list;
  }

  private broadcast(msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        // socket may be closing
      }
    }
  }

  private pruneHistory(): void {
    this.sql.exec(
      `DELETE FROM history_log WHERE id NOT IN (
         SELECT id FROM history_log ORDER BY version DESC LIMIT ?
       )`,
      MAX_HISTORY,
    );
  }

  private commitMutation(
    action: TimetableAction,
    actorName: string,
    actorColor: string,
    summary: string,
  ): { state: TimetableState; version: number; history: HistoryEntry[] } {
    const { state: prevState, version: prevVersion } = this.getCurrentState();
    const nextState = applyAction(prevState, action);
    const nextVersion = prevVersion + 1;
    const now = new Date().toISOString();

    this.saveStateAndVersion(nextState, nextVersion);
    this.sql.exec(
      `INSERT INTO history_log (id, version, actor_name, actor_color, summary, created_at, state_before)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      makeId('hist'),
      nextVersion,
      actorName || '익명',
      actorColor || '#6366F1',
      summary || action.type,
      now,
      JSON.stringify(prevState),
    );
    this.pruneHistory();

    const history = this.getHistory();
    this.broadcast({
      type: 'state_update',
      state: nextState,
      version: nextVersion,
      history,
      actorName,
      summary,
    });
    return { state: nextState, version: nextVersion, history };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // WebSocket upgrade
    if (request.headers.get('Upgrade') === 'websocket' || path.endsWith('/ws')) {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      this.ctx.acceptWebSocket(server);
      const placeholder: PresenceState = {
        id: makeId('conn'),
        name: '접속 중',
        role: '협업자',
        color: '#64748B',
        focus: null,
        connectedAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
      };
      server.serializeAttachment(placeholder);

      const { state, version } = this.getCurrentState();
      const initPayload: ServerMessage = {
        type: 'init',
        state,
        version,
        history: this.getHistory(),
        snapshots: this.getSnapshots(),
        presences: this.getPresences(),
      };
      server.send(JSON.stringify(initPayload));

      return new Response(null, { status: 101, webSocket: client });
    }

    // GET current state
    if (request.method === 'GET' && path.endsWith('/state')) {
      const { state, version } = this.getCurrentState();
      return Response.json({
        state,
        version,
        history: this.getHistory(),
        snapshots: this.getSnapshots(),
        presences: this.getPresences(),
      });
    }

    // POST fallback HTTP mutation
    if (request.method === 'POST' && path.endsWith('/mutate')) {
      const body = (await request.json()) as {
        action: TimetableAction;
        summary?: string;
        actor?: { name?: string; color?: string };
      };
      if (!body?.action) {
        return Response.json({ error: 'Missing action' }, { status: 400 });
      }
      const res = this.commitMutation(
        body.action,
        body.actor?.name ?? '협업자',
        body.actor?.color ?? '#6366F1',
        body.summary ?? body.action.type,
      );
      return Response.json(res);
    }

    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    let parsed: ClientMessage;
    try {
      parsed = JSON.parse(message) as ClientMessage;
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON message' } satisfies ServerMessage));
      return;
    }

    try {
      switch (parsed.type) {
        case 'ping': {
          ws.send(JSON.stringify({ type: 'pong' } satisfies ServerMessage));
          return;
        }

        case 'join': {
          const now = new Date().toISOString();
          const prev = (ws.deserializeAttachment() as PresenceState | null) ?? null;
          const next: PresenceState = {
            id: parsed.user.id,
            name: parsed.user.name,
            role: parsed.user.role,
            color: parsed.user.color,
            focus: prev?.focus ?? null,
            connectedAt: prev?.connectedAt ?? now,
            lastSeenAt: now,
          };
          ws.serializeAttachment(next);
          this.broadcast({ type: 'presence_update', presences: this.getPresences() });
          return;
        }

        case 'focus': {
          const prev = ws.deserializeAttachment() as PresenceState | null;
          if (prev) {
            prev.focus = parsed.focus;
            prev.lastSeenAt = new Date().toISOString();
            ws.serializeAttachment(prev);
            this.broadcast({ type: 'presence_update', presences: this.getPresences() });
          }
          return;
        }

        case 'mutate': {
          this.commitMutation(
            parsed.action,
            parsed.actor.name,
            parsed.actor.color,
            parsed.summary,
          );
          return;
        }

        case 'undo': {
          const rows = this.sql
            .exec(`SELECT state_before, summary FROM history_log WHERE id = ?`, parsed.historyId)
            .toArray();
          if (rows.length === 0) {
            ws.send(JSON.stringify({ type: 'error', message: '되돌릴 이력을 찾을 수 없습니다.' } satisfies ServerMessage));
            return;
          }
          const restored = JSON.parse(String(rows[0].state_before)) as TimetableState;
          const origSummary = String(rows[0].summary);
          this.commitMutation(
            { type: 'REPLACE_STATE', state: restored },
            parsed.actor.name,
            parsed.actor.color,
            `되돌리기: ${origSummary}`,
          );
          return;
        }

        case 'snapshot_save': {
          const { state } = this.getCurrentState();
          const conflictCount = detectConflicts(state).filter((c) => c.severity === 'error').length;
          this.sql.exec(
            `INSERT INTO snapshots (id, name, actor_name, created_at, lesson_count, conflict_count, state_json)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            makeId('snap'),
            parsed.name.trim() || `저장본 ${new Date().toLocaleString('ko-KR')}`,
            parsed.actor.name,
            new Date().toISOString(),
            state.lessons.length,
            conflictCount,
            JSON.stringify(state),
          );
          this.broadcast({ type: 'snapshots_update', snapshots: this.getSnapshots() });
          return;
        }

        case 'snapshot_load': {
          const rows = this.sql
            .exec(`SELECT name, state_json FROM snapshots WHERE id = ?`, parsed.snapshotId)
            .toArray();
          if (rows.length === 0) {
            ws.send(JSON.stringify({ type: 'error', message: '스냅샷을 찾을 수 없습니다.' } satisfies ServerMessage));
            return;
          }
          const snapName = String(rows[0].name);
          const snapState = JSON.parse(String(rows[0].state_json)) as TimetableState;
          this.commitMutation(
            { type: 'REPLACE_STATE', state: snapState },
            parsed.actor.name,
            parsed.actor.color,
            `버전 불러오기: ${snapName}`,
          );
          return;
        }

        case 'snapshot_delete': {
          if (parsed.snapshotId === 'snap-2026-ref') {
            ws.send(JSON.stringify({ type: 'error', message: '2026 작년 기준안은 삭제할 수 없습니다.' } satisfies ServerMessage));
            return;
          }
          this.sql.exec(`DELETE FROM snapshots WHERE id = ?`, parsed.snapshotId);
          this.broadcast({ type: 'snapshots_update', snapshots: this.getSnapshots() });
          return;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '처리 중 오류가 발생했습니다.';
      ws.send(JSON.stringify({ type: 'error', message: msg } satisfies ServerMessage));
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string, _wasClean: boolean): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // ignore already closed
    }
    this.broadcast({ type: 'presence_update', presences: this.getPresences() });
  }

  async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    try {
      ws.close(1011, 'WebSocket error');
    } catch {
      // ignore
    }
    this.broadcast({ type: 'presence_update', presences: this.getPresences() });
  }
}
