import { NORMALIZED_EVENT_TYPES } from '@papertrack/domain';
import { useState } from 'react';
import { Button, ButtonLink } from '../../components/Button.tsx';
import { FormError } from '../../components/Field.tsx';
import { eyebrowClasses } from '../../components/styles.ts';
import { createSampleData } from '../../data/sample-data.ts';
import { requestPersistentStorage, store } from '../../data/store.ts';

const principles = [
  {
    title: 'Local-first',
    body: 'Your manuscripts and submissions are stored in this browser. No account is required.',
  },
  {
    title: 'Portal-first',
    body: 'Automatic updates will come only from official portals: their APIs, your tracking links, or what you choose to send from a portal page you already see after signing in.',
  },
  {
    title: 'No passwords, no email',
    body: 'PaperTrack never asks for your editorial-portal passwords and never reads your mailbox. Your sessions and cookies never leave your browser.',
  },
  {
    title: 'Transparent',
    body: `Every status keeps its source, date and confidence. ${NORMALIZED_EVENT_TYPES.length} normalized editorial events, and the original wording is always preserved.`,
  },
] as const;

const pills = ['Privacy-first', 'Local-first', 'Cloud optional', 'Open source'] as const;

/** First-run screen, shown while there is no data. */
export function Welcome() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadExample() {
    setBusy(true);
    setError(null);
    try {
      await store.importData(createSampleData());
      await requestPersistentStorage();
    } catch {
      setError('The example data could not be loaded. Is local storage available?');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-12">
      <section className="rounded-3xl bg-linear-to-br from-brand-navy to-brand-navy-light px-6 py-12 text-white sm:px-10 sm:py-16">
        <p className={eyebrowClasses}>Open-source research productivity</p>
        <h1 className="mt-3 max-w-3xl text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
          Track your <span className="text-[#42d5ef]">scientific manuscripts.</span>
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-[#d9eef7]">
          Bring submissions, editorial events and review timelines together in one clear view. Keep
          control of your data from the start.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink
            to="/manuscripts/new"
            className="bg-brand-teal text-[#06243d] hover:bg-[#42d5ef]"
          >
            Add your first manuscript
          </ButtonLink>
          <Button
            variant="ghost"
            className="text-white ring-1 ring-[#6fa8c5] hover:bg-white/10"
            onClick={() => void loadExample()}
            disabled={busy}
          >
            Explore with example data
          </Button>
        </div>
        {error && (
          <div className="mt-4 max-w-md">
            <FormError>{error}</FormError>
          </div>
        )}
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

      <section aria-labelledby="principles-heading">
        <p className={eyebrowClasses}>Why PaperTrack</p>
        <h2 id="principles-heading" className="mt-2 text-2xl font-bold sm:text-3xl">
          One clear view of every submission.
        </h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {principles.map((principle) => (
            <li key={principle.title} className="rounded-2xl border border-[#dce8ee] bg-white p-6">
              <h3 className="font-semibold">{principle.title}</h3>
              <p className="mt-1.5 text-sm text-brand-slate">{principle.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
