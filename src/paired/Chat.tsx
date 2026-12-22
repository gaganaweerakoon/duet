import { useMemo, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  conversation,
  gesture,
  status,
  summary,
  type Item,
  type Pair,
} from "./chat/model";
import { useReceipts } from "./chat/receipts";

export function preview(events: readonly Item[]) {
  const latest = conversation(events).list.at(-1);
  return latest ? summary(latest) : "";
}
export function Chat({ pair, active }: { pair: Pair; active: boolean }) {
  const { list } = useMemo(() => conversation(pair.events), [pair.events]);
  const root = useRef<HTMLDivElement>(null);
  const [text, set] = useState("");
  const [busy, working] = useState(false);
  const [error, fail] = useState("");
  useReceipts(pair, list, "read", active, root);
  async function submit() {
    const body = text.trim();
    if (!body || busy) return;
    working(true);
    fail("");
    try {
      if (gesture(body)) await pair.send("gesture", { kind: body.slice(1) });
      else await pair.send("message", { text: body });
      set("");
    } catch {
      fail("Couldn’t send. Check your connection and try again.");
    } finally {
      working(false);
    }
  }
  return (
    <section
      className="flex flex-col flex-1 min-h-0 min-w-0"
      aria-label="Conversation"
    >
      <div role="log" ref={root} className="flex-1 overflow-y-auto p-3">
        {list.map((r) => (
          <article
            key={r.id}
            data-row={r.id}
            className={
              "rounded-2xl max-w-[85%] w-fit p-3 my-2 break-words " +
              (r.own ? "bg-outgoing ml-auto" : "bg-card")
            }
          >
            {r.text} {r.own && <small>{status(r)}</small>}
            {r.failed && r.own && (
              <Button
                onClick={() =>
                  void pair.retry(r.id).catch(() => fail("Retry failed"))
                }
              >
                Retry
              </Button>
            )}
          </article>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <form
        className="flex items-center p-2 bg-card"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          aria-label="Message"
          placeholder="Message"
          maxLength={4000}
          className="flex-1 min-w-0 p-2"
          disabled={busy}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <Button aria-label="Send" disabled={!text.trim() || busy}>
          <Send />
        </Button>
      </form>
    </section>
  );
}
