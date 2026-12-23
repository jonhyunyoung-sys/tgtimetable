import { Env, TimetableRoom } from './TimetableRoom.ts';

export { TimetableRoom };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/health') {
      return Response.json({ ok: true, service: 'tgtimetable', timestamp: new Date().toISOString() });
    }

    // Route /ws/room/:boardId -> Durable Object WebSocket
    const wsMatch = pathname.match(/^\/ws\/room\/([a-zA-Z0-9_-]+)$/);
    if (wsMatch) {
      const boardId = wsMatch[1] || 'main';
      const id = env.TIMETABLE_ROOM.idFromName(boardId);
      const stub = env.TIMETABLE_ROOM.get(id);
      const doUrl = new URL('/ws', request.url);
      return stub.fetch(new Request(doUrl.toString(), request));
    }

    // Route /api/room/:boardId/(state|mutate) -> Durable Object HTTP
    const apiMatch = pathname.match(/^\/api\/room\/([a-zA-Z0-9_-]+)\/(state|mutate)$/);
    if (apiMatch) {
      const boardId = apiMatch[1] || 'main';
      const sub = apiMatch[2];
      const id = env.TIMETABLE_ROOM.idFromName(boardId);
      const stub = env.TIMETABLE_ROOM.get(id);
      const doUrl = new URL(`/${sub}`, request.url);
      return stub.fetch(new Request(doUrl.toString(), request));
    }

    // Fallback to static SPA assets
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
