const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {read}=require('../task-document.js');
const {crop}=require('../extension-chrome/lens-core.js');
const permissions=require('../extension-chrome/permissions-core.js');

test('los documentos de texto se leen localmente y un falso PDF se rechaza', async()=>{
 assert.deepEqual(await read(new File(['Pregunta 1\nExplica la diferencia.'],'tarea.txt')),{name:'tarea.txt',text:'Pregunta 1\nExplica la diferencia.'});
 await assert.rejects(()=>read(new File(['Texto corriente'],'tarea.pdf')), /PDF válido/);
 assert.ok((await read(new File(['%PDF-1.4\n'],'tarea.pdf'))).pdf);
});
test('Lens escala el recorte y descarta coordenadas fuera de la página',()=>{
 assert.deepEqual(crop({x:10,y:20,w:30,h:40,viewportWidth:100,viewportHeight:200},200,600),{sx:20,sy:60,sw:60,sh:120,width:60,height:120});
 assert.throws(()=>crop({x:90,y:0,w:30,h:10,viewportWidth:100,viewportHeight:100},100,100),/dentro/);
});
test('la sincronización mantiene las plataformas independientes y cierra solo sus pestañas',async()=>{
 const urls=[],closed=[],sent=[];
 let finish;const done=new Promise(resolve=>{finish=resolve;});
 const api={runtime:{onMessage:{addListener(){}},onInstalled:{addListener(){}},getURL:file=>file},action:{onClicked:{addListener(){}}},
 permissions:{},tabs:{
   create:async options=>{urls.push(options);return{id:urls.length};},
   get:async id=>({id,status:'complete',url:urls[id-1].url}),
   remove:async id=>closed.push(id),
   sendMessage:async(_,message)=>{sent.push(message);if(message.type==='MS_EXT_DONE')finish();}
 },scripting:{executeScript:async({target})=>target.tabId===1?[{result:{src:'moodle',tasks:[{id:'123'}]}}]:Promise.reject(new Error('Classroom no disponible'))}};
 const context=vm.createContext({chrome:api,MiEstudioPermissions:permissions,URL,setTimeout,clearTimeout,setInterval,clearInterval});
 vm.runInContext(fs.readFileSync(require.resolve('../extension-chrome/background.js'),'utf8')+'\nglobalThis.run=runSync;',context);
 const accepted=context.run(99,{requestId:'fixture',moodleUrl:'https://moodle.example/',classroomUrl:'https://classroom.google.com/u/1/a/not-turned-in/all'});
 assert.equal(accepted.accepted,true);
 assert.equal(context.run(100,{requestId:'separate'}).busy,true);
 await done;
 assert.ok(sent.every(message=>message.requestId==='fixture'));
 assert.ok(urls.every(tab=>tab.active===false));
 assert.deepEqual(closed.sort(),[1,2]);
 assert.equal(sent.filter(msg=>msg.type==='MS_EXT_DONE').length,1);
 assert.equal(sent.find(msg=>msg.result?.src==='moodle').result.tasks.length,1);
 assert.match(sent.find(msg=>msg.result?.src==='classroom').result.error,/no disponible/);
});
