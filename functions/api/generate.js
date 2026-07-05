const imageCookieName = "hj_image_api";
const sizeMap = { "1:1": "1024x1024", "4:3": "1536x1024", "3:4": "1024x1536", "16:9": "1536x1024", "9:16": "1024x1536" };
const qualityMap = { "2k": "medium", "4k": "high" };

export async function onRequestPost({ request }) {
  const input = await request.json().catch(() => null);
  if (!input) return json({ error: "请求 JSON 无效。" }, 400);
  const settings = readCookieConfig(request, imageCookieName);
  const apiBaseUrl = String(input.apiBaseUrl || settings.baseUrl || "").trim().replace(/\/+$/, "");
  const apiKey = String(input.apiKey || settings.apiKey || "").trim();
  if (!apiBaseUrl || !apiKey) return json({ error: "还没有配置图片生成 API，请点击 GPT Image 2.0 添加网址和 Key。" }, 400);

  const prompt = String(input.prompt || "").trim();
  if (!prompt) return json({ error: "请先输入提示词内容。" }, 400);
  const ratio = input.ratio || "1:1";
  const resolution = input.resolution || "4k";
  const size = sizeMap[ratio] || "1024x1024";
  const quality = qualityMap[resolution] || "high";

  try {
    const upstream = await fetch(`${apiBaseUrl}/images/generations`, {
      method: "POST",
      headers: { "authorization": `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: input.model || "gpt-image-2", prompt, n: 1, size, quality })
    });
    const raw = await upstream.text();
    let data = {};
    try { data = JSON.parse(raw); } catch {}
    if (!upstream.ok) return json({ error: normalizeImageError(data, raw, upstream.status) }, upstream.status);

    const first = data?.data?.[0] || data?.output?.[0] || data;
    const b64 = first?.b64_json || first?.image_b64 || first?.base64 || first?.content?.[0]?.image_base64;
    const url = first?.url || first?.image_url;
    const image = b64 ? `data:image/png;base64,${b64}` : url;
    if (!image) return json({ error: "上游返回成功，但没有找到图片数据。" }, 502);
    return json({ status: "done", image, size, quality });
  } catch (error) {
    return json({ error: `生成接口连接失败：${error.message}` }, 502);
  }
}

function normalizeImageError(data, raw, status) {
  const message = data?.error?.message || data?.message || raw || `上游接口错误 ${status}`;
  if (message === "openai_error") return `中转站返回错误 ${status}：openai_error。请稍后重试，或降低质量/换比例。`;
  if (status === 401 || /invalid token|unauthorized|authentication/i.test(message)) return "图片生成 API Key 无效或已过期，请在 GPT Image 2.0 里换一个可用 Key。";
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

