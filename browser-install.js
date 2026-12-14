((scope)=>{
  const chromium='mi-estudio-extension.zip', gecko='mi-estudio-extension-firefox.zip';
  const profiles={
    chrome:{id:'chrome',name:'Chrome',page:'chrome://extensions',zip:chromium},
    edge:{id:'edge',name:'Edge',page:'edge://extensions',zip:chromium},
    opera:{id:'opera',name:'Opera',page:'opera:extensions',zip:chromium},
    firefox:{id:'firefox',name:'Firefox / Zen',page:'about:debugging#/runtime/this-firefox',zip:gecko,temporary:true},
    zen:{id:'zen',name:'Zen',page:'about:debugging#/runtime/this-firefox',zip:gecko,temporary:true},
    other:{id:'other',name:'este navegador',page:'',zip:''}
  };
  function detect(userAgent=''){
    const ua=String(userAgent);
    const id=/\bZen\//i.test(ua)?'zen':/\b(?:Firefox|FxiOS)\//i.test(ua)?'firefox':
      /\b(?:Edg|EdgA|EdgiOS)\//i.test(ua)?'edge':/\b(?:OPR|Opera)\//i.test(ua)?'opera':
      /\b(?:Chrome|Chromium|CriOS)\//i.test(ua)?'chrome':'other';
    return {...profiles[id],mobile:/Android|iPhone|iPad|iPod/i.test(ua)};
  }
  function firefoxRelease(feed){
    const versions=feed?.addons?.['mi-estudio-sync@kamaleon69.github.io']?.updates;
    if(!Array.isArray(versions))return null;
    const valid=versions.filter(item=>{
      const version=item?.version;
      if(typeof version!=='string'||!/^\d+(?:\.\d+){1,3}$/.test(version)||!/^sha256:[a-f0-9]{64}$/.test(item.update_hash||''))return false;
      return item.update_link==='https://github.com/kamaleon69/mi-estudio/releases/download/firefox-v'+version+'/mi-estudio-'+version+'.xpi';
    });
    const item=valid.sort((a,b)=>b.version.localeCompare(a.version,undefined,{numeric:true}))[0];
    return item?{version:item.version,url:item.update_link}:null;
  }
  async function loadFirefoxRelease(path){
    try{
      const response=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(6000)});
      return response.ok?firefoxRelease(await response.json()):null;
    }catch{return null;}
  }
  scope.MiEstudioBrowser={detect,profiles,firefoxRelease,loadFirefoxRelease};
  if(typeof module!=='undefined'&&module.exports)module.exports=scope.MiEstudioBrowser;
})(globalThis);
