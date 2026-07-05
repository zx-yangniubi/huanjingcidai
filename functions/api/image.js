export async function onRequestGet({ request }) {
  const current = new URL(request.url);
  const source = current.searchParams.get("url") || "";
  let imageUrl;
  try { imageUrl = new URL(source); } catch { return new Response("Invalid image url", { status: 400 }); }
  const allowed = imageUrl.hostname === "static.prompthub.xin" || imageUrl.hostname.endsWith(".prompthub.xin");
  if (!/^https?:$/.test(imageUrl.protocol) || !allowed) return new Response("Forbidden image host", { status: 403 });
  const upstream = await fetch(imageUrl.toString(), { headers: { "user-agent": "Mozilla/5.0", "referer": "https://prompthub.xin/" } });
  if (!upstream.ok) return new Response("Image upstream failed", { status: upstream.status });
  return new Response(upstream.body, {
    status: 200,
    headers: { "content-type": upstream.headers.get("content-type") || "image/jpeg", "cache-control": "public, max-age=86400" }
  });
}

