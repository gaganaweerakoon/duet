import { command, Suggestions, useGestures } from "../../ui/Gestures";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { EllipsisVertical, Send, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { Button } from "../../components/ui/button";
import { Textarea } from "../../components/ui/textarea";
import { IconButton } from "../../common";
import { Thread, summary } from "./Thread";
import { emojis, LIMIT, type Job, type Thread as Data } from "./protocol";
import type { Conversation } from "./session";

type View =
  | "tools"
  | "actions"
  | "search"
  | "delete"
  | "history"
  | "clear"
  | "schedule"
  | "outbox"
  | "confirm";
const titles: Record<View, string> = {
  tools: "Live messages",
  actions: "Message actions",
  search: "Search messages",
  delete: "Delete your message?",
  history: "Local history",
  clear: "Clear Live chat data?",
  schedule: "Schedule message",
  outbox: "Outbox",
  confirm: "Confirm recipient",
};
function dateInput() {
  const d = new Date(Date.now() + 3600000);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
function pendingText(j: Job) {
  if (j.op.kind === "post" || j.op.kind === "edit") return j.op.text;
  return j.op.kind;
}
export function Messages({
  pc,
  inCall,
  chat,
  open,
  typing,
  children,
}: {
  pc?: RTCPeerConnection;
  inCall?: boolean;
  chat: Conversation;
  open: boolean;
  typing: (on: boolean) => void;
  children?: ReactNode;
}) {
  useSyncExternalStore(chat.subscribe, chat.snapshot);
  const [view, show] = useState<View>();
  const { fire, effect } = useGestures(open && !inCall && !view, pc);
  const [selected, choose] = useState("");
  const [draft, write] = useState("");
  const [reply, quote] = useState("");
  const [edit, change] = useState<{ id: string; text: string }>();
  const [jump, seek] = useState<{ id: string }>();
  const [query, search] = useState("");
  const [date, setDate] = useState(dateInput);
  const [previous, confirm] = useState<{ thread: Data; job: Job }>();
  const input = useRef<HTMLTextAreaElement>(null);
  const focusComposer = useRef(false);
  const { rows, jobs, pin } = chat.thread,
    h = chat.history;
  const selectedRow = rows.find((r) => r.id === selected);
  const reference = rows.find((r) => r.id === (edit?.id || reply));
  const text = edit ? edit.text : draft;
  useEffect(() => {
    if (open) chat.draft = command(text) ? "" : text;
  }, [open, chat, text]);
  const ready = chat.mode === "ready";
  const waiting = useRef<{ id: string; text: string } | undefined>(undefined);
  const [archiveQuery, filter] = useState("");
  const pending = chat.archived.reduce(
    (n, t) => n + t.jobs.filter((j) => j.op.kind === "post").length,
    0,
  );
  function close() {
    show(undefined);
    chat.report("");
  }
  useEffect(() => {
    if (inCall) show(undefined);
  }, [inCall]);
  function compose() {
    focusComposer.current = true;
    close();
  }
  function reset() {
    write("");
    quote("");
    change(undefined);
    choose("");
    confirm(undefined);
    search("");
    filter("");
    waiting.current = undefined;
  }
  useEffect(() => {
    if (!open) {
      reset();
      show(undefined);
    }
  }, [open]);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !view && (edit || reply)) {
        e.preventDefault();
        if (edit) change(undefined);
        else quote("");
      }
    };
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, [edit, reply, view]);
  useEffect(() => {
    const last = waiting.current;
    if (!last) return;
    const row = rows.find((r) => r.id === last.id);
    if (!row) {
      waiting.current = undefined;
      return;
    }
    if (row.status === "failed" && !draft && !edit) write(last.text);
    if (
      row.status === "sent" ||
      row.status === "delivered" ||
      row.status === "read"
    ) {
      if (draft === last.text) {
        write("");
        quote("");
        typing(false);
        if (chat.warning.startsWith("Queued.")) chat.report("");
      }
      if (row.status !== "sent") waiting.current = undefined;
    }
  });
  function submit(due = 0) {
    const g = command(text);
    if (g) {
      if (edit || due) {
        chat.report("Gestures can only be sent directly.");
        return;
      }
      if (pc && fire(g)) {
        write("");
        typing(false);
        close();
      }
      return;
    }
    if (!text.trim() || chat.mode === "checking") return;
    if (edit) {
      if (chat.change(edit.id, { kind: "edit", text: text.trim() }))
        change(undefined);
      else return;
    } else {
      const existing = jobs.find(
        (j) =>
          j.op.id === waiting.current?.id && waiting.current.text === draft,
      );
      if (existing && !due) chat.retry(existing);
      else if (!chat.post(draft, reply || undefined, due)) return;
      const job = existing && !due ? existing : jobs.at(-1);
      if (!due && job) {
        waiting.current = { id: job.op.id, text: draft };
        if (!job.sent) {
          chat.report(
            "Queued. Your draft is kept until the connection accepts it.",
          );
          return;
        }
      }
      write("");
      quote("");
    }
    typing(false);
    close();
  }
  function jobControls(thread: Data, job: Job) {
    const current = thread === chat.thread && open;
    return (
      <div key={job.op.id} className="grid gap-2 border-t pt-3">
        <p className="line-clamp-3 break-all">{pendingText(job)}</p>
        <p className="caption">
          {job.due
            ? (job.due <= Date.now() ? "Due · " : "Scheduled · ") +
              new Date(job.due).toLocaleString()
            : job.failed
              ? "Failed"
              : job.sent
                ? "Sent · awaiting acknowledgment"
                : "Queued"}
        </p>
        {job.reason && <p className="caption">{job.reason}</p>}
        {job.sent && (
          <p className="caption">
            Stopping retries cannot recall a copy already sent.
          </p>
        )}
        {current && (!job.due || job.failed) && (
          <Button onClick={() => chat.retry(job)}>Retry now</Button>
        )}
        {!current && job.op.kind === "post" && job.basic && job.sent && (
          <p>Basic chat cannot retry this message on another channel.</p>
        )}
        {!current && job.op.kind === "post" && !(job.basic && job.sent) && (
          <Button
            disabled={
              !open ||
              !ready ||
              !chat.keeping ||
              !!chat.request ||
              !!h.error ||
              h.saving
            }
            onClick={() => {
              confirm({ thread, job });
              show("confirm");
            }}
          >
            Review saved send
          </Button>
        )}
        {!current && job.op.kind !== "post" && (
          <p className="caption">
            Changes cannot be replayed outside their original session.
          </p>
        )}
        <Button variant="outline" onClick={() => chat.cancel(thread, job)}>
          {job.sent ? "Stop retries" : "Cancel send"}
        </Button>
      </div>
    );
  }
  const storageInfo = h.error ? (
    <p role="alert" className="text-destructive">
      {h.error}
    </p>
  ) : h.saving ? (
    <p role="status">Saving locally…</p>
  ) : null;
  const basicNotice = !ready && (
    <p className="caption">
      {chat.mode === "checking"
        ? "Checking messaging support…"
        : "Basic text and calls only. This peer has no active messaging extension. Read receipts, changes and scheduling need support on both devices."}
    </p>
  );
  return (
    <>
      {open ? (
        <>
          <Thread
            chat={chat}
            blocked={!!view}
            jump={jump}
            select={(row) => {
              if (!row.deleted) {
                choose(row.id);
                show("actions");
              }
            }}
          />
          {children}
          {(!ready ||
            !chat.connected ||
            chat.warning ||
            h.error ||
            chat.incoming ||
            chat.request ||
            jobs.length > 0 ||
            pending > 0) && (
            <div className="px-3 max-h-32 overflow-auto shrink-0 text-sm">
              {!view && basicNotice}
              {!chat.connected && (
                <p role="status">Connection paused · sends will wait</p>
              )}
              {!view && chat.warning && <p role="alert">{chat.warning}</p>}
              {!view && h.error && storageInfo}
              {chat.incoming && (
                <div>
                  <p>
                    Your peer wants to send one saved message. Confirm the
                    sender privately before accepting.
                  </p>
                  <Button onClick={() => chat.answer(true)}>
                    Accept saved send
                  </Button>
                  <Button variant="outline" onClick={() => chat.answer(false)}>
                    Decline saved send
                  </Button>
                </div>
              )}
              {chat.request && (
                <button className="p-2" onClick={() => chat.withdraw()}>
                  Awaiting partner · Cancel request
                </button>
              )}
              {jobs.length > 0 && (
                <button
                  className="py-2 mr-3 text-primary"
                  onClick={() => show("outbox")}
                >
                  Outbox ({jobs.length})
                  {jobs.some((j) => j.failed) ? " · Failed" : ""}
                </button>
              )}
              {pending > 0 && (
                <button
                  className="py-2 text-primary"
                  onClick={() => show("history")}
                >
                  Saved sends ({pending}) · locked
                </button>
              )}
            </div>
          )}
          {(edit || reply) && (
            <div className="px-3 flex items-center gap-2 bg-card">
              <span className="flex-1 truncate text-sm">
                {edit ? "Editing" : "Replying to"} · {summary(reference)}
              </span>
              <IconButton
                icon={X}
                label="Cancel composition"
                onClick={() => (edit ? change(undefined) : quote(""))}
              />
            </div>
          )}
          {effect}
          {!edit && <Suggestions text={draft} choose={write} />}
          <form
            className="composer-wrap composer"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="field">
              <IconButton
                type="button"
                label="Live message tools"
                icon={EllipsisVertical}
                onClick={() => show("tools")}
              />
              <Textarea
                aria-label="Live message"
                className="mr-3"
                rows={1}
                placeholder="Message"
                maxLength={LIMIT}
                ref={input}
                value={text}
                onChange={(e) => {
                  const value = e.target.value;
                  if (edit) change({ ...edit, text: value });
                  else {
                    waiting.current = undefined;
                    write(value);
                  }
                  typing(!!value);
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.nativeEvent.isComposing &&
                    !e.shiftKey
                  ) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
            </div>
            <IconButton
              type="submit"
              label={edit ? "Save live edit" : "Send live message"}
              className="send"
              icon={Send}
              disabled={!text.trim() || chat.mode === "checking"}
            />
          </form>
        </>
      ) : (
        <div className="px-4 pb-2">
          {!view && storageInfo}
          {chat.draft && (
            <details>
              <summary>Unsent draft · copy before restarting</summary>
              <Textarea aria-label="Unsent draft" readOnly value={chat.draft} />
            </details>
          )}
          <Button variant="outline" onClick={() => show("history")}>
            Local history{pending ? " · " + pending + " pending" : ""}
          </Button>
        </div>
      )}
      {view && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) close();
          }}
        >
          <DialogContent
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              if (focusComposer.current) {
                focusComposer.current = false;
                e.preventDefault();
                input.current?.focus();
              }
            }}
            className="max-h-[min(85dvh,var(--app-height))] overflow-auto bg-card gap-3 break-words"
          >
            <DialogHeader>
              <DialogTitle>{titles[view]}</DialogTitle>
            </DialogHeader>
            {chat.warning && <p role="alert">{chat.warning}</p>}
            {view === "tools" && (
              <>
                {basicNotice}
                <Button
                  onClick={() => {
                    search("");
                    show("search");
                  }}
                >
                  Search live chat
                </Button>
                <Button
                  variant="outline"
                  disabled={
                    !ready ||
                    command(draft) !== undefined ||
                    !draft.trim() ||
                    !!edit ||
                    (!!waiting.current &&
                      jobs.some((j) => j.op.id === waiting.current?.id))
                  }
                  onClick={() => {
                    setDate(dateInput());
                    show("schedule");
                  }}
                >
                  Schedule message
                </Button>
                {(command(draft) !== undefined || !draft.trim() || edit) && (
                  <p className="caption">
                    Type a new message first to schedule it.
                  </p>
                )}
                <Button variant="outline" onClick={() => show("outbox")}>
                  Outbox ({jobs.length})
                </Button>
                <Button variant="outline" onClick={() => show("history")}>
                  Local history
                </Button>
              </>
            )}
            {view === "history" && (
              <>
                {storageInfo}
                <p className="caption">
                  Saving is optional and unencrypted. New sessions start without
                  saving. Only selected pending texts can resume after both
                  people agree. Limit of 500 messages and 32 pending items.
                </p>
                {open &&
                  (chat.keeping ? (
                    <p>
                      {h.error || h.saving
                        ? "Local history requested"
                        : "Local history enabled for this session"}
                    </p>
                  ) : (
                    <Button
                      disabled={!h.available}
                      onClick={() => chat.enable()}
                    >
                      Save this session locally
                    </Button>
                  ))}
                {h.error && h.available && (
                  <Button onClick={() => void h.save()}>Retry saving</Button>
                )}
                {pending > 0 && (
                  <p className="caption">
                    To resume a locked item, connect, enable local history for
                    this session and review the recipient.
                  </p>
                )}
                {h.loading && <p role="status">Reading local history…</p>}
                {!h.loading &&
                  !h.saving &&
                  !h.error &&
                  !chat.archived.length && <p>No earlier chats saved.</p>}
                {chat.archived.length > 0 && (
                  <input
                    className="border rounded p-2"
                    aria-label="Search saved history"
                    value={archiveQuery}
                    onChange={(e) => filter(e.target.value)}
                  />
                )}
                {chat.archived.map((t) => (
                  <div className="space-y-3" key={t.id}>
                    <strong>{new Date(t.at).toLocaleString()}</strong>
                    {t.jobs.map((j) => jobControls(t, j))}
                    {t.rows
                      .filter((r) =>
                        summary(r)
                          .toLowerCase()
                          .includes(archiveQuery.trim().toLowerCase()),
                      )
                      .map((r) => (
                        <p className="whitespace-pre-wrap break-all" key={r.id}>
                          {r.own ? "You" : "Partner"} · {summary(r)}
                        </p>
                      ))}
                  </div>
                ))}
                <Button
                  variant="destructive"
                  disabled={!h.canClear}
                  onClick={() => show("clear")}
                >
                  Clear live data
                </Button>
              </>
            )}
            {view === "clear" && (
              <>
                <p>
                  Remove local live history, drafts and pending sends from this
                  browser? This cannot erase the partner’s copies.
                </p>
                <Button
                  variant="destructive"
                  onClick={() => {
                    reset();
                    chat.clear();
                    show("history");
                  }}
                >
                  Confirm clear
                </Button>
                <Button variant="outline" onClick={() => show("history")}>
                  Cancel
                </Button>
              </>
            )}
            {view === "confirm" && previous && (
              <>
                <p className="whitespace-pre-wrap break-all">
                  {pendingText(previous.job)}
                </p>
                <p>
                  Confirm privately that this connected peer is the intended
                  recipient. Duet cannot verify identity. Once they accept, only
                  this text is sent when due. An earlier attempt may have
                  arrived.
                </p>
                <Button
                  onClick={() => {
                    chat.ask(previous.thread, previous.job);
                    show(undefined);
                  }}
                >
                  Confirm recipient and request
                </Button>
                <Button variant="outline" onClick={() => show("history")}>
                  Cancel
                </Button>
              </>
            )}
            {view === "outbox" && (
              <>
                {!jobs.length && <p>Nothing pending.</p>}
                {jobs.map((job) => jobControls(chat.thread, job))}
              </>
            )}
            {view === "schedule" && (
              <>
                <p className="line-clamp-3 break-all">{draft}</p>
                <input
                  className="p-2 border rounded w-full"
                  aria-label="Send date and time"
                  type="datetime-local"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
                <p className="caption">
                  Sends while connected.{" "}
                  {chat.keeping
                    ? "After reopening, both people must confirm before a saved send resumes."
                    : "Leaving clears this schedule unless you save this session locally."}
                </p>
                <Button
                  disabled={!date || !ready}
                  onClick={() => {
                    const due = +new Date(date);
                    if (!Number.isFinite(due) || due <= Date.now())
                      chat.report("Choose a future time.");
                    else submit(due);
                  }}
                >
                  Schedule send
                </Button>
              </>
            )}
            {view === "search" && (
              <>
                <input
                  className="border rounded p-2"
                  placeholder="Search this chat"
                  aria-label="Find live messages"
                  autoFocus
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {!rows.some(
                  (r) =>
                    !r.deleted &&
                    r.text.toLowerCase().includes(query.trim().toLowerCase()),
                ) && <p>No matching messages</p>}
                {rows
                  .filter(
                    (r) =>
                      !r.deleted &&
                      r.text.toLowerCase().includes(query.trim().toLowerCase()),
                  )
                  .map((r) => (
                    <button
                      className="text-left py-2 border-b line-clamp-3 break-all"
                      key={r.id}
                      onClick={() => {
                        seek({ id: r.id });
                        close();
                      }}
                    >
                      {r.own ? "You" : "Partner"} · {r.text}
                    </button>
                  ))}
              </>
            )}
            {view === "actions" && selectedRow && (
              <>
                <p className="line-clamp-3 break-all">{summary(selectedRow)}</p>
                {selectedRow.archived ? (
                  <p>
                    Delivered in an earlier session. Changes are unavailable.
                  </p>
                ) : selectedRow.basic || !ready ? (
                  <p>
                    This message used basic chat. Shared actions are
                    unavailable.
                  </p>
                ) : selectedRow.deleted ? (
                  <p>Message removed</p>
                ) : selectedRow.own &&
                  !["delivered", "read"].includes(selectedRow.status!) ? (
                  <Button onClick={() => show("outbox")}>View outbox</Button>
                ) : (
                  <>
                    <div className="flex justify-between flex-wrap">
                      {emojis.map((emoji) => (
                        <button
                          className="min-w-10 h-12 text-xl"
                          key={emoji}
                          aria-label={"React " + emoji}
                          aria-pressed={selectedRow.myReaction?.emoji === emoji}
                          onClick={() => {
                            if (
                              chat.change(selected, {
                                kind: "reaction",
                                emoji:
                                  selectedRow.myReaction?.emoji === emoji
                                    ? ""
                                    : emoji,
                              })
                            )
                              close();
                          }}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                    <Button
                      onClick={() => {
                        quote(selected);
                        change(undefined);
                        compose();
                      }}
                    >
                      Reply
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        if (
                          chat.change(selected, {
                            kind: "pin",
                            on: pin?.target !== selected,
                          })
                        )
                          close();
                      }}
                    >
                      {pin?.target === selected ? "Unpin" : "Pin"}
                    </Button>
                    {selectedRow.own && (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => {
                            change({ id: selected, text: selectedRow.text });
                            compose();
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => show("delete")}
                        >
                          Delete
                        </Button>
                      </>
                    )}
                  </>
                )}
              </>
            )}
            {view === "delete" && (
              <>
                <p>
                  Request removal in both chats. The other person may still have
                  a copy.
                </p>
                <Button
                  variant="destructive"
                  onClick={() => {
                    if (chat.change(selected, { kind: "delete" })) close();
                  }}
                >
                  Delete message
                </Button>
                <Button variant="outline" onClick={close}>
                  Cancel
                </Button>
              </>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
