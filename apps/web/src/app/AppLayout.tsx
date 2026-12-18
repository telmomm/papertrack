import type { ReactNode } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { ButtonLink } from '../components/Button.tsx';
import { buttonClasses } from '../components/styles.ts';
import { SessionProvider } from '../data/SessionProvider.tsx';
import { signInUrl, useSession } from '../data/session.ts';
import { OrcidIcon } from '../features/account/OrcidIcon.tsx';

const navItems = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/manuscripts', label: 'Manuscripts', end: false },
  { to: '/settings', label: 'Settings', end: false },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-brand-manuscript text-brand-navy">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="border-b border-[#dce8ee] bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link to="/" className="shrink-0" aria-label="PaperTrack home">
            <img src="/logo-horizontal.svg" alt="PaperTrack" className="h-9 w-auto" />
          </Link>
          <nav aria-label="Main" className="order-last flex w-full gap-1 sm:order-none sm:w-auto">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-brand-light-blue text-brand-navy'
                      : 'text-brand-slate hover:text-brand-navy'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <ButtonLink to="/track" size="sm" className="ml-auto">
            + Track a submission
          </ButtonLink>
          <AccountLink />
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-10">
        {children}
      </main>

      <footer className="border-t border-[#dce8ee]">
        <p className="mx-auto max-w-5xl px-4 py-6 text-xs text-brand-slate">
          Your data stays in this browser. PaperTrack is an independent open-source project, not
          affiliated with publishers or submission-platform providers.{' '}
          <a
            href="https://github.com/telmomm/papertrack"
            className="font-medium text-brand-navy underline decoration-brand-teal underline-offset-2"
          >
            Source code
          </a>
        </p>
      </footer>
    </div>
  );
}

/** Sign-in or account shortcut; hidden when there is no PaperTrack server. */
function AccountLink() {
  const { state } = useSession();
  const location = useLocation();
  if (state.status !== 'ready') return null;
  if (state.user) {
    return (
      <NavLink
        to="/account"
        className="inline-flex max-w-40 items-center gap-1.5 truncate text-sm font-semibold text-brand-slate hover:text-brand-navy"
      >
        <OrcidIcon /> <span className="truncate">{state.user.displayName ?? 'Account'}</span>
      </NavLink>
    );
  }
  if (!state.signIn.orcid) return null;
  return (
    <a
      href={signInUrl(location.pathname + location.search)}
      className={buttonClasses('ghost', 'sm')}
    >
      Sign in
    </a>
  );
}

export function AppLayout() {
  return (
    <SessionProvider>
      <AppShell>
        <Outlet />
        <ScrollRestoration />
      </AppShell>
    </SessionProvider>
  );
}
