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
  scope.MiEstudioBrowser={detect,profiles};
  if(typeof module!=='undefined'&&module.exports)module.exports=scope.MiEstudioBrowser;
})(globalThis);
