const gallery = document.querySelector("#gallery");
const searchInput = document.querySelector("#imageSearch");
const statusEl = document.querySelector("#galleryStatus");
const categoryFilters = document.querySelector("#categoryFilters");
const likedSummary = document.querySelector("#likedSummary");
const appEntrance = document.querySelector("#appEntrance");
const openAppButton = document.querySelector("#openAppButton");
const openAppLinks = document.querySelectorAll("[data-open-app]");
const openLikedLinks = document.querySelectorAll("[data-open-liked]");
const machineBotLauncher = document.querySelector(".machine-bot-launcher");
const homeApiSettingsButton = document.querySelector("#homeApiSettingsButton");
const apiSettingsModal = document.querySelector("#apiSettingsModal");
const apiBaseUrlInput = document.querySelector("#apiBaseUrlInput");
const apiKeyInput = document.querySelector("#apiKeyInput");
const apiSettingsStatus = document.querySelector("#apiSettingsStatus");
const saveApiSettingsButton = document.querySelector("#saveApiSettingsButton");
const apiSettingsCloseButtons = document.querySelectorAll("[data-api-settings-close]");
const secretToggleButtons = document.querySelectorAll("[data-toggle-secret]");
const likedKey = "likedPromptIds";
const likedItemsKey = "likedPromptItems";
const returnStateKey = "galleryReturnState";
const machineBotPositionKey = "machineBotLauncherPosition";

let page = 1;
let hasNext = true;
let loading = false;
let currentSearch = "";
let currentCategory = "all";
const loadedIds = new Set();
const imageSizeCache = new Map();
const pageCache = new Map();
const prefetchingKeys = new Set();
const loadedItems = new Map();
const categoryLabels = new Set();
const categoryCounts = new Map();
let indexItems = [];
let indexReady = false;
let indexSearch = "";
let indexPromise = null;
let indexRunId = 0;
let localPromptIndexPromise = null;
let renderCursor = 0;
let restoreState = readReturnState();
let restoreDone = false;
let promptOverlay = null;
let promptOverlayFrame = null;

function looksLikeConfigValue(value) {
  return /^https?:\/\//i.test(value) || /^sk-[a-z0-9_-]+$/i.test(value);
}

function safeGallerySearch(value) {
  const text = String(value || "").trim();
  return looksLikeConfigValue(text) ? "" : text;
}

function readReturnState() {
  try {
    const state = JSON.parse(sessionStorage.getItem(returnStateKey) || "null");
    const maxAge = 10 * 60 * 1000;
    if (!state?.id || !state.savedAt || Date.now() - state.savedAt > maxAge) {
      sessionStorage.removeItem(returnStateKey);
      return null;
    }
    state.search = safeGallerySearch(state.search);
    state.searchValue = safeGallerySearch(state.searchValue);
    return state;
  } catch {
    sessionStorage.removeItem(returnStateKey);
    return null;
  }
}

function saveReturnState(id) {
  const searchValue = safeGallerySearch(searchInput.value);
  sessionStorage.setItem(returnStateKey, JSON.stringify({
    id: String(id),
    search: safeGallerySearch(currentSearch),
    searchValue,
    scrollY: window.scrollY,
    savedAt: Date.now()
  }));
}

function tryRestoreGalleryPosition() {
  if (!restoreState || restoreDone) return;

  const target = gallery.querySelector(`.prompt-card[data-id="${CSS.escape(String(restoreState.id))}"]`);
  if (!target) {
    if (!loading && hasNext) loadPageCached();
    if (!hasNext && Number.isFinite(restoreState.scrollY)) {
      restoreDone = true;
      window.scrollTo(0, Math.max(0, restoreState.scrollY));
      sessionStorage.removeItem(returnStateKey);
      restoreState = null;
    }
    return;
  }

  restoreDone = true;
  requestAnimationFrame(() => {
    const top = target.getBoundingClientRect().top + window.scrollY - 96;
    window.scrollTo(0, Math.max(0, top));
    sessionStorage.removeItem(returnStateKey);
    restoreState = null;
  });
}

function ensurePromptOverlay() {
  if (promptOverlay) return promptOverlay;

  promptOverlay = document.createElement("div");
  promptOverlay.className = "prompt-overlay";
  promptOverlay.setAttribute("aria-hidden", "true");

  promptOverlayFrame = document.createElement("iframe");
  promptOverlayFrame.className = "prompt-overlay-frame";
  promptOverlayFrame.title = "图片生成";

  promptOverlay.append(promptOverlayFrame);
  document.body.append(promptOverlay);
  return promptOverlay;
}

