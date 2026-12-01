import type { Database } from '../db';
import { type AnalysisRepository, DrizzleAnalysisRepository } from './analysisRepository';
import { type ArticleRepository, DrizzleArticleRepository } from './articleRepository';

export interface Repositories {
  articles: ArticleRepository;
  analyses: AnalysisRepository;
}

export function createRepositories(db: Database): Repositories {
  return {
    articles: new DrizzleArticleRepository(db),
    analyses: new DrizzleAnalysisRepository(db),
  };
}
