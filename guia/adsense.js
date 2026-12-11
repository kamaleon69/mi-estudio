(() => {
  const ad = document.querySelector('.publicAd');
  const unit = ad?.querySelector('.adsbygoogle');
  const publisher = document.querySelector('meta[name="google-adsense-account"]')?.content.trim();
  const host = document.querySelector('meta[name="mi-estudio-ads-host"]')?.content.trim().toLowerCase();
  if (!unit || !/^ca-pub-\d{16}$/.test(publisher || '') || !/^\d{5,20}$/.test(unit.dataset.adSlot || '')) return;
  if (location.protocol !== 'https:' || !host || location.hostname !== host || /(^|\.)github\.io$/.test(host)) return;
  if(document.hidden)return;

  let started=false,observer;
  const start=()=>{
    if(started||document.hidden)return;
    started=true;observer?.disconnect();
    unit.dataset.adClient=publisher;
    const loader=document.createElement('script');
    loader.async=true;
    loader.crossOrigin='anonymous';
    loader.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+publisher;
    loader.onload=()=>{
      if(document.hidden){ad.hidden=true;return;}
      try{(window.adsbygoogle||=[]).push({});}
      catch{ad.hidden=true;}
    };
    loader.onerror=()=>{ad.hidden=true;};
    document.head.append(loader);
  };
  ad.hidden=false;
  if(typeof IntersectionObserver==='function'){
    observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting))start();
    },{threshold:.1});
    observer.observe(ad);
  }else start();
})();
