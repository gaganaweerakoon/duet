import { expect, test } from "@playwright/test";
import { callsOf, inbox } from "../../../src/paired/ui/Home";
import type { EventItem } from "../../../src/paired/ui/contract";
import { validPhoto } from "../../../src/paired/ui/photos";
import { extractInvite, cleanName } from "../../../src/paired/ui/invitations";

test("one badge per scheduled token, distinct authors, failed read and delete handling", () => {
  const row: EventItem = {
    kind: "message",
    id: "one",
    own: false,
    at: 1000,
    data: { token: "scheduled" },
  };
  const replay = { ...row, id: "two" };
  const other = { ...row, id: "three", own: true };
  const receipt = {
    ...other,
    id: "four",
    kind: "receipt",
    data: { state: "read", ids: ["one"] },
  };
  let examined = 0;
  const preview = (items: EventItem[]) => {
    if (items.length === 1) examined++;
    return "visible";
  };
  const events = [row, replay, other];
  expect(inbox(events, preview).unread).toBe(1);
  expect(inbox([...events, { ...receipt, failed: true }], preview).unread).toBe(
    1,
  );
  expect(inbox([...events, receipt], preview).unread).toBe(0);
  expect(examined).toBe(3);
  for (const own of [false, true]) {
    const remove = { ...receipt, kind: "delete", own, data: { target: "one" } };
    expect(inbox([...events, remove], preview).unread).toBe(own ? 1 : 0);
  }
});

test("call history ignores malformed outcomes, failed writes and replays", () => {
  const item: EventItem = {
    kind: "callLog",
    id: "event",
    at: 1,
    own: false,
    data: { id: "call", video: true, outcome: "ended", seconds: 65 },
  };
  const logs = callsOf([
    item,
    { ...item, id: "second-event" },
    { ...item, data: null },
    {
      ...item,
      data: { id: "untrusted", video: false, outcome: "online", seconds: 0 },
    },
    {
      ...item,
      data: { id: "invalid", video: false, outcome: "ended", seconds: -1 },
    },
    {
      ...item,
      failed: true,
      data: { id: "failed", video: true, outcome: "missed", seconds: 0 },
    },
  ]);
  expect(logs.map((x) => x.description)).toEqual(["Incoming · 1:05"]);
});

test("profile and invite inputs exclude remote photos, controls and partial codes", () => {
  expect(cleanName("  A\u202e\u0000B ")).toBe("AB");
  for (const value of [
    null,
    {},
    "https://example.invalid/avatar",
    "data:image/svg+xml;base64,AAAA",
    "data:image/jpeg;base64,/9j/" + "A".repeat(40000),
  ])
    expect(validPhoto(value)).toBe(false);
  for (const value of [
    "D3.invalid",
    "D3." + crypto.randomUUID() + ".truncated",
    "javascript:void(0)",
  ])
    expect(extractInvite(value)).toBe("");
});
