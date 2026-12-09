const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash, webcrypto} = require('node:crypto');
const ms = require('../microsoft.js');

const clientId = 'c0ffee00-0123-4567-89ab-c0ffee012345';
const address = 'https://kamaleon69.github.io/mi-estudio/#microsoft';
const redirect = 'https://kamaleon69.github.io/mi-estudio/microsoft-callback.html';
const memory = () => {
  const items = new Map();
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: key => items.delete(key)
  };
};

test('Microsoft autoriza con PKCE y canjea el código una sola vez en la misma pestaña', async () => {
  const storage = memory();
  const auth = new URL(await ms.begin({clientId, address, storage, cryptoApi:webcrypto, now:10_000}));
  assert.equal(auth.origin, 'https://login.microsoftonline.com');
  assert.equal(auth.pathname, '/common/oauth2/v2.0/authorize');
  assert.equal(auth.searchParams.get('redirect_uri'), redirect);
  assert.equal(auth.searchParams.get('response_mode'), 'fragment');
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.deepEqual(auth.searchParams.get('scope').split(' '), ms.scopes.map(item => 'https://graph.microsoft.com/' + item));
  const state = auth.searchParams.get('state');
  assert.match(state, /^[\w-]{43}$/);
  const response = redirect + '#code=test-code&state=' + state;
  const fetcher = async (url, options) => {
    assert.equal(url, 'https://login.microsoftonline.com/common/oauth2/v2.0/token');
    assert.equal(options.body.get('code'), 'test-code');
    assert.equal(options.body.get('redirect_uri'), redirect);
    assert.equal(options.body.get('client_secret'), null);
    assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), auth.searchParams.get('code_challenge'));
    return Response.json({token_type:'Bearer', access_token:'test-access', expires_in:3600});
  };
  await assert.rejects(ms.complete({address:redirect+'#code=test-code&state=false', storage, now:11_000}), /no coincide/);
  const session = await ms.complete({address:response, storage, fetcher, now:11_000});
  assert.deepEqual(ms.getSession(storage, 11_001), session);
  await assert.rejects(ms.complete({address:response, storage, fetcher, now:11_002}), /no coincide/);
  ms.disconnect(storage);
  assert.equal(ms.getSession(storage, 11_003), null);
});

test('Microsoft rechaza orígenes inseguros, Client ID no válido y una respuesta caducada', async () => {
  const storage = memory();
  await assert.rejects(ms.begin({clientId:'password',address,storage,cryptoApi:webcrypto}), /ID de aplicación/);
  await assert.rejects(ms.begin({clientId,address:'http://example.test/',storage,cryptoApi:webcrypto}), /HTTPS/);
  const login = new URL(await ms.begin({clientId,address,storage,cryptoApi:webcrypto,now:0}));
  await assert.rejects(ms.complete({
    address:redirect+'#code=test-code&state='+login.searchParams.get('state'),storage,now:600_001
  }), /caducado/);
});

test('Microsoft Graph usa solo perfil, archivos y datos básicos de la bandeja de entrada', async () => {
  const urls = [];
  const session = {token:'test-access'};
  const fetcher = async (url, options) => {
    urls.push(new URL(url));
    assert.equal(options.headers.Authorization, 'Bearer test-access');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    return Response.json({value:[{name:'Material de clase'}]});
  };
  await ms.profile(session, fetcher);
  await ms.list(session, 'drive', {folder:'id!12', fetcher});
  await ms.list(session, 'mail', {fetcher});
  assert.deepEqual(urls.map(url => url.pathname), [
    '/v1.0/me','/v1.0/me/drive/items/id!12/children','/v1.0/me/mailFolders/inbox/messages'
  ]);
  assert.equal(urls[2].searchParams.get('$select'), 'id,subject,from,receivedDateTime,isRead,webLink');
  await assert.rejects(ms.list(session, 'mail', {next:'https://example.test/v1.0/me/mailFolders/inbox/messages',fetcher}), /no válida/);
  assert.equal(urls.length, 3);
});
