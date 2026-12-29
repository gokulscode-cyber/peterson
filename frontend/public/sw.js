// Keep authenticated pages and API data out of offline storage.
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.mode !== "navigate" || request.method !== "GET" ||
      url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;
  event.respondWith(fetch(request).catch(() => new Response(`
    <!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Peterson | Offline</title>
    <body style="font:16px system-ui;margin:12vh auto;padding:24px;max-width:420px;color:#273443">
    <h1>Peterson Sales Portal</h1><p>Can’t connect to the portal. Check your network and try again.</p>
    <a href="" style="display:inline-block;padding:14px 20px;background:#811b1e;color:white;border-radius:10px">Try again</a></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  )));
});
