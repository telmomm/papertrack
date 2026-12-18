import { NORMALIZED_EVENT_TYPES } from '@papertrack/domain';
import { LocalDataPanel } from './features/settings/LocalDataPanel.tsx';

const principles = [
  {
    title: 'Local-first',
    body: 'Your manuscripts and submissions are stored in this browser. No account is required.',
  },
  {
    title: 'Portal-first',
    body: 'Automatic updates come only from official submission portals, their APIs or tracking URLs you are authorized to use.',
  },
  {
    title: 'No passwords, no email',
    body: 'PaperTrack never asks for your editorial-portal passwords and never reads your mailbox.',
  },
  {
    title: 'Transparent',
    body: `Every status keeps its source, observation date and confidence level. ${NORMALIZED_EVENT_TYPES.length} normalized editorial events, and the original wording is always preserved.`,
  },
] as const;

const pills = ['Privacy-first', 'Local-first', 'Cloud optional', 'Open source'] as const;

export function App() {
  return (
    <div className="min-h-dvh bg-brand-paper text-brand-navy">
      <header className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-5">
        <img src="/logo-horizontal.svg" alt="PaperTrack" className="h-10 w-auto sm:h-12" />
        <span className="ml-auto shrink-0 rounded-full bg-brand-light-blue px-3 py-1 text-xs font-semibold text-brand-navy">
          Early development
        </span>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-16">
        <section className="rounded-3xl bg-linear-to-br from-brand-navy to-brand-navy-light px-6 py-14 text-white sm:px-10 sm:py-20">
          <p className="text-xs font-extrabold tracking-[0.12em] text-brand-teal uppercase">
            Open-source research productivity
          </p>
          <h1 className="mt-3 max-w-3xl text-4xl leading-tight font-bold tracking-tight sm:text-6xl">
            Track your <span className="text-[#42d5ef]">scientific manuscripts.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-[#d9eef7]">
            Bring submissions, editorial events and personal review timelines together in one clear
            view. Keep control of your data from the start.
          </p>
          <ul className="mt-8 flex flex-wrap gap-3">
            {pills.map((pill) => (
              <li
                key={pill}
                className="rounded-full border border-[#6fa8c5] px-3 py-1.5 text-sm text-[#e5f6fb]"
              >
                {pill}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="principles-heading" className="mt-14">
          <p className="text-xs font-extrabold tracking-[0.12em] text-brand-teal uppercase">
            Why PaperTrack
          </p>
          <h2 id="principles-heading" className="mt-2 text-2xl font-bold sm:text-3xl">
            One clear view of every submission.
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {principles.map((principle) => (
              <li
                key={principle.title}
                className="rounded-2xl border border-[#dce8ee] bg-white p-6"
              >
                <h3 className="font-semibold">{principle.title}</h3>
                <p className="mt-1.5 text-sm text-brand-slate">{principle.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-14">
          <LocalDataPanel />
        </div>

        <p className="mt-6 text-sm text-brand-slate">
          The tracking dashboard is under construction. Nothing you do here is sent to a server.
        </p>
      </main>

      <footer className="border-t border-[#dce8ee]">
        <p className="mx-auto max-w-5xl px-4 py-6 text-sm text-brand-slate">
          PaperTrack is an independent open-source project and is not affiliated with publishers or
          submission-platform providers.{' '}
          <a
            href="https://github.com/telmomm/papertrack"
            className="font-medium text-brand-navy underline decoration-brand-teal underline-offset-2"
          >
            Source code on GitHub
          </a>
          .
        </p>
      </footer>
    </div>
  );
}
