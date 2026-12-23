'use strict';

// Everything the sidebar shows lives in one Chrome bookmarks folder with this
// name. Its sub-folders are spaces; links sitting directly in it are favorites.
const ROOT_TITLE = 'Arc';

const state = {
  windowId: null,      // the window this panel belongs to
  rootId: null,        // bookmark id of the "Arc" folder
  activeSpaceId: null,
  collapsed: {},       // folderId -> true
  links: {},           // bookmarkId -> tabId it opened (or matched)
  splits: {},          // windowId -> partner windowId
  filter: '',
  editing: false,      // an inline rename is in progress
  pendingRename: null, // bookmark id to start renaming after next render
  themes: {},          // spaceId -> index into THEMES
  grain: {},           // spaceId -> grain strength, 0–2 (1 is the default)
  modes: {},           // spaceId -> 'light' | 'dark' (missing means follow the system)
  spaces: [],          // the spaces as of the last render, for menus
  tabNames: {},        // tabId -> name you gave it (lasts until Chrome quits)
  // animation bookkeeping
  seen: new Set(),     // row keys already shown (new ones animate in)
  firstRender: true,
  entering: new Map(), // row key -> time its enter animation started
  slide: null,         // 'next' | 'prev' requested by a space switch
  sliding: null,       // { dir, start } of the slide in progress
  justOpened: null,    // folder id that was just expanded
  poppedIcon: null,    // folder/space id whose icon just changed (plays a pop)
  pill: null,          // last position of the space-bar pill
};

const content = document.getElementById('content');
const search = document.getElementById('search');
const spacesEl = document.getElementById('spaces');

// Mesh gradient palettes. Each space gets one, chosen in the theme menu.
const THEMES = [
  { name: 'Lavender', c: ['#c9bcff', '#ffc8e6', '#b7d9ff', '#ead8ff'] },
  { name: 'Peach', c: ['#ffcfae', '#ffb3c4', '#ffe7a1', '#ffc4a3'] },
  { name: 'Mint', c: ['#a9ecd2', '#a6dcff', '#d6f5ab', '#9de3cf'] },
  { name: 'Ocean', c: ['#9fc2ff', '#8ad6fb', '#c1afff', '#a9e6ff'] },
  { name: 'Rose', c: ['#ffb1c6', '#f4c4ff', '#ffd4d4', '#e5b1ff'] },
  { name: 'Citrus', c: ['#ffe58a', '#ffbf8a', '#d9f59a', '#fff0b3'] },
  { name: 'Dusk', c: ['#b8a4ff', '#ff9ec7', '#7fb6ff', '#ffb98f'] },
  { name: 'Slate', c: ['#cfd6e4', '#b9c4da', '#e3e7f0', '#c3cde1'] },
  { name: 'Snowfall', c: ['#9dbbec', '#c3d3f5', '#86a8e2', '#b4c9f2'], snow: true },
];

// Keep in step with the .enter and .slide-* animation lengths in sidepanel.css.
const ENTER_MS = 360;
const SLIDE_MS = 340;

const themeIndex = (spaceId, position) => state.themes[spaceId] ?? position % THEMES.length;

let appliedTheme = null;
function applyTheme(theme) {
  if (appliedTheme === theme) return;
  appliedTheme = theme;
  theme.c.forEach((color, i) => document.documentElement.style.setProperty(`--c${i + 1}`, color));
  snow.set(!!theme.snow);
}

// Light or dark: each space can follow the system or pick one. The CSS keys
// off data-scheme on <html>, so the choice and the system setting are one switch.
const systemDark = matchMedia('(prefers-color-scheme: dark)');
let appliedMode = 'auto';
function applyMode(mode = 'auto') {
  appliedMode = mode;
  const dark = mode === 'dark' || (mode !== 'light' && systemDark.matches);
  document.documentElement.dataset.scheme = dark ? 'dark' : 'light';
}
systemDark.addEventListener('change', () => applyMode(appliedMode));
applyMode();

const applyGrain = (amount = 1) => document.documentElement.style.setProperty('--grain-amount', amount);

// A space's whole look: palette, light/dark and grain.
function applyLook(spaceId, themeIdx) {
  applyTheme(THEMES[themeIdx]);
  applyMode(state.modes[spaceId]);
  applyGrain(state.grain[spaceId]);
}

// ---------------------------------------------------------------- snowfall
// Flakes fall on a canvas behind the rows. Nearer flakes are bigger, brighter
// and faster; the pointer gently pushes them aside. The loop only runs while a
// snow palette is showing and the panel is visible.
const snow = (() => {
  const canvas = document.querySelector('.snow');
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const FADE_MS = 800; // keep in step with .snow's opacity transition
  let flakes = [];
  let w = 0;
  let h = 0;
  let on = false;
  let raf = 0;
  let last = 0;
  let clock = 0;
  let stopTimer = 0;
  let pointer = null;

  // One soft round sprite, scaled per flake: much cheaper than shadows.
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const sctx = sprite.getContext('2d');
  const glow = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.4, 'rgba(255,255,255,0.85)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  sctx.fillStyle = glow;
  sctx.fillRect(0, 0, 32, 32);

  function flake(anywhere) {
    const z = Math.random() ** 1.6; // mostly distant flakes, a few close ones
    return {
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -8 - Math.random() * 20,
      z,
      size: 3 + z * 8,
      fall: 12 + z * 38,
      alpha: 0.5 + z * 0.5,
      phase: Math.random() * Math.PI * 2,
      wobble: 0.5 + Math.random() * 0.9,
      push: 0,
    };
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round(Math.min(160, (w * h) / 2400));
    while (flakes.length < count) flakes.push(flake(true));
    flakes.length = count;
    if (on && !raf) draw();
  }

  function step(dt) {
    clock += dt;
    const wind = Math.sin(clock * 0.12) * 9 + Math.sin(clock * 0.47) * 3;
    for (const f of flakes) {
      f.phase += f.wobble * dt;
      if (pointer) {
        const dx = f.x - pointer.x;
        const dy = f.y - pointer.y;
        const d = Math.hypot(dx, dy);
        if (d < 70 && d > 0.1) {
          const force = (1 - d / 70) * 420 * (0.4 + f.z);
          f.push += (dx / d) * force * dt;
          f.y += Math.max(0, dy / d) * force * dt * 0.15;
        }
      }
      f.push *= Math.max(0, 1 - dt * 2.2);
      f.x += (wind * (0.4 + f.z) + Math.sin(f.phase) * 9 * (0.3 + f.z) + f.push) * dt;
      f.y += f.fall * dt;
      if (f.y > h + 8) Object.assign(f, flake(false));
      if (f.x < -8) f.x += w + 16;
      else if (f.x > w + 8) f.x -= w + 16;
    }
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes) {
      ctx.globalAlpha = f.alpha;
      ctx.drawImage(sprite, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    step(Math.min(0.05, (now - last) / 1000));
    last = now;
    draw();
    raf = requestAnimationFrame(frame);
  }

  // Run the loop when snowing, visible and motion is allowed; with reduced
  // motion the flakes are drawn once and stay still.
  function sync() {
    const run = on && !document.hidden && !reduced.matches;
    if (run && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (on && !raf) draw();
  }

  function set(next) {
    if (on === next) return;
    on = next;
    clearTimeout(stopTimer);
    canvas.classList.toggle('on', on);
    if (on) {
      if (!w) resize();
      sync();
    } else {
      // Keep the flakes moving while the canvas fades out.
      stopTimer = setTimeout(sync, FADE_MS);
    }
  }

  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  document.addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; });
  document.documentElement.addEventListener('pointerleave', () => { pointer = null; });

  return { set };
})();

// Play a row's exit animation, then do the real work.
async function leave(el, fn) {
  if (el && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.classList.add('leaving');
    await new Promise((r) => setTimeout(r, 170));
  }
  await fn();
}

// ---------------------------------------------------------------- helpers

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid != null && kid !== false) el.append(kid);
  }
  return el;
}

