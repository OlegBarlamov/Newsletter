import type { AnalysisOutput, SentimentLabel } from '@news-insight/shared';
import { delay } from '../lib/delay';
import { apiError } from '../lib/errors';
import type { LlmClient, LlmInput } from './types';

/**
 * LLM failure scenarios. `LlmInput` carries no URL, so `MockExtractor` puts a marker for the
 * `/llm-quota/`, `/llm-timeout/` and `/llm-invalid/` URL paths at the start of the text.
 */
export const MOCK_LLM_SCENARIOS = ['quota', 'timeout', 'invalid'] as const;
export type MockLlmScenario = (typeof MOCK_LLM_SCENARIOS)[number];

export const mockLlmMarker = (scenario: MockLlmScenario) => `[mock-llm:${scenario}]`;

const MARKER_RE = /^\[mock-llm:(quota|timeout|invalid)\]\s*/;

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

/**
 * Deterministic stand-in for OpenAI (`LLM_PROVIDER=mock`): sentiment from positive/negative cue
 * words, the TL;DR and key points from the first sentences. Same input, same output.
 */
export class MockLlmClient implements LlmClient {
  readonly provider = 'mock';
  readonly model = 'mock-lexicon-v1';

  constructor(private readonly latencyMs = 800) {}

  async analyze({ title, text }: LlmInput): Promise<AnalysisOutput> {
    await delay(this.latencyMs);
    const scenario = MARKER_RE.exec(text)?.[1] as MockLlmScenario | undefined;
    switch (scenario) {
      case 'quota':
        throw apiError('LLM_UNAVAILABLE', 'The AI provider quota is used up. Try again later.');
      case 'timeout':
        throw apiError('LLM_TIMEOUT', 'The AI provider did not answer in time.');
      case 'invalid':
        throw apiError('LLM_INVALID_OUTPUT', 'The AI provider returned an invalid analysis.');
    }
    return lexiconAnalysis(title, text);
  }
}

const countMatches = (text: string, words: string[]) =>
  words.reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0);

const splitSentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

export function lexiconAnalysis(title: string, text: string): AnalysisOutput {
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
