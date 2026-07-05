const columnTags = "gptimage2,gpt-image2,gpt-image-2,gptimage,gpt-image,openai-image,chatgpt";

export async function onRequestGet({ request }) {
  const current = new URL(request.url);
  const remote = new URL("https://prompthub.xin/api/prompts/public");
  remote.searchParams.set("baseTags", columnTags);
  remote.searchParams.set("page", current.searchParams.get("page") || "1");
  remote.searchParams.set("limit", current.searchParams.get("limit") || "40");
  remote.searchParams.set("sortBy", current.searchParams.get("sortBy") || "newest");
  const search = current.searchParams.get("search") || "";
  if (search) remote.searchParams.set("search", search);
  return proxyJson(remote.toString());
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

