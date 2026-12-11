const test=require('node:test'),assert=require('node:assert/strict');
const {bindLogo}=require('../logo-navigation.js');
function fixture(){
  const handlers=new Map(), calls=[];
  let callback;
  const logo={addEventListener:(name,fn)=>handlers.set(name,fn)};
  const clock={setTimeout(fn,delay){assert.equal(delay,5000);callback=fn;return 0;},clearTimeout(){callback=null;}};
  bindLogo(logo,{clock,document:{addEventListener(){}},pending:()=>calls.push('pending'),admin:()=>calls.push('admin')});
  const event=(name,props={})=>handlers.get(name)({button:0,pointerId:1,clientX:0,clientY:0,preventDefault(){},...props});
  return {event,calls,hold:()=>callback?.()};
}
test('un toque abre Pendientes y una pulsación de cinco segundos abre el acceso una sola vez',()=>{
  const {event,calls,hold}=fixture();
  event('pointerdown');event('pointerup');hold();event('click');
  event('pointerdown');hold();event('pointerup');event('click');
  assert.deepEqual(calls,['pending','admin']);
});
test('cancela el gesto al arrastrar y admite la misma duración con el teclado',()=>{
  const {event,calls,hold}=fixture();
  event('pointerdown');event('pointermove',{clientX:20});hold();
  event('keydown',{key:'Enter'});event('keyup',{key:'Enter'});
  event('keydown',{key:' '});event('keydown',{key:' ',repeat:true});hold();event('keyup',{key:' '});
  assert.deepEqual(calls,['pending','admin']);
});
test('una pulsación táctil de cinco segundos abre el acceso aunque se cancele el puntero',()=>{
  const {event,calls,hold}=fixture();
  const touch={identifier:1,clientX:12,clientY:20};
  const point={touches:[touch],changedTouches:[touch]};
  event('pointerdown');event('touchstart',point);event('pointercancel');hold();
  event('touchend',point);event('click');
  event('touchstart',point);event('touchmove',{changedTouches:[{...touch,clientY:55}]});hold();
  event('touchstart',point);event('touchend',point);hold();event('click');
  assert.deepEqual(calls,['admin','pending']);
});
