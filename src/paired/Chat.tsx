import { Stickers } from "./chat/Stickers";
import { useLibrary } from "./chat/library";
import { Attach } from "./chat/Attach";
import { FileCard } from "./chat/FileCard";
import { useMemo, useRef, useState, useEffect, useLayoutEffect } from "react";
import {
  Send,
  Search,
  Plus,
  Clock,
  Sticker,
  X,
  Reply,
  Trash2,
  Pin,
  Pencil,
  Images,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePress } from "../messaging/usePress";
import { emojis, LIMIT } from "../live/messages/protocol";
import {
  conversation,
  gesture,
  object,
  summary,
  type Item,
  type Pair,
  type Row,
} from "./chat/model";
import { useReceipts } from "./chat/receipts";
import { schedule, reschedule, useJobs } from "./chat/schedule";
import { Bubble } from "./chat/Bubble";
import { Icon, Sheet } from "./chat/ui";
import "./chat/chat.css";

export function preview(events: readonly Item[]) {
  const latest = conversation(events).list.at(-1);
  return latest ? summary(latest) : "";
}
type Panel =
  | "Stickers"
  | "Chat tools"
  | "Attach"
  | "Shared gallery"
  | "Message actions"
  | "Schedule"
  | "Search"
  | "Delete message?"
  | "Edit message";
