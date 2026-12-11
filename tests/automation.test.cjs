const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Core=require('../extension-chrome/electude-core.js');
const source=fs.readFileSync(path.join(__dirname,'../extension-chrome/electude.js'),'utf8');
test('las esperas rápida, lenta y personalizada conservan el valor tras cambiar de perfil',()=>{
 assert.equal(Core.delay({preset:'quick'},()=>0),0);
 assert.equal(Core.delay({preset:'slow'},()=>1),35000);
 const normal=Core.settings({preset:'normal',customRange:{min:3.5,max:9}});
 assert.deepEqual([normal.min,normal.max],[7,15]);
 assert.equal(Core.delay({...normal,preset:'custom'},()=>0),3500);
});
function block(start,end){const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return source.slice(a,b);}
function fakeClock(){
 let now=0,next=0;const tasks=new Map();
 return {now:()=>now,set:(fn,ms)=>{tasks.set(++next,{fn,at:now+ms});return next;},clear:id=>tasks.delete(id),async advance(ms){const end=now+ms;for(let i=0;i<1000;i++){const ready=[...tasks].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!ready)break;now=ready[1].at;tasks.delete(ready[0]);ready[1].fn();await Promise.resolve();}now=end;await Promise.resolve();},tasks};
}
test('las mutaciones continuas no reinician ni multiplican el temporizador automático',async()=>{
 const clock=fakeClock();let calls=0;
 const scheduler=new Core.Scheduler(()=>calls++,{now:clock.now,set:clock.set,clear:clock.clear});
 scheduler.schedule(400);for(let i=0;i<7;i++){await clock.advance(50);scheduler.schedule(400);}
 assert.equal(calls,0);await clock.advance(50);assert.equal(calls,1);assert.equal(clock.tasks.size,0);
});
test('una tarea urgente puede adelantar un temporizador ya programado',async()=>{
 const clock=fakeClock();let calls=0;const scheduler=new Core.Scheduler(()=>calls++,{now:clock.now,set:clock.set,clear:clock.clear});
 scheduler.schedule(1000);scheduler.schedule(100);await clock.advance(100);assert.equal(calls,1);await clock.advance(2000);assert.equal(calls,1);
});
test('la identidad no cambia con el feedback ni con las marcas de ayuda',()=>{
 const q='¿Cuál es la tensión?\n12 V\n24 V';
 assert.equal(Core.questionText(q+'\nCorrecte.\n✓ Respuesta IA'),Core.questionText(q));
 assert.equal(Core.questionText(q+'\nIncorrecte. Vuelve a probar.'),Core.questionText(q));
});
function autoPanel(){
 const clock=fakeClock(),ui={checked:false,classList:{toggle(){}}},box={text:'¿Pregunta uno?',complete:false,getBoundingClientRect:()=>({top:0}),querySelectorAll:()=>[]};let count=0;
 const context=vm.createContext({setTimeout:clock.set,clearTimeout:clock.clear,location:{href:'https://prueba.electude.eu/'},document:{hidden:false},fillSettings:{enabled:false},aiPausedUntil:0,applying:false,reportPausedSig:'',
   activityBox:()=>context.box,feedbackRegion:()=>null,visibleText:el=>el.text,pageText:()=> 'Teoría animada '+clock.now(),registryFor:()=>({choices:[{}],vfs:[],fields:[]}),activityCompleted:b=>b.complete,
   docs:()=>[],own:()=>false,shown:()=>true,checkStale(){},okFeedback:()=>null,$:()=>ui,fab:ui,api:{storage:{local:{set(){}}}},open(){},analyze:async()=>count++});
 context.box=box;vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension-chrome/electude-core.js'),'utf8'),context);
 vm.runInContext('Date.now = () => globalThis.clockNow(); var Core = MiEstudioElectude;',Object.assign(context,{clockNow:clock.now}));
 vm.runInContext(block("  let autoOn = false,", "  $('.autoChk').onchange"),context);
 return{clock,context,run:code=>vm.runInContext(code,context),count:()=>count};
}
test('el automático analiza la nueva pregunta aunque cambie continuamente la teoría',async()=>{
 const a=autoPanel();a.run('setAuto(true,false)');
 for(let i=0;i<16;i++){a.run('scheduleAuto()');await a.clock.advance(50);}
 assert.equal(a.count(),1);
 a.context.box.text='¿Pregunta dos?';a.run('observeQuestion();scheduleAuto()');await a.clock.advance(800);assert.equal(a.count(),2);
 a.run('scheduleAuto()');await a.clock.advance(800);assert.equal(a.count(),2);
});
test('el automático omite preguntas completadas y no confunde una recreación del DOM con otra pregunta',async()=>{
 const a=autoPanel();a.context.box.complete=true;a.run('setAuto(true,false)');await a.clock.advance(800);assert.equal(a.count(),0);
 a.context.box={text:'¿Pregunta dos?',complete:false,getBoundingClientRect:()=>({top:0}),querySelectorAll:()=>[]};a.run('observeQuestion();scheduleAuto()');await a.clock.advance(800);assert.equal(a.count(),1);
});
function nextPanel(){
 const clock=fakeClock(),ui={classList:{add(){},remove(){}}};let count=0;
 const context=vm.createContext({setTimeout:clock.set,clearTimeout:clock.clear,$:()=>ui,document:{hidden:false},permissionReady:true,okFeedback:()=>context.feedback,findNext:()=>context.nextEnabled&&({click:()=>count++}),sig:()=>context.signature});
 vm.runInContext('var cdTimer=null,nextOn=true;globalThis.signature="q1";globalThis.feedback=true;globalThis.nextEnabled=true;',context);
 vm.runInContext(block('  function cancelCd(){','  function checkNext(){'),context);
 return{clock,context,run:code=>vm.runInContext(code,context),count:()=>count};
}
test('Pasar solo pulsa una vez a los 500 ms, nunca antes',async()=>{
 const n=nextPanel();n.run('startCd({})');await n.clock.advance(499);assert.equal(n.count(),0);await n.clock.advance(1);assert.equal(n.count(),1);await n.clock.advance(5000);assert.equal(n.count(),1);
});
test('cancelar, cambiar de pregunta o perder Correcte impide pasar',async()=>{
 for(const code of ['cancelCd()','signature="q2"','feedback=false','document.hidden=true','nextOn=false','permissionReady=false']){
  const n=nextPanel();n.run('startCd({})');await n.clock.advance(250);n.run(code);await n.clock.advance(500);assert.equal(n.count(),0,code);
 }
});
test('Pasar solo espera a que se habilite Siguiente y lo pulsa una sola vez',async()=>{
 const n=nextPanel();n.run('nextEnabled=false;startCd()');
 await n.clock.advance(500);assert.equal(n.count(),0);
 n.run('nextEnabled=true');
 await n.clock.advance(125);assert.equal(n.count(),1);
 await n.clock.advance(5000);assert.equal(n.count(),1);
});
test('el aviso verde final valida un mensaje con varias frases y excluye las filas de respuesta',()=>{
 const rect=(left,top,width,height)=>({left,right:left+width,top,bottom:top+height,width,height});
 const ownerDocument={defaultView:{getComputedStyle:el=>({backgroundColor:el.color})}};
 const elements=[];
 const element=(label,color,getBoundingClientRect)=>({
  label,color,ownerDocument,innerText:label,getBoundingClientRect,closest:()=>null,matches:()=>false,querySelector:()=>null,
  querySelectorAll:()=>[]
 });
 const box=element('Pregunta','rgb(232,232,232)',()=>rect(300,100,550,450));
 box.querySelectorAll=selector=>selector.startsWith('div')?elements:[];
 box.contains=el=>elements.includes(el);
 const banner=element('Has completat el pas. El component ja és a lloc.','rgb(22, 126, 87)',()=>rect(300,488,550,62));
 const row=element('Una respuesta','rgb(22, 126, 87)',()=>rect(300,470,550,38));
 row.contains=()=>false;
 elements.push(row,banner);
 const context=vm.createContext({Core,own:()=>false,shown:()=>true,checkButtonText:/^Comprovar$/});
 vm.runInContext(block('  function feedbackRegion(', '  function okFeedback('),context);
 assert.equal(context.feedbackRegion(box,[row]).value,'correct');
 banner.color='rgb(229, 174, 76)';
 assert.equal(context.feedbackRegion(box,[row]).value,'incorrect');
 elements.pop();
 assert.equal(context.feedbackRegion(box,[row]),null);
});
test('las flechas sin nombre se identifican aunque la de retroceso esté desactivada',()=>{
 const parent={},doc={querySelectorAll:()=>[prev,next]};
 const button=(left,active)=>({ownerDocument:doc,parentElement:parent,disabled:!active,innerText:'',
  matches:()=>false,getAttribute:()=>null,contains:()=>false,
  getBoundingClientRect:()=>({left,top:557,right:left+32,bottom:589,width:32,height:32})});
 const prev=button(300,false),next=button(340,true);
 const near={ownerDocument:doc,contains:()=>false,getBoundingClientRect:()=>({left:300,right:850,bottom:550})};
 const context=vm.createContext({rootOf:d=>d,own:()=>false,shown:()=>true,disabled:el=>el.disabled});
 vm.runInContext(block('  function findNext(', '  function cancelCd('),context);
 assert.equal(context.findNext(near),next);
 next.disabled=true;
 assert.equal(context.findNext(near),null);
});
test('un cambio de estilo en el indicador de pregunta se detecta sin cambiar el texto ni el DOM',async()=>{
 const a=autoPanel(),style={borderRadius:'50%',backgroundColor:'purple',borderColor:'purple'};
 const dot={textContent:'',closest:()=>null,getBoundingClientRect:()=>({width:18,height:18,top:10,bottom:28}),ownerDocument:{defaultView:{getComputedStyle:()=>style}}};
 a.context.box.querySelectorAll=()=>[dot];a.run('setAuto(true,false)');await a.clock.advance(800);assert.equal(a.count(),1);
 style.backgroundColor='gray';a.run('observeQuestion();scheduleAuto()');await a.clock.advance(800);assert.equal(a.count(),2);
});
