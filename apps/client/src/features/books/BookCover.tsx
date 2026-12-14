import { useState } from 'react';
import { API_BASE_PATH } from '@library/shared';
import fallback from '../../assets/library-still-life.webp';

const coverPrefix = API_BASE_PATH + '/books/';
export function BookCover({
  title,
  url,
  className = '',
}: {
  title: string;
  url: string | null;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const safeUrl =
    url?.startsWith(coverPrefix) && url.endsWith('/cover') && !broken
      ? url
      : fallback;
  return (
    <img
      className={
        'aspect-[2/3] w-full rounded-panel bg-feature object-cover ' + className
      }
      src={safeUrl}
      alt={
        safeUrl !== fallback
          ? 'Cover of ' + title
          : 'Cover unavailable for ' + title
      }
      onError={() => setBroken(true)}
      loading="lazy"
      width={360}
      height={540}
    />
  );
}
