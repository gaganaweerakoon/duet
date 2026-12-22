import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { Session, EventItem } from "./contract";
import { cleanName } from "./invitations";
import { resizePhoto, validPhoto } from "./photos";

export const record = (d: unknown): d is Record<string, unknown> =>
  !!d && typeof d === "object" && !Array.isArray(d);

export function person(pair: Session, own: boolean) {
  let delivery: EventItem | undefined;
  for (let i = pair.events.length - 1; i >= 0; i--) {
    const event = pair.events[i];
    if (event.kind !== "profile" || event.own !== own) continue;
    const d = event.data;
    if (
      !record(d) ||
      d.v !== 1 ||
      typeof d.name !== "string" ||
      d.name.length > 40 ||
      !cleanName(d.name) ||
      (d.photo !== "" && !validPhoto(d.photo))
    )
      continue;
    if (own) delivery = event;
    return { name: cleanName(d.name), photo: d.photo, delivery };
  }
  return {
    name:
      cleanName(own ? pair.name : pair.partner) ||
      (own ? "You" : "Your partner"),
    photo: "",
    delivery,
  };
}
export type Person = ReturnType<typeof person>;

export function Avatar({ user }: { user: Pick<Person, "name" | "photo"> }) {
  const [bad, hide] = useState("");
  return (
    <span className="d-avatar" aria-hidden="true">
      {user.photo && bad !== user.photo ? (
        <img src={user.photo} alt="" onError={() => hide(user.photo)} />
      ) : (
        Array.from(user.name)[0]?.toLocaleUpperCase()
      )}
    </span>
  );
}

export function Profile({
  pair,
  user,
  back,
}: {
  pair: Session;
  user: Person;
  back: () => void;
}) {
  const [name, edit] = useState(user.name);
  const [photo, choose] = useState(user.photo);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const delivery = user.delivery;
  const next = cleanName(name);
  async function run(action: () => Promise<void>, message: string) {
    if (saving.current) return;
    setBusy(true);
    saving.current = true;
    fail("");
    try {
      await action();
    } catch {
      fail(message);
    } finally {
      setBusy(false);
      saving.current = false;
    }
  }
  const dirty = next !== user.name || photo !== user.photo;
  return (
    <form
      className="d-form d-profile"
      onSubmit={(e) => {
        e.preventDefault();
        if (next && dirty)
          void run(async () => {
            await pair.send("profile", { v: 1, name: next, photo });
            back();
          }, "Profile couldn’t be saved. Check storage and try again.");
      }}
    >
      <Avatar user={{ name: next, photo }} />
      <input
        type="file"
        ref={field}
        hidden
        accept="image/jpeg,image/png,image/webp"
        aria-label="Profile photo"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            void run(async () => {
              const result = await resizePhoto(file, true);
              if (typeof result === "string") choose(result);
            }, "Choose a readable JPG, PNG or WebP photo up to 16 MB.");
        }}
      />
      <Button
        variant="outline"
        type="button"
        disabled={busy}
        onClick={() => field.current?.click()}
      >
        <ImagePlus />
        {photo ? "Change photo" : "Add photo"}
      </Button>
      {photo && (
        <Button
          variant="ghost"
          type="button"
          disabled={busy}
          onClick={() => choose("")}
        >
          <Trash2 />
          Remove photo
        </Button>
      )}
      <label htmlFor="d-display-name">Your name</label>
      <Input
        id="d-display-name"
        maxLength={40}
        autoComplete="given-name"
        dir="auto"
        value={name}
        onChange={(e) => edit(e.target.value)}
        disabled={busy}
      />
      <p className="d-caption">
        Your partner will see your name and a small, square copy of your photo.
        Previous versions can remain in shared history.
      </p>
      {delivery?.failed ? (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            run(() => pair.retry(delivery.id), "Couldn’t retry the update.")
          }
        >
          Retry profile update
        </Button>
      ) : (
        delivery?.pending && <p role="status">Waiting to send changes</p>
      )}
      {error && <p role="alert">{error}</p>}
      <Button type="submit" disabled={!next || busy || !dirty}>
        Save profile
      </Button>
    </form>
  );
}
