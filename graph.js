// Builds the Cosmos graph in the browser (used in Google Drive mode, when no PC server is around).
// Mirrors Universe.build in server.py: sections, items, and links / tags / similar / same-day edges.

export const AUTO_RE = /\n*^%% cosmos:auto · managed by Cosmos[^\n]*%%\n[\s\S]*?^%% \/cosmos:auto %%[ \t]*$\n*/gm;
const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const COMMENT_RE = /%%[\s\S]*?%%/g;
const WIKI_RE = /!?\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const TAG_RE = /(?<![\w/&#])#([A-Za-z][\w/-]*)/g;
const WORD_RE = /[a-zà-öø-ÿ]{4,}/g;
const IMAGE = /\.(jpe?g|png|gif|webp|heic|avif|bmp)$/i;
const VIDEO = /\.(mp4|mov|m4v|webm)$/i;
const STOP = new Set(`also been before being between both cannot could didn does doing done down during each either else even ever every from have having here hers herself himself into itself just like made make many more most much must myself never only other ours ourselves over same should some such than that their theirs them themselves then there these they this those through under until very want were what when where which while whom will with would your yours yourself yourselves about above after again against because below further once thing things really still maybe today something anything everything stuff note notes`.split(/\s+/));

export const mediaKind = (name) => (IMAGE.test(name) ? 'photo' : VIDEO.test(name) ? 'video' : null);

export function parseFrontmatter(text) {
  const m = text.match(FM_RE);
  if (!m) return [{}, text];
  const data = {}; let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (key && /^\s*-\s+/.test(line)) {
      const v = line.split('-').slice(1).join('-').trim().replace(/^["']|["']$/g, '');
      if (!Array.isArray(data[key])) data[key] = [];
      data[key].push(v); continue;
    }
    const mm = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (mm) {
      key = mm[1]; const v = mm[2].trim();
      data[key] = v.startsWith('[') && v.endsWith(']')
        ? v.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
        : v.replace(/^["']|["']$/g, '');
    }
  }
  return [data, text.slice(m[0].length)];
}

function parseNote(text) {
  const [fm, body] = parseFrontmatter(text);
  const visible = body.replace(AUTO_RE, '\n').replace(COMMENT_RE, ' ');
  const links = [...visible.matchAll(WIKI_RE)].map((m) => m[1].trim());
  const tags = new Set([...visible.replace(/`[^`]*`/g, ' ').matchAll(TAG_RE)].map((m) => m[1].toLowerCase()));
  let fmt = fm.tags || [];
  if (typeof fmt === 'string') fmt = fmt.split(/[,\s]+/).filter(Boolean);
  fmt.forEach((t) => tags.add(t.replace(/^#/, '').toLowerCase()));
  const plain = visible.replace(WIKI_RE, (m, t) => t.split('/').pop()).replace(/[#>*_`~\-[\]()!|]/g, ' ');
  return { fm, links, tags: [...tags].sort(), plain, excerpt: plain.replace(/\s+/g, ' ').trim().slice(0, 260) };
}

const DEFAULTS = [['rocky', '#4f9dff'], ['gas', '#f4a35c'], ['ringed', '#e8c27a'], ['lava', '#ff5a3c'], ['ice', '#9fe7ff'], ['rocky', '#7cf0a8'], ['gas', '#c08bff'], ['ringed', '#ff8fc8']];

/**
 * files: [{ path: 'Ideas/x.md', text?: string (for .md), mtime: ms }]
 * returns { sections, items, edges } in the same shape as the server's /api/graph
 */
export function buildGraph(files, vault = 'Cosmos') {
  const folders = [...new Set(files.filter((f) => f.path.includes('/')).map((f) => f.path.split('/')[0]))].sort();
  const sections = folders.map((name, i) => {
    const note = files.find((f) => f.path === `${name}/${name}.md`);
    const [fm, body] = note ? parseFrontmatter(note.text || '') : [{}, ''];
    const [kind, color] = DEFAULTS[i % DEFAULTS.length];
    return {
      name, body: fm.body || name, role: fm.cosmos || 'planet', kind: fm.kind || kind, color: fm.color || color,
      holds: fm.holds || 'note', order: parseFloat(fm.order ?? 100 + i) || 0,
      description: body.replace(AUTO_RE, '').replace(COMMENT_RE, '').replace(/^#.*\n/, '').trim().slice(0, 600),
      note: `${name}/${name}.md`,
    };
  }).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const secBy = new Map(sections.map((s) => [s.name, s]));
  const folderNotes = new Set(sections.map((s) => s.note));
  const iso = (ms) => new Date(ms - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const items = [], parsed = new Map(), byName = new Map(), referenced = new Set();
  const mdFiles = files.filter((f) => f.path.endsWith('.md') && !folderNotes.has(f.path));
  for (const f of mdFiles) { const p = parseNote(f.text || ''); parsed.set(f.path, p); if (p.fm.media) referenced.add(p.fm.media); }
  const mediaPaths = new Set(files.filter((f) => mediaKind(f.path)).map((f) => f.path));

  const addItem = (id, title, p, mtime, media) => {
    const section = id.includes('/') ? id.split('/')[0] : '';
    const sec = secBy.get(section);
    let type = p.fm.type || (sec && sec.role !== 'core' ? sec.holds : 'note');
    if (media) type = mediaKind(media) || type;
    items.push({ id, title, section, type, tags: p.tags, excerpt: p.excerpt, media: media || null,
      created: p.fm.created || iso(mtime), mtime: mtime / 1000, core: !sec || sec.role === 'core' });
    byName.set(title.toLowerCase(), id); byName.set(id.slice(0, -3).toLowerCase(), id);
    if (media) { byName.set(media.split('/').pop().toLowerCase(), id); byName.set(media.toLowerCase(), id); }
  };
  for (const f of mdFiles.sort((a, b) => a.path.localeCompare(b.path))) {
    const p = parsed.get(f.path);
    const media = p.fm.media && mediaPaths.has(p.fm.media) ? p.fm.media : null;
    addItem(f.path, f.path.split('/').pop().slice(0, -3), p, f.mtime, media);
  }
  // media without a card yet (the PC app creates cards; until then show the file itself)
  for (const f of files) {
    if (!mediaKind(f.path) || referenced.has(f.path)) continue;
    const parts = f.path.split('/'); const stem = parts.pop().replace(/\.[^.]+$/, '');
    const id = (parts.length ? parts[0] + '/' : '') + stem + '.md';
    if (items.some((i) => i.id === id)) continue;
    const p = { fm: {}, tags: [], excerpt: '', plain: stem, links: [] }; parsed.set(id, p);
    addItem(id, stem, p, f.mtime, f.path); items[items.length - 1].virtual = true;
  }

  const edges = new Map();
  const add = (a, b, kind, w) => {
    if (a === b) return;
    const [s, t] = [a, b].sort(); const k = s + '\n' + t;
    if (!edges.has(k)) edges.set(k, { s, t, kinds: [], w: 0 });
    const e = edges.get(k); if (!e.kinds.includes(kind)) e.kinds.push(kind); e.w = Math.max(e.w, w);
  };
  const ids = new Set(items.map((i) => i.id));
  for (const it of items) for (const target of parsed.get(it.id).links) {
    const t = target.toLowerCase().replace(/\.md$/, '');
    const r = byName.get(t) || byName.get(t.split('/').pop());
    if (r && ids.has(r)) add(it.id, r, 'link', 1);
  }
  const tagGroups = new Map();
  for (const it of items) for (const t of it.tags) { if (!tagGroups.has(t)) tagGroups.set(t, []); tagGroups.get(t).push(it); }
  for (const g of tagGroups.values()) { g.sort((a, b) => a.created.localeCompare(b.created)); g.forEach((a, i) => g.slice(i + 1, i + 3).forEach((b) => add(a.id, b.id, 'tag', 0.6))); }
  for (const [a, list] of similarity(items, parsed)) for (const [b, s] of list) add(a, b, 'similar', Math.round(s * 1000) / 1000);
  const days = new Map();
  for (const it of items) if (it.type === 'photo' || it.type === 'video') { const d = it.created.slice(0, 10); if (!days.has(d)) days.set(d, []); days.get(d).push(it); }
  for (const g of days.values()) { g.sort((a, b) => a.created.localeCompare(b.created)); for (let i = 1; i < g.length; i++) add(g[i - 1].id, g[i].id, 'day', 0.5); }
  return { vault, sections, items, edges: [...edges.values()] };
}

function similarity(items, parsed, top = 3, threshold = 0.14) {
  const docs = new Map();
  for (const it of items) {
    const p = parsed.get(it.id);
    const words = ((it.title + ' ').repeat(2) + p.plain.toLowerCase() + ' ' + it.title.toLowerCase()).match(WORD_RE) || [];
    const toks = words.filter((w) => !STOP.has(w)).map((w) => (w.endsWith('s') && w.length > 4 ? w.slice(0, -1) : w)).concat(it.tags.map((t) => '#' + t));
    if (toks.length) { const c = new Map(); toks.forEach((w) => c.set(w, (c.get(w) || 0) + 1)); docs.set(it.id, c); }
  }
  const n = docs.size; const out = new Map();
  if (n < 2) return out;
  const df = new Map(); for (const c of docs.values()) for (const w of c.keys()) df.set(w, (df.get(w) || 0) + 1);
  const vecs = new Map(), postings = new Map();
  for (const [d, c] of docs) {
    const v = new Map(); let norm = 0;
    for (const [w, tf] of c) { const f = df.get(w); if (f < 2 || f > Math.max(3, 0.35 * n)) continue; const x = (1 + Math.log(tf)) * Math.log((n + 1) / (f + 0.5)); v.set(w, x); norm += x * x; }
    norm = Math.sqrt(norm) || 1;
    for (const [w, x] of v) { v.set(w, x / norm); if (!postings.has(w)) postings.set(w, []); postings.get(w).push([d, x / norm]); }
    vecs.set(d, v);
  }
  for (const [d, v] of vecs) {
    const scores = new Map();
    for (const [w, x] of v) for (const [d2, y] of postings.get(w)) if (d2 !== d) scores.set(d2, (scores.get(d2) || 0) + x * y);
    out.set(d, [...scores].filter(([, s]) => s >= threshold).sort((a, b) => b[1] - a[1]).slice(0, top));
  }
  return out;
}
