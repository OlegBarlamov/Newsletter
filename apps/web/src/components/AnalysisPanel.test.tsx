import type { Analysis } from '@news-insight/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AnalysisPanel } from './AnalysisPanel';
import { ContentStatusBadge } from './ContentStatusBadge';
import { SentimentBadge } from './SentimentBadge';

const analysis: Analysis = {
  id: '1',
  tldr: 'Contoso reported record revenue <b>and</b> layoffs.',
  keyPoints: ['Revenue rose 34%.', 'About 800 jobs cut.', 'Shares rose 6%.'],
  sentiment: { label: 'mixed', score: -0.25, rationale: 'Strong results offset by job cuts.' },
  article: {
    url: 'https://example.com/contoso',
    title: 'Contoso results',
    sourceId: 'mock-fulltext',
    outlet: 'The Example Ledger',
    publishedAt: '2026-11-29T10:00:00.000Z',
    snippet: null,
  },
  contentStatus: 'partial',
  inputTruncated: true,
  llmProvider: 'mock',
  llmModel: 'mock-lexicon-v1',
  createdAt: '2026-11-29T12:00:00.000Z',
};

describe('AnalysisPanel', () => {
  it('renders summary, key points, sentiment, content status and metadata', () => {
    render(<AnalysisPanel analysis={analysis} />);

    // Text is rendered literally, never as HTML.
    expect(
      screen.getByText('Contoso reported record revenue <b>and</b> layoffs.'),
    ).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();

    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(analysis.keyPoints);

    expect(screen.getByText('Mixed')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Sentiment score' })).toHaveAttribute(
      'aria-valuenow',
      '-0.25',
    );
    expect(screen.getByText('-0.25')).toBeInTheDocument();
    expect(screen.getByText('Strong results offset by job cuts.')).toBeInTheDocument();

    expect(screen.getByText('Partial')).toBeInTheDocument();
    expect(screen.getByText('truncated')).toBeInTheDocument();
    expect(screen.getByText(/mock · mock-lexicon-v1/)).toBeInTheDocument();

    const link = screen.getByRole('link', { name: /original article/i });
    expect(link).toHaveAttribute('href', 'https://example.com/contoso');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});

describe('AnalysisPanel content notes', () => {
  it('explains partial content and truncation', () => {
    render(<AnalysisPanel analysis={analysis} />);
    expect(screen.getByText(/Only part of the article was available/)).toBeInTheDocument();
    expect(screen.getByText(/only its first part was analyzed/)).toBeInTheDocument();
  });

  it('explains a paywalled article', () => {
    render(<AnalysisPanel analysis={{ ...analysis, contentStatus: 'paywalled' }} />);
    expect(screen.getByText('Paywalled')).toBeInTheDocument();
    expect(screen.getByText(/paywalled — only the snippet was analyzed/)).toBeInTheDocument();
  });

  it('adds no note for full, untruncated text', () => {
    render(
      <AnalysisPanel analysis={{ ...analysis, contentStatus: 'full', inputTruncated: false }} />,
    );
    expect(screen.getByText('Full text')).toBeInTheDocument();
    expect(screen.queryByText(/analyzed\.$|incomplete/)).toBeNull();
    expect(screen.queryByText('truncated')).toBeNull();
  });
});

describe('badges', () => {
  it.each([
    ['positive', 'Positive', 'emerald'],
    ['negative', 'Negative', 'rose'],
    ['neutral', 'Neutral', 'slate'],
    ['mixed', 'Mixed', 'amber'],
  ] as const)('SentimentBadge %s', (label, text, color) => {
    render(<SentimentBadge label={label} />);
    expect(screen.getByText(text).className).toContain(color);
  });

  it.each([
    ['full', 'Full text'],
    ['partial', 'Partial'],
    ['paywalled', 'Paywalled'],
    ['failed', 'Failed'],
  ] as const)('ContentStatusBadge %s', (status, text) => {
    render(<ContentStatusBadge status={status} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText('truncated')).toBeNull();
  });
});
