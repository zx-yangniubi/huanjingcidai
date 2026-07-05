const legacyIds = {
  "car-poster": "30406",
  "solo-piano": "30438",
  "nyc-parkour": "30393",
  "water-girl": "30446",
  "tokyo-street": "30400",
  "santorini": "30386",
  "pink-portrait": "30394",
  "ccd-portrait": "30382"
};

const referenceImage = document.querySelector("#referenceImage");
const generatedImage = document.querySelector("#generatedImage");
const outputEmpty = document.querySelector("#outputEmpty");
const generationLoader = document.querySelector("#generationLoader");
const statusText = document.querySelector("#statusText");
const generateBtn = document.querySelector("#generateBtn");
const openImageLink = document.querySelector("#openImageLink");
const downloadImageLink = document.querySelector("#downloadImageLink");
const promptText = document.querySelector("#promptText");
const tagList = document.querySelector("#tagList");
const pageTitle = document.querySelector("#pageTitle");
const promptTitle = document.querySelector("#promptTitle");
const categoryLabel = document.querySelector("#categoryLabel");
const moduleLabel = document.querySelector(".module-heading span");
const backLink = document.querySelector(".back-link");
const apiSettingsButton = document.querySelector("#apiSettingsButton");
const apiSettingsModal = document.querySelector("#apiSettingsModal");
const apiBaseUrlInput = document.querySelector("#apiBaseUrlInput");
const apiKeyInput = document.querySelector("#apiKeyInput");
const apiSettingsStatus = document.querySelector("#apiSettingsStatus");
const saveApiSettingsButton = document.querySelector("#saveApiSettingsButton");
const apiSettingsCloseButtons = document.querySelectorAll("[data-api-settings-close]");
const secretToggleButtons = document.querySelectorAll("[data-toggle-secret]");

let selected = null;
let generatedObjectUrl = "";

function setGenerating(active) {
  generationLoader?.classList.toggle("is-visible", active);
  generationLoader?.closest(".generated-card")?.classList.toggle("is-generating", active);
}

function clearGeneratedObjectUrl() {
  if (generatedObjectUrl) URL.revokeObjectURL(generatedObjectUrl);
  generatedObjectUrl = "";
}

async function linkableImageUrl(image) {
  if (!String(image || "").startsWith("data:image/")) return image;
  const blob = await (await fetch(image)).blob();
  generatedObjectUrl = URL.createObjectURL(blob);
  return generatedObjectUrl;
}

async function showGeneratedImage(result) {
  clearGeneratedObjectUrl();
  generatedImage.src = result.image;
  generatedImage.classList.add("is-visible");
  const href = await linkableImageUrl(result.image);
  openImageLink.href = href;
  downloadImageLink.href = href;
  downloadImageLink.download = `${(selected?.title || "gpt-image-result").replace(/[\\/:*?"<>|]/g, "-")}.png`;
  openImageLink.classList.add("is-visible");
  downloadImageLink.classList.add("is-visible");
  outputEmpty.style.display = "none";
}

backLink?.addEventListener("click", (event) => {
  const params = new URLSearchParams(window.location.search);
  if (params.get("embedded") === "1" && window.parent !== window) {
    event.preventDefault();
    window.parent.postMessage({ type: "close-prompt-overlay" }, window.location.origin);
  }
});

function setApiSettingsStatus(message, tone = "") {
  if (!apiSettingsStatus) return;
  apiSettingsStatus.textContent = message;
  apiSettingsStatus.dataset.tone = tone;
}

function openApiSettingsModal() {
  if (!apiSettingsModal) return;
  apiSettingsModal.classList.add("is-open");
  apiSettingsModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("api-settings-open");
  setApiSettingsStatus("正在读取当前接口设置...");
  loadApiSettings();
}

function closeApiSettingsModal() {
  if (!apiSettingsModal) return;
  apiSettingsModal.classList.remove("is-open");
  apiSettingsModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("api-settings-open");
}

async function loadApiSettings() {
  try {
    const response = await fetch("/api/settings/image-api", { cache: "no-store" });
    const settings = await readJsonResponse(response);
    if (!response.ok || !settings.success) throw new Error(settings.error || "读取接口设置失败");

    apiBaseUrlInput.value = settings.baseUrl || "";
    apiKeyInput.value = settings.apiKey || "";
    setApiSettingsStatus(settings.hasKey && settings.baseUrl
      ? (settings.source === "saved" ? "正在使用已保存的接口设置。" : "正在使用 .env 默认接口设置。")
      : "当前未配置接口，首次生成前请先填写 API 网址和 Key。",
      settings.hasKey && settings.baseUrl ? "ok" : "");
    setTimeout(() => apiBaseUrlInput?.focus(), 30);
  } catch (error) {
    setApiSettingsStatus(error.message || "读取接口设置失败。", "error");
  }
}

