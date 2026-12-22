import { useRef, useState } from "react";
import { Check, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { IconButton } from "@/common";
import { textLimit, type List } from "./activities";
import type { Pair } from "./events";
import type { Row } from "@/live/features/us/state";
export function Entries({
  pair,
  list,
  items,
}: {
  pair: Pair;
  list: List;
  items: Row[];
}) {
  const [original, remember] = useState("");
  const [busy, saving] = useState(false);
  const [error, fail] = useState(false);
  async function send(data: Record<string, unknown>) {
    if (busy) return false;
    saving(true);
    fail(false);
    try {
      await pair.send(list, { v: 1, ...data });
      return true;
    } catch {
      fail(true);
      return false;
    } finally {
      saving(false);
    }
  }
  const note = list === "notes";
  const name = note ? "note" : "plan";

  const [draft, write] = useState("");
  const [editing, edit] = useState("");
  const [removing, remove] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const missing = !!editing && !items.some((item) => item.id === editing);
  function reset() {
    edit("");
    write("");
  }
  return (
    <>
      {error && (
        <p role="alert">Couldn’t save this change. Please try again.</p>
      )}
      <fieldset className="grid gap-3 min-w-0" disabled={busy}>
        <form
          className="grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const text = draft.trim();
            if (!text || missing) return;
            if (
              await send(
                editing
                  ? { kind: "edit", list, text, target: editing }
                  : { kind: "add", list, text },
              )
            )
              reset();
          }}
        >
          <Textarea
            ref={input}
            aria-label={editing ? "Edit " + name : "New " + name}
            maxLength={textLimit}
            placeholder={note ? "Leave a note…" : "Something to try together"}
            className="max-h-36"
            value={draft}
            onChange={(e) => write(e.target.value)}
          />
          {editing &&
            !missing &&
            items.find((item) => item.id === editing)?.text !== original && (
              <p role="status">
                Your partner changed this {name}. Saving will replace the latest
                text shown below.
              </p>
            )}
          {missing && (
            <p role="alert">
              This {name} was deleted. Your draft is still here to copy.
            </p>
          )}
          <div className="flex gap-2">
            {editing && (
              <Button type="button" variant="ghost" onClick={reset}>
                Cancel
              </Button>
            )}
            <Button className="grow" disabled={!draft.trim() || missing}>
              {editing ? "Save " : "Add "}
              {name}
            </Button>
          </div>
        </form>
        {!items.length && <p className="caption">No {list} yet</p>}
        {items
          .slice()
          .reverse()
          .map((item) => (
            <article key={item.id} className="bg-muted p-3 rounded-2xl">
              {note ? (
                <p className="whitespace-pre-wrap wrap-anywhere font-editorial italic text-xl">
                  {item.text}
                </p>
              ) : (
                <button
                  className="flex gap-2 items-center min-h-12 text-left"
                  role="checkbox"
                  aria-checked={item.done}
                  onClick={() =>
                    void send({
                      kind: "done",
                      target: item.id,
                      value: !item.done,
                    })
                  }
                >
                  <span className="size-6 border border-primary rounded-full shrink-0">
                    {item.done && <Check size={22} />}
                  </span>
                  <span
                    className={
                      "whitespace-pre-wrap wrap-anywhere " +
                      (item.done ? "line-through" : "")
                    }
                  >
                    {item.text}
                  </span>
                </button>
              )}
              <div className="flex justify-end">
                {removing === item.id ? (
                  <>
                    <Button variant="ghost" onClick={() => remove("")}>
                      Keep
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={async () => {
                        if (
                          await send({ kind: "remove", list, target: item.id })
                        )
                          remove("");
                      }}
                    >
                      Delete for both
                    </Button>
                  </>
                ) : (
                  <>
                    <IconButton
                      label={"Edit " + name}
                      icon={Pencil}
                      onClick={() => {
                        remember(item.text);
                        edit(item.id);
                        write(item.text);
                        input.current?.focus();
                      }}
                    />
                    <IconButton
                      label={"Delete " + name}
                      icon={Trash2}
                      onClick={() => remove(item.id)}
                    />
                  </>
                )}
              </div>
            </article>
          ))}
      </fieldset>
    </>
  );
}
