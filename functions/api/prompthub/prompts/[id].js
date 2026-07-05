export async function onRequestGet({ request, env, params }) {
  const id = String(params.id || "");
  if (!/^\d+$/.test(id)) return json({ success: false, error: "提示词 ID 无效。" }, 400);

  const remote = await fetchRemoteDetail(id);
  if (remote.success) return json(remote);

  const index = await readLocalIndex(request, env);
  if (!index.success) return json({ success: false, error: remote.error || index.error || "提示词详情加载失败。" }, remote.status || index.status || 502);

  const item = (index.data || []).find((entry) => String(entry.id) === id);
  if (!item) return json({ success: false, error: remote.error || "本地图库没有找到这个提示词。" }, remote.status || 404);
  return json({ success: true, data: item, localFallback: true, warning: remote.error || "" });
}

async function fetchRemoteDetail(id) {
  try {
    const upstream = await fetch(`https://prompthub.xin/api/prompts/${encodeURIComponent(id)}`, {
      headers: { "user-agent": "Mozilla/5.0" }
    });
    const text = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "";
    if (!contentType.includes("application/json") || /^\s*</.test(text)) {
      return { success: false, status: upstream.ok ? 502 : upstream.status, error: `PromptHub 临时返回网页错误页（${upstream.status}），请稍后重试。` };
    }
    const data = JSON.parse(text);
    if (!upstream.ok || !data?.success) {
      return { success: false, status: upstream.status, error: data?.error || `PromptHub ${upstream.status}` };
    }
    return data;
  } catch (error) {
    return { success: false, status: 502, error: `原始提示词详情请求失败：${error.message}` };
  }
}

async function readLocalIndex(request, env) {
  try {
    if (!env?.ASSETS?.fetch) return { success: false, status: 500, error: "Cloudflare 静态资源绑定不可用。" };
    const url = new URL("/data/prompts-index.json", request.url);
    const response = await env.ASSETS.fetch(new Request(url, { method: "GET" }));
    const data = await response.json();
    if (!response.ok || !data?.success) {
      return { success: false, status: response.status, error: data?.error || "本地图库索引读取失败。" };
    }
    return data;
  } catch (error) {
    return { success: false, status: 502, error: `本地图库索引读取失败：${error.message}` };
  }
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
