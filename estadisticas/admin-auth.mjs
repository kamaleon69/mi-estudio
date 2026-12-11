const encoder=new TextEncoder();
const duration=8*60*60;
const interval=15*60;
const cookieName='__Host-mi_estudio_admin';
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const seconds=()=>Math.floor(Date.now()/1000);
const hmacKey=(secret,usages)=>crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,usages);
const sessionKey=(env,usages)=>hmacKey(JSON.stringify([env.ADMIN_SESSION_SECRET,env.ADMIN_PASSWORD]),usages);
const cookie=(value,age)=>`${cookieName}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;

export const adminReady=env=>typeof env.ADMIN_PASSWORD==='string'&&env.ADMIN_PASSWORD.length>=12&&
  typeof env.ADMIN_SESSION_SECRET==='string'&&env.ADMIN_SESSION_SECRET.length>=32;
export const loginPeriod=()=>Math.floor(seconds()/interval);
export const expireSession=()=>cookie('',0);
export const validPostOrigin=(request,url)=>request.headers.get('Origin')===url.origin&&
  (!request.headers.has('Sec-Fetch-Site')||request.headers.get('Sec-Fetch-Site')==='same-origin');

export async function beginSession(env){
  const nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
  const payload=`${seconds()+duration}.${nonce}`;
  const key=await sessionKey(env,['sign']);
  const signature=hex(await crypto.subtle.sign('HMAC',key,encoder.encode(payload)));
  return cookie(`${payload}.${signature}`,duration);
}

export async function hasSession(request,env){
  const cookies=request.headers.get('Cookie')||'';
  const raw=cookies.split(';').map(value=>value.trim()).find(value=>value.startsWith(cookieName+'='));
  const token=raw?.slice(cookieName.length+1);
  if(!token||!/^\d{1,12}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(token))return false;
  const [expires,nonce,signature]=token.split('.');
  if(Number(expires)<=seconds())return false;
  const bytes=Uint8Array.from(signature.match(/../g),byte=>parseInt(byte,16));
  const key=await sessionKey(env,['verify']);
  return crypto.subtle.verify('HMAC',key,bytes,encoder.encode(`${expires}.${nonce}`));
}

export async function checkCode(supplied,expected){
  const [a,b]=await Promise.all([supplied,expected].map(value=>crypto.subtle.digest('SHA-256',encoder.encode(value))));
  const left=new Uint8Array(a),right=new Uint8Array(b);
  return left.reduce((diff,byte,index)=>diff|(byte^right[index]),0)===0;
}

export async function allowLoginAttempt(env,network){
  const period=loginPeriod();
  const key=await hmacKey(env.ADMIN_SESSION_SECRET,['sign']);
  const bucket=hex(await crypto.subtle.sign('HMAC',key,encoder.encode(`login:${period}:${network}`)));
  const row=await env.DB.prepare('INSERT INTO admin_login_attempts (bucket,period,attempts) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<5 RETURNING attempts')
    .bind(bucket,period).first();
  return Boolean(row);
}
