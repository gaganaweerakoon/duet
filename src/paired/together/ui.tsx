import { useEffect, useState, type ReactNode } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import type { Pair } from "./events";

export function Drawer({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const marker = crypto.randomUUID();
    history.pushState({ ...history.state, together: marker }, "");
    const back = () => close();
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      if (history.state?.together === marker) history.back();
    };
  }, [close]);
  return (
    <Sheet
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        className="drawer mx-auto max-w-lg rounded-t-3xl bg-card gap-1 overflow-y-auto pb-[max(16px,var(--pad))]"
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="grid min-w-0 grid-cols-1 gap-3 px-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

export function Delivery({ pair, kind }: { pair: Pair; kind: string }) {
  const [error, set] = useState(false);
  const pending = pair.events.filter(
    (e) => e.own && e.kind === kind && (e.pending || e.failed),
  );
  const failed = pending.find((e) => e.failed);
  if (!pending.length && pair.connected) return null;
  return (
    <div
      className="text-sm flex flex-wrap items-center gap-2 text-muted-foreground"
      role="status"
    >
      {failed ? (
        <>
          {error ? "Retry failed." : "Change not synced."}
          <Button
            variant="outline"
            onClick={() => {
              set(false);
              void pair.retry(failed.id).catch(() => set(true));
            }}
          >
            Retry
          </Button>
        </>
      ) : pending.length ? (
        pending.length + " pending"
      ) : (
        "Offline"
      )}
    </div>
  );
}