const ICONS = {
  x: ['M6 6l12 12', 'M18 6L6 18'],
  plus: ['M12 5v14', 'M5 12h14'],
  chevron: ['M9 6l6 6-6 6'],
  smile: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M8.5 14.5c1.8 2 5.2 2 7 0', 'M9 9.5h.01', 'M15 9.5h.01'],
  folder: ['M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z'],
  folderPlus: [
    'M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z',
    'M12 10.5v5',
    'M9.5 13h5',
  ],
  split: ['M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M12 5v14'],
  pencil: ['M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z'],
  trash: ['M4 7h16', 'M10 7V4.5h4V7', 'M6.5 7l1 12.5h9l1-12.5'],
  pin: ['M12 16v5', 'M9 3h6l-1 5 3.5 4.5h-11L10 8z'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  back: ['M15 6l-6 6 6 6'],
  left: ['M19 12H5', 'M11 6l-6 6 6 6'],
  right: ['M5 12h14', 'M13 6l6 6-6 6'],
  star: ['M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6L12 16.6l-5 2.6.9-5.6-4-3.9 5.6-.8z'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  copy: ['M9.5 8.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z', 'M5.5 15.5h-1v-11h11v1'],
  move: ['M4 12h11', 'M11 7.5l4.5 4.5-4.5 4.5', 'M20 5v14'],
  open: ['M14 4h6v6', 'M20 4l-8.5 8.5', 'M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10'],
  palette: [
    'M12 3a9 9 0 1 0 0 18c1.2 0 1.6-.8 1.6-1.6 0-1-.8-1.3-.8-2.2 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.3-4-7.7-9-7.7z',
    'M7.5 11.5h.01',
    'M10 7.5h.01',
    'M14.5 7.5h.01',
  ],
};

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function btn(iconName, title, onClick, extraClass = '') {
  return h(
    'button',
    {
      class: `act ${extraClass}`,
      title,
      'aria-label': title,
      draggable: 'false',
      onclick: (e) => {
        e.stopPropagation();
        onClick(e, e.currentTarget);
      },
    },
    ICONS[iconName] ? icon(iconName) : iconName,
  );
}

// A button that needs a second click within a couple of seconds to act.
function confirmBtn(iconName, title, onConfirm, extraClass = '') {
  return btn(
    iconName,
    title,
    (e, el) => {
      if (el.classList.contains('confirm')) {
        onConfirm();
        return;
      }
      el.classList.add('confirm');
      el.title = 'Click again to confirm';
      setTimeout(() => {
        el.classList.remove('confirm');
        el.title = title;
      }, 2500);
    },
    extraClass,
  );
}

function favicon(pageUrl) {
  const src = new URL(chrome.runtime.getURL('/_favicon/'));
  src.searchParams.set('pageUrl', pageUrl || '');
  src.searchParams.set('size', '32');
  return h('img', { class: 'fav', src: src.href, alt: '', draggable: 'false' });
}

function tabIcon(tab) {
  const u = tab.favIconUrl || '';
  if (u.startsWith('http') || u.startsWith('data:')) {
    return h('img', { class: 'fav', src: u, alt: '', draggable: 'false' });
  }
  return favicon(tab.url || tab.pendingUrl);
}

function normalize(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    return u.href.replace(/\/$/, '');
  } catch {
    return url || '';
  }
}

const isFolder = (node) => !node.url;

function walk(node, fn, path = []) {
  for (const child of node.children || []) {
    fn(child, path);
    if (isFolder(child)) walk(child, fn, [...path, child.title]);
  }
}

const tabUrl = (tab) => tab.url || tab.pendingUrl || '';
const tabTitle = (tab) => state.tabNames[tab.id] || tab.title || tabUrl(tab) || 'New Tab';

// A folder's icon is an emoji at the start of its bookmark name ("📺 Media"),
// so it travels with the bookmark: Chrome sync, other machines, exports.
const graphemes = new Intl.Segmenter();
const isEmoji = (s) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s);
function firstEmoji(text) {
  for (const { segment } of graphemes.segment(text || '')) if (isEmoji(segment)) return segment;
  return null;
}
function splitIcon(title = '') {
  const first = graphemes.segment(title)[Symbol.iterator]().next().value?.segment;
  if (first && isEmoji(first) && title[first.length] === ' ' && title.slice(first.length).trim()) {
    return { emoji: first, name: title.slice(first.length).trim() };
  }
  return { emoji: null, name: title };
}
const joinIcon = (emoji, name) => (emoji ? `${emoji} ${name || 'Untitled'}` : name);

// Rename a folder or space without losing its icon. Typing "🎮 Games" swaps
// the icon; a plain name keeps the current one.
function renameKeepingIcon(labelEl, id, emoji) {
  startRename(labelEl, (next) => next && chrome.bookmarks.update(id, { title: splitIcon(next).emoji ? next : joinIcon(emoji, next) }));
}

// A row's name. The inner span is what slides when a long name scrolls.
function label(text, renameId) {
  return h('span', { class: 'label', dataset: renameId ? { renameId } : null }, h('span', { class: 'txt' }, text));
}

// Hovering a row whose name doesn't fit scrolls the name back and forth, so
// the whole name can be read while the row's buttons stay visible.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function marqueeIn(e) {
  const row = e.currentTarget;
  // Wait a frame so the hover buttons have taken their space.
  requestAnimationFrame(() => {
    const el = row.querySelector(':scope > .label');
    if (!el || reducedMotion.matches || !row.matches(':hover')) return;
    const overflow = el.scrollWidth - el.clientWidth;
    if (overflow <= 2) return;
    const shift = overflow + 12;
    el.style.setProperty('--shift', `${-shift}px`);
    el.style.setProperty('--dur', `${(shift / 40 + 1.2).toFixed(2)}s`);
    el.classList.add('marquee');
  });
}
function marqueeOut(e) {
  e.currentTarget.querySelector(':scope > .label')?.classList.remove('marquee');
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, windowId: state.windowId });
  return tab;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------- persistence

async function setLink(bookmarkId, tabId) {
  for (const [bid, tid] of Object.entries(state.links)) {
    if (tid === tabId) delete state.links[bid];
  }
  state.links[bookmarkId] = tabId;
  await chrome.storage.session.set({ links: state.links });
}

function saveLocal() {
  chrome.storage.local.set({
    activeSpaceId: state.activeSpaceId,
    collapsed: state.collapsed,
    themes: state.themes,
    grain: state.grain,
    modes: state.modes,
  });
}

// Find the "Arc" folder (after an import there may be several; take the
// fullest one), or create an empty one under Other bookmarks.
async function resolveRoot() {
  const { rootId: storedId } = await chrome.storage.local.get('rootId');
  const candidates = (await chrome.bookmarks.search({ title: ROOT_TITLE })).filter(isFolder);
  if (storedId && !candidates.some((c) => c.id === storedId)) {
    try {
      candidates.push(...(await chrome.bookmarks.get(storedId)));
    } catch {
      /* stored folder was deleted */
    }
  }

  let best = null;
  let bestScore = -1;
  for (const c of candidates) {
    const kids = await chrome.bookmarks.getChildren(c.id);
    const score = kids.length + (c.id === storedId ? 0.5 : 0);
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }

  if (!best) {
    const [tree] = await chrome.bookmarks.getTree();
    const tops = tree.children || [];
    const other = tops.find((t) => t.folderType === 'other') || tops[1] || tops[0];
    best = await chrome.bookmarks.create({ parentId: other.id, title: ROOT_TITLE });
    await chrome.bookmarks.create({ parentId: best.id, title: 'Personal' });
  }

  state.rootId = best.id;
  await chrome.storage.local.set({ rootId: best.id });
}

// Keep the bookmark -> tab map honest: forget closed tabs and deleted
// bookmarks, and match unlinked bookmarks to open tabs with the same URL.
function reconcileLinks(root, winTabs, tabById) {
  let changed = false;
  const bookmarks = [];
  walk(root, (n) => n.url && bookmarks.push(n));
  const ids = new Set(bookmarks.map((b) => b.id));

  for (const [bid, tid] of Object.entries(state.links)) {
    if (!tabById.has(tid) || !ids.has(bid)) {
      delete state.links[bid];
      changed = true;
    }
  }

  const claimed = new Set(Object.values(state.links));
  const byUrl = new Map();
  for (const t of winTabs) {
    const key = normalize(tabUrl(t));
    if (!claimed.has(t.id) && key && !byUrl.has(key)) byUrl.set(key, t);
  }
  for (const b of bookmarks) {
    if (state.links[b.id] != null) continue;
    const key = normalize(b.url);
    const t = byUrl.get(key);
    if (t) {
      state.links[b.id] = t.id;
      byUrl.delete(key);
      changed = true;
    }
  }
  return changed;
}

// ------------------------------------------------------------------ render

let renderTimer = null;
let renderToken = 0;
let renderWhenDropped = false;

function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(render, 40);
}

