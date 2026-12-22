import {
  test,
  expect,
  button,
  click,
  pair,
  files,
  closeFiles,
  offer,
  choose,
  clear,
  accept,
  sendText,
  stopped,
} from "./pair";
import type { Page } from "@playwright/test";

const sheet = (p: Page) => p.getByRole("dialog");
const doc = (size: number) => ({
  name: "data.bin",
  mimeType: "application/octet-stream",
  buffer: Buffer.alloc(size, 38),
});
test("reject empty and oversize locally, validate remote metadata and keep declines byte-free", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(a);
  await files(b);
  for (const n of [0, 16 * 1024 * 1024 + 1]) {
    await choose(a, doc(n));
    await expect(sheet(a).getByText(/Choose a nonempty/)).toBeVisible();
    await expect(button(a, "Offer file")).toHaveCount(0);
  }
  await a.evaluate(() => {
    const dc = window.fileDC;
    dc.send("{");
    dc.send("x".repeat(3000));
    dc.send(new Uint8Array(12));
    const message = {
      type: "offer",
      v: 1,
      id: crypto.randomUUID(),
      attempt: 1,
      size: 16 * 1024 * 1024 + 1,
      hash: "0".repeat(64),
      name: "big",
      mime: "text/plain",
      kind: "document",
    };
    dc.send(JSON.stringify({ ...message, v: 2, size: 10 }));
    dc.send(JSON.stringify(message));
  });
  await expect(sheet(b).getByText(/File rejected. Limit/)).toBeVisible();
  await expect(button(b, "Accept file")).toHaveCount(0);
  await a.evaluate(() => {
    const offer = {
      type: "offer",
      v: 1,
      id: crypto.randomUUID(),
      attempt: 1,
      size: 10,
      hash: "0".repeat(64),
      name: "../hidden/..test\u202efile.svg",
      mime: "image/svg+xml",
    };
    window.fileDC.send(JSON.stringify({ ...offer, kind: "photo" }));
  });
  await expect(sheet(b).getByText(/Invalid file/)).toBeVisible();
  await expect(button(b, "Accept file")).toHaveCount(0);
  await a.evaluate(() => {
    window.fileDC.send(
      JSON.stringify({
        type: "offer",
        v: 1,
        id: crypto.randomUUID(),
        attempt: 1,
        size: 10,
        hash: "0".repeat(64),
        name: "../hidden/..test\u202efile.svg",
        mime: "image/svg+xml",
        kind: "document",
      }),
    );
  });
  await expect(sheet(b).getByText("test_file.svg.download")).toBeVisible();
  await click(b, "Decline file");
  await click(b, "Clear received");
  const before = await a.evaluate(() => window.binaryFrames);
  await a.evaluate(() => {
    window.mode = "duplicate";
  });
  await offer(a, doc(11));
  await expect(button(b, "Accept file")).toHaveCount(1);
  await click(b, "Decline file");
  await expect(sheet(a).getByText(/Partner declined/)).toBeVisible();
  expect(await a.evaluate(() => window.binaryFrames)).toBe(before);
  await click(a, "Retry");
  await accept(a, b);
  await clear(a, b);
});
test("detect changed bytes, enforce consent on retry and keep a verified file during a busy offer", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(a);
  await files(b);
  await a.evaluate(() => {
    window.mode = "corrupt";
  });
  await offer(a, doc(38602));
  await click(b, "Accept file");
  for (const p of [a, b])
    await expect(sheet(p).getByText(/verification failed/)).toBeVisible();
  await expect(b.getByRole("link", { name: "Download file" })).toHaveCount(0);
  await click(a, "Retry");
  await accept(a, b);
  await click(a, "Clear sent");
  await choose(a, doc(50));
  await click(a, "Offer file");
  await expect(sheet(a).getByText(/already has a file/)).toBeVisible();
  await expect(sheet(b).getByText(/38602 bytes/)).toBeVisible();
  await click(b, "Clear received");
  await click(a, "Retry");
  await accept(a, b);
});
test("cancel from either side while moving, retry from zero, isolate failure of channel 4", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(a);
  await files(b);
  await offer(a, doc(8 * 1024 * 1024));
  for (const p of [b, a]) {
    await click(b, "Accept file");
    await expect
      .poll(() =>
        sheet(b)
          .getByRole("progressbar")
          .evaluate((el: HTMLProgressElement) => el.value),
      )
      .toBeGreaterThan(0);
    await click(p, p === b ? "Cancel receiving" : "Cancel sending");
    await expect(
      sheet(p === b ? a : b).getByText(/Partner canceled/),
    ).toBeVisible();
    await expect(sheet(b).getByRole("link")).toHaveCount(0);
    await click(a, "Retry");
  }
  await accept(a, b);
  await clear(a, b);
  await offer(a, doc(4 * 1024 * 1024));
  await click(b, "Accept file");
  await expect(sheet(b).getByRole("progressbar")).toBeVisible();
  await a.evaluate(() => window.fileDC.close());
  for (const p of [a, b]) {
    await expect(sheet(p).getByText(/File channel closed/)).toBeVisible();
    await expect(sheet(p).getByRole("link")).toHaveCount(0);
    await closeFiles(p);
  }
  await sendText(a, b);
});
test("a missing receipt times out and is reconciled without delivering the file twice", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(a);
  await files(b);
  await b.evaluate(() => {
    window.mode = "dropReceipt";
  });
  await offer(a, doc(50000));
  await click(b, "Accept file");
  await expect(sheet(b).getByText("Received and verified")).toBeVisible();
  await expect(sheet(a).getByText(/Waiting for verification/)).toBeVisible();
  const count = await a.evaluate(() => window.binaryFrames);
  await click(b, "Clear received");
  await expect(sheet(a).getByText(/Transfer timed out/)).toBeVisible({
    timeout: 34000,
  });
  await b.evaluate(() => {
    window.mode = undefined;
  });
  await click(a, "Retry");
  await expect(sheet(a).getByText("Partner verified receipt")).toBeVisible();
  expect(await a.evaluate(() => window.binaryFrames)).toBe(count);
  await expect(button(b, "Accept file")).toHaveCount(0);
  await expect(sheet(b).getByRole("link")).toHaveCount(0);
});
test("a peer without a media extension still exchanges text and voice calls", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b, true);
  await files(a);
  await expect(sheet(a).getByText(/compatible file sharing/)).toBeVisible({
    timeout: 12000,
  });
  await expect(button(a, "Choose file")).toHaveCount(0);
  await closeFiles(a);
  await sendText(a, b);
  await click(b, "Start live voice call");
  await click(a, "Answer");
  await expect(b.getByText("Live voice call", { exact: true })).toBeVisible();
  await click(a, "End call");
  await stopped(a);
  await stopped(b);
});
