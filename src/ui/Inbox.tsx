import {
  CalendarClock,
  CheckCheck,
  ChevronRight,
  Radio,
  Search,
} from "lucide-react";
import { day, summary, time, useDuet } from "../model";
import { Face, IconButton } from "../common";
import { Thumbnail } from "./Profile";
import { command } from "./Gestures";
import { NavigationBar } from "./NavigationBar";

export function Inbox() {
  const { db, go, view, typing, recording } = useDuet();
  const last = db.msgs.at(-1);
  const media = db.msgs
    .filter(
      (m) => !m.once && m.src && ["photo", "video", "round"].includes(m.type),
    )
    .slice(-4)
    .reverse();
  const active = view.name === "inbox";
  const draft = command(db.draft) ? "" : db.draft.trim();
  const stamp =
    last && (day(last.at) === "Today" ? time(last.at) : day(last.at));
  return (
    <section
      className="page inbox"
      aria-label="Chats"
      inert={!active}
      aria-hidden={!active}
    >
      <div className="scroll-pane">
        <header className="inbox-banner">
          <h1 tabIndex={-1}>
            <img
              alt="Duet"
              src={
                db.mode === "light"
                  ? "/brand/lockup-primary.svg"
                  : "/brand/lockup-reverse.svg"
              }
            />
          </h1>
          <IconButton
            label="Search chat"
            icon={Search}
            onClick={() => go("search")}
          />
          <IconButton
            icon={CalendarClock}
            label="Scheduled messages"
            onClick={() => go("schedule")}
          />
        </header>
        <div className="inbox-body">
          <h2>Chats</h2>
          <button
            className="inbox-thread"
            onClick={() => go("chat")}
            aria-label={"Open chat with " + db.name}
          >
            <span className="relative">
              <Face className="size-12" />
              {!db.offline && <i className="online-dot" />}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <strong className="truncate">{db.name}</strong>
                <small className="demo-tag">Demo</small>
                <time className="ml-auto">{stamp}</time>
              </span>
              <span className="inbox-snippet">
                {draft ? (
                  <>
                    <b>Draft</b>
                    <span className="truncate">{draft}</span>
                  </>
                ) : typing || recording ? (
                  <b>{typing ? "Typing…" : "Recording…"}</b>
                ) : (
                  <>
                    {last?.own && last.status === "read" && (
                      <CheckCheck size={17} />
                    )}
                    <span className="truncate">
                      {last ? summary(last) : "Start a conversation"}
                    </span>
                  </>
                )}
              </span>
            </span>
          </button>
          <button
            className="inbox-thread"
            aria-label="Live chat"
            onClick={() => go("live")}
          >
            <span className="live-icon">
              <Radio size={23} />
            </span>
            <span className="min-w-0">
              <span className="flex items-center justify-between">
                <strong>Live chat</strong>
                <ChevronRight size={17} />
              </span>
              <span className="inbox-snippet">
                Connect two devices over Wi-Fi
              </span>
            </span>
          </button>
          <div className="inbox-media">
            <button
              className="flex w-full items-center justify-between"
              onClick={() => go("gallery")}
              aria-label="Shared media"
            >
              <span>Shared media</span>
              <span>
                See all <ChevronRight size={15} />
              </span>
            </button>
            <div className="grid grid-cols-4 gap-1.5">
              {media.map((m) => (
                <Thumbnail key={m.id} message={m} />
              ))}
            </div>
          </div>
        </div>
        <div className="meadow" aria-hidden="true" />
      </div>
      <NavigationBar />
    </section>
  );
}