async function render() {
  if (state.editing) return;
  if (drag) {
    renderWhenDropped = true;
    return;
  }
  const token = ++renderToken;

  let root = null;
  try {
    [root] = await chrome.bookmarks.getSubTree(state.rootId);
  } catch {
    root = null;
  }
  if (!root) {
    await resolveRoot();
    if (token === renderToken) scheduleRender();
    return;
  }

  const spaces = (root.children || []).filter(isFolder);
  if (!spaces.length) {
    await chrome.bookmarks.create({ parentId: root.id, title: 'Personal' });
    return; // the bookmark event triggers another render
  }
  const favorites = (root.children || []).filter((n) => n.url);

  const [winTabs, allTabs] = await Promise.all([
    chrome.tabs.query({ windowId: state.windowId }),
    chrome.tabs.query({}),
  ]);
  if (token !== renderToken) return;

  const tabById = new Map(allTabs.map((t) => [t.id, t]));
  if (reconcileLinks(root, winTabs, tabById)) {
    chrome.storage.session.set({ links: state.links });
  }
  const claimed = new Set(Object.values(state.links));
  const ctx = { tabById };

  const space = spaces.find((s) => s.id === state.activeSpaceId) || spaces[0];
  if (space.id !== state.activeSpaceId) {
    state.activeSpaceId = space.id;
    saveLocal();
  }
  state.spaces = spaces;
  const themeIdx = themeIndex(space.id, spaces.indexOf(space));
  applyLook(space.id, themeIdx);

  const parts = [];
  const partner = state.splits[state.windowId];
  if (partner != null && allTabs.some((t) => t.windowId === Number(partner))) {
    parts.push(splitBanner());
  }

  let spaceEl = null;
  if (state.filter) {
    parts.push(searchResults(root, winTabs.filter((t) => !claimed.has(t.id)), ctx));
  } else {
    spaceEl = spaceSection(space, ctx, themeIdx);
    parts.push(
      favoritesGrid(favorites, root.id, ctx),
      spaceEl,
      h('div', { class: 'divider' }),
      todaySection(winTabs.filter((t) => !claimed.has(t.id)), space),
    );
  }

  // Rows we've never shown before animate in (staggered on first load); after
  // a space switch the whole space slides in instead. Renders can land while
  // an animation is still playing, so each one remembers when it started and
  // the fresh element resumes from the same point via a negative delay.
  const now = performance.now();
  if (state.slide) {
    state.sliding = { dir: state.slide, start: now };
    state.slide = null;
  }
  const slide = state.sliding && now - state.sliding.start < SLIDE_MS ? state.sliding : null;
  if (slide && spaceEl) {
    spaceEl.classList.add(`slide-${slide.dir}`);
    spaceEl.style.animationDelay = `${-(now - slide.start)}ms`;
  }
  let stagger = 0;
  for (const part of parts) {
    for (const el of [part, ...part.querySelectorAll('[data-key]')]) {
      const key = el.dataset && el.dataset.key;
      if (!key) continue;
      const inSlide = slide && spaceEl && spaceEl.contains(el);
      if (!state.seen.has(key)) {
        state.seen.add(key);
        if (!inSlide) state.entering.set(key, now + (state.firstRender ? Math.min(stagger++, 18) * 18 : 0));
      }
      const start = state.entering.get(key);
      if (start == null) continue;
      if (now - start < ENTER_MS) {
        el.classList.add('enter');
        el.style.animationDelay = `${-(now - start)}ms`;
      } else {
        state.entering.delete(key);
      }
    }
  }
  state.firstRender = false;

  content.replaceChildren(...parts);
  spacesEl.replaceChildren(...spaceBar(spaces, space));
  placePill();

  if (state.poppedIcon) {
    document.querySelectorAll(`[data-icon-id="${CSS.escape(state.poppedIcon)}"]`).forEach((el) => el.classList.add('pop'));
    state.poppedIcon = null;
  }

  if (state.justOpened) {
    const row = content.querySelector(`.row.folder[data-id="${CSS.escape(state.justOpened)}"]`);
    state.justOpened = null;
    if (row) {
      row.classList.add('just-opened');
      row.parentElement.querySelector(':scope > .children')?.classList.add('expanding');
    }
  }

  if (state.pendingRename) {
    const id = state.pendingRename;
    state.pendingRename = null;
    const el = content.querySelector(`[data-rename-id="${CSS.escape(id)}"]`);
    if (el) startRename(el);
  }
}

function bmData(node, kind) {
  return { kind, drop: kind, key: `b${node.id}`, id: node.id, parentId: node.parentId, index: String(node.index) };
}

