import type {
  Analysis,
  AnalysisOutput,
  ArticleSnapshot,
  ReadingListItem,
} from '@news-insight/shared';
import type {
  AnalysisRecord,
  AnalysisWithArticle,
  ArticleRecord,
  NewAnalysis,
  NewArticle,
  NewReadingListEntry,
  ReadingListRecord,
} from './types';

// ---------------------------------------------------------------------------
// Records -> API DTOs (`@news-insight/shared`)
// ---------------------------------------------------------------------------

type SnapshotFields = Pick<
  ArticleRecord,
  'url' | 'title' | 'sourceId' | 'outlet' | 'publishedAt' | 'snippet'
>;

export const toArticleSnapshot = (r: SnapshotFields): ArticleSnapshot => ({
  url: r.url,
  title: r.title,
  sourceId: r.sourceId,
  outlet: r.outlet,
  publishedAt: r.publishedAt,
  snippet: r.snippet,
});

export const toAnalysis = ({ analysis, article }: AnalysisWithArticle): Analysis => ({
  id: analysis.id,
  tldr: analysis.tldr,
  keyPoints: analysis.keyPoints,
  sentiment: {
    label: analysis.sentimentLabel,
    score: analysis.sentimentScore,
    rationale: analysis.sentimentRationale,
  },
  article: toArticleSnapshot(article),
  contentStatus: article.contentStatus,
  inputTruncated: analysis.inputTruncated,
  llmProvider: analysis.llmProvider,
  llmModel: analysis.llmModel,
  createdAt: analysis.createdAt,
});

export const toReadingListItem = (r: ReadingListRecord, analysisId?: string): ReadingListItem => ({
  id: r.id,
  article: toArticleSnapshot(r),
  addedAt: r.addedAt,
  ...(analysisId && { analysisId }),
});

// ---------------------------------------------------------------------------
// API input -> new records
// ---------------------------------------------------------------------------

export const toNewArticle = (
  snapshot: ArticleSnapshot,
  fields: Pick<ArticleRecord, 'urlNormalized' | 'contentText' | 'contentStatus' | 'fetchedAt'>,
): NewArticle => ({ ...toArticleSnapshot(snapshot), ...fields });

export const toNewAnalysis = (
  output: AnalysisOutput,
  fields: Pick<
    AnalysisRecord,
    'articleId' | 'inputTruncated' | 'llmProvider' | 'llmModel' | 'createdAt'
  >,
): NewAnalysis => ({
  tldr: output.tldr,
  keyPoints: output.keyPoints,
  sentimentLabel: output.sentiment.label,
  sentimentScore: output.sentiment.score,
  sentimentRationale: output.sentiment.rationale,
  ...fields,
});

export const toNewReadingListEntry = (
  snapshot: ArticleSnapshot,
  fields: Pick<ReadingListRecord, 'urlNormalized' | 'addedAt'>,
): NewReadingListEntry => ({ ...toArticleSnapshot(snapshot), ...fields });
