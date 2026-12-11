((scope)=>{
  const holdTime=5000;
  function bindLogo(logo,{pending,admin,clock=scope,document=scope.document}){
    let press=null, timer=null, blockPointerClick=false;
    const cancel=()=>{
      if(timer!==null)clock.clearTimeout(timer);
      timer=null;
      press=null;
    };
    const start=event=>{
      cancel();
      press=event;
      timer=clock.setTimeout(()=>{
        blockPointerClick=true;
        cancel();
        admin();
      },holdTime);
    };
    logo.addEventListener('pointerdown',event=>{
      if(event.button!==0||event.isPrimary===false)return;
      blockPointerClick=false;
      start({id:event.pointerId,x:event.clientX,y:event.clientY});
    });
    logo.addEventListener('pointermove',event=>{
      if(press?.id===event.pointerId&&Math.hypot(event.clientX-press.x,event.clientY-press.y)>14)cancel();
    });
    for(const name of ['pointerup','pointercancel','pointerleave','lostpointercapture']){
      logo.addEventListener(name,event=>{if(press?.id===event.pointerId)cancel();});
    }
    const activation=key=>key===' '||key==='Enter';
    logo.addEventListener('keydown',event=>{
      if(!activation(event.key))return;
      event.preventDefault();
      if(!event.repeat){blockPointerClick=false;start({key:event.key});}
    });
    logo.addEventListener('keyup',event=>{
      if(!activation(event.key))return;
      event.preventDefault();
      if(press?.key!==event.key)return;
      cancel();
      pending();
    });
    logo.addEventListener('contextmenu',event=>event.preventDefault());
    logo.addEventListener('click',event=>{
      if(blockPointerClick){
        blockPointerClick=false;
        event.preventDefault();
        return;
      }
      pending();
    });
    logo.addEventListener('blur',cancel);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  }
  scope.MiEstudioLogo={bindLogo};
  if(typeof module!=='undefined'&&module.exports)module.exports=scope.MiEstudioLogo;
})(globalThis);