// Slide the highlight pill from wherever it was to the active space chip.
function placePill() {
  const pill = spacesEl.querySelector('.pill');
  const chip = spacesEl.querySelector('.space-chip.active');
  if (!pill || !chip) return;
  const to = { x: chip.offsetLeft, w: chip.offsetWidth };
  const from = state.pill || to;
  pill.style.transition = 'none';
  pill.style.transform = `translateX(${from.x}px)`;
  pill.style.width = `${from.w}px`;
  void pill.offsetWidth; // commit the start position before animating
  pill.style.transition = '';
  pill.style.transform = `translateX(${to.x}px)`;
  pill.style.width = `${to.w}px`;
  state.pill = to;
  if (from.x !== to.x) chip.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

function tabFor(node, ctx) {
  const tid = state.links[node.id];
  return tid == null ? null : ctx.tabById.get(tid) || null;
}

const isActiveHere = (tab) => !!tab && tab.active && tab.windowId === state.windowId;

function favoritesGrid(favorites, rootId, ctx) {
  return h(
    'div',
    {
      class: `favorites${favorites.length ? '' : ' empty'}`,
      dataset: { drop: 'into', id: rootId },
    },
    favorites.length
      ? favorites.map((n) => {
          const tab = tabFor(n, ctx);
          return h(
            'div',
            {
              class: `fav-tile${tab ? ' open' : ''}${isActiveHere(tab) ? ' active' : ''}`,
              title: n.title || n.url,
              draggable: 'true',
              dataset: bmData(n, 'fav'),
              onclick: (e) => openBookmark(n, e),
              onauxclick: (e) => e.button === 1 && openBookmark(n, { metaKey: true }),
              oncontextmenu: (e) => openMenu(e, linkMenu(n, tab, e.currentTarget, null), e.currentTarget),
            },
            favicon(n.url),
          );
        })
      : 'Drop here to make a favorite',
  );
}

function spaceBar(spaces, active) {
  return [
    h('div', { class: 'pill', 'aria-hidden': 'true' }),
    ...spaces.map((s, i) => {
      const { emoji, name } = splitIcon(s.title);
      return h(
        'button',
        {
          class: `space-chip${s.id === active.id ? ' active' : ''}`,
          title: i < 9 ? `${name || 'Untitled'}  (Ctrl+${i + 1})` : name,
          dataset: { drop: 'into', id: s.id },
          onclick: () => switchSpace(s.id),
          oncontextmenu: (e) => openMenu(e, spaceMenu(s), e.currentTarget),
        },
        spaceMark(s.id, emoji, themeIndex(s.id, i)),
        name || 'Untitled',
      );
    }),
    h('button', { class: 'space-chip add', title: 'New space', 'aria-label': 'New space', onclick: newSpace }, icon('plus')),
  ];
}

// A space's emoji, or a dot in its colors when it has none.
function spaceMark(id, emoji, themeIdx) {
  const [a, , c] = THEMES[themeIdx].c;
  return emoji
    ? h('span', { class: 'dot emoji', dataset: { iconId: id } }, emoji)
    : h('span', { class: 'dot', dataset: { iconId: id }, style: `background: linear-gradient(135deg, ${a}, ${c})` });
}

function spaceSection(space, ctx, themeIdx) {
  const { emoji, name } = splitIcon(space.title);
  const title = h(
    'span',
    {
      class: 'section-title',
      dataset: { renameId: space.id },
      ondblclick: () => renameKeepingIcon(title, space.id, emoji),
    },
    name || 'Untitled',
  );
  const iconBtn = h(
    'button',
    {
      class: 'space-icon',
      title: 'Change icon',
      'aria-label': 'Change icon',
      onclick: () => openIconPicker(iconBtn, space.id, emoji, name, 'Remove the icon'),
    },
    // No emoji yet: a faint smiley says "add one" (a color dot would vanish
    // against the space's own gradient).
    emoji ? spaceMark(space.id, emoji, themeIdx) : h('span', { dataset: { iconId: space.id } }, icon('smile')),
  );
  const section = h('section', { class: 'space' });
  const head = h(
    'div',
    {
      class: 'section-head space-head',
      dataset: { drop: 'into', id: space.id },
      oncontextmenu: (e) => openMenu(e, spaceMenu(space), head),
    },
    iconBtn,
    title,
    h(
      'div',
      { class: 'acts' },
      btn('palette', `Theme: ${THEMES[themeIdx].name}`, (e, el) => openThemeMenu(el, space.id), 'palette'),
      btn('plus', 'Pin current tab here', () => pinActiveTab(space.id)),
      btn('folderPlus', 'New folder', () => newFolder(space.id)),
      btn('pencil', 'Rename space', () => renameKeepingIcon(title, space.id, emoji)),
      confirmBtn('trash', 'Delete space and everything in it', () =>
        leave(section, () => chrome.bookmarks.removeTree(space.id)),
      ),
    ),
  );
  const kids = (space.children || []).map((n) => treeNode(n, 0, ctx));
  if (!kids.length) kids.push(emptyDrop(space.id, 'Drag tabs here to pin them', 0));
  section.append(head, h('div', { class: 'tree' }, kids));
  return section;
}

function treeNode(node, depth, ctx) {
  return isFolder(node) ? folderNode(node, depth, ctx) : linkRow(node, depth, ctx);
}

function emptyDrop(folderId, text, depth) {
  return h('div', { class: 'empty', style: `--depth:${depth}`, dataset: { drop: 'into', id: folderId } }, text);
}

function folderNode(node, depth, ctx) {
  const open = !state.collapsed[node.id];
  const { emoji, name: text } = splitIcon(node.title);
  const name = label(text || 'Untitled', node.id);
  const rename = () => renameKeepingIcon(name, node.id, emoji);
  const iconBtn = h(
    'button',
    {
      class: `folder-icon${emoji ? ' emoji' : ''}`,
      title: 'Change icon',
      'aria-label': 'Change icon',
      dataset: { iconId: node.id },
      onclick: (e) => {
        e.stopPropagation();
        openIconPicker(iconBtn, node.id, emoji, text, 'Use the folder icon');
      },
      ondblclick: (e) => e.stopPropagation(),
    },
    emoji ? h('span', {}, emoji) : icon('folder'),
  );
  const row = h(
    'div',
    {
      class: `row folder${open ? ' open' : ''}`,
      style: `--depth:${depth}`,
      title: text || 'Untitled',
      draggable: 'true',
      onmouseenter: marqueeIn,
      onmouseleave: marqueeOut,
      dataset: bmData(node, 'folder'),
      onclick: (e) => toggleFolder(node.id, e.currentTarget),
      ondblclick: (e) => e.stopPropagation(),
      oncontextmenu: (e) => openMenu(e, folderMenu(node, row, rename, iconBtn), row),
    },
    h('span', { class: 'chev' }, icon('chevron')),
    iconBtn,
    name,
    h(
      'div',
      { class: 'acts' },
      btn('plus', 'Pin current tab in this folder', () => pinActiveTab(node.id)),
      btn('folderPlus', 'New folder inside', () => newFolder(node.id)),
      btn('pencil', 'Rename folder', rename),
      confirmBtn('trash', 'Delete folder and everything in it', () =>
        leave(row.parentElement.classList.contains('folder-wrap') ? row.parentElement : row, () =>
          chrome.bookmarks.removeTree(node.id),
        ),
      ),
    ),
  );
  if (!open) return row;
  const kids = (node.children || []).map((c) => treeNode(c, depth + 1, ctx));
  if (!kids.length) kids.push(emptyDrop(node.id, 'Empty folder', depth + 1));
  return h('div', { class: 'folder-wrap' }, row, h('div', { class: 'children' }, h('div', { class: 'inner' }, kids)));
}

function linkRow(node, depth, ctx, hint) {
  const tab = tabFor(node, ctx);
  const active = isActiveHere(tab);
  const name = label(node.title || node.url, node.id);
  const row = h(
    'div',
    {
      class: `row link${tab ? ' open' : ''}${active ? ' active' : ''}`,
      style: `--depth:${depth}`,
      title: node.title ? `${node.title}\n${node.url}` : node.url,
      draggable: 'true',
      dataset: bmData(node, 'link'),
      onmouseenter: marqueeIn,
      onmouseleave: marqueeOut,
      onclick: (e) => openBookmark(node, e),
      ondblclick: () => startRename(name),
      onauxclick: (e) => e.button === 1 && openBookmark(node, { metaKey: true }),
      oncontextmenu: (e) => openMenu(e, linkMenu(node, tab, row, () => startRename(name)), row),
    },
    h('span', { class: 'chev' }),
    favicon(node.url),
    name,
    hint && h('span', { class: 'hint' }, hint),
    h(
      'div',
      { class: 'acts' },
      !active && btn('split', 'Split view with current tab', () => splitWithBookmark(node)),
      btn('pencil', 'Rename', () => startRename(name)),
      confirmBtn('trash', 'Unpin (removes the bookmark, keeps the tab)', () =>
        leave(row, () => chrome.bookmarks.remove(node.id)),
      ),
      tab && btn('x', 'Close tab (stays pinned)', () => chrome.tabs.remove(tab.id)),
    ),
  );
  return row;
}

function todaySection(tabs, space) {
  const clearable = tabs.filter((t) => !t.active && !t.pinned);
  const head = h(
    'div',
    { class: 'section-head' },
    h('span', { class: 'section-title' }, 'Today'),
    h(
      'div',
      { class: 'acts always' },
      clearable.length > 0 &&
        confirmBtn(
          'Clear',
          `Close ${clearable.length} unpinned tab${clearable.length === 1 ? '' : 's'}`,
          async () => {
            const ids = new Set(clearable.map((t) => String(t.id)));
            const rows = [...list.querySelectorAll('.row.tab')].filter((r) => ids.has(r.dataset.tabId));
            rows.forEach((r, i) => setTimeout(() => r.classList.add('leaving'), i * 30));
            await new Promise((r) => setTimeout(r, 170 + rows.length * 30));
            await chrome.tabs.remove(clearable.map((t) => t.id));
          },
          'text',
        ),
    ),
  );
  const newTab = h(
    'div',
    {
      class: 'row new-tab',
      style: '--depth:0',
      dataset: { key: 'new-tab' },
      onclick: () => chrome.tabs.create({ windowId: state.windowId }),
    },
    h('span', { class: 'chev' }),
    icon('plus'),
    h('span', { class: 'label' }, 'New Tab'),
  );
  const list = h('div', { class: 'today', dataset: { drop: 'today' } }, newTab, tabs.map((t) => tabRow(t, space)));
  return h('section', {}, head, list);
}

function tabRow(tab, space) {
  const url = tabUrl(tab);
  const close = () => leave(row, () => chrome.tabs.remove(tab.id));
  const title = tabTitle(tab);
  const name = label(title);
  const rename = () => startRename(name, (next) => setTabName(tab, next));
  const row = h(
    'div',
    {
      class: `row tab${tab.active ? ' active' : ''}${state.tabNames[tab.id] ? ' renamed' : ''}`,
      style: '--depth:0',
      title: url && url !== title ? `${title}\n${url}` : title,
      draggable: 'true',
      dataset: { kind: 'tab', key: `t${tab.id}`, tabId: String(tab.id) },
      onmouseenter: marqueeIn,
      onmouseleave: marqueeOut,
      onclick: () => chrome.tabs.update(tab.id, { active: true }),
      ondblclick: rename,
      onauxclick: (e) => e.button === 1 && close(),
      oncontextmenu: (e) => openMenu(e, tabMenu(tab, space, row, rename, close), row),
    },
    h('span', { class: 'chev' }),
    tabIcon(tab),
    name,
    h(
      'div',
      { class: 'acts' },
      space && btn('pin', `Pin to ${splitIcon(space.title).name || 'this space'}`, () => pinTab(tab, space.id)),
      !tab.active && btn('split', 'Split view with current tab', () => splitWith(tab.id)),
      btn('pencil', 'Rename (clear the name to go back to the page title)', rename),
      btn('x', 'Close tab', close),
    ),
  );
  return row;
}

function searchResults(root, tabs, ctx) {
  const q = state.filter.toLowerCase();
  const matches = (title, url) => (title || '').toLowerCase().includes(q) || (url || '').toLowerCase().includes(q);

  const pinned = [];
  walk(root, (n, path) => {
    if (n.url && matches(n.title, n.url)) pinned.push(linkRow(n, 0, ctx, path.join(' / ')));
  });
  const open = tabs.filter((t) => matches(tabTitle(t), tabUrl(t))).map((t) => tabRow(t, null));

  return h(
    'div',
    {},
    h('div', { class: 'section-head' }, h('span', { class: 'section-title' }, 'Pinned')),
    pinned.length ? pinned : h('div', { class: 'empty' }, 'No matches'),
    h('div', { class: 'section-head' }, h('span', { class: 'section-title' }, 'Open tabs')),
    open.length ? open : h('div', { class: 'empty' }, 'No matches'),
  );
}

function splitBanner() {
  return h(
    'div',
    { class: 'split-banner' },
    icon('split'),
    h('span', {}, 'Split view'),
    btn('Unsplit', 'Bring the other window’s tabs back here', unsplit, 'text'),
  );
}

// ----------------------------------------------------------------- actions

async function openBookmark(node, e) {
  const tid = state.links[node.id];
  if (tid != null) {
    try {
      const tab = await chrome.tabs.update(tid, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      return;
    } catch {
      delete state.links[node.id];
    }
  }
  const background = !!(e && (e.metaKey || e.ctrlKey));
  const tab = await chrome.tabs.create({ windowId: state.windowId, url: node.url, active: !background });
  await setLink(node.id, tab.id);
}

async function pinTab(tab, parentId, index) {
  const url = tabUrl(tab);
  if (!url) return;
  const props = { parentId, title: state.tabNames[tab.id] || tab.title || url, url };
  if (index != null) props.index = index;
  const bm = await chrome.bookmarks.create(props);
  await setLink(bm.id, tab.id);
}

// Chrome doesn't let extensions change a tab's real title, so the name lives
// here and only the sidebar shows it. Tab ids aren't reused while Chrome is
// running, so old entries are harmless; session storage clears on quit.
async function setTabName(tab, name) {
  if (name && name !== tab.title) state.tabNames[tab.id] = name;
  else delete state.tabNames[tab.id];
  await chrome.storage.session.set({ tabNames: state.tabNames });
}

async function pinActiveTab(parentId) {
  const tab = await activeTab();
  if (tab) await pinTab(tab, parentId);
}

async function newFolder(parentId) {
  const folder = await chrome.bookmarks.create({ parentId, title: 'New Folder' });
  delete state.collapsed[parentId];
  saveLocal();
  state.pendingRename = folder.id;
  scheduleRender();
}

async function newSpace() {
  const space = await chrome.bookmarks.create({ parentId: state.rootId, title: 'New Space' });
  state.activeSpaceId = space.id;
  state.slide = 'next';
  saveLocal();
  state.pendingRename = space.id;
  scheduleRender();
}

function spaceOrder() {
  return [...spacesEl.querySelectorAll('.space-chip[data-id]')].map((c) => c.dataset.id);
}

function switchSpace(id) {
  if (!id || id === state.activeSpaceId) return;
  const order = spaceOrder();
  state.slide = order.indexOf(id) > order.indexOf(state.activeSpaceId) ? 'next' : 'prev';
  state.activeSpaceId = id;
  saveLocal();
  return render();
}

async function toggleFolder(id, rowEl) {
  const wasOpen = !state.collapsed[id];
  if (wasOpen) {
    // Play the collapse before the re-render removes the children.
    const kids = rowEl && rowEl.parentElement.querySelector(':scope > .children');
    rowEl?.classList.remove('open');
    if (kids && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      kids.classList.add('collapsing');
      await sleep(190);
    }
    state.collapsed[id] = true;
  } else {
    delete state.collapsed[id];
    state.justOpened = id;
  }
  saveLocal();
  render();
}

// Unpinning keeps the page open: it just moves down into Today.
async function unpinToToday(bookmarkId) {
  if (state.links[bookmarkId] == null) {
    const [bm] = await chrome.bookmarks.get(bookmarkId);
    if (bm.url) await chrome.tabs.create({ windowId: state.windowId, url: bm.url, active: false });
  }
  await chrome.bookmarks.remove(bookmarkId);
}

// Swap a name for a text box. Enter or clicking away saves, Esc cancels.
// `save` defaults to renaming the bookmark the label belongs to.
function startRename(labelEl, save = (title) => title && chrome.bookmarks.update(labelEl.dataset.renameId, { title })) {
  if (!labelEl.isConnected) return;
  const original = labelEl.textContent;
  const input = h('input', { class: 'rename', value: original, spellcheck: 'false' });
  const row = labelEl.closest('[draggable]');
  if (row) row.setAttribute('draggable', 'false');
  state.editing = true;

  let finished = false;
  const finish = async (commit) => {
    if (finished) return;
    finished = true;
    state.editing = false;
    const title = input.value.trim();
    if (commit && title !== original) {
      try {
        await save(title);
      } catch (err) {
        console.warn(err);
      }
    }
    scheduleRender();
  };

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());

  labelEl.replaceWith(input);
  input.focus();
  input.select();
}

// --------------------------------------------------------------- popovers
// One popover at a time: the icon picker, the theme menu or a right-click
// menu. It sits by its anchor (a button's box, or the pointer for a
// right-click), closes on Esc or a press outside, and holds re-renders while
// it's open so whatever it points at stays put.

let closePopover = null;
let lastClosed = { key: null, at: 0 };

// A press outside closes a popover; the click that follows that press
// shouldn't reopen the same one (clicking its button again means "close").
const popoverJustClosed = (key) => lastClosed.key === key && performance.now() - lastClosed.at < 400;

function openPopover(pop, at, { key = null, anchor = null, onClose = null } = {}) {
  closePopover?.();
  state.editing = true;
  pop.addEventListener('contextmenu', (e) => e.preventDefault());
  document.body.append(pop);

  // Under the anchor (or the pointer), or above it when there's no room below.
  const w = pop.offsetWidth;
  const ph = pop.offsetHeight;
  const box = 'width' in at ? at : { left: at.x, right: at.x, top: at.y, bottom: at.y, width: 0 };
  const gap = box.width ? 6 : 2;
  const left = Math.max(8, Math.min(box.width ? box.left - 10 : box.left, innerWidth - w - 8));
  const below = box.bottom + gap + ph < innerHeight - 8;
  pop.style.left = `${left}px`;
  pop.style.top = `${below ? box.bottom + gap : Math.max(8, box.top - gap - ph)}px`;
  pop.style.transformOrigin = `${box.left + box.width / 2 - left}px ${below ? 0 : ph}px`;
  anchor?.classList.add('picking');

  const onDown = (e) => {
    if (pop.contains(e.target)) return;
    lastClosed = { key, at: performance.now() };
    close();
  };
  const onKey = (e) => e.key === 'Escape' && close();
  setTimeout(() => document.addEventListener('pointerdown', onDown, true));
  document.addEventListener('keydown', onKey);

  function close() {
    if (closePopover !== close) return;
    closePopover = null;
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey);
    anchor?.classList.remove('picking');
    state.editing = false;
    onClose?.();
    leave(pop, () => pop.remove());
    scheduleRender();
  }
  closePopover = close;
  return close;
}

