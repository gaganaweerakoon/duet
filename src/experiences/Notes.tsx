import { useState, type FormEvent, type KeyboardEvent } from "react";
import {
  Check,
  Feather,
  ListChecks,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { IconButton, Page } from "../common";
import { day, id, time, useDuet, type DB } from "../model";

type Note = DB["notes"][number];
type Plan = DB["list"][number];
type Removal = { description: string; restore: () => void };

// Anchor undo to a sibling so new entries added at the top stay there.
function restoreBefore<T extends { id: string }>(
  items: T[],
  item: T,
  next?: string,
) {
  if (items.some((other) => other.id === item.id)) return items;
  const result = items.slice();
  const pos = result.findIndex((other) => other.id === next);
  result.splice(pos < 0 ? result.length : pos, 0, item);
  return result;
}

function cancelOnEscape(e: KeyboardEvent, cancel: () => void) {
  if (e.key === "Escape" && !e.nativeEvent.isComposing) {
    e.stopPropagation();
    cancel();
  }
}

function NoteForm({
  note,
  cancel,
  fromPlan,
}: {
  note?: Note;
  cancel?: () => void;
  fromPlan?: string;
}) {
  const { db, patch } = useDuet();
  const [draft, setDraft] = useState(note?.text ?? fromPlan ?? "");
  const text = draft.trim();
  function save(event: FormEvent) {
    event.preventDefault();
    if (!text) return;
    if (note) {
      patch((d) => ({
        notes: d.notes.map((n) =>
          n.id === note.id && n.own ? { ...n, text } : n,
        ),
      }));
      cancel?.();
    } else {
      const entry = { text, own: true, at: Date.now(), id: id() };
      patch((d) => ({ notes: [entry, ...d.notes] }));
      setDraft("");
      if (fromPlan) {
        toast("Added to Love notes");
        cancel?.();
      }
    }
  }
  return (
    <form
      className="rounded-3xl bg-card p-3 grid gap-2"
      onSubmit={save}
      onKeyDown={(e) => cancel && cancelOnEscape(e, cancel)}
    >
      {fromPlan && <h3 className="px-2">New love note</h3>}
      <Textarea
        aria-label={note ? "Edit note" : "New note"}
        autoFocus={!!note || !!fromPlan}
        placeholder={"Leave " + db.name + " a note…"}
        className="us-note-field border-0 shadow-none resize-none"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="flex gap-2">
        {cancel && (
          <Button type="button" variant="ghost" onClick={cancel}>
            Cancel
          </Button>
        )}
        <Button className="grow" disabled={!text}>
          {note ? <Check /> : <Feather />}
          {note ? "Save note" : "Leave note"}
        </Button>
      </div>
    </form>
  );
}

function NoteCard({ note, remove }: { note: Note; remove: () => void }) {
  const { db } = useDuet();
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const long = note.text.length > 280 || note.text.split("\n").length > 7;
  if (editing) return <NoteForm note={note} cancel={() => setEditing(false)} />;
  return (
    <article
      className={
        "rounded-3xl px-5 pt-5 pb-2 " + (note.own ? "bg-outgoing" : "bg-card")
      }
    >
      <p
        className={
          "font-editorial italic text-[24px] leading-snug whitespace-pre-wrap wrap-anywhere " +
          (long && !expanded ? "line-clamp-6" : "")
        }
      >
        {note.text}
      </p>
      {long && (
        <button
          className="text-sm font-semibold text-primary min-h-12"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
      <footer className="flex items-center min-h-12 -mr-2 text-sm text-muted-foreground mt-2">
        <span className="grow min-w-0 wrap-anywhere">
          <b className="font-medium">{note.own ? "You" : db.name}</b> ·{" "}
          {day(note.at)} · {time(note.at)}
        </span>
        {note.own && (
          <>
            <IconButton
              icon={Pencil}
              label="Edit note"
              onClick={() => setEditing(true)}
            />
            <IconButton icon={Trash2} label="Delete note" onClick={remove} />
          </>
        )}
      </footer>
    </article>
  );
}

function LoveNotes({
  removed,
  searching,
  closeSearch,
}: {
  removed: (r: Removal) => void;
  searching: boolean;
  closeSearch: () => void;
}) {
  const { db, patch } = useDuet();
  const [query, setQuery] = useState("");
  const match = searching ? query.trim().toLocaleLowerCase() : "";
  const results = match
    ? db.notes.filter((n) => n.text.toLocaleLowerCase().includes(match))
    : db.notes;
  function remove(note: Note) {
    const next = db.notes[db.notes.indexOf(note) + 1]?.id;
    patch((d) => ({ notes: d.notes.filter((n) => n.id !== note.id) }));
    removed({
      description: "Note deleted",
      restore: () =>
        patch((d) => ({ notes: restoreBefore(d.notes, note, next) })),
    });
  }
  return (
    <>
      <div hidden={searching}>
        <NoteForm />
      </div>
      {searching && (
        <Input
          autoFocus
          aria-label="Search notes"
          placeholder="Search notes on this device"
          type="search"
          className="bg-card"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => cancelOnEscape(e, closeSearch)}
        />
      )}
      {!results.length && (
        <div role="status" className="us-empty">
          <Mail /> {match ? "No matching notes" : "No notes yet"}
        </div>
      )}
      {results.map((note) => (
        <NoteCard key={note.id} note={note} remove={() => remove(note)} />
      ))}
    </>
  );
}

function PlanRow({ plan, remove }: { plan: Plan; remove: () => void }) {
  const { patch } = useDuet();
  const [draft, setDraft] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  function cancel() {
    setDraft(null);
  }
  function save(e: FormEvent) {
    e.preventDefault();
    const text = draft?.trim();
    if (!text) return;
    patch((d) => ({
      list: d.list.map((item) =>
        item.id === plan.id ? { ...item, text } : item,
      ),
    }));
    cancel();
  }
  if (writing && draft)
    return (
      <NoteForm fromPlan={draft.trim()} cancel={() => setWriting(false)} />
    );
  if (draft !== null)
    return (
      <form
        className="grid gap-2 p-3"
        onSubmit={save}
        onKeyDown={(e) => cancelOnEscape(e, cancel)}
      >
        <Input
          autoFocus
          aria-label="Edit plan"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <div className="flex justify-between gap-1">
          <IconButton
            label="Remove item"
            icon={Trash2}
            className="text-destructive"
            onClick={remove}
          />
          <Button variant="ghost" type="button" onClick={cancel}>
            Cancel
          </Button>
          <Button disabled={!draft.trim()}>Save plan</Button>
        </div>
        <Button
          variant="secondary"
          type="button"
          disabled={!draft.trim()}
          onClick={() => setWriting(true)}
        >
          <Mail />
          Write a note from this plan
        </Button>
      </form>
    );
  return (
    <div className="flex items-center gap-1 pl-3 pr-1 py-2">
      <button
        role="checkbox"
        aria-checked={plan.done}
        className="flex min-h-12 grow min-w-0 items-center text-left gap-3 rounded-xl"
        onClick={() =>
          patch((d) => ({
            list: d.list.map((item) =>
              item.id === plan.id ? { ...item, done: !item.done } : item,
            ),
          }))
        }
      >
        <span
          className={
            "grid place-items-center size-6 rounded-full border border-primary shrink-0 " +
            (plan.done ? "bg-primary text-primary-foreground" : "")
          }
        >
          {plan.done && <Check size={17} />}
        </span>
        <span
          className={
            "wrap-anywhere " +
            (plan.done ? "line-through text-muted-foreground" : "")
          }
        >
          {plan.text}
        </span>
      </button>
      <IconButton
        icon={Pencil}
        label="Edit plan"
        className="text-muted-foreground"
        onClick={() => setDraft(plan.text)}
      />
    </div>
  );
}

const filters = ["All", "To do", "Done"] as const;
function BucketList({ removed }: { removed: (r: Removal) => void }) {
  const { db, patch } = useDuet();
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const remaining = db.list.filter((item) => !item.done).length;
  const visible = db.list.filter(
    (item) => filter === "All" || item.done === (filter === "Done"),
  );
  function add(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const item = { id: id(), text, done: false };
    patch((d) => ({ list: [item, ...d.list] }));
    setDraft("");
    if (filter === "Done") setFilter("All");
  }
  function remove(item: Plan) {
    const next = db.list[db.list.indexOf(item) + 1]?.id;
    patch((d) => ({ list: d.list.filter((plan) => plan.id !== item.id) }));
    removed({
      description: "Plan removed",
      restore: () => {
        patch((d) => ({ list: restoreBefore(d.list, item, next) }));
        setFilter("All");
      },
    });
  }
  return (
    <>
      <form onSubmit={add} className="flex gap-2">
        <Input
          className="bg-card rounded-2xl"
          aria-label="New plan"
          placeholder="Something to try together"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button
          className="tap size-12 rounded-full"
          size="icon"
          aria-label="Add to list"
          disabled={!draft.trim()}
        >
          <Plus className="size-6" />
        </Button>
      </form>
      <div className="flex justify-between items-center gap-2 text-sm">
        <span role="status" className="text-muted-foreground">
          {remaining} left
        </span>
        <div
          role="group"
          aria-label="Filter plans"
          className="flex rounded-full bg-card"
        >
          {filters.map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              className="px-4 min-h-12 font-medium rounded-full aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      {visible.length ? (
        <div className="rounded-3xl divide-y bg-card">
          {visible.map((item) => (
            <PlanRow key={item.id} plan={item} remove={() => remove(item)} />
          ))}
        </div>
      ) : (
        <div className="us-empty">
          <ListChecks />
          {!db.list.length
            ? "Add your first plan"
            : filter === "Done"
              ? "No completed plans yet"
              : "All caught up"}
        </div>
      )}
    </>
  );
}

export function Notes() {
  const { view } = useDuet();
  const list = view.name === "list";
  const [searching, setSearching] = useState(false);
  const [removal, setRemoval] = useState<Removal>();
  return (
    <Page
      title={list ? "Bucket list" : "Love notes"}
      bodyClass="experiences"
      right={
        !list && (
          <IconButton
            icon={searching ? X : Search}
            label={searching ? "Close note search" : "Search notes"}
            onClick={() => setSearching(!searching)}
          />
        )
      }
    >
      <div className="stack">
        {list ? (
          <BucketList removed={setRemoval} />
        ) : (
          <LoveNotes
            removed={setRemoval}
            searching={searching}
            closeSearch={() => setSearching(false)}
          />
        )}
        <p className="text-center text-sm text-muted-foreground">
          {list ? "Plans" : "Notes"} stay on this device
        </p>
        {removal && (
          <div className="sticky bottom-1 flex items-center pl-4 pr-1 py-1 rounded-2xl bg-foreground text-background shadow-lg">
            <span role="status" className="grow text-sm">
              {removal.description}
            </span>
            <button
              className="flex items-center gap-1 min-h-12 font-semibold px-2"
              onClick={() => {
                removal.restore();
                setRemoval(undefined);
              }}
            >
              <Undo2 size={17} />
              Undo
            </button>
            <button
              aria-label="Dismiss undo"
              className="size-12 grid place-items-center"
              onClick={() => setRemoval(undefined)}
            >
              <X size={20} />
            </button>
          </div>
        )}
      </div>
    </Page>
  );
}
