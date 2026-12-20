const STORAGE_FAVS = 'pkmn_station_favs_v1';
const STORAGE_SEEN = 'pkmn_station_seen_versions_v1';
const STORAGE_THEME = 'pkmn_station_theme_v1';

const state = {
  games: [],
  activeTab: 'all',
  activeTag: '全部',
  query: '',
  favs: new Set(JSON.parse(localStorage.getItem(STORAGE_FAVS) || '[]')),
  seenVersions: JSON.parse(localStorage.getItem(STORAGE_SEEN) || '{}'),
  currentGameId: null,
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.hidden = true;
  }, 2200);
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_THEME);
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  $('theme-icon').textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem(STORAGE_THEME, theme);
}

function saveFavs() {
  localStorage.setItem(STORAGE_FAVS, JSON.stringify([...state.favs]));
}

function saveSeen() {
  localStorage.setItem(STORAGE_SEEN, JSON.stringify(state.seenVersions));
}

function isUpdated(game) {
  if (!game.version) return false;
  const seen = state.seenVersions[game.id];
  return Boolean(seen && seen !== game.version);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadGames(force = false) {
  try {
    const url = force ? `games.json?t=${Date.now()}` : 'games.json';
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (data.site) {
      if (data.site.title) {
        document.title = data.site.title;
        $('site-title').textContent = data.site.title;
      }
      if (data.site.subtitle) {
        $('site-subtitle').textContent = data.site.subtitle;
      }
      const noticeBar = $('notice-bar');
      if (data.site.notice) {
        noticeBar.textContent = data.site.notice;
        noticeBar.hidden = false;
      } else {
        noticeBar.hidden = true;
      }
    }

    state.games = Array.isArray(data.games) ? data.games : [];

    // 首次访问记录当前版本，之后版本变更时自动亮起更新角标
    let changed = false;
    for (const g of state.games) {
      if (g.id && g.version && !(g.id in state.seenVersions)) {
        state.seenVersions[g.id] = g.version;
        changed = true;
      }
    }
    if (changed) saveSeen();

    renderTags();
    renderGames();
    if (force) showToast('资源列表已刷新');
  } catch (err) {
    console.error(err);
    $('game-grid').innerHTML = '';
    $('empty-text').textContent = '加载 games.json 失败，请检查文件是否存在或通过本地服务器/GitHub Pages 访问。';
    $('empty-state').hidden = false;
  }
}

function renderTags() {
  const tagSet = new Set(['全部']);
  state.games.forEach((g) => (g.tags || []).forEach((t) => tagSet.add(t)));
  const bar = $('tag-bar');
  bar.innerHTML = [...tagSet]
    .map(
      (tag) =>
        `<button class="chip ${state.activeTag === tag ? 'active' : ''}" data-tag="${escapeHtml(tag)}" type="button">${escapeHtml(tag)}</button>`
    )
    .join('');

  bar.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTag = btn.dataset.tag;
      renderTags();
      renderGames();
    });
  });
}

