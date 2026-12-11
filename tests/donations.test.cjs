const test=require('node:test'), assert=require('node:assert/strict');
const parsed=import('../estadisticas/support.mjs');
const worker=import('../estadisticas/worker.mjs');
const origin='https://kamaleon69.github.io';
const address='https://support.example';
const password='private-admin-test-only-0000';
const auth='Basic '+Buffer.from('admin:'+password).toString('base64');

test('solo acepta enlaces HTTPS de cada plataforma y códigos válidos de Bizum',async()=>{
  const {parseSupport}=await parsed;
  assert.deepEqual(parseSupport({coffee:'https://buymeacoffee.com/miestudio?ref=tracker',paypal:'https://www.paypal.com/donate/?hosted_button_id=ABC123',patreon:'https://www.patreon.com/c/miestudio',kofi:'https://ko-fi.com/miestudio',bizum:'00329'}),{
    errors:{},values:{coffee:'https://buymeacoffee.com/miestudio',paypal:'https://www.paypal.com/donate?hosted_button_id=ABC123',patreon:'https://www.patreon.com/c/miestudio',kofi:'https://ko-fi.com/miestudio',bizum:'00329'}
  });
  const result=parseSupport({paypal:'https://paypal.me.attacker.example/miestudio',patreon:'https://other.example@www.patreon.com/creator',bizum:'612345678',kofi:'javascript:alert(1)'});
  assert.deepEqual(result.values,{}); assert.deepEqual(Object.keys(result.errors),['paypal','patreon','kofi','bizum']);
});

test('la contraseña y el origen del formulario protegen los enlaces publicados',async()=>{
  const {default:backend}=await worker;
  let stored='',writes=0;
  const env={APP_ORIGIN:origin,ADMIN_PASSWORD:password,DB:{prepare(){
    return{first:async()=>stored?{value:stored}:null,bind(value){return{run:async()=>{writes++;stored=value;}};}};
  }}};
  const get=(path,headers={})=>backend.fetch(new Request(address+path,{headers}),env);
  const post=(body,headers={})=>backend.fetch(new Request(address+'/admin/donaciones',{
    method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams(body)
  }),env);
  assert.equal((await get('/admin/donaciones')).status,401);
  const form=await get('/admin/donaciones',{Authorization:auth});
  assert.match(await form.text(),/Guardar enlaces/);
  assert.equal(form.headers.get('referrer-policy'),'same-origin');
  assert.equal((await post({paypal:'https://paypal.me/miestudio'},{Authorization:auth,Origin:'https://other.example'})).status,403);
  assert.equal((await post({bizum:'612345678'},{Authorization:auth,Origin:address})).status,422);
  assert.equal(writes,0);
  const saved=await post({coffee:'https://buymeacoffee.com/miestudio',bizum:'00329'},{Authorization:auth,Origin:address,'Sec-Fetch-Site':'same-origin'});
  assert.equal(saved.status,303);assert.equal(saved.headers.get('location'),'/admin/donaciones?guardado=1');
  assert.equal((await get('/support',{Origin:'https://other.example'})).status,403);
  const listed=await get('/support',{Origin:origin});
  assert.deepEqual(await listed.json(),{coffee:'https://buymeacoffee.com/miestudio',bizum:'00329'});
  assert.equal((await post({},{Authorization:auth,Origin:address})).status,303);
  assert.deepEqual(await (await get('/support',{Origin:origin})).json(),{});
});
