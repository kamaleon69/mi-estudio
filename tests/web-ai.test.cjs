const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Providers = require('../ai-providers.js');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
function block(start, end){
  const a = html.indexOf(start), b = html.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return html.slice(a, b);
}
test('el chat web de OpenAI envía texto e imagen y muestra los fragmentos de Responses', async () => {
  let sent;
  const b = vm.createContext({
    Providers, AbortController, setTimeout, clearTimeout,
    cfg: {openaiKey: 'test-key', openaiModel: 'gpt-5.5'},
    buildTurns: () => [{role: 'user', text: '¿Qué pieza es?', images: [{mime: 'image/jpeg', data: 'abc'}]}],
    sysPrompt: () => 'Tutor',
    fetch: async (url, options) => {sent = {url, options}; return {ok: true};},
    sse: async function*(){yield {type: 'response.output_text.delta', delta: 'Es '}; yield {type: 'response.output_text.delta', delta: 'la pieza 2.'}; yield {type: 'response.completed'};}
  });
  vm.runInContext(block('async function* openaiStream(', 'async function* geminiOne('), b);
  const output = [];
  for await (const chunk of vm.runInContext('openaiStream()', b)) output.push(chunk);
  assert.equal(output.join(''), 'Es la pieza 2.');
  assert.equal(sent.url, 'https://api.openai.com/v1/responses');
  const body = JSON.parse(sent.options.body);
  assert.equal(body.stream, true);
  assert.equal(body.input[0].content[1].type, 'input_image');
  assert.equal(body.store, false);
});
test('OpenAI web detecta un stream incompleto', async () => {
  const b = vm.createContext({
    Providers, AbortController, setTimeout, clearTimeout,
    cfg: {openaiKey: 'test-key'}, buildTurns: () => [], sysPrompt: () => '',
    fetch: async () => ({ok: true}),
    sse: async function*(){yield {type: 'response.incomplete'};}
  });
  vm.runInContext(block('async function* openaiStream(', 'async function* geminiOne('), b);
  await assert.rejects(async () => {for await (const chunk of vm.runInContext('openaiStream()', b)) {}}, /no terminó/);
});
function settings(provider, values={}){
  const fields={};
  for(const [id,value] of Object.entries({cKey:'claude-test',cModel:'claude-sonnet-5-5',gKey:'gemini-1',gKey2:'gemini-2',gSlot:'secondary',gModel:'gemini-3.8-flash',oKey:'openai-test',oModel:'gpt-5.5',rKey:'router-test',rModel:'openrouter/free',aiSys:'Tutor',aiSaved:'',aiSave:'',aiSaveSys:'',aiEditorMessage:'',aiProviderCfg:'',...values})) fields['#'+id]={value,focus(){}};
  let saved=0,pushed=0;
  const cfg={claudeKey:'keep-existing',aiProvider:'claude'};
  const b=vm.createContext({cfg,aiEditing:provider,Providers,AI_NAME:Providers.NAMES,$:id=>fields[id],closeAIEditor(){},renderAICfg(){},renderAIBtn(){},saveCfg:()=>saved++,pushKeys:()=>pushed++});
  vm.runInContext(block('const AI_SETUP=', '\nconst aiProviderIDs=')+'\n'+block("$('#aiSave').onclick = ", '\nfunction renderAICfg('),b);
  return {cfg,fields,run:()=>fields['#aiSave'].onclick(),saved:()=>saved,pushed:()=>pushed};
}
test('Guardar y usar cambia solo la IA editada y permite activar la clave alternativa de Gemini',()=>{
  const gemini=settings('gemini');gemini.run();
  assert.equal(gemini.cfg.geminiKey,'gemini-1');
  assert.equal(gemini.cfg.geminiKey2,'gemini-2');
  assert.equal(gemini.cfg.geminiSlot,'secondary');
  assert.equal(gemini.cfg.claudeKey,'keep-existing');
  assert.equal(gemini.cfg.openaiKey,undefined);
  assert.equal(gemini.cfg.aiProvider,'gemini');
  const openai=settings('openai');openai.run();
  assert.equal(openai.cfg.openaiKey,'openai-test');
  assert.equal(openai.cfg.geminiKey,undefined);
  assert.equal(openai.cfg.aiProvider,'openai');
  assert.equal(openai.saved(),1);assert.equal(openai.pushed(),1);
});
test('no se activa una clave Gemini alternativa vacía ni se guardan cambios parciales',()=>{
  const s=settings('gemini',{gKey2:''});s.run();
  assert.deepEqual(s.cfg,{claudeKey:'keep-existing',aiProvider:'claude'});
  assert.equal(s.saved(),0);assert.equal(s.pushed(),0);
});
test('las nuevas claves no salen en los enlaces para pasar tareas a otro dispositivo', () => {
  const b = vm.createContext({
    cfg: {moodleUrl: 'https://moodle.example/', electudeUrl: 'https://centro.electude.eu/', classroomUrl: 'https://classroom.google.com/', openaiKey: 'secret-openai', geminiKey: 'secret-gemini', geminiKey2: 'secret-gemini-2', claudeKey: 'secret-claude'},
    data: {}, manual: []
  });
  vm.runInContext(block('function xferPayload(', '\nasync function xferLink('), b);
  assert.equal(JSON.stringify(vm.runInContext('xferPayload(false)', b)).includes('secret-'), false);
});
for(const provider of ['groq','openrouter']) test('chat web '+provider+': texto e imagen llegan al proveedor y el stream finaliza',async()=>{
 let sent;const b=vm.createContext({Providers,AbortController,setTimeout,clearTimeout,cfg:{[provider+'Key']:'free-key'},sysPrompt:()=> 'Tutor',buildTurns:()=>[{role:'user',text:'Identifica la pieza',images:[{mime:'image/jpeg',data:'abc'}]}],fetch:async(url,options)=>{sent={url,options};return{ok:true};},sse:async function*(){yield{choices:[{delta:{content:'La pieza '}}]};yield{choices:[{delta:{content:'2.'},finish_reason:'stop'}]};}});
 vm.runInContext(block('async function* freeStream(', 'async function* geminiOne('),b);
 const output=[];for await(const part of vm.runInContext('freeStream("'+provider+'")',b))output.push(part);
 assert.equal(output.join(''),'La pieza 2.');assert.equal(JSON.parse(sent.options.body).messages[1].content[1].type,'image_url');assert.equal(sent.options.headers.Authorization,'Bearer free-key');
});
test('Guardar impide seleccionar un modelo de pago en OpenRouter Free',()=>{const s=settings('openrouter',{rModel:'openai/gpt-5.5'});s.run();assert.equal(s.saved(),0);assert.deepEqual(s.cfg,{claudeKey:'keep-existing',aiProvider:'claude'});});
