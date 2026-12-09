(() => {
  'use strict';
  const panel = document.getElementById('microsoft');
  if (!panel) return;
  const api = MiEstudioMicrosoft;
  const $ = id => document.getElementById(id);
  const form = $('msConnectForm'), connect = $('msConnect'), setup = $('msSetup');
  const input = $('msClientId'), status = $('msStatus'), data = $('msServices');
  const account = $('msAccount'), disconnect = $('msDisconnect'), refresh = $('msRefresh');
  const extensionSync = $('msExtensionSync'), extensionHelp = $('msExtensionHelp'), oauth = $('msOAuth');
  const nav = document.querySelector('nav [data-tab="microsoft"]');
  $('msCallbackUri').textContent = api.callbackUrl(location.href);
  let storage;
  try { storage = sessionStorage; } catch {}
  const idKey = 'me_microsoft_client_id';
  try { input.value = localStorage.getItem(idKey) || panel.dataset.clientId || ''; }
  catch { input.value = panel.dataset.clientId || ''; }
  setup.open = !api.validClientId(input.value);

  const sections = {
    drive: {list:$('msFiles'), more:$('msMoreFiles'), status:$('msFilesStatus'), next:null, revision:0},
    mail: {list:$('msMail'), more:$('msMoreMail'), status:$('msMailStatus'), next:null, revision:0}
  };
  const up = $('msUp'), trail = $('msPath');
  let folders = [], session = null, accountRevision = 0;
  let extensionAvailable = false, extensionMode = false, pending = null, syncTimer = null;
  const getSession = () => storage ? api.getSession(storage) : null;
  const notify = message => { status.textContent = message; };

  function showConnection() {
    const connected = !!session || extensionMode;
    oauth.hidden = connected;
    disconnect.hidden = refresh.hidden = account.hidden = data.hidden = !connected;
  }

  function resetResults() {
    accountRevision++;
    folders = [];
    for (const section of Object.values(sections)) {
      section.revision++; section.list.replaceChildren(); section.next = null;
      section.more.hidden = true; section.status.textContent = '';
    }
    account.textContent = '';
  }

  function clear(message) {
    if(storage) api.disconnect(storage);
    session = null;
    extensionMode = false;
    endExtensionRequest();
    resetResults();
    showConnection();
    notify(message);
  }

  function label(value, fallback) {
    return typeof value === 'string' && value.trim() ? value : fallback;
  }

  function link(text, address) {
    let url;
    try { url = new URL(address); } catch {}
    const node = document.createElement(url?.protocol === 'https:' && !url.username && !url.password ? 'a' : 'span');
    node.textContent = text;
    if (node.tagName === 'A') {
      node.href = url.href; node.target = '_blank'; node.rel = 'noopener noreferrer';
    }
    return node;
  }

  function row(service, item) {
    const li = document.createElement('li');
    const date = new Date(service === 'drive' ? item.lastModifiedDateTime : item.receivedDateTime);
    const when = Number.isFinite(date.getTime()) ? date.toLocaleString('es-ES', {dateStyle:'medium',timeStyle:'short'}) : '';
    const meta = document.createElement('span');
    meta.className = 'meta';
    if (service === 'drive') {
      const name = label(item.name, 'Archivo');
      if (item.folder && typeof item.id === 'string' && item.id) {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'ms-folder'; button.textContent = name;
        button.onclick = () => { folders.push({id:item.id,name}); load('drive'); };
        li.append(button);
      } else li.append(link(name, item.webUrl));
      meta.textContent = item.folder ? 'Carpeta' : when;
    } else {
      li.append(link(label(item.subject, '(Sin asunto)'), item.webLink));
      const sender = item.from?.emailAddress;
      meta.textContent = [item.isRead === false ? 'Sin leer' : '', sender?.name || sender?.address, when].filter(Boolean).join(' · ');
    }
    if (meta.textContent) li.append(meta);
    return li;
  }

  async function load(service, more = false) {
    const section = sections[service];
    if (more && !section.next) return;
    const active = getSession();
    if (!active || active.token !== session?.token) {
      clear('La sesión de Microsoft ha caducado. Vuelve a conectar la cuenta.');
      return;
    }
    const revision = ++section.revision;
    const next = more ? section.next : null;
    if (!more) {
      section.next = null;
      section.list.replaceChildren(); section.more.hidden = true;
    }
    if (service === 'drive') {
      up.hidden = folders.length === 0;
      up.disabled = false;
      trail.textContent = ['Mis archivos', ...folders.map(folder => folder.name)].join(' / ');
    }
    section.more.disabled = true;
    section.status.textContent = 'Cargando…';
    try {
      const result = await api.list(active, service, {folder:folders.at(-1)?.id, next});
      if (section.revision !== revision) return;
      section.list.append(...result.items.filter(item => item && typeof item === 'object').map(item => row(service, item)));
      section.next = result.next;
      section.more.hidden = !result.next;
      section.status.textContent = !section.list.children.length ? (service === 'drive' ? 'Esta carpeta está vacía.' : 'La bandeja de entrada está vacía.') : '';
    } catch (error) {
      if (section.revision !== revision) return;
      if (error.status === 401) { clear(error.message); return; }
      if (error.code === 'MailboxNotEnabledForRESTAPI' || error.code === 'MailboxNotFound') {
        section.status.textContent = 'Esta cuenta no tiene un buzón de Outlook disponible.';
      } else {
        section.status.textContent = error instanceof TypeError ? 'No se pudo contactar con Microsoft. Pulsa Actualizar para reintentar.' : error.message;
      }
    } finally {
      if(section.revision === revision) section.more.disabled = false;
    }
  }

  function openPanel(force = false) {
    if (extensionMode) return;
    const current = getSession();
    if (!current) {
      if (session) clear('La sesión de Microsoft ha caducado. Vuelve a conectar la cuenta.');
      else showConnection();
      return;
    }
    if (!force && session?.token === current.token) return;
    if (session?.token !== current.token) folders = [];
    session = current;
    showConnection();
    $('msMailLabel').textContent = 'Bandeja de entrada';
    notify('');
    account.textContent = 'Cuenta Microsoft conectada';
    const revision = ++accountRevision;
    api.profile(current).then(profile => {
      if (revision !== accountRevision) return;
      account.textContent = [profile.displayName, profile.mail || profile.userPrincipalName].filter(Boolean).join(' · ') || 'Cuenta Microsoft conectada';
    }).catch(error => {
      if (revision === accountRevision && error.status === 401) clear(error.message);
    });
    load('drive');
    load('mail');
  }

  function endExtensionRequest() {
    clearTimeout(syncTimer);
    pending = null;
    extensionSync.disabled = false;
  }

  function startExtensionSync() {
    if (pending) return;
    if (!extensionAvailable) {
      extensionHelp.hidden = false;
      notify('Instala o actualiza la extensión de Mi Estudio a la versión 2.3.6 o posterior y recarga esta página.');
      return;
    }
    if (!globalThis.crypto?.randomUUID) {
      notify('Abre Mi Estudio por HTTPS para sincronizar con la extensión.');
      return;
    }
    extensionHelp.hidden = true;
    pending = crypto.randomUUID();
    extensionSync.disabled = true;
    notify('Leyendo OneDrive y Outlook en esta ventana…');
    window.postMessage({type:'MS_EXT_MICROSOFT_SYNC', request:pending}, location.origin);
    syncTimer = setTimeout(() => {
      endExtensionRequest();
      notify('La extensión no respondió. Abre OneDrive y Outlook en esta ventana y vuelve a sincronizar.');
    }, 16_000);
  }

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const msg = event.data;
    if (msg?.type === 'MS_EXT_HERE' && msg.microsoftSync === true) {
      extensionAvailable = true;
      extensionHelp.hidden = true;
      return;
    }
    if (msg?.type !== 'MS_EXT_MICROSOFT_RESULT' || !pending || msg.request !== pending) return;
    endExtensionRequest();
    if (msg.error) { notify(msg.error); return; }
    resetResults();
    session = null;
    extensionMode = true;
    up.hidden = true;
    trail.textContent = 'Archivos visibles';
    $('msMailLabel').textContent = 'Asuntos visibles en Outlook';
    account.textContent = 'Sincronización con la extensión';
    showConnection();
    let loaded = 0;
    for (const [service,section] of Object.entries(sections)) {
      const result = msg[service];
      if (Array.isArray(result?.items)) {
        section.list.append(...result.items.filter(item => item && typeof item === 'object').slice(0,25).map(item => row(service,item)));
        section.status.textContent = section.list.children.length ? '' : 'La lista visible está vacía.';
        loaded++;
      } else {
        section.status.textContent = result?.error || 'No se pudo leer este servicio.';
      }
    }
    notify(loaded === 2 ? 'Listas sincronizadas.' : loaded === 1 ? 'Se sincronizó un servicio. Revisa el aviso del otro.' : 'Abre tus sesiones de Microsoft y vuelve a sincronizar.');
  });
  window.postMessage({type:'MS_EXT_PING'}, location.origin);

  form.onsubmit = async event => {
    event.preventDefault();
    if (!storage) { notify('El navegador debe permitir el almacenamiento de esta pestaña para conectar Microsoft.'); return; }
    const clientId = input.value.trim();
    if (!api.validClientId(clientId)) {
      setup.open = true; input.focus();
      notify('Introduce el ID de aplicación (cliente) de Microsoft Entra.');
      return;
    }
    connect.disabled = true;
    notify('Abriendo el inicio de sesión de Microsoft…');
    try {
      const url = await api.begin({clientId, address:location.href, storage});
      try { localStorage.setItem(idKey, clientId); } catch {}
      location.assign(url);
    } catch (error) {
      notify(error.message);
      connect.disabled = false;
    }
  };
  window.addEventListener('pageshow', () => { connect.disabled = false; });
  disconnect.onclick = () => clear(extensionMode ? 'Listas de Microsoft borradas de esta pestaña.' : 'Cuenta desconectada de Mi Estudio.');
  refresh.onclick = () => extensionMode ? startExtensionSync() : openPanel(true);
  extensionSync.onclick = startExtensionSync;
  up.onclick = () => { folders.pop(); load('drive'); };
  sections.drive.more.onclick = () => load('drive', true);
  sections.mail.more.onclick = () => load('mail', true);
  nav.addEventListener('click', () => openPanel());
  if (location.hash === '#microsoft') nav.click();
})();
