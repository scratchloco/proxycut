import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { handleRequest } from "./worker/handler.ts";

/** Runs the deck helper inside the dev server, so local use needs no Cloudflare account. */
function deckHelper(): Plugin {
  return {
    name: "proxymoxy-deck-helper",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        const response = await handleRequest(
          new Request(new URL(req.url, "http://localhost"), { method: req.method ?? "GET" }),
        );
        res.statusCode = response.status;
        response.headers.forEach((value, name) => res.setHeader(name, value));
        res.end(new Uint8Array(await response.arrayBuffer()));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), deckHelper()],
  test: { environment: "jsdom", include: ["tests/**/*.test.{ts,tsx}"] },
});
