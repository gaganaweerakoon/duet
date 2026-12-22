// Test-only entry. Use the actual encrypted transport and a fresh SQLite DB.
// All assets are built in memory. No application routes or Vite files change.
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

const root = resolve(process.env.DUET_PAIR_ROOT || ".");
const { createRelay } = await import(
  pathToFileURL(resolve(root, "server/local.mjs")).href
);
const relay = createRelay();
const entry = "tests/goal-3/chat/index.html";
const result = await build({
  configFile: false,
  define: { "import.meta.env.VITE_DUET_STUN_URL": JSON.stringify("") },
  publicDir: false,
  plugins: [react(), tailwind()],
  logLevel: "error",
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "@": resolve("src"),
      "paired-transport": resolve(root, "src/paired/pair.ts"),
    },
  },
  build: { write: false, rollupOptions: { input: resolve(entry) } },
});
const assets = new Map(
  result.output.map((item) => [
    "/" + item.fileName,
    item.type === "chunk" ? item.code : item.source,
  ]),
);
const server = createServer((req, res) =>
  relay.middleware(req, res, () => {
    const path = req.url === "/" ? "/" + entry : req.url;
    const data = assets.get(path);
    if (!data) return res.writeHead(404).end();
    res
      .writeHead(200, {
        "Content-Type": path.endsWith(".html")
          ? "text/html"
          : path.endsWith(".js")
            ? "text/javascript"
            : path.endsWith(".css")
              ? "text/css"
              : "application/octet-stream",
      })
      .end(data);
  }),
);
server.listen(0, "127.0.0.1", () => process.send?.(server.address().port));
process.once("disconnect", () => {
  server.close();
  server.closeAllConnections();
  relay.close();
});
