const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../extension-chrome/electude-visual.js');
const Core = require('../extension-chrome/electude-core.js');
const viewport={width:1000,height:800}, hotspots=[{id:'H1',x:120,y:200},{id:'H2',x:350,y:500}];
test('un dibujo mantiene el orden solicitado, contrasta IDs y aprovecha las etiquetas de Electude',()=>{
 const points=[...hotspots,{id:'H3',x:440,y:600,label:'Válvula'}];
 const first=[{label:'Bobina',id:'H1'},{label:'Depósito',id:'H2'},{label:'Válvula',id:'H1'}];
 const second=[{label:'Dipòsit',id:'H1'},{label:'Bobina',id:'H1'},{label:'Depósito',id:'H1'}];
 const result=V.verifiedPoints(first,second,points,['Depósito','Válvula','Bobina']);
 assert.deepEqual(result.rejected,[1]);
 assert.deepEqual(result.mapped.map(p=>[p.number,p.target.id]),[[2,'H3'],[3,'H1']]);
});
test('el arrastre conserva el hueco asignado a cada pieza aunque salgan desordenadas',()=>{
  assert.equal(Core.dragQuestion("Arrossega i deixar anar els passos a la seqüència correcta"),true);
  assert.equal(Core.dragQuestion('Arrastra la imagen para girarla'),false);
  const pairs=V.dragPairs('ARRASTRE: Pieza B | 255,44,362,94 => 280,384,386,435\nARRASTRE: Pieza A | 134,44,241,94 => 280,453,386,504',{width:1920,height:1000});
  assert.deepEqual(pairs.map(pair=>[pair.label,pair.source.x,pair.target.y]),[['Pieza B',489.6,384],['Pieza A',257.28,453]]);
});
test('el arrastre excluye destinos repetidos, recuadros invertidos y coordenadas fuera de la captura',()=>{
  const result=V.dragPairs([
    'ARRASTRE: A | 100,100,180,160 => 220,500,310,550',
    'ARRASTRE: B | 200,100,280,160 => 221,500,310,550',
    'ARRASTRE: C | 300,100,280,160 => 220,560,310,610',
    'ARRASTRE: D | 300,100,380,160 => 220,630,1010,690',
    'ARRASTRE: E | 410,100,490,160 => 220,700,310,760'
  ].join('\n'),viewport);
  assert.deepEqual(result.map(pair=>pair.label),['E']);
});
test('el dibujo utiliza IDs reales y conserva el número de cada paso',()=>{
  const parsed=V.parsePoints('PUNTO: depósito de gas | id=H2\nPUNTO: proyectil | H1');
  const result=V.bindPoints(parsed,hotspots,viewport);
  assert.deepEqual(result.mapped.map(p=>[p.number,p.target.id]),[[1,'H2'],[2,'H1']]);
  assert.deepEqual(result.rejected,[]);
});
test('no coloca marcas aproximadas, IDs desconocidos ni dos marcas en el mismo punto',()=>{
  const result=V.bindPoints([{id:'H9'},{x:200,y:500},{id:'H1'},{id:'H1'}],hotspots,viewport);
  assert.deepEqual(result.rejected,[1,2,4]);
  assert.equal(result.mapped[0].number,3);
});
test('las coordenadas antiguas solo se aceptan cerca de un punto sin ambigüedad',()=>{
  assert.equal(V.bindPoints([{x:121,y:201}],hotspots,viewport).mapped[0].target.id,'H1');
  assert.equal(V.bindPoints([{x:125,y:200}],[hotspots[0],{id:'H3',x:130,y:200}],viewport).mapped.length,0);
});
test('detecta puntos morados y descarta líneas azules y regiones grandes',()=>{
  const width=120,height=90,data=new Uint8ClampedArray(width*height*4);
  function pixel(x,y,color){data.set([...color,255],(y*width+x)*4);}
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if((x-20)**2+(y-25)**2<=25)pixel(x,y,[110,40,230]);
    if((x-70)**2+(y-25)**2<=25)pixel(x,y,[45,145,245]);
    if(x>10&&x<110&&y>60&&y<80)pixel(x,y,[110,40,230]);
  }
  const dots=V.purpleDots({data,width,height});
  assert.equal(dots.length,1);assert.ok(Math.abs(dots[0].x-20.5/width*1000)<.1);
});
test('los puntos fuera del dibujo y los duplicados no entran en el inventario H',()=>{
  const result=V.inventory([{x:100,y:200,label:'etiqueta'}],[{x:101,y:201},{x:900,y:900}],[{x:0,y:0,width:500,height:600}],viewport);
  assert.equal(result.length,1);assert.equal(result[0].id,'H1');assert.equal(result[0].label,'etiqueta');
});
test('la posición del iframe incorpora escala y desplazamiento, y el anclaje sigue a la figura',()=>{
  assert.deepEqual(V.frameRect({left:20,top:40,width:10,height:12},{left:100,top:200,width:500,height:400},{width:1000,height:800}),{left:110,top:220,width:5,height:6});
  const a=V.anchor({x:200,y:400},{left:100,top:200,width:400,height:400},{width:1000,height:1000});
  assert.deepEqual(V.position(a,{left:50,top:100,width:200,height:200}),{x:100,y:200});
});
test('Localitza y los clics sobre piezas obligan a usar visión',()=>{
  assert.equal(Core.needsVision('Localitza els següents components en el inflador'),true);
  assert.equal(Core.needsVision('Fes clic al component indicat'),true);
});
test('una captura con la figura desplazada o redimensionada no conserva su geometría',()=>{
 const a={left:10,top:20,width:400,height:600};assert.equal(V.sameRect(a,{...a,top:20.5}),true);assert.equal(V.sameRect(a,{...a,top:30}),false);assert.equal(V.sameRect(a,{...a,width:380}),false);
});

