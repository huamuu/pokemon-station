'use strict';

/* ========== 配置 ========== */
const REPO = 'huamuu/pokemon-station';
const BRANCH = 'main';
// 数据源按顺序尝试：GitHub Pages 失败时自动降级到国内可访问的 CDN 镜像
const SOURCES = [
  { name: 'GitHub Pages', base: '' },
  { name: 'jsDelivr', base: `https://cdn.jsdelivr.net/gh/${REPO}@${BRANCH}/` },
  { name: 'jsDelivr Fastly', base: `https://fastly.jsdelivr.net/gh/${REPO}@${BRANCH}/` },
  { name: 'GitHub Raw', base: `https://raw.githubusercontent.com/${REPO}/${BRANCH}/` },
];
const FETCH_TIMEOUT = 6000;

const STORAGE_FAVS = 'pkmn_station_favs_v1';
const STORAGE_SEEN = 'pkmn_station_seen_versions_v1';
const STORAGE_THEME = 'pkmn_station_theme_v1';
const STORAGE_NOTICE = 'pkmn_station_notice_dismissed_v1';
const STORAGE_SORT = 'pkmn_station_sort_v1';

const COVER_GRADIENTS = [
  'linear-gradient(135deg, #7c5cff 0%, #c084fc 55%, #ff7aa8 100%)',
  'linear-gradient(135deg, #3b82f6 0%, #38bdf8 55%, #818cf8 100%)',
  'linear-gradient(135deg, #f43f5e 0%, #fb7185 55%, #fbbf24 100%)',
  'linear-gradient(135deg, #10b981 0%, #34d399 55%, #38bdf8 100%)',
  'linear-gradient(135deg, #8b5cf6 0%, #ec4899 60%, #f97316 100%)',
  'linear-gradient(135deg, #6366f1 0%, #a855f7 55%, #ec4899 100%)',
];

const POKEBALL_SVG = `<svg class="cover-ball" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="#fff" stroke-width="8"/><path d="M6 50h30M64 50h30" stroke="#fff" stroke-width="8"/><circle cx="50" cy="50" r="13" fill="none" stroke="#fff" stroke-width="8"/></svg>`;

const DEFAULT_INSTALL = {
  gba: [
    '下载并解压资源包，得到 .gba 游戏文件（或 .ups / .bps 补丁 + 原版 ROM）',
    '电脑推荐 mGBA；安卓推荐 My Boy! / Pizza Boy；iOS 推荐 Delta',
    '如果是补丁文件，请使用 Rom Patcher JS 等工具打到对应的原版 ROM 上',
    '用模拟器打开游戏；建议多用游戏内存档，不要只依赖模拟器即时存档',
  ],
  android: [
    '安卓设备安装 JoiPlay 及对应的 RPG Maker 插件',
    '解压游戏到手机存储，在 JoiPlay 中添加游戏并选择 Game.exe',
    '首次运行建议在 JoiPlay 设置中开启字体与按键映射',
  ],
  pc: [
    '下载全部分卷后解压到纯英文 / 数字路径（避免放在 C:\\Program Files 下）',
    '双击 Game.exe（或启动器）运行；如出现乱码，请将系统区域设置为中文',
    '提示缺少运行库时，请安装 DirectX 与 VC++ 运行库',
    '更新新版本前请先备份存档（通常位于游戏目录或 %AppData% 下）',
  ],
};

/* ========== 状态 ========== */
const readJSON = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};

const state = {
  games: [],
  activeTab: 'all',
  activeTag: '全部',
  query: '',
  sort: localStorage.getItem(STORAGE_SORT) || 'updated',
  favs: new Set(readJSON(STORAGE_FAVS, [])),
  seenVersions: readJSON(STORAGE_SEEN, {}),
  sourceIndex: 0,
  currentGameId: null,
  pushedHistory: false,
  lastFocus: null,
  lb: { images: [], idx: 0 },
};

const $ = (id) => document.getElementById(id);
const mqMobile = window.matchMedia('(max-width: 640px)');

