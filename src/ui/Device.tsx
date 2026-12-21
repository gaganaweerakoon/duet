import { useEffect, useState } from "react";
import { getMany, keys } from "idb-keyval";
import { Fingerprint, LockKeyhole, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Page } from "../common";
import { useDuet } from "../model";

function size(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1024 / 1024).toFixed(1) + " MB";
}

export function Storage() {
  const { db, go } = useDuet();
  const [files, setFiles] = useState("Checking…");
  useEffect(() => {
    let active = true;
    async function measure() {
      const stored = (await keys()).filter(
        (k) => typeof k === "string" && k.startsWith("blob-"),
      );
      const blobs = await getMany<Blob>(stored);
      if (active)
        setFiles(
          size(blobs.reduce((total, file) => total + (file?.size ?? 0), 0)),
        );
    }
    measure().catch(() => {
      if (active) setFiles("Unavailable");
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <Page title="Storage">
      <div className="stack">
        <h2>In this browser</h2>
        <dl className="surface divide-y">
          {[
            ["Messages", db.msgs.length],
            ["Attachments", db.msgs.filter((m) => m.src).length],
            ["Scheduled", db.schedule.length],
            ["Notes", db.notes.length],
            ["Plans", db.list.length],
            [
              "Chat and settings",
              "≈ " + size(new Blob([JSON.stringify(db)]).size),
            ],
            ["Local files", files],
          ].map(([label, value]) => (
            <div className="flex justify-between gap-4 p-4" key={label}>
              <dt>{label}</dt>
              <dd className="text-muted-foreground tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="caption">
          The estimate excludes bundled samples and browser overhead. Discarded
          files may remain until the next visit. No backup or app-level
          encryption.
        </p>
        <Button onClick={() => go("gallery")}>Review media</Button>
        <Button
          variant="outline"
          className="text-destructive"
          onClick={() => go("reset")}
        >
          Clear data and reset
        </Button>
      </div>
    </Page>
  );
}

const codes = ["3801  6294  1743", "8124  3501  9270", "1702  4971  8325"];

export function DevicePreview() {
  const { view, db, back, patch } = useDuet();
  const [index, choose] = useState(0);
  const lock = view.name === "lock";
  return (
    <Page title={lock ? "App lock" : "Pairing"} bodyClass="bg-card">
      <div className="stack grow justify-evenly text-center">
        <div>
          <img
            src={
              "/brand/symbol-" +
              (db.mode === "light" ? "primary" : "reverse") +
              ".svg"
            }
            alt="Duet"
            className="mx-auto mb-6 w-16"
          />
          <h2 className="text-[27px]">
            {lock ? "Try the lock screen" : "Verify your phones"}
          </h2>
          <p className="mt-3 text-muted-foreground px-3">
            {lock
              ? "Preview an unlock without using a real fingerprint."
              : "In a real pairing, you’d compare these numbers on both phones."}
          </p>
        </div>
        {lock ? (
          <Fingerprint size={80} className="mx-auto text-primary" />
        ) : (
          <div className="bg-background py-7 rounded-3xl">
            <p className="caption font-medium">Sample safety code</p>
            <p
              className="font-mono text-[clamp(21px,7vw,28px)] mt-3 whitespace-pre"
              aria-live="polite"
            >
              {codes[index]}
            </p>
          </div>
        )}
        <p className="caption flex text-left gap-3 px-4 items-center">
          {lock ? (
            <LockKeyhole className="text-primary shrink-0" size={20} />
          ) : (
            <ShieldAlert className="text-primary shrink-0" size={20} />
          )}
          {lock
            ? "Simulation only. This preview won’t restrict access to Duet."
            : "Simulation only. No device is paired or verified. If the codes differ, pair again."}
        </p>
        <div className="grid gap-2">
          <Button
            onClick={() => {
              if (lock) patch(() => ({ locked: true }));
              toast(lock ? "Demo unlocked" : "Verification preview complete");
              back();
            }}
          >
            {lock ? "Simulate unlock" : "The codes match"}
          </Button>
          {lock ? (
            <Button variant="ghost" onClick={back}>
              Cancel
            </Button>
          ) : (
            <Button
              variant="ghost"
              onClick={() => choose((n) => (n + 1) % codes.length)}
            >
              Pair again
            </Button>
          )}
        </div>
      </div>
    </Page>
  );
}