function quizImage(columnPositions){
  const width=840,height=540,data=new Uint8ClampedArray(width*height*4).fill(255);
  for(let y=100;y<450;y++)for(let x=365;x<width-20;x++)data.fill(232,(y*width+x)*4,(y*width+x)*4+3);
  for(const x of columnPositions)for(const y of [220,260,300,340]){
    for(let dy=-11;dy<=11;dy++)for(let dx=-11;dx<=11;dx++){
      const distance=Math.hypot(dx,dy);
      if(distance>=9.3&&distance<=11||dy===dx&&Math.abs(dx)<6)data.fill(34,((y+dy)*width+x+dx)*4,((y+dy)*width+x+dx)*4+3);
    }
  }
  return {width,height,data};
}
test('detecta en orden los cuatro controles dibujados de una pregunta de Electude',()=>{
  const image=quizImage([390]);
  const rows=V.quizRows(image,image);
  assert.deepEqual(rows.map(row=>row.id),['S1','S2','S3','S4']);
  assert.ok(rows.every((row,index)=>Math.abs((row.control.y+row.control.height/2)*image.height/1000-(220+index*40))<1));
  assert.equal(V.screenSelections('RESPUESTA: Reduir les forces\nMARCA: [S1]',rows)[0].row,rows[0]);
  assert.deepEqual(V.screenSelections('MARCA: S9\nMARCA: S2 => V',rows),[]);
});
test('empareja los controles de cierto y falso y descarta contradicciones',()=>{
  const image=quizImage([390,415]);
  const rows=V.quizRows(image,image);
  assert.equal(rows.length,4);
  assert.ok(rows.every(row=>row.yes.x>row.control.x));
  assert.ok(rows.every(row=>row.row.x<row.control.x&&row.row.width>row.yes.x-row.control.x+row.yes.width));
  assert.ok(rows.every((row,index)=>!rows[index+1]||row.row.y+row.row.height<=rows[index+1].row.y));
  assert.deepEqual(V.screenSelections('MARCA: S1 => V\nMARCA: S2 => F\nMARCA: S2 => V\nMARCA: S3 => F',rows).map(({row,truth})=>[row.id,truth]),[['S1',true],['S3',false]]);
});
test('el segundo círculo puede tener menos contraste en las cuatro filas',()=>{
  for(const lightColumn of [390,415]){
    const image=quizImage([390,415]);
    for(let y=200;y<360;y++)for(let x=lightColumn-11;x<=lightColumn+11;x++){
      const p=(y*image.width+x)*4;
      if(image.data[p]===34)image.data.fill(151,p,p+3);
    }
    const rows=V.quizRows(image,image,{x:420,y:180,width:570,height:660});
    assert.deepEqual(rows.map(row=>row.id),['S1','S2','S3','S4']);
    assert.ok(rows.every(row=>row.yes&&row.control.x<row.yes.x));
    assert.deepEqual(V.screenSelections('VF: [S1] => V\nVF: [S2] => V\nVF: [S3] => F\nVF: [S4] => F',rows).map(entry=>entry.truth),[true,true,false,false]);
  }
});
test('los controles unidos al texto se emparejan por su contorno y no por su componente aislado',()=>{
  const image=quizImage([390,415]);
  for(const y of [220,260,300,340]){
    for(let x=426;x<490;x++){
      const p=(y*image.width+x)*4;
      image.data.fill(34,p,p+3);
    }
  }
  assert.ok(V.quizRows(image,image).every((row,index,rows)=>rows.length===4&&row.yes));
  assert.equal(V.quizRows(image,image).length,4);
});

test('las posiciones conocidas eligen el cuestionario si la captura muestra dos grupos',()=>{
  const image=quizImage([390,415,600,625]);
  assert.equal(V.quizRows(image,image).length,0);
  const rows=V.quizRows(image,image,{x:360,y:100,width:570,height:750},[{x:390/image.width*1000,y:260/image.height*1000}]);
  assert.equal(rows.length,4);
  assert.ok(rows.every(row=>Math.abs((row.control.x+row.control.width/2)*image.width/1000-390)<1));
});

