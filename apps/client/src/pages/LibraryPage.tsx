import libraryStillLife from '../assets/library-still-life.webp';
import { Container } from '../components/layout/Container';
import { BookMark } from '../components/ui/BookMark';
import { buttonStyles } from '../components/ui/button.styles';
import { EmptyState } from '../components/ui/EmptyState';
import { site } from '../config/site';
import { uiText } from '../config/ui.constants';
import { ServiceStatus } from '../features/health/ServiceStatus';

export function LibraryPage() {
  return (
    <>
      <section
        className="border-b border-line"
        aria-labelledby="library-heading"
      >
        <Container className="grid items-center gap-8 py-9 md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] md:gap-12 md:py-14 lg:gap-18">
          <div>
            <h1
              className="font-heading text-display leading-none tracking-display"
              id="library-heading"
            >
              {uiText.library.titleStart}{' '}
              <em className="block font-normal text-brand">
                {uiText.library.titleEnd}
              </em>
            </h1>
            <p className="mt-5 mb-6 max-w-[34ch] text-lead text-muted">
              {uiText.library.introduction}
            </p>
            <a
              className={buttonStyles('primary')}
              href={`#${site.sections.catalog}`}
            >
              {uiText.catalog.open} <span aria-hidden="true">↓</span>
            </a>
          </div>
          <div className="relative isolate me-2 mb-2">
            <span
              className="pointer-events-none absolute inset-0 translate-x-2 translate-y-2 rounded-panel border border-brand"
              aria-hidden="true"
            />
            <img
              className="relative aspect-3/2 w-full rounded-panel border border-brand bg-feature object-cover"
              src={libraryStillLife}
              alt=""
              width="1536"
              height="1024"
              fetchPriority="high"
            />
          </div>
        </Container>
      </section>
      <Container className="space-y-7 py-8 md:space-y-8 md:py-10">
        <section
          className="scroll-mt-6 space-y-4"
          id={site.sections.catalog}
          aria-labelledby="catalog-heading"
        >
          <h2
            className="font-heading text-section leading-tight"
            id="catalog-heading"
          >
            {uiText.catalog.title}
          </h2>
          <EmptyState
            title={uiText.catalog.emptyTitle}
            description={uiText.catalog.emptyDetail}
            icon={<BookMark />}
          />
        </section>
        <ServiceStatus />
      </Container>
    </>
  );
}
