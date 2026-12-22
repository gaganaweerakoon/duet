import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Heart,
  Image as ImageIcon,
  ImageOff,
  Play,
  Search,
  Settings,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Face, Page, Row } from "../common";
import {
  picture,
  saveBlob,
  summary,
  useDuet,
  useSrc,
  type Msg,
} from "../model";

export function Thumbnail({ message }: { message: Msg }) {
  const { go } = useDuet();
  const src = useSrc(message.src);
  const [failed, setFailed] = useState(false);
  const video = ["round", "video"].includes(message.type);
  const available = src && !failed;
  const onError = () => setFailed(true);
  return (
    <button
      className="relative aspect-square rounded-xl overflow-hidden bg-background grid place-items-center"
      aria-label={(available ? "View " : "Unavailable · ") + summary(message)}
      disabled={!available}
      onClick={() => go("viewer", message)}
    >
      {!available ? (
        <ImageOff className="text-muted-foreground" size={20} />
      ) : video ? (
        <>
          <video
            src={src}
            muted
            playsInline
            preload="metadata"
            className="absolute size-full object-cover"
            onError={onError}
          />
          <Play
            size={26}
            className="relative rounded-full bg-black/60 p-1.5 text-white fill-current"
          />
        </>
      ) : (
        <img
          alt=""
          src={src}
          className="absolute size-full object-cover"
          onError={onError}
        />
      )}
    </button>
  );
}

export function Profile() {
  const { db, go, patch } = useDuet();
  const [name, setName] = useState(db.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const media = db.msgs
    .filter(
      (m) =>
        !m.once &&
        m.src &&
        ["photo", "art", "video", "round", "sticker"].includes(m.type),
    )
    .reverse();
  async function changePhoto(file: File) {
    setSaving(true);
    setError("");
    try {
      if (
        !/^image\/(png|jpeg|webp|gif)$/.test(file.type) ||
        file.size > 10 * 1024 * 1024
      )
        throw Error("Choose a PNG, JPEG, WebP or GIF up to 10 MB.");
      const image = new Image();
      image.src = URL.createObjectURL(file);
      try {
        await image.decode();
      } catch {
        throw Error("Can’t read this photo. Try a different image.");
      } finally {
        URL.revokeObjectURL(image.src);
      }
      if (!active.current) return;
      const avatar = await saveBlob(file);
      if (active.current) {
        patch(() => ({ avatar }));
        toast("Profile photo saved");
      }
    } catch (error) {
      if (active.current)
        setError(
          error instanceof Error ? error.message : "Unable to save photo.",
        );
    } finally {
      if (active.current) setSaving(false);
    }
  }

  return (
    <Page title="Profile">
      <div className="stack">
        <div className="flex flex-col items-center text-center pt-2">
          <button
            className="relative rounded-full"
            aria-label="Change profile photo"
            disabled={saving}
            onClick={() => picker.current?.click()}
          >
            <Face className="size-24" />
            <span className="absolute bottom-0 right-0 border-2 border-background p-2 rounded-full bg-primary text-primary-foreground">
              <Camera size={18} />
            </span>
          </button>
          <input
            ref={picker}
            type="file"
            className="hidden"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void changePhoto(file);
            }}
          />
          {saving && (
            <p role="status" className="caption mt-2">
              Saving photo…
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive mt-2">
              {error}
            </p>
          )}
          {db.avatar !== picture("face3") && (
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() => {
                setError("");
                patch(() => ({ avatar: picture("face3") }));
              }}
            >
              Restore sample photo
            </Button>
          )}
          <h2 className="mt-3 wrap-anywhere max-w-full">{db.name}</h2>
          <p className="caption mt-1">
            {db.partnerMood || "Simulated partner"}
          </p>
        </div>
        <form
          className="surface p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || name.trim() === db.name) return;
            patch(() => ({ name: name.trim() }));
            setName(name.trim());
            toast("Nickname saved");
          }}
        >
          <label className="text-sm font-medium" htmlFor="nickname">
            Nickname
          </label>
          <div className="flex items-center gap-2 my-2">
            <Input
              id="nickname"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
              maxLength={64}
            />
            <Button
              type="submit"
              disabled={!name.trim() || name.trim() === db.name}
            >
              Save
            </Button>
          </div>
          <p className="caption">
            Sample profile · Changes stay in this browser.
          </p>
        </form>
        <div className="surface">
          <Row
            icon={ImageIcon}
            title="Shared media"
            onClick={() => go("gallery")}
          />
          {media.length ? (
            <div className="grid grid-cols-4 gap-1.5 px-4 pb-4">
              {media.slice(0, 4).map((message) => (
                <Thumbnail key={message.id} message={message} />
              ))}
            </div>
          ) : (
            <p className="caption px-4 pb-4">No shared photos or videos yet.</p>
          )}
        </div>
        <div className="surface divide-y">
          <Row icon={Heart} title="Us" onClick={() => go("us")} />
          <Row icon={Search} title="Search chat" onClick={() => go("search")} />
          <Row
            icon={Settings}
            title="Settings"
            onClick={() => go("settings")}
          />
        </div>
      </div>
    </Page>
  );
}
