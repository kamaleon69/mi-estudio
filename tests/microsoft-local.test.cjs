const test = require('node:test');
const assert = require('node:assert/strict');
const {parseMessage,readMessage,readDirectory} = require('../microsoft-local.js');

test('importa solo las cabeceras EML y decodifica asuntos de Outlook', () => {
  const message = parseMessage([
    'From: =?UTF-8?B?TWFyw61h?= <maria@example.test>',
    'Subject: =?UTF-8?Q?Revisi=C3=B3n_del?=',
    ' =?UTF-8?Q?_informe?=',
    'Date: Wed, 9 Dec 2026 10:00:00 +0100',
    'Content-Type: text/plain',
    '',
    'Subject: Texto de la parte privada'
  ].join('\r\n'));
  assert.deepEqual(message,{
    subject:'Revisión del informe',from:'María <maria@example.test>',date:'Wed, 9 Dec 2026 10:00:00 +0100'
  });
});

test('lee un mensaje de Outlook clásico guardado como texto UTF-16', async () => {
  const bytes = Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from([
    'De: Tutoría',
    'Enviado el: miércoles, 9 de diciembre',
    'Para: Grupo',
    'Asunto: Reunión de seguimiento',
    '',
    'Texto del mensaje'
  ].join('\r\n'),'utf16le')]);
  const file = new File([bytes],'mensaje.txt');
  assert.deepEqual(await readMessage(file),{
    subject:'Reunión de seguimiento',from:'Tutoría',date:'miércoles, 9 de diciembre'
  });
});

test('rechaza archivos sin cabeceras y los formatos de mensaje que no admite', async () => {
  await assert.rejects(readMessage(new File(['contenido'],'correo.msg')), /EML o TXT/);
  await assert.rejects(readMessage(new File(['contenido normal'],'notas.txt')), /No se encontró/);
  assert.throws(() => parseMessage('From: a@example.test\nSubject: truncado'), /final de las cabeceras/);
});

test('explora una carpeta de OneDrive sin abrir los archivos y limita la lista', async () => {
  const file = {kind:'file',name:'material.pdf',getFile(){assert.fail('Enumerar no debe leer archivos');}};
  const directory = {async *values(){for(let i=0;i<251;i++) yield file;}};
  const result = await readDirectory(directory);
  assert.equal(result.entries.length,250);
  assert.equal(result.entries[0],file);
  assert.equal(result.limited,true);
});
