(async()=>{
  const card=document.getElementById('trafficConsent');
  const input=document.getElementById('trafficOptIn');
  if(!card||!input||navigator.globalPrivacyControl||navigator.doNotTrack==='1')return;
  let service;
  try{
    const response=await fetch('analytics-config.json',{cache:'no-store'});
    service=new URL((await response.json()).serviceUrl);
    if(service.protocol!=='https:'||service.username||service.password||service.pathname!=='/'||service.search||service.hash)return;
  }catch{return;}
  card.hidden=false;
  const key='me_trafficOptIn';
  try{input.checked=localStorage.getItem(key)==='yes';}catch{return;}
  let sent=false;
  function record(){
    if(sent||!input.checked||document.hidden)return;
    sent=true;
    fetch(new URL('/visit',service),{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true}).catch(()=>{});
  }
  input.onchange=()=>{
    try{localStorage.setItem(key,input.checked?'yes':'no');}catch{input.checked=false;return;}
    record();
  };
  document.addEventListener('visibilitychange',record);
  record();
})();
