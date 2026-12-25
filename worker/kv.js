// Variante que sirve la web desde KV, para publicar solo con la API (scripts/deploy_kv.py).
import app, { Room } from "./index.js";
export { Room };

const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8",
  webp: "image/webp", png: "image/png", svg: "image/svg+xml", ico: "image/x-icon",
  webmanifest: "application/manifest+json", mp3: "audio/mpeg" };

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return app.fetch(req, env, ctx);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Método no permitido", { status: 405 });
    const key = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const type = TYPES[key.split(".").pop()];
    const body = type && await env.FILES.get(key, { type: "stream", cacheTtl: 60 });
    if (!body) return new Response("No encontrado", { status: 404 });
    const media = /^(img|audio)\//.test(key);
    return new Response(req.method === "HEAD" ? null : body, {
      headers: { "content-type": type, "cache-control": media ? "public, max-age=86400" : "no-cache", "x-content-type-options": "nosniff" },
    });
  },
};
