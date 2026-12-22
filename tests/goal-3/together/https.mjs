// Optional proof on the combined production build. The relay and TLS listener
// bind to loopback only. Pin one ephemeral test certificate to this browser run.
import { createServer } from "node:https";
import { request } from "node:http";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { createHash, X509Certificate } from "node:crypto";

if (!existsSync("src/paired/pair.ts") || !existsSync("dist/index.html"))
  throw Error("Run npm run build in the combined Stage 3 checkout first.");
function credentials() {
  mkdirSync("test-results", { recursive: true });
  const dir = mkdtempSync("test-results/together-tls-");
  const key = dir + "/key",
    cert = dir + "/cert";
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        key,
        "-out",
        cert,
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=DNS:localhost,IP:127.0.0.1",
      ],
      { stdio: "ignore" },
    );
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const tls = credentials();
const spki = createHash("sha256")
  .update(
    new X509Certificate(tls.cert).publicKey.export({
      type: "spki",
      format: "der",
    }),
  )
  .digest("base64");
let count = 0,
  port = 0;
const server = createServer(tls, (req, res) => {
  if (!port) return res.writeHead(503).end();
  const call = req.url.startsWith("/api/v3/");
  if (call) count++;
  const target = request(
    {
      hostname: "127.0.0.1",
      port,
      headers: req.headers,
      path: req.url,
      method: req.method,
    },
    (reply) => {
      setTimeout(
        () => {
          res.writeHead(reply.statusCode, reply.headers);
          reply.pipe(res);
        },
        call ? 90 : 0,
      );
    },
  );
  target.on("error", () => res.destroy());
  req.pipe(target);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "https://127.0.0.1:" + server.address().port;
const backend = spawn(process.execPath, ["server/start.mjs"], {
  env: {
    ...process.env,
    DUET_PORT: "0",
    DUET_DB: ":memory:",
    DUET_ORIGIN: origin,
  },
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  const [out] = await Promise.race([
    once(backend.stdout, "data"),
    once(backend, "exit"),
  ]);
  port = Number(String(out).match(/loopback port (\d+)/)?.[1]);
  if (!port) throw Error("Node relay failed to start");
  const runner = spawn(
    process.execPath,
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      "--config",
      "tests/goal-3/together/https.config.ts",
    ],
    {
      env: { ...process.env, G3_TLS: origin, G3_SPKI: spki },
      stdio: "inherit",
    },
  );
  const [code] = await once(runner, "exit");
  process.exitCode = code ?? 1;
  console.log("TLS relay requests", count);
} finally {
  backend.kill();
  server.close();
  server.closeAllConnections();
}
