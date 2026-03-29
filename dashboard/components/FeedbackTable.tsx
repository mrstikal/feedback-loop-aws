'use client';

import { useMemo, useState } from 'react';
import type { FeedbackItem } from '@/types/feedback';

type SentimentBucket =
  | 'very positive'
  | 'positive'
  | 'neutral'
  | 'negative'
  | 'very negative';

const SENTIMENT_FILTER_OPTIONS: Array<'all' | SentimentBucket> = [
  'all',
  'very positive',
  'positive',
  'neutral',
  'negative',
  'very negative',
];

const getSentimentBucket = (score: number): SentimentBucket => {
  if (score >= 80) return 'very positive';
  if (score >= 60) return 'positive';
  if (score >= 40) return 'neutral';
  if (score >= 20) return 'negative';
  return 'very negative';
};

const sentimentRowClass = (bucket: SentimentBucket): string => {
  switch (bucket) {
    case 'very positive':
      return 'bg-emerald-50/70';
    case 'positive':
      return 'bg-green-50/70';
    case 'neutral':
      return 'bg-slate-50/70';
    case 'negative':
      return 'bg-amber-50/70';
    case 'very negative':
      return 'bg-rose-50/70';
  }
};

interface FeedbackTableProps {
  data: FeedbackItem[];
  hasNext: boolean;
  hasPrevious: boolean;
  isLoading: boolean;
  onNextPage: () => void;
  onPreviousPage: () => void;
}

export function FeedbackTable({
  data,
  hasNext,
  hasPrevious,
  isLoading,
  onNextPage,
  onPreviousPage,
}: FeedbackTableProps) {
  const [filter, setFilter] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState<'all' | SentimentBucket>('all');
  const [sortBy, setSortBy] = useState<'createdAt' | 'sentimentScore'>('createdAt');

  const filteredData = useMemo(() => {
    const normalized = filter.trim().toLowerCase();
    const textFiltered = normalized
      ? data.filter(
          (item) =>
            item.source.toLowerCase().includes(normalized) ||
            item.category.toLowerCase().includes(normalized) ||
            item.message.toLowerCase().includes(normalized),
        )
      : data;
    const base =
      sentimentFilter === 'all'
        ? textFiltered
        : textFiltered.filter((item) => getSentimentBucket(item.sentimentScore) === sentimentFilter);

    return [...base].sort((a, b) => {
      if (sortBy === 'sentimentScore') {
        return b.sentimentScore - a.sentimentScore;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [data, filter, sentimentFilter, sortBy]);

  return (
    <div className="card overflow-hidden">
      <div className="border-b border-slate-200 p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Recent feedback</h2>
          <div className="flex items-center gap-2">
            <button
              className="rounded border border-slate-300 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onPreviousPage}
              disabled={!hasPrevious || isLoading}
            >
              Previous
            </button>
            <button
              className="rounded border border-slate-300 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onNextPage}
              disabled={!hasNext || isLoading}
            >
              Next
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-col gap-2 md:flex-row">
          <input
            className="rounded border border-slate-300 px-3 py-2"
            placeholder="Filter by source/category/text"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          <select
            className="rounded border border-slate-300 px-3 py-2"
            value={sentimentFilter}
            onChange={(event) => setSentimentFilter(event.target.value as 'all' | SentimentBucket)}
          >
            {SENTIMENT_FILTER_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value === 'all' ? 'All sentiment levels' : value}
              </option>
            ))}
          </select>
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
            {filteredData.map((item) => {
              const bucket = getSentimentBucket(item.sentimentScore);
              return (
              <tr
                key={item.feedbackId}
                className={`border-b border-slate-100 ${sentimentRowClass(bucket)}`}
              >
                <td className="px-4 py-3">{new Date(item.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3">{item.source}</td>
                <td className="px-4 py-3">{item.category}</td>
                <td className="px-4 py-3 font-medium">
                  {bucket} ({item.sentimentScore})
                </td>
                <td className="max-w-md truncate px-4 py-3">{item.message}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
