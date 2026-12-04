((scope) => {
  const allowed = new Set('P DIV BR H1 H2 H3 H4 STRONG B EM I U UL OL LI BLOCKQUOTE PRE CODE TABLE THEAD TBODY TR TH TD'.split(' '));
  const escape = value => String(value ?? '').replace(/[&<>"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
  const fromText = text => String(text).split('\n').map(line => '<div>' + (escape(line)||'<br>') + '</div>').join('');
  const slots = () => /\[(?:POR COMPLETAR|COMPLETAR|RESPUESTA)\]|_{3,}/gi;
  const slotAnswers = text => {
    const answers=new Map(), repeated=new Set();
    for(const match of String(text).matchAll(/^\s*HUECO (\d+)\s*:\s*(\S[^\r\n]*)/gim)){
      const index=Number(match[1]);
      if(answers.has(index))repeated.add(index);
      else if(!/^\[(?:PENDIENTE|POR REVISAR)\]$/i.test(match[2].trim()))answers.set(index,match[2].trim());
    }
    for(const index of repeated)answers.delete(index);
    return answers;
  };

  function cleanHtml(html, doc = document){
    const source=doc.createElement('template'), result=doc.createElement('div');
    source.innerHTML=String(html);
    function copy(node, parent){
      if(node.nodeType===3){parent.append(node.textContent);return;}
      if(node.nodeType!==1||/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG|MATH|TEMPLATE)$/.test(node.tagName))return;
      const target=allowed.has(node.tagName)?doc.createElement(node.tagName.toLowerCase()):parent;
      if(target!==parent)parent.append(target);
      for(const child of node.childNodes)copy(child,target);
    }
    for(const node of source.content.childNodes)copy(node,result);
    return result.innerHTML;
  }

  function formatResult(text, markdown){
    return text.split(/(\n{2,})/).map(block=>{
      const lines=block.trim().split('\n'), cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim());
      const header=cells(lines[0]);
      if(lines.length>2&&header.length>1&&lines[1].includes('|')&&cells(lines[1]).every(cell=>/^:?-{3,}:?$/.test(cell))){
        const rows=lines.slice(2).map(cells);
        if(rows.every(row=>row.length===header.length)){
          const row=(items,tag)=>'<tr>'+items.map(cell=>`<${tag}>${escape(cell)}</${tag}>`).join('')+'</tr>';
          return '<table><thead>'+row(header,'th')+'</thead><tbody>'+rows.map(items=>row(items,'td')).join('')+'</tbody></table>';
        }
      }
      return markdown(block);
    }).join('');
  }

  function mount(dialog,{title,platform,source,materials=[],plain,stored,markdown,onSave}){
    const el=selector=>dialog.querySelector(selector);
    el('.taskDocTitle').textContent=title;
    el('.taskDocSource').textContent=platform;
    const link=el('.taskDocLink');
    link.hidden=!source;
    link.textContent='Abrir en '+platform+' ↗';
    if(source)link.href=source;
    const materialList=el('.taskDocMaterials');
    materialList.hidden=!materials.length;
    const links=materialList.querySelector('ul');links.replaceChildren();
    for(const material of materials){
      const link=document.createElement('a'),item=document.createElement('li');
      link.href=material.href;link.target='_blank';link.rel='noopener';link.textContent=material.label;
      item.append(link);links.append(item);
    }
    const sheet=el('.taskSheet'), saved=el('.taskDocSaved');
    sheet.innerHTML=stored?.text===plain?cleanHtml(stored.html):plain?fromText(plain):'';
    const snapshot=()=>({text:sheet.innerText.replace(/\u00a0/g,' ').trimEnd(),html:cleanHtml(sheet.innerHTML)});
    const save=()=>{
      const draft=snapshot();
      saved.textContent=onSave(draft)===false?'No se pudo guardar en el dispositivo. Copia o descarga tu borrador.':'Guardado en este dispositivo';
    };
    sheet.oninput=save;
    sheet.onpaste=event=>{
      if(!event.clipboardData)return;
      event.preventDefault();
      document.execCommand('insertText',false,event.clipboardData.getData('text/plain'));
    };
    sheet.ondrop=event=>event.preventDefault();
    const toolbar=el('.taskToolbar');
    toolbar.onmousedown=event=>{if(event.target.closest('button'))event.preventDefault();};
    toolbar.onclick=event=>{
      const button=event.target.closest('[data-format]');
      if(!button)return;
      const selection=window.getSelection();
      if(!sheet.contains(selection.anchorNode))sheet.focus();
      const [command,value]=button.dataset.format.split(':');
      document.execCommand(command,false,value||null);
      save();
    };
    el('.taskDocClose').onclick=()=>dialog.close();
    el('.taskDocCopy').onclick=async()=>{
      const draft=snapshot();
      try{
        if(navigator.clipboard.write&&typeof ClipboardItem==='function'){
          await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([draft.text],{type:'text/plain'}),'text/html':new Blob([draft.html],{type:'text/html'})})]);
        }else await navigator.clipboard.writeText(draft.text);
        saved.textContent='Documento copiado';
      }catch{
        try{await navigator.clipboard.writeText(draft.text);saved.textContent='Texto copiado';}
        catch{saved.textContent='Selecciona el contenido para copiarlo.';sheet.focus();}
      }
    };
    el('.taskDocDownload').onclick=()=>{
      const url=URL.createObjectURL(new Blob(['<!doctype html><meta charset="utf-8"><title>',escape(title),'</title>',snapshot().html],{type:'text/html;charset=utf-8'}));
      const anchor=document.createElement('a');
      anchor.href=url;anchor.download=(title.replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,90)||'borrador')+'.html';
      anchor.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
    };
    const textNodes=()=>{
      const walker=document.createTreeWalker(sheet,NodeFilter.SHOW_TEXT), nodes=[];
      for(let node=walker.nextNode();node;node=walker.nextNode())nodes.push(node);
      return nodes;
    };
    return {
      snapshot,sheet,
      slotCount:()=>textNodes().reduce((count,node)=>count+[...node.data.matchAll(slots())].length,0),
      fillSlots(text){
        const answers=slotAnswers(text);
        let index=0, filled=0;
        for(const node of textNodes())node.data=node.data.replace(slots(),marker=>{
          const value=answers.get(++index);
          if(!value)return marker;
          filled++;return value;
        });
        if(filled)save();
        return filled;
      },
      append(text){sheet.insertAdjacentHTML('beforeend',cleanHtml(formatResult(text,markdown)));save();},
      importText(text){sheet.innerHTML=fromText(text);save();},
      restore(html){sheet.innerHTML=cleanHtml(html);save();}
    };
  }
  scope.MiEstudioTaskEditor={mount,formatResult,slotAnswers,cleanHtml};
  if(typeof module!=='undefined'&&module.exports)module.exports=scope.MiEstudioTaskEditor;
})(globalThis);
