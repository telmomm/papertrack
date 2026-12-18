import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ButtonLink } from '../components/Button.tsx';
import { EmptyState } from '../components/Layout.tsx';
import { AppShell } from './AppLayout.tsx';

/** Shown when a route fails to render. Never displays stack traces. */
export function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <AppShell>
      {notFound ? (
        <NotFound />
      ) : (
        <EmptyState
          title="Something went wrong"
          actions={<ButtonLink to="/">Back to dashboard</ButtonLink>}
        >
          An unexpected error occurred while showing this page. Your locally stored data has not
          been modified. Reloading the page usually helps.
        </EmptyState>
      )}
    </AppShell>
  );
}

export function NotFound({ what = 'page' }: { what?: string }) {
  return (
    <EmptyState
      title={`This ${what} does not exist`}
      actions={<ButtonLink to="/">Back to dashboard</ButtonLink>}
    >
      It may have been deleted, or the link is wrong. PaperTrack data lives in each browser, so
      links only work where the data was created.
    </EmptyState>
  );
}
