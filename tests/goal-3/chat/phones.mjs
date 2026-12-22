// Optional end-to-end walkthrough. Run from the combined build with Node 24.
// Only the transport and the production UI exchange data. The test proxy
// terminates TLS on loopback with an ephemeral certificate.
import { chromium, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:https";
import { request } from "node:http";
import { once } from "node:events";
import {
  existsSync,
  mkdtempSync,
  writeFileSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

if (
  !["src/paired/pair.ts", "src/paired/Shell.tsx", "dist/index.html"].every(
    (p) => existsSync(p),
  )
)
  throw Error("Build the combined Stage 3 checkout first.");
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const key = privateKey.export({ format: "pem", type: "pkcs8" });
const hash = createHash("sha256")
  .update(publicKey.export({ type: "spki", format: "der" }))
  .digest("base64");
const dir = mkdtempSync(join(tmpdir(), "duet-https-"));
const file = join(dir, "key.pem");
let cert;
try {
  writeFileSync(file, key, { mode: 0o600 });
  cert = execFileSync("openssl", [
    "req",
    "-x509",
    "-key",
    file,
    "-days",
    "1",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=IP:127.0.0.1",
  ]);
} finally {
  if (existsSync(file)) unlinkSync(file);
  rmdirSync(dir);
}
let port;
const requests = new Set();
const server = createServer({ key, cert }, (req, res) => {
  if (!port) return res.writeHead(503).end();
  if (req.url.startsWith("/api/v3/")) requests.add(req.url);
  const hop = request(
    {
      hostname: "127.0.0.1",
      port,
      headers: req.headers,
      method: req.method,
      path: req.url,
    },
    (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    },
  );
  hop.on("error", () => res.destroy());
  req.pipe(hop);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "https://127.0.0.1:" + server.address().port;
const backend = spawn(process.execPath, ["server/start.mjs"], {
  env: {
    ...process.env,
    DUET_ORIGIN: origin,
    DUET_DB: ":memory:",
    DUET_PORT: "0",
    DUET_TURN_SECRET: "",
    DUET_TURN_URLS: "",
    DUET_STUN_URLS: "",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
const button = (page, name) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const tap = (page, name) => button(page, name).tap();
const log = (page) => page.getByRole("log");
const wait = { timeout: 20000 };
const errors = [];
async function message(page, text) {
  const input = page.getByRole("textbox", { name: "Message", exact: true });
  await input.fill(text);
  await tap(page, "Send");
  await expect(input).toHaveValue("", wait);
  await expect(log(page).getByText(text, { exact: true })).toHaveCount(1, wait);
}
async function sticker(page, caption) {
  await tap(page, "Stickers");
  await page
    .getByLabel("Sticker source")
    .setInputFiles("public/images/bay.jpg");
  await page.getByLabel("Sticker text").fill(caption);
  await tap(page, "Save sticker");
  const tile = button(page, /Send sticker /).first();
  await tile.waitFor();
  await tile.tap();
  await expect(page.getByRole("dialog")).toHaveCount(0, wait);
}
async function capture(page, label) {
  await page.evaluate(() => document.fonts.ready);
  assert(
    await page.evaluate(
      () =>
        !document.querySelector(".d-code,.d-safety") &&
        [
          document.documentElement,
          ...document.querySelectorAll(".dc-chat,.dc-compose,.dc-list"),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    ),
  );
  if (process.env.DUET_EVIDENCE)
    await page.screenshot({
      path: join(process.env.DUET_EVIDENCE, label + ".png"),
      animations: "disabled",
    });
}
async function swipe(page) {
  const bubble = log(page).getByAltText("Sticker").last();
  await bubble.scrollIntoViewIfNeeded();
  await bubble.evaluate((el) => el.decode());
  const pos = await bubble.boundingBox();
  const session = await page.context().newCDPSession(page);
  const x = pos.x + pos.width / 2,
    y = pos.y + pos.height / 2;
  for (let i = 0; i <= 6; i++)
    await session.send("Input.dispatchTouchEvent", {
      type: i ? "touchMove" : "touchStart",
      touchPoints: [{ x: x + i * 13, y }],
    });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await session.detach();
  await expect(page.getByText(/Replying to .*Sticker/)).toBeVisible();
}
let browser;
let step = "start";
try {
  const [line] = await Promise.race([
    once(backend.stdout, "data"),
    once(backend, "exit"),
  ]);
  port = Number(String(line).match(/loopback port (\d+)/)?.[1]);
  assert(port);
  browser = await chromium.launch({
    executablePath: process.env.DUET_CHROME,
    args: ["--ignore-certificate-errors-spki-list=" + hash],
  });
  const contexts = await Promise.all(
    [
      { width: 360, height: 760 },
      { width: 412, height: 892 },
    ].map((viewport) =>
      browser.newContext({ viewport, hasTouch: true, isMobile: true }),
    ),
  );
  for (const context of contexts) {
    await context.addInitScript(() =>
      Object.defineProperty(window, "RTCPeerConnection", { value: undefined }),
    );
    context.on("page", (page) => {
      page.setDefaultTimeout(18000);
      page.on("pageerror", (e) => errors.push(e.name));
    });
  }
  const open = () => Promise.all(contexts.map((c) => c.newPage()));
  let [a, b] = await open();
  step = "pair and verify";
  await a.goto(origin);
  await a.getByLabel("Your name").fill("Alex");
  await tap(a, "Create invitation");
  const code = await a.getByLabel("Invitation code").inputValue();
  await b.goto(origin + "/#invite=" + encodeURIComponent(code));
  await b.getByLabel("Your name").fill("Sam");
  await tap(b, "Confirm and join");
  for (const p of [a, b]) {
    assert(
      await p.evaluate(
        () => isSecureContext && !window.RTCPeerConnection && !location.hash,
      ),
    );
    await button(p, "The codes match").waitFor();
  }
  const safety = await a.locator(".d-safety strong").textContent();
  assert(
    safety && safety === (await b.locator(".d-safety strong").textContent()),
  );
  for (const p of [a, b]) await tap(p, "The codes match");
  const chats = () =>
    Promise.all([tap(a, "Chat with Sam"), tap(b, "Chat with Alex")]);
  await chats();
  console.log(
    "Verified two fresh HTTPS clients, 360 and 412 px, WebRTC unavailable.",
  );
  step = "exchange";
  await message(a, "Sunset walk tomorrow?");
  await expect(log(b)).toContainText("Sunset walk tomorrow?", wait);
  await message(b, "Meet me by the shore.");
  await expect(log(a)).toContainText("Meet me by the shore.", wait);
  await sticker(a, "Sea you!");
  await expect(log(b).getByAltText("Sticker")).toBeVisible(wait);
  step = "touch reply";
  await swipe(b);
  await capture(b, "swipe-reply");
  await message(b, "It’s a date.");
  await expect(
    log(a).getByRole("button", { name: "Sticker", exact: true }),
  ).toHaveCount(1, wait);
  await sticker(b, "At six");
  for (const p of [a, b])
    await expect(log(p).getByAltText("Sticker")).toHaveCount(2, wait);
  console.log(
    "Both directions received text and newly created stickers. Touch swipe produced a quote.",
  );
  step = "queue";
  await a.context().setOffline(true);
  await message(a, "I’ll bring tea.");
  await expect(log(a)).toContainText("Queued", wait);
  await Promise.all([a.close(), b.close()]);
  await contexts[0].setOffline(false);
  [a, b] = await open();
  step = "reopen";
  await Promise.all([a.goto(origin), b.goto(origin)]);
  await chats();
  for (const p of [a, b]) {
    await expect(log(p).getByText("I’ll bring tea.")).toHaveCount(1, wait);
    await expect(
      log(p).getByRole("button", { name: "Sticker", exact: true }),
    ).toHaveCount(1, wait);
    await expect(log(p).getByAltText("Sticker")).toHaveCount(2, wait);
    await log(p)
      .getByAltText("Sticker")
      .evaluateAll((list) => Promise.all(list.map((img) => img.decode())));
  }
  await expect(log(a).locator("article").last()).toContainText("Read", wait);
  await capture(a, "paired-chat");
  console.log(
    "After closing both tabs the clients reopened without a code. Each had one recovered text, two decoded stickers and one intact quote.",
  );
  step = "unpair";
  await tap(a, "Back");
  await tap(a, "Settings");
  await tap(a, "End pairing");
  await tap(a, "End pairing for both");
  for (const p of [a, b]) {
    await p.getByLabel("Your name").waitFor();
    await p.reload();
    await p.getByLabel("Your name").waitFor();
    await expect(p.getByText("It’s a date.")).toHaveCount(0);
  }
  assert.equal(errors.length, 0);
  for (const op of ["send", "put", "get", "sync"])
    assert(requests.has("/api/v3/" + op), op);
  console.log(
    "Revocation survived reload on both clients. No page exceptions.",
  );
} catch (e) {
  // Avoid printing URLs, codes, request payloads or Playwright call logs.
  console.error(
    "Walkthrough failed during",
    step,
    e.name,
    e.message.split("\n")[0].slice(0, 100),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  backend.kill();
  server.close();
  server.closeAllConnections();
}
