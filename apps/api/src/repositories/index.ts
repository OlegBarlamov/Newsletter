import { type AnalysisRepository, InMemoryAnalysisRepository } from './analysisRepository';
import { type ArticleRepository, InMemoryArticleRepository } from './articleRepository';

export interface Repositories {
  articles: ArticleRepository;
  analyses: AnalysisRepository;
}

/** Data lives only as long as the process (until the Drizzle repositories land). */
export function createInMemoryRepositories(): Repositories {
  const articles = new InMemoryArticleRepository();
  return { articles, analyses: new InMemoryAnalysisRepository(articles) };
}
