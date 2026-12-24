// Tagit Docs service worker. It only shows a friendly page when there is no
// connection. Documents are private, so nothing is ever stored on the device.
const OFFLINE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tagit Docs</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:12px;padding:24px;background:#f6f4ef;color:#0a0a0b;font:16px/1.55 system-ui,sans-serif}h1{margin:0;font:400 34px/1.1 Georgia,serif}p{margin:0;max-width:40ch;color:#5e5c57}button{justify-self:start;margin-top:8px;height:38px;padding:0 16px;border:0;border-radius:7px;background:#0a0a0b;color:#fafaf8;font:500 14px system-ui,sans-serif;cursor:pointer}</style>
<h1>You are offline</h1><p>Tagit Docs needs a connection to open your documents. Everything already saved is safe.</p><button onclick="location.reload()">Try again</button></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(() => new Response(OFFLINE, { headers: { "Content-Type": "text/html; charset=utf-8" } }))
  );
});
