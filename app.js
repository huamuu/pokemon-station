const STORAGE_FAVS = 'pkmn_station_favs_v1';
const STORAGE_SEEN = 'pkmn_station_seen_versions_v1';
const STORAGE_THEME = 'pkmn_station_theme_v1';

// 为无封面图的游戏自动匹配柔和梦幻渐变卡面
const COVER_GRADIENTS = [
  'linear-gradient(135deg, #7c5cff 0%, #c084fc 55%, #ff7aa8 100%)',
  'linear-gradient(135deg, #3b82f6 0%, #38bdf8 55%, #818cf8 100%)',
  'linear-gradient(135deg, #f43f5e 0%, #fb7185 55%, #fbbf24 100%)',
  'linear-gradient(135deg, #10b981 0%, #34d399 55%, #38bdf8 100%)',
  'linear-gradient(135deg, #8b5cf6 0%, #ec4899 60%, #f97316 100%)',
  'linear-gradient(135deg, #6366f1 0%, #a855f7 55%, #ec4899 100%)',
];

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

function hashGradient(id) {
  const s = String(id || 'pkmn');
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return COVER_GRADIENTS[h % COVER_GRADIENTS.length];
}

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
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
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
        $('hero-title').textContent = data.site.title;
      }
      if (data.site.subtitle) {
        $('site-subtitle').textContent = data.site.subtitle;
      }
      if (data.site.author) {
        $('footer-author').textContent = data.site.author;
      }
      const noticeBar = $('notice-bar');
      if (data.site.notice) {
        $('notice-text').textContent = data.site.notice;
        noticeBar.hidden = false;
      } else {
        noticeBar.hidden = true;
      }
    }

    state.games = Array.isArray(data.games) ? data.games : [];

    let changed = false;
    for (const g of state.games) {
      if (g.id && g.version && !(g.id in state.seenVersions)) {
        state.seenVersions[g.id] = g.version;
        changed = true;
      }
    }
    if (changed) saveSeen();

    updateStats();
    renderTags();
    renderGames();
    if (force) showToast('✨ 资源列表已刷新');
  } catch (err) {
    console.error(err);
    $('game-grid').innerHTML = '';
    $('empty-text').textContent = '加载 games.json 失败，请通过 GitHub Pages 或本地服务器访问。';
    $('empty-state').hidden = false;
  }
}

function updateStats() {
  const total = state.games.length;
  const favCount = state.games.filter((g) => state.favs.has(g.id)).length;
  const latest = state.games
    .map((g) => g.updatedAt)
    .filter(Boolean)
    .sort()
    .pop() || '-';

  $('stat-total').textContent = total;
  $('stat-fav').textContent = favCount;
  $('stat-latest').textContent = latest;
  $('count-all').textContent = total;
  $('count-fav').textContent = favCount;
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
      const hay = [
        g.title,
        g.subtitle,
        g.platform,
        g.description,
        g.authors?.original,
        g.authors?.translation,
        ...(g.tags || []),
      ]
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
  updateStats();
  const list = getFilteredGames();
  const grid = $('game-grid');
  const empty = $('empty-state');
  const resetBtn = $('btn-reset-filter');

  if (!list.length) {
    grid.innerHTML = '';
    const hasFilter = state.query.trim() || state.activeTag !== '全部' || state.activeTab === 'fav';
    $('empty-text').textContent = state.activeTab === 'fav' ? '还没有收藏任何游戏，点开喜欢的游戏收藏吧' : '没有找到匹配的游戏资源';
    resetBtn.hidden = !hasFilter;
    empty.hidden = false;
    return;
  }

  empty.hidden = true;
  grid.innerHTML = list
    .map((g) => {
      const updated = isUpdated(g);
      const fav = state.favs.has(g.id);
      const grad = hashGradient(g.id);
      const coverInner = g.cover
        ? `<img src="${escapeHtml(g.cover)}" alt="${escapeHtml(g.title)}" loading="lazy">`
        : `<span class="cover-title-text">${escapeHtml(g.title)}</span>`;

      return `
        <article class="card" data-id="${escapeHtml(g.id)}">
          <div class="card-cover" style="background: ${grad}">
            ${coverInner}
            ${fav ? '<span class="fav-dot">★ 收藏</span>' : ''}
            ${updated ? '<span class="update-badge">NEW 更新</span>' : ''}
            ${g.platform ? `<span class="platform-chip">${escapeHtml(g.platform)}</span>` : ''}
          </div>
          <div class="card-body">
            <div class="card-head">
              <h3 class="card-title">${escapeHtml(g.title)}</h3>
              ${g.version ? `<span class="version-pill">${escapeHtml(g.version)}</span>` : ''}
            </div>
            <p class="card-desc">${escapeHtml(g.description)}</p>
            <div class="card-tags">
              ${(g.tags || []).map((t) => `<span class="tag-pill"># ${escapeHtml(t)}</span>`).join('')}
            </div>
            <div class="card-footer">
              <span>更新于 ${escapeHtml(g.updatedAt || '-')}</span>
              <span class="card-cta">查看详情 →</span>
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

  $('detail-banner').style.background = hashGradient(game.id);
  $('detail-title').textContent = game.title || '';
  $('detail-subtitle').textContent = game.subtitle || '';
  $('detail-tags-top').innerHTML = (game.tags || [])
    .map((t) => `<span>${escapeHtml(t)}</span>`)
    .join('');
  $('detail-meta-strip').textContent = [game.platform, game.version, game.updatedAt].filter(Boolean).join(' · ');
  updateDetailFavBtn();

  const featuresHtml = (game.features || []).length
    ? `<div>
        <div class="section-title">✦ 游戏特色</div>
        <ul class="feature-list">${game.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
      </div>`
    : '';

  const linksHtml = (game.links || []).length
    ? `<div>
        <div class="section-title">✦ 网盘下载</div>
        <div class="link-list">
          ${game.links
            .map(
              (l, idx) => `
            <div class="link-row">
              <div>
                <strong>${escapeHtml(l.name || '网盘下载')}</strong>
                ${l.code ? `<span class="code-badge">提取码 ${escapeHtml(l.code)}</span>` : ''}
              </div>
              <button class="btn" data-link-idx="${idx}" type="button">
                ${l.code ? '复制提取码并前往' : '打开网盘'}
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
      <div class="section-title">✦ 游戏简介</div>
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
          showToast(`✨ 已复制提取码：${link.code}`);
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

  const searchInput = $('search-input');
  const clearBtn = $('btn-clear-search');
  searchInput.addEventListener('input', (e) => {
    state.query = e.target.value;
    clearBtn.hidden = !state.query;
    renderGames();
  });

  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    state.query = '';
    clearBtn.hidden = true;
    renderGames();
    searchInput.focus();
  });

  $('btn-reset-filter').addEventListener('click', () => {
    searchInput.value = '';
    state.query = '';
    clearBtn.hidden = true;
    state.activeTag = '全部';
    state.activeTab = 'all';
    document.querySelectorAll('.seg-btn').forEach((t) => t.classList.toggle('active', t.dataset.tab === 'all'));
    renderTags();
    renderGames();
  });

  document.querySelectorAll('.seg-btn').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach((t) => t.classList.remove('active'));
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
      showToast('★ 已加入收藏');
    }
    saveFavs();
    updateDetailFavBtn();
    renderGames();
  });

  $('modal-close').addEventListener('click', closeDetail);
  $('modal-backdrop').addEventListener('click', closeDetail);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('detail-modal').hidden) closeDetail();
    if (e.key === '/' && document.activeElement !== searchInput && $('detail-modal').hidden) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  loadGames();
});