// ------------------------------------------------------------ icon picker

// Shown first. Everything else comes from EMOJI_GROUPS (emoji-data.js).
const ICON_CHOICES = [
  '📁', '📺', '✉️', '🤑', '💻', '🤖', '💼', '🏠',
  '🎵', '🎬', '🎮', '📚', '📰', '🛒', '✈️', '🍔',
  '💪', '🎨', '📷', '🔧', '🧪', '📊', '📅', '💬',
  '❤️', '⭐', '🔥', '🌱', '🐶', '⚽', '🧠', '💡',
  '🚀', '🏦', '🎓', '🧾', '📦', '🔒', '🌍', '☕',
];

const emojiNames = new Map(EMOJI_GROUPS.flatMap(([, , list]) => list));
const isMac = /Mac/.test(navigator.platform);

// Every word of the query must start a word of the emoji's name or aliases,
// so "mon" finds money and monkey but "ai" doesn't match "chair".
function searchEmoji(query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const exact = [];
  const prefix = [];
  for (const [emoji, words] of emojiNames) {
    const parts = words.split(/[\s-]+/);
    if (!terms.every((t) => parts.some((p) => p.startsWith(t)))) continue;
    // Whole-word matches first: "ai" lists 🤖 before ✈️ (airplane).
    (terms.every((t) => parts.includes(t)) ? exact : prefix).push(emoji);
  }
  return [...exact, ...prefix];
}

