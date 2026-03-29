export interface FeedbackItem {
  feedbackId: string;
  createdAt: string;
  source: string;
  category: string;
  sentimentScore: number;
  message: string;
}

export interface FeedbackResponse {
  items: FeedbackItem[];
  nextCursor: string | null;
}
