const promptText = document.querySelector("#promptText");
const generatedImage = document.querySelector("#generatedImage");
const outputEmpty = document.querySelector("#outputEmpty");
const generationLoader = document.querySelector("#generationLoader");
const statusText = document.querySelector("#statusText");
const generateBtn = document.querySelector("#generateBtn");
const openImageLink = document.querySelector("#openImageLink");
const downloadImageLink = document.querySelector("#downloadImageLink");

const apiSettingsButton = document.querySelector("#apiSettingsButton");
const apiSettingsModal = document.querySelector("#apiSettingsModal");
const apiBaseUrlInput = document.querySelector("#apiBaseUrlInput");
const apiKeyInput = document.querySelector("#apiKeyInput");
const apiSettingsStatus = document.querySelector("#apiSettingsStatus");
const saveApiSettingsButton = document.querySelector("#saveApiSettingsButton");
const apiSettingsCloseButtons = document.querySelectorAll("[data-api-settings-close]");
const secretToggleButtons = document.querySelectorAll("[data-toggle-secret]");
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
  downloadImageLink.download = "quick-generate-result.png";
  openImageLink.classList.add("is-visible");
  downloadImageLink.classList.add("is-visible");
  outputEmpty.style.display = "none";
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
    const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
    const result = await readJsonResponse(response);
    if (!response.ok) throw new Error(result.error || "查询任务失败");
    if (result.status === "done") return result;
    if (result.status === "error") throw new Error(result.error || "生成失败");
    statusText.textContent = result.message || (result.status === "queued" ? "任务已提交，正在排队..." : "正在生成图片，请稍等...");
  }
  throw new Error("生成等待超时，请稍后重试。");
}

function setApiSettingsStatus(message, tone = "") {
  if (!apiSettingsStatus) return;
  apiSettingsStatus.textContent = message;
  apiSettingsStatus.dataset.tone = tone;
}

function openApiSettingsModal() {
  apiSettingsModal.classList.add("is-open");
  apiSettingsModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("api-settings-open");
  loadApiSettings();
}

function closeApiSettingsModal() {
  apiSettingsModal.classList.remove("is-open");
  apiSettingsModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("api-settings-open");
}

async function loadApiSettings() {
  try {
    const response = await fetch("/api/settings/image-api", { cache: "no-store" });
    const settings = await readJsonResponse(response);
    apiBaseUrlInput.value = settings.baseUrl || "";
    apiKeyInput.value = settings.apiKey || "";
    setApiSettingsStatus(settings.hasKey && settings.baseUrl ? "正在使用已保存的接口设置。" : "当前未配置接口，首次生成前请先填写 API 网址和 Key。", settings.hasKey ? "ok" : "");
  } catch (error) {
    setApiSettingsStatus(error.message || "读取接口设置失败。", "error");
  }
}

async function saveApiSettings() {
  const baseUrl = apiBaseUrlInput.value.trim();
  const apiKey = apiKeyInput.value.trim();
  if (!baseUrl || !apiKey) {
    setApiSettingsStatus("请把 API 网址和 API Key 都填写完整。", "error");
    return;
  }

  saveApiSettingsButton.disabled = true;
  try {
    const response = await fetch("/api/settings/image-api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl, apiKey })
    });
    const result = await readJsonResponse(response);
    if (!response.ok || !result.success) throw new Error(result.error || "保存接口设置失败");
    setApiSettingsStatus("已保存。", "ok");
    setTimeout(closeApiSettingsModal, 500);
  } catch (error) {
    setApiSettingsStatus(error.message || "保存接口设置失败。", "error");
  } finally {
    saveApiSettingsButton.disabled = false;
  }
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
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        model: document.querySelector("#modelSelect").value,
        ratio: document.querySelector("#ratioSelect").value,
        resolution: document.querySelector("#resolutionSelect").value
      })
    });
    const started = await readJsonResponse(response);
    if (!response.ok) throw new Error(started.error || "提交生成任务失败");

    const result = started.status === "done" && started.image ? started : await waitForJob(started.jobId);
    await showGeneratedImage(result);
    statusText.textContent = `生成完成：${result.size}，${result.quality || "medium"} 质量`;
  } catch (error) {
    outputEmpty.style.display = "grid";
    statusText.textContent = error.message;
  } finally {
    setGenerating(false);
    generateBtn.disabled = false;
  }
});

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
  if (event.key === "Escape") closeApiSettingsModal();
});

const initialPrompt = sessionStorage.getItem("quickGeneratePrompt") || new URLSearchParams(window.location.search).get("prompt") || "";
if (initialPrompt) promptText.value = initialPrompt;
