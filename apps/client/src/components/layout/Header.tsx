import { site } from '../../config/site';
import { uiText } from '../../config/ui.constants';
import { BookMark } from '../ui/BookMark';
import { Container } from './Container';

const navigation = [
  { section: site.sections.catalog, label: uiText.catalog.navigation },
  { section: site.sections.status, label: uiText.serviceStatus.title },
];

export function Header() {
  return (
    <header className="border-b border-line">
      <Container className="flex min-h-17 flex-wrap items-center justify-between gap-x-4 py-2">
        <a
          className="inline-flex min-h-11 items-center gap-2.5 font-heading text-2xl tracking-tight"
          href="/"
          aria-label={`${site.name} home`}
        >
          <span className="grid size-8 place-items-center rounded-control border border-brand bg-brand-subtle text-brand">
            <BookMark />
          </span>
          {site.name}
        </a>
        <nav aria-label={uiText.navigationLabel}>
          <ul className="flex flex-wrap items-center gap-x-3 sm:gap-x-6">
            {navigation.map(({ section, label }) => (
              <li key={section}>
                <a
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-muted underline-offset-4 hover:text-brand hover:underline"
                  href={`#${section}`}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
    </header>
  );
}
