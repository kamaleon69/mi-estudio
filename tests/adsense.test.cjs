const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../guia/adsense.js'),'utf8');
test('AdSense solo carga en la guía del dominio configurado con un identificador y bloque válidos',()=>{
 function run(hostname,host,publisher,hidden=false){
  const created=[],window={},unit={dataset:{adSlot:'1234567890'}},ad={hidden:true,querySelector:()=>unit};
  const meta={'.publicAd':ad,'meta[name="mi-estudio-ads-host"]':{content:host},'meta[name="google-adsense-account"]':{content:publisher}};
  const document={hidden,querySelector:key=>meta[key],createElement:()=>({}),head:{append:item=>created.push(item)}};
  vm.runInNewContext(code,{document,location:{hostname,protocol:'https:'},window});
  return {created,window,ad,unit};
 }
 const id='ca-pub-1234567890123456';
 assert.equal(run('guia.ejemplo.es','guia.ejemplo.es','').created.length,0);
 assert.equal(run('kamaleon69.github.io','kamaleon69.github.io',id).created.length,0);
 assert.equal(run('distinto.ejemplo.es','guia.ejemplo.es',id).created.length,0);
 assert.equal(run('guia.ejemplo.es','guia.ejemplo.es',id,true).created.length,0);
 const configured=run('guia.ejemplo.es','guia.ejemplo.es',id);
 assert.equal(configured.created.length,1);
 assert.equal(configured.created[0].src,'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+id);
 configured.created[0].onload();
 assert.equal(configured.window.adsbygoogle.length,1);
 assert.equal(configured.ad.hidden,false);
});
