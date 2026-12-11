const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../extension-chrome/electude-core.js'),V=require('../extension-chrome/electude-visual.js');
test('el lector identifica cierto y falso en los controles de ambos idiomas',()=>{
 assert.deepEqual(['És cert','Es cierto','C','✔','És fals','Falso','✖','El circuito no está cerrado.'].map(C.truthLabel),[true,true,true,true,false,false,false,null]);
});
const context={question:'Indica si las afirmaciones corresponden a este circuito abierto.',rows:[{id:'V1',text:'No circula corriente.'},{id:'V2',text:'La corriente es de 2 A.'}],theory:'Cuando el interruptor está abierto, no circula corriente por el circuito. La tensión de la batería es de 12 V.'};
const result='VF: [V1] => V | El interruptor está abierto.\nAPOYO: [V1] => no circula corriente por el circuito\nCONFIANZA: [V1] => ALTA\nVF: [V2] => F | No circula corriente, por lo que no es de 2 A.\nAPOYO: [V2] => no circula corriente por el circuito\nCONFIANZA: [V2] => ALTA\nFIABILIDAD: ALTA';
test('cierto/falso vincula cada respuesta con una cita real y confianza propia',()=>{const r=C.assessVF(result,context);assert.equal(r.ok,true);assert.deepEqual(r.rows.map(x=>x.id),['V1','V2']);assert.equal(C.plan(C.parse(result),{vfs:context.rows}).ok,true);});
test('la revisión recupera una respuesta omitida conservando la fila verificada',()=>{
 const index=result.indexOf('VF: [V2]');
 const first=result.slice(0,index)+'FIABILIDAD: MEDIA',second=result.slice(index);
 const rows=C.vfReviewRows(first,context,false);
 assert.deepEqual(rows.map(row=>row.id),['V2']);
 const merged=C.reconcileVF(first,context,second,{...context,rows});
 const reviewed=C.assessVF(merged,context);
 assert.equal(reviewed.ok,true);
 assert.deepEqual(reviewed.rows.map(row=>row.value),[true,false]);
});
test('las dos respuestas verificadas que se contradicen dejan la fila pendiente',()=>{
 const index=result.indexOf('VF: [V2]');
 const second=result.slice(index).replace('=> F |','=> V |');
 const rows=C.vfReviewRows(result,context,true);
 assert.deepEqual(rows.map(row=>row.id),['V1','V2']);
 const merged=C.reconcileVF(result,context,second,{...context,rows:[rows[1]]});
 const reviewed=C.assessVF(merged,context);
 assert.deepEqual(reviewed.rows.map(row=>row.value),[true,undefined]);
 assert.equal(C.plan(C.parse(merged),{vfs:context.rows},reviewed).ok,false);
});
test('la palabra genérica sensor no basta para justificar el tipo de sensor de la afirmación',()=>{
 const sample={question:'Quins sensors es fan servir?',rows:[{id:'V1',text:'Sensor lateral.'}],theory:'El sensor frontal mesura la desacceleració.'};
 const body='VF: [V1] => V | Detecta la col·lisió.\nAPOYO: [V1] => El sensor frontal mesura la desacceleració\nCONFIANZA: [V1] => ALTA';
 assert.equal(C.assessVF(body,sample).rows[0].value,undefined);
});
test('una cita inventada, ausente, de otra fila o baja confianza impiden autocompletar',()=>{
 for(const value of [result.replace('APOYO: [V1] => no circula corriente por el circuito','APOYO: [V1] => circulan dos amperios de corriente'),result.replace(/APOYO: \[V1\].*/,'APOYO: [V1] => SIN APOYO'),result.replace('CONFIANZA: [V2] => ALTA','CONFIANZA: [V2] => MEDIA'),result+'\nAPOYO: [V9] => la batería es de 12 V',result+'\nCONFIANZA: [V1] => ALTA',result.replace('VF: [V1] => V | El interruptor está abierto.','VF: [V1] => V')])assert.equal(C.assessVF(value,context).ok,false,value);
});
test('una frase de la propia pregunta no se acepta como evidencia de la teoría',()=>{assert.equal(C.assessVF(result.replace(/no circula corriente por el circuito/g,'No circula corriente.'),{...context,theory:'La batería es de 12 V.'}).ok,false);});
test('una cita literal de otro tema de la lección no valida una respuesta al azar',()=>{
 const unrelated=result.replace('APOYO: [V2] => no circula corriente por el circuito','APOYO: [V2] => La tensión de la batería es de 12 V');
 const review=C.assessVF(unrelated,context);
 assert.deepEqual(review.rows.map(row=>row.value),[true,undefined]);
 assert.equal(C.plan(C.parse(unrelated),{vfs:context.rows},review).ok,false);
});
test('la lista de la lección confirma los tres factores explícitos y corrige una propuesta contradictoria',()=>{
 const rows=['La gravetat de la col·lisió.',"Si s’està utilitzant el cinturó de seguretat.",'La càrrega del vehicle.','La posició del seient.',"La temperatura de l’interior del vehicle."]
   .map((text,index)=>({id:`V${index+1}`,text}));
 const theory="El mètode d'inflat del coixí d'aire depèn de:\n- La gravetat de la col·lisió\n- La posició del seient\n- Si s'està utilitzant el cinturó de seguretat";
 const question="El coixí d'aire es pot inflar en diferents etapes. De què depèn?";
 const raw=rows.map(({id})=>`VF: [${id}] => F | Propuesta de prueba.`).join('\n');
 const review=C.assessVF(raw,{question,rows,theory});
 assert.deepEqual(review.rows.map(row=>row.value),[true,true,undefined,true,undefined]);
 assert.equal(review.ok,false);
 assert.ok(review.rows[0].quote.includes('La gravetat de la col·lisió'));
});
test('una fila dibujada sin transcripción queda sin verificar aunque la cita sea real',()=>{
 const screen={...context,rows:[{id:'V1',screenId:'S1',text:''}]};
 const response=result.split('VF: [V2]')[0];
 assert.equal(C.assessVF(response,screen).rows[0].value,undefined);
 assert.equal(C.assessVF(response+'FRASE: [V1] => No circula corriente.',screen).rows[0].value,true);
});
test('la orientación aporta una hipótesis manual y no se convierte en una orden de autocompletado',()=>{
 const data={question:'¿Qué indica el voltímetro?',rows:[{id:'V1',text:'El voltímetro mide la corriente.'}],theory:''};
 const value='ORIENTACIÓN: [V1] => F | ALTA | El voltímetro mide la diferencia de potencial entre dos puntos.\nFIABILIDAD: MEDIA';
 const review=C.assessVF(value,data);
 assert.equal(review.ok,false);
 assert.equal(review.rows[0].value,undefined);
 assert.deepEqual(review.rows[0].orientation,{value:false,why:'El voltímetro mide la diferencia de potencial entre dos puntos.',confidence:'ALTA'});
 assert.deepEqual(C.parse(value).vfs,[]);
 assert.equal(C.plan(C.parse(value),{vfs:data.rows},review).ok,false);
});
test('una función explícita permite confirmar la opción exacta y verificar por contraste las falsas',()=>{
 const question='Quina és la funció de la primera etapa?';
 const theory="La primera etapa té la funció d'obrir el dipòsit i la segona és l'activació. La segona etapa té la funció d'escalfar el gas.";
 const rows=['Escalfar el gas.','Detectar el moviment.','Activar la segona etapa.','Obrir el dipòsit.'].map((text,index)=>({id:'V'+(index+1),text}));
 const context={question,theory,rows};
 const verdict=rows.slice(0,3).map(({id})=>`VF: [${id}] => F | La primera etapa té la funció d'obrir el dipòsit.\nAPOYO: [${id}] => La primera etapa té la funció d'obrir el dipòsit\nCONFIANZA: [${id}] => ALTA`).join('\n');
 const reviewed=C.assessVF(verdict,context);
 assert.deepEqual(reviewed.rows.map(row=>row.value),[false,false,false,true]);
 assert.equal(reviewed.ok,true);
 const choices=rows.map(({id,text})=>({id:id.replace('V','O'),text}));
 assert.equal(C.functionChoice(question,theory,choices).id,'O4');
 assert.equal(C.functionChoice(question,theory+" La primera etapa té la funció d'escalfar el gas.",choices),null);
});
test('una inferencia por fila queda orientativa y mantiene la misma prioridad en la revisión',()=>{
 const data={question:'Què mesura?',rows:[{id:'V1',text:'El voltímetro mide la corriente.'}],theory:''};
 const value='VF: [V1] => F | El voltímetro mide la diferencia de potencial.\nCONFIANZA: [V1] => MEDIA';
 const review=C.assessVF(value,data);
 assert.equal(review.rows[0].orientation?.value,false);
 assert.equal(review.ok,false);
 assert.deepEqual(C.vfReviewRows(value,data,false),data.rows);
 assert.equal(C.assessVF(C.reconcileVF(value,data,value,data),data).rows[0].orientation?.confidence,'MEDIA');
});
test('la orientación exige una explicación relacionada, alta confianza y una decisión única',()=>{
 const data={question:'¿Qué indica el voltímetro?',rows:[{id:'V1',text:'El voltímetro mide la corriente.'}],theory:''};
 const line='ORIENTACIÓN: [V1] => F | ALTA | El voltímetro mide la diferencia de potencial entre dos puntos.';
 for(const value of [line.replace('ALTA','BAJA'),line+'\nFIABILIDAD: BAJA',line+'\n'+line.replace('=> F','=> V'),
  line.replace('El voltímetro mide la diferencia de potencial entre dos puntos.','La afirmación es incorrecta por motivos generales.'),line+'\nAPOYO: [V1] => Cita inventada para el ejemplo.']){
  assert.equal(C.assessVF(value,data).rows[0].orientation,undefined);
 }
 const withEvidence=result+'\nORIENTACIÓN: [V1] => F | ALTA | No circula corriente porque el circuito está abierto.';
 const verified=C.assessVF(withEvidence,context);
 assert.equal(verified.rows[0].value,true);
 assert.equal(verified.rows[0].orientation,undefined);
});
test('una pregunta que pide pulsar Inici se responde con lo observado en ambos fotogramas',()=>{
 const question="Clica en el botó d'Inici. Què succeeix?";
 assert.equal(C.observationQuestion(question),true);
 assert.equal(C.observationQuestion('¿Qué función desempeña el botón de inicio?'),false);
 assert.equal(C.observationInstruction('El indicador se enciende cuando se pulsa Inicio.'),false);
 const rows=[{id:'V1',text:'El indicador luminoso se enciende.'}];
 const data={question,rows,theory:'El indicador luminoso se enciende.',observation:true};
 const response='OBSERVACIÓN: [V1] => V | ALTA | Antes el indicador aparece apagado. Después el indicador emite luz.';
 const review=C.assessVF(response,data);
 assert.equal(review.rows[0].orientation?.value,true);
 assert.equal(C.plan(C.parse(response),{vfs:rows},review).ok,false);
 assert.equal(C.assessVF(response.replace('OBSERVACIÓN','ORIENTACIÓN'),data).rows[0].orientation,undefined);
 assert.equal(C.assessVF(response.replace('Antes el indicador aparece apagado. ','').replace('Después ','El '),data).rows[0].orientation,undefined);
 const theoryOnly='VF: [V1] => V | Lo indica la teoría.\nAPOYO: [V1] => El indicador luminoso se enciende\nCONFIANZA: [V1] => ALTA';
 assert.equal(C.assessVF(theoryOnly,data).rows[0].value,undefined);
});
test('todas V o todas F son estructuralmente válidas, sin forzar reparto',()=>{
 for(const value of [true,false]){const output=result.replace(/^VF: (\[V\d+\]) => [VF]/gm,(_,id)=>'VF: '+id+' => '+(value?'V':'F'));assert.equal(C.assessVF(output,context).ok,true);assert.equal(C.plan(C.parse(output),{vfs:context.rows}).actions.every(a=>a.value===value),true);}
});
test('el enunciado común y las frases catalanas conservan negaciones y comparaciones',()=>{
 const packet=C.vfPacket({question:'Quins són els avantatges del sistema?',rows:[{id:'V1',text:'Més ecològic.'},{id:'V2',text:"No s’escalfa durant l’activació."}],theory:'Un exemple de teoria sense resposta codificada.'});
 assert.match(packet.text,/Quins són els avantatges/);assert.match(packet.text,/Més ecològic/);assert.match(packet.text,/No s’escalfa/);
});
test('el contexto relevante al final de una lección larga no desaparece por cortar el principio',()=>{
 const text=Array.from({length:80},(_,i)=>'Sección '+i+': instrucciones administrativas sin relación.').join('\n')+'\nEl fusible interrumpe la corriente cuando se supera su intensidad nominal.\nEsta protección evita sobrecargas en el circuito.';
 const packet=C.vfPacket({question:'¿Cómo protege el fusible de una sobrecarga?',rows:[{id:'V1',text:'El fusible interrumpe la corriente.'}],theory:text},900);
 assert.ok(packet.text.length<=900);assert.match(packet.theory,/El fusible interrumpe la corriente/);assert.equal(packet.truncated,true);
});
test('resúmenes de evaluación como la captura se reconocen como intentos terminados',()=>{
 for(const [text,result]of[['Has avaluat correctament 1 de les 3 afirmacions.','incorrect'],['Has avaluat correctament 3 de les 3 afirmacions.','correct'],['Has evaluado correctamente 0 de las 4 afirmaciones.','incorrect'],['You have correctly evaluated 2 of the 2 statements.','correct']]){assert.equal(C.feedback(text),result);assert.equal(C.completed({feedback:C.feedback(text)}),true);}
 assert.equal(C.feedback('Quins són els avantatges?'),'');
 assert.equal(C.questionText('Pregunta\nHas avaluat correctament 1 de les 3 afirmacions.'),'Pregunta');
});
test('parejas invertidas usan las etiquetas, no la posición ni valores numéricos supuestos',()=>{
 const first={},second={};assert.deepEqual(C.truthPair([{el:first,value:true},{el:second,value:false}]),{no:second,yes:first,binding:'labels'});
 assert.equal(C.truthLabel('1'),null);assert.equal(C.truthLabel('Fals'),false);assert.equal(C.truthLabel('Cert'),true);assert.equal(C.truthLabel('✓'),true);
 assert.equal(C.truthPair([{el:first,value:true},{el:second,value:true}]).binding,'ambiguous');
});
function image(){const width=180,height=120,data=new Uint8ClampedArray(width*height*4).fill(255);return{width,height,data};}
function circle(im,cx,cy,filled){for(let y=cy-10;y<=cy+10;y++)for(let x=cx-10;x<=cx+10;x++){const r=Math.hypot(x-cx,y-cy);if(r<=10&&(filled||r>=9))im.data.set([0,0,0,255],(y*im.width+x)*4);}}
const rect=(im,cx,cy)=>({left:(cx-10)/im.width*1000,top:(cy-10)/im.height*1000,width:20/im.width*1000,height:20/im.height*1000});
test('la verificación visual distingue F/V/F seleccionados sin interpretar su corrección académica',()=>{
 const im=image(),values=[false,true,false],pairs=[];
 values.forEach((v,i)=>{const y=20+i*35;circle(im,30,y,!v);circle(im,60,y,v);pairs.push({id:'V'+(i+1),no:rect(im,30,y),yes:rect(im,60,y)});});
 assert.deepEqual(V.readVFPairs(im,pairs).map(r=>r.value),values);
});
test('círculos sin seleccionar, ambos rellenos o fuera de captura no se dan por confirmados',()=>{
 for(const filled of [false,true]){const im=image();circle(im,30,30,filled);circle(im,60,30,filled);assert.equal(V.readVFPairs(im,[{id:'V1',no:rect(im,30,30),yes:rect(im,60,30)}])[0].value,null);}
 assert.equal(V.darkFill(image(),{left:-20,top:0,width:20,height:20}),null);
});

test('la fiabilidad global media impide dar por confirmadas las filas aunque indiquen ALTA',()=>{assert.equal(C.assessVF(result.replace('FIABILIDAD: ALTA','FIABILIDAD: MEDIA'),context).ok,false);});