function getFilteredGames() {
  const q = state.query.trim().toLowerCase();
  return state.games
    .filter((g) => {
      if (state.activeTab === 'fav' && !state.favs.has(g.id)) return false;
      if (state.activeTag !== '全部' && !(g.tags || []).includes(state.activeTag)) return false;
      if (!q) return true;
      const hay = [g.title, g.subtitle, g.platform, g.description, ...(g.tags || [])]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => {
      const ua = isUpdated(a) ? 1 : 0;
      const ub = isUpdated(b) ? 1 : 0;
      if (ua !== ub) return ub - ua;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
}

function renderGames() {
  $('count-all').textContent = state.games.length;
  $('count-fav').textContent = state.games.filter((g) => state.favs.has(g.id)).length;

  const list = getFilteredGames();
  const grid = $('game-grid');
  const empty = $('empty-state');

  if (!list.length) {
    grid.innerHTML = '';
    $('empty-text').textContent = state.activeTab === 'fav' ? '还没有收藏任何游戏哦' : '暂无匹配的游戏资源';
    empty.hidden = false;
    return;
  }

  empty.hidden = true;
  grid.innerHTML = list
    .map((g) => {
      const updated = isUpdated(g);
      const fav = state.favs.has(g.id);
      const coverHtml = g.cover
        ? `<img src="${escapeHtml(g.cover)}" alt="${escapeHtml(g.title)}" loading="lazy">`
        : `<span>${escapeHtml(g.title)}</span>`;

      return `
        <article class="card" data-id="${escapeHtml(g.id)}">
          <div class="card-cover">
            ${coverHtml}
            ${fav ? '<span class="fav-dot">★ 已收藏</span>' : ''}
            ${updated ? '<span class="update-badge">有更新</span>' : ''}
          </div>
          <div class="card-body">
            <h3 class="card-title">${escapeHtml(g.title)}</h3>
            <div class="card-meta">
              ${g.version ? `<span>版本 ${escapeHtml(g.version)}</span>` : ''}
              ${g.platform ? `<span>· ${escapeHtml(g.platform)}</span>` : ''}
              ${g.updatedAt ? `<span>· ${escapeHtml(g.updatedAt)}</span>` : ''}
            </div>
            <p class="card-desc">${escapeHtml(g.description)}</p>
            <div class="card-tags">
              ${(g.tags || []).map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('.card').forEach((card) => {
    card.addEventListener('click', () => openDetail(card.dataset.id));
  });
}

function openDetail(id) {
  const game = state.games.find((g) => g.id === id);
  if (!game) return;

  state.currentGameId = id;
  if (game.version && state.seenVersions[id] !== game.version) {
    state.seenVersions[id] = game.version;
    saveSeen();
    renderGames();
  }

  $('detail-title').textContent = game.title || '';
  $('detail-subtitle').textContent = game.subtitle || '';
  updateDetailFavBtn();

  const featuresHtml = (game.features || []).length
    ? `<div>
        <div class="section-title">游戏特色</div>
        <ul class="feature-list">${game.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
      </div>`
    : '';

  const linksHtml = (game.links || []).length
    ? `<div>
        <div class="section-title">资源下载</div>
        <div class="link-list">
          ${game.links
            .map(
              (l, idx) => `
            <div class="link-row">
              <div>
                <strong>${escapeHtml(l.name || '网盘下载')}</strong>
                ${l.code ? `<span class="muted"> · 提取码：<code>${escapeHtml(l.code)}</code></span>` : ''}
              </div>
              <button class="btn" data-link-idx="${idx}" type="button">
                ${l.code ? '复制提取码并打开' : '打开链接'}
              </button>
            </div>`
            )
            .join('')}
        </div>
      </div>`
    : '';

  $('detail-body').innerHTML = `
    <div class="info-grid">
      <div class="info-item"><span>当前版本</span><strong>${escapeHtml(game.version || '-')}</strong></div>
      <div class="info-item"><span>运行平台</span><strong>${escapeHtml(game.platform || '-')}</strong></div>
      <div class="info-item"><span>更新日期</span><strong>${escapeHtml(game.updatedAt || '-')}</strong></div>
      <div class="info-item"><span>作者 / 汉化</span><strong>${escapeHtml(
        [game.authors?.original, game.authors?.translation].filter(Boolean).join(' / ') || '-'
      )}</strong></div>
    </div>
    <div>
      <div class="section-title">游戏简介</div>
      <p>${escapeHtml(game.description || '暂无简介')}</p>
    </div>
    ${featuresHtml}
    ${linksHtml}
  `;

  $('detail-body').querySelectorAll('[data-link-idx]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const link = game.links[Number(btn.dataset.linkIdx)];
      if (!link) return;
      if (link.code && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(link.code);
          showToast(`已复制提取码：${link.code}`);
        } catch {
          showToast(`提取码：${link.code}`);
        }
      }
      if (link.url) window.open(link.url, '_blank', 'noopener');
    });
  });

  const modal = $('detail-modal');
  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
}

function updateDetailFavBtn() {
  const btn = $('detail-fav-btn');
  const isFav = state.favs.has(state.currentGameId);
  btn.textContent = isFav ? '★ 已收藏' : '☆ 收藏';
  btn.classList.toggle('active', isFav);
}

function closeDetail() {
  const modal = $('detail-modal');
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
  state.currentGameId = null;
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();

  $('btn-theme').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  $('btn-refresh').addEventListener('click', () => loadGames(true));

  $('search-input').addEventListener('input', (e) => {
    state.query = e.target.value;
    renderGames();
  });

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      state.activeTab = tab.dataset.tab;
      renderGames();
    });
  });

  $('detail-fav-btn').addEventListener('click', () => {
    if (!state.currentGameId) return;
    if (state.favs.has(state.currentGameId)) {
      state.favs.delete(state.currentGameId);
      showToast('已取消收藏');
    } else {
      state.favs.add(state.currentGameId);
      showToast('已加入收藏');
    }
    saveFavs();
    updateDetailFavBtn();
    renderGames();
  });

  $('modal-close').addEventListener('click', closeDetail);
  $('modal-backdrop').addEventListener('click', closeDetail);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('detail-modal').hidden) closeDetail();
  });

  loadGames();
});
