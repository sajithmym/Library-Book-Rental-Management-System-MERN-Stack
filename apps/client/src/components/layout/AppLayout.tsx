import type { ReactNode } from 'react';
import { site } from '../../config/site';
import { uiText } from '../../config/ui.constants';
import { buttonStyles } from '../ui/button.styles';
import { Header } from './Header';

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        className={buttonStyles(
          'primary',
          'fixed start-page-gutter top-2 z-10 -translate-y-[200%] focus:translate-y-0',
        )}
        href={`#${site.sections.main}`}
      >
        {uiText.skipToContent}
      </a>
      <Header />
      <main
        className="focus:outline-none"
        id={site.sections.main}
        tabIndex={-1}
      >
        {children}
      </main>
    </>
  );
}
