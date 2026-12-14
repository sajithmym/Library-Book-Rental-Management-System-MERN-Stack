import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { site } from '../../config/site';
import { uiText } from '../../config/ui.constants';
import { buttonStyles } from '../ui/button.styles';
import { Header } from './Header';

export function AppLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!window.location.hash) document.documentElement.scrollTop = 0;
  }, [pathname]);

  return (
    <>
      <a
        className={buttonStyles(
          'primary',
          'pointer-events-none fixed start-page-gutter top-2 z-10 opacity-0 focus:pointer-events-auto focus:opacity-100',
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