/* ========== 工具函数 ========== */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function hashGradient(id) {
  let h = 0;
  for (const ch of String(id || 'pkmn')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return COVER_GRADIENTS[h % COVER_GRADIENTS.length];
}

function coverInitial(title) {
  const t = String(title || '').replace(/^(宝可梦|口袋妖怪|pok[eé]mon)[\s：:·\-]*/i, '').trim();
  return Array.from(t)[0] || '★';
}

function isAbsolute(url) { return /^(https?:)?\/\/|^data:/i.test(url); }

function assetUrl(rel, sourceIndex = state.sourceIndex) {
  if (!rel) return '';
  if (isAbsolute(rel)) return rel;
  return SOURCES[sourceIndex].base + rel.replace(/^\.?\//, '');
}

// 图片 HTML：带 data-rel，加载失败时自动切换到下一个镜像
function imgTag(rel, alt, extra = '') {
  return `<img src="${escapeHtml(assetUrl(rel))}" data-rel="${escapeHtml(rel)}" data-src-idx="${state.sourceIndex}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" ${extra}>`;
}

document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.rel || isAbsolute(img.dataset.rel)) return;
  const next = Number(img.dataset.srcIdx || 0) + 1;
  if (next < SOURCES.length) {
    img.dataset.srcIdx = String(next);
    img.src = assetUrl(img.dataset.rel, next);
  } else {
    img.remove();
  }
}, true);

async function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.hidden = true; }, 2200);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

/* ========== 主题 ========== */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  $('theme-icon').textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem(STORAGE_THEME, theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0e101a' : '#7c5cff';
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_THEME);
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
}

/* ========== 数据加载 ========== */
function renderSkeleton() {
  $('game-grid').innerHTML = Array.from({ length: 3 }, () => `
    <div class="card skeleton" aria-hidden="true">
      <div class="sk sk-cover"></div>
      <div class="card-body">
        <div class="sk sk-line" style="width:70%"></div>
        <div class="sk sk-line" style="width:100%"></div>
        <div class="sk sk-line" style="width:45%"></div>
      </div>
    </div>`).join('');
  $('empty-state').hidden = true;
}

async function loadGames(force = false) {
  const refreshBtn = $('btn-refresh');
  refreshBtn.classList.add('spinning');
  if (!state.games.length) renderSkeleton();

  let data = null;
  let lastErr = null;
  for (let i = 0; i < SOURCES.length; i++) {
    const url = `${SOURCES[i].base}games.json${force || i === 0 ? `?t=${Date.now()}` : ''}`;
    try {
      data = await fetchWithTimeout(url, FETCH_TIMEOUT);
      state.sourceIndex = i;
      break;
    } catch (err) {
      lastErr = err;
      console.warn(`[数据源] ${SOURCES[i].name} 加载失败：`, err);
    }
  }
  refreshBtn.classList.remove('spinning');

  if (!data) {
    console.error(lastErr);
    $('game-grid').innerHTML = '';
    $('recent-section').hidden = true;
    $('empty-text').textContent = '资源列表加载失败：所有数据源均无法连接，请检查网络后点击右上角刷新。';
    $('btn-reset-filter').hidden = true;
    $('empty-state').hidden = false;
    return;
  }

  $('source-hint').textContent = `数据源：${SOURCES[state.sourceIndex].name}`;
  applySiteInfo(data.site || {});

  state.games = (Array.isArray(data.games) ? data.games : []).filter((g) => g && g.id);

  let changed = false;
  for (const g of state.games) {
    if (g.version && !(g.id in state.seenVersions)) {
      state.seenVersions[g.id] = g.version;
      changed = true;
    }
  }
  if (changed) localStorage.setItem(STORAGE_SEEN, JSON.stringify(state.seenVersions));

  renderAll();
  if (force) showToast(state.sourceIndex === 0 ? '✨ 资源列表已刷新' : `✨ 已通过 ${SOURCES[state.sourceIndex].name} 加载`);
  routeFromHash();
}

