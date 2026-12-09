((root) => {
  'use strict';
  const sites = {
    drive: {name:'OneDrive', launch:'https://onedrive.cloud.microsoft/'},
    mail: {name:'Outlook', launch:'https://outlook.office365.com/mail/inbox/'}
  };

  function serviceUrl(address, service) {
    let url;
    try { url = new URL(address); } catch { return null; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (service === 'drive' && (
      ['onedrive.cloud.microsoft','onedrive.live.com'].includes(url.hostname) ||
      /^[a-z0-9-]+-my\.sharepoint\.com$/.test(url.hostname) ||
      /^[a-z0-9-]+\.sharepoint\.com$/.test(url.hostname) && /^\/(?:personal\/|_layouts\/15\/onedrive\.aspx)/i.test(url.pathname)
    )) return url;
    if (service === 'mail' && (
      ['outlook.office.com','outlook.office365.com','outlook.cloud.microsoft','outlook.live.com'].includes(url.hostname) &&
      (/^\/(?:mail|owa)(?:\/|$)/i.test(url.pathname) || url.pathname === '/')
    )) return url;
    return null;
  }

  function readPage(service, origin) {
    if (location.origin !== origin || location.protocol !== 'https:') return {state:'unavailable'};
    const text = value => String(value || '').replace(/\s+/g,' ').trim().slice(0,240);
    const visible = node => !!node?.getClientRects().length && !node.closest('[aria-hidden="true"],[hidden]');
    const field = (row, selector) => [...row.querySelectorAll(selector)].find(visible);
    const value = node => text(node?.innerText || node?.textContent || '');
    const unique = new Map();
    const drive = service === 'drive';
    const scope = document.querySelector('[role="main"],main') || document;
    const emptyPattern = drive ? /^(?:esta carpeta est[aá] vac[ií]a|no hay archivos|this folder is empty|no files|aquesta carpeta est[aà] buida)[.!]?$/i
      : /^(?:esta carpeta est[aá] vac[ií]a|no hay (?:mensajes|correos)|bandeja de entrada vac[ií]a|this folder is empty|no messages|all caught up|no hi ha missatges)[.!]?$/i;
    const empty = [...scope.querySelectorAll('[role="status"],h1,h2,h3,[data-testid*="empty" i]')].some(node => visible(node) && emptyPattern.test(value(node)));
    const viewPattern = drive ? /^(?:mis archivos|archivos|my files|els meus fitxers|els meus arxius|fitxers|arxius)$/i
      : /^(?:bandeja de entrada|inbox|safata d['’]entrada)$/i;
    const heading = [...document.querySelectorAll('h1,h2,[role="heading"],[role="treeitem"][aria-selected="true"]')].find(node => visible(node) && viewPattern.test(value(node)));
    const list = drive ? scope : scope.querySelector('#ItemList,[data-app-section="MessageList"],[data-testid="message-list"],[aria-label*="message list" i],[aria-label*="lista de mensajes" i],[aria-label*="llista de missatges" i]') || scope;
    const rows = drive ? '[role="row"],[data-automationid="DetailsRow"],[data-testid="file-row"]'
      : '[role="option"],[data-testid="message-list-item"],[data-testid="message-row"],[data-convid],[data-itemid]';
    for (const row of list.querySelectorAll(rows)) {
      if (!visible(row) || row.querySelector('[role="columnheader"]')) continue;
      if (drive) {
        const name = field(row,'[data-automationid="name"],[data-automationid="itemName"],[data-automationid="fileName"],[data-testid="item-name"],[data-testid="file-name"],[data-col-key="name"] a,[data-col-key="name"] button,[data-automation-key="name"] a,[data-automation-key="name"] button') ||
          [...row.querySelectorAll('[role="gridcell"] a[href],[role="gridcell"] button[title]')].find(node => visible(node) && /\.[a-z0-9]{1,9}$/i.test(value(node)));
        const title = value(name);
        if (!title) continue;
        const anchor = name?.closest('a[href]') || name?.querySelector('a[href]');
        let href = '';
        try {
          const target = new URL(anchor?.getAttribute('href'),location.href);
          if (anchor && target.origin === location.origin && !target.username && !target.password &&
              !/\/:[a-z]:\/|\/_layouts\//i.test(target.pathname)) {
            const allowed = new URL(target.origin + target.pathname);
            for (const key of ['id','cid','resid','sourcedoc']) {
              const v = target.searchParams.get(key);
              if (v && v.length <= 512) allowed.searchParams.set(key,v);
            }
            href = allowed.href;
          }
        } catch {}
        unique.set(title+'|'+href,{name:title,webUrl:href});
      } else {
        const subject = field(row,'[data-testid="message-subject"],[data-testid="mail-subject"],[data-testid="message-list-item-subject"],[data-automationid="subject"],[data-automation-id="subject"],[data-testid="subject"],[data-field="subject"],[data-column="subject"],[class~="subject" i],[aria-label^="Asunto:" i],[aria-label^="Subject:" i],[aria-label^="Assumpte:" i]');
        const spoken = (row.getAttribute('aria-label')||'').match(/(?:^|[\n;|])\s*(?:asunto|subject|assumpte)\s*:\s*([^\n;|]+)(?:$|[\n;|])/i)?.[1];
        const subjectText = value(subject) || text(subject?.getAttribute('aria-label')).replace(/^(?:asunto|subject|assumpte):\s*/i,'') || text(spoken);
        if (!subjectText) continue;
        const from = field(row,'[data-testid="message-sender"],[data-testid="sender"],[data-automationid="sender"],[data-field="from"],[data-column="from"]');
        const date = field(row,'time[datetime]');
        const sent = date?.getAttribute('datetime') || '';
        const sender = value(from);
        unique.set(text(row.getAttribute('data-itemid') || row.getAttribute('data-convid')) || [subjectText,sender,sent].join('|'), {
          subject:subjectText, from:{emailAddress:{name:sender}}, receivedDateTime:sent
        });
      }
      if (unique.size >= 25) break;
    }
    if (unique.size || empty && heading) return {state:'ok',items:[...unique.values()]};
    return {state:'unavailable'};
  }

  async function sync(api, windowId, pause = ms => new Promise(resolve => setTimeout(resolve,ms))) {
    const tabs = await api.tabs.query({windowId});
    async function read(service) {
      const {name, launch} = sites[service];
      const existing = tabs.filter(tab => serviceUrl(tab.url,service))
        .sort((a,b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
      let tab = existing;
      try {
        if (!tab) tab = await api.tabs.create({windowId,url:launch,active:false});
        for (let attempt=0;attempt<7;attempt++) {
          const current = await api.tabs.get(tab.id);
          const url = serviceUrl(current.url,service);
          if (url && current.status === 'complete') {
            const granted = await api.permissions.contains({origins:[url.origin+'/*']});
            if (!granted) return {error:'Permite que la extensión acceda a '+name+' en sus ajustes.'};
            const [probe] = await api.scripting.executeScript({target:{tabId:tab.id},func:readPage,args:[service,url.origin]});
            if (probe?.result?.state === 'ok') {
              if (!existing && !current.active) await api.tabs.remove(tab.id).catch(()=>{});
              return {items:probe.result.items,source:launch};
            }
          } else if (current.status === 'complete' && !url) break;
          if (attempt<6) await pause(900);
        }
      } catch {
        return {error:'No se pudo leer '+name+'. Abre su página web y vuelve a sincronizar.'};
      }
      return {error:service==='drive'
        ? 'Abre «Mis archivos» en OneDrive con tu cuenta y vuelve a sincronizar.'
        : 'Abre la bandeja de entrada de Outlook con tu cuenta y vuelve a sincronizar.'};
    }
    const [drive,mail] = await Promise.all([read('drive'),read('mail')]);
    return {drive,mail};
  }

  const api = {serviceUrl,readPage,sync};
  root.MiEstudioMicrosoftSync=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