// A popover under a folder's or space's icon: every emoji in groups, a search
// box (which also takes a typed or pasted emoji, e.g. from the Mac emoji
// picker), and a way back to the plain icon.
function openIconPicker(anchor, folderId, current, name, resetLabel) {
  if (popoverJustClosed(`icon:${folderId}`)) return;

  const choose = async (emoji) => {
    close();
    if (emoji === current) return;
    state.poppedIcon = folderId;
    await chrome.bookmarks.update(folderId, { title: joinIcon(emoji, name) });
  };

  const cell = (emoji, i) =>
    h(
      'button',
      {
        class: `picker-emoji${emoji === current ? ' current' : ''}${i != null ? ' stagger' : ''}`,
        style: i != null ? `--i:${i}` : null,
        title: emojiNames.get(emoji) || emoji,
      },
      emoji,
    );

  // All groups, each with a sticky heading; the tabs at the bottom jump to them.
  const sections = [['Suggested', '⭐', ICON_CHOICES], ...EMOJI_GROUPS.map(([title, icon, list]) => [title, icon, list.map(([e]) => e)])];
  const sectionEls = sections.map(([title, , list], s) =>
    h('section', {}, h('h4', {}, title), h('div', { class: 'picker-grid' }, list.map((e, i) => cell(e, s === 0 ? i : null)))),
  );
  const browse = h('div', {}, sectionEls);
  const results = h('div', { hidden: true });
  const scroller = h('div', { class: 'picker-scroll' }, browse, results);
  scroller.addEventListener('click', (e) => {
    const b = e.target.closest('.picker-emoji');
    if (b) choose(b.textContent);
  });

  const tabs = sections.map(([title, icon], s) =>
    h('button', {
      class: `picker-tab${s === 0 ? ' on' : ''}`,
      title,
      onclick: () => {
        clearSearch();
        scroller.scrollTo({ top: sectionEls[s].offsetTop, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
      },
    }, icon),
  );
  scroller.addEventListener('scroll', () => {
    if (!results.hidden) return;
    let on = 0;
    sectionEls.forEach((el, s) => {
      if (el.offsetTop <= scroller.scrollTop + 4) on = s;
    });
    // The last group can't scroll to the top, so the bottom counts as it.
    if (scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 2) on = sectionEls.length - 1;
    tabs.forEach((t, s) => t.classList.toggle('on', s === on));
  }, { passive: true });

  const input = h('input', { class: 'picker-input', type: 'search', placeholder: 'Search emoji', spellcheck: 'false' });
  let matches = [];
  const showResults = () => {
    const q = input.value.trim();
    browse.hidden = !!q;
    results.hidden = !q;
    if (!q) return scroller.dispatchEvent(new Event('scroll'));
    tabs.forEach((t) => t.classList.remove('on'));
    matches = searchEmoji(q);
    results.replaceChildren(
      matches.length
        ? h('div', { class: 'picker-grid' }, matches.slice(0, 200).map((e) => cell(e)))
        : h('div', { class: 'picker-none' }, 'No emoji found'),
    );
    scroller.scrollTop = 0;
  };
  function clearSearch() {
    if (!input.value) return;
    input.value = '';
    showResults();
  }
  input.addEventListener('input', () => {
    const emoji = firstEmoji(input.value);
    if (emoji) choose(emoji);
    else showResults();
  });
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
    if (e.key === 'Enter') {
      if (input.value.trim() && matches.length) return choose(matches[0]);
      input.classList.remove('nope');
      void input.offsetWidth; // restart the shake
      input.classList.add('nope');
    }
  });

  const hint = h(
    'div',
    { class: 'picker-hint' },
    isMac ? [h('kbd', {}, '⌃⌘Space'), ' opens the Mac emoji picker'] : [h('kbd', {}, 'Win + .'), ' opens the Windows emoji picker'],
  );

  const pop = h(
    'div',
    { class: 'picker emoji-picker', role: 'dialog', 'aria-label': 'Choose an icon' },
    input,
    hint,
    scroller,
    h('div', { class: 'picker-tabs' }, tabs),
    current && h('button', { class: 'picker-reset', onclick: () => choose(null) }, icon('folder'), resetLabel),
  );
  const close = openPopover(pop, anchor.getBoundingClientRect(), { key: `icon:${folderId}`, anchor });
  input.focus();
}

// -------------------------------------------------------------- theme menu
// The palette button opens this: a swatch for every palette (pointing at one
// previews it on the sidebar, clicking keeps it), light or dark for this
// space, and how much film grain to lay over the gradient.

const MODES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];

function openThemeMenu(anchor, spaceId, at = anchor.getBoundingClientRect()) {
  const key = `theme:${spaceId}`;
  if (popoverJustClosed(key)) return;
  const position = Math.max(0, state.spaces.findIndex((s) => s.id === spaceId));
  let chosen = themeIndex(spaceId, position);
  const preview = (i) => applyTheme(THEMES[i]);

  const swatches = THEMES.map((t, i) =>
    h(
      'button',
      {
        class: `swatch${t.snow ? ' snowy' : ''}${i === chosen ? ' on' : ''}`,
        style: t.c.map((c, n) => `--k${n + 1}:${c}`).join(';'),
        'aria-pressed': String(i === chosen),
        onpointerenter: () => preview(i),
        onfocus: () => preview(i),
        onclick: () => {
          chosen = i;
          state.themes[spaceId] = i;
          saveLocal();
          swatches.forEach((s, n) => {
            s.classList.toggle('on', n === i);
            s.setAttribute('aria-pressed', String(n === i));
          });
        },
      },
      h('span', { class: 'swatch-fill' }, icon('check')),
      h('span', { class: 'swatch-name' }, t.name),
    ),
  );
  const grid = h('div', { class: 'swatches', onpointerleave: () => preview(chosen) }, swatches);
  grid.addEventListener('focusout', (e) => !grid.contains(e.relatedTarget) && preview(chosen));

  const modeBtns = MODES.map(([mode, text]) =>
    h(
      'button',
      {
        class: `seg${(state.modes[spaceId] || 'auto') === mode ? ' on' : ''}`,
        onclick: (e) => {
          if (mode === 'auto') delete state.modes[spaceId];
          else state.modes[spaceId] = mode;
          applyMode(mode);
          saveLocal();
          modeBtns.forEach((b) => b.classList.toggle('on', b === e.currentTarget));
        },
      },
      text,
    ),
  );

  const grain = h('input', {
    class: 'grain-slider',
    type: 'range',
    min: '0',
    max: '200',
    step: '5',
    value: String(Math.round((state.grain[spaceId] ?? 1) * 100)),
    'aria-label': 'Grain',
  });
  const showGrain = () => grain.style.setProperty('--p', `${grain.value / 2}%`);
  grain.addEventListener('input', () => {
    const amount = grain.value / 100;
    if (amount === 1) delete state.grain[spaceId];
    else state.grain[spaceId] = amount;
    applyGrain(amount);
    showGrain();
  });
  grain.addEventListener('change', saveLocal);
  showGrain();

  const pop = h(
    'div',
    { class: 'picker theme-menu', role: 'dialog', 'aria-label': 'Theme' },
    grid,
    h('div', { class: 'menu-label' }, 'Appearance'),
    h('div', { class: 'segmented' }, modeBtns),
    h('label', { class: 'grain-row' }, h('span', {}, 'Grain'), grain),
  );
  document.documentElement.classList.add('theming');
  openPopover(pop, at, {
    key,
    anchor,
    onClose: () => {
      document.documentElement.classList.remove('theming');
      preview(chosen);
    },
  });
}

// --------------------------------------------------------- right-click menus
// A menu is a list of items: { label, icon | emoji | mark, run } or
// { label, items } for a sub-list (it slides in, with a way back), plus
// danger/confirm for destructive ones, which need a second click. '-' draws a
// line; false/null entries are skipped, so lists can use `cond && {...}`.

function openMenu(e, items, row) {
  e.preventDefault();
  e.stopPropagation();
  const pop = h('div', { class: 'picker menu', role: 'menu', tabindex: '-1' });
  const pages = [];
  let close = null;

  const itemEl = (item) => {
    const text = h('span', { class: 'menu-text' }, item.label);
    const el = h(
      'button',
      {
        class: `menu-item${item.danger ? ' danger' : ''}`,
        role: 'menuitem',
        onclick: () => {
          if (item.items) return show(item.items, item.label);
          if (item.confirm && !el.classList.contains('confirm')) {
            el.classList.add('confirm');
            text.textContent = item.confirm;
            return;
          }
          close();
          Promise.resolve(item.run()).catch((err) => console.warn(err));
        },
      },
      item.mark || (item.emoji ? h('span', { class: 'menu-emoji' }, item.emoji) : item.icon ? icon(item.icon) : h('span', { class: 'menu-emoji' })),
      text,
      item.hint && h('span', { class: 'menu-hint' }, item.hint),
      item.items && icon('chevron'),
    );
    return el;
  };

  // Drop separators that would sit at either end or next to each other.
  const tidy = (list) =>
    list.filter(Boolean).filter((it, i, all) => it !== '-' || (i > 0 && i < all.length - 1 && all[i - 1] !== '-'));

  function show(list, title, dir = pages.length ? 'next' : null) {
    const page = h(
      'div',
      { class: `menu-page${dir ? ` slide-${dir}` : ''}` },
      title && h('button', { class: 'menu-item back', role: 'menuitem', onclick: back }, icon('back'), h('span', { class: 'menu-text' }, title)),
      tidy(list).map((it) => (it === '-' ? h('div', { class: 'menu-sep', role: 'separator' }) : itemEl(it))),
    );
    pages.push(page);
    pop.replaceChildren(page);
    fit();
    if (dir) page.querySelector('.menu-item')?.focus();
  }

  function back() {
    pages.pop();
    const page = pages.at(-1);
    page.classList.remove('slide-next');
    page.classList.add('slide-prev');
    pop.replaceChildren(page);
    fit();
    page.querySelector('.menu-item')?.focus();
  }

  // A sub-list can be taller than the menu it replaced; keep it on screen.
  function fit() {
    if (!pop.isConnected) return;
    const top = parseFloat(pop.style.top);
    const over = top + pop.offsetHeight - (innerHeight - 8);
    if (over > 0) pop.style.top = `${Math.max(8, top - over)}px`;
  }

  pop.addEventListener('keydown', (ev) => {
    const items = [...pop.querySelectorAll('.menu-item')];
    const at = items.indexOf(document.activeElement);
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const step = ev.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (ev.key === 'ArrowLeft' && pages.length > 1) {
      back();
    } else if (ev.key === 'ArrowRight' && at >= 0 && items[at].querySelector('.icon:last-child') && !items[at].classList.contains('back')) {
      items[at].click();
    }
  });

  show(items, null);
  close = openPopover(pop, { x: e.clientX, y: e.clientY }, { anchor: row });
  pop.focus();
}

