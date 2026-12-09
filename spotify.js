/* Spotify Web API direkt från webbläsaren (Authorization Code med PKCE).
   Ingen klienthemlighet och ingen server: inloggningen sparas bara på den här enheten.
   Själva ljudet spelas i Spotify-appen på den enhet som väljs. Bygger på Cueify 0.6.3. */
window.Spotify = (() => {
  const SCOPE = [
    'user-read-playback-state',
    'user-modify-playback-state',
    'playlist-read-private',
    'playlist-read-collaborative'
  ].join(' ');
  const API = 'https://api.spotify.com/v1';
  const TOKEN_URL = 'https://accounts.spotify.com/api/token';
  const KEY = 'cm_sp_auth';
  const CID_KEY = 'cm_sp_cid';
  const MAX_TRACKS = 200;

  // En Spotify-app som inte spelat något sedan start tar emot kommandon men ignorerar play
  const IDLE_HINT = 'Spela valfri låt en kort stund direkt i Spotify-appen på enheten (eller starta om Spotify) och försök igen.';

  let auth = null;
  try { auth = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}

  const redirectUri = () => location.origin + location.pathname;
  const clientId = () => (window.CM_CONFIG && CM_CONFIG.spotifyClientId) || localStorage.getItem(CID_KEY) || '';
  const setClientId = id => localStorage.setItem(CID_KEY, id.trim());
  const saveAuth = a => { auth = a; if (a) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); };

  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const randomText = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

  async function login() {
    if (!clientId()) throw new Error('Ange Client ID först.');
    const verifier = randomText(48), state = randomText(12);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem('cm_sp_pkce', JSON.stringify({ verifier, state }));
    location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
      response_type: 'code', client_id: clientId(), scope: SCOPE, redirect_uri: redirectUri(),
      code_challenge_method: 'S256', code_challenge: challenge, state
    });
  }

  async function tokenRequest(params) {
    const r = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId(), ...params })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.error || 'Inloggningen misslyckades');
    saveAuth({
      access: j.access_token,
      refresh: j.refresh_token || (auth && auth.refresh),
      exp: Date.now() + (j.expires_in - 60) * 1000
    });
  }

  // Körs vid sidladdning: tar emot koden när Spotify skickar tillbaka webbläsaren
  async function handleRedirect() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return null;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('cm_sp_pkce')); } catch (e) {}
    sessionStorage.removeItem('cm_sp_pkce');
    history.replaceState(null, '', redirectUri());
    if (q.has('error')) return 'Spotify-inloggningen avbröts (' + q.get('error') + ').';
    if (!saved || saved.state !== q.get('state')) return 'Inloggningen kunde inte verifieras. Försök igen.';
    try {
      await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), code_verifier: saved.verifier });
      return 'ok';
    } catch (e) { return e.message; }
  }

  async function token() {
    if (!auth) throw Object.assign(new Error('Inte inloggad på Spotify.'), { reason: 'NO_AUTH' });
    if (Date.now() > auth.exp) {
      try { await tokenRequest({ grant_type: 'refresh_token', refresh_token: auth.refresh }); }
      catch (e) { saveAuth(null); throw Object.assign(new Error('Spotify-inloggningen har gått ut. Logga in igen.'), { reason: 'NO_AUTH' }); }
    }
    return auth.access;
  }

  async function api(method, path, { query, body } = {}, retry = true) {
    const url = API + path + (query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null)) : '');
    const r = await fetch(url, {
      method,
      headers: { Authorization: 'Bearer ' + await token(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    if (r.status === 401 && retry) { auth.exp = 0; return api(method, path, { query, body }, false); }
    if (r.status === 204 || r.status === 202) return null;
    const text = await r.text();
    let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) {}
    if (!r.ok) {
      const err = (j && j.error) || {};
      throw Object.assign(new Error(err.message || ('HTTP ' + r.status)), { status: r.status, reason: err.reason || '' });
    }
    return j;
  }

  function errorText(e) {
    if (e.reason === 'PREMIUM_REQUIRED') return 'Spotify-kontot behöver Premium för att appen ska kunna styra uppspelningen.';
    if (e.reason === 'NO_ACTIVE_DEVICE' || e.status === 404) return 'Spotify hittar ingen aktiv enhet. ' + IDLE_HINT;
    if (e.reason === 'NO_AUTH') return e.message;
    if (e instanceof TypeError) return 'Når inte Spotify. Kontrollera nätverket.';
    return 'Spotify svarade med fel: ' + e.message;
  }

  const playlistId = link => {
    link = String(link || '').trim();
    const m = link.match(/playlist[/:]([A-Za-z0-9]+)/);
    if (m) return m[1];
    return /^[A-Za-z0-9]{22}$/.test(link) ? link : null;
  };

  async function loadPlaylist(id) {
    const meta = await api('GET', '/playlists/' + id, { query: { fields: 'name' } });
    const tracks = [];
    // Sedan Spotifys ändringar 2026 finns låtarna bara under /items, och för appar i
    // utvecklingsläge bara i spellistor som den inloggade äger eller samarbetar på
    for (let offset = 0; offset < MAX_TRACKS; offset += 50) {
      const page = await api('GET', '/playlists/' + id + '/items', { query: { limit: 50, offset, additional_types: 'track' } });
      for (const entry of page.items || []) {
        const t = entry.item || entry.track;
        if (!t || !t.uri || t.is_local) continue;  // lokala filer går inte att spela via API:t
        tracks.push({ uri: t.uri, name: t.name, artist: (t.artists || []).map(a => a.name).join(', '), ms: t.duration_ms });
      }
      if (!page.next) break;
    }
    return { id, name: meta.name, tracks };
  }

  const devices = async () => ((await api('GET', '/me/player/devices')) || {}).devices || [];
  const state = () => api('GET', '/me/player');

  async function pause(device) {
    // Spotify svarar "Restriction violated" när spelaren redan står still. Målet är då redan nått.
    try { await api('PUT', '/me/player/pause', { query: { device_id: device } }); }
    catch (e) { if (!/restriction violated/i.test(e.message)) throw e; }
  }

  // Startas låten som lös URI tömmer Spotify-appen spelaren i stället för att spela,
  // så den startas alltid inifrån spellistan
  const play = (device, playlist, uri, startMs) => api('PUT', '/me/player/play', {
    query: { device_id: device },
    body: { context_uri: 'spotify:playlist:' + playlist, offset: { uri }, position_ms: startMs || 0 }
  });
  const resume = device => api('PUT', '/me/player/play', { query: { device_id: device } });
  // samma som ⏭ i Spotify-appen: kön, blanda och upprepa lämnas som de är
  const next = device => api('POST', '/me/player/next', { query: { device_id: device } });
  const seek = (device, ms) => api('PUT', '/me/player/seek', { query: { device_id: device, position_ms: Math.round(ms) } });
  const volume = (device, v) => api('PUT', '/me/player/volume', { query: { device_id: device, volume_percent: v } });
  const wake = device => api('PUT', '/me/player', { body: { device_ids: [device], play: false } });

  // Spotify svarar OK även när enheten struntar i kommandot, så kontrollera att den spelar
  async function waitUntilPlaying(timeout = 2000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const s = await state();
      if (s && s.is_playing) return true;
      await new Promise(r => setTimeout(r, 150));
    }
    return false;
  }

  return {
    IDLE_HINT, redirectUri, clientId, setClientId, login, handleRedirect,
    loggedIn: () => !!auth, logout: () => saveAuth(null),
    me: () => api('GET', '/me'), errorText, playlistId, loadPlaylist, devices, state,
    pause, play, resume, next, seek, volume, wake, waitUntilPlaying
  };
})();
