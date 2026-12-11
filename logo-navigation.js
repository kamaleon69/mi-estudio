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
      start({kind:'pointer',id:event.pointerId,x:event.clientX,y:event.clientY});
    });
    logo.addEventListener('pointermove',event=>{
      if(press?.kind==='pointer'&&press.id===event.pointerId)cancelIfMoved(event);
    });
    for(const name of ['pointerup','pointercancel','pointerleave','lostpointercapture']){
      logo.addEventListener(name,event=>{if(press?.kind==='pointer'&&press.id===event.pointerId)cancel();});
    }
    function cancelIfMoved(point){
      if(Math.hypot(point.clientX-press.x,point.clientY-press.y)>14)cancel();
    }
    logo.addEventListener('touchstart',event=>{
      if(event.touches.length!==1){cancel();return;}
      const touch=event.changedTouches[0];
      if(!touch)return;
      blockPointerClick=false;
      start({kind:'touch',id:touch.identifier,x:touch.clientX,y:touch.clientY});
    },{passive:true});
    logo.addEventListener('touchmove',event=>{
      if(press?.kind!=='touch')return;
      const touch=Array.from(event.changedTouches).find(point=>point.identifier===press.id);
      if(touch)cancelIfMoved(touch);
    },{passive:true});
    for(const name of ['touchend','touchcancel']){
      logo.addEventListener(name,event=>{
        if(press?.kind==='touch'&&Array.from(event.changedTouches).some(point=>point.identifier===press.id))cancel();
      },{passive:true});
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
