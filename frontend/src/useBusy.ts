import { useState } from 'react';

/** Runs `action`, ignoring further calls until it's done. */
export function useBusy(action: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}
