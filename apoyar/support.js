import {parseSupport,providers} from '../estadisticas/support.mjs';

const list=document.getElementById('methods');
const status=document.getElementById('supportStatus');
async function load(){
  const cfg=await fetch('../analytics-config.json',{cache:'no-store'});
  if(!cfg.ok)return {};
  const endpoint=(await cfg.json()).serviceUrl;
  if(!endpoint)return {};
  const url=new URL(endpoint);
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return {};
  const result=await fetch(new URL('/support',url),{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  return result.ok?parseSupport(await result.json()).values:{};
}
try{
  const values=await load();
  for(const [key,value] of Object.entries(values)){
    const row=document.createElement('li');
    if(key==='bizum'){
      const label=document.createElement('p'),help=document.createElement('small');
      label.textContent='Bizum · '+value;
      help.textContent='Abre la app de tu banco y usa este código en Donar a una ONG.';
      label.append(help);row.append(label);
    }else{
      const link=document.createElement('a');
      link.textContent=providers[key].name+' ↗';
      link.href=value;link.rel='noopener noreferrer';link.target='_blank';
      row.append(link);
    }
    list.append(row);
  }
  status.textContent=list.children.length?'Elige una opción para continuar en la plataforma de pago.':'Las opciones de apoyo se publicarán aquí cuando estén configuradas.';
}catch{
  status.textContent='Ahora mismo no se pueden consultar las opciones de apoyo. Vuelve a intentarlo más tarde.';
}
