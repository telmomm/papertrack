import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { type Confirm, ConfirmContext, type ConfirmOptions } from './confirm-context.ts';

interface Pending extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

/** Provides `useConfirm()`, rendered with the native, accessible `<dialog>` element. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const confirm = useCallback<Confirm>(
    (options) =>
      new Promise<boolean>((resolve) => {
        setPending({ ...options, resolve });
      }),
    [],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (pending && dialog && !dialog.open) {
      dialog.showModal();
    }
  }, [pending]);

  const settle = (confirmed: boolean) => {
    pending?.resolve(confirmed);
    setPending(null);
    dialogRef.current?.close();
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialogRef}
        aria-labelledby="confirm-title"
        onCancel={(event) => {
          event.preventDefault();
          settle(false);
        }}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl p-0 text-brand-navy shadow-xl backdrop:bg-brand-navy/40"
      >
        {pending && (
          <div className="p-6">
            <h2 id="confirm-title" className="text-lg font-bold">
              {pending.title}
            </h2>
            {pending.body && <div className="mt-2 text-sm text-brand-slate">{pending.body}</div>}
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => settle(false)}>
                Cancel
              </Button>
              <Button
                variant={pending.tone === 'danger' ? 'danger' : 'primary'}
                onClick={() => settle(true)}
                autoFocus
              >
                {pending.confirmLabel ?? 'Confirm'}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}