function useTyping(pair: Pair, active: boolean) {
  const timer = useRef(0),
    last = useRef(0);
  const [typing, set] = useState(false);
  const send = pair.send;
  function stop() {
    clearTimeout(timer.current);
    if (last.current) void send("typing", { on: false }).catch(() => {});
    last.current = 0;
  }
  useEffect(() => stop, [send, active]);
  useEffect(() => {
    const incoming = pair.events.findLast(
      (e) =>
        !e.own &&
        e.kind === "typing" &&
        object(e.data) &&
        typeof e.data.on === "boolean",
    );
    const left = incoming
      ? Math.min(incoming.at + 4500, incoming.expires ?? Infinity) - pair.now()
      : 0;
    const on =
      !!incoming &&
      object(incoming.data) &&
      incoming.data.on === true &&
      left > 0 &&
      left <= 5000 &&
      pair.connected;
    set(on);
    if (!on) return;
    const t = setTimeout(() => set(false), left);
    return () => clearTimeout(t);
  }, [pair.events, pair.connected, pair.now]);
  return {
    typing,
    stop,
    change: (v: string) => {
      if (!v.trim() || gesture(v.trim()) || !pair.connected) return stop();
      if (Date.now() - last.current > 1500) {
        last.current = Date.now();
        void send("typing", { on: true }).catch(() => {});
      }
      clearTimeout(timer.current);
      timer.current = window.setTimeout(stop, 2200);
    },
  };
}
export function Chat({ pair, active }: { pair: Pair; active: boolean }) {
  const { list, rows, pin } = useMemo(
    () => conversation(pair.events),
    [pair.events],
  );
  // Avoid mounting a decoder and gesture handlers for the entire archive.
  // Keep the first loaded message anchored as newer ones arrive.
  const [first, setFirst] = useState("");
  const start = useMemo(() => {
    const index = first ? list.findIndex((r) => r.id === first) : -1;
    return index >= 0 ? index : Math.max(0, list.length - 100);
  }, [list, first]);
  const rendered = useMemo(() => list.slice(start), [list, start]);
  const root = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const near = useRef(true),
    locked = useRef(false);
  const [text, set] = useState(""),
    [error, fail] = useState(""),
    [panel, show] = useState<Panel>(),
    [target, pick] = useState(""),
    [reply, quote] = useState(""),
    [edit, revise] = useState(""),
    [query, search] = useState(""),
    [date, when] = useState("");
  const [inCall, calling] = useState(false);
  const [busy, working] = useState(false);
  const library = useLibrary();
  const jobs = useJobs(pair.pairId);
  const { typing, stop, change } = useTyping(pair, active);
  const selected = rows.get(target);
  const last = list.at(-1);
  const close = () => {
    show(undefined);
    fail("");
  };
  useReceipts(pair, rendered, "read", active && !panel, root);
  function older() {
    const el = root.current!;
    const height = el.scrollHeight,
      top = el.scrollTop;
    setFirst(list[Math.max(0, start - 100)].id);
    requestAnimationFrame(() => {
      el.scrollTop = top + el.scrollHeight - height;
    });
  }
  useLayoutEffect(() => {
    const el = root.current;
    if (el && active && (near.current || last?.own))
      el.scrollTop = el.scrollHeight;
  }, [last?.id, active]);
  useEffect(() => {
    // Android file and camera pickers temporarily hide the browser.
    // Preserve their input and the open sheet until the chooser returns.
    if (!active && !document.hidden) close();
  }, [active]);
  useEffect(() => {
    const dismiss = (event: Event) => {
      const on = (event as CustomEvent).detail?.active === true;
      calling(on);
      if (on) show(undefined);
    };
    window.addEventListener("duet:call", dismiss);
    return () => window.removeEventListener("duet:call", dismiss);
  }, []);
  function jump(key: string) {
    close();
    const index = list.findIndex((r) => r.id === key);
    if (index >= 0 && index < start) setFirst(list[Math.max(0, index - 10)].id);
    requestAnimationFrame(() => {
      const node = root.current?.querySelector<HTMLElement>(
        '[data-row="' + CSS.escape(key) + '"]',
      );
      if (node) {
        node.scrollIntoView({ block: "center" });
        node.classList.add("dc-found");
        setTimeout(() => node.classList.remove("dc-found"), 1500);
      }
    });
  }
  function respond(row: Row) {
    close();
    quote(row.id);
    requestAnimationFrame(() => input.current?.focus());
  }
  async function run(task: () => Promise<unknown>) {
    if (locked.current) return;
    locked.current = true;
    working(true);
    fail("");
    try {
      await task();
      close();
    } catch {
      fail(
        "Couldn’t save this action. Check your connection and storage, then retry.",
      );
    } finally {
      locked.current = false;
      working(false);
    }
  }
  function action(kind: string, extra: Record<string, unknown> = {}) {
    if (!selected || selected.deleted) return;
    void run(async () => {
      await pair.send(kind, { target: selected.id, ...extra });
    });
  }
  function submit() {
    const body = text.trim();
    if (!body || busy) return;
    void run(async () => {
      if (gesture(body)) await pair.send("gesture", { kind: body.slice(1) });
      else
        await pair.send("message", { text: body, ...(reply ? { reply } : {}) });
      stop();
      set("");
      quote("");
      near.current = true;
    });
  }
  // Use the touch release directly. Chrome can suppress the synthesized
  // click after a swipe. usePress consumes that click if it does arrive.
  const { handlers: sendPress } = usePress(
    () => {
      if (text.trim() && !gesture(text.trim())) show("Schedule");
    },
    {
      tap: () => input.current?.form?.requestSubmit(),
      disabled: busy || !active || !text.trim(),
    },
  );
  const failed = pair.events.find(
    (e) =>
      e.own &&
      e.failed &&
      ["edit", "pin", "reaction", "delete"].includes(e.kind),
  );
  const results =
    panel === "Search" && query.trim()
      ? list.filter(
          (r) =>
            !r.deleted &&
            r.text
              .toLocaleLowerCase()
              .includes(query.trim().toLocaleLowerCase()),
        )
      : [];
  const sent = () => {
    near.current = true;
    quote("");
    close();
  };
  const gallery =
    panel === "Shared gallery"
      ? list.filter((r) => !!r.file && !r.deleted)
      : [];
  const tools = (
    <>
      <Button onClick={() => show("Attach")}>
        <Plus />
        Attach
      </Button>
      <Button variant="secondary" onClick={() => show("Shared gallery")}>
        <Images />
        Shared gallery
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          search("");
          show("Search");
        }}
      >
        <Search />
        Search messages
      </Button>
      <Button variant="secondary" onClick={() => show("Schedule")}>
        <Clock />
        Schedule message {jobs.items.length || ""}
      </Button>
    </>
  );
  return (
    <section className="dc-chat" aria-label="Conversation">
      {pin && (
        <button className="dc-quote" onClick={() => jump(pin)}>
          Pinned · {summary(rows.get(pin)!)}
        </button>
      )}
      <div
        role="log"
        aria-label="Messages"
        ref={root}
        className="dc-list"
        onScroll={(e) => {
          const el = e.currentTarget;
          near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
          if (!near.current && !first && start > 0) setFirst(list[start].id);
        }}
      >
        {!list.length && <p className="dc-hint">No messages yet</p>}
        {start > 0 && (
          <Button className="mx-auto flex" variant="secondary" onClick={older}>
            Show older messages
          </Button>
        )}
        {rendered.map((r) => (
          <Bubble
            key={r.id}
            row={r}
            quote={rows.get(r.reply ?? "")}
            menu={() => {
              pick(r.id);
              show("Message actions");
            }}
            reply={() => respond(r)}
            jump={jump}
            retry={() => void run(() => pair.retry(r.id))}
          >
            {r.file && !r.deleted ? (
              <FileCard pair={pair} row={r} active={active} />
            ) : undefined}
          </Bubble>
        ))}
      </div>
      {failed && (
        <button
          className="dc-quote"
          onClick={() => void run(() => pair.retry(failed.id))}
        >
          Failed {failed.kind} · Retry
        </button>
      )}
      {typing && (
        <p className="dc-hint" role="status">
          Typing…
        </p>
      )}
      {!panel && error && (
        <button role="alert" className="dc-warning" onClick={() => fail("")}>
          {error}
        </button>
      )}
      {reply && (
        <div className="dc-flex bg-card">
          <div className="dc-quote flex-1">
            Replying to {rows.get(reply)?.own ? "you" : pair.partner} ·{" "}
            {rows.get(reply) ? summary(rows.get(reply)!) : "Earlier message"}
          </div>
          <Icon label="Cancel reply" icon={X} onClick={() => quote("")} />
        </div>
      )}
      <form
        className="dc-compose"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Icon
          label="Chat tools"
          icon={Plus}
          onClick={() => show("Chat tools")}
        />
        <Icon
          label="Stickers"
          icon={Sticker}
          onClick={() => show("Stickers")}
        />
        <textarea
          className="dc-field"
          ref={input}
          rows={1}
          aria-label="Message"
          placeholder="Message"
          maxLength={LIMIT}
          readOnly={busy}
          value={text}
          onChange={(e) => {
            set(e.target.value);
            change(e.target.value);
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button
          className="dc-icon dc-send"
          aria-label="Send"
          {...sendPress}
          disabled={!text.trim() || busy}
        >
          <Send size={20} />
        </button>
      </form>
      {panel && (
        <Sheet title={panel} close={close}>
          {panel === "Stickers" ? (
            <Stickers
              library={library}
              pair={pair}
              reply={reply}
              done={sent}
              inCall={inCall}
            />
          ) : panel === "Chat tools" ? (
            tools
          ) : panel === "Attach" ? (
            <Attach
              pair={pair}
              inCall={inCall}
              reply={reply}
              done={sent}
              gallery={() => show("Shared gallery")}
            />
          ) : panel === "Shared gallery" ? (
            <>
              {!gallery.length && <p>No shared media yet</p>}
              {gallery
                .slice()
                .reverse()
                .map((row) => (
                  <section className="dc-box" key={row.id}>
                    <FileCard pair={pair} row={row} active={active} />
                    <Button variant="outline" onClick={() => jump(row.id)}>
                      Show in conversation
                    </Button>
                  </section>
                ))}
            </>
          ) : panel === "Search" ? (
            <>
              <input
                autoFocus
                className="dc-field"
                type="search"
                aria-label="Search conversation"
                placeholder="Find a message"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {query && !results.length && <p>No matches</p>}
              {results.map((r) => (
                <button
                  className="dc-quote"
                  key={r.id}
                  onClick={() => jump(r.id)}
                >
                  {summary(r)}
                </button>
              ))}
            </>
          ) : panel === "Schedule" ? (
            <>
              <p className="dc-hint">
                Saved on this device. Sends when Duet is open and connected at
                or after the selected time.
              </p>
              <textarea
                aria-label="Scheduled message"
                className="dc-field"
                value={text}
                maxLength={LIMIT}
                onChange={(e) => set(e.target.value)}
              />
              <input
                className="dc-field"
                type="datetime-local"
                aria-label="Send at"
                value={date}
                onChange={(e) => when(e.target.value)}
              />
              <Button
                disabled={
                  busy ||
                  !text.trim() ||
                  gesture(text.trim()) ||
                  !date ||
                  new Date(date).getTime() <= pair.now()
                }
                onClick={() =>
                  void run(async () => {
                    await schedule(
                      pair,
                      text.trim(),
                      new Date(date).getTime(),
                      reply || undefined,
                    );
                    set("");
                    when("");
                    quote("");
                    stop();
                  })
                }
              >
                Schedule send
              </Button>
              {jobs.error && (
                <p role="alert">Local scheduling storage unavailable.</p>
              )}
              {jobs.items.map((j) => (
                <div className="dc-box" key={j.token}>
                  <p>{j.text}</p>
                  <small>
                    {j.failed
                      ? "Scheduling failed"
                      : j.lease
                        ? "Queuing…"
                        : new Date(j.due).toLocaleString()}
                  </small>
                  {j.failed && (
                    <Button
                      onClick={() =>
                        void run(() => reschedule(pair.pairId, j.token, true))
                      }
                    >
                      Retry now
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={!!j.lease}
                    onClick={() =>
                      void run(() => reschedule(pair.pairId, j.token))
                    }
                  >
                    Cancel scheduled message
                  </Button>
                </div>
              ))}
            </>
          ) : !selected || selected.deleted ? (
            <p>Message unavailable</p>
          ) : panel === "Delete message?" ? (
            <>
              <p>
                This replaces the message and its quotes for both of you. Saved
                copies may remain.
              </p>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => action("delete")}
              >
                Delete for both
              </Button>
            </>
          ) : panel === "Edit message" ? (
            <>
              <textarea
                className="dc-field"
                aria-label="Edit text"
                autoFocus
                maxLength={LIMIT}
                value={edit}
                onChange={(e) => revise(e.target.value)}
              />
              <Button
                disabled={busy || !edit.trim() || gesture(edit.trim())}
                onClick={() => action("edit", { text: edit.trim() })}
              >
                Save changes
              </Button>
            </>
          ) : (
            <>
              <p className="dc-quote">{summary(selected)}</p>
              <div className="dc-flex justify-evenly flex-wrap">
                {emojis.map((emoji) => (
                  <button
                    className="dc-icon text-xl"
                    key={emoji}
                    aria-label={"React " + emoji}
                    aria-pressed={selected.mine === emoji}
                    onClick={() =>
                      action("reaction", {
                        emoji: selected.mine === emoji ? "" : emoji,
                      })
                    }
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <Button onClick={() => respond(selected)}>
                <Reply />
                Reply
              </Button>
              <Button
                variant="secondary"
                onClick={() => action("pin", { on: pin !== target })}
              >
                <Pin />
                {pin === target ? "Unpin" : "Pin"}
              </Button>
              {selected.own && (
                <>
                  {selected.kind === "message" && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        revise(selected.text);
                        show("Edit message");
                      }}
                    >
                      <Pencil />
                      Edit
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => show("Delete message?")}
                  >
                    <Trash2 />
                    Delete
                  </Button>
                </>
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </Sheet>
      )}
    </section>
  );
}
