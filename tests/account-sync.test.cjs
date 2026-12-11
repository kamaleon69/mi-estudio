const test=require('node:test'),assert=require('node:assert/strict');
const {capture,parse,merge,serialize}=require('../account-sync-core.js');
const task=(id,title)=>({id,title,due:null});

test('la cuenta excluye datos locales, parámetros sensibles y enlaces que ejecutan código',()=>{
  const state=capture({data:{moodle:{at:10,account:'usuario@example.test',tasks:[{
    ...task('ms1','Tarea'),url:'https://moodle.example/mod/assign/view.php?id=17&token=token-local#secreto',desc:'enunciado',attachments:['documento']
  },{...task('ms2','Otra'),url:'javascript:alert(1)'}]},},manual:[{...task('local','Actividad'),note:'Nota de agenda',done:true}],over:{ms1:'submitted'},cfg:{apiKey:'clave-local'}});
  const [first,second]=state.platforms.moodle.tasks;
  assert.equal(first.url,'https://moodle.example/mod/assign/view.php?id=17');
  assert.equal(second.url,'');
  assert.equal(state.manual.local.note,'Nota de agenda');
  assert.doesNotMatch(serialize(state),/usuario@|secreto|enunciado|documento|token-local|clave-local/);
  assert.deepEqual(parse(serialize(state)),state);
});

test('sincroniza cambios distintos de dos dispositivos y respeta las eliminaciones',()=>{
  const before=capture({manual:[task('a','Antes'),task('b','Borrar')],hidden:['cs2'],over:{ms1:'submitted'}});
  const other=capture({manual:[task('a','Editada en PC'),task('b','Borrar'),task('c','Añadida en PC')],hidden:['cs2','cs3'],over:{ms1:'submitted'}});
  const phone=capture({manual:[task('a','Antes')],hidden:[],over:{cs1:'submitted'}});
  const result=merge(other,before,phone);
  assert.deepEqual(Object.keys(result.manual),['a','c']);
  assert.equal(result.manual.a.title,'Editada en PC');
  assert.deepEqual(result.hidden,{cs3:true});
  assert.deepEqual(result.over,{cs1:'submitted'});
  assert.deepEqual(merge(result,phone,phone),result);
});

test('usa la última lectura de cada plataforma, incluso cuando deja la lista vacía',()=>{
  const old=capture({data:{moodle:{at:1,tasks:[task('ms1','Antigua')]}}});
  const fresh=capture({data:{moodle:{at:2,tasks:[]},classroom:{at:3,tasks:[task('cs1','Classroom')]}}});
  const phone=capture({data:{moodle:{at:1,tasks:[task('ms2','Otra')]},electude:{at:4,tasks:[task('es1','Electude')]}}});
  const combined=merge(fresh,old,phone);
  assert.deepEqual(combined.platforms.moodle.tasks,[]);
  assert.equal(combined.platforms.classroom.tasks[0].id,'cs1');
  assert.equal(combined.platforms.electude.tasks[0].id,'es1');
});
