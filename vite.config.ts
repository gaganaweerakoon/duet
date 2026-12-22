import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRelay } from "./server/local.mjs";
import {
  defineConfig,
  type Plugin,
  type ViteDevServer,
  type PreviewServer,
} from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { createSignaling } from "./server/signaling.mjs";

function signalingPlugin(): Plugin {
  function attach(server: ViteDevServer | PreviewServer) {
    const signaling = createSignaling();
    const relay = createRelay();
    server.middlewares.use(relay.middleware);
    server.httpServer?.once("close", relay.close);
    if (!paired) server.middlewares.use(signaling.middleware);
    server.httpServer?.once("close", signaling.close);
  }
  return {
    name: "duet-pairing",
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

// The Stage 2 fixture has its own disposable build. A paired build ships
// only current branding, backgrounds and licenses from the old public tree.
const paired = existsSync("src/paired/Shell.tsx");
function releaseAssets(): Plugin {
  const description =
    "A private space for two people to chat, take notes and listen together.";
  return {
    name: "duet-release-assets",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(
        "A local conversation prototype with a simulated partner.",
        description,
      );
    },
    generateBundle() {
      for (const dir of ["brand", "licenses", "patterns"]) {
        for (const entry of readdirSync("public/" + dir, {
          recursive: true,
          withFileTypes: true,
        })) {
          if (!entry.isFile()) continue;
          const path = entry.parentPath + "/" + entry.name;
          this.emitFile({
            type: "asset",
            fileName: path.slice(7),
            source: readFileSync(path),
          });
        }
      }
      this.emitFile({
        type: "asset",
        fileName: "duet-release.json",
        source: JSON.stringify({ stage: 3, transport: "v3" }),
      });
      const manifest = JSON.parse(
        readFileSync("public/manifest.webmanifest", "utf8"),
      );
      this.emitFile({
        type: "asset",
        fileName: "manifest.webmanifest",
        source: JSON.stringify({ ...manifest, description }),
      });
    },
  };
}
export default defineConfig({
  build: { copyPublicDir: !paired },
  // The paired Worker supplies the call server list at runtime. Avoid
  // contacting a second hard-coded STUN provider in the release.
  define: paired
    ? {
        "import.meta.env.VITE_DUET_STUN_URL": JSON.stringify(
          process.env.VITE_DUET_STUN_URL ?? "",
        ),
      }
    : undefined,
  plugins: [react(), tailwind(), signalingPlugin(), paired && releaseAssets()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  preview: {
    allowedHosts: process.env.CODEX_PREVIEW_HOST
      ? [process.env.CODEX_PREVIEW_HOST]
      : [],
  },
});
