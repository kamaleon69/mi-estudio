(()=>{
  const byId=id=>document.getElementById(id);
  const detected=MiEstudioBrowser.detect(navigator.userAgent);
  const picker=byId('browser');
  if(detected.zip)picker.value=detected.id;
  const render=()=>{
    const profile=MiEstudioBrowser.profiles[picker.value];
    const temporary=profile.temporary===true;
    byId('chromium').hidden=byId('updateChromium').hidden=temporary;
    byId('gecko').hidden=byId('updateGecko').hidden=!temporary;
    if(!temporary){
      byId('chromiumZip').textContent='Descargar ZIP para '+profile.name;
      byId('browserPage').textContent=profile.page;
    }
    byId('copyStatus').textContent='';
  };
  picker.onchange=render;
  byId('copyPage').onclick=async()=>{
    const address=byId('browserPage').textContent;
    try{await navigator.clipboard.writeText(address);byId('copyStatus').textContent='Pega la dirección en una pestaña nueva.';}
    catch{byId('copyStatus').textContent='Copia la dirección que aparece arriba.';}
  };
  render();
})();
