import { NavLink, Route, Routes } from 'react-router';
import { useReadingListCount } from './api/hooks';
import { ButtonLink } from './components/Button';
import { EmptyState } from './components/StateViews';
import { ToastProvider } from './components/ToastProvider';
import { useDocumentTitle } from './lib/useDocumentTitle';
import { AnalysisDetailPage } from './pages/AnalysisDetailPage';
import { HistoryPage } from './pages/HistoryPage';
import { SearchPage } from './pages/SearchPage';
import { ToReadPage } from './pages/ToReadPage';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex h-9 items-center gap-1.5 rounded-control px-2.5 text-sm font-medium transition-colors sm:px-3 ${
    isActive ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
  }`;

function ToReadNavLink() {
  const count = useReadingListCount();
  return (
    <NavLink to="/to-read" className={navClass}>
      {({ isActive }) => (
        <>
          {'To Read '}
          {count !== undefined && count > 0 && (
            <>
              <span
                aria-hidden="true"
                className={`min-w-5 rounded-full px-1.5 text-center text-xs leading-5 tabular-nums ${
                  isActive ? 'bg-white/20 text-white' : 'bg-brand-100 text-brand-800'
                }`}
              >
                {count}
              </span>
              <span className="sr-only">{count} saved</span>
            </>
          )}
        </>
      )}
    </NavLink>
  );
}

function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <EmptyState
      title="Page not found"
      action={
        <ButtonLink to="/" size="sm">
          Go to Top stories
        </ButtonLink>
      }
    />
  );
}

export function App() {
  return (
    <ToastProvider>
      <div className="min-h-screen">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-white focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-2 gap-y-1 px-4 py-2">
            <NavLink
              to="/"
              aria-label="News Insight home"
              className="shrink-0 rounded-sm text-base font-semibold tracking-tight text-slate-900"
            >
              News<span className="text-brand-600">Insight</span>
            </NavLink>
            <nav aria-label="Main" className="flex items-center gap-1">
              <NavLink to="/" end className={navClass}>
                Search
              </NavLink>
              <ToReadNavLink />
              <NavLink to="/history" className={navClass}>
                History
              </NavLink>
            </nav>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
          <Routes>
            <Route path="/" element={<SearchPage />} />
            <Route path="/to-read" element={<ToReadPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/history/:id" element={<AnalysisDetailPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
      </div>
    </ToastProvider>
  );
}
