const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=file=>fs.readFileSync(require.resolve(file),'utf8');

test('la sincronización automática toma el perfil activo y respeta un correo fijado',async()=>{
 const code=source('../extension-chrome/background.js');
 const start=code.indexOf('async function classroomSyncUrl(');
 const end=code.indexOf('async function readSource(',start);
 const tabs=[{url:'https://classroom.google.com/u/3/h',lastAccessed:30},{url:'https://classroom.google.com/u/2/h',active:true,lastAccessed:10}];
 const context=vm.createContext({URL,api:{tabs:{query:async()=>tabs}}});
 vm.runInContext(code.slice(start,end),context);
 const base='https://classroom.google.com/a/not-turned-in/all';
 assert.equal(await context.classroomSyncUrl(base,1),base.replace('/a/','/u/2/a/'));
 assert.equal(await context.classroomSyncUrl(base+'?authuser=otro%40gmail.com',1),base+'?authuser=otro%40gmail.com');
 tabs[1].url='https://classroom.google.com/h';
 assert.equal(await context.classroomSyncUrl(base,1),base);
});

test('la lectura identifica el correo del avatar y no el de otras personas mostradas en Classroom',()=>{
 for(const file of ['../extension-chrome/background.js','../index.html']){
  const code=source(file), start=code.indexOf('        const activeEmail=()=>');
  const end=code.indexOf('        const beforeAccount=',start);
  const avatar={getClientRects:()=>[{}],getAttribute:name=>({href:'https://accounts.google.com/SignOutOptions', 'aria-label':'Cuenta de Google: Alumna (cuenta@ejemplo.edu)'}[name]||'')};
  const participant={getClientRects:()=>[{}],getAttribute:name=>name==='aria-label'?'Invitar a otro@ejemplo.edu con Google':''};
  const context=vm.createContext({document:{querySelectorAll:()=>[participant,avatar]}});
  assert.equal(vm.runInContext(code.slice(start,end)+'activeEmail()',context),'cuenta@ejemplo.edu');
 }
});
