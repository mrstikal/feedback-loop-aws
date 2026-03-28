export const buildPrompt = (message: string, source: string): string => {
  return [
    'Analyze this customer feedback and answer in strict JSON with keys:',
    'sentimentScore (0-100), category (string), keywords (string[]), summary (string).',
    'Guidance:',
    '- sentimentScore 0 means very negative, 100 very positive.',
    '- category should be one of: billing, product_quality, support, shipping, ux, security, other.',
    '- keywords max 8 concise tokens.',
    '- summary max 25 words.',
    `Source: ${source}`,
    `Feedback: ${message}`,
  ].join('\n');
};