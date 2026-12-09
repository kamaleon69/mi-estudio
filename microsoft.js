((root) => {
  'use strict';
  const identity = 'https://login.microsoftonline.com/common/oauth2/v2.0/';
  const graph = 'https://graph.microsoft.com';
  const scopes = ['User.Read', 'Files.Read', 'Mail.ReadBasic'];
  const pendingKey = 'mi-estudio.microsoft.pending';
  const sessionKey = 'mi-estudio.microsoft.session';
  const validClientId = value => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
  const scope = scopes.map(item => graph + '/' + item).join(' ');
  const callbackUrl = address => new URL('./microsoft-callback.html', address).href;
  const bodyOptions = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' };
  const uuidError = 'Introduce el ID de aplicación (cliente) de Microsoft Entra.';
  const defaultFetch = (...args) => root.fetch(...args);

  function read(storage, key) {
    try { return JSON.parse(storage.getItem(key)); } catch { return null; }
  }

  function base64url(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function begin({clientId, address, storage, cryptoApi = root.crypto, now = Date.now()}) {
    if (!validClientId(clientId)) throw new Error(uuidError);
    const redirect = new URL(callbackUrl(address));
    if (!cryptoApi?.subtle || !['https:','http:'].includes(redirect.protocol) ||
        (redirect.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(redirect.hostname))) {
      throw new Error('Abre Mi Estudio por HTTPS para conectar Microsoft.');
    }
    const state = base64url(cryptoApi.getRandomValues(new Uint8Array(32)));
    const verifier = base64url(cryptoApi.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(new Uint8Array(await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    try {
      storage.setItem(pendingKey, JSON.stringify({state, verifier, clientId, redirect:redirect.href, expires:now+600_000}));
    } catch { throw new Error('El navegador debe permitir el almacenamiento de esta pestaña para conectar Microsoft.'); }
    const url = new URL('authorize', identity);
    url.search = new URLSearchParams({
      client_id: clientId, response_type: 'code', response_mode: 'fragment', redirect_uri: redirect.href,
      scope, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account'
    });
    return url.href;
  }

  async function complete({address, storage, fetcher = defaultFetch, now = Date.now()}) {
    const callback = new URL(address);
    const params = new URLSearchParams(callback.hash.slice(1));
    const pending = read(storage, pendingKey);
    if (!pending || !validClientId(pending.clientId) || pending.expires <= now ||
        pending.redirect !== callback.origin + callback.pathname || params.get('state') !== pending.state) {
      throw new Error('La solicitud ha caducado o no coincide con esta pestaña. Vuelve a conectar Microsoft.');
    }
    storage.removeItem(pendingKey);
    if (params.get('error') === 'access_denied') throw new Error('Se canceló el acceso a la cuenta Microsoft.');
    if (params.has('error')) throw new Error('Microsoft no autorizó el acceso. Comprueba el registro de la aplicación y los permisos de tu cuenta.');
    const code = params.get('code');
    if (!code) throw new Error('Microsoft no devolvió un código de conexión. Vuelve a intentarlo.');
    const response = await fetcher(new URL('token', identity).href, {
      ...bodyOptions, method: 'POST', headers: {'Content-Type':'application/x-www-form-urlencoded'},
      body: new URLSearchParams({
        client_id: pending.clientId, grant_type: 'authorization_code', code,
        redirect_uri: pending.redirect, code_verifier: pending.verifier, scope
      })
    });
    const result = await response.json();
    const seconds = Number(result.expires_in);
    if (!response.ok || String(result.token_type).toLowerCase() !== 'bearer' ||
        typeof result.access_token !== 'string' || !result.access_token || !Number.isFinite(seconds) || seconds <= 0) {
      throw new Error('Microsoft no pudo activar la sesión. Comprueba que la dirección de retorno está registrada como aplicación de página única.');
    }
    const session = {token:result.access_token, clientId:pending.clientId, expires:now + seconds * 1000};
    storage.setItem(sessionKey, JSON.stringify(session));
    return session;
  }

  function getSession(storage, now = Date.now()) {
    const session = read(storage, sessionKey);
    if (session?.token && validClientId(session.clientId) && session.expires > now + 5_000) return session;
    try { storage.removeItem(sessionKey); } catch {}
    return null;
  }

  function disconnect(storage) {
    try { storage.removeItem(sessionKey); storage.removeItem(pendingKey); } catch {}
  }

  async function request(session, url, fetcher) {
    const target = new URL(url);
    if (target.origin !== graph || !/^\/v1\.0\/me(?:\/|$)/.test(target.pathname) || target.username || target.password) {
      throw new Error('Microsoft devolvió una dirección de datos no válida.');
    }
    const response = await fetcher(target.href, {
      ...bodyOptions, headers: {Authorization:'Bearer '+session.token, Accept:'application/json'}
    });
    if (response.status === 401) throw Object.assign(new Error('La sesión de Microsoft ha caducado. Vuelve a conectar la cuenta.'), {status:401});
    const payload = await response.json();
    if (!response.ok) {
      const error = new Error(response.status === 403 ? 'Microsoft no concedió acceso a este servicio.' : 'Microsoft no pudo cargar estos datos.');
      throw Object.assign(error, {status:response.status, code:payload.error?.code});
    }
    return payload;
  }

  function profile(session, fetcher = defaultFetch) {
    return request(session, graph + '/v1.0/me?$select=displayName,mail,userPrincipalName', fetcher);
  }

  async function list(session, service, {folder, next, fetcher = defaultFetch} = {}) {
    const isDrive = service === 'drive';
    const path = isDrive ? '/v1.0/me/drive/' + (folder ? 'items/' + encodeURIComponent(folder) : 'root') + '/children'
      : '/v1.0/me/mailFolders/inbox/messages';
    const fields = isDrive ? 'id,name,folder,webUrl,lastModifiedDateTime' : 'id,subject,from,receivedDateTime,isRead,webLink';
    const endpoint = new URL(path, graph);
    endpoint.search = new URLSearchParams({'$select':fields, '$top':'20'});
    if (!isDrive) endpoint.searchParams.set('$orderby', 'receivedDateTime desc');
    if (next) {
      const url = new URL(next);
      if (url.origin !== graph || decodeURIComponent(url.pathname) !== decodeURIComponent(path) || url.username || url.password) {
        throw new Error('Microsoft devolvió una página de resultados no válida.');
      }
      endpoint.search = url.search;
    }
    const result = await request(session, endpoint.href, fetcher);
    return {items:Array.isArray(result.value) ? result.value : [], next:typeof result['@odata.nextLink'] === 'string' ? result['@odata.nextLink'] : null};
  }

  const api = {scopes, validClientId, callbackUrl, begin, complete, getSession, disconnect, profile, list};
  root.MiEstudioMicrosoft = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
