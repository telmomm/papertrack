import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useConfirm } from '../../app/confirm-context.ts';
import { Button } from '../../components/Button.tsx';
import { FormError } from '../../components/Field.tsx';
import { Card, Loading, PageHeader } from '../../components/Layout.tsx';
import { buttonClasses } from '../../components/styles.ts';
import { signInUrl, useSession, type SessionUser } from '../../data/session.ts';
import { OrcidIcon } from './OrcidIcon.tsx';

const SIGN_IN_ERRORS: Record<string, string> = {
  denied: 'You cancelled the sign-in at ORCID.',
  expired: 'The sign-in took too long or was started in another tab. Please try again.',
  failed: 'ORCID could not confirm your sign-in. Please try again in a moment.',
  unavailable: 'Sign-in is not available on this server yet.',
};

export function AccountPage() {
  const { state } = useSession();
  const [params] = useSearchParams();
  const error = SIGN_IN_ERRORS[params.get('signin') ?? ''];

  return (
    <div className="space-y-6">
      <PageHeader title="Account" />
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm">
          {error}
        </p>
      )}
      {state.status === 'loading' && <Loading />}
      {state.status === 'unavailable' && (
        <Card className="p-6 text-sm">
          Accounts need the PaperTrack server. This copy of PaperTrack runs only in your browser:
          your data stays here, with no account.
        </Card>
      )}
      {state.status === 'ready' &&
        (state.user ? (
          <SignedIn user={state.user} />
        ) : (
          <SignIn orcid={state.signIn.orcid} dev={state.signIn.dev} />
        ))}
    </div>
  );
}

function SignIn({ orcid, dev }: { orcid: boolean; dev: boolean }) {
  return (
    <Card className="space-y-4 p-6">
      <h2 className="text-lg font-bold">Sign in</h2>
      <p className="text-sm text-brand-slate">
        PaperTrack uses your ORCID iD to know who you are. It does not read or change your ORCID
        record, and it does not create a new password for you.
      </p>
      {orcid ? (
        <a href={signInUrl('/account')} className={`${buttonClasses('secondary')} gap-2`}>
          <OrcidIcon className="h-5 w-5" /> Sign in with ORCID
        </a>
      ) : (
        <p className="text-sm">Sign-in is not configured on this server yet.</p>
      )}
      {dev && (
        <p>
          <a href={signInUrl('/account', 'dev')} className={buttonClasses('ghost', 'sm')}>
            Development sign-in (no ORCID)
          </a>
        </p>
      )}
    </Card>
  );
}

function SignedIn({ user }: { user: SessionUser }) {
  const { signOut, deleteAccount } = useSession();
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    const confirmed = await confirm({
      title: 'Delete your PaperTrack account?',
      body: 'Your account and everything stored with it on the server are deleted. This cannot be undone. Data kept in this browser is not affected.',
      confirmLabel: 'Delete account',
      tone: 'danger',
    });
    if (confirmed) await run(deleteAccount);
  }

  return (
    <>
      <Card className="space-y-4 p-6">
        <div>
          <p className="text-sm text-brand-slate">Signed in as</p>
          <p className="text-lg font-bold">{user.displayName ?? 'ORCID user'}</p>
          <a
            href={`https://orcid.org/${user.orcid}`}
            className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium underline decoration-brand-teal underline-offset-2"
            rel="noreferrer"
            target="_blank"
          >
            <OrcidIcon /> https://orcid.org/{user.orcid}
          </a>
        </div>
        <p className="text-sm text-brand-slate">
          Your manuscripts are still kept in this browser. They move to your account in the next
          version, with an import of what you already have.
        </p>
        <Button variant="secondary" disabled={busy} onClick={() => void run(signOut)}>
          Sign out
        </Button>
        {error && <FormError>{error}</FormError>}
      </Card>
      <Card className="space-y-3 p-6">
        <h2 className="text-lg font-bold">Delete account</h2>
        <p className="text-sm text-brand-slate">
          Removes your account and all its data from the server.
        </p>
        <Button variant="danger" disabled={busy} onClick={() => void onDelete()}>
          Delete account
        </Button>
      </Card>
    </>
  );
}
