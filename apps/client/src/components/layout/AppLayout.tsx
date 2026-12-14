import type { ReactNode } from 'react';
import { site } from '../../config/site';

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        className="skip-link button button--primary"
        href={`#${site.sections.main}`}
      >
        Skip to content
      </a>
      <header className="site-header">
        <div className="container site-header__inner">
          <a className="brand" href="/" aria-label={`${site.name} home`}>
            <span className="brand__mark" aria-hidden="true">
              <span className="book-mark" />
            </span>
            {site.name}
          </a>
          <nav aria-label="Main navigation">
            <ul className="site-nav">
              <li>
                <a href={`#${site.sections.catalog}`}>Catalog</a>
              </li>
              <li>
                <a href={`#${site.sections.status}`}>Service status</a>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main id={site.sections.main} tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
