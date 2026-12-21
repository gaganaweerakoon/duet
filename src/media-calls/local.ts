import { useState, useEffect, useLayoutEffect, useRef } from "react";

export const maxBytes = 45_000_000;
export function bytes(n: number) {
  if (n < 1000) return n + " B";
  return n < 1e6 ? (n / 1000).toFixed(1) + " KB" : (n / 1e6).toFixed(2) + " MB";
}
export function useLocalURL(blob?: Blob) {
  const [value, set] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    set({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return value && value.blob === blob ? value.url : undefined;
}

// Guard both rapid taps and a pending IndexedDB write finishing after Back.
export function useCommit() {
  const busy = useRef(false);
  const active = useRef(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function commit(prepare: () => Promise<() => void>) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const finish = await prepare();
      if (active.current) finish();
    } catch {
      busy.current = false;
      if (active.current) {
        setSaving(false);
        setError("Couldn’t save here. Check device storage and try again.");
      }
    }
  }
  return { commit, saving, error };
}
