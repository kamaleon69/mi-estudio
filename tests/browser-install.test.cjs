const test=require('node:test'),assert=require('node:assert/strict');
const {detect}=require('../browser-install.js');
test('cada navegador recibe su paquete y su gestor de extensiones',()=>{
 const examples=[
  ['Mozilla/5.0 Chrome/140.0','chrome','chrome://extensions',false],
  ['Mozilla/5.0 Chrome/140.0 Edg/140.0','edge','edge://extensions',false],
  ['Mozilla/5.0 Chrome/140.0 OPR/120.0','opera','opera:extensions',false],
  ['Mozilla/5.0 Firefox/140.0','firefox','about:debugging#/runtime/this-firefox',true],
  ['Mozilla/5.0 Firefox/142.0 Zen/1.0','zen','about:debugging#/runtime/this-firefox',true]
 ];
 for(const [ua,id,page,temporary] of examples){
  const found=detect(ua);
  assert.equal(found.id,id);assert.equal(found.page,page);
  assert.equal(found.zip,temporary?'mi-estudio-extension-firefox.zip':'mi-estudio-extension.zip');
 }
 assert.equal(detect('Mozilla/5.0 iPhone FxiOS/142.0').mobile,true);
 assert.equal(detect('Mozilla/5.0 Safari/605.1.15').zip,'');
});
test('el paquete de Firefox apunta a un manifiesto de actualizaciones con el mismo identificador',()=>{
 const manifest=require('../extension-firefox/manifest.json'), metadata=require('../firefox-updates.json');
 const gecko=manifest.browser_specific_settings.gecko;
 assert.match(gecko.update_url,/^https:\/\/kamaleon69\.github\.io\/mi-estudio\/firefox-updates\.json$/);
 assert.ok(Array.isArray(metadata.addons[gecko.id].updates));
});
test('la instalación permanente ofrece la última versión firmada del canal oficial',()=>{
  const {firefoxRelease}=require('../browser-install.js');
  const id='mi-estudio-sync@kamaleon69.github.io';
  const build=version=>({version,update_hash:'sha256:'+'1'.repeat(64),update_link:'https://github.com/kamaleon69/mi-estudio/releases/download/firefox-v'+version+'/mi-estudio-'+version+'.xpi'});
  const feed={addons:{[id]:{updates:[build('2.4.2'),{...build('5.0.0'),update_link:'https://unknown.example/mi-estudio.xpi'},build('2.4.10'),{...build('2.9.9'),update_hash:'sha1:123'}]}}};
  assert.deepEqual(firefoxRelease(feed),{version:'2.4.10',url:build('2.4.10').update_link});
  assert.equal(firefoxRelease({addons:{[id]:{updates:[]}}}),null);
});
