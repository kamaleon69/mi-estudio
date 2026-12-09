const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {serviceUrl, readPage, sync} = require('../extension-chrome/microsoft-sync.js');

test('la extensión solo reconoce páginas de OneDrive y Outlook', () => {
  assert.ok(serviceUrl('https://centro-my.sharepoint.com/personal/a/_layouts/15/onedrive.aspx','drive'));
  assert.ok(serviceUrl('https://outlook.office365.com/mail/inbox/','mail'));
  assert.equal(serviceUrl('https://login.microsoftonline.com/','mail'),null);
  assert.equal(serviceUrl('https://outlook.office365.com.example.net/mail/','mail'),null);
  assert.equal(serviceUrl('https://centro.sharepoint.com/sites/privado','drive'),null);
  assert.equal(serviceUrl('https://user:pass@outlook.office.com/mail/','mail'),null);
});

function fixture(address, rows, heading) {
  const node = (content, attributes = {}) => ({
    innerText:content,getClientRects:()=>[1],closest:()=>null,getAttribute:name=>attributes[name]??null
  });
  const location = new URL(address);
  const scope = {
    querySelector:()=>null,
    querySelectorAll:sel=>sel.startsWith('[role="status"]')?[]:rows(node)
  };
  const document = {querySelector:()=>scope,querySelectorAll:()=>[node(heading)]};
  const context = vm.createContext({document,location,URL,origin:location.origin});
  return service => JSON.parse(JSON.stringify(vm.runInContext('('+readPage.toString()+')('+JSON.stringify(service)+',origin)',context)));
}

test('Outlook importa campos visibles y deja el cuerpo y el texto de vista previa en Outlook', () => {
  const result = fixture('https://outlook.office365.com/mail/inbox/',node=>[{
    ...node('No se importa el texto completo de la fila'),
    querySelector:()=>null,
    querySelectorAll:sel=>sel.includes('message-subject')?[node('Entrega de clase')]:
      sel.includes('message-sender')?[node('Tutoría')]:sel.includes('time')?[node('',{datetime:'2026-12-09T08:30:00Z'})]:[]
  }],'Bandeja de entrada')('mail');
  assert.deepEqual(result,{state:'ok',items:[{
    subject:'Entrega de clase',from:{emailAddress:{name:'Tutoría'}},receivedDateTime:'2026-12-09T08:30:00Z'
  }]});
  assert.equal(fixture('https://outlook.office365.com/mail/inbox/',()=>[],'Bandeja de entrada')('mail').state,'unavailable');
});

test('OneDrive recoge el nombre y excluye claves de acceso de los enlaces', () => {
  const result = fixture('https://centro-my.sharepoint.com/personal/a/_layouts/15/onedrive.aspx',node=>[{
    ...node('Archivo'),
    querySelector:()=>null,
    querySelectorAll:()=>[{
      ...node('Plan.pdf'),
      closest:selector=>selector==='a[href]'?node('',{href:'/personal/a/Documents/Plan.pdf?access_token=secret&id=plan'}):null
    }]
  }],'Mis archivos')('drive');
  assert.deepEqual(result,{state:'ok',items:[{name:'Plan.pdf',webUrl:'https://centro-my.sharepoint.com/personal/a/Documents/Plan.pdf?id=plan'}]});
});

test('la extensión reutiliza la sesión visible y no lee la página de autenticación', async () => {
  const created = [], read = [], removed = [];
  const oneDrive = {id:8,status:'complete',url:'https://centro-my.sharepoint.com/personal/a/',active:false};
  const result = await sync({
    tabs:{
      query:async query=>{assert.equal(query.windowId,4);return [oneDrive];},
      create:async info=>{created.push(info);return {id:9};},
      get:async id=>id===8?oneDrive:{id:9,status:'complete',url:'https://login.microsoftonline.com/common/oauth2/'},
      remove:async id=>removed.push(id)
    },
    permissions:{contains:async()=>true},
    scripting:{executeScript:async options=>{
      read.push(options.target.tabId);
      return [{result:{state:'ok',items:[{name:'Archivo.pdf'}]}}];
    }}
  },4,async()=>{});
  assert.deepEqual(created,[{windowId:4,url:'https://outlook.office365.com/mail/inbox/',active:false}]);
  assert.deepEqual(read,[8]);
  assert.deepEqual(removed,[]);
  assert.deepEqual(result.drive.items,[{name:'Archivo.pdf'}]);
  assert.match(result.mail.error,/Abre la bandeja/);
});