function openPromptOverlay(id) {
  ensurePromptOverlay();
  promptOverlayFrame.src = `prompt.html?id=${encodeURIComponent(id)}&embedded=1`;
  promptOverlay.classList.add("is-open");
  promptOverlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("has-prompt-overlay");
}

function closePromptOverlay() {
  if (!promptOverlay) return;
  promptOverlay.classList.remove("is-open");
  promptOverlay.setAttribute("aria-hidden", "true");
  document.body.classList.remove("has-prompt-overlay");
  promptOverlayFrame.removeAttribute("src");
}

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin) return;
  if (event.data?.type === "close-prompt-overlay") closePromptOverlay();
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && promptOverlay?.classList.contains("is-open")) {
    closePromptOverlay();
  }
});

function shouldOpenAppImmediately() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view");
  return view === "gallery"
    || view === "liked"
    || window.location.hash === "#gallery"
    || window.location.hash === "#categoryFilters";
}

function openApp(options = {}) {
  const { immediate = false } = options;
  document.body.classList.remove("app-locked");
  document.body.classList.add("app-open");
  if (!appEntrance) return;
  appEntrance.classList.add("is-dismissed");
  appEntrance.setAttribute("aria-hidden", "true");
  if (immediate) {
    appEntrance.hidden = true;
    return;
  }
  window.setTimeout(() => {
    appEntrance.hidden = true;
  }, 720);
}

if (shouldOpenAppImmediately()) {
  openApp({ immediate: true });
}

openAppButton?.addEventListener("click", openApp);
openAppLinks.forEach((link) => {
  link.addEventListener("click", () => {
    openApp();
  });
});

function initMachineBotInteraction() {
  if (!machineBotLauncher) return;

  let dragState = null;
  let suppressNextClick = false;

  function clampBotPosition(left, top) {
    const width = machineBotLauncher.offsetWidth || 112;
    const height = machineBotLauncher.offsetHeight || 132;
    return {
      left: Math.max(8, Math.min(window.innerWidth - width - 8, left)),
      top: Math.max(8, Math.min(window.innerHeight - height - 8, top))
    };
  }

  function setBotPosition(left, top) {
    const next = clampBotPosition(left, top);
    machineBotLauncher.style.left = `${next.left}px`;
    machineBotLauncher.style.top = `${next.top}px`;
    machineBotLauncher.style.right = "auto";
    machineBotLauncher.style.bottom = "auto";
    machineBotLauncher.style.transform = "none";
    return next;
  }

  function saveBotPosition(left, top) {
    const next = setBotPosition(left, top);
    localStorage.setItem(machineBotPositionKey, JSON.stringify(next));
  }

  function restoreBotPosition() {
    try {
      const saved = JSON.parse(localStorage.getItem(machineBotPositionKey) || "null");
      if (Number.isFinite(saved?.left) && Number.isFinite(saved?.top)) {
        setBotPosition(saved.left, saved.top);
      }
    } catch {
      localStorage.removeItem(machineBotPositionKey);
    }
  }

  restoreBotPosition();

  function updateBotLook(event) {
    const rect = machineBotLauncher.getBoundingClientRect();
    const x = Math.max(-5, Math.min(5, ((event.clientX - rect.left) / rect.width - 0.5) * 10));
    const y = Math.max(-3, Math.min(3, ((event.clientY - rect.top) / rect.height - 0.5) * 6));
    machineBotLauncher.style.setProperty("--bot-look-x", `${x}px`);
    machineBotLauncher.style.setProperty("--bot-look-y", `${y}px`);
  }

  function moveBot(event) {
    if (!dragState) return;
    const distance = Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY);
    if (distance > 4) dragState.moved = true;
    setBotPosition(event.clientX - dragState.offsetX, event.clientY - dragState.offsetY);
    updateBotLook(event);
    event.preventDefault();
  }

  machineBotLauncher.addEventListener("pointermove", (event) => {
    if (dragState) return;
    updateBotLook(event);
  });

  machineBotLauncher.addEventListener("pointerleave", () => {
    if (dragState) return;
    machineBotLauncher.style.setProperty("--bot-look-x", "0px");
    machineBotLauncher.style.setProperty("--bot-look-y", "0px");
  });

  machineBotLauncher.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const rect = machineBotLauncher.getBoundingClientRect();
    dragState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      moved: false
    };
    machineBotLauncher.setPointerCapture?.(event.pointerId);
    machineBotLauncher.classList.add("is-pressed");
    machineBotLauncher.classList.add("is-dragging");
    document.addEventListener("pointermove", moveBot, { passive: false });
  });

  function endDrag(event) {
    if (!dragState) return;
    const finalState = dragState;
    dragState = null;
    document.removeEventListener("pointermove", moveBot);
    machineBotLauncher.classList.remove("is-pressed");
    machineBotLauncher.classList.remove("is-dragging");
    machineBotLauncher.releasePointerCapture?.(finalState.pointerId);
    machineBotLauncher.style.setProperty("--bot-look-x", "0px");
    machineBotLauncher.style.setProperty("--bot-look-y", "0px");

    if (finalState.moved) {
      const rect = machineBotLauncher.getBoundingClientRect();
      saveBotPosition(rect.left, rect.top);
      suppressNextClick = true;
      window.setTimeout(() => {
        suppressNextClick = false;
      }, 160);
    }
  }

  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);
  machineBotLauncher.addEventListener("dragstart", (event) => event.preventDefault());

  machineBotLauncher.addEventListener("click", (event) => {
    if (!suppressNextClick) return;
    event.preventDefault();
    event.stopPropagation();
  });

  window.addEventListener("resize", () => {
    const rect = machineBotLauncher.getBoundingClientRect();
    const next = setBotPosition(rect.left, rect.top);
    localStorage.setItem(machineBotPositionKey, JSON.stringify(next));
  });
}

