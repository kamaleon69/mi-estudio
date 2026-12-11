const test=require('node:test'), assert=require('node:assert/strict');
const backend=import('../estadisticas/worker.mjs');
const address='https://worker.example';
const password='OnlyTest-12345';
function fixture(worker){
  const buckets=new Map();
  const env={ADMIN_PASSWORD:password,ADMIN_SESSION_SECRET:'test-session-secret-has-at-least-32-characters',DB:{prepare(sql){
    assert.match(sql,/ON CONFLICT\(bucket\) DO UPDATE/);
    return{bind(bucket){return{async first(){
      const attempts=(buckets.get(bucket)||0)+1;
      if(attempts>5)return null;
      buckets.set(bucket,attempts);
      return {attempts};
    }};}};
  }}};
  const get=(path,headers={})=>worker.fetch(new Request(address+path,{headers}),env);
  const post=(path,code,headers={})=>worker.fetch(new Request(address+path,{
    method:'POST',headers:{Origin:address,'CF-Connecting-IP':'203.0.113.1',...headers},body:new URLSearchParams({code})
  }),env);
  return {env,get,post,buckets};
}

test('la página de acceso rechaza otros orígenes, códigos distintos y cookies manipuladas',async()=>{
  const {default:worker}=await backend;
  const {get,post,env}=fixture(worker);
  const page=await get('/admin/login');
  const html=await page.text();
  assert.equal(page.status,200);
  assert.match(html,/type="password"/);
  assert.ok(!html.includes(password));
  assert.equal((await post('/admin/login',password,{Origin:'https://other.example'})).status,403);
  assert.equal((await post('/admin/login',password.toLowerCase())).status,401);
  const login=await post('/admin/login',password);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal(login.status,303);
  assert.equal((await get('/admin/login',{Cookie:cookie})).headers.get('location'),'/admin');
  const changed=cookie.slice(0,-1)+(cookie.endsWith('0')?'1':'0');
  assert.equal((await get('/admin',{Cookie:changed})).headers.get('location'),'/admin/login');
  assert.equal((await get('/admin',{Cookie:cookie.replace(/=\d+\./,'=0.')})).headers.get('location'),'/admin/login');
  assert.equal((await get('/admin/logout',{Cookie:cookie})).status,405);
  assert.match((await post('/admin/logout','',{Cookie:cookie})).headers.get('set-cookie'),/Max-Age=0/);
  env.ADMIN_PASSWORD='Replacement-456';
  assert.equal((await get('/admin',{Cookie:cookie})).headers.get('location'),'/admin/login');
  delete env.ADMIN_SESSION_SECRET;
  assert.equal((await get('/admin/login')).status,503);
});

test('limita los intentos de acceso por red sin guardar la IP',async()=>{
  const {default:worker}=await backend;
  const {post,buckets}=fixture(worker);
  for(let i=0;i<5;i++)assert.equal((await post('/admin/login','incorrecto')).status,401);
  assert.equal((await post('/admin/login',password,{'CF-Connecting-IP':'203.0.113.99'})).status,429);
  assert.match(buckets.keys().next().value,/^[a-f0-9]{64}$/);
  assert.equal((await post('/admin/login',password,{'CF-Connecting-IP':'198.51.100.1'})).status,303);
});
