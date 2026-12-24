// In-memory stand-in for the chrome.* APIs the side panel uses, so the panel
// can be exercised in a normal browser tab. Development only.
(() => {
  const ev = () => {
    const ls = [];
    return { addListener: (f) => ls.push(f), fire: (...a) => ls.forEach((f) => f(...a)) };
  };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const log = [];

  // ---------- bookmarks ----------
  let nextId = 100;
  const nodes = new Map();
  function add(parentId, title, url) {
    const id = String(nextId++);
    const node = { id, parentId, title, ...(url ? { url } : { children: [] }) };
    nodes.set(id, node);
    if (parentId) nodes.get(parentId).children.push(id);
    return node;
  }
  nodes.set('0', { id: '0', title: '', children: [] });
  nodes.set('1', { id: '1', parentId: '0', title: 'Bookmarks bar', folderType: 'bookmarks-bar', children: [] });
  nodes.set('2', { id: '2', parentId: '0', title: 'Other bookmarks', folderType: 'other', children: [] });
  nodes.get('0').children.push('1', '2');

  // Sample data, laid out like a real setup so the page screenshots well.
  // Add ?long to the address to include long names for testing.
  const longNames = new URLSearchParams(location.search).has('long');
  const imported = add('1', 'Imported');
  const arc = add(imported.id, 'Arc');

  const personal = add(arc.id, '🏡 Personal');
  const admin = add(personal.id, '📅 Admin');
  add(admin.id, 'Gmail', 'https://mail.google.com/mail/u/0/');
  add(admin.id, 'Calendar', 'https://calendar.google.com/calendar/u/0/r');
  add(admin.id, 'Home Automation', 'https://home.google.com/');
  const money = add(admin.id, '🤑 Money');
  add(money.id, 'Fidelity', 'https://www.fidelity.com/');
  add(money.id, 'Monarch', 'https://app.monarchmoney.com/');
  const media = add(personal.id, '📺 Media');
  add(media.id, 'YouTube', 'https://www.youtube.com/');
  add(media.id, 'Spotify', 'https://open.spotify.com/');
  const streaming = add(media.id, '🎬 Streaming');
  add(streaming.id, 'Netflix', 'https://www.netflix.com/');
  add(streaming.id, 'Prime Video', 'https://www.primevideo.com/');
  const social = add(personal.id, '❤️ Social');
  add(social.id, 'Instagram', 'https://www.instagram.com/');
  add(social.id, 'Reddit', 'https://www.reddit.com/');
  const apps = add(personal.id, '📊 Apps');
  add(apps.id, 'Notion', 'https://www.notion.so/');
  add(apps.id, 'Figma', 'https://www.figma.com/');
  const ai = add(personal.id, '💻 AI');
  add(ai.id, 'ChatGPT', 'https://chatgpt.com/');
  add(ai.id, 'Claude', 'https://claude.ai/new');
  add(ai.id, 'Google Gemini', 'https://gemini.google.com/app');

  const work = add(arc.id, '💼 Work');
  const code = add(work.id, '🧑‍💻 Code');
  add(code.id, 'Pull requests', 'https://github.com/pulls');
  add(code.id, 'Actions', 'https://github.com/features/actions');
  if (longNames) add(code.id, 'Quarterly planning document with an extremely long name that will not fit', 'https://example.com/plan');
  const docs = add(work.id, '📝 Docs');
  add(docs.id, 'Team wiki', 'https://www.notion.so/team');
  add(docs.id, 'Roadmap', 'https://linear.app/');
  add(work.id, 'Slack', 'https://app.slack.com/');

  // What the panel would have saved: Personal open in Snowfall, a few folders shut.
  const initialLocal = {
    activeSpaceId: personal.id,
    themes: { [personal.id]: 8, [work.id]: 6 }, // Snowfall, Dusk
    collapsed: { [streaming.id]: true, [social.id]: true, [apps.id]: true },
  };

  const view = (id, deep) => {
    const n = nodes.get(id);
    const parent = n.parentId ? nodes.get(n.parentId) : null;
    const out = { id: n.id, title: n.title, parentId: n.parentId, index: parent ? parent.children.indexOf(id) : 0 };
    if (n.url) out.url = n.url;
    if (n.folderType) out.folderType = n.folderType;
    if (!n.url && deep) out.children = n.children.map((c) => view(c, true));
    return out;
  };
  const must = (id) => {
    if (!nodes.has(id)) throw new Error(`Can't find bookmark for id ${id}`);
    return nodes.get(id);
  };
  const detach = (n) => {
    const p = nodes.get(n.parentId).children;
    p.splice(p.indexOf(n.id), 1);
  };
  const removeDeep = (id) => {
    const n = nodes.get(id);
    (n.children || []).forEach(removeDeep);
    nodes.delete(id);
  };

  const bm = {
    onCreated: ev(), onRemoved: ev(), onChanged: ev(), onMoved: ev(), onChildrenReordered: ev(), onImportEnded: ev(),
    async getTree() { return [view('0', true)]; },
    async getSubTree(id) { must(id); return [view(id, true)]; },
    async getChildren(id) { return must(id).children.map((c) => view(c, false)); },
    async get(id) { must(id); return [view(id, false)]; },
    async search(q) { return [...nodes.values()].filter((n) => n.id !== '0' && n.title === q.title).map((n) => view(n.id, false)); },
    async create({ parentId, index, title, url }) {
      const n = add(parentId, title, url);
      if (index != null) {
        const p = nodes.get(parentId).children;
        p.splice(p.indexOf(n.id), 1);
        p.splice(index, 0, n.id);
      }
      log.push(['bookmarks.create', title]);
      bm.onCreated.fire(n.id, view(n.id));
      return view(n.id);
    },
    async move(id, { parentId, index }) {
      const n = must(id);
      const oldParent = n.parentId;
      const oldIndex = nodes.get(oldParent).children.indexOf(id);
      parentId = parentId || oldParent;
      detach(n);
      const kids = nodes.get(parentId).children;
      if (index == null) index = kids.length;
      else if (parentId === oldParent && index > oldIndex) index--; // Chrome semantics
      kids.splice(index, 0, id);
      n.parentId = parentId;
      log.push(['bookmarks.move', n.title, nodes.get(parentId).title, index]);
      bm.onMoved.fire(id, {});
      return view(id);
    },
    async update(id, { title }) { must(id).title = title; bm.onChanged.fire(id, { title }); return view(id); },
    async remove(id) { const n = must(id); detach(n); removeDeep(id); log.push(['bookmarks.remove', n.title]); bm.onRemoved.fire(id, {}); },
    async removeTree(id) { return bm.remove(id); },
  };

  // ---------- tabs & windows ----------
  let nextTab = 10;
  const tabs = [];
  const mkTab = (windowId, url, title, active = false) => {
    const t = { id: nextTab++, windowId, url, title, active, pinned: false, favIconUrl: '' };
    tabs.push(t);
    return t;
  };
  mkTab(1, 'https://mail.google.com/mail/u/0/', 'Inbox (3)');
  mkTab(1, 'https://calendar.google.com/calendar/u/0/r', 'Calendar');
  mkTab(1, 'https://home.google.com/', 'Google Home');
  mkTab(1, 'https://www.fidelity.com/', 'Fidelity Investments');
  mkTab(1, 'https://www.youtube.com/', 'YouTube');
  mkTab(1, 'https://open.spotify.com/', 'Spotify');
  mkTab(1, 'https://chatgpt.com/', 'ChatGPT');
  mkTab(1, 'https://claude.ai/new', 'Claude', true);
  mkTab(1, 'https://gemini.google.com/app', 'Gemini');
  mkTab(1, 'https://github.com/pulls', 'Pull requests');
  mkTab(1, 'https://app.slack.com/', 'Slack');
  mkTab(1, 'https://news.ycombinator.com/', 'Hacker News');
  mkTab(1, 'https://developer.chrome.com/docs/extensions', 'Chrome Extensions docs');
  mkTab(1, 'https://www.theverge.com/', 'The Verge');
  if (longNames) mkTab(1, 'https://example.com/long', 'A really long article title that keeps going and going so the row overflows the panel');

  const windows = new Map([[1, { id: 1, state: 'maximized' }]]);
  let nextWin = 2;
  const tabsEv = {};
  ['onCreated', 'onRemoved', 'onUpdated', 'onActivated', 'onMoved', 'onAttached', 'onDetached', 'onReplaced'].forEach((k) => (tabsEv[k] = ev()));
  const changed = () => tabsEv.onUpdated.fire();
  const getTab = (id) => {
    const t = tabs.find((x) => x.id === id);
    if (!t) throw new Error(`No tab with id: ${id}`);
    return t;
  };
  const activate = (t) => {
    tabs.filter((x) => x.windowId === t.windowId).forEach((x) => (x.active = false));
    t.active = true;
  };
  const prune = () => {
    for (const id of [...windows.keys()]) {
      if (id !== 1 && !tabs.some((t) => t.windowId === id)) {
        windows.delete(id);
        winApi.onRemoved.fire(id);
      }
    }
  };

  const tabsApi = {
    ...tabsEv,
    async query(q) {
      return clone(tabs.filter((t) => (q.windowId == null || t.windowId === q.windowId) && (q.active == null || t.active === q.active)));
    },
    async get(id) { return clone(getTab(id)); },
    async create({ windowId = 1, url = 'chrome://newtab/', active = true }) {
      const t = mkTab(windowId, url, url.replace(/^https?:\/\//, ''));
      if (active) activate(t);
      log.push(['tabs.create', url, active]);
      tabsEv.onCreated.fire(clone(t));
      return clone(t);
    },
    async duplicate(id) {
      const src = getTab(id);
      const t = mkTab(src.windowId, src.url, src.title);
      activate(t);
      log.push(['tabs.duplicate', id]);
      tabsEv.onCreated.fire(clone(t));
      return clone(t);
    },
    async update(id, props) {
      const t = getTab(id);
      if (props.active) activate(t);
      log.push(['tabs.update', id, props]);
      changed();
      return clone(t);
    },
    async remove(ids) {
      for (const id of [].concat(ids)) {
        tabs.splice(tabs.indexOf(getTab(id)), 1);
        log.push(['tabs.remove', id]);
      }
      prune();
      tabsEv.onRemoved.fire();
    },
    async move(ids, { windowId }) {
      for (const id of [].concat(ids)) {
        const t = getTab(id);
        t.windowId = windowId;
        t.active = false;
      }
      log.push(['tabs.move', ids, windowId]);
      prune();
      tabsEv.onAttached.fire();
    },
  };

  const winApi = {
    onRemoved: ev(),
    async getCurrent() { return clone(windows.get(1)); },
    async get(id) { return clone(windows.get(id)); },
    async update(id, props) {
      Object.assign(windows.get(id), props.state ? { state: props.state } : {});
      log.push(['windows.update', id, props]);
      return clone(windows.get(id));
    },
    async create(props) {
      const w = { id: nextWin++, state: 'normal' };
      windows.set(w.id, w);
      if (props.tabId != null) {
        const t = getTab(props.tabId);
        t.windowId = w.id;
        t.active = true;
      }
      log.push(['windows.create', props]);
      tabsEv.onAttached.fire();
      return clone(w);
    },
  };

  // ---------- storage ----------
  const onChanged = ev();
  const area = (name, initial = {}) => {
    const data = clone(initial);
    return {
      async get(keys) {
        const out = {};
        for (const k of [].concat(keys)) if (k in data) out[k] = clone(data[k]);
        return out;
      },
      async set(obj) {
        const changes = {};
        for (const [k, v] of Object.entries(obj)) {
          changes[k] = { newValue: clone(v) };
          data[k] = clone(v);
        }
        setTimeout(() => onChanged.fire(changes, name), 0);
      },
      _data: data,
    };
  };

  window.chrome = {
    bookmarks: bm,
    tabs: tabsApi,
    windows: winApi,
    storage: { local: area('local', initialLocal), session: area('session'), onChanged },
    // dev/serve.py answers /_favicon/ the way Chrome does for the real extension.
    runtime: { getURL: (p) => location.origin + p },
  };
  window.__mock = { nodes, tabs, windows, log, view };
})();
