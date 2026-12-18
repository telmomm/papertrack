import { NORMALIZED_EVENT_TYPES } from '@papertrack/domain';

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

export function App() {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-4">
          <img src="/favicon.svg" alt="" className="size-8" />
          <span className="text-lg font-semibold tracking-tight">PaperTrack</span>
          <span className="ml-auto rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
            Early development
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
        <section className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            One place to follow every manuscript you have under review.
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            PaperTrack is an open-source, local-first tracker for scientific manuscript submissions
            across journals and publishers: statuses, timelines and review times in a single view.
          </p>
        </section>

        <section aria-labelledby="principles-heading" className="mt-12">
          <h2 id="principles-heading" className="sr-only">
            Principles
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {principles.map((principle) => (
              <li
                key={principle.title}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <h3 className="font-medium">{principle.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600">{principle.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-12 text-sm text-slate-500">
          The tracking dashboard is under construction. Nothing you do here is sent to a server.
        </p>
      </main>
    </div>
  );
}
