import type { ReactNode } from 'react';
import { linkClass } from '../lib/styles';

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`text-sm ${linkClass}`}>
      {children} <span aria-hidden="true">↗</span>
      <span className="sr-only">opens in a new tab</span>
    </a>
  );
}
