const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const C = require('../extension-chrome/electude-core.js');
const Permissions=require('../extension-chrome/permissions-core.js'),Diagnostics=require('../extension-chrome/diagnostics.js');
const Providers = require('../ai-providers.js');
const radio = {choices: [
  {id: 'O1', text: 'La tensión aumenta', kind: 'radio', group: 'G1'},
  {id: 'O2', text: 'La tensión disminuye', kind: 'radio', group: 'G1'}
]};
const vfs = {vfs: [{id: 'V1', text: 'El circuito está abierto'}, {id: 'V2', text: 'Hay corriente'}]};

test('7–15 segundos por defecto y rango editable, incluidos decimales y tiempo fijo', () => {
  assert.deepEqual(C.settings(), {enabled: false, min: 7, max: 15});
  assert.deepEqual(C.range('2.5', '40'), {min: 2.5, max: 40});
  assert.deepEqual(C.range(0, 0), {min: 0, max: 0});
  assert.deepEqual(C.range(25, 25), {min: 25, max: 25});
  for(const values of [['', 10], [10, 4], [-1, 5], [4, 3601], ['no', 15], [7, Infinity]]) assert.ok(C.range(...values).error);
  assert.equal(C.settings({enabled: true, min: -1, max: 5}).min, 7);
});
test('los límites y todos los tiempos elegidos respetan el intervalo', () => {
  assert.equal(C.delay(undefined, () => 0), 7000);
  assert.equal(C.delay(undefined, () => 1), 15000);
  assert.equal(C.delay({min: 1.5, max: 2.5}, () => 0.5), 2000);
  for(let i = 0; i <= 100; i++){
    const n = C.delay({min: 19, max: 47}, () => i / 100);
    assert.ok(n >= 19000 && n <= 47000);
  }
});
test('elige IDs reales y muestra los textos correspondientes', () => {
  assert.deepEqual(C.plan(C.parse('ANÁLISIS: evidencia\nRESPUESTA: [O2]\nPOR QUÉ: teoría'), radio).actions, [{type: 'choice', id: 'O2', value: true}]);
  assert.equal(C.display('RESPUESTA: [O2]', radio), 'RESPUESTA: La tensión disminuye');
});
test('rechaza IDs inventados, duplicados y dos selecciones en un radio', () => {
  for(const text of ['RESPUESTA: [O9]', 'RESPUESTA: [O1]\nRESPUESTA: [O1]', 'RESPUESTA: [O1]\nRESPUESTA: [O2]']) assert.equal(C.plan(C.parse(text), radio).ok, false);
});
test('las coincidencias literales son exactas y unívocas; no admite fragmentos de teoría', () => {
  assert.equal(C.plan(C.parse('RESPUESTA: La tensión aumenta.'), radio).ok, true);
  assert.equal(C.plan(C.parse('RESPUESTA: tensión'), radio).ok, false);
  assert.equal(C.plan(C.parse('RESPUESTA: La tensión aumenta'), {choices: [radio.choices[0], {...radio.choices[1], text: radio.choices[0].text}]}).ok, false);
});
test('admite varias casillas y desmarca las que no corresponden', () => {
  const r = {choices: [...radio.choices, {id: 'O3', text: 'Otra', group: 'G1'}].map(t => ({...t, kind: 'checkbox'}))};
  assert.deepEqual(C.plan(C.parse('RESPUESTA: [O1]\nRESPUESTA: [O3]'), r).actions.map(a => a.value), [true, false, true]);
});
test('exige una respuesta en cada grupo independiente', () => {
  const r = {choices: [...radio.choices, {id: 'O3', text: 'Otro grupo', kind: 'radio', group: 'G2'}]};
  assert.equal(C.plan(C.parse('RESPUESTA: [O1]'), r).ok, false);
  assert.equal(C.plan(C.parse('RESPUESTA: [O1]\nRESPUESTA: [O3]'), r).ok, true);
});
test('verdadero/falso completo, incluyendo F sin convertirlo en una selección positiva', () => {
  const text = 'VF: [V1] => V | circuito\nVF: [V2] => F | circuito abierto';
  assert.deepEqual(C.plan(C.parse(text), vfs).actions.map(a => a.value), [true, false]);
  assert.match(C.display(text, vfs), /VF: Hay corriente => F/);
  assert.equal(C.plan(C.parse('VF: [V1] => V'), vfs).ok, false);
  assert.equal(C.plan(C.parse('VF: [V1] => V\nVF: [V1] => F'), vfs).ok, false);
});
test('campos y desplegables requieren un valor por cada ID', () => {
  const registry = {fields: [{id: 'C1'}, {id: 'C2'}]};
  const output = C.parse('CAMPO: C1 => 12.5\nCAMPO: [C2] => serie');
  assert.deepEqual(C.plan(output, registry).actions.map(a => a.value), ['12.5', 'serie']);
  assert.equal(C.plan(C.parse('CAMPO: C1 => 12'), registry).ok, false);
  assert.equal(C.plan(C.parse('CAMPO: C1 => 12\nCAMPO: C8 => x'), registry).ok, false);
});
test('no automatiza dibujos, instrucciones manuales ni resultados de baja fiabilidad', () => {
  for(const text of ['RESPUESTA: [O1]\nFIABILIDAD: BAJA', 'PUNTO: válvula | x=100 y=200', 'ACCIÓN: mueve el mando']) assert.equal(C.plan(C.parse(text), radio).ok, false);
});
function clock(){
  let now = 0, id = 0;
  const timers = new Map(), ticks = [], cancellations = [];
  const counter = new C.Countdown({now: () => now, every: fn => { timers.set(++id, fn); return id; }, clear: n => timers.delete(n)});
  return {counter, ticks, cancellations, advance: ms => {now += ms; for(const fn of [...timers.values()]) fn();}, job: overrides => ({delay: 7000, valid: () => true, onTick: n => ticks.push(n), onCancel: r => cancellations.push(r), ...overrides})};
}
function browserTimers(){
  const context = vm.createContext({});
  vm.runInContext([
    "globalThis.elapsed = 0; globalThis.calls = []; globalThis.callbacks = new Map(); globalThis.sequence = 0;",
    "globalThis.setInterval = function(callback, delay){",
    "  'use strict';",
    "  if(this !== globalThis) throw new TypeError('Illegal invocation');",
    "  const id = ++globalThis.sequence;",
    "  globalThis.callbacks.set(id, callback); globalThis.calls.push(['start', delay]); return id;",
    "};",
    "globalThis.clearInterval = function(id){",
    "  'use strict';",
    "  if(this !== globalThis) throw new TypeError('Illegal invocation');",
    "  globalThis.calls.push(['clear', id]); globalThis.callbacks.delete(id);",
    "};",
    "Date.now = () => globalThis.elapsed;"
  ].join('\n'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../extension-chrome/electude-core.js'), 'utf8'), context);
  return context;
}
test('temporizadores del navegador: iniciar y terminar conservan el receptor Window', () => {
  const b = browserTimers();
  vm.runInContext([
    "globalThis.runs = 0;",
    "globalThis.countdown = new MiEstudioElectude.Countdown();",
    "countdown.start({delay: 7000, valid: () => true, onTick(){}, run(){globalThis.runs++;}});",
    "globalThis.elapsed = 7000;",
    "for(const callback of [...callbacks.values()]) callback();"
  ].join('\n'), b);
  assert.equal(b.runs, 1);
  assert.equal(b.callbacks.size, 0);
});
test('temporizadores del navegador: OFF conserva el receptor Window al cancelar', () => {
  const b = browserTimers();
  vm.runInContext([
    "globalThis.runs = 0;",
    "const countdown = new MiEstudioElectude.Countdown();",
    "countdown.start({delay: 15000, valid: () => true, onTick(){}, run(){globalThis.runs++;}});",
    "countdown.cancel('off');"
  ].join('\n'), b);
  assert.equal(b.runs, 0);
  assert.equal(b.callbacks.size, 0);
});
function contentFunction(start, end){
  const source = fs.readFileSync(path.join(__dirname, '../extension-chrome/electude.js'), 'utf8');
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, 'No se encontró el bloque del panel: ' + start);
  return source.slice(from, to);
}
function autoClick(){
  const b = browserTimers(), events = [], state = [false, false], clicks = [0, 0];
  const inputs = state.map((_, index) => {
    const el = {
      tagName: 'INPUT', type: 'radio', isConnected: true, disabled: false, form: null, labels: [],
      ownerDocument: {defaultView: {MouseEvent: class {constructor(type, init){this.type = type; Object.assign(this, init);}}}},
      getAttribute: () => null, closest: () => null, getBoundingClientRect: () => ({left: 10, top: 20, width: 24, height: 24}),
      dispatchEvent: event => {events.push(event); return true;},
      click(){state.fill(false); state[index] = true; clicks[index]++;}
    };
    Object.defineProperty(el, 'checked', {get: () => state[index], set(){throw new Error('Las opciones se deben pulsar, no asignar checked');}});
    return el;
  });
  Object.assign(b, {
    registry: {choices: radio.choices.map((target, i) => ({...target, el: inputs[i], click: inputs[i], row: inputs[i]})), vfs: [], fields: []},
    document: {hidden: false}, own: () => false, shown: () => true, readable:()=>true, recordError(){},feedbackRegion:()=>null,visibleText: () => '',
    vfRowEls:()=>[], activityBox: () => ({}), statusText: '', cancelButton: {hidden: true}, scheduled: 0,requirePermissions:async()=>true
  });
  vm.runInContext([
    "var Core = MiEstudioElectude, fillClock = new Core.Countdown();",
    "var fillSettings = {enabled: true, min: 7, max: 7}, rangeReady = true;",
    "var lastFinal = null, filledSig = '', cancelledSig = '', applying = false, lastSig = '';",
    "var currentSignature = 'question-1';",
    "function current(ctx){return ctx.signature === currentSignature;}",
    "function registryFor(){return registry;}",
    "function $(selector){return cancelButton;}",
    "function fillStatus(message){globalThis.statusText = message;}",
    "function scheduleAuto(){globalThis.scheduled++;}"
  ].join('\n'), b);
  for(const [start, end] of [
    ['  function registryPrompt(', '\n  let fillSettings'],
    ['  function cancelFill(', '\n  function selected('],
    ['  function selected(', '\n  function usable('],
    ['  function usable(', '\n  function clickAnswer('],
    ['  function clickAnswer(', '\n  function fieldValue('],
    ['  function prepareActions(', '\n  async function confirmVFSelections('],
    ['  async function confirmChoiceSelections(', '\n  async function applyAnswer('],
    ['  async function applyAnswer(', '\n  function queueFill('],
    ['  function queueFill(', '\n  function setFill(']
  ]) vm.runInContext(contentFunction(start, end), b);
  b.result = {text: 'RESPUESTA: [O2]', model: 'claude-sonnet-5-5', precise: true};
  b.context = {registry: b.registry, signature: 'question-1', useMode: 'precise', requirePrecise: true};
  return {b, state, clicks, events, start: () => vm.runInContext('queueFill(result, context)', b), async advance(ms){b.elapsed = ms; vm.runInContext('for(const callback of [...callbacks.values()]) callback();', b);for(let i=0;i<20;i++)await Promise.resolve();}};
}
test('integración: la respuesta precisa hace clic en O2 una sola vez después de la espera', async () => {
  const t = autoClick();
  t.start(); await t.advance(6999);
  assert.deepEqual(t.clicks, [0, 0]);
  await t.advance(7000);
  assert.deepEqual(t.clicks, [0, 1]);
  assert.deepEqual(t.state, [false, true]);
  assert.match(t.b.statusText, /rellenada/);
  t.advance(15000); assert.deepEqual(t.clicks, [0, 1]);
});
test('integración: en Preciso se rechazan respuestas rápidas o sin confirmar', () => {
  for(const response of [
    {model: 'gemini-3.5-flash-lite', precise: false},
    {model: 'gemini-3.5-flash-lite', precise: true},
    {model: 'claude-haiku-5-5', precise: true},
    {model: 'claude-sonnet-5-5'}
  ]){
    const t = autoClick(); Object.assign(t.b.result, response);
    if(!('precise' in response)) delete t.b.result.precise;
    t.start(); t.advance(7000);
    assert.deepEqual(t.clicks, [0, 0]);
    assert.equal(t.b.callbacks.size, 0);
  }
});
test('integración: OFF y cambio de ejercicio cancelan el clic automático', () => {
  for(const action of ["fillSettings.enabled = false; cancelFill('off');", "currentSignature = 'question-2';"]){
    const t = autoClick(); t.start();
    vm.runInContext(action, t.b); t.advance(7000);
    assert.deepEqual(t.clicks, [0, 0]);
    assert.equal(t.b.callbacks.size, 0);
  }
});
test('una respuesta completada durante la espera no se sobrescribe al terminar el temporizador', () => {
  const t = autoClick(); t.start();
  t.state[0] = true;
  t.advance(7000);
  assert.deepEqual(t.clicks, [0, 0]);
  assert.deepEqual(t.state, [true, false]);
});
test('integración: los controles SVG sin método click reciben el evento de clic', () => {
  const t = autoClick();
  t.b.svg = {tagName: 'circle', isConnected: true, disabled: false, getAttribute: () => null, closest: () => null,
    getBoundingClientRect: () => ({left: 10, top: 20, width: 24, height: 24}),
    ownerDocument: {defaultView: {MouseEvent: class {constructor(type, init){this.type = type; Object.assign(this, init);}}}},
    dispatchEvent: event => {t.events.push(event); return true;}
  };
  vm.runInContext('clickAnswer(svg);', t.b);
  assert.deepEqual(t.events.map(event => event.type), ['mousedown', 'mouseup', 'click']);
  assert.equal(t.events.at(-1).clientX, 22);
  assert.equal(t.events.at(-1).clientY, 32);
});
test('ON permite elegir Rápido o Preciso sin deshabilitar los botones', () => {
  const buttons = ['precise', 'fast'].map(mode => ({dataset: {m: mode}, classList: {toggle(name, value){this[name] = value;}}, setAttribute(){}}));
  const b = vm.createContext({root: {querySelectorAll: () => buttons}, fillSettings: {enabled: true}});
  vm.runInContext("var mode = 'fast';", b);
  vm.runInContext(contentFunction('  const setMode = ', "\n  root.querySelectorAll('.mode button').forEach(b => b.onclick"), b);
  vm.runInContext("setMode('fast', false);", b);
  assert.equal(b.mode, 'fast');
  assert.equal(buttons[1].classList.on, true);
  assert.equal(buttons[1].disabled, false);
  vm.runInContext("setMode('precise', false);", b);
  assert.equal(b.mode, 'precise');
  b.fillSettings.enabled = false;
  vm.runInContext("setMode('fast', false);", b);
  assert.equal(b.mode, 'fast');
  assert.equal(buttons[1].disabled, false);
});
test('el temporizador no rellena antes del plazo y ejecuta solo una vez', async () => {
  const t = clock(); let runs = 0;
  t.counter.start(t.job({run: () => runs++}));
  await t.advance(6999); assert.equal(runs, 0);
  t.advance(1); assert.equal(runs, 1);
  t.advance(100000); assert.equal(runs, 1);
});
test('OFF y Cancelar impiden cualquier rellenado pendiente', () => {
  const t = clock(); let runs = 0;
  t.counter.start(t.job({run: () => runs++})); t.advance(1000);
  t.counter.cancel('off'); t.advance(20000);
  assert.equal(runs, 0); assert.equal(t.cancellations.at(-1), 'off');
});
test('cambiar de pregunta o de pestaña descarta la respuesta antigua', () => {
  const t = clock(); let valid = true, runs = 0;
  t.counter.start(t.job({valid: () => valid, run: () => runs++}));
  valid = false; t.advance(7000);
  assert.equal(runs, 0); assert.equal(t.cancellations.at(-1), 'stale');
});
test('cambiar el intervalo sustituye la cuenta anterior; cero segundos es válido', () => {
  const t = clock(); let runs = 0;
  t.counter.start(t.job({run: () => runs++})); t.advance(1000);
  t.counter.start(t.job({delay: 20000, run: () => runs++}));
  t.advance(6000); assert.equal(runs, 0);
  t.advance(14000); assert.equal(runs, 1);
  t.counter.start(t.job({delay: 0, run: () => runs++}));
  assert.equal(runs, 2);
});

function background({ai = {}, tabs = [], fetchImpl} = {}){
  const calls = [], captures = [], saved = {ai};
  let queryIndex = 0;
  let onMessage; const listener = {addListener(){}};
  const context = {setTimeout, clearTimeout, AbortController, URL, console, Uint8Array, btoa, encodeURIComponent, MiEstudioAI: Providers,MiEstudioPermissions:Permissions,MiEstudioDiagnostics:Diagnostics,
    chrome: {runtime: {onMessage: {addListener:fn=>onMessage=fn}, onInstalled: listener, onStartup: listener, getManifest: () => ({version: '1.10.0'})},
      action: {onClicked: listener},permissions:{contains:async()=>true},
      storage: {local: {get: async key => typeof key === 'string' ? ({[key]:saved[key]}) : Object.fromEntries(key.map(k=>[k,saved[k]])), set: async values => Object.assign(saved, values)}},
      tabs: {query: async () => tabs[Math.min(queryIndex++, tabs.length - 1)] || [], captureVisibleTab: async (...args) => {captures.push(args); return 'data:image/jpeg;base64,test';}} },
    fetch: async (url, options) => {calls.push({url, options}); return fetchImpl(url, options, calls.length);}
  };
  const script = fs.readFileSync(path.join(__dirname, '../extension-chrome/background.js'), 'utf8');
  vm.runInNewContext(script + '\nglobalThis.exposed = {elecAsk, elecShot, askLocalModel, localStatus};', context);
  return {api: context.exposed, calls, captures, saved, context, onMessage};
}
test('no captura otra pestaña si Electude ha dejado de estar activo', async () => {
  const b = background({tabs: [[{id: 2, url: 'https://example.com/'}]]});
  const r = await b.api.elecShot({id: 1, windowId: 1, url: 'https://centro.electude.eu/'});
  assert.equal(r.dataUrl, null); assert.equal(b.captures.length, 0);
});
test('descarta la captura si se cambia de pestaña mientras se captura', async () => {
  const current = {id: 1, url: 'https://centro.electude.eu/'};
  const b = background({tabs: [[current], [{id: 2}]]});
  const r = await b.api.elecShot({...current, windowId: 1});
  assert.equal(r.dataUrl, null); assert.equal(b.captures.length, 1);
});
test('modo preciso respeta el modelo potente elegido y el inventario no se trunca por detrás', async () => {
  const b = background({ai: {geminiKey: 'test-key', geminiModel: 'gemini-3.8-flash'}, fetchImpl: async () => ({ok: true, status: 200, json: async () => ({candidates: [{finishReason:'STOP',content: {parts: [{text: 'RESPUESTA: [O1]'}]}}]})})});
  const r = await b.api.elecAsk({text: 'INVENTARIO C1 O1\n' + 'x'.repeat(17000), mode: 'precise'});
  assert.equal(r.model, 'gemini-3.8-flash');
  const body = JSON.parse(b.calls[0].options.body);
  assert.match(body.contents[0].parts[0].text, /INVENTARIO C1 O1/);
  assert.ok(b.calls[0].options.signal);
});
test('Claude rápido y preciso usan modelos distintos y rechazan respuestas incompletas', async () => {
  const b = background({ai: {claudeKey: 'test-key', aiProvider: 'claude'}, fetchImpl: async () => ({ok: true, status: 200, json: async () => ({stop_reason: 'max_tokens', content: [{type: 'text', text: 'VF: [V1] => V'}]})})});
  assert.ok((await b.api.elecAsk({mode: 'fast'})).error);
  assert.equal(JSON.parse(b.calls[0].options.body).model, 'claude-haiku-5-5');
  await b.api.elecAsk({mode: 'precise'});
  assert.equal(JSON.parse(b.calls[1].options.body).model, 'claude-sonnet-5-5');
});
test('autocompletar exige Gemini preciso y no prueba modelos Lite cuando falla', async () => {
  const b = background({ai: {geminiKey: 'test-key', geminiModel: 'gemini-3.5-flash-lite'}, fetchImpl: async () => ({ok: false, status: 503, json: async () => ({error: {message: 'Modelo preciso no disponible'}})})});
  const result = await b.api.elecAsk({mode: 'precise', requirePrecise: true});
  assert.ok(result.error);
  assert.ok(b.calls.length);
  assert.ok(b.calls.every(call => !/lite/i.test(call.url)));
});
test('autocompletar con Claude usa Sonnet aunque estuviera guardado Haiku', async () => {
  const b = background({ai: {claudeKey: 'test-key', claudeModel: 'claude-haiku-5-5'}, fetchImpl: async () => ({ok: true, status: 200, json: async () => ({stop_reason:'end_turn',content: [{type: 'text', text: 'RESPUESTA: [O2]'}]})})});
  const result = await b.api.elecAsk({mode: 'fast', requirePrecise: true});
  assert.equal(result.model, 'claude-sonnet-5-5');
  assert.equal(result.precise, true);
});
test('una cuota diaria pausa los modelos agotados y no repite las mismas peticiones', async () => {
  const b = background({ai: {geminiKey: 'principal', geminiModel: 'gemini-3.8-flash'}, fetchImpl: async () => ({ok: false, status: 429, json: async () => ({error: {message: 'Requests per day limit exceeded', details: [{'@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '72000s'}]}})})});
  assert.equal((await b.api.elecAsk({mode: 'precise', requirePrecise: true})).quota, true);
  const firstCount = b.calls.length;
  assert.equal((await b.api.elecAsk({mode: 'precise', requirePrecise: true})).quota, true);
  assert.equal(b.calls.length, firstCount);
});
test('al seleccionar la clave Gemini alternativa se utiliza su cabecera', async () => {
  const b = background({ai: {geminiKey: 'principal', geminiKey2: 'alternativa', geminiSlot: 'secondary'}, fetchImpl: async () => ({ok: true, status: 200, json: async () => ({candidates: [{content: {parts: [{text: 'CAMPO: C1 => 2'}]}}]})})});
  await b.api.elecAsk({mode: 'precise', requirePrecise: true});
  assert.equal(b.calls[0].options.headers['x-goog-api-key'], 'alternativa');
});
test('OpenAI responde en Electude con Responses, imagen y resultado marcado como preciso', async () => {
  const b = background({ai: {openaiKey: 'test-openai-key', openaiModel: 'gpt-5.5', aiProvider: 'openai'}, fetchImpl: async () => ({ok: true, status: 200, json: async () => ({status: 'completed', output: [{type: 'message', content: [{type: 'output_text', text: 'CAMPO: C1 => 2'}]}]})})});
  const result = await b.api.elecAsk({mode: 'precise', requirePrecise: true, image: 'data:image/jpeg;base64,abc', text: 'Pregunta'});
  assert.equal(result.precise, true);
  assert.equal(result.model, 'gpt-5.5');
  assert.equal(b.calls[0].url, 'https://api.openai.com/v1/responses');
  const body = JSON.parse(b.calls[0].options.body);
  assert.equal(body.input[0].content[1].type, 'input_image');
  assert.equal(body.store, false);
});
test('el resaltado nunca utiliza una etiqueta numérica fuera de la actividad como opción', () => {
  let marks = 0;
  const scope = {contains: () => false}, b = vm.createContext({Core: C, curBox: scope, overlayAnswer: () => marks++});
  vm.runInContext(contentFunction('  function mark(', '\n  function optionText('), b);
  b.registry = {choices: [], fields: [{id: 'C1'}]};
  assert.equal(vm.runInContext("mark('1', registry)", b), false);
  assert.equal(marks, 0);
});
test('se detecta un campo de cuestionario aunque no exista Comprovar', () => {
  const body = {tagName: 'BODY'};
  const gray = {tagName: 'DIV', parentElement: body, text: 'Quin número indica la politja?', getBoundingClientRect: () => ({width: 500, height: 180})};
  const field = {tagName: 'INPUT', type: 'text', parentElement: gray, labels: []};
  const root = {querySelectorAll: selector => selector.startsWith('input,select,textarea') ? [field] : []};
  const b = vm.createContext({docs: () => [root], rootOf: value => value, own: () => false, shown: () => true, readable:()=>true,rowText: value => value.text, vfRowEls: () => []});
  vm.runInContext(contentFunction('  function fieldActivityBox(', '\n  // El recuadro activo'), b);
  vm.runInContext(contentFunction('  function activityBox(', '\n  // Referencias a controles reales'), b);
  assert.equal(vm.runInContext('activityBox()', b), gray);
});
test('Analizar no captura ni consulta IA cuando el usuario ya ha rellenado la respuesta', async () => {
  let calls = 0;
  const registry = {choices: [], vfs: [], fields: [{el: {value: '2', getAttribute: () => null}}]};
  const b = vm.createContext({Core: C, document: {hidden: false}, activityBox: () => ({}), registryFor: () => registry, activityFeedback: () => '',
    selected: () => false, cancelFill(){}, clearMarks(){}, sig: () => 'question', fillStatus(){}, out: {innerHTML: ''}, send: () => {calls++;}, api: {runtime: {sendMessage: () => {calls++;}}}});
  vm.runInContext('var busy = false, applying=false,reportPausedSig="",lastSig = "";', b);
  vm.runInContext(contentFunction('  function activityCompleted(', '\n  let fillSettings'), b);
  vm.runInContext(contentFunction('  async function analyze(', '\n  go.onclick ='), b);
  await vm.runInContext('analyze(false)', b);
  assert.equal(calls, 0);
  assert.match(b.out.innerHTML, /No se ha consultado/);
});
test('los dos paquetes cargan el núcleo antes del panel y conservan el mismo código', () => {
  for(const browser of ['chrome', 'firefox']){
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../extension-' + browser + '/manifest.json')));
    assert.deepEqual(manifest.content_scripts[1].js, ['ai-providers.js', 'electude-core.js', 'electude-visual.js', 'diagnostics.js', 'electude.js']);
    assert.equal(manifest.version, require('../version.json').extension);
  }
  for(const filename of ['electude.js', 'electude-core.js', 'electude-visual.js', 'local-ai-core.js', 'local-ai.js', 'local-ai.html', 'local-ai.css', 'ollama.js', 'ai-providers.js', 'bridge.js', 'background.js']) assert.equal(fs.readFileSync(path.join(__dirname, '../extension-chrome', filename), 'utf8'), fs.readFileSync(path.join(__dirname, '../extension-firefox', filename), 'utf8'));
});
for(const provider of ['groq','openrouter']) test(provider+': Electude envía el esquema correcto, la imagen y una respuesta precisa',async()=>{
  const b=background({ai:{aiProvider:provider,[provider+'Key']:'free-key'},fetchImpl:async()=>({ok:true,status:200,json:async()=>({model:'qwen/qwen3.8-27b',choices:[{finish_reason:'stop',message:{content:'CAMPO: C1 => 2'}}]})})});
  const result=await b.api.elecAsk({text:'Identifica la pieza',image:'data:image/jpeg;base64,abc',mode:'precise',requirePrecise:true});
  assert.equal(result.precise,true);assert.equal(result.text,'CAMPO: C1 => 2');
  const body=JSON.parse(b.calls[0].options.body);assert.equal(body.messages[0].content[1].type,'image_url');assert.equal(b.calls[0].options.headers.Authorization,'Bearer free-key');
});
test('OpenRouter rechaza un modelo de pago antes de hacer una petición',async()=>{
  const b=background({ai:{aiProvider:'openrouter',openrouterKey:'key',openrouterModel:'openai/gpt-5.5'}});
  assert.match((await b.api.elecAsk({text:'Pregunta'})).error,/pago/);assert.equal(b.calls.length,0);
});
test('las respuestas gratuitas incompletas nunca se consideran aplicables',async()=>{
  const b=background({ai:{aiProvider:'groq',groqKey:'key'},fetchImpl:async()=>({ok:true,json:async()=>({choices:[{finish_reason:'length',message:{content:'RESPUESTA: [O1]'}}]})})});
  assert.match((await b.api.elecAsk({text:'Pregunta'})).error,/incompleta/);
});
for(const provider of ['gemini','claude','openai','groq','openrouter']) test(provider+': cambiar de pregunta puede abortar la petición pendiente',async()=>{
 let started;const ready=new Promise(resolve=>started=resolve),controller=new AbortController();
 const b=background({ai:{aiProvider:provider,[provider+'Key']:'key'},fetchImpl:async(url,options)=>{started();return new Promise((resolve,reject)=>{if(options.signal.aborted)reject(new DOMException('Cancelado','AbortError'));else options.signal.addEventListener('abort',()=>reject(new DOMException('Cancelado','AbortError')),{once:true});});}});
 const request=b.api.elecAsk({text:'Pregunta pendiente',mode:'precise'},controller.signal);await ready;controller.abort();
 const result=await request;assert.ok(result.cancelled || result.error);assert.equal(b.calls.length,1);
});

test('integración: en Rápido se pulsa O2 una sola vez después del intervalo',async()=>{
 const t=autoClick();t.b.context.useMode='fast';t.b.context.requirePrecise=false;t.b.result.model='gemini-3.5-flash-lite';t.b.result.precise=false;
 t.start();await t.advance(6999);assert.deepEqual(t.clicks,[0,0]);await t.advance(7000);assert.deepEqual(t.clicks,[0,1]);t.advance(15000);assert.deepEqual(t.clicks,[0,1]);
});
test('Rápido conserva la cancelación por OFF y cambio de pregunta',()=>{
 for(const code of ["fillSettings.enabled=false;cancelFill('off');","currentSignature='q2';"]){const t=autoClick();t.b.context.useMode='fast';t.b.result.model='claude-haiku-5-5';t.b.result.precise=false;t.start();vm.runInContext(code,t.b);t.advance(7000);assert.deepEqual(t.clicks,[0,0]);}
});
test('una respuesta de otro modo o sin metadatos no se aplica en Rápido',()=>{
 for(const result of [{model:'sonnet',precise:true},{model:'lite'}]){const t=autoClick();t.b.context.useMode='fast';delete t.b.result.precise;Object.assign(t.b.result,result);t.start();t.advance(7000);assert.deepEqual(t.clicks,[0,0]);}
});
test('Gemini y Claude permiten solicitar el modo rápido para autocompletar',async()=>{
 for(const provider of ['gemini','claude']){
  const payload = provider === 'gemini' ? {candidates:[{finishReason:'STOP',content:{parts:[{text:'RESPUESTA: [O2]'}]}}]} : {content:[{type:'text',text:'RESPUESTA: [O2]'}],stop_reason:'end_turn'};
  const b=background({ai:{aiProvider:provider,[provider+'Key']:'key'},fetchImpl:async()=>({ok:true,status:200,json:async()=>payload})});
  const r=await b.api.elecAsk({mode:'fast',requirePrecise:false,text:'Pregunta'});assert.equal(r.precise,false);assert.match(r.model,/lite|haiku/);
 }
});

test('la comprobación visual se despacha al verificador, no a Cancelar',async()=>{
 const b=background();vm.runInNewContext("verifyVFScreen=async()=>({rows:[{id:'V1',value:true}]});",b.context);
 const result=await new Promise(resolve=>b.onMessage({type:'elecVerifyVF',pairs:[]},{tab:{id:1,url:'https://centro.electude.eu/'}},resolve));
 assert.equal(result.rows[0].value,true);assert.equal(result.cancelled,undefined);
});
test('el recuadro de cierto/falso incluye la pregunta común, no solo las filas',()=>{
 const rows=[{},{},{}];const list={tagName:'DIV',innerText:'Una frase larga con las afirmaciones de la lista.',header:'',querySelector:()=>null,querySelectorAll:()=>[],getBoundingClientRect:()=>({height:140}),contains:r=>rows.includes(r)};
 const box={...list,header:'Quins són els avantatges del sistema?',parentElement:null};list.parentElement=box;rows.forEach(r=>r.parentElement=list);
 const context=vm.createContext({vfRowEls:()=>rows,docs:()=>[{querySelectorAll:()=>[]}],rootOf:x=>x,fieldActivityBox:()=>null,vfQuestion:n=>n.header,isIconish:()=>false,shown:()=>true});
 vm.runInContext(contentFunction('  let lastCheckBox=null;','  // Referencias a controles reales'),context);assert.equal(vm.runInContext('activityBox()',context),box);
});

test('la consulta a Ollama usa el motor local y no consume la API configurada',async()=>{
 const b=background({ai:{geminiKey:'key'}});b.saved.localEngine='ollama';b.saved.ollamaModel='gemma3:4b';b.context.chrome.permissions={contains:async()=>true};let input;
 b.context.MiEstudioOllama={Ollama:class{async ask(model,text,image){input={model,text,image};return{text:'VF: [V1] => V',model:'Ollama · '+model,local:true,precise:false};}}};
 const r=await b.api.askLocalModel({text:'Contexto de la lección',vf:true});assert.equal(r.local,true);assert.equal(input.model,'gemma3:4b');assert.match(input.text,/APOYO:/);assert.equal(b.calls.length,0);assert.equal(C.matchesMode(r,'fast'),true);
});
test('si falla Ollama no se hace una petición silenciosa a otro proveedor',async()=>{
 const b=background({ai:{geminiKey:'key'}});b.saved.localEngine='ollama';b.context.chrome.permissions={contains:async()=>true};b.context.MiEstudioOllama={Ollama:class{async ask(){throw new Error('Ollama no está abierto');}}};await assert.rejects(()=>b.api.askLocalModel({text:'Pregunta'}),/no está abierto/);assert.equal(b.calls.length,0);
});

test('la inyección manual carga las mismas dependencias que el manifiesto',()=>{const source=fs.readFileSync(path.join(__dirname,'../extension-chrome/background.js'),'utf8');const files=source.match(/files: (\[[^\n]+\])/)[1];const actual=vm.runInNewContext(files);const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../extension-chrome/manifest.json')));assert.equal(JSON.stringify(actual),JSON.stringify(manifest.content_scripts[1].js));});

test('un control HTML dibujado recibe el clic en su centro, sin click() con coordenadas cero',()=>{
 const t=autoClick();let zeroClicks=0;t.b.custom={tagName:'SPAN',isConnected:true,disabled:false,getAttribute:()=>null,closest:()=>null,getBoundingClientRect:()=>({left:100,top:200,width:30,height:30}),ownerDocument:{defaultView:{MouseEvent:class{constructor(type,init){this.type=type;Object.assign(this,init);}}}},click:()=>zeroClicks++,dispatchEvent:event=>t.events.push(event)};
 vm.runInContext('clickAnswer(custom)',t.b);assert.equal(zeroClicks,0);assert.equal(t.events.at(-1).type,'click');assert.equal(t.events.at(-1).clientX,115);assert.equal(t.events.at(-1).clientY,215);
});
test('la aplicación tolera una selección que Electude confirma después del manejador del clic',async()=>{
 const t=autoClick();t.b.registry.choices[1].el.click=()=>t.clicks[1]++;t.b.setTimeout=(fn)=>{t.state[1]=true;fn();};t.start();await t.advance(7000);assert.deepEqual(t.clicks,[0,1]);assert.match(t.b.statusText,/rellenada/);
});
test('una respuesta de OpenAI pendiente, fallida o incompleta nunca se aplica',async()=>{
 for(const status of ['in_progress','failed','incomplete','queued']){
  const b=background({ai:{aiProvider:'openai',openaiKey:'test'},fetchImpl:async()=>({ok:true,json:async()=>({status,output:[{type:'message',content:[{type:'output_text',text:'RESPUESTA: [O1]'}]}]})})});assert.match((await b.api.elecAsk({text:'Pregunta'})).error,/No se aplicará/);
 }
});
test('un bloqueo de Gemini o una petición de herramienta de Claude no se confunden con una respuesta final',async()=>{
 const gemini=background({ai:{aiProvider:'gemini',geminiKey:'test'},fetchImpl:async()=>({ok:true,json:async()=>({candidates:[{finishReason:'SAFETY',content:{parts:[{text:'Texto parcial'}]}}]})})});assert.match((await gemini.api.elecAsk({text:'Pregunta'})).error,/No se aplicará/);assert.equal(gemini.calls.length,1);
 const claude=background({ai:{aiProvider:'claude',claudeKey:'test'},fetchImpl:async()=>({ok:true,json:async()=>({stop_reason:'tool_use',content:[{type:'text',text:'Texto parcial'}]})})});assert.match((await claude.api.elecAsk({text:'Pregunta'})).error,/incompleta/);
});

test('si faltan permisos al terminar la espera, no se ejecuta ningún clic',async()=>{
 const t=autoClick();t.b.requirePermissions=async()=>false;t.start();await t.advance(7000);assert.deepEqual(t.clicks,[0,0]);assert.equal(t.b.filledSig,'');
});
test('Analizar comprueba los permisos antes de capturar o llamar a la API',async()=>{
 let calls=0;const b=vm.createContext({Core:C,document:{hidden:false},busy:false,applying:false,reportPausedSig:'',pendingPermissionIntent:null,sig:()=> 'q',activityBox:()=>({}),registryFor:()=>({choices:[],vfs:[],fields:[]}),activityCompleted:()=>false,requirePermissions:async()=>false,send:()=>calls++});
 vm.runInContext(contentFunction('  async function analyze(','\n  go.onclick ='),b);await b.analyze(true);assert.equal(calls,0);assert.equal(b.pendingPermissionIntent,true);assert.equal(b.busy,false);
});

test('autocompletar no quita una casilla que el usuario había marcado en una respuesta parcial',async()=>{
 const t=autoClick();
 for(const choice of t.b.registry.choices) choice.kind='checkbox';
 t.state[0]=true;
 vm.runInContext('activityCompleted=()=>false;',t.b);
 t.start();await t.advance(7000);
 assert.deepEqual(t.clicks,[0,0]);
 assert.match(t.b.statusText,/cambiaría una respuesta/);
});

test('un recuadro catalán con Ok desactivado conserva la pregunta y las opciones dibujadas',()=>{
 const question='Quina és la funció del sensor del cinturó de seguretat?';
 const content=question+'\nEls coixins canvien el llindar.\nEls coixins queden desactivats.\nOk';
 const box={tagName:'DIV',innerText:content,parentElement:null,querySelector:()=>null,querySelectorAll:()=>[],getBoundingClientRect:()=>({height:240})};
 const button={innerText:'Ok',children:[],disabled:true,parentElement:box};
 const root={querySelectorAll:selector=>selector.startsWith('button,')?[button]:[]};
 const context=vm.createContext({Core:C,vfRowEls:()=>[],docs:()=>[root],rootOf:x=>x,shown:()=>true,visibleText:n=>n.innerText,fieldActivityBox:()=>null});
 vm.runInContext(contentFunction('  let lastCheckBox=null;','  // Referencias a controles reales'),context);
 assert.equal(context.activityBox(),box);
 assert.equal(C.visibleQuiz('Respon a totes les preguntes.\nMolte sort!\n'+content),content.replace(/\nOk$/,''));
 button.innerText='Comprovar';
 assert.equal(context.activityBox(),box);
 button.innerText='Ok';
 box.innerText='Aviso general. Pulsa el botón para continuar.';
 assert.equal(context.activityBox(),null);
});

test('Gemini recibe instrucciones de dar una sugerencia aunque no haya controles identificados',async()=>{
 const b=background({ai:{geminiKey:'key'},fetchImpl:async()=>({ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'RESPUESTA: Primera opció\nPOR QUÉ: Exemple.'}]}}]})})});
 const result=await b.api.elecAsk({manualQuiz:true,text:'--- PREGUNTA VISIBLE PARA RESPONDER A MANO ---\nQuina opció és correcta?',mode:'fast',image:'data:image/jpeg;base64,AAAA'});
 assert.match(result.text,/^RESPUESTA:/);
 const parts=JSON.parse(b.calls[0].options.body).contents[0].parts;
 assert.match(parts[0].text,/Prioriza la sección PREGUNTA VISIBLE PARA RESPONDER A MANO/);
 assert.match(parts[0].text,/Quina opció és correcta/);
 assert.equal(parts[1].inline_data.mime_type,'image/jpeg');
});

test('una opción dibujada se resalta por coincidencia única sin pulsar su control',()=>{
 const first={textContent:'S’activen amb una força més baixa.',contains:()=>false,closest:()=>null};
 const second={textContent:'Els coixins no s’activen.',contains:()=>false,closest:()=>null};
 const marked=[];
 const box={querySelectorAll:()=>[first,second]};
 const b=vm.createContext({box,readable:()=>true,own:()=>false,optionRow:()=>null,overlayAnswer:el=>{marked.push(el);return true;}});
 vm.runInContext(contentFunction('  function optionText(','  const answerOverlays='),b);
 assert.equal(b.markVisibleChoice('B. Els coixins no s’activen',box),true);
 assert.deepEqual(marked,[second]);
 box.querySelectorAll=()=>[second,{...second}];
 assert.equal(b.markVisibleChoice(second.textContent,box),false);
});

test('marca la fila de Electude aunque el recuadro detectado solo contenga Comprovar',()=>{
 const text='Reduir les forces que exerceix el coixí d’aire sobre el conductor/passatger durant una col·lisió.';
 const row={textContent:'✓ '+text,closest:()=>null,contains:()=>true};
 const label={textContent:text,closest:()=>null,contains:()=>false};
 const theory={textContent:text,closest:()=>null,contains:()=>false};
 const scope={querySelectorAll:()=>[row,label,theory],contains:()=>true};
 const box={querySelectorAll:()=>[]};
 const marked=[];
 const context=vm.createContext({docs:()=>[scope],rootOf:x=>x,readable:()=>true,shown:()=>true,own:()=>false,optionRow:el=>el===theory?null:row,rowIcons:()=>[{}],overlayAnswer:el=>{marked.push(el);return true;}});
 vm.runInContext(contentFunction('  function optionText(','  const answerOverlays='),context);
 assert.equal(context.markVisibleChoice('Reduir les forces que exerceix el coixí d’aire sobre el conductor/passatger',box,true),true);
 assert.deepEqual(marked,[row]);
});

test('una opción partida se localiza después del enunciado aunque falte el recuadro',()=>{
 const parentElement={closest:()=>null};
 const nodes=['Reduir les forces','Quina opció és correcta?','Reduir les',' forces.'].map(textContent=>({textContent,parentElement,isConnected:true}));
 const rect={left:200,top:150,bottom:170,width:120,height:20}, offsets=[];
 const ownerDocument={
  createTreeWalker(){let index=0;return {nextNode:()=>nodes[index++]};},
  createRange:()=>({setStart:(...args)=>offsets.push(args),setEnd:(...args)=>offsets.push(args),getClientRects:()=>[rect],getBoundingClientRect:()=>rect})
 };
 const box={ownerDocument,querySelectorAll:()=>[]};
 let target;
 const context=vm.createContext({NodeFilter:{SHOW_TEXT:4},docs:()=>[ownerDocument],rootOf:()=>box,readable:()=>true,own:()=>false,overlayAnswer:element=>{target=element;return true;}});
 vm.runInContext(contentFunction('  function optionText(','  const answerOverlays='),context);
 assert.equal(context.markVisibleChoice('Reduir les forces',null,true),true);
 assert.deepEqual(offsets,[[nodes[2],0],[nodes[3],8]]);
 assert.equal(target.getBoundingClientRect(),rect);
 nodes[2].isConnected=false;
 assert.equal(target.isConnected,false);
 nodes.push({...nodes[2],isConnected:true},nodes[3]);
 assert.equal(context.markVisibleChoice('Reduir les forces',null,true),false);
});

test('la superposición sigue la opción al desplazar y se limpia al cambiar de pregunta',()=>{
 const listeners=new Map();
 const view={addEventListener:(event,fn)=>listeners.set(event,fn),removeEventListener:event=>listeners.delete(event)};
 const rect={left:80,top:120,width:130,height:26};
 const target={isConnected:true,ownerDocument:{defaultView:view}};
 const marker={style:{},setAttribute(){},toggleAttribute(){},remove(){this.removed=true;}};
 const context=vm.createContext({window:view,innerWidth:800,innerHeight:600,topRect:()=>rect,root:{prepend:element=>assert.equal(element,marker)},document:{createElement:()=>marker}});
 vm.runInContext(contentFunction('  const answerOverlays=','  function markVF('),context);
 assert.equal(context.overlayAnswer(target),true);
 assert.equal(marker.className,'answerOverlay');
 assert.equal(marker.style.top,'117px');
 rect.top=40;
 listeners.get('scroll')();
 assert.equal(marker.style.top,'37px');
 rect.top=-30;
 listeners.get('scroll')();
 assert.equal(marker.hidden,true);
 context.clearAnswerOverlays();
 assert.equal(marker.removed,true);
 assert.equal(listeners.size,0);
});

test('cierto y falso colorean la afirmación completa aunque sus controles estén ocultos',()=>{
 const row={isConnected:true,contains:()=>true}, label={visible:true};
 const yes={visible:false,labels:[label]}, no={visible:true};
 const registry={vfs:[{id:'V1',text:'El coixí s’infla',row,yes,no}]};
 const marks=[];
 const context=vm.createContext({Core:C,curBox:{contains:el=>el===row},readable:el=>el.visible,overlayAnswer:(el,truth)=>{marks.push([el,truth]);return true;}});
 vm.runInContext(contentFunction('  function markVF(','  // La posición'),context);
 assert.equal(context.markVF('V1',true,registry),true);
 assert.equal(context.markVF('V1',false,registry),true);
 assert.deepEqual(marks,[[row,true],[row,false]]);
});

test('la marca visual de cierto o falso usa la fila completa de la captura',()=>{
 const context=vm.createContext({window:{addEventListener(){}},document:{},pinRefresh:null,answerOverlays:[],overlayAnswer:(el,truth)=>{context.marked={rect:el.getBoundingClientRect(),truth};return true;}});
 vm.runInContext(contentFunction('  let capturedViewVersion=','  // Puntos detectados'),context);
 const row={control:{x:52,y:230,width:20,height:20},yes:{x:79,y:230,width:20,height:20},row:{x:47,y:220,width:550,height:48}};
 assert.equal(context.paintScreenshotSelections([{row,truth:false}],{choiceView:{version:0},viewport:{width:1000,height:1000}}),1);
 assert.equal(context.marked.truth,false);
 assert.equal(context.marked.rect.width,550);
 assert.equal(context.marked.rect.height,48);
});

test('el resaltado de captura se limita al área de la pregunta y se oculta cuando cambia la vista',()=>{
 const Visual=require('../extension-chrome/electude-visual.js');
 const surface={isConnected:true,rect:{left:450,top:300,width:500,height:300}};
 const ctx={shot:{dataUrl:'capture'},viewport:{width:1000,height:800},choiceView:{version:0,surfaces:[{el:surface,rect:surface.rect}]}};
 let marked;
 const context=vm.createContext({Visual,window:{addEventListener(){}},document:{},pinRefresh:null,answerOverlays:[],topRect:el=>el.rect,overlayAnswer:el=>{marked=el;return true;}});
 vm.runInContext(contentFunction('  let capturedViewVersion=','  // Puntos detectados'),context);
 assert.equal(context.screenshotChoice('CAJA: 100,500,900,530',ctx),false);
 assert.equal(context.screenshotChoice('CAJA: 460,500,900,530',ctx),true);
 assert.deepEqual(marked.getBoundingClientRect(),{left:460,top:400,width:440,height:24});
 context.invalidateCapturedView();
 assert.equal(marked.isConnected,false);
 assert.equal(context.screenshotChoice('CAJA: 460,500,900,530',ctx),false);
});

test('una selección de la captura se resalta en Electude sin copiar la respuesta en el panel',()=>{
 const Visual=require('../extension-chrome/electude-visual.js');
 const rows=[{id:'S1',control:{x:511,y:460,width:11,height:20},row:{x:511,y:460,width:270,height:20}},
  {id:'S2',control:{x:511,y:502,width:11,height:20},row:{x:511,y:502,width:270,height:20}}];
 const registry={choices:[],vfs:[],fields:[]}, markers=[];
 const out={innerHTML:'',insertAdjacentHTML(_position,html){this.innerHTML+=html;}};
 const context=vm.createContext({Core:C,Visual,window:{addEventListener(){}},document:{},out,fab:{},lastAttempt:null,answeredSig:'',
  current:()=>true,clearMarks:()=>{markers.length=0;},reportTrace:{add(){}},queueFill(){},esc:value=>String(value),
  recordError:(_stage,error)=>{throw error;},overlayAnswer:(target,truth)=>{markers.push({rect:target.getBoundingClientRect(),truth});return true;}});
 vm.runInContext(contentFunction('  function optionText(','  const answerOverlays='),context);
 vm.runInContext(contentFunction('  let capturedViewVersion=','  // Puntos detectados'),context);
 vm.runInContext(contentFunction('  function visualOrder(','  let curBox = '),context);
 const ctx={registry,shot:{dataUrl:'capture',screenRows:rows},vr:[],manualQuiz:true,signature:'pregunta',viewport:{width:1800,height:1000},choiceView:{version:0}};
 context.render({text:'RESPUESTA: Reduir les forces\nMARCA: [S1]\nPOR QUÉ: La lecció ho explica.'},ctx);
 assert.equal(markers.length,1);
 assert.equal(markers[0].rect.top,460);
 assert.equal(markers[0].truth,null);
 assert.match(out.innerHTML,/resaltada en Electude/);
 assert.match(out.innerHTML,/<summary>Resultado<\/summary>/);
 assert.match(out.innerHTML,/Opción 1, sugerida/);
 assert.match(out.innerHTML,/aria-label="Opción 2"/);
 assert.doesNotMatch(out.innerHTML,/Ver sugerencia|Reduir les forces|MARCA:/);
 ctx.screenLabels=[{element:rows[0],text:'reduir les forces'}];
 context.render({text:'RESPUESTA: Reduir les forces'},ctx);
 assert.equal(markers.length,1);
 assert.equal(markers[0].rect.top,460);
});

test('Resultado conserva cuatro filas de la captura aunque la IA justifique solo dos',()=>{
 const Visual=require('../extension-chrome/electude-visual.js');
 const rows=[100,140,200,240].map((y,i)=>({id:`S${i+1}`,control:{x:50,y,width:20,height:20},yes:{x:80,y,width:20,height:20}}));
 const out={innerHTML:'',insertAdjacentHTML(_position,html){this.innerHTML+=html;}};
 const context=vm.createContext({Core:C,Visual,window:{addEventListener(){}},document:{},out,fab:{},lastAttempt:null,answeredSig:'',
  current:()=>true,clearMarks(){},reportTrace:{add(){}},queueFill(){},esc:String,recordError:(_stage,error)=>{throw error;},overlayAnswer:()=>true});
 vm.runInContext(contentFunction('  let capturedViewVersion=','  // Puntos detectados'),context);
 vm.runInContext(contentFunction('  function visualOrder(','  let curBox = '),context);
 const textRows=['El circuito tiene fusible.','No circula corriente.','La corriente es de 2 A.','Se enciende la lámpara.'];
 const theory='Con el interruptor abierto no circula corriente por el circuito.';
 const vfContext={question:'¿Qué ocurre en este circuito abierto?',theory,rows:rows.map((row,i)=>({id:`V${i+1}`,screenId:row.id,text:textRows[i]}))};
 const ctx={registry:{choices:[],vfs:[],fields:[]},shot:{dataUrl:'capture',screenRows:rows},vfContext,viewport:{width:1000,height:1000},choiceView:{version:0}};
 const verified=(i,value)=>`VF: [V${i}] => ${value} | El interruptor está abierto.\nAPOYO: [V${i}] => no circula corriente por el circuito\nCONFIANZA: [V${i}] => ALTA`;
 context.render({text:verified(3,'F')+'\n'+verified(2,'V')+'\nMARCA: [S1] => F'},ctx);
 assert.match(out.innerHTML,/<summary>Resultado<\/summary>/);
 assert.match(out.innerHTML,/✕ Falso.*✓ Cierto/);
 const body=out.innerHTML.match(/<tbody>(.*?)<\/tbody>/)[1];
 assert.equal((body.match(/scope="row"/g)||[]).length,4);
 assert.deepEqual([...body.matchAll(/class="resultIcon (no|yes) selected"/g)].map(match=>match[1]),['yes','no']);
 assert.match(out.innerHTML,/2 de 4 filas con apoyo/);
 ctx.unmarked=true;
 context.render({text:verified(2,'V')},ctx);
 assert.match(out.innerHTML,/1, sin respuesta/);
 assert.match(out.innerHTML,/3, sin respuesta/);
 assert.equal((out.innerHTML.match(/resultIcon yes selected/g)||[]).length,1);
});

test('el bloque de Electude conserva las cuatro afirmaciones cuando solo dos parejas se pueden leer',()=>{
 const labels=["Sensor d’ocupació del seient.",'Sensor lateral.',"Sensor del pedal de l’accelerador.",'Sensor de col·lisió.'];
 const box={contains:()=>true,parentElement:null};
 const rows=labels.map((text,index)=>({tagName:'DIV',text,parentElement:box,rect:{left:36,top:218+index*40,width:500,height:40},
  contains:()=>false,matches:()=>false,querySelector:()=>null}));
 box.children=[{...rows[0],text:"Quins sensors s’utilitzen?"},...rows,{...rows[0],text:'Ok'}];
 const context=vm.createContext({Core:C,topRect:el=>el.rect,readable:()=>true,visibleText:el=>el.text});
 vm.runInContext(contentFunction('  function visibleVFStatements(','  function vfSelection('),context);
 const found=context.visibleVFStatements(box,[{id:'V1',row:rows[0],text:labels[0]},{id:'V2',row:rows[2],text:labels[2]}]);
 assert.equal(found.length,4);
 assert.deepEqual(Array.from(found).sort((a,b)=>a.rect.top-b.rect.top).map(r=>r.text),labels);
});

test('las instrucciones de Inici y la corrección no se cuentan como afirmaciones',()=>{
 const labels=["La sivella del cinturó tiba cap avall.",'El cinturó es retreu.',"El pretensor s’activa."];
 const box={contains:()=>true,parentElement:null};
 const nodes=["Clica en el botó d'Inici.","Què succeeix?",...labels,'Correcte. El cinturó de seguretat es retreu.'].map((text,index)=>({tagName:'DIV',text,parentElement:box,
  rect:{left:36,top:720+index*40,width:500,height:40},contains:()=>false,matches:()=>false,querySelector:()=>null}));
 box.children=nodes;
 const context=vm.createContext({Core:C,topRect:el=>el.rect,readable:()=>true,visibleText:el=>el.text});
 vm.runInContext(contentFunction('  function visibleVFStatements(','  function vfSelection('),context);
 const found=context.visibleVFStatements(box,[{id:'V1',row:nodes[2],text:labels[0]},{id:'V2',row:nodes[3],text:labels[1]}]);
 assert.equal(found.length,3);
 assert.deepEqual(Array.from(found).sort((a,b)=>a.rect.top-b.rect.top).map(r=>r.text),labels);
});

test('el primer análisis guarda la escena y solo entrega imagen si el segundo fotograma cambia',async()=>{
 const regions=[], initialRegion={x:100,y:100,width:500,height:500};
 const context=vm.createContext({observationBefore:null,capturedViewVersion:0,current:()=>true,
  observationRegion:()=>initialRegion,observationImage:async(before,after,_annotated,region)=>{regions.push(region);return before===after?'':'comparación';}});
 vm.runInContext(contentFunction('  async function prepareObservation(','  function drawPins('),context);
 const ctx={signature:'pregunta'},shot={dataUrl:'anotada',previewDataUrl:'inicial'};
 assert.match((await context.prepareObservation(ctx,shot,{},null)).notice,/Fotograma inicial guardado/);
 context.observationRegion=()=>({x:300,y:200,width:250,height:250});
 assert.match((await context.prepareObservation(ctx,shot,{},null)).notice,/sigue igual/);
 assert.equal((await context.prepareObservation(ctx,{...shot,previewDataUrl:'cambio'},{},null)).image,'comparación');
 assert.equal(context.observationBefore,null);
 assert.deepEqual(regions,[initialRegion,initialRegion]);
});

test('Resultado conserva cuatro filas al combinar dos controles de la página y dos de la captura',()=>{
 const Visual=require('../extension-chrome/electude-visual.js');
 const screen=[140,220].map((y,i)=>({id:`S${i+1}`,control:{x:50,y,width:20,height:20},yes:{x:80,y,width:20,height:20}}));
 const statements=[100,180].map((y,i)=>({id:`V${i+1}`,text:`Afirmación ${i+1}`,rect:{left:40,top:y-5,width:420,height:30}}));
 const viewport={width:1000,height:1000}, vfLayout=Visual.mergeVFRows(screen,statements,viewport);
 const out={innerHTML:'',insertAdjacentHTML(_position,html){this.innerHTML+=html;}};
 const context=vm.createContext({Core:C,Visual:{parsePoints:()=>[]},out,fab:{},lastAttempt:null,answeredSig:'',
  current:()=>true,clearMarks(){},reportTrace:{add(){}},queueFill(){},esc:String,paintScreenshotSelections:()=>0,recordError:(_stage,error)=>{throw error;}});
 vm.runInContext(contentFunction('  function visualOrder(','  let curBox = '),context);
 const vfContext={theory:'',rows:vfLayout.map((row,i)=>({id:`V${i+1}`,text:row.statement?.text||`Fila de captura ${i+1}`}))};
 const ctx={questionType:'vf',registry:{choices:[],vfs:[],fields:[]},shot:{dataUrl:'capture',screenRows:screen},vfLayout,vfContext,viewport};
 context.render({text:'CONFIANZA: [V1] => BAJA'},ctx);
 assert.equal((out.innerHTML.match(/scope="row"/g)||[]).length,4);
 assert.match(out.innerHTML,/0 de 4 filas con apoyo/);
 assert.match(out.innerHTML,/title="Afirmación 2"/);
});

test('Resultado distingue una orientación sin cita de una fila pendiente',()=>{
 const Visual=require('../extension-chrome/electude-visual.js');
 const screen=[140,180,220,260].map((y,i)=>({id:`S${i+1}`,control:{x:50,y,width:20,height:20},yes:{x:80,y,width:20,height:20}}));
 const viewport={width:1000,height:1000}, vfLayout=Visual.mergeVFRows(screen,[],viewport);
 const out={innerHTML:'',insertAdjacentHTML(_position,html){this.innerHTML+=html;}};
 const markers=[];
 const context=vm.createContext({Core:C,Visual,out,fab:{},lastAttempt:null,answeredSig:'',
  current:()=>true,clearMarks(){},reportTrace:{add(){}},queueFill(){},esc:String,
  paintScreenshotSelections:picks=>{markers.push(...picks);return picks.length;},recordError:(_stage,error)=>{throw error;}});
 vm.runInContext(contentFunction('  function visualOrder(','  let curBox = '),context);
 const texts=['El amperímetro mide la corriente.','El voltímetro mide la corriente.','El interruptor está abierto.','Se enciende la lámpara.'];
 const vfContext={theory:'',rows:vfLayout.map((row,i)=>({id:`V${i+1}`,screenId:row.id,text:texts[i]}))};
 const ctx={questionType:'vf',registry:{choices:[],vfs:[],fields:[]},shot:{dataUrl:'capture',screenRows:screen},vfLayout,vfContext,viewport};
 context.render({text:'ORIENTACIÓN: [V2] => F | ALTA | El voltímetro mide la diferencia de potencial.\nFIABILIDAD: MEDIA'},ctx);
 assert.equal((out.innerHTML.match(/scope="row"/g)||[]).length,4);
 assert.match(out.innerHTML,/resultIcon no selected orientative/);
 assert.match(out.innerHTML,/0 con apoyo · 1 orientativa · 3 pendientes/);
 assert.deepEqual(markers.map(({row,truth,orientative})=>[row.id,truth,orientative]),[['S2',false,true]]);
});

test('Gemini recibe captura y teoría de cierto/falso con identificadores compartidos',async()=>{
 const b=background({ai:{geminiKey:'key'},fetchImpl:async()=>({ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'VF: [V1] => V | Lo indica la lista.'}]}}]})})});
 const packet=C.vfPacket({question:'De què depèn?',rows:[{id:'V1',screenId:'S1',text:'La posició del seient.'}],theory:'El mètode d’inflat del coixí d’aire depèn de:\n- La posició del seient.'});
 await b.api.elecAsk({manualQuiz:true,vf:true,screenMode:'vf',mode:'fast',text:packet.text,image:'data:image/jpeg;base64,AAAA'});
 const parts=JSON.parse(b.calls[0].options.body).contents[0].parts;
 assert.match(parts[0].text,/"captura":"S1"/);
 assert.match(parts[0].text,/APOYO: \[V1\]/);
 assert.match(parts[0].text,/ORIENTACIÓN: \[V1\]/);
 assert.match(parts[0].text,/TEORÍA DE ESTA LECCIÓN/);
 assert.doesNotMatch(parts[0].text,/MARCA: \[S1\] =>/);
 assert.equal(parts[1].inline_data.mime_type,'image/jpeg');
});

