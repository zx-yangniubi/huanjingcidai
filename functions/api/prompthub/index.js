const columnTags = "gptimage2,gpt-image2,gpt-image-2,gptimage,gpt-image,openai-image,chatgpt";

export async function onRequestGet({ request }) {
  const current = new URL(request.url);
  const search = current.searchParams.get("search") || "";
  const pages = Math.min(Number(current.searchParams.get("pages") || 90), 120);
  const items = [];
  const seen = new Set();
  const categories = {};
  let sourceTotal = 0;

  for (let page = 1; page <= pages; page += 1) {
    const remote = new URL("https://prompthub.xin/api/prompts/public");
    remote.searchParams.set("baseTags", columnTags);
    remote.searchParams.set("page", String(page));
    remote.searchParams.set("limit", "40");
    remote.searchParams.set("sortBy", "newest");
    if (search) remote.searchParams.set("search", search);
    const data = await fetchJson(remote.toString());
    if (!data.success) return json(data, data.status || 502);
    sourceTotal = Number(data.pagination?.total || sourceTotal || 0);
    for (const item of data.data || []) {
      const id = String(item.id);
      if (seen.has(id)) continue;
      seen.add(id);
      items.push(item);
      const category = item.categoryDisplayName || item.category || "提示词";
      categories[category] = (categories[category] || 0) + 1;
    }
    if (!data.pagination?.hasNext || items.length >= sourceTotal) break;
  }

  return json({
    success: true,
    data: items,
    categories,
    pagination: { total: items.length, totalPages: Math.ceil(items.length / 40), sourceTotal: sourceTotal || items.length },
    cloudflareLimited: false
  });
}

async function fetchJson(url) {
  try {
    const upstream = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
    const text = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "";
    if (!contentType.includes("application/json") || /^\s*</.test(text)) return { success: false, status: upstream.ok ? 502 : upstream.status, error: `PromptHub 临时返回网页错误页（${upstream.status}），请稍后重试。` };
    const data = JSON.parse(text);
    return upstream.ok ? data : { success: false, status: upstream.status, error: data?.error || `PromptHub ${upstream.status}` };
  } catch (error) {
    return { success: false, status: 502, error: `代理请求失败：${error.message}` };
  }
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