function toast(text) {
  const el = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(el);
  setTimeout(() => leave(el, () => el.remove()), 1400);
}

async function copyLink(url) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(url);
    ok = true;
  } catch {
    // The async clipboard can be refused (no focus, or a policy); the old
    // copy command still works from a click.
    const box = h('textarea', { class: 'offscreen', value: url });
    document.body.append(box);
    box.select();
    ok = document.execCommand('copy');
    box.remove();
  }
  toast(ok ? 'Link copied' : 'Couldn’t copy the link');
}

// Open every link in a folder (and its sub-folders) that isn't open yet.
async function openAll(folder) {
  const links = [];
  walk(folder, (n) => n.url && state.links[n.id] == null && links.push(n));
  for (const n of links) {
    const tab = await chrome.tabs.create({ windowId: state.windowId, url: n.url, active: false });
    await setLink(n.id, tab.id);
  }
}

const spaceName = (s) => splitIcon(s.title).name || 'Untitled';

// One entry per space (optionally leaving one out), each running `run(space)`.
function spaceChoices(run, exceptId) {
  return state.spaces
    .map((s, i) => {
      const { emoji } = splitIcon(s.title);
      return s.id !== exceptId && { label: spaceName(s), mark: spaceMark(s.id, emoji, themeIndex(s.id, i)), run: () => run(s) };
    })
    .filter(Boolean);
}

function tabMenu(tab, space, row, rename, close) {
  const url = tabUrl(tab);
  return [
    space && { label: `Pin to ${spaceName(space)}`, icon: 'pin', run: () => pinTab(tab, space.id) },
    state.spaces.length > 1 && { label: 'Pin to another space', icon: 'move', items: spaceChoices((s) => pinTab(tab, s.id), space?.id) },
    url && { label: 'Add to favorites', icon: 'star', run: () => pinTab(tab, state.rootId) },
    '-',
    { label: 'Rename', icon: 'pencil', run: rename },
    !tab.active && { label: 'Split view with current tab', icon: 'split', run: () => splitWith(tab.id) },
    url && { label: 'Copy link', icon: 'link', run: () => copyLink(url) },
    { label: 'Duplicate', icon: 'copy', run: () => chrome.tabs.duplicate(tab.id) },
    '-',
    { label: 'Close tab', icon: 'x', danger: true, run: close },
  ];
}

function linkMenu(node, tab, row, rename) {
  const isFav = node.parentId === state.rootId;
  return [
    tab
      ? !isActiveHere(tab) && { label: 'Go to tab', icon: 'open', run: () => openBookmark(node) }
      : { label: 'Open', icon: 'open', run: () => openBookmark(node) },
    !tab && { label: 'Open in background', icon: 'plus', run: () => openBookmark(node, { metaKey: true }) },
    !isActiveHere(tab) && { label: 'Split view with current tab', icon: 'split', run: () => splitWithBookmark(node) },
    '-',
    rename && { label: 'Rename', icon: 'pencil', run: rename },
    { label: 'Copy link', icon: 'link', run: () => copyLink(node.url) },
    { label: 'Move to space', icon: 'move', items: spaceChoices((s) => chrome.bookmarks.move(node.id, { parentId: s.id }), node.parentId) },
    !isFav && { label: 'Add to favorites', icon: 'star', run: () => chrome.bookmarks.move(node.id, { parentId: state.rootId }) },
    '-',
    tab && { label: 'Close tab (stays pinned)', icon: 'x', run: () => chrome.tabs.remove(tab.id) },
    {
      label: isFav ? 'Remove favorite' : 'Unpin',
      icon: 'trash',
      danger: true,
      confirm: 'Click again to remove the bookmark',
      run: () => leave(row, () => chrome.bookmarks.remove(node.id)),
    },
  ];
}

function folderMenu(node, row, rename, iconBtn) {
  const { emoji, name } = splitIcon(node.title);
  const open = !state.collapsed[node.id];
  let closed = 0;
  walk(node, (n) => n.url && state.links[n.id] == null && closed++);
  return [
    { label: open ? 'Collapse' : 'Expand', icon: 'chevron', run: () => toggleFolder(node.id, row) },
    closed > 0 && { label: `Open ${closed} link${closed === 1 ? '' : 's'}`, icon: 'open', run: () => openAll(node) },
    '-',
    { label: 'Rename', icon: 'pencil', run: rename },
    { label: 'Change icon', icon: 'smile', run: () => openIconPicker(iconBtn, node.id, emoji, name, 'Use the folder icon') },
    { label: 'Pin current tab here', icon: 'plus', run: () => pinActiveTab(node.id) },
    { label: 'New folder inside', icon: 'folderPlus', run: () => newFolder(node.id) },
    { label: 'Move to space', icon: 'move', items: spaceChoices((s) => chrome.bookmarks.move(node.id, { parentId: s.id }), node.parentId) },
    '-',
    {
      label: 'Delete folder',
      icon: 'trash',
      danger: true,
      confirm: 'Click again to delete it all',
      run: () => leave(row.parentElement.classList.contains('folder-wrap') ? row.parentElement : row, () => chrome.bookmarks.removeTree(node.id)),
    },
  ];
}

// For the space's header and its chip in the bottom bar. Actions that need
// the header (rename, icon, theme) switch to the space first.
function spaceMenu(space) {
  const { emoji, name } = splitIcon(space.title);
  const at = state.spaces.findIndex((s) => s.id === space.id);
  const head = async () => {
    if (state.activeSpaceId !== space.id) {
      await switchSpace(space.id);
      await sleep(SLIDE_MS);
    }
    return content.querySelector('.space-head');
  };
  return [
    state.activeSpaceId !== space.id && { label: `Go to ${name || 'space'}`, icon: 'open', run: () => switchSpace(space.id) },
    { label: 'Rename', icon: 'pencil', run: async () => renameKeepingIcon((await head()).querySelector('.section-title'), space.id, emoji) },
    {
      label: 'Change icon',
      icon: 'smile',
      run: async () => openIconPicker((await head()).querySelector('.space-icon'), space.id, emoji, name, 'Remove the icon'),
    },
    {
      label: 'Theme',
      icon: 'palette',
      hint: THEMES[themeIndex(space.id, at)].name,
      run: async () => {
        const el = await head();
        openThemeMenu(el.querySelector('.act.palette'), space.id, el.getBoundingClientRect());
      },
    },
    '-',
    { label: 'Pin current tab here', icon: 'plus', run: () => pinActiveTab(space.id) },
    { label: 'New folder', icon: 'folderPlus', run: () => newFolder(space.id) },
    at > 0 && { label: 'Move left', icon: 'left', run: () => moveSpace(space, -1) },
    at < state.spaces.length - 1 && { label: 'Move right', icon: 'right', run: () => moveSpace(space, 1) },
    { label: 'New space', icon: 'plus', run: newSpace },
    '-',
    state.spaces.length > 1 && {
      label: 'Delete space',
      icon: 'trash',
      danger: true,
      confirm: 'Click again to delete it all',
      run: () => {
        const section = state.activeSpaceId === space.id && content.querySelector('section.space');
        return leave(section, () => chrome.bookmarks.removeTree(space.id));
      },
    },
  ];
}

// Swap a space with its neighbor. Favorites sit in the same folder, so the
// move is relative to the neighbor's position, not the space's own.
async function moveSpace(space, dir) {
  const at = state.spaces.findIndex((s) => s.id === space.id);
  const other = state.spaces[at + dir];
  if (!other) return;
  await chrome.bookmarks.move(space.id, { parentId: state.rootId, index: dir < 0 ? other.index : other.index + 1 });
}

