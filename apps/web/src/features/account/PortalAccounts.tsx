import {
  getPortal,
  PORTALS,
  type PortalAccountStatus,
  type PortalAccountView,
} from '@papertrack/domain';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { useConfirm } from '../../app/confirm-context.ts';
import { Button } from '../../components/Button.tsx';
import { FormError, SelectField, TextField } from '../../components/Field.tsx';
import { Card, Loading } from '../../components/Layout.tsx';
import {
  connectPortalAccount,
  deletePortalAccount,
  listPortalAccounts,
  PortalAccountError,
  testPortalAccount,
  updatePortalAccount,
} from '../../data/portal-accounts.ts';
import { formatDateOrInstant } from '../../lib/dates.ts';

const STATUS: Record<PortalAccountStatus, { label: string; className: string }> = {
  pending: { label: 'Not verified yet', className: 'bg-slate-100 text-slate-700' },
  connected: { label: 'Connected', className: 'bg-emerald-50 text-emerald-800' },
  needs_attention: { label: 'Needs attention', className: 'bg-amber-50 text-amber-900' },
};

const SEALED_NOTE =
  'Your password is sealed as soon as it reaches the server: only PaperTrack’s checker can open it, to sign in for you (read only). Nobody can see it, not even you.';

/** Accounts of submission portals that require signing in. */
export function PortalAccounts() {
  const [accounts, setAccounts] = useState<PortalAccountView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = () =>
    listPortalAccounts().then(
      (list) => ({ list, error: null }),
      (cause: unknown) => ({
        list: null,
        error: cause instanceof Error ? cause.message : 'The accounts could not be loaded.',
      }),
    );

  const reload = useCallback(async () => {
    const result = await load();
    if (result.list) setAccounts(result.list);
    setError(result.error);
  }, []);

  useEffect(() => {
    let active = true;
    void load().then((result) => {
      if (!active) return;
      if (result.list) setAccounts(result.list);
      setError(result.error);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <Card className="space-y-4 p-6">
      <div>
        <h2 className="text-lg font-bold">Portal accounts</h2>
        <p className="mt-1 text-sm text-brand-slate">
          Some publishers’ portals require signing in. Connect your account once and PaperTrack
          follows your submissions there. {SEALED_NOTE}
        </p>
      </div>
      {error && <FormError>{error}</FormError>}
      {accounts === null && !error && <Loading />}
      {accounts && accounts.length > 0 && (
        <ul className="divide-y divide-[#dce8ee] rounded-xl border border-[#dce8ee]">
          {accounts.map((account) => (
            <PortalAccountRow key={account.id} account={account} onChange={reload} />
          ))}
        </ul>
      )}
      {adding ? (
        <ConnectForm
          onDone={async () => {
            setAdding(false);
            await reload();
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button variant="secondary" onClick={() => setAdding(true)}>
          Connect a portal account
        </Button>
      )}
    </Card>
  );
}

function PortalAccountRow({
  account,
  onChange,
}: {
  account: PortalAccountView;
  onChange: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const portal = getPortal(account.portalId);
  const status = STATUS[account.status];
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (done) setMessage(done);
      await onChange();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    const confirmed = await confirm({
      title: 'Disconnect this portal account?',
      body: 'PaperTrack deletes the sealed username and password and stops following this account. Your submissions and their history stay.',
      confirmLabel: 'Disconnect',
      tone: 'danger',
    });
    if (confirmed) await run(() => deletePortalAccount(account.id));
  }

  const title = account.label ?? portal?.name ?? account.portalId;

  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">{title}</p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status.className}`}>
          {status.label}
        </span>
      </div>
      <p className="text-sm text-brand-slate">
        {account.label && portal ? `${portal.name} · ` : ''}
        {account.usernameHint}
        {account.siteUrl ? ` · ${account.siteUrl.replace(/^https:\/\//, '')}` : ''}
        {account.lastVerifiedAt
          ? ` · signed in ${formatDateOrInstant(account.lastVerifiedAt)}`
          : ''}
      </p>
      {account.statusMessage && (
        <p
          className={`text-sm ${account.status === 'needs_attention' ? 'font-medium text-amber-900' : 'text-brand-slate'}`}
        >
          {account.statusMessage}
        </p>
      )}
      {!account.canTest && (
        <p className="text-sm text-brand-slate">
          PaperTrack cannot sign in to {portal?.name ?? 'this portal'} yet: support is coming. Your
          account is ready for then.
        </p>
      )}
      {editing ? (
        <CredentialsForm
          onSubmit={async (credentials) => {
            await updatePortalAccount(account.id, { credentials });
            setEditing(false);
            await onChange();
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {account.canTest && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void run(
                  () => testPortalAccount(account.id),
                  'Signing in… the result appears here in a moment.',
                )
              }
            >
              Test sign-in
            </Button>
          )}
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(true)}>
            Change username or password
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void onDelete()}>
            Disconnect
          </Button>
        </div>
      )}
      {message && <p className="text-sm text-brand-slate">{message}</p>}
    </li>
  );
}

function CredentialsForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (credentials: { username: string; password: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      await onSubmit({ username, password });
    } catch (cause) {
      if (cause instanceof PortalAccountError) {
        setErrors(cause.fieldErrors);
        setFormError(cause.message);
      } else {
        setFormError('The account could not be saved.');
      }
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Username"
          name="username"
          autoComplete="off"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          error={errors.username}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="off"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
      </div>
      {formError && <FormError>{formError}</FormError>}
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={saving}>
          Save
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function ConnectForm({ onDone, onCancel }: { onDone: () => Promise<void>; onCancel: () => void }) {
  const [portalId, setPortalId] = useState(PORTALS[0]?.id ?? '');
  const [siteUrl, setSiteUrl] = useState('');
  const [label, setLabel] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const portal = getPortal(portalId);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      await connectPortalAccount({
        portalId,
        siteUrl: portal?.site ? siteUrl : null,
        label: label || null,
        username,
        password,
      });
      await onDone();
    } catch (cause) {
      if (cause instanceof PortalAccountError) {
        setErrors(cause.fieldErrors);
        setFormError(cause.message);
      } else {
        setFormError('The account could not be connected.');
      }
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-xl border border-[#dce8ee] p-4"
      noValidate
    >
      <SelectField
        label="Portal"
        name="portalId"
        required
        value={portalId}
        onChange={(e) => setPortalId(e.target.value)}
      >
        {PORTALS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </SelectField>
      {portal && <p className="text-sm text-brand-slate">{portal.guidance}</p>}
      {portal?.site && (
        <TextField
          label="Site address"
          name="siteUrl"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          required
          placeholder={portal.site.example}
          value={siteUrl}
          onChange={(e) => setSiteUrl(e.target.value)}
          error={errors.siteUrl}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Username"
          name="username"
          autoComplete="off"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          error={errors.username}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="off"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
      </div>
      <TextField
        label="Name"
        name="label"
        hint="To tell your accounts apart, e.g. the journal."
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        error={errors.label}
      />
      {formError && <FormError>{formError}</FormError>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          Connect
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
