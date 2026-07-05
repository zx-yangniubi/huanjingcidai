export async function onRequestGet({ request, env }) {
  const current = new URL(request.url);
  const page = Math.max(1, Number(current.searchParams.get("page") || 1));
  const limit = Math.min(80, Math.max(1, Number(current.searchParams.get("limit") || 40)));
  const search = normalize(current.searchParams.get("search") || "");

  const index = await readLocalIndex(request, env);
  if (!index.success) return json(index, index.status || 502);

  const items = filterItems(index.data || [], search);
  const start = (page - 1) * limit;
  const data = items.slice(start, start + limit);

  return json({
    success: true,
    data,
    pagination: {
      page,
      limit,
      total: items.length,
      hasNext: start + limit < items.length,
      totalPages: Math.max(1, Math.ceil(items.length / limit))
    },
    localIndex: true
  });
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

function filterItems(items, search) {
  if (!search) return items;
  return items.filter((item) => normalize([
    item.title,
    item.description,
    item.content,
    item.search_text,
    item.categoryDisplayName,
    item.category,
    ...(item.tags || [])
  ].join(" ")).includes(search));
}

function normalize(value) {
  return String(value || "").normalize("NFKC").trim().toLowerCase();
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
