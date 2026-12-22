import { useEffect, useRef, useState } from "react";
import { command } from "./Gestures";
import { CalendarClock, Clock3, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Drawer, IconButton } from "../common";
import { summary, useDuet } from "../model";

function localMinute(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function dateError(value: string) {
  const date = new Date(value);
  // Reject normalized times, e.g. a skipped hour during a DST change.
  if (!Number.isFinite(+date) || localMinute(date) !== value)
    return "Choose a valid local date and time.";
  return +date <= Date.now() ? "Choose a future time." : "";
}

export function Schedule() {
  const { db, patch, send, reply, selectReply, home, editing } = useDuet();
  const [when, setWhen] = useState(() =>
    localMinute(new Date(Date.now() + 3600000)),
  );
  const [text, setText] = useState(editing ? "" : db.draft);
  const [error, setError] = useState("");
  const submitted = useRef(false);
  const [saved, markSaved] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  const pending = [...db.schedule].sort(
    (a, b) => (a.scheduled ?? 0) - (b.scheduled ?? 0),
  );
  const quote = db.msgs.find((m) => m.id === reply);
  return (
    <Drawer title="Scheduled messages">
      <div className="px-2 grid gap-4 min-w-0">
        <form
          noValidate
          className="grid gap-3 min-w-0"
          onSubmit={(event) => {
            event.preventDefault();
            if (submitted.current || command(text) || !text.trim()) return;
            const invalid = dateError(when);
            if (invalid) {
              setError(invalid);
              return;
            }
            submitted.current = true;
            send({
              scheduled: +new Date(when),
              text: text.trim(),
              reply: quote?.id,
            });
            selectReply("");
            if (!editing) patch(() => ({ draft: "" }));
            // Keep the sheet over the conversation for the second tap of a
            // double-tap. Otherwise it can open the message underneath.
            markSaved(true);
            closeTimer.current = window.setTimeout(home, 240);
          }}
        >
          {quote && (
            <p className="quote truncate">
              Reply to {quote.own ? "yourself" : db.name}
              <span>{summary(quote)}</span>
            </p>
          )}
          <Textarea
            aria-label="Message to schedule"
            placeholder="Message to schedule"
            rows={2}
            className="max-h-32 resize-none bg-background"
            maxLength={4000}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="min-w-0">
            <label
              htmlFor="schedule-when"
              className="block text-sm font-medium mb-1.5"
            >
              Date and time
            </label>
            <Input
              id="schedule-when"
              type="datetime-local"
              value={when}
              min={localMinute(new Date(Date.now() + 60000))}
              aria-invalid={!!error}
              aria-describedby={error ? "schedule-error" : undefined}
              onChange={(event) => {
                setWhen(event.target.value);
                setError(dateError(event.target.value));
              }}
            />
            {error && (
              <p
                id="schedule-error"
                className="mt-2 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            )}
          </div>
          <p className="caption">
            Local time ·{" "}
            {db.offline
              ? "Offline simulation is on. Messages wait until you reconnect."
              : "This demo sends while open or when you return."}
          </p>
          <Button
            type="submit"
            disabled={
              !!command(text) || saved || !text.trim() || !when || !!error
            }
          >
            <CalendarClock />
            {saved ? "Scheduled" : "Schedule message"}
          </Button>
        </form>
        <section aria-label="Pending messages" className="min-w-0">
          <h3 className="mb-2" aria-live="polite">
            Pending · {pending.length}
          </h3>
          {!pending.length ? (
            <p className="caption pb-2">No messages scheduled.</p>
          ) : (
            <ul className="rounded-2xl bg-background divide-y">
              {pending.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-1 pl-4 pr-1 py-3"
                >
                  <div className="grow min-w-0">
                    <p className="whitespace-pre-wrap wrap-anywhere">
                      {m.text}
                    </p>
                    <div className="text-sm mt-1 flex gap-1.5 items-center text-muted-foreground">
                      <Clock3 size={15} className="shrink-0" />
                      {m.scheduled
                        ? new Date(m.scheduled).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "No date"}
                    </div>
                  </div>
                  <IconButton
                    icon={Trash2}
                    label="Cancel message"
                    className="text-destructive"
                    onClick={() => {
                      patch((d) => ({
                        schedule: d.schedule.filter((item) => item.id !== m.id),
                      }));
                      toast("Scheduled message canceled");
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Drawer>
  );
}