function applySiteInfo(site) {
  if (site.title) {
    document.title = site.title;
    $('hero-title').textContent = site.title;
  }
  if (site.subtitle) $('site-subtitle').textContent = site.subtitle;
  if (site.author) $('footer-author').textContent = site.author;

  const bar = $('notice-bar');
  if (site.notice && localStorage.getItem(STORAGE_NOTICE) !== site.notice) {
    $('notice-text').textContent = site.notice;
    bar.hidden = false;
    bar.dataset.notice = site.notice;
  } else {
    bar.hidden = true;
  }
}

/* ========== 渲染 ========== */
function isUpdated(g) {
  const seen = state.seenVersions[g.id];
  return Boolean(g.version && seen && seen !== g.version);
}

function renderAll() {
  renderStats();
  renderTags();
  renderRecent();
  renderGames();
}

function renderStats() {
  const total = state.games.length;
  const favCount = state.games.filter((g) => state.favs.has(g.id)).length;
  const latest = state.games.map((g) => g.updatedAt).filter(Boolean).sort().pop() || '-';
  $('stat-total').textContent = total;
  $('stat-fav').textContent = favCount;
  $('stat-latest').textContent = latest;
  $('count-all').textContent = total;
  $('count-fav').textContent = favCount;
}

function renderTags() {
  const counts = new Map();
  state.games.forEach((g) => (g.tags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const tags = ['全部', ...[...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a))];
  if (!tags.includes(state.activeTag)) state.activeTag = '全部';

  $('tag-bar').innerHTML = tags.map((tag) => `
    <button class="chip ${state.activeTag === tag ? 'active' : ''}" data-tag="${escapeHtml(tag)}" type="button" aria-pressed="${state.activeTag === tag}">
      ${escapeHtml(tag)}${tag !== '全部' ? `<span class="chip-count">${counts.get(tag)}</span>` : ''}
    </button>`).join('');
  updateTagFade();
}

function updateTagFade() {
  const bar = $('tag-bar');
  const wrap = bar.parentElement;
  wrap.classList.toggle('fade-left', bar.scrollLeft > 4);
  wrap.classList.toggle('fade-right', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 4);
}

function isFiltering() {
  return Boolean(state.query.trim()) || state.activeTag !== '全部' || state.activeTab !== 'all';
}

function renderRecent() {
  const section = $('recent-section');
  if (isFiltering() || state.games.length < 3) {
    section.hidden = true;
    return;
  }
  const recent = [...state.games]
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .slice(0, 3);

  $('recent-row').innerHTML = recent.map((g) => `
    <button class="recent-item" type="button" data-id="${escapeHtml(g.id)}">
      <span class="recent-thumb" style="background:${hashGradient(g.id)}">
        ${g.cover ? imgTag(g.cover, g.title) : escapeHtml(coverInitial(g.title))}
      </span>
      <span class="recent-info">
        <strong>${escapeHtml(g.title)}</strong>
        <span>${escapeHtml([g.version, g.updatedAt].filter(Boolean).join(' · '))}${isUpdated(g) ? ' · 有更新' : ''}</span>
      </span>
    </button>`).join('');
  section.hidden = false;
}

function getFilteredGames() {
  const q = state.query.trim().toLowerCase();
  const list = state.games.filter((g) => {
    if (state.activeTab === 'fav' && !state.favs.has(g.id)) return false;
    if (state.activeTag !== '全部' && !(g.tags || []).includes(state.activeTag)) return false;
    if (!q) return true;
    return [g.title, g.subtitle, g.platform, g.description, g.authors?.original, g.authors?.translation, ...(g.tags || [])]
      .join(' ').toLowerCase().includes(q);
  });

  const byName = (a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN');
  const byDate = (a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));

  if (state.sort === 'name') return list.sort(byName);
  if (state.sort === 'platform') {
    return list.sort((a, b) => String(a.platform || '').localeCompare(String(b.platform || ''), 'zh-CN') || byName(a, b));
  }
  return list.sort((a, b) => (Number(isUpdated(b)) - Number(isUpdated(a))) || byDate(a, b));
}

function renderGames() {
  renderStats();
  const list = getFilteredGames();
  const grid = $('game-grid');
  const empty = $('empty-state');

  let title = '✦ 全部游戏';
  if (state.activeTab === 'fav') title = '✦ 我的收藏';
  if (state.activeTag !== '全部') title = `✦ #${state.activeTag}`;
  if (state.query.trim()) title = `✦ 搜索「${state.query.trim()}」`;
  $('grid-title').textContent = title;
  $('result-count').textContent = `共 ${list.length} 款`;

  if (!list.length) {
    grid.innerHTML = '';
    $('empty-text').textContent = state.activeTab === 'fav' && !state.query && state.activeTag === '全部'
      ? '还没有收藏任何游戏，打开喜欢的游戏点「收藏」吧'
      : '没有找到匹配的游戏资源';
    $('btn-reset-filter').hidden = !isFiltering();
    empty.hidden = false;
    return;
  }

  empty.hidden = true;
  grid.innerHTML = list.map((g, i) => {
    const cover = g.cover
      ? imgTag(g.cover, g.title)
      : `${POKEBALL_SVG}<span class="cover-initial" aria-hidden="true">${escapeHtml(coverInitial(g.title))}</span>`;
    return `
      <article class="card" tabindex="0" role="button" data-id="${escapeHtml(g.id)}" style="animation-delay:${Math.min(i, 8) * 40}ms" aria-label="查看 ${escapeHtml(g.title)} 详情">
        <div class="card-cover" style="background:${hashGradient(g.id)}">
          ${cover}
          ${state.favs.has(g.id) ? '<span class="fav-dot">★ 收藏</span>' : ''}
          ${isUpdated(g) ? '<span class="update-badge">NEW 更新</span>' : ''}
          ${g.platform ? `<span class="platform-chip">${escapeHtml(g.platform)}</span>` : ''}
        </div>
        <div class="card-body">
          <div class="card-head">
            <h3 class="card-title">${escapeHtml(g.title)}</h3>
            ${g.version ? `<span class="version-pill">${escapeHtml(g.version)}</span>` : ''}
          </div>
          ${g.subtitle ? `<div class="card-subtitle">${escapeHtml(g.subtitle)}</div>` : ''}
          <p class="card-desc">${escapeHtml(g.description)}</p>
          <div class="card-tags">${(g.tags || []).map((t) => `<span class="tag-pill"># ${escapeHtml(t)}</span>`).join('')}</div>
          <div class="card-footer">
            <span>更新于 ${escapeHtml(g.updatedAt || '-')}</span>
            <span class="card-cta">查看详情 →</span>
          </div>
        </div>
      </article>`;
  }).join('');
}

/* ========== 详情页 ========== */
function installSteps(g) {
  if (Array.isArray(g.install) && g.install.length) return g.install;
  const p = String(g.platform || '').toLowerCase();
  if (p.includes('gba') || p.includes('nds') || p.includes('模拟器')) return DEFAULT_INSTALL.gba;
  if (p.includes('安卓') || p.includes('android') || p.includes('joiplay')) return DEFAULT_INSTALL.android;
  return DEFAULT_INSTALL.pc;
}

function buildDetailBody(g) {
  const parts = [];

  parts.push(`
    <div class="info-grid">
      <div class="info-item"><span>当前版本</span><strong>${escapeHtml(g.version || '-')}</strong></div>
      <div class="info-item"><span>运行平台</span><strong>${escapeHtml(g.platform || '-')}</strong></div>
      <div class="info-item"><span>更新日期</span><strong>${escapeHtml(g.updatedAt || '-')}</strong></div>
      <div class="info-item"><span>作者 / 汉化</span><strong>${escapeHtml([g.authors?.original, g.authors?.translation].filter(Boolean).join(' / ') || '-')}</strong></div>
    </div>`);

  if (Array.isArray(g.images) && g.images.length) {
    parts.push(`
      <div>
        <div class="section-title">✦ 游戏截图 <span class="muted">（${g.images.length} 张，点击放大）</span></div>
        <div class="gallery">
          ${g.images.map((src, i) => `<button type="button" data-shot="${i}" aria-label="查看第 ${i + 1} 张截图">${imgTag(src, `${g.title} 截图 ${i + 1}`)}</button>`).join('')}
        </div>
      </div>`);
  }

  parts.push(`
    <div>
      <div class="section-title">✦ 游戏简介</div>
      <p class="detail-desc">${escapeHtml(g.description || '暂无简介')}</p>
    </div>`);

  if (Array.isArray(g.features) && g.features.length) {
    parts.push(`
      <div>
        <div class="section-title">✦ 游戏特色</div>
        <ul class="feature-list">${g.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
      </div>`);
  }

  if (Array.isArray(g.links) && g.links.length) {
    parts.push(`
      <div>
        <div class="section-title">✦ 网盘下载</div>
        <div class="link-list">
          ${g.links.map((l, i) => `
            <div class="link-row">
              <div>
                <strong>${escapeHtml(l.name || '网盘下载')}</strong>
                ${l.code ? `<span class="code-badge">提取码 ${escapeHtml(l.code)}</span>` : ''}
              </div>
              <button class="btn" type="button" data-link="${i}">${l.code ? '复制提取码并前往' : '打开网盘'}</button>
            </div>`).join('')}
        </div>
      </div>`);
  }

  parts.push(`
    <div>
      <div class="section-title">✦ 安装与运行</div>
      <ol class="install-list">${installSteps(g).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
    </div>`);

  if (Array.isArray(g.changelog) && g.changelog.length) {
    parts.push(`
      <div class="changelog">
        <div class="section-title">✦ 更新日志</div>
        ${g.changelog.map((c, i) => `
          <details ${i === 0 ? 'open' : ''}>
            <summary><span>${escapeHtml(c.version || '')}</span><span class="muted">${escapeHtml(c.date || '')}</span></summary>
            <ul>${(c.items || []).map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>
          </details>`).join('')}
      </div>`);
  }

  if (Array.isArray(g.faq) && g.faq.length) {
    parts.push(`
      <div class="changelog">
        <div class="section-title">✦ 常见问题</div>
        ${g.faq.map((f) => `
          <details>
            <summary><span>${escapeHtml(f.q)}</span></summary>
            <ul><li>${escapeHtml(f.a)}</li></ul>
          </details>`).join('')}
      </div>`);
  }

  return parts.join('');
}

function openDetail(id, { push = true } = {}) {
  const g = state.games.find((x) => x.id === id);
  if (!g) return;

  if (!state.currentGameId) state.lastFocus = document.activeElement;
  state.currentGameId = id;

  const target = `#/game/${encodeURIComponent(id)}`;
  if (push && location.hash !== target) {
    history.pushState({ game: id }, '', target);
    state.pushedHistory = true;
  }

  if (g.version && state.seenVersions[id] !== g.version) {
    state.seenVersions[id] = g.version;
    localStorage.setItem(STORAGE_SEEN, JSON.stringify(state.seenVersions));
    renderRecent();
    renderGames();
  }

  $('detail-banner').style.background = hashGradient(g.id);
  $('detail-title').textContent = g.title || '';
  $('detail-subtitle').textContent = g.subtitle || '';
  $('detail-tags-top').innerHTML = (g.tags || []).map((t) => `<span>${escapeHtml(t)}</span>`).join('');
  $('detail-meta-strip').textContent = [g.platform, g.version, g.updatedAt].filter(Boolean).join(' · ');
  $('detail-body').innerHTML = buildDetailBody(g);
  $('detail-body').scrollTop = 0;
  updateFavBtn();

  document.title = `${g.title} · ${$('hero-title').textContent}`;
  const modal = $('detail-modal');
  modal.hidden = false;
  document.body.classList.add('modal-open');
  modal.querySelector('.modal-panel').focus({ preventScroll: true });
}

function hideDetail() {
  if (!state.currentGameId) return;
  $('detail-modal').hidden = true;
  document.body.classList.remove('modal-open');
  state.currentGameId = null;
  document.title = $('hero-title').textContent;
  closeLightbox();
  if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus({ preventScroll: true });
}

function closeDetail() {
  if (state.pushedHistory) {
    state.pushedHistory = false;
    history.back(); // 触发 popstate -> hideDetail
  } else {
    history.replaceState(null, '', location.pathname + location.search);
    hideDetail();
  }
}

function routeFromHash() {
  const m = location.hash.match(/^#\/game\/(.+)$/);
  const id = m ? decodeURIComponent(m[1]) : null;
  if (id && state.games.some((g) => g.id === id)) {
    openDetail(id, { push: false });
  } else {
    hideDetail();
  }
}

function updateFavBtn() {
  const btn = $('detail-fav-btn');
  const fav = state.favs.has(state.currentGameId);
  btn.textContent = fav ? '★ 已收藏' : '☆ 收藏';
  btn.classList.toggle('active', fav);
}

function toggleFav() {
  const id = state.currentGameId;
  if (!id) return;
  if (state.favs.has(id)) {
    state.favs.delete(id);
    showToast('已取消收藏');
  } else {
    state.favs.add(id);
    showToast('★ 已加入收藏');
  }
  localStorage.setItem(STORAGE_FAVS, JSON.stringify([...state.favs]));
  updateFavBtn();
  renderGames();
}

async function shareCurrent() {
  const g = state.games.find((x) => x.id === state.currentGameId);
  if (!g) return;
  const url = `${location.origin}${location.pathname}#/game/${encodeURIComponent(g.id)}`;
  if (navigator.share && mqMobile.matches) {
    try { await navigator.share({ title: g.title, text: g.subtitle || g.title, url }); return; } catch { /* 用户取消 */ }
  }
  showToast((await copyText(url)) ? '🔗 分享链接已复制' : url);
}

/* ========== 截图大图 ========== */
function openLightbox(images, idx) {
  state.lb = { images, idx };
  $('lightbox').hidden = false;
  showLightboxImage();
}

function showLightboxImage() {
  const { images, idx } = state.lb;
  const img = $('lb-img');
  img.dataset.rel = images[idx];
  img.dataset.srcIdx = String(state.sourceIndex);
  img.src = assetUrl(images[idx]);
  $('lb-counter').textContent = `${idx + 1} / ${images.length}`;
  const multi = images.length > 1;
  $('lb-prev').hidden = !multi;
  $('lb-next').hidden = !multi;
}

function stepLightbox(d) {
  const n = state.lb.images.length;
  if (!n) return;
  state.lb.idx = (state.lb.idx + d + n) % n;
  showLightboxImage();
}

function closeLightbox() { $('lightbox').hidden = true; }

/* ========== 事件绑定 ========== */
function trapFocus(e) {
  const panel = document.querySelector('.modal-panel');
  const nodes = [...panel.querySelectorAll('button, [href], input, select, summary, [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.hidden && el.offsetParent !== null);
  if (!nodes.length) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function setupPlaceholder() {
  $('search-input').placeholder = mqMobile.matches ? '搜索游戏 / 标签 / 作者' : '搜索游戏名称、平台、作者或标签';
}

function setupStickyShadow() {
  const controls = $('controls');
  let ticking = false;
  const update = () => {
    const navH = document.querySelector('.navbar').offsetHeight;
    controls.classList.toggle('stuck', controls.getBoundingClientRect().top <= navH + 0.5 && window.scrollY > 0);
    ticking = false;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
}

function resetFilters() {
  const input = $('search-input');
  input.value = '';
  state.query = '';
  state.activeTag = '全部';
  state.activeTab = 'all';
  $('btn-clear-search').hidden = true;
  $('kbd-hint').hidden = false;
  document.querySelectorAll('.seg-btn').forEach((b) => {
    const on = b.dataset.tab === 'all';
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  renderTags();
  renderRecent();
  renderGames();
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  setupPlaceholder();
  mqMobile.addEventListener?.('change', setupPlaceholder);
  setupStickyShadow();

  const SORTS = [['updated', '最近更新'], ['name', '名称 A-Z'], ['platform', '按平台']];
  if (!SORTS.some(([k]) => k === state.sort)) state.sort = 'updated';
  const syncSortLabel = () => { $('sort-label').textContent = SORTS.find(([k]) => k === state.sort)[1]; };
  syncSortLabel();
  $('sort-btn').addEventListener('click', () => {
    const i = SORTS.findIndex(([k]) => k === state.sort);
    state.sort = SORTS[(i + 1) % SORTS.length][0];
    localStorage.setItem(STORAGE_SORT, state.sort);
    syncSortLabel();
    renderGames();
    showToast(`排序：${SORTS.find(([k]) => k === state.sort)[1]}`);
  });

  $('btn-theme').addEventListener('click', () => {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });
  $('btn-refresh').addEventListener('click', () => loadGames(true));

  $('notice-close').addEventListener('click', () => {
    const bar = $('notice-bar');
    localStorage.setItem(STORAGE_NOTICE, bar.dataset.notice || '');
    bar.hidden = true;
  });

  const input = $('search-input');
  const clearBtn = $('btn-clear-search');
  let searchTimer = null;
  input.addEventListener('input', () => {
    clearBtn.hidden = !input.value;
    $('kbd-hint').hidden = Boolean(input.value);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = input.value;
      renderRecent();
      renderGames();
    }, 120);
  });
  clearBtn.addEventListener('click', (e) => {
    e.preventDefault();
    input.value = '';
    state.query = '';
    clearBtn.hidden = true;
    $('kbd-hint').hidden = false;
    renderRecent();
    renderGames();
    input.focus();
  });

  $('btn-reset-filter').addEventListener('click', resetFilters);

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', String(b === btn));
      });
      state.activeTab = btn.dataset.tab;
      renderRecent();
      renderGames();
    });
  });

  $('tag-bar').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.activeTag = chip.dataset.tag;
    renderTags();
    renderRecent();
    renderGames();
  });
  $('tag-bar').addEventListener('scroll', updateTagFade, { passive: true });
  window.addEventListener('resize', updateTagFade);

  // 卡片与推荐位：事件委托
  document.querySelector('.container').addEventListener('click', (e) => {
    const item = e.target.closest('.card[data-id], .recent-item[data-id]');
    if (item) openDetail(item.dataset.id);
  });
  document.querySelector('.container').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.card[data-id]');
    if (card && e.target === card) {
      e.preventDefault();
      openDetail(card.dataset.id);
    }
  });

  // 详情内交互：截图 / 下载链接
  $('detail-body').addEventListener('click', async (e) => {
    const g = state.games.find((x) => x.id === state.currentGameId);
    if (!g) return;
    const shot = e.target.closest('[data-shot]');
    if (shot) {
      openLightbox(g.images, Number(shot.dataset.shot));
      return;
    }
    const linkBtn = e.target.closest('[data-link]');
    if (linkBtn) {
      const link = g.links[Number(linkBtn.dataset.link)];
      if (!link) return;
      if (link.code) showToast((await copyText(link.code)) ? `✨ 已复制提取码：${link.code}` : `提取码：${link.code}`);
      if (link.url) window.open(link.url, '_blank', 'noopener');
    }
  });

  $('detail-fav-btn').addEventListener('click', toggleFav);
  $('detail-share-btn').addEventListener('click', shareCurrent);
  $('modal-close').addEventListener('click', closeDetail);
  $('modal-backdrop').addEventListener('click', closeDetail);

  $('lb-close').addEventListener('click', closeLightbox);
  $('lb-prev').addEventListener('click', () => stepLightbox(-1));
  $('lb-next').addEventListener('click', () => stepLightbox(1));
  $('lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox') closeLightbox(); });

  window.addEventListener('popstate', () => {
    state.pushedHistory = false;
    routeFromHash();
  });

  document.addEventListener('keydown', (e) => {
    const lbOpen = !$('lightbox').hidden;
    const modalOpen = !$('detail-modal').hidden;
    if (lbOpen) {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      if (e.key === 'ArrowRight') stepLightbox(1);
      return;
    }
    if (modalOpen) {
      if (e.key === 'Escape') closeDetail();
      if (e.key === 'Tab') trapFocus(e);
      return;
    }
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (e.key === '/' && !typing) {
      e.preventDefault();
      input.focus();
    }
  });

  loadGames();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service Worker 注册失败', err));
  }
});
