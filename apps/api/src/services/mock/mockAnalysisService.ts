import type {
  AnalysisOutput,
  AnalyzeResponse,
  ArticleRef,
  ContentStatus,
  SentimentLabel,
} from '@news-insight/shared';
import { delay } from '../../lib/delay';
import { ApiError } from '../../lib/errors';
import { normalizeUrl } from '../../lib/url';
import type { Repositories } from '../../repositories/types';
import { findCachedAnalysis, saveAnalysis, type AnalysisService } from '../analysisService';

export interface MockAnalysisServiceOptions {
  /** Simulated extraction + LLM latency for uncached requests. */
  latencyMs?: number;
}

/**
 * Deterministic stand-in for extraction + LLM. Content status is derived from the article:
 * `fullText` -> full; URL containing `/paywall/` -> paywalled; `/longread/` -> full but truncated;
 * otherwise snippet only -> partial; no text at all -> 422.
 */
export class MockAnalysisService implements AnalysisService {
  readonly llm = { provider: 'mock', model: 'mock-lexicon-v1' };
  private readonly latencyMs: number;

  constructor(
    private readonly repositories: Repositories,
    options: MockAnalysisServiceOptions = {},
  ) {
    this.latencyMs = options.latencyMs ?? 800;
  }

  async analyze(article: ArticleRef): Promise<AnalyzeResponse> {
    const urlNormalized = normalizeUrl(article.url);
    const existing = await findCachedAnalysis(this.repositories, urlNormalized);
    if (existing) return { analysis: existing, cached: true };

    const content = mockExtract(article);
    await delay(this.latencyMs);

    const { fullText: _omit, ...snapshot } = article;
    return saveAnalysis(this.repositories, {
      article: snapshot,
      urlNormalized,
      contentText: content.text,
      contentStatus: content.status,
      inputTruncated: content.truncated,
      output: mockLlm(article.title, content.text),
      llm: this.llm,
      at: new Date(),
    });
  }
}

function mockExtract(article: ArticleRef): {
  text: string;
  status: ContentStatus;
  truncated: boolean;
} {
  if (article.fullText?.trim()) return { text: article.fullText, status: 'full', truncated: false };
  const snippet = article.snippet?.trim();
  if (!snippet) {
    throw new ApiError(422, 'NO_CONTENT', 'No usable article content could be extracted.');
  }
  const path = new URL(article.url).pathname;
  if (path.includes('/paywall/')) return { text: snippet, status: 'paywalled', truncated: false };
  if (path.includes('/longread/')) return { text: snippet, status: 'full', truncated: true };
  return { text: snippet, status: 'partial', truncated: false };
}

const POSITIVE = [
  'record',
  'growth',
  'opens',
  'win',
  'breakthrough',
  'improve',
  'success',
  'praised',
  'boost',
  'gains',
  'recovery',
  'savings',
  'rose',
  'hopes',
];
const NEGATIVE = [
  'layoffs',
  'damage',
  'storm',
  'decline',
  'crisis',
  'delay',
  'losses',
  'warn',
  'cuts',
  'breach',
  'attackers',
  'concern',
  'drought',
  'backlog',
];

function countMatches(text: string, words: string[]) {
  return words.reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0);
}

function splitSentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function mockLlm(title: string, text: string): AnalysisOutput {
  const lower = `${title} ${text}`.toLowerCase();
  const pos = countMatches(lower, POSITIVE);
  const neg = countMatches(lower, NEGATIVE);
  const score = pos + neg === 0 ? 0 : Math.round(((pos - neg) / (pos + neg)) * 100) / 100;

  let label: SentimentLabel;
  if (pos > 0 && neg > 0 && Math.abs(score) < 0.5) label = 'mixed';
  else if (score > 0.2) label = 'positive';
  else if (score < -0.2) label = 'negative';
  else label = 'neutral';

  const sentences = splitSentences(text);
  const keyPoints = sentences.slice(0, 5);
  const fillers = [
    `Headline: ${title}`,
    'Details beyond the available text are not covered.',
    'This is a deterministic mock analysis.',
  ];
  for (const filler of fillers) {
    if (keyPoints.length >= 3) break;
    keyPoints.push(filler);
  }

  return {
    tldr: sentences[0] ?? title,
    keyPoints,
    sentiment: {
      label,
      score,
      rationale: `Mock rationale: found ${pos} positive and ${neg} negative cue words in the text.`,
    },
  };
}
