import { Card, PageHeader } from '../../components/Layout.tsx';
import { LocalDataPanel } from './LocalDataPanel.tsx';

export function SettingsPage() {
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Settings" title="Data and privacy" />
      <LocalDataPanel />
      <Card className="p-6 sm:p-8">
        <h2 className="text-lg font-bold">What PaperTrack does not do</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-brand-slate">
          <li>
            It does not ask for, or store, your editorial-portal passwords, and never signs in for
            you.
          </li>
          <li>
            There is no browser extension. For portals that require signing in, you send what you
            see (bookmarklet or paste); it is read in your browser and never sent to a server.
          </li>
          <li>It does not read your email.</li>
          <li>It does not send your manuscripts to any server: there is no account yet.</li>
          <li>
            It does not invent statuses: wording it cannot map reliably is shown exactly as
            recorded.
          </li>
        </ul>
        <p className="mt-4 text-sm">
          PaperTrack is open source.{' '}
          <a
            href="https://github.com/telmomm/papertrack"
            className="font-medium underline decoration-brand-teal underline-offset-2"
          >
            Read the code and documentation on GitHub
          </a>
          .
        </p>
      </Card>
    </div>
  );
}
