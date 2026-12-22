import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Paperclip, X } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "../../../common";
import type { Peer } from "../../peer";
import { Details, Picker, PreviewFile } from "./Picker";
import type { Exchange, Transfer } from "./exchange";

function status(item: Transfer, incoming: boolean) {
  switch (item.phase) {
    case "pending":
      return incoming ? "Incoming file" : "Waiting for acceptance";
    case "moving":
      return (
        (incoming ? "Receiving" : "Sending") +
        " · " +
        Math.floor((100 * item.bytes) / item.meta.size) +
        "%"
      );
    case "checking":
      return incoming ? "Checking file…" : "Waiting for verification…";
    case "done":
      return incoming ? "Received and verified" : "Partner verified receipt";
    case "failed":
      return item.problem;
  }
}

function Progress({
  item,
  exchange,
  incoming = false,
}: {
  item: Transfer;
  exchange: Exchange;
  incoming?: boolean;
}) {
  const slot = incoming ? "incoming" : "outgoing";
  const complete = item.phase === "done" || item.phase === "failed";
  return (
    <section
      className="grid gap-2 bg-muted rounded-2xl p-3 min-w-0"
      aria-label={incoming ? "Receiving file" : "Sending file"}
    >
      <p
        className="font-medium text-sm"
        role={item.phase === "moving" ? undefined : "status"}
      >
        {status(item, incoming)}
      </p>
      <Details content={item.meta} />
      {item.phase === "moving" && (
        <progress
          className="w-full accent-primary"
          aria-label={incoming ? "Bytes received" : "Bytes sent"}
          max={item.meta.size}
          value={item.bytes}
        />
      )}
      {item.file && (
        <PreviewFile file={item.file} content={item.meta} download />
      )}
      {incoming && item.phase === "pending" && (
        <p className="caption">
          Accept only files you expect. The sender provides the name and type.
        </p>
      )}
      <div className="flex gap-2 flex-wrap">
        {incoming && item.phase === "pending" && (
          <Button onClick={() => exchange.accept()}>Accept file</Button>
        )}
        {!incoming && item.phase === "failed" && item.attempt < 255 && (
          <Button onClick={() => exchange.retry()}>Retry</Button>
        )}
        {complete ? (
          <Button variant="outline" onClick={() => exchange.clear(slot)}>
            {incoming ? "Clear received" : "Clear sent"}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => exchange.cancel(slot)}>
            {incoming && item.phase === "pending"
              ? "Decline file"
              : incoming
                ? "Cancel receiving"
                : "Cancel sending"}
          </Button>
        )}
      </div>
    </section>
  );
}

export default function Panel({ peer }: { peer: Peer }) {
  const exchange = peer.transfers;
  const state = useSyncExternalStore(exchange.subscribe, exchange.snapshot);
  const call = useSyncExternalStore(
    peer.quality.subscribe,
    peer.quality.snapshot,
  );
  const [open, show] = useState(false);
  const closing = useRef(false);
  const { incoming, outgoing, notice } = state;
  const blocked =
    state.status === "negotiating"
      ? "Checking file support…"
      : state.status === "closed"
        ? "File channel closed. Pair again to retry."
        : state.status === "unavailable"
          ? "Partner hasn’t enabled compatible file sharing. Text and calls still work."
          : "";
  function toggle(next: boolean) {
    if (next && !history.state?.duetFiles) {
      history.pushState({ ...history.state, duetFiles: true }, "");
      show(true);
    } else if (!next && history.state?.duetFiles && !closing.current) {
      closing.current = true;
      history.back();
    }
  }
  useEffect(() => {
    const pop = () => {
      closing.current = false;
      show(!!history.state?.duetFiles);
    };
    // Let someone answer a ring without an open picker trapping focus.
    const signal = (event: MessageEvent) => {
      if (
        !history.state?.duetFiles ||
        typeof event.data !== "string" ||
        event.data.length > 25000
      )
        return;
      try {
        const m = JSON.parse(event.data);
        if (m?.kind === "ring" && typeof m.video === "boolean") toggle(false);
      } catch {
        /* The base channel ignores malformed signals. */
      }
    };
    window.addEventListener("popstate", pop);
    peer.channel.addEventListener("message", signal);
    return () => {
      window.removeEventListener("popstate", pop);
      peer.channel.removeEventListener("message", signal);
      if (history.state?.duetFiles && !closing.current) history.back();
    };
  }, [peer]);
  const headline =
    incoming && incoming.phase !== "failed"
      ? status(incoming, true)
      : outgoing
        ? status(outgoing, false)
        : incoming?.problem || notice;
  return (
    <Sheet open={open} onOpenChange={toggle}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label="Live files"
          className="shrink-0 px-4 min-h-12 flex items-center justify-between gap-2 text-sm bg-card text-primary border-t text-left"
        >
          <span className="flex items-center gap-2 font-medium shrink-0">
            <Paperclip size={18} />
            Files
          </span>
          <span className="min-w-0 text-right text-xs text-muted-foreground">
            <span
              className="block truncate"
              aria-live={
                incoming?.phase === "moving" || outgoing?.phase === "moving"
                  ? "off"
                  : "polite"
              }
            >
              {headline ||
                (blocked ? "File support · Details" : "Share with partner")}
            </span>
            {call.video && (
              <span className="block">
                {call.stats || "Awaiting video stats"}
              </span>
            )}
          </span>
        </button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="drawer bg-card rounded-t-drawer overflow-y-auto px-4 pb-6 gap-3 max-h-[90dvh]"
      >
        <header className="flex items-center justify-between pt-2 sticky top-0 bg-card z-10">
          <SheetTitle className="text-xl">Live files</SheetTitle>
          <IconButton
            label="Close files"
            icon={X}
            onClick={() => toggle(false)}
          />
        </header>
        <SheetDescription className="caption">
          Transfers continue with this sheet closed. Leaving Live chat clears
          files from the session.
        </SheetDescription>
        {call.video && (
          <p className="caption">
            Outgoing video · {call.stats || "Awaiting sender statistics"}
            {call.stats &&
              (call.adaptive ? " · Adaptive" : " · Browser controlled")}
          </p>
        )}
        {notice && <p role="alert">{notice}</p>}
        {blocked ? (
          <p role="status" className="pb-4">
            {blocked}
          </p>
        ) : (
          open && (
            <>
              {incoming && (
                <Progress
                  key={incoming.id}
                  exchange={exchange}
                  item={incoming}
                  incoming
                />
              )}
              {outgoing ? (
                <Progress item={outgoing} exchange={exchange} />
              ) : (
                <Picker exchange={exchange} inCall={call.active} />
              )}
            </>
          )
        )}
        <div className="h-3 shrink-0" />
      </SheetContent>
    </Sheet>
  );
}
