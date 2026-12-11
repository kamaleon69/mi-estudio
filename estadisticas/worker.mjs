const text = new TextEncoder();
const dayUTC=(date=new Date())=>date.toISOString().slice(0,10);
const cutoff=days=>dayUTC(new Date(Date.now()-days*86400000));
const headers={
  'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
};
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
async function adminAuthorized(request,secret){
  const credential=request.headers.get('authorization')||'';
  if(!credential.startsWith('Basic ')||credential.length>600)return false;
  let supplied;
  try{supplied=atob(credential.slice(6));}catch{return false;}
  const [a,b]=await Promise.all([supplied,'admin:'+secret].map(value=>crypto.subtle.digest('SHA-256',text.encode(value))));
  const left=new Uint8Array(a), right=new Uint8Array(b);
  return left.reduce((diff,byte,i)=>diff|(byte^right[i]),0)===0;
}
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function table(caption,columns,rows){
  const head=columns.map(label=>'<th scope="col">'+escape(label)+'</th>').join('');
  const body=rows.map(cells=>'<tr>'+cells.map(value=>'<td>'+escape(value)+'</td>').join('')+'</tr>').join('');
  return '<table><caption>'+escape(caption)+'</caption><thead><tr>'+head+'</tr></thead><tbody>'+
    (body||'<tr><td colspan="'+columns.length+'">Todavía no hay datos</td></tr>')+'</tbody></table>';
}
async function dashboard(env){
  const [daily,networks]=await env.DB.batch([
    env.DB.prepare('SELECT day, SUM(visits) AS visits, COUNT(*) AS visitors FROM traffic WHERE day >= ? GROUP BY day ORDER BY day DESC').bind(cutoff(29)),
    env.DB.prepare('SELECT network, SUM(visits) AS visits FROM traffic WHERE day >= ? GROUP BY network ORDER BY visits DESC LIMIT 20').bind(cutoff(6))
  ]);
  const days=daily.results||[], sums=days.reduce((acc,row)=>({visits:acc.visits+row.visits,visitors:acc.visitors+row.visitors}),{visits:0,visitors:0});
  return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Estadísticas de Mi Estudio</title>'+
    '<style>body{max-width:760px;margin:auto;padding:20px;font:16px/1.6 system-ui;color-scheme:light dark}table{width:100%;margin:24px 0;border-collapse:collapse;text-align:left}caption{font-weight:bold;text-align:left}td,th{border-bottom:1px solid #8887;padding:8px;overflow-wrap:anywhere}</style>'+
    '<h1>Estadísticas de Mi Estudio</h1><p>'+escape(sums.visits)+' visitas registradas en 30 días. Solo se cuentan los accesos que aceptan compartir estadísticas.</p>'+
    '<p>La columna de conexiones es una estimación diaria. Una IP compartida puede representar a varias personas. Horas y días en UTC.</p>'+
    table('Actividad de los últimos 30 días',['Día','Visitas','Conexiones distintas'],days.map(row=>[row.day,row.visits,row.visitors]))+
    table('Redes truncadas de los últimos 7 días',['Red','Visitas'],(networks.results||[]).map(row=>[row.network,row.visits]));
}
async function serve(request,env){
  const url=new URL(request.url);
  if(!env.DB||typeof env.VISITOR_SECRET!=='string'||env.VISITOR_SECRET.length<32||typeof env.ADMIN_PASSWORD!=='string'||env.ADMIN_PASSWORD.length<24)
    return new Response('Servicio pendiente de configurar',{status:503,headers});
  if(request.method==='GET'&&url.pathname==='/admin'){
    if(!await adminAuthorized(request,env.ADMIN_PASSWORD)){
      return new Response('Acceso privado',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="Mi Estudio", charset="UTF-8"'}});
    }
    return new Response(await dashboard(env),{headers:{...headers,'Content-Type':'text/html;charset=utf-8'}});
  }
  if(url.pathname!=='/visit'||!['POST','OPTIONS'].includes(request.method))return new Response(null,{status:404,headers});
  if(request.headers.get('Origin')!==env.APP_ORIGIN)return new Response(null,{status:403,headers});
  const cors={...headers,'Access-Control-Allow-Origin':env.APP_ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS',Vary:'Origin'};
  if(request.method==='OPTIONS'||request.headers.get('Sec-GPC')==='1'||request.headers.get('DNT')==='1')
    return new Response(null,{status:204,headers:cors});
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
    if(env.DB)ctx.waitUntil(env.DB.prepare('DELETE FROM traffic WHERE day < ?').bind(cutoff(29)).run());
  }
};
