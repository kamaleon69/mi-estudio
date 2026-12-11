const paypalHosts=['paypal.com','www.paypal.com','paypal.me','www.paypal.me'];
export const providers=Object.freeze({
  coffee:{name:'Buy Me a Coffee',placeholder:'https://buymeacoffee.com/tuusuario',hosts:['buymeacoffee.com','www.buymeacoffee.com']},
  paypal:{name:'PayPal',placeholder:'https://paypal.me/tuusuario',hosts:paypalHosts},
  patreon:{name:'Patreon',placeholder:'https://www.patreon.com/tuusuario',hosts:['patreon.com','www.patreon.com']},
  kofi:{name:'Ko-fi',placeholder:'https://ko-fi.com/tuusuario',hosts:['ko-fi.com','www.ko-fi.com']},
  bizum:{name:'Bizum',placeholder:'Código de 5 cifras para entidades sociales'}
});

function validLink(value, hosts){
  let url;
  try{url=new URL(value);}catch{return '';}
  if(url.protocol!=='https:'||url.port||url.username||url.password||!hosts.includes(url.hostname))return '';
  const slug='[a-zA-Z0-9._-]+';
  if(url.hostname==='paypal.com'||url.hostname==='www.paypal.com'){
    const button=url.searchParams.get('hosted_button_id')||'';
    const fund=url.searchParams.get('campaign_id')||'';
    if(/^\/donate\/?$/.test(url.pathname)&&/^[A-Z0-9_-]+$/i.test(button))return url.origin+'/donate?hosted_button_id='+button;
    if(/^\/fundraiser\/charity\/\d+\/?$/.test(url.pathname))return url.origin+url.pathname;
    if(/^\/donate\/?$/.test(url.pathname)&&/^[A-Z0-9_-]+$/i.test(fund))return url.origin+'/donate?campaign_id='+fund;
    return '';
  }
  const route=hosts.includes('patreon.com')?'(?:c/|user/)?':'';
  if(!new RegExp('^/'+route+slug+'/?$').test(url.pathname))return '';
  if(hosts.includes('patreon.com')&&/^\/user\/?$/.test(url.pathname)){
    const id=url.searchParams.get('u')||'';
    return /^\d+$/.test(id)?url.origin+'/user?u='+id:'';
  }
  return url.origin+url.pathname;
}

export function parseSupport(input){
  const values={}, errors={};
  for(const [key,provider] of Object.entries(providers)){
    const value=typeof input[key]==='string'?input[key].trim():'';
    if(!value)continue;
    const valid=key==='bizum'?(/^\d{5}$/.test(value)?value:''):(value.length<=280?validLink(value,provider.hosts):'');
    if(!valid){errors[key]=key==='bizum'?'Introduce el código de donaciones de 5 cifras.':'Introduce un enlace público válido de '+provider.name+'.';continue;}
    values[key]=valid;
  }
  return {values,errors};
}

export async function savedSupport(db){
  const row=await db.prepare("SELECT value FROM site_settings WHERE key = 'donations'").first();
  return row?parseSupport(JSON.parse(row.value)).values:{};
}

export function supportHtml(escape,values,errors={}){
  return '<form method="post" action="/admin/donaciones" class="donation-form"><div class="field-grid">'+
    Object.entries(providers).map(([key,provider])=>{
      const invalid=errors[key]?' aria-invalid="true" aria-describedby="error-'+key+'"':'';
      const error=errors[key]?'<small class="error" id="error-'+key+'">'+escape(errors[key])+'</small>':'';
      const kind=key==='bizum'?'type="text" inputmode="numeric" maxlength="5" pattern="[0-9]{5}"':'type="url" inputmode="url" maxlength="280"';
      return '<div class="field"><label for="'+key+'">'+provider.name+'</label><input id="'+key+'" name="'+key+'" '+kind+' placeholder="'+escape(provider.placeholder)+'" value="'+escape(values[key]||'')+'" autocomplete="off"'+invalid+'>'+error+'</div>';
    }).join('')+'</div><p class="muted hint">Los datos se muestran en la página Apoyar. Puedes dejar vacío cualquier campo. Para Bizum, usa el código de una entidad social.</p>'+
    '<button type="submit">Guardar enlaces</button></form>';
}
