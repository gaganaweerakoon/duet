import { createRelay } from "./local.mjs";
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createSignaling, trustedOrigin, validHost } from "./signaling.mjs";

import { types } from "./types.mjs";

// Only serve files present in the build at startup. Never resolve a request
// path against the filesystem, or serve source files via a SPA fallback.
async function assets(root, files = new Map(), prefix = "/") {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (
      entry.name.startsWith(".") ||
      ["server", "drizzle"].includes(entry.name)
    )
      continue;
    const file = join(root, entry.name);
    const url = prefix + encodeURIComponent(entry.name);
    if (entry.isDirectory()) await assets(file, files, url + "/");
    if (entry.isFile()) files.set(url, { file, size: (await stat(file)).size });
  }
  return files;
}

const files = await assets(fileURLToPath(new URL("../dist/", import.meta.url)));
const trusted = trustedOrigin(process.env.DUET_ORIGIN);
const signaling = createSignaling();
const relay = createRelay();
const server = createServer(
  { headersTimeout: 10000, requestTimeout: 15000 },
  (req, res) => {
    if (files.has("/duet-release.json") && req.url.startsWith("/api/pair/"))
      return res.writeHead(404).end();
    relay.middleware(req, res, () =>
      signaling.middleware(req, res, () => {
        if (!validHost(req, trusted)) return res.writeHead(403).end();
        const path = req.url.split("?")[0];
        const asset = files.get(path === "/" ? "/index.html" : path);
        if (!asset) return res.writeHead(404).end();
        if (!["GET", "HEAD"].includes(req.method))
          return res.writeHead(405).end();
        const headers = {
          "Content-Type":
            types[extname(asset.file)] ?? "application/octet-stream",
          "Cache-Control": "no-cache",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "X-Frame-Options": "DENY",
        };
        let start = 0,
          end = asset.size - 1;
        // Browser media seeking uses single byte ranges.
        const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
        if (range) {
          start = Number(range[1]);
          if (range[2]) end = Math.min(end, Number(range[2]));
          if (start > end)
            return res
              .writeHead(416, { "Content-Range": "bytes */" + asset.size })
              .end();
          headers["Content-Range"] =
            "bytes " + start + "-" + end + "/" + asset.size;
        }
        res.writeHead(range ? 206 : 200, {
          ...headers,
          "Accept-Ranges": "bytes",
          "Content-Length": end - start + 1,
        });
        if (req.method === "HEAD" || !asset.size) return res.end();
        const stream = createReadStream(asset.file, { start, end });
        res.on("close", () => stream.destroy());
        stream.on("error", () => res.destroy()).pipe(res);
      }),
    );
  },
);
server.maxConnections = 256;
server.on("close", signaling.close);
server.on("close", relay.close);
server.listen(Number(process.env.DUET_PORT ?? 3000), "127.0.0.1", () => {
  console.log("Duet listening on loopback port " + server.address().port);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    server.close();
    server.closeAllConnections();
  });
