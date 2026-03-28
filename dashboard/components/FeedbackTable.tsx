'use client';

import { useMemo, useState } from 'react';

interface FeedbackItem {
  feedbackId: string;
  createdAt: string;
  source: string;
  category: string;
  sentimentScore: number;
  message: string;
}

interface FeedbackTableProps {
  data: FeedbackItem[];
}

export function FeedbackTable({ data }: FeedbackTableProps) {
  const [filter, setFilter] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'sentimentScore'>('createdAt');

  const filteredData = useMemo(() => {
    const normalized = filter.trim().toLowerCase();
    const base = normalized
      ? data.filter(
          (item) =>
            item.source.toLowerCase().includes(normalized) ||
            item.category.toLowerCase().includes(normalized) ||
            item.message.toLowerCase().includes(normalized),
        )
      : data;

    return [...base].sort((a, b) => {
      if (sortBy === 'sentimentScore') {
        return b.sentimentScore - a.sentimentScore;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [data, filter, sortBy]);

  return (
    <div className="card overflow-hidden">
      <div className="border-b border-slate-200 p-4">
        <h2 className="text-lg font-semibold">Recent feedback</h2>
        <div className="mt-3 flex flex-col gap-2 md:flex-row">
          <input
            className="rounded border border-slate-300 px-3 py-2"
            placeholder="Filter by source/category/text"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as 'createdAt' | 'sentimentScore')}
          >
            <option value="createdAt">Sort by newest</option>
            <option value="sentimentScore">Sort by sentiment</option>
          </select>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-100 text-slate-700">
            <tr>
              <th className="px-4 py-3">Time</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Sentiment</th>
              <th className="px-4 py-3">Message</th>
            </tr>
          </thead>
          <tbody>
            {filteredData.map((item) => (
              <tr key={item.feedbackId} className="border-b border-slate-100">
                <td className="px-4 py-3">{new Date(item.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3">{item.source}</td>
                <td className="px-4 py-3">{item.category}</td>
                <td className="px-4 py-3">{item.sentimentScore}</td>
                <td className="max-w-md truncate px-4 py-3">{item.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
