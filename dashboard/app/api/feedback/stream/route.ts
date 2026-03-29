import { getFeedbackData } from '../data';

export const dynamic = 'force-dynamic';

const encoder = new TextEncoder();

const toSseChunk = (event: string, payload: unknown): Uint8Array =>
  encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);

export async function GET(request: Request) {
  const tableName = process.env.FEEDBACK_TABLE_NAME;
  if (!tableName) {
    return new Response('Missing FEEDBACK_TABLE_NAME', { status: 500 });
  }

  const url = new URL(request.url);
  const rawLimit = Number.parseInt(url.searchParams.get('limit') ?? '20', 10);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 100)) : 20;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let interval: ReturnType<typeof setInterval> | undefined;
      const close = () => {
        if (closed) return;
        closed = true;
        if (interval) {
          clearInterval(interval);
        }
        request.signal.removeEventListener('abort', close);
        controller.close();
      };

      const push = async () => {
        try {
          const payload = await getFeedbackData({
            tableName,
            limit,
            cursor: null,
          });
          controller.enqueue(toSseChunk('feedback', payload));
        } catch (error) {
          if (!closed) {
            controller.enqueue(
              toSseChunk('error', {
                message: error instanceof Error ? error.message : String(error),
              }),
            );
          }
        }
      };

      void push();
      interval = setInterval(() => {
        if (!closed) {
          void push();
        }
      }, 5000);

      request.signal.addEventListener('abort', close, { once: true });
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    },
  });
}
