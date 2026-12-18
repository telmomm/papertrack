import { useEffect, useState } from 'react';
import { useConfirm } from '../../app/confirm-context.ts';
import { Button } from '../../components/Button.tsx';
import { FormError } from '../../components/Field.tsx';
import { Card } from '../../components/Layout.tsx';
import { localStore, store } from '../../data/store.ts';

interface Counts {
  manuscripts: number;
  submissions: number;
}

async function countData(target: typeof localStore | typeof store): Promise<Counts> {
  const [manuscripts, submissions] = await Promise.all([
    target.manuscripts.list(),
    target.submissions.list(),
  ]);
  return { manuscripts: manuscripts.length, submissions: submissions.length };
}

const describe = ({ manuscripts, submissions }: Counts) =>
  `${manuscripts} ${manuscripts === 1 ? 'manuscript' : 'manuscripts'} and ${submissions} ${
    submissions === 1 ? 'submission' : 'submissions'
  }`;

/**
 * Offered to a signed-in user whose browser still holds data from before:
 * copy it into the account, then optionally delete the browser copy.
 */
export function MoveLocalData() {
  const confirm = useConfirm();
  const [counts, setCounts] = useState<{ local: Counts; account: Counts } | null>(null);
  const [moved, setMoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([countData(localStore), countData(store)]).then(
      ([local, account]) => {
        if (active) setCounts({ local, account });
      },
      () => {
        if (active) setCounts(null);
      },
    );
    return () => {
      active = false;
    };
  }, [reload]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setBusy(false);
      setReload((n) => n + 1);
    }
  }

  async function move() {
    if (!counts) return;
    if (counts.account.manuscripts > 0) {
      const confirmed = await confirm({
        title: 'Replace the data in your account?',
        body: `Your account already has ${describe(counts.account)}. They will be replaced by the ${describe(counts.local)} in this browser.`,
        confirmLabel: 'Replace account data',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    await run(async () => {
      const { data } = await localStore.exportData();
      await store.importData(data);
      setMoved(true);
    });
  }

  async function deleteLocalCopy() {
    await run(async () => {
      await localStore.clear();
      setMoved(false);
    });
  }

  if (!counts || counts.local.manuscripts === 0) return null;

  return (
    <Card className="space-y-3 p-6">
      <h2 className="text-lg font-bold">Data in this browser</h2>
      {moved ? (
        <>
          <p className="text-sm">
            Done: your account now has the {describe(counts.local)} from this browser. The browser
            still keeps a copy, which you no longer need.
          </p>
          <Button variant="secondary" disabled={busy} onClick={() => void deleteLocalCopy()}>
            Delete the copy in this browser
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-brand-slate">
            This browser has {describe(counts.local)} saved before you signed in. Move them to your
            account to see them on any device.
          </p>
          <Button disabled={busy} onClick={() => void move()}>
            Move to my account
          </Button>
        </>
      )}
      {error && <FormError>{error}</FormError>}
    </Card>
  );
}
