const cookieName = "hj_assistant_api";

export async function onRequestGet({ request }) {
  const settings = readCookieConfig(request, cookieName);
  return json({
    success: true,
    baseUrl: settings.baseUrl || "",
    apiKey: settings.apiKey || "",
    model: settings.model || "deepseek-v4-flash",
    hasKey: Boolean(settings.baseUrl && settings.apiKey),
    source: settings.baseUrl && settings.apiKey ? "saved" : "browser"
  });
}

export async function onRequestPost({ request }) {
  const input = await request.json().catch(() => ({}));
  const baseUrl = String(input.baseUrl || "").trim().replace(/\/+$/, "");
  const apiKey = String(input.apiKey || "").trim();
  const model = String(input.model || "deepseek-v4-flash").trim();
  if (!baseUrl || !apiKey || !model) return json({ success: false, error: "请填写 API 网址、Key 和模型名称。" }, 400);
  if (!isValidHttpUrl(baseUrl)) return json({ success: false, error: "API 网址格式不正确。" }, 400);
  return json({ success: true, baseUrl, apiKey, model, hasKey: true, source: "saved" }, 200, {
    "set-cookie": makeCookie(cookieName, { baseUrl, apiKey, model })
  });
}

function readCookieConfig(request, name) {
  const cookie = request.headers.get("cookie") || "";
  const part = cookie.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  if (!part) return {};
  try { return JSON.parse(decodeURIComponent(part.slice(name.length + 1))); } catch { return {}; }
}

function makeCookie(name, value) {
  return `${name}=${encodeURIComponent(JSON.stringify(value))}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function json(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders }
  });
}

