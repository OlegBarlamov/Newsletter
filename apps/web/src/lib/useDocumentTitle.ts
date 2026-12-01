import { useEffect } from 'react';

const APP_NAME = 'News Insight';

/** Sets `document.title` to "<title> · News Insight" while the component is mounted. */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
