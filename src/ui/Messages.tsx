import { useRef, useState } from "react";
import {
  Copy,
  Flame,
  Heart,
  Info,
  Laugh,
  PartyPopper,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  SearchX,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Drawer, IconButton, Page, Row } from "../common";
import { day, summary, time, useDuet, type Msg } from "../model";

const quick = [
  ["❤️", Heart],
  ["👍", ThumbsUp],
  ["😂", Laugh],
  ["🔥", Flame],
  ["🎉", PartyPopper],
] as const;

export function Actions() {
  const { db, edit, go, home, patch, selectReply, selectEdit, view, focus } =
    useDuet();
  const [expanded, expand] = useState(false);
  const [confirmPin, askPin] = useState(false);
  const m = db.msgs.find((x) => x.id === view.value);
  if (!m)
    return (
      <Drawer title="Message">
        <p className="p-3">Message no longer available.</p>
      </Drawer>
    );
  const pinned = db.pinned === m.id;

  function begin(message: Msg, editing = false) {
    selectEdit(editing ? message.id : "");
    selectReply(editing ? "" : message.id);
    if (editing) patch(() => ({ draft: message.text }));
    home();
    focus();
  }
  function react(emoji: string) {
    edit(view.value, { reaction: m?.reaction === emoji ? undefined : emoji });
    home();
  }
  function pin() {
    if (!pinned && db.pinned && !confirmPin) {
      askPin(true);
      return;
    }
    patch(() => ({ pinned: pinned ? "" : view.value }));
    home();
    toast(pinned ? "Message unpinned" : "Message pinned above chat", {
      action: {
        label: "Undo",
        onClick: () =>
          patch((d) => {
            if (d.pinned !== (pinned ? "" : view.value)) return {};
            return {
              pinned: d.msgs.some((item) => item.id === db.pinned)
                ? db.pinned
                : "",
            };
          }),
      },
    });
  }

  return (
    <Drawer
      title={confirmPin ? "Replace pinned message?" : "Message"}
      className="message-actions"
    >
      {!confirmPin && (
        <div className="reaction-strip" role="group" aria-label="Reactions">
          {quick.map(([emoji, Icon]) => (
            <button
              key={emoji}
              aria-label={"React " + emoji}
              aria-pressed={m.reaction === emoji}
              onClick={() => react(emoji)}
            >
              <Icon
                size={22}
                className={emoji === "❤️" ? "text-reaction fill-current" : ""}
              />
            </button>
          ))}
          <button
            aria-expanded={expanded}
            aria-label="More reactions"
            onClick={() => expand(!expanded)}
          >
            {expanded ? <X /> : <Plus />}
          </button>
          {expanded &&
            ["🥰", "🥹"].map((emoji) => (
              <button
                key={emoji}
                className="text-xl"
                aria-label={"React " + emoji}
                aria-pressed={m.reaction === emoji}
                onClick={() => react(emoji)}
              >
                {emoji}
              </button>
            ))}
        </div>
      )}
      <div className="action-context">
        <p className="caption truncate">
          {m.own ? "You" : db.name} · {day(m.at)} {time(m.at)}
        </p>
        <p className="line-clamp-2 wrap-anywhere">{summary(m)}</p>
      </div>
      {confirmPin ? (
        <div className="grid gap-2 px-2">
          <Button onClick={pin}>Replace pin</Button>
          <Button variant="ghost" onClick={() => askPin(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="action-list">
          <Row icon={Reply} title="Reply" onClick={() => begin(m)} />
          {m.type === "text" && m.own && (
            <Row icon={Pencil} title="Edit" onClick={() => begin(m, true)} />
          )}
          {m.text && !m.once && (
            <Row
              icon={Copy}
              title="Copy"
              onClick={() => {
                home();
                void navigator.clipboard?.writeText(m.text).then(
                  () => toast("Copied"),
                  () => toast("Clipboard unavailable"),
                );
                if (!navigator.clipboard) toast("Clipboard unavailable");
              }}
            />
          )}
          {!m.once && (
            <Row
              icon={pinned ? PinOff : Pin}
              title={pinned ? "Unpin" : "Pin"}
              onClick={pin}
            />
          )}
          <Row
            icon={Info}
            title="Message info"
            onClick={() => go("info", m, true)}
          />
          <Row
            icon={Trash2}
            title="Delete"
            destructive
            onClick={() => go("delete", m, true)}
          />
        </div>
      )}
    </Drawer>
  );
}

export function Popups() {
  const {
    view,
    db,
    home,
    patch,
    back,
    reset,
    editing,
    reply,
    selectEdit,
    selectReply,
  } = useDuet();
  const m = db.msgs.find((item) => item.id === view.value?.id);
  const deleting = view.name === "delete",
    resetting = view.name === "reset";
  const [title, description] = deleting
    ? [
        "Delete this message?",
        "This removes the message from this browser. Both sides are simulated. This can’t be undone.",
      ]
    : resetting
      ? [
          "Reset this prototype?",
          "This permanently clears messages, scheduled drafts, notes, plans, drawings, files and settings in this browser. The sample chat will return.",
        ]
      : view.name === "info"
        ? [
            "Message info",
            "Delivery and read receipts are simulated on this device.",
          ]
        : [
            "Move to a new phone",
            "This demo stays in this browser. Device transfer and cloud backup are unavailable.",
          ];
  function remove(id: string, both: boolean) {
    patch((d) => ({
      msgs: d.msgs.filter((msg) => msg.id !== id),
      pinned: d.pinned === id ? "" : d.pinned,
      ...(editing === id && { draft: "" }),
    }));
    if (editing === id) selectEdit("");
    if (reply === id) selectReply("");
    home();
    toast(both ? "Deleted for both in the demo" : "Deleted for me");
  }
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) back();
      }}
    >
      <DialogContent
        className="rounded-3xl bg-card sm:max-w-sm"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancel.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DialogTitle className="pr-7 leading-snug">{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {(deleting || view.name === "info") && (
          <div className="rounded-xl bg-muted p-3 wrap-anywhere">
            <p className="caption">
              {m
                ? (m.own ? "You" : db.name) +
                  " · " +
                  day(m.at) +
                  " " +
                  time(m.at)
                : "Message unavailable"}
            </p>
            {m && (
              <p className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap">
                {summary(m)}
              </p>
            )}
            {m && !deleting && (
              <p className="caption capitalize mt-2">
                {m.own ? (m.status ?? "Sent") : "Received"}
                {m.edited && " · Edited"}
              </p>
            )}
          </div>
        )}
        <div className="grid gap-2">
          <Button ref={cancel} variant="secondary" onClick={back}>
            {deleting || resetting ? "Cancel" : "Done"}
          </Button>
          {deleting && m && (
            <>
              <Button variant="destructive" onClick={() => remove(m.id, false)}>
                Delete for me
              </Button>
              {m.own && (
                <Button variant="outline" onClick={() => remove(m.id, true)}>
                  Delete for both
                </Button>
              )}
            </>
          )}
          {resetting && (
            <Button variant="destructive" onClick={reset}>
              <Trash2 />
              Reset prototype
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function excerpt(text: string, term: string) {
  if (!term) return text;
  const start = text.toLowerCase().indexOf(term);
  const end = start + term.length;
  return (
    <>
      {start > 42 && "…"}
      {text.slice(Math.max(0, start - 42), start)}
      <mark className="bg-outgoing text-foreground font-semibold">
        {text.slice(start, end)}
      </mark>
      {text.slice(end, end + 80)}
      {text.length > end + 80 && "…"}
    </>
  );
}

export function SearchPanel() {
  const { db, jump } = useDuet();
  const [query, set] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const term = query.trim().toLowerCase();
  const matches = db.msgs
    .filter((m) => !m.once && summary(m).toLowerCase().includes(term))
    .reverse();
  return (
    <Page title="Search chat" bodyClass="search-pane">
      <div className="stack">
        <div className="sticky top-0 z-10 bg-background pt-3 pb-2">
          <div className="relative flex items-center">
            <Search
              aria-hidden
              size={20}
              className="absolute left-4 text-muted-foreground"
            />
            <Input
              ref={field}
              placeholder="Search messages"
              aria-label="Search messages"
              autoFocus
              value={query}
              onChange={(e) => set(e.target.value)}
              className="bg-card rounded-full px-12 border-border shadow-none"
            />
            {query && (
              <IconButton
                className="absolute right-0"
                icon={X}
                label="Clear search"
                onClick={() => {
                  set("");
                  field.current?.focus();
                }}
              />
            )}
          </div>
          <p role="status" className="caption px-2 mt-3">
            {term
              ? matches.length + (matches.length === 1 ? " result" : " results")
              : "Recent messages"}
          </p>
        </div>
        {!matches.length ? (
          <div className="grid justify-items-center text-center gap-2 py-8">
            <SearchX size={34} className="text-primary mb-2" />
            <h3>No messages found</h3>
            <p className="caption">Try another word or a shorter phrase.</p>
          </div>
        ) : (
          <div className="surface divide-y">
            {matches.map((m) => (
              <button
                key={m.id}
                className="w-full text-left p-4 hover:bg-muted wrap-anywhere"
                onClick={() => {
                  jump(m.id);
                  requestAnimationFrame(() =>
                    document
                      .getElementById(m.id)
                      ?.querySelector<HTMLElement>(".bubble")
                      ?.focus({ preventScroll: true }),
                  );
                }}
              >
                <span className="text-sm text-muted-foreground flex gap-2 justify-between">
                  <span className="font-medium text-primary truncate">
                    {m.own ? "You" : db.name}
                  </span>
                  <span className="shrink-0">
                    {day(m.at)} · {time(m.at)}
                  </span>
                </span>
                <span className="line-clamp-3 mt-1">
                  {excerpt(summary(m), term)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
}
