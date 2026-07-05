export async function onRequestGet({ params }) {
  const id = String(params.id || "");
  if (!/^\d+$/.test(id)) return json({ success: false, error: "提示词 ID 无效。" }, 400);
  return proxyJson(`https://prompthub.xin/api/prompts/${encodeURIComponent(id)}`);
}

async function proxyJson(url) {
  try {
    const upstream = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
    const text = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "";
    if (!contentType.includes("application/json") || /^\s*</.test(text)) return json({ success: false, error: `PromptHub 临时返回网页错误页（${upstream.status}），请稍后重试。` }, upstream.ok ? 502 : upstream.status);
    return new Response(text, { status: upstream.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch (error) {
    return json({ success: false, error: `代理请求失败：${error.message}` }, 502);
  }
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

