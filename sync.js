/* Live-delning via Firebase Realtime Database.
   En styrdator skriver schemat och läget under shows/<kod>/state; andra enheter följer koden.
   Skrivning kräver styrnyckeln, som sparas under keys/<kod> och aldrig kan läsas (se
   database.rules.json). Firebase laddas först när delningen används.
   window.__liveBackend kan ersätta Firebase (används vid test). */
window.Live = (() => {
  const V = '10.12.2', BASE = 'https://www.gstatic.com/firebasejs/' + V + '/';
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = n => { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a].map(x => ABC[x % ABC.length]).join(''); };
  const cfg = () => (window.CM_CONFIG && window.CM_CONFIG.firebase) || null;
  const configured = () => !!window.__liveBackend || !!(cfg() && cfg().databaseURL);
  let bp = null;
  function backend() {
    if (window.__liveBackend) return Promise.resolve(window.__liveBackend);
    if (bp) return bp;
    bp = (async () => {
      if (!configured()) throw new Error('Firebase är inte inställt i config.js.');
      const A = await import(BASE + 'firebase-app.js'), D = await import(BASE + 'firebase-database.js');
      const db = D.getDatabase(A.initializeApp(cfg(), 'cuemanager'));
      const r = p => D.ref(db, p);
      return {
        claim: (code, key) => D.set(r('keys/' + code), key),
        write: (code, key, data) => D.set(r('shows/' + code + '/state'), { pw: key, data, at: D.serverTimestamp() }),
        watch: (code, cb, err) => D.onValue(r('shows/' + code + '/state/data'), s => cb(s.val()), err),
        connected: cb => D.onValue(r('.info/connected'), s => cb(!!s.val()))
      };
    })();
    bp.catch(() => { bp = null; });
    return bp;
  }
  const errorText = e => {
    const m = String(e && (e.code || e.message) || e);
    if (/permission|PERMISSION_DENIED/i.test(m)) return 'Nekad: fel kod eller styrnyckel.';
    if (/Failed to fetch|import|network/i.test(m)) return 'Kunde inte nå Firebase. Kontrollera nätet.';
    return m;
  };
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return { configured, backend, errorText, norm, newCode: () => rnd(6), newKey: () => rnd(16) };
})();