test('Resultado de opción única cuenta todas las opciones y resuelve por orden visual de Electude',()=>{
 const out={innerHTML:'',insertAdjacentHTML(_position,html){this.innerHTML+=html;}};
 const positions=[30,10,20,40], choices=positions.map((top,index)=>({id:`O${index+1}`,text:`Opción ${index+1}`,row:{getBoundingClientRect:()=>({top,left:0,width:100,height:20})}}));
 const context=vm.createContext({Core:C,Visual:{parsePoints:()=>[]},out,fab:{},lastAttempt:null,answeredSig:'',curBox:null,
  current:()=>true,clearMarks(){},screenResultSelections:()=>[],paintScreenshotSelections:()=>0,mark:()=>true,reportTrace:{add(){}},queueFill(){},esc:String,
  topRect:row=>row.getBoundingClientRect(),recordError:(_stage,error)=>{throw error;}});
 vm.runInContext(contentFunction('  function optionText(','  const answerOverlays='),context);
 vm.runInContext(contentFunction('  function visualOrder(','  let curBox = '),context);
 context.render({text:'RESPUESTA: [O1]'},{registry:{choices,vfs:[],fields:[]},vr:[]});
 assert.match(out.innerHTML,/Opción 3, sugerida/);
 assert.equal((out.innerHTML.match(/aria-label="Opción \d/g)||[]).length,4);
 assert.equal((out.innerHTML.match(/resultChoice selected/g)||[]).length,1);
});

test('la pareja visual tiene prioridad sobre un inventario incompleto de opciones',()=>{
 const context=vm.createContext({});
 vm.runInContext(contentFunction('  function verifiedScreenRows(','  function render(r, ctx){'),context);
 const paired=[{id:'S1',yes:{}},{id:'S2',yes:{}},{id:'S3',yes:{}}];
 const registry={choices:[{id:'O1'},{id:'O2'}],vfs:[],fields:[]};
 assert.equal(context.verifiedScreenRows(registry,paired),paired);
 assert.equal(context.questionType(registry,paired),'vf');
 assert.equal(context.questionType({...registry,drawing:true},paired),'drawing');
 assert.equal(context.questionType(registry,[]),'choice');
 assert.equal(context.verifiedScreenRows(registry,[{id:'S1'}]).length,0);
});

test('cuatro parejas de verdadero y falso reemplazan la lista de opción única y se marcan por fila',()=>{
 const Visual=require('../extension-chrome/electude-visual.js');
 const out={innerHTML:'',insertAdjacentHTML(_position,html){this.innerHTML+=html;}}, marks=[];
 const context=vm.createContext({Core:C,Visual,out,fab:{},lastAttempt:null,answeredSig:'',
  current:()=>true,clearMarks(){},reportTrace:{add(){}},queueFill(){},esc:String,
  paintScreenshotSelections:picks=>{marks.push(...picks);return picks.length;},recordError:(_stage,error)=>{throw error;}});
 vm.runInContext(contentFunction('  function visualOrder(','  let curBox = '),context);
 const viewport={width:1000,height:1000};
 const theory='El amperímetro mide la corriente. El voltímetro mide la tensión. La lámpara está apagada. El fusible está intacto.';
 const texts=['El amperímetro mide la corriente.','El voltímetro mide la tensión.','La lámpara está encendida.','El fusible está roto.'];
 const observed=[140,180,220,260].map((y,i)=>({id:`S${i+1}`,control:{x:50,y,width:20,height:20},yes:{x:80,y,width:20,height:20}}));
 const registry={choices:texts.map((text,i)=>({id:`O${i+1}`,text})),vfs:[],fields:[]};
 const layout=context.readQuizLayout(registry,observed,[],viewport);
 assert.equal(layout.mode,'vf');
 const vfContext={theory,rows:texts.map((text,i)=>({id:`V${i+1}`,screenId:observed[i].id,text}))};
 const result=theory.match(/[^.]+\./g).map((quote,i)=>{
  const id=`[V${i+1}]`;
  return `VF: ${id} => ${i<2?'V':'F'} | La lección describe el estado o función.\nAPOYO: ${id} => ${quote.trim()}\nCONFIANZA: ${id} => ALTA`;
 }).join('\n');
 context.render({text:result},{...layout,questionType:'vf',vfContext,viewport,
  registry:{choices:[],vfs:[],fields:[]},shot:{dataUrl:'capture',screenRows:layout.screenRows}});
 assert.deepEqual(marks.map(({row,truth})=>[row.id,truth]),[['S1',true],['S2',true],['S3',false],['S4',false]]);
 assert.equal((out.innerHTML.match(/scope="row"/g)||[]).length,4);
});

test('Resultado de dibujo presenta la captura limpia y los mismos números que Electude',()=>{
 const Visual=require('../extension-chrome/electude-visual.js');
 const painted=[];
 const out={innerHTML:'',insertAdjacentHTML(_position,html){this.innerHTML+=html;}};
 const context=vm.createContext({Core:C,Visual,out,fab:{},lastAttempt:null,answeredSig:'',current:()=>true,clearMarks(){},
  screenResultSelections:()=>[],paintScreenshotSelections:()=>0,drawPins:result=>painted.push(...result.mapped),
  reportTrace:{add(){}},queueFill(){},esc:String,recordError:(_stage,error)=>{throw error;}});
 vm.runInContext(contentFunction('  function visualOrder(','  let curBox = '),context);
 const ctx={registry:{choices:[],vfs:[],fields:[],drawing:true},questionType:'drawing',vr:[],shot:{dataUrl:'data:image/jpeg;base64,BBBB',previewDataUrl:'data:image/jpeg;base64,AAAA'},
  viewport:{width:1200,height:800},hotspots:[{id:'H1',x:220,y:300},{id:'H2',x:290,y:400}],drawingRegions:[{x:80,y:100,width:400,height:520}]};
 context.render({text:'PUNTO: primera pieza | id=H2\nPUNTO: segunda pieza | id=H1\nPUNTO: otra pieza | id=H9'},ctx);
 assert.deepEqual(painted.map(p=>[p.number,p.target.id]),[[1,'H2'],[2,'H1']]);
 assert.match(out.innerHTML,/<summary>Resultado<\/summary>.*<figure/);
 assert.match(out.innerHTML,/src="data:image\/jpeg;base64,AAAA"/);
 assert.equal((out.innerHTML.match(/class="previewPin"/g)||[]).length,2);
 assert.match(out.innerHTML,/otra pieza · sin ubicación confirmada/);
 assert.doesNotMatch(out.innerHTML,/BBBB|class="resultTable"/);
});

test('Gemini recibe la imagen y responde con una referencia para el resaltado directo',async()=>{
 const b=background({ai:{geminiKey:'key'},fetchImpl:async()=>({ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'MARCA: [S1]\nRESPUESTA: Reduir les forces'}]}}]})})});
 const result=await b.api.elecAsk({manualQuiz:true,screenMode:'choice',mode:'fast',text:'S1, S2, S3, S4',image:'data:image/jpeg;base64,AAAA'});
 assert.match(result.text,/^MARCA: \[S1\]/);
 const parts=JSON.parse(b.calls[0].options.body).contents[0].parts;
 assert.match(parts[0].text,/Emite MARCA: \[S1\] por cada opción elegida/);
 assert.equal(parts[1].inline_data.mime_type,'image/jpeg');
});
