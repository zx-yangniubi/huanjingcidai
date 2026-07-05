export function onRequestGet() {
  return json({ ok: true, runtime: "cloudflare-pages" });
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

