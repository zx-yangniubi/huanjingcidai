const chatLog = document.querySelector("#chatLog");
const queryInput = document.querySelector("#machineQuery");
const searchGalleryBtn = document.querySelector("#searchGalleryBtn");
const sendChatBtn = document.querySelector("#sendChatBtn");
const resultsEl = document.querySelector("#machineResults");
const machineLayout = document.querySelector(".machine-layout");
const machineChatPanel = document.querySelector(".machine-chat-panel");
const machineResultsPanel = document.querySelector(".machine-results-panel");
const statsEl = document.querySelector("#machineStats");
const assistantModelInput = document.querySelector("#assistantModelInput");
const assistantConfigStatus = document.querySelector("#assistantConfigStatus");
const openQuickGenerateBtn = document.querySelector("#openQuickGenerateBtn");

const apiSettingsButton = document.querySelector("#apiSettingsButton");
const apiSettingsModal = document.querySelector("#apiSettingsModal");
const apiBaseUrlInput = document.querySelector("#apiBaseUrlInput");
const apiKeyInput = document.querySelector("#apiKeyInput");
const apiSettingsStatus = document.querySelector("#apiSettingsStatus");
const saveApiSettingsButton = document.querySelector("#saveApiSettingsButton");
const apiSettingsCloseButtons = document.querySelectorAll("[data-api-settings-close]");

const assistantSettingsButton = document.querySelector("#assistantSettingsButton");
const assistantSettingsModal = document.querySelector("#assistantSettingsModal");
const assistantBaseUrlInput = document.querySelector("#assistantBaseUrlInput");
const assistantKeyInput = document.querySelector("#assistantKeyInput");
const assistantSettingsStatus = document.querySelector("#assistantSettingsStatus");
const saveAssistantSettingsButton = document.querySelector("#saveAssistantSettingsButton");
const testAssistantSettingsButton = document.querySelector("#testAssistantSettingsButton");
const assistantSettingsCloseButtons = document.querySelectorAll("[data-assistant-settings-close]");
const suggestionButtons = document.querySelectorAll("[data-suggestion]");
const secretToggleButtons = document.querySelectorAll("[data-toggle-secret]");
const assistantPresetButtons = document.querySelectorAll("[data-assistant-preset]");

let allPrompts = [];
let lastMatches = [];
let assistantConfigured = false;
let chatHistory = [];

function normalize(value) {
  return String(value || "").normalize("NFKC").trim().toLowerCase();
}

function compactText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function canScrollPanel(panel, deltaY) {
  if (!panel || deltaY === 0) return false;
  if (deltaY > 0) return panel.scrollTop + panel.clientHeight < panel.scrollHeight - 1;
  return panel.scrollTop > 1;
}

function syncMachinePanelScroll(event) {
  if (window.matchMedia("(max-width: 1120px)").matches) return;
  if (event.target.closest("textarea, input, select, .machine-chat-log, .machine-suggestions, .api-settings-modal.is-open")) return;

  const deltaY = event.deltaY;
  const panels = [machineChatPanel, machineResultsPanel].filter(Boolean);
  const scrollablePanels = panels.filter((panel) => canScrollPanel(panel, deltaY));
  if (!panels.length) return;

  event.preventDefault();
  scrollablePanels.forEach((panel) => {
    panel.scrollTop += deltaY;
  });
}

