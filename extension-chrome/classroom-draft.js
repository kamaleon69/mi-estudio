(() => {
  const api=typeof browser!=='undefined'&&browser.runtime?browser:chrome;
  const route=/^\/(?:u\/\d+\/)?c\/[^/]+\/(?:a|sa|mc|q|m)\/[^/]+\/details\/?$/;
  const taskKey=()=>location.pathname.replace(/\/$/,'')+'|'+(new URLSearchParams(location.search).get('authuser')||'');
  const answerLabel=/^(?:tu respuesta|la teva resposta|your answer|escribe tu respuesta|escriu la teva resposta|type (?:your|an) answer|write your answer)(?:\s+(?:aquí|here))?\s*[.…:]*$/i;
  function answerField(page=document){
    const fields=[...page.querySelectorAll('textarea,input[type="text"],[contenteditable="true"][role="textbox"],[contenteditable="plaintext-only"]')].filter(el=>{
      if(el.disabled||el.readOnly||el.closest('[aria-disabled="true"],[aria-hidden="true"]')||!el.getClientRects().length)return false;
      const labels=(el.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent);
      return [el.getAttribute('aria-label'),el.getAttribute('placeholder'),...labels,...[...(el.labels||[])].map(label=>label.textContent)].some(label=>answerLabel.test(label?.trim()||''));
    });
    return fields.length===1?fields[0]:null;
  }
  const answerText=el=>'value' in el?el.value:el.innerText;
  api.runtime.onMessage.addListener((message,sender,reply)=>{
    if(message?.type!=='classroomInsertDraft'||sender.id!==api.runtime.id)return;
    const target=route.test(location.pathname)&&taskKey()===message.taskKey?answerField():null;
    if(!target){reply({error:'El campo de respuesta ya no está editable. Vuelve a abrir la tarea en Classroom.'});return;}
    if(answerText(target)!==message.expected){reply({error:'La respuesta de Classroom ha cambiado. Ábrela de nuevo para conservar esa edición.'});return;}
    if(typeof message.text!=='string'||!message.text.trim()||message.text.length>30000){reply({error:'El borrador está vacío o supera los 30.000 caracteres.'});return;}
    if(target.tagName==='INPUT'&&/[\r\n]/.test(message.text)||target.maxLength>=0&&message.text.length>target.maxLength){
      reply({error:'El texto no cabe en este campo de Classroom. Acórtalo en el editor.'});return;
    }
    if('value' in target){
      const prototype=target.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype,'value').set.call(target,message.text);
    }else target.innerText=message.text;
    target.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
    target.dispatchEvent(new Event('change',{bubbles:true}));
    reply(answerText(target)===message.text?{ok:true}:{error:'Classroom no conservó la edición. Copia el texto desde Mi Estudio.'});
  });
  const host=document.createElement('div');
  host.id='mi-estudio-classroom-draft';
  host.style.cssText='position:fixed;right:18px;bottom:18px;z-index:10000';
  const root=host.attachShadow({mode:'closed'});
  const style=document.createElement('style');
  style.textContent=':host([hidden]){display:none} button{cursor:pointer;background:#5144a4;color:white;border:2px solid white;border-radius:12px;padding:10px 15px;box-shadow:0 3px 14px #242b493d;font:600 14px system-ui} button:focus-visible{outline:2px solid #5144a4;outline-offset:3px} button:disabled{opacity:.7} span{display:block;max-width:245px;background:#fff;color:#20283a;font:13px system-ui;padding:9px;border-radius:6px;margin-bottom:6px} span:empty{display:none}';
  const status=document.createElement('span');status.setAttribute('role','status');
  const button=document.createElement('button');button.type='button';button.textContent='Autocompletar actividad';
  root.append(style,status,button);
  const check=()=>{
    const show=route.test(location.pathname);
    if(show&&!host.isConnected)document.body.append(host);
    host.hidden=!show;
  };
  new MutationObserver(check).observe(document.body,{subtree:true,childList:true});
  addEventListener('popstate',check);
  check();
  button.onclick=async()=>{
    if(!route.test(location.pathname))return;
    const page=document.querySelector('main,[role=main]')||document;
    const headings=[...page.querySelectorAll('h1,[role=heading][aria-level="1"],h2,[role=heading][aria-level="2"]')];
    const title=headings.map(heading=>heading.innerText?.trim()).find(text=>text&&!/^(classroom|tu trabajo|el teu treball|your work)$/i.test(text))||document.title.trim();
    const description=page.querySelector('[data-testid="assignment-description"],[itemprop="description"],[aria-label="Instrucciones"],[aria-label="Instruccions"],[aria-label="Instructions"],.WOPwXe');
    const answer=answerField(page);
    const work=page.querySelector('[data-testid="student-work"],[aria-label="Tu trabajo"],[aria-label="El teu treball"],[aria-label="Your work"]');
    const existingDoc=[...(work?.querySelectorAll('a[href]')||[])].find(link=>/^https:\/\/docs\.google\.com\/document\/d\/[\w-]+(?:\/|$)/.test(link.href));
    status.textContent='';button.disabled=true;
    try{
      const result=await api.runtime.sendMessage({type:'prepareClassroomDraft',title,description:description?.innerText||'',answer:answer?answerText(answer):null,documentUrl:existingDoc?.href});
      if(!result?.ok)throw new Error(result?.error||'No se pudo abrir Mi Estudio.');
    }catch(error){status.textContent=error.message||'No se pudo abrir Mi Estudio.';}
    finally{button.disabled=false;}
  };
})();
