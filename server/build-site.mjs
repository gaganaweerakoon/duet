// Compile the Vite output and pairing handler to a standalone Sites Worker.
// Run this from the Sites checkout with a separate input directory.
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { types } from "./types.mjs";

const root = resolve(process.argv[2] || "dist-client");
const portable = process.argv.includes("--portable");
const out = resolve(portable ? "worker.local" : "dist");
if (root === out || out.startsWith(root + sep))
  throw Error("Use a separate client build directory");
const files = {};
for (const name of await readdir(root, {
  recursive: true,
  withFileTypes: true,
})) {
  if (!name.isFile()) continue;
  const file = join(name.parentPath, name.name);
  const path = file
    .slice(root.length)
    .split(sep)
    .map(encodeURIComponent)
    .join("/");
  files[path] = [
    types[extname(file)] || "application/octet-stream",
    (await readFile(file)).toString("base64"),
  ];
}
if (!files["/index.html"]) throw Error("Missing client build");
if (
  Object.keys(files).some((path) =>
    /^\/(images|gifs|server|drizzle|\.openai)\/|\.mp3$/.test(path),
  )
)
  throw Error(
    "Expected an isolated Stage 3 client without fixtures or server files",
  );
if (!portable) {
  const config = JSON.parse(await readFile(".openai/hosting.json", "utf8"));
  if (config.d1 !== "DB" || config.static || !config.project_id)
    throw Error("Expected a Sites Worker with a DB binding");
}
const delivery = await readFile(
  new URL("./relay.mjs", import.meta.url),
  "utf8",
);
await mkdir(join(out, "server"), { recursive: true });
if (!portable)
  await cp(".openai/hosting.json", join(out, ".openai/hosting.json"));
await cp("drizzle", join(out, "drizzle"), { recursive: true });
await writeFile(
  join(out, "server/index.js"),
  delivery +
    "\nconst assets=" +
    JSON.stringify(files) +
    ";\nexport default {fetch:" +
    serve.toString() +
    "};\n",
);

async function serve(request, env) {
  const path = new URL(request.url).pathname;
  if (path.startsWith("/api/v3/"))
    return relay(request, env.DB, Date.now(), env);
  const asset = assets[path === "/" ? "/index.html" : path];
  if (!asset) return new Response(null, { status: 404 });
  if (!["GET", "HEAD"].includes(request.method))
    return new Response(null, { status: 405 });
  const [type, encoded] = asset;
  const size =
    (encoded.length * 3) / 4 -
    (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0);
  const headers = {
    "Content-Type": type,
    "Cache-Control": "private, no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Accept-Ranges": "bytes",
  };
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") || "");
  let start = 0,
    end = size - 1;
  if (range) {
    start = Number(range[1]);
    if (range[2]) end = Math.min(end, Number(range[2]));
    if (start > end)
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": "bytes */" + size },
      });
    headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
  }
  headers["Content-Length"] = String(end - start + 1);
  let body = null;
  if (request.method === "GET") {
    if (Uint8Array.fromBase64)
      body = Uint8Array.fromBase64(encoded).subarray(start, end + 1);
    else {
      const binary = atob(encoded);
      body = new Uint8Array(end - start + 1);
      for (let i = start; i <= end; i++) body[i - start] = binary.charCodeAt(i);
    }
  }
  return new Response(body, { status: range ? 206 : 200, headers });
}
