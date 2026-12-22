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
    server.middlewares.use(signaling.middleware);
    server.httpServer?.once("close", signaling.close);
  }
  return {
    name: "duet-pairing",
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

export default defineConfig({
  plugins: [react(), tailwind(), signalingPlugin()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  preview: {
    allowedHosts: process.env.CODEX_PREVIEW_HOST
      ? [process.env.CODEX_PREVIEW_HOST]
      : [],
  },
});
