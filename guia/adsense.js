(() => {
  const ad = document.querySelector('.publicAd');
  const unit = ad?.querySelector('.adsbygoogle');
  const publisher = document.querySelector('meta[name="google-adsense-account"]')?.content.trim();
  const host = document.querySelector('meta[name="mi-estudio-ads-host"]')?.content.trim().toLowerCase();
  if (!unit || !/^ca-pub-\d{16}$/.test(publisher || '') || !/^\d{5,20}$/.test(unit.dataset.adSlot || '')) return;
  if (location.protocol !== 'https:' || !host || location.hostname !== host || /(^|\.)github\.io$/.test(host)) return;

  unit.dataset.adClient = publisher;
  const loader = document.createElement('script');
  loader.async = true;
  loader.crossOrigin = 'anonymous';
  loader.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + publisher;
  loader.onload = () => {
    ad.hidden = false;
    try { (window.adsbygoogle ||= []).push({}); }
    catch { ad.hidden = true; }
  };
  document.head.append(loader);
})();
