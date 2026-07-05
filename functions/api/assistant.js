const assistantCookieName = "hj_assistant_api";

export async function onRequestPost({ request }) {
  const input = await request.json().catch(() => ({}));
  const settings = readCookieConfig(request, assistantCookieName);
  const baseUrl = String(settings.baseUrl || "").trim().replace(/\/+$/, "");
  const apiKey = String(settings.apiKey || "").trim();
  const model = String(input.model || settings.model || "deepseek-v4-flash").trim();
  if (!baseUrl || !apiKey || !model) return json({ error: "还没有配置 AI 助手接口，请先在“AI 助手”里保存网址、Key 和模型名。" }, 400);

  const query = String(input.query || "").trim();
  const mode = input.mode === "prompt" ? "prompt" : "review";
  const candidates = Array.isArray(input.candidates) ? input.candidates.slice(0, 12) : [];
  const system = [
    "你是幻境词袋的机器搜索助手。",
    "你的首要任务是优先使用用户本地图库候选资源，而不是直接编造。",
    "如果候选资源相关性较好，给出推荐理由和使用建议。",
    "如果用户要求生成新提示词，输出一段可直接用于 GPT Image 2.0 的中文生图提示词。",
    "回答要简洁、具体、中文。"
  ].join("\n");
  const user = mode === "prompt"
    ? `用户需求：${query}\n\n图库候选：${JSON.stringify(candidates, null, 2)}\n\n请生成一段完整、具体、可直接用于生图的中文提示词。`
    : `用户需求：${query}\n\n图库候选：${JSON.stringify(candidates, null, 2)}\n\n请先基于候选资源推荐最匹配的内容；如果相关性不足，再建议用户生成新提示词。`;

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "authorization": `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        temperature: mode === "prompt" ? 0.75 : 0.35,
        max_tokens: mode === "prompt" ? 900 : 700
      })
    });
    const raw = await upstream.text();
    let data = {};
    try { data = JSON.parse(raw); } catch {}
    if (!upstream.ok) return json({ error: normalizeError(data, raw, upstream.status) }, upstream.status);
    const answer = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || data?.message || "";
    if (!answer) return json({ error: "助手接口返回成功，但没有找到回复内容。" }, 502);
    return json({ success: true, answer });
  } catch (error) {
    return json({ error: `AI 助手请求失败：${error.message}` }, 502);
  }
}

function normalizeError(data, raw, status) {
  const message = data?.error?.message || data?.message || raw || `上游接口错误 ${status}`;
  if (status === 401 || /invalid token|unauthorized|authentication/i.test(message)) return "助手 API Key 无效或已过期，请在“AI 助手”里换一个可用 Key。";
  return message;
}

function readCookieConfig(request, name) {
  const cookie = request.headers.get("cookie") || "";
  const part = cookie.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  if (!part) return {};
  try { return JSON.parse(decodeURIComponent(part.slice(name.length + 1))); } catch { return {}; }
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

