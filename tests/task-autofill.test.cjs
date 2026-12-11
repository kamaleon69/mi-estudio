const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const P=require('../ai-providers.js'),T=require('../task-autofill.js');
const Editor=require('../task-editor.js');
const base={task:{id:'m1',title:'Inflador híbrido',course:'Seguridad'},statement:'Explica los dos pasos de activación.',draft:'Ya he escrito esta introducción.',language:'ca'};
test('autocompletar exige enunciado o captura y conserva el idioma elegido sobre el del enunciado',()=>{
 const prompt=T.prompt(base);assert.match(prompt.instructions,/obligatorio.*català/);assert.match(prompt.instructions,/no repitas ni sustituyas/i);assert.match(prompt.text,/Ya he escrito/);
 assert.match(T.prompt({...base,language:'es'}).instructions,/obligatorio.*castellano/);
 assert.throws(()=>T.prompt({task:base.task}),/enunciado/);assert.doesNotThrow(()=>T.prompt({images:[{mime:'image/jpeg',data:'test'}]}));
 assert.equal(T.append('Mi texto original.','Continuación.'),'Mi texto original.\n\nContinuación.');
});
test('el editor adapta el borrador al formato y conserva los datos aportados',()=>{
 assert.equal(T.defaultFormat('SHORT_ANSWER_QUESTION'),'questions');
 assert.equal(T.defaultFormat('forum'),'auto');
 const prompt=T.prompt({...base,format:'table',details:'Medición: 12,3 V'});
 assert.match(prompt.instructions,/tabla Markdown/);
 assert.match(prompt.text,/Medición: 12,3 V/);
 const html=Editor.formatResult('| Parámetro | Valor |\n| --- | --- |\n| Tensión | <12 V |',String);
 assert.match(html,/<table><thead><tr><th>Parámetro<\/th><th>Valor<\/th>/);
 assert.match(html,/<td>&lt;12 V<\/td>/);
});
test('el resultado distingue un documento final de los datos imprescindibles',()=>{
 const pending=T.completionResult('DATOS_REQUERIDOS: [{"label":"Nombre","slot":1},{"label":"Clave API"},{"label":"Nómbré"},{"label":"Tensión","help":"Valor en voltios","slot":3}]');
 assert.deepEqual(pending.fields,[{key:'nombre',label:'Nombre',help:'',index:1},{key:'tension',label:'Tensión',help:'Valor en voltios',index:3}]);
 assert.deepEqual(T.completionResult('DOCUMENTO:\nRespuesta final'),{text:'Respuesta final'});
 assert.throws(()=>T.completionResult('DATOS_REQUERIDOS: {'),/lista de datos/);
});
test('el editor puede recibir texto parcial y campos obligatorios en la misma respuesta',()=>{
 const output={text:'HUECO 1: Descripción preparada.',fields:[{label:'Medición',slot:2,help:'En voltios'}]};
 const result=T.completionResult('AVANCE: '+JSON.stringify(output));
 assert.equal(result.text,output.text);
 assert.deepEqual(result.fields,[{key:'medicion',label:'Medición',help:'En voltios',index:2}]);
 assert.match(T.prompt({...base,collectRequired:true}).instructions,/AVANCE/);
});
test('se ofrecen los datos guardados al reconocer el mismo campo en castellano o catalán',()=>{
 const pending=T.completionResult('DATOS_REQUERIDOS: [{"label":"Nom i cognoms"},{"label":"Curs"}]');
 assert.equal(T.savedField({'nombre completo':'Anna Martí'},pending.fields[0].key),'Anna Martí');
 assert.equal(T.savedField({curs:'2º'},pending.fields[1].key),'2º');
 assert.equal(T.savedField({curso:'2º'},'curso academico'),'');
});
test('las pestañas bajo la barra de formato permiten acceder a un solo panel con clic o teclado',()=>{
 const page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.match(page,/<\/div>\s*<div class="taskDocTabs" role="tablist"/);
 const keys=['document','pdf','activity'],panels=new Map(keys.map(key=>[key,{hidden:false}]));
 const tabs=keys.map(key=>({
  dataset:{taskTab:key},setAttribute(name,value){this[name]=value;},getAttribute:()=>key,
  focus(){this.focused=true;}
 }));
 const list={querySelectorAll:()=>tabs},dialog={dataset:{},querySelector:selector=>selector==='.taskDocTabs'?list:panels.get(selector.slice(1))};
 const selected=[],select=Editor.mountTabs(dialog,key=>selected.push(key));
 assert.equal(panels.get('document').hidden,false);
 assert.equal(panels.get('pdf').hidden,true);
 tabs[1].onclick();
 assert.equal(tabs[0]['aria-selected'],'false');
 assert.equal(tabs[1]['aria-selected'],'true');
 assert.equal(panels.get('document').hidden,true);
 assert.equal(panels.get('pdf').hidden,false);
 assert.equal(dialog.dataset.taskView,'pdf');
 list.onkeydown({target:tabs[1],key:'ArrowRight',preventDefault(){}});
 assert.equal(tabs[2].focused,true);
 assert.equal(panels.get('activity').hidden,false);
 select('document');
 assert.deepEqual(selected,['document','pdf','activity','document']);
 assert.deepEqual(tabs.map(tab=>tab.tabIndex),[0,-1,-1]);
});
test('el visor usa la vista previa de Drive con la cuenta del PDF y conserva el enlace de Moodle',()=>{
 assert.equal(Editor.pdfPreviewUrl('https://drive.google.com/file/d/pdf-test/view?authuser=2&resourcekey=key&other=off'),
   'https://drive.google.com/file/d/pdf-test/preview?authuser=2&resourcekey=key');
 assert.equal(Editor.pdfPreviewUrl('https://drive.google.com/file/u/2/d/pdf-test/view'),
   'https://drive.google.com/file/d/pdf-test/preview?authuser=2');
 const moodle='https://moodle4.net.fje.edu/pluginfile.php/12/intro/ejercicio.pdf';
 assert.equal(Editor.pdfPreviewUrl(moodle),moodle);
 assert.equal(Editor.pdfPreviewUrl(moodle+'?forcedownload=1&token=test'),moodle+'?token=test');
 assert.equal(Editor.pdfPreviewUrl('javascript:alert(1)'),null);
});
const responses={gemini:{candidates:[{finishReason:'STOP',content:{parts:[{text:'Resposta completa.'}]}}]},claude:{stop_reason:'end_turn',content:[{type:'text',text:'Resposta completa.'}]},openai:{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Resposta completa.'}]}]},groq:{choices:[{finish_reason:'stop',message:{content:'Resposta completa.'}}]},openrouter:{choices:[{finish_reason:'stop',message:{content:'Resposta completa.'}}]}};
for(const provider of Object.keys(responses))test('autocompletar usa la API seleccionada: '+provider,async()=>{
 let sent;const config={aiProvider:provider,[provider+'Key']:'test-key',geminiKey:'principal',geminiKey2:'alternativa',geminiSlot:'secondary'};
 const composer=new T.Composer(async(url,options)=>{sent={url,options};return new Response(JSON.stringify(responses[provider]));});
 assert.equal(await composer.generate({...base,config,images:[{mime:'image/jpeg',data:'photo'}]}),'Resposta completa.');
 const body=JSON.parse(sent.options.body),serialized=JSON.stringify(body);assert.match(serialized,/català/);assert.match(serialized,/Ya he escrito/);assert.match(serialized,/photo/);
 if(provider==='gemini')assert.equal(sent.options.headers['x-goog-api-key'],'alternativa');
 if(provider==='openai'){assert.equal(body.store,false);assert.equal(body.stream,false);assert.equal(body.input[0].content[1].type,'input_image');}
 if(provider==='openrouter')assert.equal(body.model,'openrouter/free');
});
test('una clave ausente no dispara otra API ni genera texto',async()=>{
 let calls=0;const c=new T.Composer(async()=>{calls++;});
 await assert.rejects(()=>c.generate({...base,config:{aiProvider:'openai',geminiKey:'otra-clave'}}),/clave de API/);assert.equal(calls,0);
});
test('una cuota agotada no dispara reintentos ni cambia el proveedor',async()=>{
 let calls=0;const c=new T.Composer(async()=>{calls++;return new Response(JSON.stringify({error:{message:'Quota exceeded per day',code:429}}),{status:429});});
 await assert.rejects(()=>c.generate({...base,config:{aiProvider:'gemini',geminiKey:'test',openaiKey:'otra'}}),/cuota diaria/);assert.equal(calls,1);
});
test('las respuestas incompletas y las canceladas no se aplican al borrador',async()=>{
 const c=new T.Composer(async()=>new Response(JSON.stringify({status:'incomplete',output:[{type:'message',content:[{type:'output_text',text:'Texto parcial'}]}]})));
 await assert.rejects(()=>c.generate({...base,config:{aiProvider:'openai',openaiKey:'test'}}),/no terminó/);
 const controller=new AbortController();controller.abort();
 const other=new T.Composer(async()=>new Response(JSON.stringify(responses.gemini)));
 await assert.rejects(()=>other.generate({...base,config:{aiProvider:'gemini',geminiKey:'test'},signal:controller.signal}),{name:'AbortError'});
});

function ui(statusOf=()=> 'pending',editorId='#draft',options={}){
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),fields={},saved=new Map(),requests=[],editorActions={};
 const element=(value='')=>({value,textContent:'',disabled:false,hidden:false,isConnected:true,listeners:{},children:[],
  addEventListener(event,fn){(this.listeners[event]||=[]).push(fn);},removeEventListener(event,fn){this.listeners[event]=this.listeners[event].filter(value=>value!==fn);},
  dispatchEvent(event){for(const fn of this.listeners[event.type]||[])fn(event);this.oninput?.(event);},removeAttribute(){},setAttribute(){},focus(){},before(panel){this.panel=panel;},
  append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;}});
 for(const id of ['#taskLanguage','#taskStatement','#taskGenerate','#taskCancel','#taskUndo','#taskGenerateStatus','#taskImage','#taskImageStatus','#taskProvider','#taskFormat','#taskDetails','#taskApply','#taskExistingDoc','#taskTemplate','#taskDocSettings','#taskRequired','#taskRequiredFields','#taskRequiredNotice','#taskRequiredSubmit','#taskForget'])fields[id]=element();
 const editor=element(options.text??'Texto conservado.');editor.id=editorId.slice(1);const dlg={...element(),open:false,showModal(){this.open=true;},close(){this.open=false;}};
 fields[editorId]=editor;fields['#taskDoc']=dlg;fields['#dlgBody']={querySelectorAll:()=>[]};
 const button=element();
 const context=vm.createContext({$:selector=>fields[selector],$$:()=>[],taskDraftKey:task=>task.id,taskEditorMaterials:()=>[],matchMedia:()=>({matches:false}),document:{createElement:tag=>tag==='button'?button:element()},store:{get:(key,fallback)=>saved.get(key)??fallback,set:(key,value)=>saved.set(key,value)},statusOf,htmlToText:value=>value,esc:value=>value,md:String,SRC:{moodle:'Moodle'},URL,ai:{busy:false},cfg:{aiProvider:'gemini',geminiKey:'test'},Providers:P,AbortController,Event,shrinkImage:async()=>({mime:'image/jpeg',data:'image'}),MiEstudioTaskAI:{...T,Composer:class{generate(input){return new Promise((resolve,reject)=>requests.push({input,resolve,reject}));}}},
  MiEstudioTaskEditor:{mount(_dialog,{onSave}){
    const sheet=editor;const snapshot=()=>({text:sheet.value,html:sheet.value});
    return {snapshot,sheet,setLocalPdf(file){editorActions.pdf=file;},selectTab(key){editorActions.tab=key;},
      slotCount:()=>options.slots||0,fillSlots(text){let n=0, filled=0;const answers=Editor.slotAnswers(text);sheet.value=sheet.value.replace(/_{3,}/g,word=>{const suggestion=answers.get(++n);if(!suggestion)return word;filled++;return suggestion;});onSave(snapshot());return filled;},append(text){sheet.value=T.append(sheet.value,text);onSave(snapshot());},restore(text){sheet.value=text;onSave(snapshot());}};
  }}});
 vm.runInContext(html.slice(html.indexOf('function taskMaterial('),html.indexOf('function taskEditorMaterials(')),context);
 vm.runInContext(html.slice(html.indexOf('let taskAutofillJob=null;'),html.indexOf('async function openTaskInner(')),context);
 vm.runInContext('mountTaskAutofill({id:"m1",src:"moodle",title:"Seguridad",desc:"Explica la seguridad pasiva."})()',context);
 return{fields,editor,dlg,saved,requests,context,button,editorActions,generate:()=>fields['#taskGenerate'].onclick()};
}
test('el botón añade el resultado en català y lo guarda sin reemplazar el texto original',async()=>{
 const u=ui();u.fields['#taskLanguage'].value='ca';u.fields['#taskLanguage'].onchange();const pending=u.generate();assert.equal(u.requests[0].input.language,'ca');assert.equal(u.saved.get('taskLanguage'),'ca');
 u.requests[0].resolve('Continuació en català.');await pending;assert.equal(u.editor.value,'Texto conservado.\n\nContinuació en català.');assert.equal(u.saved.get('draft_m1'),u.editor.value);
});
test('la actividad pide datos antes de escribir y solo guarda el campo autorizado',async()=>{
 const u=ui(),first=u.generate();
 u.saved.set('taskAutofillProfile',{nombre:'Nombre previo',curso:'Curso privado'});
 u.requests[0].resolve('DATOS_REQUERIDOS: [{"label":"Nombre"},{"label":"Medición","slot":2}]');await first;
 assert.equal(u.fields['#taskRequired'].hidden,false);
 assert.equal(u.fields['#taskGenerate'].hidden,true);
 assert.equal(u.editor.value,'Texto conservado.');
 assert.equal(u.requests[0].input.userData.length,0);
 const [name,reading]=u.fields['#taskRequiredFields'].children;
 assert.equal(name.children[1].value,'Nombre previo');
 assert.match(reading.className,/taskMissing/);
 await u.generate();assert.equal(u.requests.length,1);
 name.children[1].value='Anna';name.children[2].children[1].value='profile';
 reading.children[1].value='12,3 V';reading.children[1].oninput();
 assert.doesNotMatch(reading.className,/taskMissing/);
 let submitted=false;
 const second=u.fields['#taskRequired'].onsubmit({preventDefault(){submitted=true;}});
 assert.equal(submitted,true);
 assert.deepEqual(JSON.parse(JSON.stringify(u.requests[1].input.userData)),[{label:'Nombre',value:'Anna'},{label:'Medición',value:'12,3 V'}]);
 u.requests[1].resolve('DOCUMENTO:\nAnna midió 12,3 V.');await second;
 assert.match(u.editor.value,/Anna midió 12,3 V/);
 assert.equal(u.fields['#taskRequired'].hidden,true);
 assert.equal(u.fields['#taskGenerate'].hidden,false);
 assert.equal(u.fields['#taskRequiredNotice'].textContent,'Documento actualizado.');
 assert.deepEqual(JSON.parse(JSON.stringify(u.saved.get('taskAutofillProfile'))),{nombre:'Anna',curso:'Curso privado'});
});
test('cambiar el enunciado vuelve a mostrar Autocompletar y descarta los datos pedidos para el anterior',async()=>{
 const u=ui(),pending=u.generate();
 u.requests[0].resolve('DATOS_REQUERIDOS: [{"label":"Nombre"}]');await pending;
 u.fields['#taskStatement'].value='Explica el funcionamiento del sistema.';
 u.fields['#taskStatement'].oninput();
 assert.equal(u.fields['#taskRequired'].hidden,true);
 assert.equal(u.fields['#taskGenerate'].hidden,false);
});
test('el detalle de la actividad distingue los PDF y documentos y avisa cuando no tiene archivos',()=>{
 const page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const context=vm.createContext({URL,esc:value=>value.replace(/"/g,'&quot;')});
 vm.runInContext(page.slice(page.indexOf('function taskMaterial('),page.indexOf('function taskEditorMaterials(')),context);
 const moodle=context.taskMaterial('https://moodle4.net.fje.edu/pluginfile.php/42/intro/Prueba%20A.pdf?token=test','Prueba A');
 assert.equal(new URL(moodle.download).searchParams.get('forcedownload'),'1');
 assert.equal(new URL(moodle.download).searchParams.get('token'),'test');
 const google=context.taskMaterial('https://drive.google.com/file/d/test_ID/view?authuser=2&resourcekey=key','Ficha','application/pdf');
 assert.equal(google.download,'https://drive.google.com/uc?export=download&id=test_ID&authuser=2&resourcekey=key');
 const docs=context.taskMaterial('https://docs.google.com/document/u/2/d/doc-id/edit','Plantilla del portafolio');
 assert.equal(docs.type,'Google Docs');
 assert.equal(docs.download,undefined);
 const word=context.taskMaterial('https://moodle4.net.fje.edu/pluginfile.php/42/intro/Manual.docx','Manual');
 assert.equal(word.type,'DOCX');
 const files=context.taskAttachments([{href:'javascript:alert(1)',label:'Archivo.pdf'},google,google,moodle,docs,word]);
 assert.equal(files.length,4);
 assert.match(context.taskAttachmentList(files),/Descargar PDF: Ficha/);
 assert.match(context.taskAttachmentList(files),/Google Docs.*Plantilla del portafolio/);
 assert.match(context.taskAttachmentList([]),/No se han encontrado PDF ni documentos/);
});
test('la extensión solo lee archivos de las rutas de actividad y conserva la cuenta de Drive',async()=>{
 const script=fs.readFileSync(path.join(__dirname,'../extension-chrome/background.js'),'utf8');
 const href='https://classroom.google.com/u/2/c/curso/a/tarea/details';
 const file={href:'https://drive.google.com/file/d/pdf-test/view',innerText:'Ficha de clase.pdf',
   getAttribute:()=>null,getClientRects:()=>[{}],closest:()=>null};
 const docs={...file,href:'https://docs.google.com/document/d/doc-test/edit',innerText:'Plantilla'};
 const main={querySelector:()=>({innerText:'Enunciado'}),querySelectorAll:()=>[file,docs]};
 const context=vm.createContext({URL,URLSearchParams,location:new URL(href),document:{querySelector:()=>main}});
 vm.runInContext(script.slice(script.indexOf('function materialTaskUrl('),script.indexOf('// ---------- Ayuda IA en Electude ----------')),context);
 assert.equal(context.materialTaskUrl('https://example.com/c/curso/a/tarea/details','classroom'),null);
 assert.equal(context.materialTaskUrl('https://moodle4.net.fje.edu/mod/assign/view.php?id=12&action=editsubmission','moodle').href,'https://moodle4.net.fje.edu/mod/assign/view.php?id=12');
 const result=await context.readTaskDocument('classroom',href);
 assert.equal(result.description,'Enunciado');
 assert.equal(result.attachments[0].href,'https://drive.google.com/file/d/pdf-test/view?authuser=2');
 assert.equal(result.attachments[1].href,'https://docs.google.com/document/d/doc-test/edit?authuser=2');
});
test('editar el borrador mientras responde la IA conserva la edición y descarta su resultado',async()=>{
 const u=ui(),pending=u.generate();u.editor.value='Edición manual';u.editor.dispatchEvent(new Event('input'));assert.equal(u.requests[0].input.signal.aborted,true);
 u.requests[0].resolve('Respuesta antigua');await pending;assert.equal(u.editor.value,'Edición manual');
});
test('cambiar el idioma, cerrar o cancelar impide que una respuesta tardía escriba en la tarea',async()=>{
 for(const action of ['language','close','cancel']){
  const u=ui(),pending=u.generate();
  if(action==='language'){u.fields['#taskLanguage'].value='ca';u.fields['#taskLanguage'].onchange();}
  if(action==='close'){u.dlg.open=false;vm.runInContext('cancelTaskAutofill()',u.context);}
  if(action==='cancel')u.fields['#taskCancel'].onclick();
  u.requests[0].resolve('Antigua');await pending;assert.equal(u.editor.value,'Texto conservado.');
 }
});
test('una petición cancelada no habilita el botón de una generación posterior todavía pendiente',async()=>{
 const u=ui(),first=u.generate();u.fields['#taskCancel'].onclick();const second=u.generate();
 u.requests[0].resolve('Antigua');await first;assert.equal(u.fields['#taskGenerate'].disabled,true);u.requests[1].resolve('Nueva');await second;assert.match(u.editor.value,/Nueva$/);assert.doesNotMatch(u.editor.value,/Antigua/);
});
test('una tarea entregada permite editar el documento y deja desactivada la generación',async()=>{const u=ui(()=> 'submitted');assert.equal(u.button.textContent,'Abrir documento');assert.equal(u.fields['#taskGenerate'].disabled,true);await u.generate();assert.equal(u.requests.length,0);});
test('el mismo autocompletado funciona en el editor de texto en línea de Moodle',async()=>{
 const u=ui(()=> 'pending','#mText'),pending=u.generate();u.requests[0].resolve('Texto en línea.');await pending;assert.match(u.editor.value,/Texto en línea\.$/);assert.equal(u.saved.get('draft_m1'),u.editor.value);
 assert.equal(u.fields['#taskApply'].hidden,false);await u.fields['#taskApply'].onclick();assert.equal(u.dlg.open,false);
});
test('Autocompletar rellena huecos en la hoja existente y conserva el resto del documento',async()=>{
 const u=ui(()=> 'pending','#draft',{text:'Nombre: ____. Resultado: ____. Apartado ya revisado.',slots:2});
 const pending=u.generate();
 assert.equal(u.requests[0].input.slots,2);
 assert.match(T.prompt(u.requests[0].input).instructions,/únicamente los 2 huecos/);
 u.requests[0].resolve('HUECO 1: Anna\nHUECO 2: [PENDIENTE]');await pending;
 assert.equal(u.editor.value,'Nombre: Anna. Resultado: ____. Apartado ya revisado.');
 assert.match(u.fields['#taskGenerateStatus'].textContent,/1 de 2 huecos/);
 assert.equal(Editor.slotAnswers('HUECO 1: A\nHUECO 1: B').has(1),false);
});
test('se espera a preparar la captura antes de permitir una consulta',async()=>{
 const u=ui();let finish;u.context.shrinkImage=()=>new Promise(resolve=>finish=resolve);
 u.fields['#taskImage'].files=[{name:'foto.jpg',type:'image/jpeg'}];const loading=u.fields['#taskImage'].onchange();assert.equal(u.fields['#taskGenerate'].disabled,true);await u.generate();assert.equal(u.requests.length,0);
 finish({mime:'image/jpeg',data:'captura'});await loading;const pending=u.generate();assert.equal(u.requests[0].input.images[0].data,'captura');u.requests[0].resolve('Texto de la foto.');await pending;
});
test('el PDF que se adjunta pasa al visor y una tarea vacía abre la pestaña del enunciado',async()=>{
 const u=ui(()=> 'pending','#draft',{text:''});
 u.fields['#taskStatement'].value='';
 await u.generate();
 assert.equal(u.editorActions.tab,'activity');
 assert.equal(u.requests.length,0);
 const file={name:'ejercicio.pdf',type:'application/pdf'};
 u.context.MiEstudioDocument={read:async()=>({name:file.name,pdf:'documento-validado'})};
 u.fields['#taskImage'].files=[file];await u.fields['#taskImage'].onchange();
 assert.equal(u.editorActions.pdf,file);
 assert.equal(u.requests.length,0);
 u.fields['#taskImage'].files=[];await u.fields['#taskImage'].onchange();
 assert.equal(u.editorActions.pdf,null);
});
test('Deshacer recupera exactamente el borrador anterior y lo guarda',async()=>{
 const u=ui(),pending=u.generate();u.requests[0].resolve('Texto añadido.');await pending;u.fields['#taskUndo'].onclick();assert.equal(u.editor.value,'Texto conservado.');assert.equal(u.saved.get('draft_m1'),'Texto conservado.');assert.equal(u.fields['#taskUndo'].hidden,true);
});
test('Deshacer no elimina las ediciones manuales posteriores a la generación',async()=>{
 const u=ui(),pending=u.generate();u.requests[0].resolve('Texto añadido.');await pending;u.editor.value+=' Edición nueva.';u.fields['#taskUndo'].onclick();assert.match(u.editor.value,/Edición nueva\.$/);
});
test('una respuesta tardía de la IA no pisa un borrador guardado en otra pestaña',async()=>{
 const u=ui(),pending=u.generate();
 u.saved.set('draft_m1','Edición desde otra pestaña.');
 u.requests[0].resolve('Texto antiguo.');await pending;
 assert.equal(u.saved.get('draft_m1'),'Edición desde otra pestaña.');
 assert.doesNotMatch(u.editor.value,/Texto antiguo/);
 assert.match(u.fields['#taskGenerateStatus'].textContent,/edición más reciente/);
});
test('abrir desde Classroom conserva la cuenta y transfiere el enunciado por un ticket de un solo uso',async()=>{
 const script=fs.readFileSync(path.join(__dirname,'../extension-chrome/background.js'),'utf8');
 const record={},opened=[],ticket='01234567-abcd-4567-abcd-012345678901';
 const storage={get:async key=>key?{[key]:record[key]}:{...record},set:async items=>Object.assign(record,items),remove:async key=>delete record[key]};
 const context=vm.createContext({URL,crypto:{randomUUID:()=>ticket},APP_URL:'https://kamaleon69.github.io/mi-estudio/',api:{storage:{session:storage},tabs:{create:async tab=>opened.push(tab)}}});
 vm.runInContext(script.slice(script.indexOf('const taskInbox='),script.indexOf('async function elecShot')),context);
 await assert.rejects(context.prepareClassroomDraft({title:'Otro sitio'},'https://example.com/c/curso/a/tarea/details'),/Classroom/);
 await context.prepareClassroomDraft({title:'Foro',description:'Lee el enunciado.'},'https://classroom.google.com/u/2/c/curso/q/tarea/details?authuser=2&extra=ignorado');
 assert.equal(opened[0].url,'https://kamaleon69.github.io/mi-estudio/#classroom-draft='+ticket);
 const {task}=await context.readClassroomDraft(ticket);
 assert.equal(task.desc,'Lee el enunciado.');
 assert.equal(task.url,'https://classroom.google.com/u/2/c/curso/q/tarea/details?authuser=2');
 assert.match((await context.readClassroomDraft(ticket)).error,/Vuelve a abrir/);
});
test('poner el borrador en Classroom apunta al campo original y rechaza otra pestaña de Mi Estudio',async()=>{
 const script=fs.readFileSync(path.join(__dirname,'../extension-chrome/background.js'),'utf8');
 const record={},sent=[],ticket='01234567-abcd-4567-abcd-012345678901';
 const storage={get:async key=>key?{[key]:record[key]}:{...record},set:async items=>Object.assign(record,items),remove:async key=>delete record[key]};
 const tabs={create:async()=>({}),sendMessage:async(...args)=>{sent.push(args);return {ok:true};}};
 const context=vm.createContext({URL,crypto:{randomUUID:()=>ticket},APP_URL:'https://kamaleon69.github.io/mi-estudio/',api:{storage:{session:storage},tabs}});
 vm.runInContext(script.slice(script.indexOf('const taskInbox='),script.indexOf('async function elecShot')),context);
 await context.prepareClassroomDraft({title:'Respuesta corta',answer:'Texto previo'},'https://classroom.google.com/u/2/c/curso/sa/tarea/details',11);
 assert.equal((await context.readClassroomDraft(ticket,22)).target,ticket);
 assert.match((await context.applyClassroomDraft({ticket,text:'Otro'},33)).error,/Vuelve a abrir/);
 assert.equal(sent.length,0);
 assert.equal((await context.applyClassroomDraft({ticket,text:'Texto previo. Continuación.'},22)).ok,true);
 assert.equal(sent[0][0],11);
 assert.equal(sent[0][1].expected,'Texto previo');
 assert.equal(sent[0][1].taskKey,'/u/2/c/curso/sa/tarea/details|');
 assert.equal(record['classroomDraftTarget:'+ticket].expected,'Texto previo. Continuación.');
});
test('el editor nativo de Classroom conserva una edición que el alumno hizo después de abrir el borrador',()=>{
 const script=fs.readFileSync(path.join(__dirname,'../extension-chrome/classroom-draft.js'),'utf8');
 const bubble={append(){}}, element=()=>({style:{},attachShadow:()=>bubble,setAttribute(){}}), events=[];
 let listener;
 class Answer {
  constructor(){this.text='Lo último que escribió el alumno';this.tagName='TEXTAREA';this.maxLength=-1;}
  get value(){return this.text;}
  set value(value){this.text=value;}
  getAttribute(name){return name==='aria-label'?'Tu respuesta':'';}
  closest(){return null;}
  getClientRects(){return [{}];}
  dispatchEvent(event){events.push(event.type);}
 }
 const input=new Answer();
 const context=vm.createContext({document:{createElement:element,body:bubble,querySelectorAll:()=>[input],getElementById:()=>null},
  location:{pathname:'/u/2/c/curso/sa/tarea/details',search:''},URLSearchParams,HTMLTextAreaElement:Answer,Event,
  addEventListener(){},MutationObserver:class{observe(){}},
  chrome:{runtime:{id:'mi-estudio',onMessage:{addListener:fn=>{listener=fn;}}}}});
 vm.runInContext(script,context);
 const response=(expected,taskKey='/u/2/c/curso/sa/tarea/details|')=>{
  let result;
  listener({type:'classroomInsertDraft',taskKey,expected,text:'Respuesta revisada'}, {id:'mi-estudio'},value=>{result=value;});
  return result;
 };
 assert.match(response('Respuesta antigua').error,/ha cambiado/);
 assert.match(response(input.value,'/u/1/c/curso/sa/tarea/details|').error,/ya no está editable/);
 assert.deepEqual(events,[]);
 assert.equal(response(input.value).ok,true);
 assert.equal(input.value,'Respuesta revisada');
 assert.deepEqual(events,['input','change']);
});
test('el borrador tiene la misma clave cuando se abre desde Classroom o desde la lista sincronizada',()=>{
 const page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const context=vm.createContext({URL});
 vm.runInContext(page.slice(page.indexOf('function taskDraftKey('),page.indexOf('function taskDraft(')),context);
 vm.runInContext(page.slice(page.indexOf('function classroomWorkKey('),page.indexOf('function requestClassroomDraft(')),context);
 assert.equal(context.taskDraftKey({src:'classroom',id:'g4',url:'https://classroom.google.com/c/curso/a/tarea/details'}),
  context.taskDraftKey({src:'classroom',id:'registro-importado',url:'https://classroom.google.com/u/2/c/curso/sa/tarea/details'}));
 assert.equal(context.taskDraftKey({src:'moodle',id:'m3'}),'m3');
});

test('cada proveedor PDF recibe el documento como archivo y no como una imagen',async()=>{
 for(const provider of ['gemini','claude','openai']){
  let body;
  const composer=new T.Composer(async(_,options)=>{body=JSON.parse(options.body);return new Response(JSON.stringify(responses[provider]));});
  await composer.generate({config:{aiProvider:provider,[provider+'Key']:'test'},attachment:{name:'ejercicio.pdf',pdf:'JVBERg=='},language:'ca'});
  if(provider==='gemini')assert.equal(body.contents[0].parts[1].inline_data.mime_type,'application/pdf');
  if(provider==='claude')assert.equal(body.messages[0].content[1].type,'document');
  if(provider==='openai')assert.deepEqual(body.input[0].content[1],{type:'input_file',filename:'ejercicio.pdf',file_data:'data:application/pdf;base64,JVBERg=='});
 }
});
test('un PDF con un proveedor no admitido falla antes de enviar el material',async()=>{
 const composer=new T.Composer(()=>assert.fail('No debe enviar el PDF'));
 await assert.rejects(()=>composer.generate({config:{aiProvider:'groq',groqKey:'test'},attachment:{name:'tarea.pdf',pdf:'JVBERg=='}}),/selecciona Gemini/);
});
