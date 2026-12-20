'use strict';

/* ========== 配置 ========== */
const REPO = 'huamuu/pokemon-station';
const BRANCH = 'main';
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
const STORAGE_VIEW = 'pkmn_station_view_v1';

const COVER_GRADIENTS = [
  'linear-gradient(135deg, #7c5cff 0%, #c084fc 55%, #ff7aa8 100%)',
  'linear-gradient(135deg, #3b82f6 0%, #38bdf8 55%, #818cf8 100%)',
  'linear-gradient(135deg, #f43f5e 0%, #fb7185 55%, #fbbf24 100%)',
  'linear-gradient(135deg, #10b981 0%, #34d399 55%, #38bdf8 100%)',
  'linear-gradient(135deg, #8b5cf6 0%, #ec4899 60%, #f97316 100%)',
];

const POKEBALL_SVG = `<svg class="cover-ball" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="#fff" stroke-width="8"/><path d="M6 50h30M64 50h30" stroke="#fff" stroke-width="8"/><circle cx="50" cy="50" r="13" fill="none" stroke="#fff" stroke-width="8"/></svg>`;

const DEFAULT_INSTALL = {
  gba: [
    '下载并解压资源包，得到 .gba 游戏文件（或补丁 + 原版 ROM）',
    '电脑推荐 mGBA；安卓推荐 My Boy! / Pizza Boy；iOS 推荐 Delta',
    '建议多用游戏内存档，避免只依赖模拟器即时存档',
  ],
  android: [
    '安卓设备安装 JoiPlay 及对应的 RPG Maker 插件',
    '解压游戏到手机存储，在 JoiPlay 中添加游戏并选择 Game.exe',
    '首次运行建议在 JoiPlay 设置中开启字体与虚拟按键',
  ],
  pc: [
    '解压到纯英文 / 数字路径（避免放在 C:\\Program Files 下）',
    '双击 Game.exe 运行；如缺运行库请安装 DirectX 与 VC++ 运行库',
    '更新新版本前请先备份存档文件',
  ],
};

/* ========== 状态 ========== */
const readJSON = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } };

const state = {
  games: [],
  onlyFav: false,
  category: '全部',
  status: '全部',
  tags: new Set(),
  query: '',
  sort: localStorage.getItem(STORAGE_SORT) || 'updated',
  view: localStorage.getItem(STORAGE_VIEW) || 'grid',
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

/* ========== 工具 ========== */
function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
function isAbs(u) { return /^(https?:)?\/\/|^data:/i.test(u); }
function assetUrl(rel, idx = state.sourceIndex) {
  if (!rel) return '';
  return isAbs(rel) ? rel : SOURCES[idx].base + rel.replace(/^\.?\//, '');
}
function imgTag(rel, alt) {
  return `<img src="${escapeHtml(assetUrl(rel))}" data-rel="${escapeHtml(rel)}" data-src-idx="${state.sourceIndex}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">`;
}
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.rel || isAbs(img.dataset.rel)) return;
  const next = Number(img.dataset.srcIdx || 0) + 1;
  if (next < SOURCES.length) {
    img.dataset.srcIdx = String(next);
    img.src = assetUrl(img.dataset.rel, next);
  } else {
    img.remove();
  }
}, true);

async function fetchJson(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.hidden = true; }, 2200);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {}
    ta.remove(); return ok;
  }
}

function inferCategory(g) {
  if (g.category) return g.category;
  const p = String(g.platform || '').toLowerCase();
  if (p.includes('gba')) return 'GBA改版';
  if (p.includes('nds')) return 'NDS改版';
  if (p.includes('安卓') || p.includes('joiplay')) return '安卓可玩';
  return 'PC同人';
}
function inferStatus(g) {
  if (g.status) return g.status;
  const tags = g.tags || [];
  if (tags.some((t) => /完结|完整/.test(t))) return '已完结';
  if (tags.some((t) => /连载|测试|beta/i.test(t))) return '连载中';
  return '已完结';
}
function isUpdated(g) {
  const seen = state.seenVersions[g.id];
  return Boolean(g.version && seen && seen !== g.version);
}
function statusBadge(st) {
  const done = st === '已完结';
  return `<span class="badge ${done ? 'badge-done' : 'badge-wip'}"><span class="status-dot ${done ? 'done' : 'wip'}"></span>${escapeHtml(st)}</span>`;
}