async function saveApiSettings() {
  const baseUrl = apiBaseUrlInput?.value.trim() || "";
  const apiKey = apiKeyInput?.value.trim() || "";

  if (!baseUrl || !apiKey) {
    setApiSettingsStatus("请把 API 网址和 API Key 都填写完整。", "error");
    return;
  }

  saveApiSettingsButton.disabled = true;
  setApiSettingsStatus("正在保存...");

  try {
    const response = await fetch("/api/settings/image-api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl, apiKey })
    });
    const result = await readJsonResponse(response);
    if (!response.ok || !result.success) throw new Error(result.error || "保存接口设置失败");

    apiBaseUrlInput.value = result.baseUrl || baseUrl;
    apiKeyInput.value = result.apiKey || apiKey;
    setApiSettingsStatus("已保存。下一次生成会使用新的 API。", "ok");
    setTimeout(closeApiSettingsModal, 650);
  } catch (error) {
    setApiSettingsStatus(error.message || "保存接口设置失败。", "error");
  } finally {
    saveApiSettingsButton.disabled = false;
  }
}

apiSettingsButton?.addEventListener("click", openApiSettingsModal);
saveApiSettingsButton?.addEventListener("click", saveApiSettings);
apiSettingsCloseButtons.forEach((button) => button.addEventListener("click", closeApiSettingsModal));
secretToggleButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const input = document.querySelector(button.dataset.toggleSecret);
    if (!input) return;
    const shouldShow = input.type === "password";
    input.type = shouldShow ? "text" : "password";
    button.textContent = shouldShow ? "隐藏" : "显示";
    button.setAttribute("aria-label", shouldShow ? "隐藏 API Key" : "显示 API Key");
  });
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && apiSettingsModal?.classList.contains("is-open")) {
    closeApiSettingsModal();
  }
});

function imageForPrompt(item) {
  if (item.local_image) return item.local_image;
  const src = item.images?.[0]?.url || item.featured_image || item.images?.[0]?.thumb || "";
  if (!src || src.startsWith("/")) return src;
  return `/api/image?url=${encodeURIComponent(src)}`;
}

function compactText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function stripPrefix(text, prefix) {
  const cleanPrefix = compactText(prefix);
  if (!cleanPrefix || !text.startsWith(cleanPrefix)) return text;
  return compactText(text.slice(cleanPrefix.length));
}

function stripSuffix(text, suffix) {
  const cleanSuffix = compactText(suffix);
  if (!cleanSuffix || !text.endsWith(cleanSuffix)) return text;
  return compactText(text.slice(0, -cleanSuffix.length));
}

function extractFullPrompt(item) {
  const content = compactText(item.content);
  let fromSearch = compactText(item.search_text || item.searchText);

  if (fromSearch) {
    fromSearch = stripPrefix(fromSearch, item.title);
    fromSearch = stripPrefix(fromSearch, item.description);
    fromSearch = stripSuffix(fromSearch, item.tags_text);
    fromSearch = stripSuffix(fromSearch, Array.isArray(item.tags) ? item.tags.join(" ") : "");
  }

  const contentLooksTruncated = item.isTruncated || /\.{3}$|…$/.test(content);
  if (fromSearch && (contentLooksTruncated || fromSearch.length > content.length + 20)) {
    return fromSearch;
  }

  return content || fromSearch || compactText(item.description) || compactText(item.title);
}

function normalizePrompt(item) {
  return {
    id: String(item.id),
    title: item.title || "图片生成",
    category: item.categoryDisplayName || item.category || "提示词",
    image: imageForPrompt(item),
    tags: Array.isArray(item.tags) ? item.tags : [],
    prompt: extractFullPrompt(item)
  };
}

