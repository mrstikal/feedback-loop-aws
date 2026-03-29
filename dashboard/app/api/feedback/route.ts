import { NextResponse } from 'next/server';
import { getFeedbackData, parseCursor } from './data';

export async function GET(request: Request) {
  const tableName = process.env.FEEDBACK_TABLE_NAME;
  const url = new URL(request.url);
  const rawLimit = Number.parseInt(url.searchParams.get('limit') ?? '20', 10);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 100)) : 20;
  const rawCursor = url.searchParams.get('cursor');
  const cursor = parseCursor(rawCursor);

  if (!tableName) {
    return NextResponse.json({ items: [], nextCursor: null });
  }
  if (rawCursor && !cursor) {
    return NextResponse.json(
      { error: 'Invalid cursor format. Expected a valid encoded pagination cursor.' },
      { status: 400 },
    );
  }

  const payload = await getFeedbackData({
    tableName,
    limit,
    cursor,
  });
  return NextResponse.json(payload);
}
