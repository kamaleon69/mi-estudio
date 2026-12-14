const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const permissions=require('../extension-chrome/permissions-core.js');
const app=fs.readFileSync(require.resolve('../index.html'),'utf8');
const background=fs.readFileSync(require.resolve('../extension-chrome/background.js'),'utf8');
const names=['moodle','classroom'];
function section(code,start,end){
  const from=code.indexOf(start),to=code.indexOf(end,from+start.length);
  assert.ok(from>=0&&to>from,start);
  return code.slice(from,to);
}

test('la actualización automática elige únicamente los orígenes vencidos y respeta las pausas',()=>{
  const ctx=vm.createContext({syncSources:names,syncHour:3600000});
  vm.runInContext(section(app,'function dueExtensionSources(','function quietRetry('),ctx);
  const now=10000000,targets={moodle:'site',classroom:'profile'};
  const cache={moodle:{at:now-60000,syncTarget:'site'},classroom:{at:now-3700000,syncTarget:'profile'}};
  const due=(...args)=>Array.from(ctx.dueExtensionSources(...args));
  assert.deepEqual(due(targets,cache,{},now),['classroom']);
  assert.deepEqual(due(targets,cache,{classroom:{target:'profile',until:now+60000}},now),[]);
  assert.deepEqual(due({...targets,classroom:'another'},cache,{classroom:{target:'profile',until:now+60000}},now),['classroom']);
  cache.moodle.partial=true;
  assert.deepEqual(due(targets,cache,{},now+600000),['moodle','classroom']);
});

test('una lectura parcial conserva tareas del mismo Moodle y no cambia la pantalla activa',()=>{
  const controls=[],notices=[];
  const previous={via:'marcador',syncTarget:'https://moodle.example|1',syncSite:'https://moodle.example',at:10,tasks:[{id:'ms1',title:'Anterior',status:'pending'}],courses:[]};
  const ctx=vm.createContext({URL,data:{moodle:previous},cfg:{moodleUrl:'https://moodle.example'},fromTs:()=>0,taskAttachments:()=>[],statusOf:()=> 'pending',store:{set(){}},SRC:{moodle:'Moodle'},isTouch:()=>false,$$:q=>{controls.push(q);return[];},msg:(...args)=>notices.push(args),extBusy:false});
  vm.runInContext(section(app,'function importData(','window.addEventListener(\'hashchange\', () => { if(importSync())'),ctx);
  const incoming={src:'moodle',site:'https://moodle.example',at:11,partial:true,tasks:[{id:'2',title:'Nueva',url:'https://moodle.example/task/2'}],courses:[]};
  assert.ok(ctx.importData(incoming,{navigate:false,announce:false,syncTarget:previous.syncTarget}));
  assert.deepEqual(Array.from(ctx.data.moodle.tasks,item=>item.id),['ms1','ms2']);
  assert.equal(controls.length,0);assert.equal(notices.length,0);
  assert.equal(ctx.importData({...incoming,at:9},{navigate:false,announce:false,syncTarget:previous.syncTarget}),false);
  assert.ok(ctx.importData({...incoming,site:'https://other.example',at:12,tasks:[{id:'3',title:'Otro centro',url:'https://other.example/task/3'}]},{navigate:false,announce:false,syncTarget:'https://other.example|1'}));
  assert.deepEqual(Array.from(ctx.data.moodle.tasks,item=>item.id),['ms3']);
});

function runtime({origin='https://moodle.example/my/',ready=true,mode='normal'}={}){
  const messages=[],closed=[],opened=[],listeners={};
  let finish;
  const done=new Promise(resolve=>{finish=resolve;});
  const api={runtime:{id:'mi-estudio',getURL:file=>file,onMessage:{addListener:fn=>{listeners.message=fn;}},onInstalled:{addListener(){}},getManifest:()=>({version:'2.4.2'})},
    storage:{local:{get:async()=>({})}},management:{getSelf:async()=>({installType:mode})},
    permissions:{contains:async()=>ready},action:{onClicked:{addListener(){}}},
    tabs:{create:async opts=>{opened.push(opts);return{id:opened.length};},get:async id=>({id,status:'complete',url:origin}),remove:async id=>closed.push(id),sendMessage:async(tab,message)=>{messages.push({tab,...message});if(message.type==='MS_EXT_DONE')finish();}}};
  const context=vm.createContext({chrome:api,MiEstudioPermissions:permissions,URL,setTimeout,clearTimeout,setInterval,clearInterval});
  vm.runInContext(background,context);
  const sender={id:'mi-estudio',url:'https://kamaleon69.github.io/mi-estudio/',frameId:0,tab:{id:99,windowId:3}};
  return {api,context,messages,closed,opened,done,request:(m,s=sender)=>new Promise(resolve=>listeners.message(m,s,resolve)),sender};
}

test('la lectura automática deja pendiente una sesión caducada y cierra su pestaña',async()=>{
  const f=runtime({origin:'https://moodle.example/login/index.php'});
  const result=await f.request({type:'sync',automatic:true,requestId:'auto',what:['moodle'],moodleUrl:'https://moodle.example'});
  assert.equal(result.accepted,true);
  await f.done;
  assert.equal(f.messages.some(m=>m.login),false);
  assert.equal(f.messages.find(m=>m.type==='MS_EXT_RESULT').result.needsLogin,true);
  assert.ok(f.messages.every(m=>m.requestId==='auto'&&m.tab===99));
  assert.deepEqual(f.closed,[1]);assert.equal(f.opened[0].active,false);
});

test('el inicio automático sin permisos y los mensajes ajenos no abren pestañas',async()=>{
  const f=runtime({ready:false});
  const message={type:'sync',automatic:true,requestId:'auto',what:['moodle'],moodleUrl:'https://moodle.example'};
  assert.match((await f.request(message,{...f.sender,frameId:1})).error,/Abre Mi Estudio/);
  assert.equal((await f.request(message)).ready,false);
  assert.deepEqual(f.opened,[]);
});

test('el modo de actualización se deriva de la instalación sin pedir permisos nuevos',async()=>{
  assert.equal(await runtime().request({type:'updateMode'}),'automatic');
  assert.equal(await runtime({mode:'development'}).request({type:'updateMode'}),'manual');
  assert.equal(await runtime({mode:'sideload'}).request({type:'updateMode'}),'unknown');
});
