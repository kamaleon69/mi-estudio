(async()=>{
  const status=document.getElementById('status');
  try{
    const response=await fetch('../../analytics-config.json',{cache:'no-store'});
    if(!response.ok)throw new Error();
    const config=await response.json();
    if(config.serviceUrl){
      const worker=new URL(config.serviceUrl);
      if(worker.protocol==='https:'&&worker.pathname==='/'&&!worker.search&&!worker.hash&&!worker.username&&!worker.password){
        location.replace(new URL('/admin/login',worker).href);
        return;
      }
    }
    status.textContent='El centro de administración está pendiente de conectar con su servidor.';
  }catch{
    status.textContent='Ahora mismo no se puede abrir el acceso privado.';
  }
})();
