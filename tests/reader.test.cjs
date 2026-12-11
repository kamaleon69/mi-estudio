const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const C=require('../extension-chrome/electude-core.js');
const source=fs.readFileSync(path.join(__dirname,'../extension-chrome/electude.js'),'utf8');
function block(start,end){const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
const rect=(top=20,left=20,width=300,height=30)=>({top,left,width,height,right:left+width,bottom:top+height});
function geometry(){
 const win={innerWidth:1000,innerHeight:600,frameElement:null,getComputedStyle:el=>el.css},doc={defaultView:win},context=vm.createContext({window:win});
 function element({top=20,left=20,width=300,height=30,css={},parent=null,attrs={},document=doc}={}){return{ownerDocument:document,parentElement:parent,css:{display:'block',visibility:'visible',opacity:'1',overflow:'visible',overflowX:'visible',overflowY:'visible',...css},getBoundingClientRect:()=>rect(top,left,width,height),getAttribute:name=>attrs[name]??null,getRootNode:()=>document};}
 vm.runInContext(block('  function shown(','  function visibleText(')+'\n'+block('  const isIconish =','  function rowIcons('),context);
 return{context,element,doc,win,readable:el=>context.readable(el),shown:el=>context.shown(el)};
}
test('la lectura conserva controles debajo del pliegue sin considerarlos visibles para un clic',()=>{
 const g=geometry(),field=g.element({top:1050});assert.equal(g.readable(field),true);assert.equal(g.shown(field),false);
});
test('la lectura descarta hidden, aria-hidden, opacidad cero y paneles desplazados lateralmente',()=>{
 const g=geometry();for(const css of [{display:'none'},{visibility:'hidden'},{opacity:'0'}])assert.equal(g.readable(g.element({parent:g.element({css})})),false);
 assert.equal(g.readable(g.element({attrs:{'aria-hidden':'true'}})),false);assert.equal(g.readable(g.element({left:1100})),false);
 const clip=g.element({left:20,width:300,css:{overflowX:'hidden'}});assert.equal(g.readable(g.element({left:400,parent:clip})),false);
});
test('la geometría puede leer un icono de cierto o falso aunque esté oculto para lectores de pantalla',()=>{
 const g=geometry(),icon=g.element({width:22,height:22,attrs:{'aria-hidden':'true'}});
 assert.equal(g.readable(icon),false);
 assert.equal(g.context.readable(icon,true),true);
 assert.equal(g.context.readable(g.element({width:22,height:22,parent:g.element({css:{display:'none'}})}),true),false);
});
test('un carrusel recortado verticalmente no se mezcla con la pregunta activa',()=>{
 const g=geometry(),clip=g.element({height:300,css:{overflowY:'hidden'}});assert.equal(g.readable(g.element({top:700,parent:clip})),false);
 const scroll=g.element({height:300,css:{overflowY:'auto'}});assert.equal(g.readable(g.element({top:700,parent:scroll})),true);
});
test('un iframe oculto no aporta preguntas aunque su documento interior tenga geometría visible',()=>{
 const g=geometry(),frame=g.element({css:{display:'none'}}),inside={defaultView:{...g.win,frameElement:frame}};
 assert.equal(g.readable(g.element({document:inside})),false);frame.css.display='block';assert.equal(g.readable(g.element({document:inside})),true);
});
test('el inventario incluye radios nativos que no están en el viewport',()=>{
 const g=geometry(),body=g.element({top:10,height:1400}),label=g.element({top:900}),input={...g.element({top:900,width:20,height:20}),tagName:'INPUT',type:'radio',name:'q',labels:[label],closest:()=>null};
 const box={querySelectorAll:selector=>selector==='input[type=radio],input[type=checkbox],[role=radio],[role=checkbox]'?[input]:selector==='input,textarea,select'?[input]:[],contains:()=>true};
 const context=vm.createContext({Core:C,own:()=>false,vfRowEls:()=>[],visibleText:()=> '¿Qué opción es correcta?',readable:g.readable,shown:g.shown,labelFor:()=> 'Aumenta',optionRow:()=>label,isIconish:()=>false});
 vm.runInContext(block('  function registryFor(','  function registryPrompt('),context);const registry=context.registryFor(box);assert.equal(registry.choices.length,1);assert.equal(registry.choices[0].click,input);
});
test('los campos conservan su identidad aunque cambie su valor, readonly o el nodo',()=>{
 const original={choices:[],vfs:[],fields:[{id:'C1',text:'Tensión',type:'number',editable:true,value:'',el:{}}]},changed=structuredClone(original);changed.fields[0].value='12';changed.fields[0].editable=false;changed.fields[0].el={nuevo:true};
 assert.equal(C.structureKey(original),C.structureKey(changed));changed.fields[0].text='Intensidad';assert.notEqual(C.structureKey(original),C.structureKey(changed));
});
test('recrear el recuadro no cambia la identidad; otra pregunta o índice de navegación sí',()=>{
 let box={},text='¿Qué tensión tiene?\n12 V\n24 V',nav='dot:1',registry={choices:[{id:'O1',text:'12 V',kind:'radio',group:'G1'}],vfs:[],fields:[]};
 const context=vm.createContext({Core:C,location:{href:'https://test.electude.eu/'},activityBox:()=>box,registryFor:()=>registry,navigationIdentity:()=>nav,feedbackRegion:()=>null,visibleText:()=>text,pageText:()=>''});
 vm.runInContext(block('  function sig(){','  let observedSig'),context);const before=context.sig();box={new:true};assert.equal(context.sig(),before);
 text+='\nComprovar';assert.equal(context.sig(),before);text+='\nCorrecte.';assert.equal(context.sig(),before);nav='dot:2';assert.notEqual(context.sig(),before);
});
test('las respuestas de varias casillas en una línea no pierden la segunda opción',()=>{
 const registry={choices:[1,2,3].map(i=>({id:'O'+i,text:'Opción '+i,kind:'checkbox',group:'G1'}))};
 for(const value of ['RESPUESTA: [O1], [O3]','1. RESPUESTA: O1 y O3','• RESPUESTA: [O1]; [O3]'])assert.deepEqual(C.plan(C.parse(value),registry).actions.map(a=>a.value),[true,false,true]);
 assert.equal(C.plan(C.parse('RESPUESTA: [O1], [O9]'),registry).ok,false);
});
test('una sugerencia con fiabilidad media queda visible pero no produce clics automáticos',()=>{
 const registry={choices:[{id:'O1',text:'12 V',kind:'radio',group:'G1'}]};assert.equal(C.plan(C.parse('RESPUESTA: [O1]\nFIABILIDAD: MEDIA'),registry).ok,false);assert.equal(C.plan(C.parse('RESPUESTA: [O1]\nFIABILIDAD: ALTA'),registry).ok,true);
});
test('se entienden CERT/FALS y TRUE/FALSE sin invertir el valor',()=>{
 for(const [word,expected]of [['CERT',true],['CIERTO',true],['VERTADER',true],['FALS',false],['TRUE',true],['FALSE',false]])assert.equal(C.parse('VF: [V1] → '+word+' | Evidencia.').vfs[0].value,expected);
});
test('los valores entre comillas o código se limpian sin borrar unidades ni explicaciones',()=>{
 for(const value of ['"12.5"',"'12.5'",'`12.5`'])assert.equal(C.parse('CAMPO: C1 => '+value).fields[0].value,'12.5');
 assert.equal(C.parse('CAMPO: C1 => 12 V').fields[0].value,'12 V');
});
test('Tab, Escape, scroll y combinaciones de copia no cuentan como editar una respuesta',()=>{
 for(const key of ['Tab','Escape','PageDown','PageUp','Home','End','Control'])assert.equal(C.editsAnswer({type:'keydown',key}),false);
 assert.equal(C.editsAnswer({type:'keydown',key:'c',ctrlKey:true}),false);assert.equal(C.editsAnswer({type:'pointerdown',button:2}),false);
 assert.equal(C.editsAnswer({type:'keydown',key:'ArrowDown'}),true);assert.equal(C.editsAnswer({type:'input'}),true);
});
test('pulsar fuera de la respuesta o un evento sintético no cancela la cuenta atrás',()=>{
 let cancellations=0;const input={},outside={},row={contains:target=>target===input},context=vm.createContext({Core:C,own:()=>false,activityBox:()=>({}),registryFor:()=>({choices:[{row}],vfs:[],fields:[]}),sig:()=> 'q',cancelFill:()=>cancellations++,fillStatus(){},fillSettings:{enabled:true}});
 vm.runInContext(block('  function manualChange(','  const watch ='),context);
 for(const event of [{type:'pointerdown',target:outside,isTrusted:true},{type:'keydown',target:input,isTrusted:true,key:'Tab'},{type:'input',target:input,isTrusted:false}])context.manualChange(event);
 assert.equal(cancellations,0);context.manualChange({type:'input',target:input,isTrusted:true});assert.equal(cancellations,1);
});
test('la confirmación espera la actualización tardía de Electude sin mandar otro clic',async()=>{
 let time=0,reads=0;const target={id:'O1',text:'12 V',kind:'radio',group:'G1',el:{}},registry={choices:[target],vfs:[],fields:[]};
 const context=vm.createContext({Core:C,Date:{now:()=>time},document:{hidden:false},fillSettings:{enabled:true},cancelledSig:'',current:()=>true,activityBox:()=>({}),registryFor:()=>{reads++;return registry;},selected:()=>time>=100,setTimeout:(callback,ms)=>{time+=ms;callback();}});
 vm.runInContext(block('  async function waitForSelection(','  async function applyAnswer('),context);await context.waitForSelection({type:'choice',id:'O1',value:true},{signature:'q'},registry);assert.equal(time,100);assert.equal(reads,3);
});
test('un clic rechazado termina con un error concreto y un cambio de pregunta aborta la espera',async()=>{
 let time=0;const registry={choices:[{id:'O1',text:'12 V',el:{}}],vfs:[],fields:[]},context=vm.createContext({Core:C,Date:{now:()=>time},document:{hidden:false},fillSettings:{enabled:true},cancelledSig:'',current:()=>true,activityBox:()=>({}),registryFor:()=>registry,selected:()=>false,setTimeout:(callback,ms)=>{time+=ms;callback();}});
 vm.runInContext(block('  async function waitForSelection(','  async function applyAnswer('),context);await assert.rejects(()=>context.waitForSelection({type:'choice',id:'O1',value:true},{signature:'q'},registry),/no se ha reflejado/);assert.equal(time,1000);
 time=0;context.current=()=>time<50;await assert.rejects(()=>context.waitForSelection({type:'choice',id:'O1',value:true},{signature:'q'},registry),/cancelado/);
});
test('el paquete de Zen declara sus datos y una página de estado que existe',()=>{
 const root=path.join(__dirname,'../extension-firefox'),manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json')));
 assert.equal(manifest.browser_specific_settings.gecko.strict_min_version,'140.0');assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required,['websiteContent','authenticationInfo']);assert.ok(fs.existsSync(path.join(root,manifest.options_ui.page)));assert.ok(manifest.background.scripts.includes('background.js'));assert.equal(manifest.background.service_worker,undefined);
});
test('al cambiar de pregunta se limpian el resaltado y los puntos del dibujo',()=>{
 const cleared=[];
 const context=vm.createContext({clearAnswerOverlays:()=>cleared.push('opciones'),clearPins:()=>cleared.push('dibujo')});
 vm.runInContext(block('  function clearMarks(){','  // fila de opción'),context);
 context.clearMarks();
 assert.deepEqual(cleared,['opciones','dibujo']);
});