/* ========== 主题 & 视图 ========== */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  $('theme-icon').textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem(STORAGE_THEME, theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0d0f18' : '#7c5cff';
}
function initTheme() {
  const saved = localStorage.getItem(STORAGE_THEME);
  applyTheme(saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
}
function applyView(view) {
  state.view = view === 'list' ? 'list' : 'grid';
  localStorage.setItem(STORAGE_VIEW, state.view);
  $('game-grid').classList.toggle('list-view', state.view === 'list');
  document.querySelectorAll('.view-btn').forEach((b) => {
    const on = b.dataset.view === state.view;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

/* ========== 加载数据 ========== */
function renderSkeleton() {
  $('game-grid').innerHTML = Array.from({ length: 3 }, () => `
    <div class="card skeleton" aria-hidden="true">
      <div class="sk sk-cover"></div>
      <div class="card-body"><div class="sk sk-line" style="width:68%"></div><div class="sk sk-line"></div><div class="sk sk-line" style="width:45%"></div></div>
    </div>`).join('');
  $('empty-state').hidden = true;
}

async function loadGames(force = false) {
  $('btn-refresh').classList.add('spinning');
  if (!state.games.length) renderSkeleton();

  let data = null;
  for (let i = 0; i < SOURCES.length; i++) {
    try {
      data = await fetchJson(`${SOURCES[i].base}games.json${force || i === 0 ? `?t=${Date.now()}` : ''}`, FETCH_TIMEOUT);
      state.sourceIndex = i;
      break;
    } catch (err) {
      console.warn(`[数据源] ${SOURCES[i].name} 失败:`, err);
    }
  }
  $('btn-refresh').classList.remove('spinning');

  if (!data) {
    $('game-grid').innerHTML = '';
    $('featured-section').hidden = true;
    $('empty-text').textContent = '资源列表加载失败，请检查网络后点击右上角刷新。';
    $('btn-reset-filter').hidden = true;
    $('empty-state').hidden = false;
    return;
  }

  $('source-hint').textContent = `数据源：${SOURCES[state.sourceIndex].name}`;
  const site = data.site || {};
  if (site.title) { document.title = site.title; $('hero-title').textContent = site.title; }
  if (site.subtitle) $('site-subtitle').textContent = site.subtitle;
  if (site.author) { $('footer-author').textContent = site.author; $('site-title').textContent = site.author; }
  if (site.notice && localStorage.getItem(STORAGE_NOTICE) !== site.notice) {
    $('notice-text').textContent = site.notice;
    $('notice-wrap').hidden = false;
    $('notice-wrap').dataset.notice = site.notice;
  } else {
    $('notice-wrap').hidden = true;
  }

  state.games = (Array.isArray(data.games) ? data.games : [])
    .filter((g) => g && g.id)
    .map((g) => ({ ...g, _cat: inferCategory(g), _status: inferStatus(g) }));

  let changed = false;
  for (const g of state.games) {
    if (g.version && !(g.id in state.seenVersions)) { state.seenVersions[g.id] = g.version; changed = true; }
  }
  if (changed) localStorage.setItem(STORAGE_SEEN, JSON.stringify(state.seenVersions));

  renderAll();
  if (force) showToast(state.sourceIndex === 0 ? '✨ 资源列表已刷新' : `✨ 已通过 ${SOURCES[state.sourceIndex].name} 加载`);
  routeFromHash();
}

/* ========== 渲染 ========== */
function activeFilterCount() {
  return (state.onlyFav ? 1 : 0) + (state.category !== '全部' ? 1 : 0) + (state.status !== '全部' ? 1 : 0) + state.tags.size + (state.query.trim() ? 1 : 0);
}

function renderSidebar() {
  const total = state.games.length;
  const completed = state.games.filter((g) => g._status === '已完结').length;
  const latest = state.games.map((g) => g.updatedAt).filter(Boolean).sort().pop() || '-';
  $('stat-total').textContent = total;
  $('stat-completed').textContent = completed;
  $('stat-latest').textContent = latest.slice(5) || latest;
  $('count-fav').textContent = state.games.filter((g) => state.favs.has(g.id)).length;
  $('btn-fav-nav').classList.toggle('active', state.onlyFav);
  $('btn-fav-nav').setAttribute('aria-pressed', String(state.onlyFav));

  // 平台分类
  const cats = new Map([['全部', total]]);
  state.games.forEach((g) => cats.set(g._cat, (cats.get(g._cat) || 0) + 1));
  $('cat-list').innerHTML = [...cats.entries()].map(([name, cnt]) => `
    <button class="filter-item ${state.category === name ? 'active' : ''}" data-cat="${escapeHtml(name)}" type="button">
      <span class="filter-item-left">${escapeHtml(name)}</span>
      <span class="filter-count">${cnt}</span>
    </button>`).join('');

  // 完结进度
  const statuses = new Map([['全部', total]]);
  state.games.forEach((g) => statuses.set(g._status, (statuses.get(g._status) || 0) + 1));
  $('status-list').innerHTML = [...statuses.entries()].map(([name, cnt]) => `
    <button class="filter-item ${state.status === name ? 'active' : ''}" data-status="${escapeHtml(name)}" type="button">
      <span class="filter-item-left">${name !== '全部' ? `<span class="status-dot ${name === '已完结' ? 'done' : 'wip'}"></span>` : ''}${escapeHtml(name)}</span>
      <span class="filter-count">${cnt}</span>
    </button>`).join('');

  // 标签云（多选）
  const tagMap = new Map();
  state.games.forEach((g) => (g.tags || []).forEach((t) => tagMap.set(t, (tagMap.get(t) || 0) + 1)));
  $('tag-list').innerHTML = [...tagMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([t, c]) => `<button class="tag-chip ${state.tags.has(t) ? 'active' : ''}" data-tag="${escapeHtml(t)}" type="button"># ${escapeHtml(t)} · ${c}</button>`)
    .join('');

  const fc = activeFilterCount();
  $('btn-sidebar-reset').hidden = fc === 0;
  const mb = $('mobile-filter-badge');
  mb.textContent = fc;
  mb.hidden = fc === 0;
}

function renderActiveFilters() {
  const chips = [];
  if (state.onlyFav) chips.push(`<button class="af-chip" data-clear="fav" type="button">★ 我的收藏 ✕</button>`);
  if (state.category !== '全部') chips.push(`<button class="af-chip" data-clear="cat" type="button">分类：${escapeHtml(state.category)} ✕</button>`);
  if (state.status !== '全部') chips.push(`<button class="af-chip" data-clear="status" type="button">进度：${escapeHtml(state.status)} ✕</button>`);
  state.tags.forEach((t) => chips.push(`<button class="af-chip" data-clear-tag="${escapeHtml(t)}" type="button"># ${escapeHtml(t)} ✕</button>`));
  if (state.query.trim()) chips.push(`<button class="af-chip" data-clear="query" type="button">搜索：${escapeHtml(state.query.trim())} ✕</button>`);

  const bar = $('active-filters');
  if (!chips.length) { bar.hidden = true; bar.innerHTML = ''; return; }
  bar.innerHTML = `${chips.join('')}<button class="af-clear" data-clear="all" type="button">全部清空</button>`;
  bar.hidden = false;
}

function renderFeatured() {
  const sec = $('featured-section');
  if (activeFilterCount() > 0 || !state.games.length) { sec.hidden = true; return; }
  const g = state.games.find((x) => x.featured) || state.games[0];
  const media = g.cover
    ? imgTag(g.cover, g.title)
    : `${POKEBALL_SVG}<span class="cover-initial">${escapeHtml(coverInitial(g.title))}</span>`;

  sec.innerHTML = `
    <div class="featured-media" style="background:${hashGradient(g.id)}">
      ${media}
      <span class="featured-kicker">★ 本期精选推荐</span>
    </div>
    <div class="featured-body">
      <div class="featured-meta">
        ${statusBadge(g._status)}
        ${g.version ? `<span class="badge badge-ver">${escapeHtml(g.version)}</span>` : ''}
        ${g.size ? `<span class="badge badge-size">${escapeHtml(g.size)}</span>` : ''}
        <span class="muted">${escapeHtml(g.platform || '')}</span>
      </div>
      <h2>${escapeHtml(g.title)}</h2>
      <p>${escapeHtml(g.description || '')}</p>
      <div class="featured-actions">
        <button class="btn" type="button" data-open="${escapeHtml(g.id)}">查看详情与下载 →</button>
        <span class="muted">更新于 ${escapeHtml(g.updatedAt || '-')}</span>
      </div>
    </div>`;
  sec.dataset.id = g.id;
  sec.hidden = false;
}

function getFilteredGames() {
  const q = state.query.trim().toLowerCase();
  const list = state.games.filter((g) => {
    if (state.onlyFav && !state.favs.has(g.id)) return false;
    if (state.category !== '全部' && g._cat !== state.category) return false;
    if (state.status !== '全部' && g._status !== state.status) return false;
    for (const t of state.tags) { if (!(g.tags || []).includes(t)) return false; }
    if (!q) return true;
    return [g.title, g.subtitle, g.platform, g.base, g._cat, g._status, g.description, g.authors?.original, g.authors?.translation, ...(g.tags || [])]
      .join(' ').toLowerCase().includes(q);
  });
  const byName = (a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN');
  const byDate = (a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  if (state.sort === 'name') return list.sort(byName);
  if (state.sort === 'platform') return list.sort((a, b) => String(a._cat).localeCompare(String(b._cat), 'zh-CN') || byName(a, b));
  return list.sort((a, b) => (Number(isUpdated(b)) - Number(isUpdated(a))) || byDate(a, b));
}

function renderGames() {
  const list = getFilteredGames();
  $('grid-title').textContent = state.onlyFav ? '我的收藏' : (state.category !== '全部' ? state.category : '全部游戏');
  $('result-count').textContent = `共 ${list.length} 款`;

  const grid = $('game-grid');
  const empty = $('empty-state');
  if (!list.length) {
    grid.innerHTML = '';
    $('empty-text').textContent = state.onlyFav && activeFilterCount() === 1 ? '还没有收藏任何游戏，点击卡片左上角 ★ 即可收藏' : '没有找到符合条件的游戏资源';
    $('btn-reset-filter').hidden = activeFilterCount() === 0;
    empty.hidden = false;
    return;
  }

  empty.hidden = true;
  grid.innerHTML = list.map((g) => {
    const fav = state.favs.has(g.id);
    const cover = g.cover
      ? imgTag(g.cover, g.title)
      : `${POKEBALL_SVG}<span class="cover-initial" aria-hidden="true">${escapeHtml(coverInitial(g.title))}</span>`;
    return `
      <article class="card" tabindex="0" role="button" data-id="${escapeHtml(g.id)}" aria-label="查看 ${escapeHtml(g.title)} 详情">
        <div class="card-cover" style="background:${hashGradient(g.id)}">
          ${cover}
          <button class="card-fav-btn ${fav ? 'active' : ''}" type="button" data-fav="${escapeHtml(g.id)}" aria-label="${fav ? '取消收藏' : '收藏'}" title="${fav ? '取消收藏' : '加入收藏'}">${fav ? '★' : '☆'}</button>
          ${isUpdated(g) ? '<span class="update-badge">NEW 更新</span>' : ''}
          ${g.platform ? `<span class="platform-chip">${escapeHtml(g.platform)}</span>` : ''}
        </div>
        <div class="card-body">
          <div class="card-top-badges">
            ${statusBadge(g._status)}
            ${g.version ? `<span class="badge badge-ver">${escapeHtml(g.version)}</span>` : ''}
            ${g.size ? `<span class="badge badge-size">${escapeHtml(g.size)}</span>` : ''}
          </div>
          <h3 class="card-title">${escapeHtml(g.title)}</h3>
          <p class="card-desc">${escapeHtml(g.description || '')}</p>
          <div class="card-tags">${(g.tags || []).slice(0, 4).map((t) => `<span class="tag-pill"># ${escapeHtml(t)}</span>`).join('')}</div>
          <div class="card-footer">
            <span>${escapeHtml(g.updatedAt || '-')}</span>
            <span class="card-cta">查看详情 →</span>
          </div>
        </div>
      </article>`;
  }).join('');
}

function renderAll() {
  renderSidebar();
  renderActiveFilters();
  renderFeatured();
  renderGames();
}

/* ========== 详情页（双栏转化布局） ========== */
function installSteps(g) {
  if (Array.isArray(g.install) && g.install.length) return g.install;
  const p = String(g.platform || '').toLowerCase();
  if (p.includes('gba') || p.includes('模拟器')) return DEFAULT_INSTALL.gba;
  if (p.includes('安卓') || p.includes('joiplay')) return DEFAULT_INSTALL.android;
  return DEFAULT_INSTALL.pc;
}

function buildDetailBody(g) {
  const related = state.games.filter((x) => x.id !== g.id).slice(0, 3);

  const mainCol = `
    <div class="detail-main">
      ${(g.images || []).length ? `
        <div>
          <div class="section-title">✦ 游戏截图 <span class="muted">（点击放大预览）</span></div>
          <div class="gallery">
            ${g.images.map((src, i) => `<button type="button" data-shot="${i}" aria-label="查看第 ${i + 1} 张截图">${imgTag(src, `${g.title} 截图 ${i + 1}`)}</button>`).join('')}
          </div>
        </div>` : ''}
      <div>
        <div class="section-title">✦ 游戏简介</div>
        <p class="detail-desc">${escapeHtml(g.description || '暂无简介')}</p>
      </div>
      ${(g.features || []).length ? `
        <div>
          <div class="section-title">✦ 游戏特色</div>
          <ul class="feature-list">${g.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
        </div>` : ''}
      <div>
        <div class="section-title">✦ 安装与运行</div>
        <ol class="install-list">${installSteps(g).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
      </div>
      ${(g.changelog || []).length ? `
        <div class="changelog">
          <div class="section-title">✦ 更新日志</div>
          ${g.changelog.map((c, i) => `
            <details ${i === 0 ? 'open' : ''}>
              <summary><span>${escapeHtml(c.version || '')}</span><span class="muted">${escapeHtml(c.date || '')}</span></summary>
              <ul>${(c.items || []).map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>
            </details>`).join('')}
        </div>` : ''}
      ${(g.faq || []).length ? `
        <div class="changelog">
          <div class="section-title">✦ 常见问题</div>
          ${g.faq.map((f) => `<details><summary><span>${escapeHtml(f.q)}</span></summary><ul><li>${escapeHtml(f.a)}</li></ul></details>`).join('')}
        </div>` : ''}
    </div>`;

  const sideCol = `
    <aside class="detail-side">
      <div class="side-box">
        <div class="side-box-title">✦ 网盘资源下载</div>
        <div class="link-list">
          ${(g.links || []).length ? g.links.map((l, i) => `
            <div class="link-card">
              <div class="link-card-head">
                <strong>${escapeHtml(l.name || '网盘下载')}</strong>
                ${l.code ? `<span class="code-badge">${escapeHtml(l.code)}</span>` : '<span class="muted">无提取码</span>'}
              </div>
              <button class="btn btn-block" type="button" data-link="${i}">${l.code ? '复制提取码并前往' : '直接打开网盘'}</button>
            </div>`).join('') : '<p class="muted">暂无下载链接</p>'}
        </div>
      </div>

      <div class="side-box">
        <div class="side-box-title">✦ 参数与规格</div>
        <div class="spec-list">
          <div class="spec-row"><span>当前版本</span><strong>${escapeHtml(g.version || '-')}</strong></div>
          <div class="spec-row"><span>完结进度</span><strong>${escapeHtml(g._status)}</strong></div>
          <div class="spec-row"><span>运行平台</span><strong>${escapeHtml(g.platform || '-')}</strong></div>
          ${g.base ? `<div class="spec-row"><span>引擎 / 底版</span><strong>${escapeHtml(g.base)}</strong></div>` : ''}
          ${g.size ? `<div class="spec-row"><span>资源体积</span><strong>${escapeHtml(g.size)}</strong></div>` : ''}
          <div class="spec-row"><span>更新日期</span><strong>${escapeHtml(g.updatedAt || '-')}</strong></div>
          <div class="spec-row"><span>作者 / 汉化</span><strong>${escapeHtml([g.authors?.original, g.authors?.translation].filter(Boolean).join(' / ') || '-')}</strong></div>
        </div>
      </div>
    </aside>`;

  const relatedHtml = related.length ? `
    <div class="related-wrap">
      <div class="section-title">✦ 更多游戏推荐</div>
      <div class="related-grid">
        ${related.map((r) => `
          <button class="related-item" type="button" data-open="${escapeHtml(r.id)}">
            <span class="related-thumb" style="background:${hashGradient(r.id)}">${r.cover ? imgTag(r.cover, r.title) : escapeHtml(coverInitial(r.title))}</span>
            <span style="min-width:0"><strong>${escapeHtml(r.title)}</strong><span>${escapeHtml([r._cat, r.version].filter(Boolean).join(' · '))}</span></span>
          </button>`).join('')}
      </div>
    </div>` : '';

  return `<div class="detail-layout">${mainCol}${sideCol}</div>${relatedHtml}`;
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
    renderAll();
  }

  $('detail-banner').style.background = hashGradient(g.id);
  $('detail-title').textContent = g.title || '';
  $('detail-subtitle').textContent = g.subtitle || '';
  $('detail-badges').innerHTML = [g._cat, g._status, ...(g.tags || [])].map((t) => `<span>${escapeHtml(t)}</span>`).join('');
  $('detail-body').innerHTML = buildDetailBody(g);
  $('detail-body').scrollTop = 0;
  updateDetailFavBtn();

  document.title = `${g.title} · ${$('hero-title').textContent}`;
  $('detail-modal').hidden = false;
  document.body.classList.add('modal-open');
  $('detail-modal').querySelector('.modal-panel').focus({ preventScroll: true });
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
    history.back();
  } else {
    history.replaceState(null, '', location.pathname + location.search);
    hideDetail();
  }
}

function routeFromHash() {
  const m = location.hash.match(/^#\/game\/(.+)$/);
  const id = m ? decodeURIComponent(m[1]) : null;
  if (id && state.games.some((g) => g.id === id)) openDetail(id, { push: false });
  else hideDetail();
}

function toggleFav(id) {
  if (!id) return;
  if (state.favs.has(id)) { state.favs.delete(id); showToast('已取消收藏'); }
  else { state.favs.add(id); showToast('★ 已加入收藏'); }
  localStorage.setItem(STORAGE_FAVS, JSON.stringify([...state.favs]));
  updateDetailFavBtn();
  renderAll();
}
function updateDetailFavBtn() {
  const btn = $('detail-fav-btn');
  const fav = state.favs.has(state.currentGameId);
  btn.textContent = fav ? '★ 已收藏' : '☆ 收藏';
  btn.classList.toggle('active', fav);
}

/* ========== 截图大图 ========== */
function openLightbox(images, idx) { state.lb = { images, idx }; $('lightbox').hidden = false; showLb(); }
function showLb() {
  const { images, idx } = state.lb;
  const img = $('lb-img');
  img.dataset.rel = images[idx]; img.dataset.srcIdx = String(state.sourceIndex);
  img.src = assetUrl(images[idx]);
  $('lb-counter').textContent = `${idx + 1} / ${images.length}`;
  $('lb-prev').hidden = $('lb-next').hidden = images.length <= 1;
}
function stepLb(d) { const n = state.lb.images.length; if (!n) return; state.lb.idx = (state.lb.idx + d + n) % n; showLb(); }
function closeLightbox() { $('lightbox').hidden = true; }

/* ========== 抽屉 & 重置 ========== */
function setDrawer(open) {
  $('filter-sidebar').classList.toggle('open', open);
  $('drawer-backdrop').hidden = !open;
  document.body.classList.toggle('modal-open', open || Boolean(state.currentGameId));
}
function resetAllFilters() {
  state.onlyFav = false;
  state.category = '全部';
  state.status = '全部';
  state.tags.clear();
  state.query = '';
  $('search-input').value = '';
  $('btn-clear-search').hidden = true;
  $('kbd-hint').hidden = false;
  renderAll();
}

/* ========== 初始化事件 ========== */
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  applyView(state.view);

  const SORTS = [['updated', '最近更新'], ['name', '名称 A-Z'], ['platform', '按平台']];
  if (!SORTS.some(([k]) => k === state.sort)) state.sort = 'updated';
  const syncSort = () => { $('sort-label').textContent = SORTS.find(([k]) => k === state.sort)[1]; };
  syncSort();
  $('sort-btn').addEventListener('click', () => {
    const i = SORTS.findIndex(([k]) => k === state.sort);
    state.sort = SORTS[(i + 1) % SORTS.length][0];
    localStorage.setItem(STORAGE_SORT, state.sort);
    syncSort(); renderGames();
    showToast(`排序：${SORTS.find(([k]) => k === state.sort)[1]}`);
  });

  document.querySelectorAll('.view-btn').forEach((b) => b.addEventListener('click', () => applyView(b.dataset.view)));
  $('btn-theme').addEventListener('click', () => applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'));
  $('btn-refresh').addEventListener('click', () => loadGames(true));

  $('btn-random').addEventListener('click', () => {
    if (!state.games.length) return;
    const g = state.games[Math.floor(Math.random() * state.games.length)];
    openDetail(g.id);
    showToast(`🎲 随机推荐：${g.title}`);
  });

  $('btn-fav-nav').addEventListener('click', () => { state.onlyFav = !state.onlyFav; renderAll(); });

  $('notice-close').addEventListener('click', () => {
    localStorage.setItem(STORAGE_NOTICE, $('notice-wrap').dataset.notice || '');
    $('notice-wrap').hidden = true;
  });

  // 搜索
  const input = $('search-input');
  let timer = null;
  input.addEventListener('input', () => {
    $('btn-clear-search').hidden = !input.value;
    $('kbd-hint').hidden = Boolean(input.value);
    clearTimeout(timer);
    timer = setTimeout(() => { state.query = input.value; renderAll(); }, 100);
  });
  $('btn-clear-search').addEventListener('click', (e) => {
    e.preventDefault(); input.value = ''; state.query = '';
    $('btn-clear-search').hidden = true; $('kbd-hint').hidden = false;
    renderAll(); input.focus();
  });

  // 左侧筛选委托
  $('filter-sidebar').addEventListener('click', (e) => {
    const cat = e.target.closest('[data-cat]');
    if (cat) { state.category = cat.dataset.cat; renderAll(); return; }
    const st = e.target.closest('[data-status]');
    if (st) { state.status = st.dataset.status; renderAll(); return; }
    const tg = e.target.closest('[data-tag]');
    if (tg) {
      const t = tg.dataset.tag;
      state.tags.has(t) ? state.tags.delete(t) : state.tags.add(t);
      renderAll();
    }
  });
  $('btn-sidebar-reset').addEventListener('click', resetAllFilters);
  $('btn-reset-filter').addEventListener('click', resetAllFilters);

  // 已选胶囊清空
  $('active-filters').addEventListener('click', (e) => {
    const c = e.target.closest('[data-clear]');
    if (c) {
      const k = c.dataset.clear;
      if (k === 'all') resetAllFilters();
      else if (k === 'fav') { state.onlyFav = false; renderAll(); }
      else if (k === 'cat') { state.category = '全部'; renderAll(); }
      else if (k === 'status') { state.status = '全部'; renderAll(); }
      else if (k === 'query') { input.value = ''; state.query = ''; $('btn-clear-search').hidden = true; $('kbd-hint').hidden = false; renderAll(); }
      return;
    }
    const ct = e.target.closest('[data-clear-tag]');
    if (ct) { state.tags.delete(ct.dataset.clearTag); renderAll(); }
  });

  // 移动端抽屉
  $('btn-open-drawer').addEventListener('click', () => setDrawer(true));
  $('btn-close-drawer').addEventListener('click', () => setDrawer(false));
  $('drawer-backdrop').addEventListener('click', () => setDrawer(false));

  // 主区域卡片与精选点击
  document.querySelector('.main-col').addEventListener('click', (e) => {
    const favBtn = e.target.closest('[data-fav]');
    if (favBtn) { e.stopPropagation(); toggleFav(favBtn.dataset.fav); return; }
    const openBtn = e.target.closest('[data-open]');
    if (openBtn) { openDetail(openBtn.dataset.open); return; }
    const card = e.target.closest('.card[data-id], .featured-card[data-id]');
    if (card) openDetail(card.dataset.id);
  });
  document.querySelector('.main-col').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.card[data-id]');
    if (card && e.target === card) { e.preventDefault(); openDetail(card.dataset.id); }
  });

  // 详情弹窗内交互
  $('detail-body').addEventListener('click', async (e) => {
    const rel = e.target.closest('[data-open]');
    if (rel) { openDetail(rel.dataset.open); return; }
    const g = state.games.find((x) => x.id === state.currentGameId);
    if (!g) return;
    const shot = e.target.closest('[data-shot]');
    if (shot) { openLightbox(g.images, Number(shot.dataset.shot)); return; }
    const linkBtn = e.target.closest('[data-link]');
    if (linkBtn) {
      const l = g.links[Number(linkBtn.dataset.link)];
      if (!l) return;
      if (l.code) showToast((await copyText(l.code)) ? `✨ 已复制提取码：${l.code}` : `提取码：${l.code}`);
      if (l.url) window.open(l.url, '_blank', 'noopener');
    }
  });

  $('detail-fav-btn').addEventListener('click', () => toggleFav(state.currentGameId));
  $('detail-share-btn').addEventListener('click', async () => {
    const g = state.games.find((x) => x.id === state.currentGameId);
    if (!g) return;
    const url = `${location.origin}${location.pathname}#/game/${encodeURIComponent(g.id)}`;
    showToast((await copyText(url)) ? '🔗 分享链接已复制' : url);
  });
  $('modal-close').addEventListener('click', closeDetail);
  $('modal-backdrop').addEventListener('click', closeDetail);

  $('lb-close').addEventListener('click', closeLightbox);
  $('lb-prev').addEventListener('click', () => stepLb(-1));
  $('lb-next').addEventListener('click', () => stepLb(1));
  $('lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox') closeLightbox(); });

  window.addEventListener('popstate', () => { state.pushedHistory = false; routeFromHash(); });

  document.addEventListener('keydown', (e) => {
    if (!$('lightbox').hidden) {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') stepLb(-1);
      if (e.key === 'ArrowRight') stepLb(1);
      return;
    }
    if (!$('detail-modal').hidden) {
      if (e.key === 'Escape') closeDetail();
      return;
    }
    if ((e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
      e.preventDefault(); input.focus();
    }
  });

  loadGames();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
});
