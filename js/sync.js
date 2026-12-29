// Upload workout reports to a private GitHub repo (Markdown + JSON per workout).
// The token lives only on this device, outside the main data, so it never ends up in a backup file.
import { DEMO } from './demo.js';
import { store, save } from './store.js';
import { buildJSON, reportPath, buildActivityReport, buildActivityJSON, activityPath, activityFromJSON, sessionFromJSON } from './report.js';

const TOKEN_KEY = 'kanitrain.ghToken';
const API = 'https://api.github.com';
export const DEFAULT_REPO = 'kanirasta/kanitrain-logs';

const get = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const set = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };

const st = () => { const s = (store.s.sync ||= { repo: DEFAULT_REPO, queue: [], lastOkAt: null, error: null }); s.deletes ||= []; return s; };
let busy = null;
let onChange = () => {};

function b64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function gh(path, opts = {}, accept = 'application/vnd.github+json') {
  if (DEMO) throw new Error('demo'); // made-up data never leaves the device
  const res = await fetch(API + path, {
    ...opts,
    headers: { Authorization: `Bearer ${sync.token()}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body };
}

async function putFile(path, text, message, sha) {
  const enc = path.split('/').map(encodeURIComponent).join('/');
  const send = s => gh(`/repos/${st().repo}/contents/${enc}`, { method: 'PUT', body: JSON.stringify({ message, content: b64(text), ...(s ? { sha: s } : {}) }) });
  let res = await send(sha);
  // File already there (or our sha is stale): fetch its sha and try once more.
  if (res.status === 409 || res.status === 422) {
    const cur = await gh(`/repos/${st().repo}/contents/${enc}`);
    if (cur.ok && cur.body.sha) res = await send(cur.body.sha);
  }
  if (!res.ok) { const e = new Error(res.body.message || 'HTTP ' + res.status); e.status = res.status; throw e; }
  return res.body.content && res.body.content.sha;
}

async function deleteFile(path, sha) {
  const enc = path.split('/').map(encodeURIComponent).join('/');
  const url = `/repos/${st().repo}/contents/${enc}`;
  const send = s => gh(url, { method: 'DELETE', body: JSON.stringify({ message: `Delete ${path.split('/').pop()}`, sha: s }) });
  let s = sha;
  if (!s) { const cur = await gh(url); if (cur.status === 404) return; s = cur.body.sha; }
  let res = await send(s);
  if (res.status === 409 || res.status === 422) {
    const cur = await gh(url);
    if (cur.status === 404) return;
    if (cur.ok && cur.body.sha) res = await send(cur.body.sha);
  }
  if (res.status === 404) return; // already gone
  if (!res.ok) { const e = new Error(res.body.message || 'HTTP ' + res.status); e.status = res.status; throw e; }
}

async function uploadSession(sess) {
  const base = sess.syncPath || (sess.syncPath = reportPath(sess));
  const msg = `Workout ${sess.start.slice(0, 10)} ${sess.dayId}`;
  const shas = sess.syncSha || {};
  shas.md = await putFile(base + '.md', sess.report || '', msg, shas.md);
  shas.json = await putFile(base + '.json', JSON.stringify(buildJSON(sess), null, 2) + '\n', msg, shas.json);
  sess.syncSha = shas;
  sess.syncedAt = new Date().toISOString();
}

// Runs and swims: same idea, under activities/.
async function uploadActivity(a) {
  const base = a.syncPath || (a.syncPath = activityPath(a));
  const msg = `${a.type === 'swim' ? 'Swim' : 'Run'} ${a.date}`;
  const shas = a.syncSha || {};
  shas.md = await putFile(base + '.md', buildActivityReport(a), msg, shas.md);
  shas.json = await putFile(base + '.json', JSON.stringify(buildActivityJSON(a), null, 2) + '\n', msg, shas.json);
  a.syncSha = shas;
  a.syncedAt = new Date().toISOString();
}
const findItem = id => store.s.sessions.find(x => x.id === id) || (store.s.activities || []).find(x => x.id === id);

async function rawFile(path) {
  if (DEMO) throw new Error('demo');
  const enc = path.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${API}/repos/${st().repo}/contents/${enc}`, {
    headers: { Authorization: `Bearer ${sync.token()}`, Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
  return res.text();
}
let pulling = null;
const PULL_EVERY = 10 * 60 * 1000;

export const sync = {
  token: () => get(TOKEN_KEY),
  setToken(v) { if (!DEMO) set(TOKEN_KEY, (v || '').trim()); },
  repo: () => st().repo,
  setRepo(v) { st().repo = (v || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '') || DEFAULT_REPO; save(); },
  enabled() { return !DEMO && !!(this.token() && st().repo); },
  state: st,
  pending: () => st().queue.length + st().deletes.length,
  onChange(fn) { onChange = fn; },
  enqueue(id) { const q = st().queue; if (!q.includes(id)) q.push(id); save(); },
  // Forget a deleted workout: drop it from the upload queue and remove its files from GitHub if they were uploaded.
  remove(sess) {
    const s = st();
    s.queue = s.queue.filter(id => id !== sess.id);
    if (sess.syncedAt && sess.syncPath) s.deletes.push({ path: sess.syncPath, md: sess.syncSha?.md || null, json: sess.syncSha?.json || null });
    save();
  },
  enqueueAll() { for (const s of [...store.s.sessions, ...(store.s.activities || [])]) if (!s.syncedAt) this.enqueue(s.id); },

  // Upload everything waiting. Stops at the first failure and keeps the rest for later.
  flush() {
    if (busy) return busy;
    if (!this.enabled() || (!st().queue.length && !st().deletes.length)) return Promise.resolve();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve();
    busy = (async () => {
      const s = st();
      try {
        while (s.deletes.length) {
          const d = s.deletes[0];
          await deleteFile(d.path + '.md', d.md);
          await deleteFile(d.path + '.json', d.json);
          s.deletes.shift(); save();
        }
        while (s.queue.length) {
          const id = s.queue[0];
          const item = findItem(id);
          if (item && item.dayId) await uploadSession(item);
          else if (item) await uploadActivity(item);
          s.queue.shift();
          s.lastOkAt = new Date().toISOString(); s.error = null;
          save();
        }
      } catch (e) {
        s.error = e.status === 401 ? 'auth' : e.status === 403 || e.status === 404 ? 'access' : e.status ? 'other' : 'offline';
        s.errorDetail = e.message;
        save();
      } finally {
        busy = null;
        onChange();
      }
    })();
    return busy;
  },

  // Load workouts, runs and swims saved from another device (iPad, a new phone).
  // Anything we loaded before and that is gone from GitHub (deleted elsewhere) is dropped here too.
  pull(force = false) {
    if (pulling) return pulling;
    if (!this.enabled() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return Promise.resolve(0);
    const s = st();
    if (!force && s.pulledAt && Date.now() - new Date(s.pulledAt).getTime() < PULL_EVERY) return Promise.resolve(0);
    pulling = (async () => {
      let added = 0, changed = false;
      try {
        await this.flush(); // our own deletes and uploads first
        const tree = await gh(`/repos/${s.repo}/git/trees/HEAD?recursive=1`);
        if (tree.status === 409 || tree.status === 404) { s.pulledAt = new Date().toISOString(); save(); return 0; } // empty repo
        if (!tree.ok) throw Object.assign(new Error(tree.body.message || 'HTTP ' + tree.status), { status: tree.status });
        const files = new Set((tree.body.tree || []).filter(f => f.type === 'blob').map(f => f.path));
        const pendingDel = new Set(s.deletes.map(d => d.path));
        const sessions = store.s.sessions, acts = store.s.activities || (store.s.activities = []);
        const have = new Set([...sessions, ...acts].map(x => x.syncPath).filter(Boolean));
        const ids = new Set([...sessions, ...acts].map(x => x.id));
        for (const f of files) {
          const m = f.match(/^(workouts|activities)\/\d{4}\/.+\.json$/);
          if (!m) continue;
          const base = f.slice(0, -5);
          if (have.has(base) || pendingDel.has(base)) continue;
          let j; try { j = JSON.parse(await rawFile(f)); } catch (e) { if (e.status) throw e; continue; }
          if (!j || !j.id || ids.has(j.id)) continue;
          const meta = { syncPath: base, syncedAt: new Date().toISOString(), imported: true };
          if (j.schema === 'kanitrain.session/1') {
            const md = files.has(base + '.md') ? await rawFile(base + '.md').catch(() => '') : '';
            sessions.push({ ...sessionFromJSON(j, md), ...meta });
          } else if (j.schema === 'kanitrain.activity/1') acts.push({ ...activityFromJSON(j), ...meta });
          else continue;
          ids.add(j.id); added++; changed = true;
        }
        // Loaded earlier, now deleted on GitHub.
        const gone = x => x.imported && x.syncPath && !files.has(x.syncPath + '.json') && !s.queue.includes(x.id);
        const before = sessions.length + acts.length;
        store.s.sessions = sessions.filter(x => !gone(x));
        store.s.activities = acts.filter(x => !gone(x));
        if (store.s.sessions.length + store.s.activities.length !== before) changed = true;
        if (changed) store.s.sessions.sort((a, b) => a.start.localeCompare(b.start));
        s.pulledAt = new Date().toISOString(); s.pullError = null;
      } catch (e) {
        s.pullError = e.status === 401 ? 'auth' : e.status ? 'access' : 'offline';
      } finally {
        save(); pulling = null;
        if (changed) onChange();
      }
      return added;
    })();
    return pulling;
  },

  // Check the token can write to the repo.
  async test() {
    try {
      const res = await gh(`/repos/${st().repo}`);
      if (res.status === 401) return 'auth';
      if (!res.ok) return 'access';
      if (res.body.permissions && !res.body.permissions.push) return 'readonly';
      return res.body.private ? 'ok' : 'public';
    } catch { return 'offline'; }
  },
};
