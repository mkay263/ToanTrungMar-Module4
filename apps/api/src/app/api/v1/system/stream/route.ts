import { requireAuthenticatedSession } from '../../../../../core/permissions';
import {
  getDomainRevisionsSnapshot,
  subscribeDomainRevisionStream,
} from '../../../../../core/cache/server-data-cache';
import { countUnreadNotificationsFast } from '../../../../../core/notifications/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_SSE_CONNECTIONS_PER_USER = 3;

interface ActiveSseEntry {
  id: number;
  close: () => void;
}

const globalSseRegistry = globalThis as unknown as {
  __toantrungActiveSseStreams?: Map<number, ActiveSseEntry[]>;
  __toantrungNextSseId?: number;
};

function getSseRegistry(): Map<number, ActiveSseEntry[]> {
  if (!globalSseRegistry.__toantrungActiveSseStreams) {
    globalSseRegistry.__toantrungActiveSseStreams = new Map();
  }
  return globalSseRegistry.__toantrungActiveSseStreams;
}

function registerUserSseStream(userId: number, close: () => void): () => void {
  const registry = getSseRegistry();
  const id = (globalSseRegistry.__toantrungNextSseId ?? 0) + 1;
  globalSseRegistry.__toantrungNextSseId = id;

  const list = registry.get(userId) ?? [];
  while (list.length >= MAX_SSE_CONNECTIONS_PER_USER) {
    const oldest = list.shift();
    try {
      oldest?.close();
    } catch {
      // ignore close error on stale stream
    }
  }
  list.push({ id, close });
  registry.set(userId, list);

  return () => {
    const current = registry.get(userId);
    if (!current) return;
    const filtered = current.filter((item) => item.id !== id);
    if (filtered.length === 0) {
      registry.delete(userId);
    } else {
      registry.set(userId, filtered);
    }
  };
}

export async function GET(req: Request) {
  const auth = await requireAuthenticatedSession(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  const encoder = new TextEncoder();
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let unregisterStream: (() => void) | null = null;

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      const sendEvent = (eventName: string, data: unknown) => {
        safeEnqueue(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        const [snapshot, unreadCount] = await Promise.all([
          Promise.resolve(getDomainRevisionsSnapshot()),
          countUnreadNotificationsFast(auth.user.id, auth.user.roleCode).catch(() => 0),
        ]);
        sendEvent('snapshot', {
          ...snapshot,
          unreadCount,
          userId: auth.user.id,
          roleCode: auth.user.roleCode,
        });
      } catch {
        // Ignore initial snapshot error; stream stays open for live events
      }

      const unsubscribe = subscribeDomainRevisionStream((ev) => {
        if (closed) return;
        void (async () => {
          let unreadCount: number | undefined;
          if (ev.domains.includes('notifications') || ev.domains.includes('leads')) {
            unreadCount = await countUnreadNotificationsFast(
              auth.user.id,
              auth.user.roleCode,
            ).catch(() => undefined);
          }
          sendEvent('revision', {
            ...ev,
            ...(typeof unreadCount === 'number' ? { unreadCount } : {}),
          });
        })();
      });

      const keepAliveTimer = setInterval(() => {
        safeEnqueue(`: keepalive ${Date.now()}\n\n`);
      }, 20_000);
      if (typeof keepAliveTimer.unref === 'function') {
        keepAliveTimer.unref();
      }

      cleanupFn = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepAliveTimer);
        unsubscribe();
        unregisterStream?.();
        unregisterStream = null;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      unregisterStream = registerUserSseStream(auth.user.id, () => {
        cleanupFn?.();
      });

      if (req.signal) {
        if (req.signal.aborted) {
          cleanupFn();
        } else {
          req.signal.addEventListener('abort', () => {
            cleanupFn?.();
          });
        }
      }
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