initMachineBotInteraction();

function setApiSettingsStatus(message, tone = "") {
  if (!apiSettingsStatus) return;
  apiSettingsStatus.textContent = message;
  apiSettingsStatus.dataset.tone = tone;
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

homeApiSettingsButton?.addEventListener("click", openApiSettingsModal);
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

function readLiked() {
  try {
    return new Set(JSON.parse(localStorage.getItem(likedKey) || "[]").map(String));
  } catch {
    return new Set();
  }
}

function writeLiked(liked) {
  localStorage.setItem(likedKey, JSON.stringify([...liked]));
}

const liked = readLiked();

function readLikedItems() {
  try {
    const entries = JSON.parse(localStorage.getItem(likedItemsKey) || "{}");
    return entries && typeof entries === "object" ? entries : {};
  } catch {
    return {};
  }
}

function writeLikedItems(items) {
  localStorage.setItem(likedItemsKey, JSON.stringify(items));
}

const likedItems = readLikedItems();

function updateLikedSummary() {
  if (likedSummary) likedSummary.textContent = `喜欢 ${liked.size}`;
}

function normalize(value) {
  return String(value || "").normalize("NFKC").trim().toLowerCase();
}

function proxiedImageUrl(src) {
  if (!src || src.startsWith("/")) return src || "";
  return `/api/image?url=${encodeURIComponent(src)}`;
}

function imageForPrompt(item) {
  return proxiedImageUrl(item.images?.[0]?.thumb || item.featured_image || item.images?.[0]?.url || "");
}

async function refreshCardImage(id, img) {
  if (img.dataset.refreshing === "true") return;
  img.dataset.refreshing = "true";

  try {
    const response = await fetch(`/api/prompthub/prompts/${encodeURIComponent(id)}`, { cache: "no-store" });
    const json = await response.json();
    if (!response.ok || !json.success) throw new Error(json.error || "refresh failed");

    const freshSrc = imageForPrompt(json.data);
    if (freshSrc && freshSrc !== img.src) {
      const size = await loadImageSize(freshSrc);
      if (size) {
        img.width = size.width;
        img.height = size.height;
      }
      img.src = freshSrc;
    }
  } catch {
    img.dataset.refreshFailed = "true";
  } finally {
    img.dataset.refreshing = "false";
  }
}

function loadImageSize(src) {
  if (!src) return Promise.resolve(null);
  if (imageSizeCache.has(src)) return imageSizeCache.get(src);

  const promise = new Promise((resolve) => {
    const probe = new Image();
    let settled = false;
    let timer;

    const finish = (size) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      probe.onload = null;
      probe.onerror = null;
      resolve(size);
    };

    timer = setTimeout(() => finish(null), 3500);
    probe.onload = () => {
      const width = probe.naturalWidth;
      const height = probe.naturalHeight;
      finish(width > 0 && height > 0 ? { width, height } : null);
    };
    probe.onerror = () => finish(null);
    probe.src = src;
  });

  imageSizeCache.set(src, promise);
  return promise;
}

