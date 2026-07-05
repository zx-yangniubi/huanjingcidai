export async function onRequestPost({ request }) {
  const input = await request.json().catch(() => ({}));
  const baseUrl = String(input.baseUrl || "").trim().replace(/\/+$/, "");
  const apiKey = String(input.apiKey || "").trim();
  const model = String(input.model || "deepseek-v4-flash").trim();
  if (!baseUrl || !apiKey || !model) return json({ success: false, error: "请填写 API 网址、Key 和模型名称。" }, 400);

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "authorization": `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "请只回复：连接成功" }],
        max_tokens: 20,
        temperature: 0
      })
    });
    const raw = await upstream.text();
    let data = {};
    try { data = JSON.parse(raw); } catch {}
    if (!upstream.ok) return json({ success: false, error: normalizeError(data, raw, upstream.status) }, upstream.status);
    return json({ success: true, message: "助手接口测试成功。" });
  } catch (error) {
    return json({ success: false, error: `助手接口连接失败：${error.message}` }, 502);
  }
}

function normalizeError(data, raw, status) {
  const message = data?.error?.message || data?.message || raw || `上游接口错误 ${status}`;
  if (status === 401 || /invalid token|unauthorized|authentication/i.test(message)) return "助手 API Key 无效或已过期，请换一个可用 Key。";
  return message;
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

