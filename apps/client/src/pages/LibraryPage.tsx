import readingRoom from '../assets/reading-room.webp';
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
        className="border-b border-line bg-feature"
        aria-labelledby="library-heading"
      >
        <Container className="grid items-center gap-8 py-8 md:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] md:gap-12 md:py-12 lg:gap-20 lg:py-18">
          <div>
            <h1
              className="max-w-[11ch] font-heading text-display leading-none tracking-display text-brand"
              id="library-heading"
            >
              Explore the library
            </h1>
            <p className="mt-5 mb-7 max-w-[33ch] text-lead text-muted">
              Discover a collection of fiction, non-fiction, academic books, and
              comics as the catalog takes shape.
            </p>
            <a
              className={buttonStyles('primary')}
              href={`#${site.sections.catalog}`}
            >
              {uiText.catalog.open} <span aria-hidden="true">↓</span>
            </a>
          </div>
          <img
            className="h-auto w-full rounded-panel bg-brand"
            src={readingRoom}
            alt=""
            width="1536"
            height="1024"
            fetchPriority="high"
          />
        </Container>
      </section>
      <Container className="grid items-start gap-6 py-8 md:grid-cols-[minmax(0,1fr)_minmax(16rem,21rem)] md:gap-8 md:py-12 lg:gap-14">
        <section
          className="scroll-mt-6 space-y-5"
          id={site.sections.catalog}
          aria-labelledby="catalog-heading"
        >
          <h2
            className="font-heading text-section leading-tight text-brand"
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
