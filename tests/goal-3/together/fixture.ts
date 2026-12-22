import { test as base, expect, type Page } from "@playwright/test";
import { createServer } from "node:http";
import { resolve } from "node:path";
import type { Item } from "../../../src/paired/together/events";

type Relay = {
  pages: [Page, Page];
  events: Item[];
  deliver: () => Promise<void>;
  add: (
    own: boolean,
    kind: string,
    data: unknown,
    extra?: Partial<Item>,
  ) => Promise<void>;
};
// Build the isolated feature from the same production modules. No test routes
// or fixture code are registered by the application.
export const test = base.extend<{ relay: Relay }, { origin: string }>({
  origin: [
    async ({}, use) => {
      const { build } = await import("vite");
      const { default: react } = await import("@vitejs/plugin-react");
      const { default: tailwind } = await import("@tailwindcss/vite");
      const bundle = await build({
        configFile: false,
        publicDir: false,
        logLevel: "error",
        plugins: [react(), tailwind()],
        resolve: { alias: { "@": resolve("src") } },
        build: {
          write: false,
          rollupOptions: { input: resolve("tests/goal-3/together/app.tsx") },
        },
      });
      if (!("output" in bundle)) throw Error("Expected a single bundle");
      const files = new Map(bundle.output.map((o) => ["/" + o.fileName, o]));
      const src = bundle.output.find(
        (o) => o.type === "chunk" && o.isEntry,
      )!.fileName;
      const css = bundle.output.find((o) =>
        o.fileName.endsWith(".css"),
      )!.fileName;
      const server = createServer((req, res) => {
        const f = files.get(req.url!);
        if (f) {
          res.setHeader(
            "Content-Type",
            f.type === "chunk"
              ? "text/javascript"
              : f.fileName.endsWith(".css")
                ? "text/css"
                : "application/octet-stream",
          );
          res.end(f.type === "chunk" ? f.code : f.source);
          return;
        }
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Content-Type", "text/html");
        res.end(
          `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/${css}"><div id="root"></div><script type="module" src="/${src}"></script>`,
        );
      });
      await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
      try {
        await use(
          "http://127.0.0.1:" + (server.address() as { port: number }).port,
        );
      } finally {
        server.closeAllConnections();
        server.close();
      }
    },
    { scope: "worker" },
  ],
  relay: async ({ browser, origin }, use) => {
    const pages = (await Promise.all(
      [320, 412].map((width) =>
        browser.newPage({
          viewport: { width, height: 760 },
          hasTouch: true,
          isMobile: true,
        }),
      ),
    )) as [Page, Page];
    const events: Item[] = [];
    const errors: string[] = [];
    const deliver = async () => {
      await Promise.all(
        pages.map((p, i) =>
          p.evaluate(
            (events) => (window as any).receive(events),
            events.map((e) => ({ ...e, own: i ? !e.own : e.own })),
          ),
        ),
      );
    };
    const add = async (
      own: boolean,
      kind: string,
      data: unknown,
      extra?: Partial<Item>,
    ) => {
      events.push({
        id: crypto.randomUUID(),
        own,
        kind,
        data,
        at: Date.now() + 5000,
        ...extra,
      });
      await deliver();
    };
    try {
      await Promise.all(
        pages.map(async (p, i) => {
          p.on("pageerror", (e) => errors.push(e.message));
          await p.addInitScript(() => {
            const haptics: unknown[] = [];
            Object.assign(window, { haptics, RTCPeerConnection: undefined });
            Object.defineProperty(navigator, "vibrate", {
              value: (v: unknown) => haptics.push(v),
            });
          });
          await p.exposeFunction(
            "sendEvent",
            async (kind: string, data: unknown) => {
              await add(!i, kind, data);
              return events.at(-1)?.id;
            },
          );
          await p.goto(origin);
          await p.waitForFunction(() => !!(window as any).receive);
        }),
      );
      await use({ pages, events, deliver, add });
      expect(errors).toEqual([]);
    } finally {
      await Promise.all(pages.map((p) => p.close()));
    }
  },
});
export { expect };
export function tap(p: Page, name: string | RegExp) {
  return p
    .getByRole("button", { name, exact: typeof name === "string" })
    .tap({ timeout: 5000 });
}