async function loadPrompt() {
  const params = new URLSearchParams(window.location.search);
  const rawId = params.get("id") || "30406";
  const id = legacyIds[rawId] || rawId;

  try {
    const cached = sessionStorage.getItem(`prompt:${id}`);
    if (cached) {
      selected = normalizePrompt(JSON.parse(cached));
      renderPrompt();
    }

    const response = await fetch(`/api/prompthub/prompts/${encodeURIComponent(id)}`, { cache: "no-store" });
    const json = await readJsonResponse(response);
    if (!response.ok || !json.success) throw new Error(json.error || "提示词详情加载失败");
    const localImage = selected?.image?.startsWith("/assets/prompthub/") ? selected.image : "";
    selected = normalizePrompt(json.data);
    if (localImage) selected.image = localImage;
    sessionStorage.setItem(`prompt:${id}`, JSON.stringify(json.data));
    renderPrompt();
  } catch (error) {
    statusText.textContent = error.message;
  }
}

function renderPrompt() {
  if (!selected) return;

  pageTitle.textContent = selected.title;
  promptTitle.textContent = selected.title;
  categoryLabel.textContent = selected.category;
  moduleLabel.textContent = selected.category;
  promptText.value = selected.prompt;
  referenceImage.src = selected.image;
  referenceImage.alt = selected.title;
  tagList.innerHTML = selected.tags.map((tag) => `<span>${tag}</span>`).join("");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readJsonResponse(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(text.trim().startsWith("<")
      ? "接口临时返回了网页错误页，请刷新页面后重试。"
      : "接口返回内容不是有效 JSON，请刷新页面后重试。");
  }
}

async function waitForJob(jobId) {
  for (let attempt = 0; attempt < 180; attempt += 1) {
    await sleep(attempt === 0 ? 800 : 2000);
    let response;
    try {
      response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
    } catch {
      throw new Error("查询生成结果时连接中断，请刷新页面后重试。");
    }
    const result = await readJsonResponse(response);

    if (!response.ok) throw new Error(result.error || "查询任务失败");
    if (result.status === "done") return result;
    if (result.status === "error") throw new Error(result.error || "生成失败");

    if (result.status === "retrying") {
      statusText.textContent = result.message || "高清生成处理中，请稍候...";
    } else {
      statusText.textContent = result.status === "queued"
        ? "任务已提交，正在排队..."
        : "正在生成图片，请稍等...";
    }
  }

  throw new Error("生成等待超时，请稍后在页面重新尝试。");
}

generateBtn.addEventListener("click", async () => {
  const prompt = promptText.value.trim();
  if (!prompt) {
    statusText.textContent = "请先输入提示词内容。";
    return;
  }

  generateBtn.disabled = true;
  statusText.textContent = "正在提交生成任务...";
  generatedImage.removeAttribute("src");
  generatedImage.classList.remove("is-visible");
  openImageLink.classList.remove("is-visible");
  downloadImageLink.classList.remove("is-visible");
  openImageLink.removeAttribute("href");
  downloadImageLink.removeAttribute("href");
  clearGeneratedObjectUrl();
  outputEmpty.style.display = "none";
  setGenerating(true);

  try {
    let health;
    try {
      health = await fetch("/api/status", { cache: "no-store" });
    } catch {
      throw new Error("本地生成服务连接失败，请确认 http://localhost:4173 服务正在运行。");
    }
    if (!health.ok) throw new Error("本地生成服务没有响应，请刷新页面后重试。");

    let response;
    try {
      response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          model: document.querySelector("#modelSelect").value,
          ratio: document.querySelector("#ratioSelect").value,
          resolution: document.querySelector("#resolutionSelect").value
        })
      });
    } catch {
      throw new Error("提交生成任务时连接中断，请刷新页面后重试。");
    }

    const started = await readJsonResponse(response);
    if (!response.ok) throw new Error(started.error || "提交生成任务失败");

    statusText.textContent = started.status === "done" ? "生成完成，正在显示图片..." : "任务已提交，正在排队...";
    const result = started.status === "done" && started.image ? started : await waitForJob(started.jobId);
    await showGeneratedImage(result);
    setGenerating(false);
    statusText.textContent = `生成完成：${result.size}，${result.quality || "medium"} 质量`;
  } catch (error) {
    setGenerating(false);
    outputEmpty.style.display = "grid";
    statusText.textContent = /Failed to fetch|fetch failed|NetworkError/i.test(error.message || "")
      ? "请求中断了：请确认页面使用 http://localhost:4173 打开，并刷新后重试。"
      : error.message;
  } finally {
    generateBtn.disabled = false;
  }
});

loadPrompt();
