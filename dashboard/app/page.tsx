import { FeedbackTable } from '@/components/FeedbackTable';
import { SentimentChart } from '@/components/SentimentChart';

interface FeedbackItem {
  feedbackId: string;
  createdAt: string;
  source: string;
  category: string;
  sentimentScore: number;
  message: string;
}

async function getFeedback(): Promise<FeedbackItem[]> {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:3000';
  const response = await fetch(`${baseUrl}/api/feedback`, {
    cache: 'no-store',
  });

  if (!response.ok) {
    return [];
  }

  const payload = (await response.json()) as { items: FeedbackItem[] };
  return payload.items;
}

export default async function HomePage() {
  const feedback = await getFeedback();

  const chartData = feedback
    .slice(0, 20)
    .reverse()
    .map((item) => ({
      timestamp: new Date(item.createdAt).toLocaleTimeString(),
      sentimentScore: item.sentimentScore ?? 0,
    }));

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 p-6">
      <header className="card p-6">
        <p className="text-sm uppercase tracking-wider text-teal-700">AI Feedback Loop</p>
        <h1 className="text-3xl font-bold">Customer Pulse Dashboard</h1>
        <p className="mt-2 text-slate-600">
          Real-time sentiment overview, critical complaints, and category breakdown.
        </p>
      </header>

      <section>
        <SentimentChart data={chartData} />
      </section>

      <section>
        <FeedbackTable data={feedback} />
      </section>
    </main>
  );
}