async function prepareImageSizes(items) {
  await Promise.all(items.map(async (item) => {
    const size = await loadImageSize(imageForPrompt(item));
    if (size) item.__imageSize = size;
  }));
}

function tagText(tags) {
  return Array.isArray(tags) ? tags.slice(0, 3).join(" ") : "";
}

function cardSearchText(item) {
  return [
    item.title,
    item.description,
    item.content,
    item.categoryDisplayName,
    item.category,
    ...(item.tags || [])
  ].join(" ");
}

function categoryForItem(item) {
  return item.categoryDisplayName || item.category || "提示词";
}

function currentPool() {
  if (currentCategory === "liked") {
    return Object.values(likedItems).filter((item) => liked.has(String(item.id)));
  }

  const pool = indexReady ? indexItems : [...loadedItems.values()];
  if (currentCategory === "all") return pool;
  return pool.filter((item) => categoryForItem(item) === currentCategory);
}

function matchesCategory(card) {
  if (currentCategory === "all") return true;
  if (currentCategory === "liked") return liked.has(card.dataset.id);
  return card.dataset.category === currentCategory;
}

function applyCategoryFilter() {
  const cards = [...gallery.querySelectorAll(".prompt-card")];
  let visibleCount = 0;

  for (const card of cards) {
    const visible = matchesCategory(card);
    card.classList.toggle("is-hidden", !visible);
    if (visible) visibleCount += 1;
  }

  if (currentCategory === "liked" && visibleCount === 0) {
    setStatus("还没有喜欢的图片");
  } else if (visibleCount === 0 && !loading) {
    setStatus("这个分类暂时没有图片");
  } else if (visibleCount > 0 && statusEl.textContent !== "正在加载...") {
    setStatus(hasNext ? "" : "已经加载完全部结果");
  }
}

