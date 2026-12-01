/* Showmapp: en vanlig mapp (t.ex. i OneDrive) med eventets ljudfiler och schemat.
   Webbläsaren får läsa och skriva i mappen efter att användaren valt den. Filerna kopieras inte
   och skickas ingenstans. Kräver Chrome eller Edge (File System Access API). */
window.Showmapp = (() => {
  const AUDIO = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm)$/i;
  const SHOW = 'show.cuemanager';
  let dir = null, files = new Map(), state = 'none'; // none | needs-permission | ready

  /* mappens "handtag" sparas i IndexedDB så att mappen kan öppnas igen nästa gång */
  const db = () => new Promise((ok, no) => {
    const r = indexedDB.open('cuemanager', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const idb = async (mode, fn) => {
    const d = await db();
    return new Promise((ok, no) => {
      const tx = d.transaction('kv', mode), req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => ok(req.result); tx.onerror = () => no(tx.error);
    });
  };
  const idbGet = k => idb('readonly', s => s.get(k));
  const idbSet = (k, v) => idb('readwrite', s => s.put(v, k));

  async function scan() {
    const found = new Map();
    async function walk(d, prefix, depth) {
      for await (const [name, h] of d.entries()) {
        if (h.kind === 'file' && AUDIO.test(name)) found.set(prefix + name, h);
        else if (h.kind === 'directory' && depth < 3 && !name.startsWith('.')) await walk(h, prefix + name + '/', depth + 1);
      }
    }
    await walk(dir, '', 0);
    files = found;
  }

  async function pick() {
    if (!window.showDirectoryPicker) throw new Error('Webbläsaren kan inte öppna mappar. Använd Chrome eller Edge.');
    dir = await showDirectoryPicker({ id: 'cm-showmapp', mode: 'readwrite' });
    try { await idbSet('dir', dir); } catch (e) {}
    await scan(); state = 'ready';
  }

  async function restore() {
    let h = null;
    try { h = await idbGet('dir'); } catch (e) {}
    if (!h) return;
    dir = h;
    if (await h.queryPermission({ mode: 'readwrite' }) === 'granted') { await scan(); state = 'ready'; }
    else state = 'needs-permission';
  }

  // Måste anropas från ett klick: webbläsaren frågar om tillgång igen efter omstart
  async function reconnect() {
    if (!dir) return pick();
    if (await dir.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('Fick inte tillgång till mappen.');
    await scan(); state = 'ready';
  }

  async function file(path) { const h = files.get(path); return h ? h.getFile() : null; }

  async function saveShow(obj) {
    const fh = await dir.getFileHandle(SHOW, { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(obj, null, 1));
    await w.close();
  }
  async function loadShow() {
    try { const fh = await dir.getFileHandle(SHOW); return JSON.parse(await (await fh.getFile()).text()); }
    catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  }

  return {
    SHOW, supported: !!window.showDirectoryPicker,
    get state() { return state; }, get name() { return dir ? dir.name : ''; },
    list: () => [...files.keys()].sort((a, b) => a.localeCompare(b, 'sv')),
    has: p => files.has(p), file, pick, restore, reconnect, rescan: scan, saveShow, loadShow
  };
})();
