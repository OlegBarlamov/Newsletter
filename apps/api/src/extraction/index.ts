import type { Config } from '../config';
import { notImplemented } from '../lib/errors';
import type { ContentExtractor } from './types';

export type { ContentExtractor, ExtractedContent } from './types';

export interface ExtractionDeps {
  config: Pick<Config, 'EXTRACTOR' | 'MIN_FULLTEXT_CHARS'>;
}

/** `EXTRACTOR=mock` (default) or `readability`. */
export function createContentExtractor({ config }: ExtractionDeps): ContentExtractor {
  switch (config.EXTRACTOR) {
    case 'readability':
      // Track D: safeFetch + Readability with snippet fallback.
      return stubExtractor('readability');
    case 'mock':
      // M-API: MockExtractor (extraction/mockExtractor.ts), status from the URL path.
      return stubExtractor('mock');
  }
}

function stubExtractor(name: string): ContentExtractor {
  return {
    extract: async () => {
      throw notImplemented(`Content extractor "${name}"`);
    },
  };
}
