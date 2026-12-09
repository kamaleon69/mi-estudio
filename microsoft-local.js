((root) => {
  'use strict';
  const maxHeaders = 64 * 1024;
  const maxEntries = 250;
  const maxMessages = 50;

  function decodeBytes(bytes, charset = 'utf-8') {
    try { return new TextDecoder(charset, {fatal:true}).decode(bytes); }
    catch { return new TextDecoder('windows-1252').decode(bytes); }
  }

  function decodeHeader(value = '') {
    return value.replace(/(\?=)\s+(?==\?)/g,'$1').replace(/=\?([^?\s]{1,40})\?([bq])\?([^?]+)\?=/gi, (whole, charset, type, content) => {
      try {
        const bytes = type.toLowerCase() === 'b'
          ? Uint8Array.from(atob(content), char => char.charCodeAt(0))
          : Uint8Array.from(content.replace(/_/g,' ').replace(/=([0-9a-f]{2})/gi,(_,code)=>String.fromCharCode(parseInt(code,16))), char => char.charCodeAt(0));
        return decodeBytes(bytes,charset);
      } catch { return whole; }
    }).replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,400);
  }

  function parseMessage(text, classic = false) {
    const source = text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trimStart();
    const end = source.indexOf('\n\n');
    if (end < 0 && !classic) throw new Error('No se encontró el final de las cabeceras.');
    const block = end < 0 ? source.split('\n').slice(0,12).join('\n') : source.slice(0,end);
    const headers = new Map();
    const lines = block.replace(/\n[\t ]+/g,' ').split('\n');
    for (const line of lines) {
      const match = /^([^:]+):[\t ]*(.*)$/.exec(line);
      if (!match) {
        if (classic) break;
        throw new Error('Las cabeceras del mensaje no son válidas.');
      }
      const name = match[1].trim().toLowerCase();
      if (!headers.has(name)) headers.set(name,match[2]);
    }
    const subject = headers.get('subject') ?? (classic ? headers.get('asunto') ?? headers.get('assumpte') : '');
    const from = headers.get('from') ?? (classic ? headers.get('de') : '');
    const date = headers.get('date') ?? (classic ? headers.get('enviado el') ?? headers.get('enviado') ?? headers.get('sent') : '');
    if (!(subject || from)) throw new Error('No se encontró un mensaje de Outlook.');
    return {subject:decodeHeader(subject) || '(Sin asunto)',from:decodeHeader(from),date:decodeHeader(date)};
  }

  async function readMessage(file) {
    const classic = /\.txt$/i.test(file.name);
    if (!classic && !/\.eml$/i.test(file.name)) throw new Error('Selecciona un archivo EML o TXT de Outlook.');
    const buffer = new Uint8Array(await file.slice(0,maxHeaders).arrayBuffer());
    const charset = buffer[0]===0xff && buffer[1]===0xfe ? 'utf-16le'
      : buffer[0]===0xfe && buffer[1]===0xff ? 'utf-16be' : 'utf-8';
    return parseMessage(decodeBytes(buffer,charset),classic);
  }

  async function readDirectory(handle) {
    const entries = [];
    for await (const item of handle.values()) {
      if (entries.length >= maxEntries) return {entries,limited:true};
      entries.push(item);
    }
    return {entries,limited:false};
  }

  function mount(doc) {
    const $ = id => doc.getElementById(id);
    const panel = $('msLocal'), open = $('msLocalOpen');
    if (!panel || !open) return;
    const pickFolder = $('msLocalPickFolder'), pickFiles = $('msLocalPickFiles');
    const directoryInput = $('msLocalFolderInput'), fileInput = $('msLocalFileInput');
    const up = $('msLocalUp'), refresh = $('msLocalRefresh'), driveStatus = $('msLocalDriveStatus'), driveList = $('msLocalDriveList');
    const mailInput = $('msLocalMailInput'), mailStatus = $('msLocalMailStatus'), mailList = $('msLocalMailList'), clear = $('msLocalClear');
    let parents = [], driveRevision = 0, mailRevision = 0;
    const showClear = () => { clear.hidden = !driveList.children.length && !mailList.children.length && !parents.length; };

    open.onclick = () => {
      panel.hidden = !panel.hidden;
      open.setAttribute('aria-expanded',String(!panel.hidden));
    };

    function note(value) {
      const el = doc.createElement('span');
      el.className = 'meta';
      el.textContent = value;
      return el;
    }

    function driveRow(item) {
      const li = doc.createElement('li');
      if (item.kind === 'directory') {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'ms-folder';
        button.textContent = item.name;
        button.onclick = () => { parents.push(item); renderFolder(); };
        li.append(button,note('Carpeta'));
      } else {
        const title = doc.createElement('strong');
        title.textContent = item.name;
        const save = doc.createElement('button');
        save.className = 'btn small';
        save.type = 'button';
        save.textContent = 'Guardar copia';
        save.setAttribute('aria-label','Guardar copia de '+item.name);
        save.onclick = async () => {
          save.disabled = true;
          try {
            const file = item.kind === 'file' ? await item.getFile() : item;
            const url = URL.createObjectURL(file.slice(0,file.size,'application/octet-stream'));
            const anchor = doc.createElement('a');
            anchor.href = url; anchor.download = file.name; anchor.click();
            setTimeout(() => URL.revokeObjectURL(url),30_000);
          } catch { driveStatus.textContent = 'No se pudo leer el archivo. Comprueba en OneDrive si está disponible en este equipo.'; }
          finally { save.disabled = false; }
        };
        li.append(title);
        if (item.webkitRelativePath) li.append(note(item.webkitRelativePath));
        li.append(save);
      }
      return li;
    }

    async function renderFolder() {
      const revision = ++driveRevision;
      const folder = parents.at(-1);
      refresh.hidden = !folder;
      up.hidden = parents.length < 2;
      driveStatus.textContent = 'Leyendo la carpeta seleccionada…';
      try {
        const {entries,limited} = await readDirectory(folder);
        if (revision !== driveRevision) return;
        entries.sort((a,b) => Number(b.kind==='directory')-Number(a.kind==='directory') || a.name.localeCompare(b.name,'es'));
        driveList.replaceChildren(...entries.map(driveRow));
        const path = parents.map(part => part.name).join(' / ');
        driveStatus.textContent = path + (limited ? ' · Primeros '+maxEntries+' elementos.' : entries.length ? ' · '+entries.length+' elementos.' : ' · Carpeta vacía.');
      } catch {
        if (revision === driveRevision) {
          driveList.replaceChildren();
          driveStatus.textContent = 'No se pudo leer la carpeta. Vuelve a seleccionarla o elige los archivos.';
        }
      }
      showClear();
    }

    pickFolder.onclick = async () => {
      if (typeof root.showDirectoryPicker !== 'function') { directoryInput.click(); return; }
      try {
        const directory = await root.showDirectoryPicker({id:'mi-estudio-onedrive',mode:'read'});
        parents = [directory];
        await renderFolder();
      } catch (error) {
        if (error.name !== 'AbortError') driveStatus.textContent = 'El navegador no pudo abrir la carpeta. Usa Elegir archivos.';
      }
    };
    pickFiles.onclick = () => fileInput.click();
    refresh.onclick = () => renderFolder();
    up.onclick = () => { parents.pop(); renderFolder(); };
    fileInput.onchange = directoryInput.onchange = event => {
      const input = event.currentTarget;
      const files = Array.from(input.files || []);
      input.value = '';
      if (!files.length) return;
      ++driveRevision;
      parents = [];
      up.hidden = refresh.hidden = true;
      driveList.replaceChildren(...files.slice(0,maxEntries).map(driveRow));
      driveStatus.textContent = files.length > maxEntries ? 'Primeros '+maxEntries+' archivos seleccionados.' : files.length+' archivos seleccionados.';
      showClear();
    };

    $('msLocalPickMail').onclick = () => mailInput.click();
    mailInput.onchange = async () => {
      const files = Array.from(mailInput.files || []);
      mailInput.value = '';
      if (!files.length) return;
      const revision = ++mailRevision;
      mailStatus.textContent = 'Leyendo las cabeceras de los mensajes…';
      const parsed = await Promise.allSettled(files.slice(0,maxMessages).map(readMessage));
      if (revision !== mailRevision) return;
      const messages = parsed.filter(result => result.status === 'fulfilled').map(result => result.value);
      mailList.replaceChildren(...messages.map(message => {
        const row = doc.createElement('li');
        const title = doc.createElement('strong');
        title.textContent = message.subject;
        row.append(title,note([message.from,message.date].filter(Boolean).join(' · ')));
        return row;
      }));
      const skipped = files.length-messages.length;
      mailStatus.textContent = messages.length+' mensajes importados.'+(skipped?' '+skipped+' archivos omitidos por formato o límite de '+maxMessages+'.':'');
      showClear();
    };

    clear.onclick = () => {
      parents = [];
      ++driveRevision; ++mailRevision;
      driveList.replaceChildren(); mailList.replaceChildren();
      driveStatus.textContent = 'Carpeta y archivos retirados de esta pestaña.';
      mailStatus.textContent = 'Mensajes retirados de esta pestaña.';
      up.hidden = refresh.hidden = true;
      showClear();
    };
  }

  if(typeof module!=='undefined') module.exports={parseMessage,readMessage,readDirectory};
  else mount(root.document);
})(globalThis);
