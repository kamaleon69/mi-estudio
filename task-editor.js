((scope) => {
  const allowed = new Set('P DIV BR H1 H2 H3 H4 STRONG B EM I U UL OL LI BLOCKQUOTE PRE CODE TABLE THEAD TBODY TR TH TD MARK'.split(' '));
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
      if(target!==parent){
        if(['MARK','DIV'].includes(node.tagName)&&['taskAdded','taskMissing'].includes(node.className))target.className=node.className;
        parent.append(target);
      }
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
    const setMaterials=materials=>{
      materialList.hidden=!materials.length;
      materialList.open=materials.some(material=>material.type);
      const links=materialList.querySelector('ul');links.replaceChildren();
      for(const material of materials){
        const link=document.createElement('a'),item=document.createElement('li');
        link.href=material.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent=material.label;
        if(material.type){
          const type=document.createElement('span');type.className='taskAttachmentType';type.textContent=material.type;
          item.append(type,' ');
        }
        item.append(link);
        if(material.download){
          const download=document.createElement('a');
          download.href=material.download;download.target='_blank';download.rel='noopener noreferrer';
          download.download=material.label;download.textContent=material.type==='PDF'?'Descargar PDF':'Descargar';download.className='taskAttachmentAction';
          download.setAttribute('aria-label',download.textContent+': '+material.label);item.append(' ',download);
        }
        links.append(item);
      }
    };
    setMaterials(materials);
    const sheet=el('.taskSheet'), saved=el('.taskDocSaved');
    sheet.innerHTML=stored?.text===plain?cleanHtml(stored.html):plain?fromText(plain):'';
    const snapshot=()=>({text:sheet.innerText.replace(/\u00a0/g,' ').trimEnd(),html:cleanHtml(sheet.innerHTML)});
    const exportHtml=html=>{
      const wrapper=document.createElement('template');wrapper.innerHTML=html;
      const highlights=['div.taskAdded','div.taskMissing','mark.taskAdded','mark.taskMissing'];
      for(const selector of highlights){
        const source=sheet.querySelector(selector);
        if(!source)continue;
        const styles=window.getComputedStyle(source);
        for(const target of wrapper.content.querySelectorAll(selector)){
          for(const property of ['background-color','border-radius','padding','margin-block','box-decoration-break']){
            const value=styles.getPropertyValue(property);
            if(value)target.style.setProperty(property,value);
          }
        }
      }
      return wrapper.innerHTML;
    };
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
          await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([draft.text],{type:'text/plain'}),'text/html':new Blob([exportHtml(draft.html)],{type:'text/html'})})]);
        }else await navigator.clipboard.writeText(draft.text);
        saved.textContent='Documento copiado';
      }catch{
        try{await navigator.clipboard.writeText(draft.text);saved.textContent='Texto copiado';}
        catch{saved.textContent='Selecciona el contenido para copiarlo.';sheet.focus();}
      }
    };
    el('.taskDocDownload').onclick=()=>{
      const lang=el('#taskLanguage').value==='ca'?'ca':'es';
      const url=URL.createObjectURL(new Blob(['<!doctype html><html lang="',lang,'"><meta charset="utf-8"><title>',escape(title),'</title>',exportHtml(snapshot().html),'</html>'],{type:'text/html;charset=utf-8'}));
      const anchor=document.createElement('a');
      anchor.href=url;anchor.download=(title.replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,90)||'borrador')+'.html';
      anchor.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
    };
    const textNodes=()=>{
      const walker=document.createTreeWalker(sheet,NodeFilter.SHOW_TEXT), nodes=[];
      for(let node=walker.nextNode();node;node=walker.nextNode())nodes.push(node);
      return nodes;
    };
    const mark=(kind,value)=>{
      const node=document.createElement('mark');
      node.className=kind;node.textContent=value;return node;
    };
    let lastResult=null;
    const updateSlots=(answers,pending)=>{
      lastResult=null;
      for(const node of sheet.querySelectorAll('mark.taskMissing'))node.replaceWith(...node.childNodes);
      // Join adjacent text nodes so a previously highlighted placeholder still counts once.
      sheet.normalize();
      let index=0,filled=0;
      for(const node of textNodes()){
        const content=document.createDocumentFragment();
        let start=0;
        for(const match of node.data.matchAll(slots())){
          const value=answers.get(++index);
          if(!value&&!pending(index))continue;
          const highlight=mark(value?'taskAdded':'taskMissing',value||match[0]);
          content.append(node.data.slice(start,match.index),highlight);
          start=match.index+match[0].length;
          if(value){
            lastResult??=highlight;
            filled++;
          }
        }
        if(start){content.append(node.data.slice(start));node.replaceWith(content);}
      }
      save();
      return filled;
    };
    return {
      snapshot,sheet,setMaterials,
      slotCount:()=>textNodes().reduce((count,node)=>count+[...node.data.matchAll(slots())].length,0),
      markMissing(indices){
        if(indices.length)updateSlots(new Map(),index=>indices.includes(index));
      },
      fillSlots(text){return updateSlots(slotAnswers(text),()=>true);},
      append(text){
        const block=document.createElement('div');
        block.className='taskAdded';block.innerHTML=cleanHtml(formatResult(text,markdown));
        sheet.append(block);lastResult=block;save();
      },
      showResult(){lastResult?.scrollIntoView({block:'start'});},
      importText(text){sheet.innerHTML=fromText(text);save();},
      restore(html){sheet.innerHTML=cleanHtml(html);save();}
    };
  }
  scope.MiEstudioTaskEditor={mount,formatResult,slotAnswers,cleanHtml};
  if(typeof module!=='undefined'&&module.exports)module.exports=scope.MiEstudioTaskEditor;
})(globalThis);
