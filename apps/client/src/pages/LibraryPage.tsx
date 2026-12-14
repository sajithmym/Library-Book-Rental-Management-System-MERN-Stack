import readingRoom from '../assets/reading-room.webp';
import { site } from '../config/site';
import { ServiceStatus } from '../features/health/ServiceStatus';

export function LibraryPage() {
  return (
    <>
      <section className="hero" aria-labelledby="library-heading">
        <div className="container hero__inner">
          <div className="hero__copy">
            <h1 id="library-heading">Explore the library</h1>
            <p>
              Discover a collection of fiction, non-fiction, academic books, and
              comics as the catalog takes shape.
            </p>
            <a
              className="button button--primary"
              href={`#${site.sections.catalog}`}
            >
              View catalog <span aria-hidden="true">↓</span>
            </a>
          </div>
          <img
            className="hero__image"
            src={readingRoom}
            alt=""
            width="1536"
            height="1024"
            fetchPriority="high"
          />
        </div>
      </section>
      <div className="container library-panels">
        <section id={site.sections.catalog} aria-labelledby="catalog-heading">
          <h2 id="catalog-heading">Book catalog</h2>
          <div className="catalog-empty">
            <span className="catalog-empty__icon" aria-hidden="true">
              <span className="book-mark" />
            </span>
            <div>
              <h3>The catalog is coming soon</h3>
              <p className="muted">
                Book listings and rental availability will appear here.
              </p>
            </div>
          </div>
        </section>
        <ServiceStatus />
      </div>
    </>
  );
}
