import { ReactNode, useCallback, useState } from 'react';

import { ConfirmDialog } from './ConfirmDialog';

// One confirmation step for every consequential action.
// confirm(options) resolves true if the person confirms and false if they cancel.
// Render {dialog} somewhere in the component.

export type SummaryLine = { label: string; value: string };

export type ConfirmOptions = {
  title: string;
  lines: SummaryLine[];
  note?: string;
  confirmLabel?: string;
  danger?: boolean;
};

export function useConfirm(): {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  dialog: ReactNode;
} {
  const [pending, setPending] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({ options, resolve });
      }),
    [],
  );

  const finish = useCallback(
    (ok: boolean) => {
      pending?.resolve(ok);
      setPending(null);
    },
    [pending],
  );

  const dialog = pending ? (
    <ConfirmDialog
      options={pending.options}
      onConfirm={() => finish(true)}
      onCancel={() => finish(false)}
    />
  ) : null;

  return { confirm, dialog };
}
