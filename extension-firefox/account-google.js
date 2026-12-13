// Cuenta Google sin Firebase: login, logout, token y sincronización en Drive (carpeta de la app).
(() => {
  const api = globalThis.browser?.runtime ? browser : chrome;
  const SCOPES = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/drive.appdata'];
  const FILE = 'sync-data.json', FOLDER = '.mi-estudio', STORE = 'googleAccount';
  const SYNC_KEYS = ['ai', 'autoSettings', 'userProfile'];
  const isChromeIdentity = () => !!(globalThis.chrome?.identity?.getAuthToken) && !globalThis.browser?.runtime?.getBrowserInfo;
  const clientId = () => api.runtime.getManifest().oauth2?.client_id || '';

  // Cifrado AES-GCM con clave no exportable guardada en IndexedDB (nunca texto plano en storage).
  function idb() {
    return new Promise((ok, ko) => { const r = indexedDB.open('mi-estudio-keys', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  }
  async function cryptoKey() {
    const db = await idb();
    const get = () => new Promise(ok => { const q = db.transaction('k').objectStore('k').get('main'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); });
    let key = await get();
    if (!key) {
      key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await new Promise(ok => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').put(key, 'main'); t.oncomplete = ok; });
    }
    return key;
  }
  const b64 = u8 => btoa(String.fromCharCode(...u8)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function encrypt(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cryptoKey(), new TextEncoder().encode(JSON.stringify(obj)));
    return { iv: b64(iv), data: b64(new Uint8Array(data)) };
  }
  async function decrypt(box) {
    if (!box?.iv) return null;
    try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await cryptoKey(), unb64(box.data)))); } catch { return null; }
  }
  const saveSession = async s => api.storage.local.set({ [STORE]: await encrypt(s) });
  const loadSession = async () => decrypt((await api.storage.local.get(STORE))[STORE]);

  async function interactiveToken(interactive) {
    if (isChromeIdentity()) {
      return new Promise((ok, ko) => chrome.identity.getAuthToken({ interactive, scopes: SCOPES }, t => {
        const err = chrome.runtime.lastError; if (err || !t) ko(new Error(err?.message || 'No se pudo obtener el token de Google.')); else ok({ token: typeof t === 'string' ? t : t.token, expires: Date.now() + 50 * 60e3 });
      }));
    }
    if (!clientId()) throw new Error('Falta configurar el client_id de Google (ver LEEME.txt).');
    const redirect = api.identity.getRedirectURL();
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: clientId(), response_type: 'token', redirect_uri: redirect, scope: SCOPES.join(' '), prompt: interactive ? 'select_account' : 'none' });
    const back = await api.identity.launchWebAuthFlow({ url, interactive });
    const p = new URLSearchParams(new URL(back).hash.slice(1));
    if (!p.get('access_token')) throw new Error(p.get('error') || 'Inicio de sesión cancelado.');
    return { token: p.get('access_token'), expires: Date.now() + (Number(p.get('expires_in')) || 3600) * 1000 - 60e3 };
  }

  async function gfetch(url, opts = {}, retry = true) {
    const s = await getToken();
    const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + s, ...(opts.headers || {}) } });
    if (r.status === 401 && retry) { await refreshToken(true); return gfetch(url, opts, false); }
    if (!r.ok) throw new Error('Google respondió ' + r.status);
    return r;
  }

  async function login() {
    const t = await interactiveToken(true);
    const info = await (await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + t.token } })).json();
    const session = { ...t, name: info.name || '', email: info.email || '', picture: info.picture || '' };
    await saveSession(session);
    return { name: session.name, email: session.email, picture: session.picture, remoteExists: !!(await findFile()) };
  }
  async function logout() {
    const s = await loadSession();
    if (s?.token) {
      if (isChromeIdentity()) await new Promise(ok => chrome.identity.removeCachedAuthToken({ token: s.token }, ok));
      fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(s.token), { method: 'POST' }).catch(() => {});
    }
    await api.storage.local.remove(STORE);
  }
  async function refreshToken(force) {
    const s = await loadSession(); if (!s) throw new Error('No hay sesión iniciada.');
    if (force && isChromeIdentity()) await new Promise(ok => chrome.identity.removeCachedAuthToken({ token: s.token }, ok));
    const t = await interactiveToken(false);
    await saveSession({ ...s, ...t }); return t.token;
  }
  async function getToken() {
    const s = await loadSession(); if (!s) throw new Error('No hay sesión iniciada.');
    return s.expires > Date.now() ? s.token : refreshToken(false);
  }
  async function user() { const s = await loadSession(); return s ? { name: s.name, email: s.email, picture: s.picture } : null; }

  // Drive: appDataFolder es la carpeta oculta y privada de la app; dentro se usa ".mi-estudio/sync-data.json".
  async function folderId() {
    const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const found = (await (await gfetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id)`)).json()).files?.[0];
    if (found) return found.id;
    return (await (await gfetch('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder', parents: ['appDataFolder'] }) })).json()).id;
  }
  async function findFile() {
    const q = encodeURIComponent(`name='${FILE}' and trashed=false`);
    return (await (await gfetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`)).json()).files?.[0] || null;
  }
  async function pull() {
    const f = await findFile(); if (!f) return null;
    const data = await (await gfetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`)).json();
    const set = {}; SYNC_KEYS.forEach(k => { if (data?.[k] !== undefined) set[k] = data[k]; });
    await api.storage.local.set({ ...set, googleLastSync: Date.now() });
    return data;
  }
  async function push() {
    const local = await api.storage.local.get(SYNC_KEYS);
    const body = JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), ...local });
    const f = await findFile(), boundary = 'mi-estudio' + Date.now();
    const meta = f ? {} : { name: FILE, parents: [await folderId()] };
    const multipart = `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    await gfetch(`https://www.googleapis.com/upload/drive/v3/files${f ? '/' + f.id : ''}?uploadType=multipart`, { method: f ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body: multipart });
    await api.storage.local.set({ googleLastSync: Date.now() });
  }

  // Sincronización automática (con espera) al cambiar ajustes importantes.
  let timer = 0;
  function watch() {
    api.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local' || !SYNC_KEYS.some(k => k in ch)) return;
      clearTimeout(timer); timer = setTimeout(async () => { if (await loadSession()) push().catch(() => {}); }, 4000);
    });
  }

  globalThis.MiEstudioGoogle = { login, logout, getToken, refreshToken, user, pull, push, watch, SYNC_KEYS };
})();