function renderCategoryFilters() {
  const options = [
    { id: "all", label: "全部", count: indexReady ? indexItems.length : loadedItems.size },
    ...[...categoryLabels].map((label) => ({ id: label, label, count: categoryCounts.get(label) || 0 })),
    { id: "liked", label: "我的喜欢", count: liked.size }
  ];

  categoryFilters.innerHTML = "";
  for (const option of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${option.label} ${option.count}`;
    button.dataset.category = option.id;
    button.className = [
      option.id === currentCategory ? "is-active" : "",
      option.id === "liked" ? "is-liked-filter" : ""
    ].filter(Boolean).join(" ");
    button.addEventListener("click", () => {
      currentCategory = option.id;
      renderCategoryFilters();
      renderCurrentCategory({ reset: true });
    });
    categoryFilters.append(button);
  }
}

async function activateLikedCategory({ scroll = true } = {}) {
  openApp();
  restoreState = null;
  restoreDone = true;
  sessionStorage.removeItem(returnStateKey);
  currentCategory = "liked";
  hasNext = true;
  renderCursor = 0;
  loadedIds.clear();
  gallery.innerHTML = "";
  renderCategoryFilters();

  if (!loading) {
    await renderCurrentCategory({ reset: true });
  } else {
    await renderLikedFallbackCards();
    applyCategoryFilter();
    setStatus(liked.size ? "" : "还没有喜欢的图片");
  }

  if (scroll) {
    requestAnimationFrame(() => {
      categoryFilters.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
}

likedSummary?.addEventListener("click", () => {
  activateLikedCategory();
});

openLikedLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    activateLikedCategory();
  });
});

function syncHeart(button, id) {
  const active = liked.has(String(id));
  button.classList.toggle("is-liked", active);
  button.setAttribute("aria-pressed", String(active));
  button.textContent = active ? "♥" : "♡";
}

function createCard(item) {
  const id = String(item.id);
  const card = document.createElement("article");
  card.className = "prompt-card";
  card.tabIndex = 0;
  card.dataset.id = id;
  card.dataset.search = cardSearchText(item);
  card.dataset.category = categoryForItem(item);

  const img = document.createElement("img");
  img.src = imageForPrompt(item);
  img.alt = item.title || "提示词图片";
  img.loading = "lazy";
  img.decoding = "async";
  img.addEventListener("error", () => refreshCardImage(id, img), { once: true });
  if (item.__imageSize?.width > 0 && item.__imageSize?.height > 0) {
    img.width = item.__imageSize.width;
    img.height = item.__imageSize.height;
  } else if (item.images?.[0]?.width > 0 && item.images?.[0]?.height > 0) {
    img.width = item.images[0].width;
    img.height = item.images[0].height;
  } else {
    img.width = 640;
    img.height = estimateImageHeight(item);
  }

  const top = document.createElement("div");
  top.className = "card-top";

  const category = document.createElement("span");
  category.textContent = categoryForItem(item);

  const heart = document.createElement("button");
  heart.type = "button";
  heart.className = "heart-button";
  heart.setAttribute("aria-label", "喜欢");
  syncHeart(heart, id);

  heart.addEventListener("click", (event) => {
    event.stopPropagation();
    if (liked.has(id)) {
      liked.delete(id);
      delete likedItems[id];
    } else {
      liked.add(id);
      likedItems[id] = item;
    }
    writeLiked(liked);
    writeLikedItems(likedItems);
    syncHeart(heart, id);
    updateLikedSummary();
    renderCategoryFilters();
    if (currentCategory === "liked") applyCategoryFilter();
  });

  top.append(category, heart);

  const bottom = document.createElement("div");
  bottom.className = "card-bottom";

  const title = document.createElement("h3");
  title.textContent = item.title || "未命名提示词";

  const tags = document.createElement("p");
  const selectedTags = (item.tags || []).slice(0, 3);
  if (selectedTags.length) {
    tags.textContent = selectedTags[0];
    for (const tag of selectedTags.slice(1)) {
      const span = document.createElement("span");
      span.textContent = tag;
      tags.append(" ", span);
    }
  } else {
    tags.textContent = tagText(item.tags) || item.description || "";
  }

  bottom.append(title, tags);
  card.append(img, top, bottom);

  card.addEventListener("click", (event) => {
    if (event.target.closest(".heart-button")) return;
    saveReturnState(id);
    sessionStorage.setItem(`prompt:${id}`, JSON.stringify(item));
    openPromptOverlay(id);
  });

  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter") card.click();
  });

  return card;
}

function estimateImageHeight(item) {
  const title = `${item.title || ""} ${item.description || ""}`;
  if (/9:16|竖屏|垂直/.test(title)) return 1138;
  if (/16:9|横版|宽屏/.test(title)) return 360;
  if (/4:5|海报|杂志/.test(title)) return 800;
  if (/3:4|人像|写真/.test(title)) return 853;
  return 720;
}

function setStatus(text) {
  statusEl.textContent = text;
  statusEl.classList.toggle("is-empty", !text);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function appendCard(card) {
  gallery.append(card);
}

function rememberItems(items) {
  for (const item of items) {
    loadedItems.set(String(item.id), item);
    categoryLabels.add(categoryForItem(item));
    if (liked.has(String(item.id)) && !likedItems[String(item.id)]) {
      likedItems[String(item.id)] = item;
    }
  }
  writeLikedItems(likedItems);
}

function rebuildCategoryIndex(items) {
  indexItems = items;
  categoryLabels.clear();
  categoryCounts.clear();

  for (const item of items) {
    const category = categoryForItem(item);
    categoryLabels.add(category);
    categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
  }
}

async function loadLocalPromptIndex() {
  if (localPromptIndexPromise) return localPromptIndexPromise;
  localPromptIndexPromise = fetch("/data/prompts-index.json", { cache: "force-cache" })
    .then(async (response) => {
      const json = await response.json();
      if (!response.ok || !json.success) throw new Error(json.error || "本地图库索引加载失败");
      return json.data || [];
    });
  return localPromptIndexPromise;
}

function itemMatchesSearch(item, search) {
  const query = normalize(search);
  if (!query) return true;
  return normalize([
    item.title,
    item.description,
    item.content,
    item.search_text,
    item.categoryDisplayName,
    item.category,
    ...(item.tags || [])
  ].join(" ")).includes(query);
}

async function buildFullIndex(search = "") {
  const runId = ++indexRunId;
  indexReady = false;
  indexSearch = search;
  indexItems = [];
  categoryLabels.clear();
  categoryCounts.clear();
  renderCategoryFilters();
  setStatus("正在整理全部分类...");

  const localItems = await loadLocalPromptIndex();
  if (runId !== indexRunId) throw new Error("索引任务已更新");
  const allItems = localItems.filter((item) => itemMatchesSearch(item, search));
  rememberItems(allItems);
  if (runId !== indexRunId) throw new Error("索引任务已更新");
  rebuildCategoryIndex(allItems);
  indexReady = true;
  renderCategoryFilters();
  return allItems;
}

function ensureIndex(search = currentSearch) {
  if (indexPromise && indexSearch === search) return indexPromise;
  indexPromise = buildFullIndex(search).catch((error) => {
    indexReady = false;
    if (error.message !== "索引任务已更新") setStatus(error.message || "分类整理失败");
    throw error;
  });
  return indexPromise;
}

async function renderCurrentCategory({ reset = false, append = false } = {}) {
  if (!indexReady && currentCategory !== "liked") return;
  if (loading || (!reset && !hasNext)) return;

  loading = true;
  try {
    const pool = currentPool();
    if (reset) {
      renderCursor = 0;
      loadedIds.clear();
      gallery.innerHTML = "";
    }

    const chunk = pool.slice(renderCursor, renderCursor + 40);
    renderCursor += chunk.length;
    await prepareImageSizes(chunk);
    rememberItems(chunk);

    for (const item of chunk) {
      const id = String(item.id);
      if (loadedIds.has(id)) continue;
      loadedIds.add(id);
      appendCard(createCard(item));
    }

    hasNext = renderCursor < pool.length;
    renderCategoryFilters();
    applyCategoryFilter();
    if (!pool.length) {
      setStatus(currentCategory === "liked" ? "还没有喜欢的图片" : "这个分类暂时没有图片");
    } else {
      setStatus(hasNext ? "" : "已经加载完全部结果");
    }
  } finally {
    loading = false;
    tryRestoreGalleryPosition();
  }
}

async function renderLikedFallbackCards() {
  if (currentCategory !== "liked") return;

  const likedOnlyItems = Object.values(likedItems).filter((item) => {
    const id = String(item.id);
    return liked.has(id) && !loadedIds.has(id);
  });

  if (!likedOnlyItems.length) return;

  await prepareImageSizes(likedOnlyItems);
  rememberItems(likedOnlyItems);
  for (const item of likedOnlyItems) {
    const id = String(item.id);
    loadedIds.add(id);
    appendCard(createCard(item));
  }
}

function pageCacheKey(pageNumber, search) {
  return `${pageNumber}::${search || ""}`;
}

async function fetchPromptPage(pageNumber, search, { prepareSizes = true } = {}) {
  const key = pageCacheKey(pageNumber, search);
  if (pageCache.has(key)) return pageCache.get(key);

  const limit = 40;
  const items = (await loadLocalPromptIndex()).filter((item) => itemMatchesSearch(item, search));
  const start = (pageNumber - 1) * limit;
  const json = {
    success: true,
    data: items.slice(start, start + limit),
    pagination: {
      page: pageNumber,
      limit,
      total: items.length,
      hasNext: start + limit < items.length,
      totalPages: Math.max(1, Math.ceil(items.length / limit))
    }
  };

  if (prepareSizes) await prepareImageSizes(json.data || []);
  pageCache.set(key, json);
  return json;
}

async function fetchIndexPage(pageNumber, search) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await fetchPromptPage(pageNumber, search, { prepareSizes: false });
    } catch (error) {
      lastError = error;
      await delay(500 + attempt * 800);
    }
  }
  throw lastError || new Error("分类分页加载失败");
}

async function prefetchNextPage(pageNumber, search) {
  const key = pageCacheKey(pageNumber, search);
  if (pageCache.has(key) || prefetchingKeys.has(key)) return;

  prefetchingKeys.add(key);
  try {
    await fetchPromptPage(pageNumber, search);
  } catch {
    pageCache.delete(key);
  } finally {
    prefetchingKeys.delete(key);
  }
}

async function loadPage({ reset = false } = {}) {
  if (loading || (!hasNext && !reset)) return;
  loading = true;

  if (reset) {
    page = 1;
    hasNext = true;
    loadedIds.clear();
    gallery.innerHTML = "";
  }

  setStatus("正在加载...");

  try {
    const params = new URLSearchParams({
      page: String(page),
      limit: "40",
      sortBy: "newest"
    });
    if (currentSearch) params.set("search", currentSearch);

    const response = await fetch(`/api/prompthub/prompts?${params}`, { cache: "no-store" });
    const json = await response.json();
    if (!response.ok || !json.success) throw new Error(json.error || "加载失败");

    const newItems = [];
    for (const item of json.data || []) {
      const id = String(item.id);
      if (loadedIds.has(id)) continue;
      loadedIds.add(id);
      newItems.push(item);
    }

    await prepareImageSizes(newItems);
    rememberItems(newItems);
    for (const item of newItems) {
      appendCard(createCard(item));
    }
    renderCategoryFilters();
    applyCategoryFilter();

    hasNext = Boolean(json.pagination?.hasNext);
    page += 1;
    setStatus(hasNext ? "" : "已经加载完全部结果");
  } catch (error) {
    setStatus(error.message);
  } finally {
    loading = false;
  }
}

async function loadPageCached({ reset = false } = {}) {
  if (loading || (!hasNext && !reset)) return;
  loading = true;

  if (reset) {
    page = 1;
    hasNext = true;
    loadedIds.clear();
    gallery.innerHTML = "";
  }

  setStatus("正在加载...");

  try {
    const json = await fetchPromptPage(page, currentSearch);
    const newItems = [];

    for (const item of json.data || []) {
      const id = String(item.id);
      if (loadedIds.has(id)) continue;
      loadedIds.add(id);
      newItems.push(item);
    }

    rememberItems(newItems);
    for (const item of newItems) {
      appendCard(createCard(item));
    }
    await renderLikedFallbackCards();
    renderCategoryFilters();
    applyCategoryFilter();

    hasNext = Boolean(json.pagination?.hasNext);
    page += 1;
    setStatus(hasNext ? "" : "已经加载完全部结果");
    if (hasNext) prefetchNextPage(page, currentSearch);
    applyCategoryFilter();
  } catch (error) {
    setStatus(error.message);
  } finally {
    loading = false;
    tryRestoreGalleryPosition();
  }
}

let searchTimer;
searchInput.addEventListener("input", () => {
  restoreState = null;
  restoreDone = true;
  sessionStorage.removeItem(returnStateKey);
  if (looksLikeConfigValue(searchInput.value.trim())) {
    searchInput.value = "";
    currentSearch = "";
    return;
  }
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    currentSearch = normalize(searchInput.value);
    currentCategory = "all";
    page = 1;
    hasNext = true;
    renderCursor = 0;
    loadedIds.clear();
    gallery.innerHTML = "";
    ensureIndex(currentSearch)
      .then(() => renderCurrentCategory({ reset: true }))
      .catch(() => {});
  }, 260);
});

const observer = new IntersectionObserver((entries) => {
  if (entries.some((entry) => entry.isIntersecting)) {
    if (indexReady) renderCurrentCategory({ append: true });
    else if (!indexPromise) loadPageCached();
  }
}, { rootMargin: "900px 0px" });

observer.observe(statusEl);
window.addEventListener("scroll", () => {
  const remaining = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
  if (remaining < 1200) {
    if (indexReady) renderCurrentCategory({ append: true });
    else if (!indexPromise) loadPageCached();
  }
}, { passive: true });

function clearAutofilledConfigSearch() {
  if (looksLikeConfigValue(searchInput.value.trim())) {
    searchInput.value = "";
    currentSearch = "";
    if (restoreState) {
      restoreState.search = "";
      restoreState.searchValue = "";
    }
  }
}

if (restoreState?.searchValue) {
  const restoredSearch = safeGallerySearch(restoreState.searchValue);
  searchInput.value = restoredSearch;
  currentSearch = normalize(restoredSearch);
} else if (restoreState?.search) {
  currentSearch = normalize(safeGallerySearch(restoreState.search));
} else {
  searchInput.value = "";
}

clearAutofilledConfigSearch();
setTimeout(clearAutofilledConfigSearch, 80);
setTimeout(clearAutofilledConfigSearch, 500);
setTimeout(clearAutofilledConfigSearch, 1500);
setTimeout(clearAutofilledConfigSearch, 3000);
window.addEventListener("pageshow", clearAutofilledConfigSearch);
searchInput.addEventListener("change", clearAutofilledConfigSearch);

if ("scrollRestoration" in history) {
  history.scrollRestoration = "manual";
}

updateLikedSummary();
renderCategoryFilters();
ensureIndex(currentSearch)
  .then(() => renderCurrentCategory({ reset: true }))
  .catch((error) => {
    if (error.message !== "索引任务已更新") loadPageCached({ reset: true });
  });
