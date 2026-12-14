// Puente entre la web de Mi Estudio y la extensión. Solo reenvía mensajes; no lee nada de la página.
const api = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;
const VERSION = api.runtime.getManifest().version;
const hello=async()=>{
  const inspect=async type=>{try{return await api.runtime.sendMessage({type});}catch{return null;}};
  const [status,channel]=await Promise.all([inspect('getSetupStatus'),inspect('updateMode')]);
  if(!status)return;
  window.postMessage({type:'MS_EXT_PERMISSIONS',ready:status?.ready===true},location.origin);
  window.postMessage({type:'MS_EXT_HERE',version:VERSION,syncProtocol:2,updateMode:channel,microsoftSync:true},location.origin);
};
hello();
document.addEventListener('DOMContentLoaded', hello);
window.addEventListener('message', e => {
  if(e.source !== window || e.origin!==location.origin || !e.data || typeof e.data.type !== 'string') return;
  if(e.data.type === 'MS_EXT_PING') hello();
  if(e.data.type==='MS_EXT_CLASSROOM_DRAFT'&&/^[a-f0-9-]{36}$/.test(e.data.ticket||'')){
    const ticket=e.data.ticket;
    api.runtime.sendMessage({type:'readClassroomDraft',ticket})
      .then(result=>window.postMessage({type:'MS_EXT_CLASSROOM_DRAFT_RESULT',ticket,...result},location.origin))
      .catch(()=>window.postMessage({type:'MS_EXT_CLASSROOM_DRAFT_RESULT',ticket,error:'No se pudo abrir el borrador de Classroom.'},location.origin));
  }
  if(e.data.type==='MS_EXT_CLASSROOM_APPLY'&&/^[a-f0-9-]{36}$/.test(e.data.ticket||'')){
    const {ticket,request,text}=e.data;
    api.runtime.sendMessage({type:'applyClassroomDraft',ticket,text})
      .then(result=>window.postMessage({type:'MS_EXT_CLASSROOM_APPLY_RESULT',ticket,request,...result},location.origin))
      .catch(()=>window.postMessage({type:'MS_EXT_CLASSROOM_APPLY_RESULT',ticket,request,error:'Abre de nuevo la tarea de Classroom o copia el texto.'},location.origin));
  }
  if(e.origin===location.origin&&e.data.type==='MS_EXT_TASK_MATERIALS'&&/^[a-f0-9-]{36}$/.test(e.data.request||'')){
    const {url,request,source}=e.data;
    api.runtime.sendMessage({type:'getTaskMaterials',url,source})
      .then(result=>window.postMessage({type:'MS_EXT_TASK_MATERIALS_RESULT',request,...result},location.origin))
      .catch(()=>window.postMessage({type:'MS_EXT_TASK_MATERIALS_RESULT',request,error:'No se pudieron comprobar los archivos. Abre la actividad en la plataforma.'},location.origin));
  }
  if(e.origin===location.origin&&e.data.type==='MS_EXT_MICROSOFT_SYNC'&&/^[a-f0-9-]{36}$/.test(e.data.request||'')){
    const request=e.data.request;
    api.runtime.sendMessage({type:'microsoftSync'})
      .then(result=>window.postMessage({type:'MS_EXT_MICROSOFT_RESULT',request,...result},location.origin))
      .catch(()=>window.postMessage({type:'MS_EXT_MICROSOFT_RESULT',request,error:'No respondió la extensión. Recarga Mi Estudio.'},location.origin));
  }
  if(e.data.type === 'MS_EXT_KEYS') api.runtime.sendMessage({type: 'keys', selectionExplicit: e.data.selectionExplicit === true, ...globalThis.MiEstudioAI.cleanKeys(e.data)}).then(r => { if(r && !r.error) window.postMessage({type: 'MS_EXT_AI_PREFS', provider: r.provider, geminiSlot: r.geminiSlot}, location.origin); }).catch(() => {});
  if(e.data.type === 'MS_EXT_OPEN_ELEC' && /^https:\/\/[^/]*electude\.eu\//.test(e.data.url || '')) api.runtime.sendMessage({type: 'openElec', url: e.data.url});
  if(e.data.type==='MS_EXT_OPEN_SETUP')api.runtime.sendMessage({type:'openSetup'});
  if(e.data.type === 'MS_EXT_CAPTURE') api.runtime.sendMessage({type: 'capture'});
  if(e.data.type==='MS_EXT_SYNC'){
    const {what,moodleUrl,classroomUrl,from,requestId,automatic}=e.data;
    const fail=(error,busy=false)=>window.postMessage({type:'MS_EXT_SYNC_FAILED',requestId,error,busy},location.origin);
    api.runtime.sendMessage({type:'sync',what,moodleUrl,classroomUrl,from,requestId,automatic:automatic===true})
      .then(reply=>{if(reply?.accepted===false||reply?.error&&!reply.needsSetup)fail(reply.error,reply.busy===true);})
      .catch(()=>fail('La extensión no respondió. Recarga Mi Estudio y vuelve a sincronizar.'));
  }
  if(e.data.type==='MS_EXT_SYNC_CANCEL')api.runtime.sendMessage({type:'syncCancel',requestId:e.data.requestId}).catch(()=>{});
  if(e.data.type==='MS_EXT_SYNC_LOGIN')api.runtime.sendMessage({type:'syncLogin',source:e.data.source,requestId:e.data.requestId}).catch(()=>{});
});
api.runtime.onMessage.addListener(m => { if(m && typeof m.type === 'string' && m.type.startsWith('MS_')) window.postMessage(m, location.origin); });