function tokenize(value) {
  const text = normalize(value);
  const latin = text.match(/[a-z0-9#._-]+/g) || [];
  const cjk = [...text.replace(/[a-z0-9#._\-\s,，。！？!?:：；;()[\]{}"'“”‘’/\\|]+/g, "")];
  const words = [...latin, ...cjk].filter((token) => token.length > 0);
  return [...new Set(words)];
}

function promptText(item) {
  return [
    item.title,
    item.description,
    item.content,
    item.search_text,
    item.categoryDisplayName,
    item.category,
    ...(item.tags || [])
  ].join(" ");
}

function categoryForItem(item) {
  return item.categoryDisplayName || item.category || "提示词";
}

function scoreItem(item, queryTokens, queryText) {
  const haystack = normalize(promptText(item));
  let score = 0;
  for (const token of queryTokens) {
    if (!token) continue;
    const hits = haystack.split(token).length - 1;
    if (hits > 0) score += token.length > 1 ? 8 + hits * 2 : 2 + hits;
  }

  const title = normalize(item.title);
  const tags = normalize((item.tags || []).join(" "));
  for (const token of queryTokens) {
    if (title.includes(token)) score += 12;
    if (tags.includes(token)) score += 8;
  }

  if (queryText && haystack.includes(queryText)) score += 50;
  return score;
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

async function loadIndex() {
  const response = await fetch("/data/prompts-index.json", { cache: "force-cache" });
  const json = await readJsonResponse(response);
  if (!response.ok || !json.success) throw new Error(json.error || "本地图库加载失败");
  allPrompts = (json.data || []).filter((item) => String(item.local_image || item.featured_image || "").startsWith("/assets/prompthub/"));
  statsEl.textContent = `已载入 ${allPrompts.length} 个本地图库资源，搜索会优先覆盖全部资源。`;
}

function addBubble(role, text, actionLabel = "") {
  const bubble = document.createElement("div");
  bubble.className = `chat-bubble ${role}`;
  const label = document.createElement("strong");
  label.textContent = role === "user" ? "你" : "助手";
  const body = document.createElement("p");
  body.textContent = String(text || "");
  bubble.append(label, body);

  if (actionLabel) {
    const action = document.createElement("button");
    action.className = "inline-generate-link";
    action.type = "button";
    action.dataset.openQuick = "";
    action.textContent = actionLabel;
    bubble.append(action);
  }

  chatLog.append(bubble);
  chatLog.scrollTop = chatLog.scrollHeight;
}

function renderMatches(matches) {
  resultsEl.replaceChildren();
  if (!matches.length) {
    const empty = document.createElement("div");
    empty.className = "machine-empty";
    empty.textContent = "本地图库没有明显匹配项，可以让助手辅助生成新的提示词。";
    resultsEl.append(empty);
    return;
  }

  for (const match of matches.slice(0, 24)) {
    const item = match.item;
    const card = document.createElement("article");
    card.className = "machine-result-card";
    const image = document.createElement("img");
    image.src = item.local_image || item.featured_image || "";
    image.alt = "";
    const info = document.createElement("div");
    const meta = document.createElement("span");
    meta.textContent = `${categoryForItem(item)} · 匹配 ${Math.round(match.score)}`;
    const title = document.createElement("strong");
    title.textContent = item.title || "未命名提示词";
    const tags = document.createElement("p");
    tags.textContent = (item.tags || []).slice(0, 4).map((tag) => `#${tag}`).join(" ");
    info.append(meta, title, tags);
    card.append(image, info);
    card.addEventListener("click", () => {
      sessionStorage.setItem(`prompt:${item.id}`, JSON.stringify(item));
      window.location.href = `prompt.html?id=${encodeURIComponent(item.id)}`;
    });
    resultsEl.append(card);
  }
}

function searchLocalGallery(query) {
  const queryText = normalize(query);
  const tokens = tokenize(query);
  if (!tokens.length) return [];

  return allPrompts
    .map((item) => ({ item, score: scoreItem(item, tokens, queryText) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 40);
}

function candidatePayload(matches) {
  return matches.slice(0, 12).map(({ item, score }) => ({
    id: item.id,
    title: item.title,
    category: categoryForItem(item),
    tags: item.tags || [],
    prompt: item.content || item.search_text || item.description || "",
    score
  }));
}

async function askAssistant(mode, query, matches = [], history = []) {
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode,
      query,
      model: assistantModelInput?.value.trim() || "deepseek-v4-flash",
      candidates: candidatePayload(matches),
      history
    })
  });
  const json = await readJsonResponse(response);
  if (!response.ok || json.error) throw new Error(json.error || "AI 助手请求失败");
  return json.answer;
}

function updateGalleryMatches(query) {
  lastMatches = searchLocalGallery(query);
  renderMatches(lastMatches);
  const best = lastMatches[0]?.score || 0;
  statsEl.textContent = `已从 ${allPrompts.length} 个本地资源中筛出 ${lastMatches.length} 个候选，最高匹配 ${Math.round(best)}。`;
  return { best, matches: lastMatches };
}

function searchGalleryOnly() {
  const query = queryInput.value.trim();
  if (!query) {
    statsEl.textContent = "先输入关键词或创作需求，再搜索本地图库。";
    return;
  }

  searchGalleryBtn.disabled = true;
  updateGalleryMatches(query);
  searchGalleryBtn.disabled = false;
}

async function sendChatMessage() {
  const query = queryInput.value.trim();
  if (!query) {
    addBubble("assistant", "先输入你想聊的问题或创作需求，我再回复你。");
    return;
  }

  if (!assistantConfigured) {
    addBubble("assistant", "还没有配置 AI 助手接口。请先点右上角“AI 助手”添加网址、Key 和模型名，然后我就能正常聊天。");
    openAssistantSettingsModal();
    return;
  }

  sendChatBtn.disabled = true;
  addBubble("user", query);
  queryInput.value = "";
  const { matches } = updateGalleryMatches(query);

  try {
    const history = chatHistory.slice(-10);
    const answer = await askAssistant("chat", query, matches, history);
    chatHistory.push({ role: "user", content: query }, { role: "assistant", content: answer });
    if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
    addBubble("assistant", answer);
  } catch (error) {
    queryInput.value = query;
    addBubble("assistant", error.message);
  } finally {
    sendChatBtn.disabled = false;
  }
}

async function runSearch() {
  const query = queryInput.value.trim();
  if (!query) {
    addBubble("assistant", "先输入你的画面需求，我会先检索全部本地图库资源。");
    return;
  }

  searchBtn.disabled = true;
  addBubble("user", query);
  addBubble("assistant", "正在先检索本地全部图库资源...");

  try {
    lastMatches = searchLocalGallery(query);
    renderMatches(lastMatches);
    const best = lastMatches[0]?.score || 0;
    statsEl.textContent = `已从 ${allPrompts.length} 个本地资源中筛出 ${lastMatches.length} 个候选，最高匹配 ${Math.round(best)}。`;

    if (!lastMatches.length || best < 10) {
      addBubble("assistant", "本地图库相关性偏低。你可以点击“辅助生成提示词”，我会基于你的描述生成一段新的生图提示词。");
      return;
    }

    if (!assistantConfigured) {
      addBubble("assistant", "我已经先把本地图库候选列在右侧了。要让我继续分析哪几张最适合，先点右上角“AI 助手”配置聊天接口。");
      return;
    }

    const answer = await askAssistant("review", query, lastMatches);
    addBubble("assistant", answer);
  } catch (error) {
    addBubble("assistant", error.message);
  } finally {
    searchBtn.disabled = false;
  }
}

async function draftPrompt() {
  const query = queryInput.value.trim();
  if (!query) {
    addBubble("assistant", "先输入你的画面需求，再让我生成提示词。");
    return;
  }

  if (!assistantConfigured) {
    addBubble("assistant", "还没有配置 AI 助手接口。请先点右上角“AI 助手”添加网址、Key 和模型名，再让我生成新提示词。");
    openAssistantSettingsModal();
    return;
  }

  draftBtn.disabled = true;
  addBubble("assistant", "正在生成新的生图提示词...");
  try {
    const answer = await askAssistant("prompt", query, lastMatches);
    sessionStorage.setItem("quickGeneratePrompt", answer);
    addBubble("assistant", answer, "进入空白生成页");
  } catch (error) {
    addBubble("assistant", error.message);
  } finally {
    draftBtn.disabled = false;
  }
}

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
  loadApiSettings();
}

function closeApiSettingsModal() {
  if (!apiSettingsModal) return;
  apiSettingsModal.classList.remove("is-open");
  apiSettingsModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("api-settings-open");
}

function openAssistantSettingsModal() {
  if (!assistantSettingsModal) return;
  assistantSettingsModal.classList.add("is-open");
  assistantSettingsModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("api-settings-open");
  loadAssistantSettings();
}

function closeAssistantSettingsModal() {
  if (!assistantSettingsModal) return;
  assistantSettingsModal.classList.remove("is-open");
  assistantSettingsModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("api-settings-open");
}

async function loadApiSettings() {
  try {
    const response = await fetch("/api/settings/image-api", { cache: "no-store" });
    const settings = await readJsonResponse(response);
    apiBaseUrlInput.value = settings.baseUrl || "";
    apiKeyInput.value = settings.apiKey || "";
    setApiSettingsStatus(settings.hasKey && settings.baseUrl ? "正在使用已保存的接口设置。" : "当前未配置接口，首次使用前请先填写 API 网址和 Key。", settings.hasKey ? "ok" : "");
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

function setAssistantSettingsStatus(message, tone = "") {
  if (!assistantSettingsStatus) return;
  assistantSettingsStatus.textContent = message;
  assistantSettingsStatus.dataset.tone = tone;
}

function setAssistantHeaderStatus(settings) {
  if (!assistantConfigStatus) return;
  if (settings?.hasKey && settings?.baseUrl) {
    assistantConfigured = true;
    assistantConfigStatus.textContent = `已连接 ${settings.model || "deepseek-v4-flash"}`;
    assistantConfigStatus.dataset.tone = "ok";
  } else {
    assistantConfigured = false;
    assistantConfigStatus.textContent = "AI 助手未配置";
    assistantConfigStatus.dataset.tone = "";
  }
}

async function loadAssistantSettings() {
  try {
    const response = await fetch("/api/settings/assistant-api", { cache: "no-store" });
    const settings = await readJsonResponse(response);
    if (assistantBaseUrlInput) assistantBaseUrlInput.value = settings.baseUrl || "";
    if (assistantKeyInput) assistantKeyInput.value = settings.apiKey || "";
    if (assistantModelInput) assistantModelInput.value = settings.model || "deepseek-v4-flash";
    setAssistantHeaderStatus(settings);
    setAssistantSettingsStatus(settings.hasKey && settings.baseUrl
      ? `正在使用已保存的助手接口：${settings.model || "deepseek-v4-flash"}`
      : "当前未配置 AI 助手接口，搜索仍可本地匹配，但 AI 分析和生成提示词前需要先保存接口。",
      settings.hasKey ? "ok" : "");
  } catch (error) {
    setAssistantSettingsStatus(error.message || "读取助手接口设置失败。", "error");
    setAssistantHeaderStatus(null);
  }
}

async function saveAssistantSettings() {
  const baseUrl = assistantBaseUrlInput.value.trim();
  const apiKey = assistantKeyInput.value.trim();
  const model = assistantModelInput.value.trim() || "deepseek-v4-flash";
  if (!baseUrl || !apiKey || !model) {
    setAssistantSettingsStatus("请把 API 网址、API Key 和模型名称都填写完整。", "error");
    return;
  }

  saveAssistantSettingsButton.disabled = true;
  try {
    const response = await fetch("/api/settings/assistant-api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl, apiKey, model })
    });
    const result = await readJsonResponse(response);
    if (!response.ok || !result.success) throw new Error(result.error || "保存助手接口设置失败");
    setAssistantHeaderStatus(result);
    setAssistantSettingsStatus("助手接口已保存。", "ok");
    setTimeout(closeAssistantSettingsModal, 500);
  } catch (error) {
    setAssistantSettingsStatus(error.message || "保存助手接口设置失败。", "error");
  } finally {
    saveAssistantSettingsButton.disabled = false;
  }
}

async function testAssistantSettings() {
  const baseUrl = assistantBaseUrlInput.value.trim();
  const apiKey = assistantKeyInput.value.trim();
  const model = assistantModelInput.value.trim() || "deepseek-v4-flash";
  if (!baseUrl || !apiKey || !model) {
    setAssistantSettingsStatus("请先填完整 API 网址、API Key 和模型名称，再测试。", "error");
    return;
  }

  testAssistantSettingsButton.disabled = true;
  setAssistantSettingsStatus("正在测试助手接口...", "");
  try {
    const response = await fetch("/api/settings/assistant-api/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl, apiKey, model })
    });
    const result = await readJsonResponse(response);
    if (!response.ok || !result.success) throw new Error(result.error || "助手接口测试失败");
    setAssistantSettingsStatus(result.message || "助手接口测试成功。", "ok");
  } catch (error) {
    setAssistantSettingsStatus(error.message || "助手接口测试失败。", "error");
  } finally {
    testAssistantSettingsButton.disabled = false;
  }
}

searchGalleryBtn.addEventListener("click", searchGalleryOnly);
sendChatBtn.addEventListener("click", sendChatMessage);
openQuickGenerateBtn.addEventListener("click", () => {
  if (queryInput.value.trim() && !sessionStorage.getItem("quickGeneratePrompt")) {
    sessionStorage.setItem("quickGeneratePrompt", queryInput.value.trim());
  }
  window.location.href = "quick-generate.html";
});
chatLog.addEventListener("click", (event) => {
  if (event.target.closest("[data-open-quick]")) window.location.href = "quick-generate.html";
});
suggestionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    queryInput.value = button.dataset.suggestion || "";
    queryInput.focus();
  });
});
assistantPresetButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.assistantPreset === "deepseek") {
      assistantBaseUrlInput.value = "https://api.deepseek.com";
      assistantModelInput.value = "deepseek-v4-flash";
      setAssistantSettingsStatus("已填入 DeepSeek 官方接口。粘贴 DeepSeek API Key 后点“测试接口”。");
      assistantKeyInput.focus();
      return;
    }

    assistantBaseUrlInput.value = "";
    assistantModelInput.value = "gpt-4o-mini";
    setAssistantSettingsStatus("已切换到通用 OpenAI 兼容模式，请填写你的中转站地址、Key 和模型名。");
    assistantBaseUrlInput.focus();
  });
});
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
apiSettingsButton?.addEventListener("click", openApiSettingsModal);
saveApiSettingsButton?.addEventListener("click", saveApiSettings);
apiSettingsCloseButtons.forEach((button) => button.addEventListener("click", closeApiSettingsModal));
assistantSettingsButton?.addEventListener("click", openAssistantSettingsModal);
saveAssistantSettingsButton?.addEventListener("click", saveAssistantSettings);
testAssistantSettingsButton?.addEventListener("click", testAssistantSettings);
assistantSettingsCloseButtons.forEach((button) => button.addEventListener("click", closeAssistantSettingsModal));
document.addEventListener("wheel", syncMachinePanelScroll, { passive: false });
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeApiSettingsModal();
    closeAssistantSettingsModal();
  }
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") sendChatMessage();
});

loadAssistantSettings();
loadIndex().catch((error) => {
  statsEl.textContent = error.message;
  addBubble("assistant", error.message);
});