// -------------------------------------------------------------- split view
// Chrome doesn't let extensions put two tabs in one window, so a split is two
// windows tiled side by side on the current screen.

async function splitWith(tabId) {
  const current = await activeTab();
  if (!current || current.id === tabId) return;

  const partner = state.splits[state.windowId];
  if (partner != null) {
    // Already split: swap this tab into the right-hand window.
    try {
      await chrome.tabs.move(tabId, { windowId: Number(partner), index: -1 });
      await chrome.tabs.update(tabId, { active: true });
      return;
    } catch {
      /* partner window is gone; make a fresh split */
    }
  }

  const s = window.screen;
  const left = s.availLeft ?? 0;
  const top = s.availTop ?? 0;
  const width = s.availWidth;
  const height = s.availHeight;
  const half = Math.round(width / 2);

  const win = await chrome.windows.get(state.windowId);
  if (win.state !== 'normal') {
    await chrome.windows.update(state.windowId, { state: 'normal' });
    if (win.state === 'fullscreen') await sleep(800); // let macOS finish the animation
  }
  await chrome.windows.update(state.windowId, { left, top, width: half, height });
  const other = await chrome.windows.create({ tabId, left: left + half, top, width: width - half, height, focused: true });

  state.splits[state.windowId] = other.id;
  state.splits[other.id] = state.windowId;
  await chrome.storage.session.set({ splits: state.splits });
}

async function splitWithBookmark(node) {
  let tid = state.links[node.id];
  if (tid != null) {
    try {
      await chrome.tabs.get(tid);
    } catch {
      tid = null;
    }
  }
  if (tid == null) {
    const tab = await chrome.tabs.create({ windowId: state.windowId, url: node.url, active: false });
    await setLink(node.id, tab.id);
    tid = tab.id;
  }
  await splitWith(tid);
}

async function unsplit() {
  const partner = Number(state.splits[state.windowId]);
  try {
    const tabs = await chrome.tabs.query({ windowId: partner });
    if (tabs.length) await chrome.tabs.move(tabs.map((t) => t.id), { windowId: state.windowId, index: -1 });
  } catch (err) {
    console.warn(err);
  }
  delete state.splits[state.windowId];
  delete state.splits[partner];
  await chrome.storage.session.set({ splits: state.splits });
  await chrome.windows.update(state.windowId, { state: 'maximized', focused: true });
}

// ----------------------------------------------------------- drag and drop

let drag = null;       // { kind: 'tab', tabId } | { kind: 'link'|'folder'|'fav', id }
let dropTarget = null; // { el, pos, parentId?, index?, today? }

function clearDrop() {
  if (dropTarget) dropTarget.el.classList.remove('drop-before', 'drop-after', 'drop-into');
  dropTarget = null;
}

function endDrag() {
  drag = null;
  clearDrop();
  document.body.classList.remove('dragging');
  document.querySelectorAll('.drag-src').forEach((el) => el.classList.remove('drag-src'));
  if (renderWhenDropped) {
    renderWhenDropped = false;
    scheduleRender();
  }
}

function computeDrop(e) {
  const el = e.target.closest('[data-drop]');
  if (!el) return null;
  const d = el.dataset;
  const r = el.getBoundingClientRect();
  const isBookmark = drag.kind !== 'tab';

  if (d.drop === 'today') {
    return drag.kind === 'link' || drag.kind === 'fav' ? { el, pos: 'into', today: true } : null;
  }
  if (isBookmark && d.id === drag.id) return null;
  if (d.drop === 'into') {
    // Folders can't become favorites (a folder at the top level is a space).
    if (drag.kind === 'folder' && d.id === state.rootId) return null;
    return { el, pos: 'into', parentId: d.id };
  }

  const index = Number(d.index);
  if (d.drop === 'fav') {
    if (drag.kind === 'folder') return null;
    const after = e.clientX > r.left + r.width / 2;
    return { el, pos: after ? 'after' : 'before', parentId: d.parentId, index: index + (after ? 1 : 0) };
  }

  const y = (e.clientY - r.top) / r.height;
  if (d.drop === 'folder') {
    if (y < 0.25) return { el, pos: 'before', parentId: d.parentId, index };
    if (y > 0.75 && !el.classList.contains('open')) return { el, pos: 'after', parentId: d.parentId, index: index + 1 };
    return { el, pos: 'into', parentId: d.id };
  }
  if (d.drop === 'link') {
    return y < 0.5
      ? { el, pos: 'before', parentId: d.parentId, index }
      : { el, pos: 'after', parentId: d.parentId, index: index + 1 };
  }
  return null;
}

async function isInside(folderId, ancestorId) {
  let id = folderId;
  while (id) {
    if (id === ancestorId) return true;
    const [node] = await chrome.bookmarks.get(id);
    id = node.parentId;
  }
  return false;
}

document.addEventListener('dragstart', (e) => {
  const row = e.target.closest?.('[draggable="true"]');
  if (!row) return;
  const d = row.dataset;
  drag = d.kind === 'tab' ? { kind: 'tab', tabId: Number(d.tabId) } : { kind: d.kind, id: d.id };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', row.title || '');
  // Changing layout inside dragstart can cancel the drag, so wait a tick.
  setTimeout(() => {
    if (!drag) return;
    document.body.classList.add('dragging');
    row.classList.add('drag-src');
  }, 0);
});

document.addEventListener('dragover', (e) => {
  if (!drag) return;
  const target = computeDrop(e);
  clearDrop();
  if (!target) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  dropTarget = target;
  target.el.classList.add(`drop-${target.pos}`);
});

document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) clearDrop();
});

document.addEventListener('drop', async (e) => {
  if (!drag || !dropTarget) return;
  e.preventDefault();
  const target = dropTarget;
  const dragged = drag;
  endDrag();
  try {
    if (target.today) {
      await unpinToToday(dragged.id);
    } else if (dragged.kind === 'tab') {
      const tab = await chrome.tabs.get(dragged.tabId);
      await pinTab(tab, target.parentId, target.index);
    } else {
      if (await isInside(target.parentId, dragged.id)) return;
      const dest = { parentId: target.parentId };
      if (target.index != null) dest.index = target.index;
      await chrome.bookmarks.move(dragged.id, dest);
    }
  } catch (err) {
    console.warn(err);
  }
  scheduleRender();
});

document.addEventListener('dragend', endDrag);

// ------------------------------------------------------------------ search

search.addEventListener('input', () => {
  state.filter = search.value.trim();
  render();
});

search.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    search.value = '';
    state.filter = '';
    render();
  } else if (e.key === 'Enter') {
    content.querySelector('.row')?.click();
  }
});

// Ctrl+1…9 (Cmd on Mac works too) jumps to a space while the panel has focus.
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || !/^[1-9]$/.test(e.key)) return;
  const id = spaceOrder()[Number(e.key) - 1];
  if (id) {
    e.preventDefault();
    switchSpace(id);
  }
});

// -------------------------------------------------------------------- init

async function init() {
  const win = await chrome.windows.getCurrent();
  state.windowId = win.id;

  const local = await chrome.storage.local.get(['activeSpaceId', 'collapsed', 'themes', 'grain', 'modes']);
  state.activeSpaceId = local.activeSpaceId ?? null;
  state.collapsed = local.collapsed || {};
  state.themes = local.themes || {};
  state.grain = local.grain || {};
  state.modes = local.modes || {};

  const session = await chrome.storage.session.get(['links', 'splits', 'tabNames']);
  state.links = session.links || {};
  state.splits = session.splits || {};
  state.tabNames = session.tabNames || {};

  await resolveRoot();

  for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered']) {
    chrome.bookmarks[ev].addListener(scheduleRender);
  }
  chrome.bookmarks.onImportEnded.addListener(async () => {
    await resolveRoot();
    scheduleRender();
  });
  for (const ev of ['onCreated', 'onRemoved', 'onUpdated', 'onActivated', 'onMoved', 'onAttached', 'onDetached', 'onReplaced']) {
    chrome.tabs[ev].addListener(scheduleRender);
  }
  chrome.windows.onRemoved.addListener(scheduleRender);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'session') return;
    let changed = false;
    // Ignore echoes of our own writes; only other panels' changes matter.
    for (const key of ['links', 'splits', 'tabNames']) {
      if (!changes[key]) continue;
      const next = changes[key].newValue || {};
      if (JSON.stringify(next) !== JSON.stringify(state[key])) {
        state[key] = next;
        changed = true;
      }
    }
    if (changed) scheduleRender();
  });

  render();
}

init();
