import {providers,parseSupport} from '../support-config.mjs';
export {parseSupport};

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
