// Where Cosmos reads and writes the vault.
//  * ServerStore — the PC app (server.py) is serving this page: the vault is a local folder.
//  * DriveStore  — the page is hosted online: the vault is the "Cosmos" folder in Google Drive,
//                  reached directly with the Google Drive API. Works with the PC switched off.
import { buildGraph, mediaKind, parseFrontmatter, AUTO_RE } from './graph.js';
import config from './config.js';

const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
const nowIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const cleanName = (s) => (s || '').replace(/[<>:"/\\|?*\x00-\x1f#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 120) || 'Untitled';
const GENERIC = /^(image|video|img|photo|upload|untitled|.{0,2})$/i;
const stamp = () => nowIso().replace('T', ' ').replace(/:/g, '') + new Date().getSeconds().toString().padStart(2, '0');

function cardText(kind, mediaPath, mediaName, caption) {
  const tags = [...(caption || '').matchAll(/(?<![\w/&#])#([A-Za-z][\w/-]*)/g)].map((m) => m[1].toLowerCase());
  const body = caption.trim() || '%% Add a caption or #tags here: words help Cosmos connect this to related notes. %%';
  return `---\ntype: ${kind}\nmedia: ${mediaPath}\ncreated: ${nowIso()}\ntags: [${tags.join(', ')}]\n---\n![[${mediaName}]]\n\n${body}\n`;
}

function xhrUpload(method, url, headers, body, onProgress) {
  return new Promise((ok, bad) => {
    const x = new XMLHttpRequest(); x.open(method, url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? ok(x.responseText ? JSON.parse(x.responseText) : {}) : bad(new Error(x.statusText || 'upload failed')));
    x.onerror = () => bad(new Error('network error'));
    x.send(body);
  });
}

// ------------------------------------------------------------------ PC server
class ServerStore {
  mode = 'server';
  pollMs = 5000;
  async api(url, opts) {
    const r = await fetch(url, opts);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
    return r.json();
  }
  async init() { return { ready: true }; }
  graph(v) { return this.api('/api/graph' + (v ? `?v=${v}` : '')); }
  note(id) { return this.api('/api/note?id=' + encodeURIComponent(id)); }
  saveNote(p) { return this.api('/api/note', { method: 'POST', body: JSON.stringify(p) }); }
  remove(id) { return this.api('/api/delete', { method: 'POST', body: JSON.stringify({ id }) }); }
  settings() { return this.api('/api/settings'); }
  upload(file, section, caption, onProgress) {
    const q = new URLSearchParams({ section, name: file.name, caption });
    return xhrUpload('POST', '/api/upload?' + q, {}, file, onProgress);
  }
  async mediaUrl(item) { return '/vault/' + encPath(item.media); }
}

// ------------------------------------------------------------------ Google Drive
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const SCOPE = 'https://www.googleapis.com/auth/drive';

const idb = {
  db: null,
  async open() {
    if (!this.db) this.db = await new Promise((ok, bad) => { const r = indexedDB.open('cosmos', 1); r.onupgradeneeded = () => r.result.createObjectStore('notes'); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
    return this.db;
  },
  async get(k) { try { const db = await this.open(); return await new Promise((ok) => { const r = db.transaction('notes').objectStore('notes').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(undefined); }); } catch { return undefined; } },
  async set(k, v) { try { const db = await this.open(); await new Promise((ok) => { const t = db.transaction('notes', 'readwrite'); t.objectStore('notes').put(v, k); t.oncomplete = ok; t.onerror = ok; }); } catch { /* cache is optional */ } },
};
async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) await fn(list[i++]); })); }

const DEFAULT_WORLDS = [
  ['00 Mission Control', 'cosmos: core\nbody: Dyson Sphere\ncolor: "#ffb86b"\nholds: note\norder: 0', 'The Dyson sphere at the centre of your universe.'],
  ['Notes', 'cosmos: planet\nbody: Terra\nkind: rocky\ncolor: "#4f9dff"\nholds: note\norder: 1', 'An ocean world for everyday notes.'],
  ['Ideas', 'cosmos: planet\nbody: Helios Major\nkind: gas\ncolor: "#f4a35c"\nholds: idea\norder: 2', 'A storm-banded gas giant where ideas churn.'],
  ['Journal', 'cosmos: planet\nbody: Selene\nkind: ice\ncolor: "#9fe7ff"\nholds: journal\norder: 3', 'A quiet ice world for daily entries.'],
  ['Photos', 'cosmos: planet\nbody: Saturnia\nkind: ringed\ncolor: "#e8c27a"\nholds: photo\norder: 4', 'A ringed world of images.'],
  ['Videos', 'cosmos: planet\nbody: Ares\nkind: lava\ncolor: "#ff5a3c"\nholds: video\norder: 5', 'A molten world for clips and recordings.'],
];

class DriveStore {
  mode = 'drive';
  pollMs = 30000;
  files = new Map();   // vault path -> drive file
  folders = new Map(); // vault folder path ('' = root) -> drive id
  urls = new Map();

  // --- sign-in (OAuth redirect flow: works inside an iPhone home-screen app)
  token() { const t = JSON.parse(localStorage.getItem('cosmos.token') || 'null'); return t && t.exp > Date.now() + 60000 ? t.t : null; }
  signIn(silent = false) {
    sessionStorage.setItem('cosmos.silent', silent ? '1' : '0');
    const q = new URLSearchParams({ client_id: config.googleClientId, redirect_uri: location.origin + location.pathname, response_type: 'token', scope: SCOPE, include_granted_scopes: 'true' });
    if (silent) q.set('prompt', 'none');
    const hint = localStorage.getItem('cosmos.email'); if (hint) q.set('login_hint', hint);
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
  }
  signOut() { localStorage.removeItem('cosmos.token'); localStorage.removeItem('cosmos.root'); localStorage.removeItem('cosmos.signedIn'); location.reload(); }
  async init() {
    if (!config.googleClientId) return { ready: false, reason: 'setup' };
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('access_token')) {
      localStorage.setItem('cosmos.token', JSON.stringify({ t: h.get('access_token'), exp: Date.now() + (+h.get('expires_in') || 3600) * 1000 }));
      localStorage.setItem('cosmos.signedIn', '1');
      history.replaceState(null, '', location.pathname + location.search);
    } else if (h.get('error')) history.replaceState(null, '', location.pathname + location.search);
    if (this.token()) return { ready: true };
    // signed in before and the hour-long token ran out: renew quietly, once
    if (localStorage.getItem('cosmos.signedIn') && !h.get('error') && sessionStorage.getItem('cosmos.silent') !== '1') { this.signIn(true); return { ready: false, reason: 'redirecting' }; }
    return { ready: false, reason: 'signin' };
  }
  async req(url, opts = {}, raw = false) {
    const t = this.token();
    if (!t) { this.signIn(true); throw new Error('Signing in again…'); }
    const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + t } });
    if (r.status === 401) { localStorage.removeItem('cosmos.token'); this.signIn(true); throw new Error('Signing in again…'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || r.statusText);
    return raw ? r : r.json();
  }
  json(method, url, body) { return this.req(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  createFolder(name, parent) { return this.json('POST', `${API}/files?fields=id`, { name, mimeType: FOLDER, parents: [parent] }).then((r) => r.id); }
  createFile(name, parent, blob) {
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify({ name, parents: [parent] })], { type: 'application/json' }));
    form.append('file', blob);
    return this.req(`${UP}/files?uploadType=multipart&fields=id`, { method: 'POST', body: form });
  }

  async root() {
    let id = localStorage.getItem('cosmos.root');
    if (id) return id;
    const name = config.driveFolder.replace(/'/g, "\\'");
    const r = await this.req(`${API}/files?` + new URLSearchParams({ q: `name='${name}' and mimeType='${FOLDER}' and trashed=false and 'root' in parents`, fields: 'files(id)' }));
    if (r.files.length) id = r.files[0].id;
    else { // first run without the PC: create an empty universe
      id = await this.createFolder(config.driveFolder, 'root');
      for (const [folder, fm, desc] of DEFAULT_WORLDS) {
        const fid = await this.createFolder(folder, id);
        await this.createFile(`${folder}.md`, fid, new Blob([`---\n${fm}\n---\n# ${folder}\n\n${desc}\n`], { type: 'text/markdown' }));
      }
    }
    localStorage.setItem('cosmos.root', id);
    return id;
  }
  async listAll() {
    const root = await this.root();
    const files = []; const folders = new Map([['', root]]); let level = [['', root]];
    while (level.length) {
      const next = [];
      await pool(level, 6, async ([path, id]) => {
        let pageToken;
        do {
          const q = { q: `'${id}' in parents and trashed=false`, fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,size,thumbnailLink)', pageSize: '1000' };
          if (pageToken) q.pageToken = pageToken;
          const r = await this.req(`${API}/files?` + new URLSearchParams(q));
          for (const f of r.files) {
            if (f.name.startsWith('.')) continue;
            const p = path ? `${path}/${f.name}` : f.name;
            if (f.mimeType === FOLDER) { folders.set(p, f.id); next.push([p, f.id]); } else files.push({ ...f, path: p, mtime: Date.parse(f.modifiedTime) });
          }
          pageToken = r.nextPageToken;
        } while (pageToken);
      });
      level = next;
    }
    this.folders = folders; this.files = new Map(files.map((f) => [f.path, f]));
    return files;
  }
  async readText(f) {
    const c = await idb.get(f.id);
    if (c && c.m === f.modifiedTime) return c.text;
    const text = await (await this.req(`${API}/files/${f.id}?alt=media`, {}, true)).text();
    idb.set(f.id, { m: f.modifiedTime, text });
    return text;
  }
  async graph(v) {
    const files = (await this.listAll()).filter((f) => f.path.endsWith('.md') || mediaKind(f.path));
    const sig = files.map((f) => f.path + f.modifiedTime).sort().join('|');
    let h = 0; for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) | 0;
    const version = String(h >>> 0);
    if (v && v === version) return { same: true, version };
    await pool(files.filter((f) => f.path.endsWith('.md')), 8, async (f) => { f.text = await this.readText(f); });
    return { ...buildGraph(files, config.driveFolder), version };
  }
  async note(id) {
    const f = this.files.get(id);
    if (!f) { const media = [...this.files.keys()].find((p) => mediaKind(p) && p.replace(/\.[^.]+$/, '').endsWith(id.slice(0, -3).split('/').pop())); return { id, content: media ? `![[${media.split('/').pop()}]]\n` : '' }; }
    return { id, content: (await this.readText(f)).replace(AUTO_RE, '\n').trimEnd() + '\n' };
  }
  uniqueName(folderPath, name) {
    const has = (n) => this.files.has(folderPath ? `${folderPath}/${n}` : n);
    if (!has(name)) return name;
    const dot = name.lastIndexOf('.'); return `${name.slice(0, dot)} ${stamp()}${name.slice(dot)}`;
  }
  async saveNote({ id, title, content, section, type }) {
    content = content.replace(AUTO_RE, '\n').trimEnd() + '\n';
    const f = id && this.files.get(id);
    if (f) {
      await this.req(`${UP}/files/${f.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'text/markdown' }, body: content });
      const t = cleanName(title);
      if (title && `${t}.md` !== f.name) { await this.json('PATCH', `${API}/files/${f.id}`, { name: `${t}.md` }); return { id: id.replace(/[^/]+$/, `${t}.md`) }; }
      return { id };
    }
    if (type && !content.startsWith('---')) content = `---\ntype: ${type}\ncreated: ${nowIso()}\n---\n` + content;
    const parent = section ? this.folders.get(section) : await this.root();
    const name = this.uniqueName(section, cleanName(title) + '.md');
    await this.createFile(name, parent, new Blob([content], { type: 'text/markdown' }));
    return { id: section ? `${section}/${name}` : name };
  }
  async upload(file, section, caption, onProgress) {
    const kind = mediaKind(file.name) || (file.type.startsWith('video') ? 'video' : 'photo');
    const sectionId = section ? this.folders.get(section) : await this.root();
    const mediaPath = section ? `${section}/media` : 'media';
    let mediaId = this.folders.get(mediaPath);
    if (!mediaId) { mediaId = await this.createFolder('media', sectionId); this.folders.set(mediaPath, mediaId); }
    const ext = file.name.match(/\.[^.]+$/)?.[0].toLowerCase() || '.jpg';
    let stem = cleanName(file.name.replace(/\.[^.]+$/, ''));
    if (GENERIC.test(stem)) stem = `${kind === 'video' ? 'Video' : 'Photo'} ${stamp()}`;
    const name = this.uniqueName(mediaPath, stem + ext);
    const init = await this.req(`${UP}/files?uploadType=resumable`, {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': file.type || 'application/octet-stream' },
      body: JSON.stringify({ name, parents: [mediaId] }),
    }, true);
    await xhrUpload('PUT', init.headers.get('Location'), {}, file, onProgress);
    const cardName = this.uniqueName(section, name.replace(/\.[^.]+$/, '') + '.md');
    await this.createFile(cardName, sectionId, new Blob([cardText(kind, `${mediaPath}/${name}`, name, caption)], { type: 'text/markdown' }));
    return { id: section ? `${section}/${cardName}` : cardName };
  }
  async remove(id) {
    const f = this.files.get(id);
    if (f) {
      const [fm] = parseFrontmatter(await this.readText(f));
      if (fm.media && this.files.get(fm.media)) await this.json('PATCH', `${API}/files/${this.files.get(fm.media).id}`, { trashed: true });
      await this.json('PATCH', `${API}/files/${f.id}`, { trashed: true });
    }
    return { ok: true };
  }
  async mediaUrl(item, size = 'full') {
    const f = this.files.get(item.media);
    if (!f) throw new Error('missing media');
    const key = item.media + '|' + size;
    if (this.urls.has(key)) return this.urls.get(key);
    let blob = null;
    const wantThumb = size === 'thumb' || item.type === 'photo';
    if (wantThumb && f.thumbnailLink) {
      try { const r = await fetch(f.thumbnailLink.replace(/=s\d+$/, size === 'thumb' ? '=s384' : '=s2000')); if (r.ok) blob = await r.blob(); } catch { /* fall back below */ }
    }
    if (!blob && (size !== 'thumb' || item.type === 'photo')) blob = await (await this.req(`${API}/files/${f.id}?alt=media`, {}, true)).blob();
    if (!blob) throw new Error('no thumbnail yet');
    const url = URL.createObjectURL(blob); this.urls.set(key, url); return url;
  }
}

export async function createStore() {
  try {
    const r = await fetch('/api/ping', { cache: 'no-store' });
    if (r.ok && (await r.json()).cosmos) return new ServerStore();
  } catch { /* not served by the PC app */ }
  return new DriveStore();
}
export { config };
