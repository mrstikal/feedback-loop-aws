'use client';

import { useEffect, useMemo, useState } from 'react';
import { FeedbackTable } from '@/components/FeedbackTable';
import { SentimentChart } from '@/components/SentimentChart';
import type { FeedbackItem, FeedbackResponse } from '@/types/feedback';

interface FeedbackFetchResponse extends FeedbackResponse {
  ok: boolean;
}

async function fetchFeedback(cursor: string | null): Promise<FeedbackFetchResponse> {
  const query = new URLSearchParams({ limit: '20' });
  if (cursor) {
    query.set('cursor', cursor);
  }

  try {
    const response = await fetch(`/api/feedback?${query.toString()}`, { cache: 'no-store' });
    if (!response.ok) return { items: [], nextCursor: null, ok: false };
    const payload = (await response.json()) as FeedbackResponse;
    return { ...payload, ok: true };
  } catch {
    return { items: [], nextCursor: null, ok: false };
  }
}

export default function HomePage() {
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [currentCursor, setCurrentCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [lastSyncFailed, setLastSyncFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    let source: EventSource | undefined;

    const load = async (cursor: string | null) => {
      setIsLoading(true);
      const payload = await fetchFeedback(cursor);
      if (mounted) {
        setFeedback(payload.items);
        setNextCursor(payload.nextCursor);
        setLastSyncFailed(!payload.ok);
        setIsLoading(false);
      }
    };

    if (!currentCursor && typeof window !== 'undefined') {
      setIsLoading(true);
      source = new EventSource('/api/feedback/stream?limit=20');
      source.addEventListener('feedback', (event) => {
        if (!mounted) return;
        const payload = JSON.parse((event as MessageEvent).data) as FeedbackResponse;
        setFeedback(payload.items);
        setNextCursor(payload.nextCursor);
        setLastSyncFailed(false);
        setIsLoading(false);
      });
      source.addEventListener('error', () => {
        if (!mounted) return;
        setLastSyncFailed(true);
        setIsLoading(false);
      });
    } else {
      void load(currentCursor);
    }

    const interval = setInterval(() => void load(currentCursor), 20000);
    return () => {
      mounted = false;
      source?.close();
      clearInterval(interval);
    };
  }, [currentCursor]);

  const onNextPage = () => {
    if (!nextCursor || isLoading) return;
    setCursorHistory((history) => [...history, currentCursor ?? '']);
    setCurrentCursor(nextCursor);
  };

  const onPreviousPage = () => {
    if (cursorHistory.length === 0 || isLoading) return;
    const nextHistory = [...cursorHistory];
    const previous = nextHistory.pop() ?? '';
    setCursorHistory(nextHistory);
    setCurrentCursor(previous || null);
  };

  const chartData = useMemo(
    () =>
      feedback
        .slice(0, 20)
        .reverse()
        .map((item) => ({
          timestamp: new Date(item.createdAt).toLocaleTimeString(),
          sentimentScore: item.sentimentScore ?? 0,
        })),
    [feedback],
  );

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 p-6">
      <header className="card p-6">
        <p className="text-sm uppercase tracking-wider text-teal-700">AI Feedback Loop</p>
        <h1 className="text-3xl font-bold">Customer Pulse Dashboard</h1>
        <p className="mt-2 text-slate-600">
          Real-time sentiment overview, critical complaints, and category breakdown.
        </p>
        {lastSyncFailed ? (
          <p className="mt-3 text-sm text-red-700">
            Latest refresh failed. Dashboard keeps retrying automatically.
          </p>
        ) : null}
      </header>

      <section>
        <SentimentChart data={chartData} />
      </section>

      <section>
        <FeedbackTable
          data={feedback}
          hasNext={Boolean(nextCursor)}
          hasPrevious={cursorHistory.length > 0}
          isLoading={isLoading}
          onNextPage={onNextPage}
          onPreviousPage={onPreviousPage}
        />
      </section>
    </main>
  );
}
