const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Permissions=require('../extension-chrome/permissions-core.js'),Diagnostics=require('../extension-chrome/diagnostics.js'),AI=require('../ai-providers.js');
function runtime({ready=false,ai={}}={}){
 const state={ready,pages:[],effects:[],messages:[],saved:{ai},listeners:{},created:0};
 const api={runtime:{id:'test',getURL:file=>'chrome-extension://test/'+file,getManifest:()=>({version:'1.15.0'}),onMessage:{addListener:fn=>state.listeners.message=fn},onInstalled:{addListener:fn=>state.listeners.install=fn},onStartup:{addListener:fn=>state.listeners.startup=fn}},permissions:{contains:async request=>{state.lastCheck=request;return state.ready;},onAdded:{addListener:fn=>state.listeners.added=fn},onRemoved:{addListener:fn=>state.listeners.removed=fn}},storage:{local:{get:async key=>typeof key==='string'?{[key]:state.saved[key]}:Object.fromEntries(key.map(k=>[k,state.saved[k]])),set:async value=>Object.assign(state.saved,value)}},tabs:{query:async()=>state.pages,create:async value=>{const tab={id:++state.created,url:value.url};state.pages.push(tab);return tab;},update:async(id,value)=>{state.effects.push('focus');return{...state.pages.find(tab=>tab.id===id),...value};},get:async id=>state.pages.find(tab=>tab.id===id),sendMessage:async(id,message)=>state.messages.push({id,message}),captureVisibleTab:async()=>{state.effects.push('capture');return'data:image/jpeg;base64,aW1n';}},action:{onClicked:{addListener:fn=>state.listeners.action=fn}}};
 return{api,state};
}
function background(options={}){
 const fixture=runtime(options),context=vm.createContext({chrome:fixture.api,MiEstudioPermissions:Permissions,MiEstudioDiagnostics:Diagnostics,MiEstudioAI:AI,MiEstudioElectude:{},AbortController,URL,Uint8Array,btoa,setTimeout,clearTimeout,fetch:async()=>{fixture.state.effects.push('fetch');return{ok:true,json:async()=>({})};},console});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension-chrome/background.js'),'utf8'),context);
 context.effects=fixture.state.effects;
 vm.runInContext("elecAsk=async()=>{effects.push('ai');return{text:'RESPUESTA: [O1]'};};elecShot=async()=>{effects.push('capture');return{dataUrl:null};};askLocalModel=async()=>{effects.push('local');return{};};verifyVFScreen=async()=>{effects.push('verify');return{};};runSync=()=>effects.push('sync');captureElectude=()=>effects.push('capture');openLocalAI=async()=>{effects.push('open-local');return{};};localStatus=async()=>{effects.push('local-status');return{};};",context);
 const send=(message,sender={id:'test',url:'https://centro.electude.eu/',tab:{id:99,url:'https://centro.electude.eu/'}})=>new Promise(resolve=>fixture.state.listeners.message(message,sender,resolve));
 return{...fixture,context,send};
}
test('los permisos iniciales incluyen captura persistente y copia, sin lectura del portapapeles',()=>{
 assert.deepEqual(Permissions.REQUIRED,{origins:['<all_urls>'],permissions:['clipboardWrite']});assert.ok(!Permissions.REQUIRED.permissions.includes('clipboardRead'));
});
test('dos peticiones simultáneas abren una sola preparación y no conceden permisos por su cuenta',async()=>{
 const f=runtime(),access=new Permissions.Access(f.api);const results=await Promise.all([access.ensure(99),access.ensure(99)]);assert.ok(results.every(result=>result.needsSetup&&!result.ready));assert.equal(f.state.created,1);assert.equal(f.state.pages[0].url,'chrome-extension://test/estado.html');assert.deepEqual(f.state.effects,[]);
});
test('instalar sin permisos abre primero la preparación y no hace consultas de red',async()=>{
 const f=background();await f.state.listeners.install({reason:'install'});assert.equal(f.state.created,1);assert.equal(f.state.pages[0].url,'chrome-extension://test/estado.html');assert.ok(!f.state.effects.includes('fetch'));
});
test('consultar el estado de permisos no abre ventanas ni solicita permisos',async()=>{
 const f=background(),state=await f.send({type:'getSetupStatus'});assert.equal(state.ready,false);assert.equal(f.state.created,0);assert.equal(f.state.effects.length,0);
});
for(const type of ['elecAsk','elecShot','localAsk','elecVerifyVF','elecVerifyChoices','sync','capture','openLocalAI','localStatus'])test('antes de los permisos no actúa: '+type,async()=>{
 const f=background(),sender=type==='sync'?{id:'test',frameId:0,url:'https://kamaleon69.github.io/mi-estudio/',tab:{id:99}}:undefined;const result=await f.send({type,requestId:1},sender);assert.equal(result.needsSetup,true);assert.equal(f.state.created,1);assert.ok(f.state.effects.every(effect=>effect==='focus'));if(type==='sync')assert.ok(f.state.messages.some(item=>item.message.type==='MS_EXT_DONE'));if(type==='capture')assert.ok(f.state.messages.some(item=>item.message.type==='MS_EXT_CAPERR'));
});
test('después de los permisos se permite la consulta solicitada',async()=>{
 const f=background({ready:true}),result=await f.send({type:'elecAsk'});assert.equal(result.text,'RESPUESTA: [O1]');assert.deepEqual(f.state.effects,['ai']);assert.equal(f.state.created,0);
});
test('un clic en el icono sin preparación no inyecta ni analiza la página',async()=>{
 const f=background();await f.state.listeners.action({id:99,url:'https://centro.electude.eu/'});assert.equal(f.state.created,1);assert.ok(!f.state.effects.includes('ai'));assert.equal(f.state.messages.length,0);
});
test('al retirar permisos se avisa al panel para cancelar el rellenado pendiente',async()=>{
 const f=runtime(),access=new Permissions.Access(f.api);f.state.pages=[{id:99,url:'https://centro.electude.eu/'}];await access.notify();assert.equal(f.state.messages[0].message.type,'MS_PERMISSIONS_STATE');assert.equal(f.state.messages[0].message.ready,false);
});
test('Comenzar comprueba otra vez los permisos y vuelve a la tarea que los necesitaba',async()=>{
 const f=runtime(),access=new Permissions.Access(f.api);await access.ensure(99);f.state.ready=true;f.state.pages.push({id:99,url:'https://centro.electude.eu/'});const state=await access.start();assert.equal(state.ready,true);assert.ok(f.state.saved.permissionSetup.at);assert.equal(f.state.created,1);assert.ok(f.state.effects.includes('focus'));
});
test('un informe se guarda sin claves y abre su página sin consultar la IA',async()=>{
 const secret='private-key-test-123456',f=background({ai:{geminiKey:secret,geminiKey2:'alternate-secret-123456'}});
 const result=await f.send({type:'createErrorReport',report:{activity:{question:'Tensión'},analysis:{error:'Error '+secret,headers:{Authorization:'Bearer '+secret},text:'Usó alternate-secret-123456'}},analysisImage:'data:image/jpeg;base64,aW1n'});
 assert.equal(result.opened,true);assert.equal(f.state.effects.length,0);const saved=JSON.stringify(f.state.saved.errorReportDraft);assert.doesNotMatch(saved,/private-key-test|alternate-secret/);assert.match(saved,/CLAVE_OCULTA/);assert.match(f.state.pages[0].url,/informe\.html#/);
});