test('reúne las filas de dos lecturas parciales, sin duplicar coincidencias',()=>{
  const screen=V.quizRows(quizImage([390,415]),{width:840,height:540});
  const statements=[220,300,340].map((y,i)=>({id:`V${i+1}`,text:`Fila ${y}`,rect:{left:374,top:y-12,width:375,height:30}}));
  const rows=V.mergeVFRows([screen[1],screen[3]],statements,{width:840,height:540});
  assert.equal(rows.length,4);
  assert.deepEqual(rows.map(row=>row.anchor?.id||row.statement.id),['V1','S2','V2','S4']);
  assert.equal(rows[3].statement.text,'Fila 340');
});

test('los centros de los dos botones evitan duplicar una fila cuyo texto queda a la derecha',()=>{
  const screen=V.quizRows(quizImage([390,415]),{width:840,height:540}).slice(0,3);
  const statements=[220,260,300].map((y,i)=>({id:`V${i+1}`,text:`Fila ${y}`,rect:{left:430,top:y-12,width:300,height:22},controls:[{x:390,y},{x:415,y}]}));
  const rows=V.mergeVFRows(screen,statements,{width:840,height:540});
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(row=>row.statement.id),['V1','V2','V3']);
});
test('una afirmación DOM sin botones reconocidos se une a la pareja junto a su texto',()=>{
  const screen=V.quizRows(quizImage([390,415]),{width:840,height:540});
  const statements=[220,260,300,340].map((y,i)=>({id:`V${i+1}`,text:`Fila ${y}`,rect:{left:432,top:y-12,width:300,height:24}}));
  const rows=V.mergeVFRows(screen,statements,{width:840,height:540});
  assert.equal(rows.length,4);
  assert.deepEqual(rows.map(row=>row.statement.id),['V1','V2','V3','V4']);
});

test('la comparación descarta fotogramas iguales o cambios menores de compresión',()=>{
  const before=new Uint8ClampedArray(132*96*4).fill(80), after=before.slice();
  assert.equal(V.changedFrame(before,after),false);
  for(let i=0;i<after.length;i+=4)after[i]+=5;
  assert.equal(V.changedFrame(before,after),false);
  for(let i=0;i<96;i++)after[i*4]=255;
  assert.equal(V.changedFrame(before,after),true);
});

test('recupera la primera pareja cuando un borde oscuro une los dos iconos',()=>{
  const image=quizImage([390,415]);
  const y=209;
  for(let x=374;x<=438;x++)image.data.fill(20,(y*image.width+x)*4,(y*image.width+x)*4+3);
  const rows=V.quizRows(image,image);
  assert.equal(rows.length,4);
  assert.ok(rows.every(row=>row.yes.x>row.control.x));
  assert.ok(Math.abs((rows[0].control.y+rows[0].control.height/2)*image.height/1000-220)<2);
});

test('una marca roja sobre el control no elimina la segunda de cuatro filas',()=>{
  const image=quizImage([390,415]), rowY=260;
  for(let dy=-11;dy<=11;dy++)for(let dx=-11;dx<=11;dx++){
    const at=((rowY+dy)*image.width+390+dx)*4;
    if(image.data[at]<120)image.data.set([190,18,60],at);
  }
  const rows=V.quizRows(image,image);
  assert.equal(rows.length,4);
  assert.ok(rows.every(row=>row.yes));
  assert.ok(Math.abs((rows[1].control.y+rows[1].control.height/2)*image.height/1000-rowY)<2);
});

test('un dibujo ornamental no convierte una pregunta de opciones en selección de puntos',()=>{
  assert.equal(Core.pointQuestion('Localitza els següents components en l’inflador.'),true);
  assert.equal(Core.pointQuestion('Haz clic en la válvula sobre el dibujo.'),true);
  assert.equal(Core.pointQuestion('Assenyala el punt a la imatge.'),true);
  assert.equal(Core.pointQuestion('Marca l’opció correcta d’acord amb la imatge.'),false);
  assert.equal(Core.pointQuestion('Quin número indica la politja del dibuix?'),false);
});

test('la miniatura conserva los puntos y separa sus números cuando están cerca',()=>{
  const points=[{number:1,target:{x:270,y:296}},{number:2,target:{x:274,y:298}},{number:3,target:{x:320,y:470}}];
  const regions=[{x:120,y:30,width:380,height:770}];
  const layout=V.drawingPreview(points,regions,{width:1744,height:878});
  assert.ok(layout.crop.width<regions[0].width);
  assert.deepEqual(layout.pins.map(pin=>pin.number),[1,2,3]);
  layout.pins.forEach((pin,index)=>{
    assert.ok(Math.abs(pin.x/100*layout.crop.width+layout.crop.x-points[index].target.x)<1e-8);
    assert.ok(Math.abs(pin.y/100*layout.crop.height+layout.crop.y-points[index].target.y)<1e-8);
  });
  assert.notEqual(layout.pins[0].lx,layout.pins[1].lx);
});
