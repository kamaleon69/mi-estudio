const test=require('node:test'),assert=require('node:assert/strict');
const mod=import('../estadisticas/worker.mjs');
const origin='https://kamaleon69.github.io';
const address='https://mi-estudio-estadisticas.example';
const password='private-admin-test-only-0000';
const auth='Basic '+Buffer.from('admin:'+password).toString('base64');
const envBase={APP_ORIGIN:origin,ADMIN_PASSWORD:password,VISITOR_SECRET:'distinct-visitor-secret-for-tests-0000'};
test('las redes se guardan truncadas y los formatos de IP equivalentes se unifican',async()=>{
 const {networkAddress}=await mod;
 assert.deepEqual(networkAddress('203.0.113.7'),{ip:'203.0.113.7',network:'203.0.113.0/24'});
 assert.deepEqual(networkAddress('::ffff:203.0.113.7'),networkAddress('203.0.113.7'));
 assert.deepEqual(networkAddress('2001:0db8:0::1234'),networkAddress('2001:db8:0:0:0:0:0:1234'));
 assert.equal(networkAddress('2001:0db8:0::1234').network,'2001:db8:0::/48');
 assert.equal(networkAddress('256.1.1.1'),null);
});
test('el panel requiere credenciales en el servidor y no publica los registros internos',async()=>{
 const {default:worker}=await mod;
 let reads=0;
 const env={...envBase,DB:{prepare(){return{bind(){}};},async batch(){reads++;return [{results:[{day:'2026-12-11',visits:2,visitors:1}]},{results:[{network:'203.0.113.0/24',visits:2}]}];}}};
 assert.equal((await worker.fetch(new Request(address+'/admin'),env)).status,401);
 assert.equal(reads,0);
 const result=await worker.fetch(new Request(address+'/admin',{headers:{authorization:auth}}),env);
 assert.equal(result.status,200);
 assert.equal(result.headers.get('cache-control'),'no-store');
 assert.match(await result.text(),/203\.0\.113\.0\/24/);
});
test('el servicio limita el origen y nunca escribe la IP completa',async()=>{
 const {default:worker}=await mod,writes=[];
 const env={...envBase,DB:{prepare(){return{bind(...params){writes.push(params);return{run:async()=>{}};}};}}};
 const visit=headers=>worker.fetch(new Request(address+'/visit',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'203.0.113.7',...headers}}),env);
 assert.equal((await visit({Origin:'https://otro.example'})).status,403);
 assert.equal((await visit({'Sec-GPC':'1'})).status,204);
 assert.equal(writes.length,0);
 assert.equal((await visit({})).status,204);
 assert.match(writes[0][1],/^[a-f0-9]{64}$/);
 assert.equal(writes[0][2],'203.0.113.0/24');
 assert.equal(JSON.stringify(writes).includes('203.0.113.7'),false);
});
