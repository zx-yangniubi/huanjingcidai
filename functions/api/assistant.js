const assistantCookieName = "hj_assistant_api";

export async function onRequestPost({ request }) {
  const input = await request.json().catch(() => ({}));
  const settings = readCookieConfig(request, assistantCookieName);
  const baseUrl = String(settings.baseUrl || "").trim().replace(/\/+$/, "");
  const apiKey = String(settings.apiKey || "").trim();
  const model = String(input.model || settings.model || "deepseek-v4-flash").trim();
  if (!baseUrl || !apiKey || !model) {
    return json({ error: "还没有配置 AI 助手接口，请先在“AI 助手”里保存网址、Key 和模型名。" }, 400);
  }

  const query = String(input.query || "").trim();
  if (!query) return json({ error: "请先输入你想聊的问题或创作需求。" }, 400);

  const mode = ["prompt", "review", "chat"].includes(input.mode) ? input.mode : "chat";
  const candidates = Array.isArray(input.candidates) ? input.candidates.slice(0, 12) : [];
  const history = Array.isArray(input.history)
    ? input.history
      .filter((item) => ["user", "assistant"].includes(item?.role) && String(item?.content || "").trim())
      .slice(-10)
      .map((item) => ({ role: item.role, content: String(item.content).slice(0, 2000) }))
    : [];
  const candidateText = candidates.map((item, index) => [
    `${index + 1}. ID: ${item.id}`,
    `标题: ${item.title || ""}`,
    `分类: ${item.category || ""}`,
    `标签: ${(item.tags || []).join(", ")}`,
    `提示词摘要: ${String(item.prompt || item.description || "").slice(0, 520)}`,
    `匹配分: ${Math.round(Number(item.score || 0))}`
  ].join("\n")).join("\n\n");

  const systemByMode = {
    prompt: "你是专业中文生图提示词设计师。根据用户需求生成一段具体、可直接用于图像生成的中文提示词。不要写解释，不要写 Markdown 标题，只输出提示词正文。",
    review: "你是图库检索助手。你需要优先基于候选图库结果回答，用中文简洁说明最匹配的 3-5 个图库资源以及原因。如果候选明显不贴合，最后询问用户是否需要你辅助生成新的生图提示词。",
    chat: "你是幻境词袋的 AI 创作助手，可以和用户正常聊天。你的表达要贴近这个产品的设计气质：大胆、有视觉冲击力、偏高级创作工具，而不是普通客服。用户提到找图、图库、素材、参考图时，优先结合候选图库资源回答；用户要求写生图提示词时，可以生成具体中文提示词；普通问题就直接自然回答。不要强制每次都推荐资源或生成提示词。"
  };

  const userByMode = {
    prompt: `用户需求：${query}\n\n请生成一段具体、完整、中文生图提示词。`,
    review: `用户需求：${query}\n\n以下是系统先从本地全量图库检索出的候选资源，请基于它们进行匹配说明：\n\n${candidateText || "没有候选结果"}`,
    chat: `用户消息：${query}\n\n可参考的本地图库候选资源如下。只有当它们和用户问题有关时才使用；如果无关，请忽略它们，正常聊天回答。\n\n${candidateText || "没有候选结果"}`
  };

  const messages = mode === "chat"
    ? [
      { role: "system", content: systemByMode[mode] },
      ...history,
      { role: "user", content: userByMode[mode] }
    ]
    : [
      { role: "system", content: systemByMode[mode] },
      { role: "user", content: userByMode[mode] }
    ];

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "authorization": `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        temperature: mode === "prompt" ? 0.75 : 0.45,
        max_tokens: mode === "prompt" ? 900 : 900
      })
    });
    const raw = await upstream.text();
    let data = {};
    try { data = JSON.parse(raw); } catch {}
    if (!upstream.ok) return json({ error: normalizeError(data, raw, upstream.status) }, upstream.status);
    const answer = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || data?.message || "";
    if (!answer) return json({ error: "助手接口返回成功，但没有找到回复内容。" }, 502);
    return json({ success: true, mode, model, answer });
  } catch (error) {
    return json({ error: `AI 助手请求失败：${error.message}` }, 502);
  }
}

function normalizeError(data, raw, status) {
  const message = data?.error?.message || data?.message || raw || `上游接口错误 ${status}`;
  if (status === 401 || /invalid token|unauthorized|authentication/i.test(message)) {
    return "助手 API Key 无效或已过期，请在“AI 助手”里换一个可用 Key。";
  }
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
