import { bookmarkletSource } from '@papertrack/portal-capture';
import { useEffect, useRef } from 'react';

/**
 * The draggable "Send to PaperTrack" bookmarklet. React refuses `javascript:`
 * URLs in `href`, so the attribute is set directly on the element.
 */
export function BookmarkletLink() {
  const ref = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    ref.current?.setAttribute('href', bookmarkletSource(window.location.origin));
  }, []);

  return (
    <a
      ref={ref}
      draggable
      onClick={(event) => event.preventDefault()}
      className="inline-flex cursor-grab items-center gap-1.5 rounded-full bg-brand-navy px-4 py-2 text-sm font-semibold text-white active:cursor-grabbing"
      title="Drag me to your bookmarks bar"
    >
      ↗ Send to PaperTrack
    </a>
  );
}

/** How to install and use the bookmarklet. */
export function BookmarkletInstructions({ portal }: { portal: string }) {
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm">
      <li>
        Drag this button to your browser’s bookmarks bar (once): <BookmarkletLink />
      </li>
      <li>Sign in to {portal} and open the list of your submissions.</li>
      <li>
        Click <strong>Send to PaperTrack</strong> in your bookmarks. PaperTrack opens and shows what
        it found before saving anything.
      </li>
    </ol>
  );
}
