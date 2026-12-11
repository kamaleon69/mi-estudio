import {adminReady,allowLoginAttempt,beginSession,checkCode,expireSession,hasSession,loginPeriod,validPostOrigin} from "./admin-auth.mjs";
import {parseSupport,savedSupport,supportHtml} from "./support.mjs";
const text = new TextEncoder();
const dayUTC=(date=new Date())=>date.toISOString().slice(0,10);
const cutoff=days=>dayUTC(new Date(Date.now()-days*86400000));
const headers={
  'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
const adminHtmlHeaders={...headers,'Referrer-Policy':'same-origin','Content-Type':'text/html;charset=utf-8'};
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');

export function networkAddress(value){
  const input=String(value||'').trim().toLowerCase();
  const ipv4=input.replace(/^::ffff:/,'');
  if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ipv4)){
    const octets=ipv4.split('.').map(Number);
    if(octets.every(n=>n<256))return {ip:octets.join('.'),network:octets.slice(0,3).join('.')+'.0/24'};
  }
  if(!/^[a-f\d:]+$/.test(input)||!input.includes(':'))return null;
  const halves=input.split('::');
  if(halves.length>2)return null;
  const left=halves[0]?halves[0].split(':'):[], right=halves[1]?halves[1].split(':'):[];
  if([...left,...right].some(group=>!/^[a-f\d]{1,4}$/.test(group)))return null;
  const missing=8-left.length-right.length;
  if(halves.length===2?missing<1:missing!==0)return null;
  const words=[...left,...Array.from({length:missing},()=> '0'),...right].map(group=>parseInt(group,16).toString(16));
  return {ip:words.join(':'),network:words.slice(0,3).join(':')+'::/48'};
}
async function visitorId(secret,day,ip){
  const key=await crypto.subtle.importKey('raw',text.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,text.encode(day+'|'+ip)));
}
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function table(caption,columns,rows){
  const head=columns.map(label=>'<th scope="col">'+escape(label)+'</th>').join('');
  const body=rows.map(cells=>'<tr>'+cells.map(value=>'<td>'+escape(value)+'</td>').join('')+'</tr>').join('');
  return '<table><caption>'+escape(caption)+'</caption><thead><tr>'+head+'</tr></thead><tbody>'+
    (body||'<tr><td colspan="'+columns.length+'">Todavía no hay datos</td></tr>')+'</tbody></table>';
}
function frame({title,body,support=false,notice='',sample=false,login=false}){
  const current=support?' aria-current="page"':'';
  const stats=support?'':' aria-current="page"';
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escape(title)} · Mi Estudio</title>
    <style>
      :root{color-scheme:light;--surface:#fff;--line:#dbe4ed;--ink:#17243a;--muted:#536379;--accent:#15554a}
      *{box-sizing:border-box}body{margin:0;background:#f3f6fa;color:var(--ink);font:16px/1.5 system-ui,sans-serif}
      header{background:#17334b;color:white;padding:22px max(calc((100vw - 1060px) / 2),24px);display:flex;justify-content:space-between;align-items:center;gap:14px}
      header strong{font-size:21px}header span{font-size:14px;color:#dbe6ef}main{max-width:1090px;margin:auto;padding:28px 24px 48px}
      nav{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:26px}nav form{margin-left:auto}nav a{border:1px solid var(--line);border-radius:8px;padding:8px 14px;text-decoration:none;color:var(--ink);background:white}
      nav a[aria-current]{background:#e2f1e9;color:#134e43;border-color:#94baab;font-weight:650}h1{font-size:32px;line-height:1.13;margin:0 0 8px;letter-spacing:-.03em}
      .muted{color:var(--muted)}.card,.donation-form{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:20px;margin-top:18px}
      .login{max-width:390px}.login button{margin-top:16px}.summary{font-size:27px;font-weight:700;margin:0}.field-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:15px 20px}
      label{display:block;font-weight:650;margin-bottom:5px}input{width:100%;height:43px;border:1px solid #aebccd;border-radius:7px;padding:8px 10px;font:inherit;color:var(--ink);background:white}
      input[aria-invalid]{border-color:#b42318}.hint{margin:14px 0}.notice{background:#e1f3ea;color:#154f41;padding:10px 12px;border-radius:8px;margin:16px 0}
      button{border:0;border-radius:8px;background:var(--accent);color:white;font:inherit;font-weight:650;padding:10px 16px;cursor:pointer}.error{color:#a62319}
      table{width:100%;border-collapse:collapse;text-align:left}caption{font-weight:700;text-align:left;margin-bottom:8px}td,th{border-bottom:1px solid var(--line);padding:8px;overflow-wrap:anywhere}
      th{font-size:14px;color:var(--muted)}p{margin:8px 0}.sample{font-size:14px;background:#fff2cd;padding:8px 12px;border-radius:8px;margin-bottom:16px}
    </style>
    <header><strong>Mi Estudio</strong><span>Centro de administración</span></header>
    <main>
     ${sample?'<p class="sample">Vista de ejemplo · datos ficticios</p>':''}
     ${login?'':`<nav aria-label="Administración"><a href="/admin"${stats}>Estadísticas</a><a href="/admin/donaciones"${current}>Donaciones</a>${sample?'':'<form method="post" action="/admin/logout"><button type="submit">Cerrar sesión</button></form>'}</nav>`}
     <h1>${escape(title)}</h1>${notice?'<p class="notice" role="status">'+escape(notice)+'</p>':''}${body}
    </main></html>`;
}
export function statisticsPage(days,networks,{sample=false}={}){
  const visits=days.reduce((sum,row)=>sum+row.visits,0);
  return frame({title:'Estadísticas',sample,body:'<p class="muted">Solo se cuentan los accesos que aceptan compartir estadísticas. Las conexiones son una estimación diaria.</p>'+
    '<div class="card"><p class="summary">'+escape(visits)+'</p><p>Visitas registradas en 30 días</p></div>'+
    '<div class="card">'+table('Actividad diaria',['Día (UTC)','Visitas','Conexiones distintas'],days.map(row=>[row.day,row.visits,row.visitors]))+'</div>'+
    '<div class="card">'+table('Redes truncadas de los últimos 7 días',['Red','Visitas'],networks.map(row=>[row.network,row.visits]))+'</div>'});
}
export function donationsPage(values,{errors={},saved=false,sample=false}={}){
  return frame({title:'Donaciones',support:true,sample,notice:saved?'Enlaces guardados. La página Apoyar ya ofrece los métodos configurados.':'',
    body:'<p class="muted">Añade los enlaces de las plataformas en las que recibes apoyo.</p>'+supportHtml(escape,values,errors)});
}
async function dashboard(env){
  const [daily,networks]=await env.DB.batch([
    env.DB.prepare('SELECT day, SUM(visits) AS visits, COUNT(*) AS visitors FROM traffic WHERE day >= ? GROUP BY day ORDER BY day DESC').bind(cutoff(29)),
    env.DB.prepare('SELECT network, SUM(visits) AS visits FROM traffic WHERE day >= ? GROUP BY network ORDER BY visits DESC LIMIT 20').bind(cutoff(6))
  ]);
  return statisticsPage(daily.results||[],networks.results||[]);
}
async function saveDonations(request,url,db){
  if(!validPostOrigin(request,url))
    return new Response('Origen no válido',{status:403,headers});
  if(!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')||
    Number(request.headers.get('Content-Length')||0)>4096)
    return new Response('Formulario no válido',{status:400,headers});
  const body=await request.text();
  if(body.length>4096)return new Response('Formulario demasiado largo',{status:413,headers});
  const params=new URLSearchParams(body);
  const stored=parseSupport(Object.fromEntries(params));
  if(Object.keys(stored.errors).length){
    return new Response(donationsPage(Object.fromEntries(params),{errors:stored.errors}),{status:422,headers:adminHtmlHeaders});
  }
  await db.prepare("INSERT INTO site_settings (key,value) VALUES ('donations',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(JSON.stringify(stored.values)).run();
  return new Response(null,{status:303,headers:{...headers,Location:'/admin/donaciones?guardado=1'}});
}
function redirect(location,session){
  const responseHeaders={...headers,Location:location};
  if(session)responseHeaders['Set-Cookie']=session;
  return new Response(null,{status:303,headers:responseHeaders});
}
function loginPage(error='',status=200){
  const feedback=error?'<p class="error" role="alert">'+escape(error)+'</p>':'';
  const body='<form class="card login" method="post" action="/admin/login">'+feedback+
    '<label for="code">Código de administrador</label><input id="code" name="code" type="password" autocomplete="current-password" maxlength="128" required>'+
    '<button type="submit">Entrar</button></form>';
  return new Response(frame({title:'Acceso de administrador',body,login:true}),{status,headers:adminHtmlHeaders});
}
async function loginRequest(request,url,env){
  if(request.method==='GET')return await hasSession(request,env)?redirect('/admin'):loginPage();
  if(request.method!=='POST')return new Response(null,{status:405,headers});
  if(!validPostOrigin(request,url))return new Response('Origen no válido',{status:403,headers});
  if(!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')||
    Number(request.headers.get('Content-Length')||0)>1024)
    return loginPage('Formulario no válido.',400);
  const body=await request.text();
  if(body.length>1024)return loginPage('Formulario demasiado largo.',413);
  const code=new URLSearchParams(body).get('code')||'';
  if(!code||code.length>128)return loginPage('Introduce un código válido.',400);
  const network=networkAddress(request.headers.get('CF-Connecting-IP'))?.network||'unknown';
  if(!await allowLoginAttempt(env,network))return loginPage('Demasiados intentos. Vuelve a probar en 15 minutos.',429);
  if(!await checkCode(code,env.ADMIN_PASSWORD))return loginPage('El código es incorrecto.',401);
  return redirect('/admin',await beginSession(env));
}
async function serve(request,env){
  const url=new URL(request.url);
  if(!env.DB)return new Response('Servicio pendiente de configurar',{status:503,headers});
  if(url.pathname==='/support'&&request.method==='GET'){
    const origin=request.headers.get('Origin');
    if(origin!==env.APP_ORIGIN)return new Response(null,{status:403,headers});
    return Response.json(await savedSupport(env.DB),{headers:{...headers,'Access-Control-Allow-Origin':origin,Vary:'Origin'}});
  }
  const admin=['/admin','/admin/donaciones','/admin/login','/admin/logout'].includes(url.pathname);
  if(admin){
    if(!adminReady(env))return new Response('Panel pendiente de configurar',{status:503,headers});
    if(url.pathname==='/admin/login')return loginRequest(request,url,env);
    if(url.pathname==='/admin/logout'){
      if(request.method!=='POST')return new Response(null,{status:405,headers});
      if(!validPostOrigin(request,url))return new Response('Origen no válido',{status:403,headers});
      return redirect('/admin/login',expireSession());
    }
    if(!await hasSession(request,env))return request.method==='GET'?redirect('/admin/login'):new Response('Acceso privado',{status:401,headers});
    const donation=url.pathname==='/admin/donaciones';
    if(donation&&request.method==='POST')return saveDonations(request,url,env.DB);
    if(request.method!=='GET')return new Response(null,{status:405,headers});
    const page=donation?donationsPage(await savedSupport(env.DB),{saved:url.searchParams.get('guardado')==='1'}):await dashboard(env);
    return new Response(page,{headers:adminHtmlHeaders});
  }
  if(url.pathname!=='/visit'||!['POST','OPTIONS'].includes(request.method))return new Response(null,{status:404,headers});
  if(request.headers.get('Origin')!==env.APP_ORIGIN)return new Response(null,{status:403,headers});
  const cors={...headers,'Access-Control-Allow-Origin':env.APP_ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS',Vary:'Origin'};
  if(request.method==='OPTIONS'||request.headers.get('Sec-GPC')==='1'||request.headers.get('DNT')==='1')
    return new Response(null,{status:204,headers:cors});
  if(typeof env.VISITOR_SECRET!=='string'||env.VISITOR_SECRET.length<32)return new Response(null,{status:503,headers:cors});
  const address=networkAddress(request.headers.get('CF-Connecting-IP'));
  if(address){
    const day=dayUTC(), visitor=await visitorId(env.VISITOR_SECRET,day,address.ip);
    await env.DB.prepare('INSERT INTO traffic (day,visitor,network,visits) VALUES (?,?,?,1) ON CONFLICT(day,visitor) DO UPDATE SET visits=visits+1').bind(day,visitor,address.network).run();
  }
  return new Response(null,{status:204,headers:cors});
}
export default {
  async fetch(request,env){
    try{return await serve(request,env);}catch{return new Response('No disponible',{status:503,headers});}
  },
  scheduled(_event,env,ctx){
    if(env.DB)ctx.waitUntil(env.DB.batch([
      env.DB.prepare('DELETE FROM traffic WHERE day < ?').bind(cutoff(29)),
      env.DB.prepare('DELETE FROM admin_login_attempts WHERE period < ?').bind(loginPeriod()-1)
    ]));
  }
};
