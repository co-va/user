import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve,sep,extname } from 'node:path';
import { chromium } from 'playwright';
const root=process.cwd();
const actualPhoto='data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%201%201%22%3E%3Cpath%20fill=%22%23008080%22%20d=%22M0%200h1v1H0z%22/%3E%3C/svg%3E';
const contacts=[{tenantId:'a',profile:{name:'Александр',profession:'Парикмахер',uei:'0018',photo:actualPhoto,photoCropX:40,photoCropY:65},workplaces:[],programs:[]},
  {tenantId:'b',profile:{name:'Мария',profession:'Стилист',uei:'0034'},workplaces:[],programs:[]}];
const messages={a:[{id:'m-a',conversationId:'d-a',direction:'outbound',body:'Добрый день',createdAt:'2026-12-24T05:10:00Z',status:'sent'},
  {id:'notification:fixture',direction:'system',kind:'notification',body:'Событие записи',createdAt:'2026-12-24T05:11:00Z',status:'delivered'},
  {id:'mail-fixture',direction:'outbound',channel:'EMAIL',body:'Письмо профессионала',createdAt:'2026-12-24T05:12:00Z',status:'sent'}],b:[]};
const newProfessional={tenantId:'d',profile:{name:'Новый специалист',profession:'Стилист',phones:['+79991234567']},workplaces:[],programs:[],connected:false};
let openedB=false,openedC=false,creates=0,sends=0,failC=false,adds=0,searches=0;
let directGate=null,directPosted=null,directReject=false;
const supportRows=[], supportArchive=[], supportPosts=[], supportReceipts=[];
let supportUnavailable=false,loseSupportResponse=true;
const supportByClientId=new Map();
const supportUnread=()=>[...supportRows,...supportArchive].filter(row=>row.direction!=='inbound'&&!row.readAt).length;
const supportMessage=(id,direction,body,kind='message')=>({id,conversationId:'support',direction,kind,body,attachments:[],createdAt:new Date().toISOString(),channel:'IN_APP',status:'delivered'});
const unread=id=>(messages[id]||[]).filter(row=>row.direction==='outbound'&&row.channel!=='EMAIL'&&!row.readAt).length;
const conversation=id=>({id:'d-'+id,type:'DIRECT',tenantId:id,lastMessageAt:messages[id].at(-1)?.createdAt||null,body:messages[id].at(-1)?.body||'',unreadCount:unread(id)});
const appHtml=readFileSync('index.html','utf8');
const head=appHtml.split('</head>')[0]+'</head>';
const fixture=head+`<body><main id="app" class="app-shell"><div id="user-content"></div></main>
<script type="module">
window.__USER_API_BASE__='/api';localStorage.setItem('user.account.token','fixture');
const {renderGlobalAccount}=await import('/user/account-shell.js');
const root=document.querySelector('#user-content');
window.testState={account:{id:'fixture',name:'Тест'},accountTab:'contacts',relationshipsLoaded:true,relationships:${JSON.stringify(contacts)},personalJournalEnabled:false,accountRecords:[],accountRecordsLoaded:true};
window.renderChatFixture=()=>renderGlobalAccount(root,window.testState);
await window.renderChatFixture();window.fixtureReady=true;
</script></body></html>`;
function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));}
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost'),path=url.pathname;
  if(path==='/'){res.writeHead(200,{'Content-Type':'text/html'}).end(url.searchParams.get('support')==='1'?appHtml:fixture);return;}
  if(path.startsWith('/api/')){
    if(req.headers.authorization!=='Bearer fixture')return json(res,{},401);
    if(path==='/api/account/me')return json(res,{id:'fixture',name:'Тест',email:'fixture@example.com',phone:'+79995550000'});
    if(path==='/api/account/platform-state')return json(res,{accepted:true,acceptedVersion:1,document:{key:'account-terms',title:'Условия',version:1,content:'Тестовые условия'}});
    if(path==='/api/account/email-verification/status')return json(res,{verified:true,email:'fixture@example.com'});
    if(path==='/api/account/contacts')return json(res,contacts);
    if(supportUnavailable&&path.startsWith('/api/account/support'))return json(res,{message:'Поддержка временно недоступна'},404);
    if(path==='/api/account/support'){
      assert.equal(req.method,'GET');
      const last=supportRows.at(-1);
      return json(res,{id:'support',title:'Поддержка',body:last?.body||'',lastMessageAt:last?.createdAt||null,unreadCount:supportUnread()});
    }
    if(path==='/api/account/support/messages'){
      if(req.method==='GET'){
        const q=url.searchParams.get('q');
        return json(res,q?[...supportArchive,...supportRows].filter(row=>row.body.includes(q)):supportRows);
      }
      if(req.method==='POST'){
        const chunks=[];for await(const chunk of req)chunks.push(chunk);
        const body=JSON.parse(Buffer.concat(chunks).toString());supportPosts.push(body);
        assert.match(body.clientMessageId,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
        if(supportByClientId.has(body.clientMessageId))return json(res,supportByClientId.get(body.clientMessageId));
        const row={...supportMessage('support-own-'+supportPosts.length,'inbound',body.body),attachments:body.attachments};
        supportRows.push(row);supportByClientId.set(body.clientMessageId,row);
        if(loseSupportResponse){loseSupportResponse=false;return json(res,{message:'Ответ отправки потерян'},503);}
        return json(res,row);
      }
    }
    if(path==='/api/account/support/read'){
      assert.equal(req.method,'POST');
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const {messageIds}=JSON.parse(Buffer.concat(chunks).toString());supportReceipts.push(messageIds);
      for(const row of supportRows)if(messageIds.includes(row.id)&&row.direction!=='inbound')row.readAt='2026-12-25T05:30:00Z';
      return json(res,{unreadCount:supportUnread()});
    }
    if(path.startsWith('/api/account/contacts/support'))assert.fail('Support must never use a tenant contact route');
    if(path==='/api/account/record-targets')return json(res,[]);
    if(path==='/api/account/contacts/search'){
      searches++;return json(res,[newProfessional]);
    }
    if(path==='/api/account/contacts/d/consents'&&req.method==='POST'){
      adds++; contacts.push({...newProfessional,connected:true});messages.d=[];return json(res,{pdnActive:false,consents:[]});
    }
    if(path==='/api/account/unread-summary'){
      const byTenant=contacts.map(row=>({tenantId:row.tenantId,unreadCount:unread(row.tenantId)})).filter(row=>row.unreadCount);
      return json(res,{total:byTenant.reduce((n,row)=>n+row.unreadCount,0)+supportUnread(),supportUnreadCount:supportUnread(),byTenant});
    }
    const match=path.match(/^\/api\/account\/contacts\/([abcd])(?:\/messenger\/(.*))?$/);
    if(!match)return json(res,[]);
    const [,id,route]=match;
    if(!route)return json(res,contacts.find(row=>row.tenantId===id));
    if(route==='search'){const q=new URL(req.url,'http://localhost').searchParams.get('q')||'';const history=id==='a'?[{id:'m-archived',conversationId:'d-a',direction:'outbound',body:'Старинное сообщение',createdAt:'2020-01-01T10:00:00Z',status:'read'},...messages[id]]:messages[id];return json(res,history.filter(m=>m.body.includes(q)).slice().reverse());}
    if(route==='conversations'){
      if(id==='c'&&failC)return json(res,{},503);
      if(id==='c'&&!openedC){
        const include=new URL(req.url,'http://localhost').searchParams.get('includeHistorySummary')==='true';
        return json(res,include?[{...conversation(id),id:null,pendingDirect:true}]:[]);
      }
      return json(res,(id==='b'&&!openedB)||id==='d'?[]:[conversation(id)]);
    }
    if(route==='direct'&&req.method==='POST'){assert.ok(id==='b'||id==='c');if(id==='b')openedB=true;else openedC=true;creates++;return json(res,conversation(id));}
    if(route==='conversations/d-'+id+'/messages'){
      if(req.method==='GET'){
        for(const row of messages[id])if(row.direction==='outbound'&&row.channel!=='EMAIL'&&!row.readAt)row.readAt='2026-12-24T05:30:00Z';
        return json(res,messages[id]);
      }
      if(req.method==='POST'){
        const chunks=[];for await(const chunk of req)chunks.push(chunk);
        const {body,attachments}=JSON.parse(Buffer.concat(chunks).toString());sends++;
        const row={id:'m-'+id+'-'+sends,conversationId:'d-'+id,direction:'inbound',body,attachments,createdAt:'2026-12-24T05:40:00Z',status:'sent'};
        const reject=directReject;directReject=false;
        if(!reject)messages[id].push(row);
        directPosted?.();directPosted=null;
        if(directGate)await directGate;
        return reject?json(res,{message:'Сообщение отклонено'},503):json(res,row);
      }
    }
    return json(res,{},404);
  }
  const file=resolve(root,'.'+path);
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  try{res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':extname(file)==='.css'?'text/css':'text/plain'}).end(readFileSync(file));}
  catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  const errors=[];page.on('pageerror',error=>{errors.push(error.message);console.error('User runtime:',error.stack);});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>window.fixtureReady);
  const nav=page.getByRole('navigation',{name:'Меню'});
  const labels=()=>nav.locator('.user-h-control').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')));
  assert.deepEqual(await labels(),['Контакты','Обзор','Чат','История','Настройки']);
  const badge=nav.locator('[data-user-chat-badge]');
  await badge.filter({hasText:/^1$/}).waitFor();
  await page.evaluate(()=>document.documentElement.style.setProperty('--ui-bottom-safe','34px'));
  messages.a.unshift(...Array.from({length:24},(_,i)=>({id:'scroll-fixture-'+i,conversationId:'d-a',direction:'inbound',body:'Старая строка '+i,createdAt:'2026-12-01T10:00:00Z',status:'sent'})));
  await page.locator('[data-global-relationship="a"]').click();
  await page.locator('[data-contact-chat]').click();
  await page.getByText('Добрый день',{exact:true}).waitFor();
  await page.locator('.message-bubble--system').getByText('Событие записи',{exact:true}).waitFor();
  await page.locator('[data-message-id="mail-fixture"]').getByText('Email',{exact:true}).waitFor();
  await page.waitForFunction(()=>{
    const log=document.querySelector('[data-user-chat-log]'),last=log?.querySelector('[data-message-id="mail-fixture"]');
    return last&&log.scrollHeight>log.clientHeight&&Math.abs(log.scrollHeight-log.clientHeight-log.scrollTop)<2&&last.getBoundingClientRect().bottom<=log.getBoundingClientRect().bottom+1;
  });
  const conversationPanel=page.locator('[data-user-chat-thread]');
  const checkInsets=()=>conversationPanel.evaluate(panel=>{
    const rect=panel.getBoundingClientRect(),stage=panel.closest('.user-h-stage'),stageBox=stage.getBoundingClientRect(),header=stage.closest('.user-h-shell').querySelector('.user-h-header').getBoundingClientRect();
    const composer=panel.querySelector('[data-message-composer]').getBoundingClientRect(),input=panel.querySelector('.message-composer__input').getBoundingClientRect();
    return {outside:Math.round(stageBox.bottom-rect.bottom),inside:Math.round(rect.bottom-input.bottom),formInside:Math.round(rect.bottom-composer.bottom),stageColor:getComputedStyle(stage).backgroundColor,headerTop:header.top};
  });
  const safe=await checkInsets();
  assert.deepEqual(safe,{outside:34,inside:8,formInside:8,stageColor:'rgb(47, 51, 56)',headerTop:safe.headerTop},'Dark H owns the home-indicator inset; no empty white row');
  await page.locator('[data-message-composer] textarea').focus();
  await page.evaluate(()=>{
    document.documentElement.classList.add('keyboard-open');
    document.documentElement.style.setProperty('--ui-bottom-safe','0px');
    document.documentElement.style.setProperty('--ui-keyboard-inset','300px');
  });
  assert.deepEqual(await checkInsets(),{...safe,outside:300},'Keyboard inset raises the panel and composer without shifting H header or adding inner gap');
  // Native gallery/camera return File objects through the same actual picker.
  // The attachment tray must grow above, not under, the active typing row.
  const draftInput=page.locator('[data-message-composer] textarea');
  const mediaInput=page.locator('[data-message-attachment-input]');
  const tray=page.locator('[data-message-attachment-preview]');
  const clip=page.getByRole('button',{name:'Прикрепить файл'});
  await draftInput.fill('Тест снять фото');
  await draftInput.evaluate(el=>el.setSelectionRange(4,4));
  const typingRow=()=>conversationPanel.evaluate(panel=>{
    const textarea=panel.querySelector('textarea'),row=textarea.getBoundingClientRect();
    const tray=panel.querySelector('[data-message-attachment-preview]').getBoundingClientRect();
    return {top:row.top,bottom:row.bottom,left:row.left,right:row.right,
      trayBottom:tray.bottom,focused:document.activeElement===textarea,
      selection:textarea.selectionStart,value:textarea.value};
  });
  const startRow=await typingRow();
  assert.equal(await mediaInput.getAttribute('tabindex'),'-1');
  assert.equal(await mediaInput.isVisible(),false,'Native picker itself is not a focusable layout row');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0BsAAAAASUVORK5CYII=','base64');
  const jpeg=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=2;canvas.height=2;
    const context=canvas.getContext('2d');context.fillStyle='#ff0000';context.fillRect(0,0,2,2);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }),'base64');
  for(const image of [{name:'Галерея.png',mimeType:'image/png',buffer:png},{name:'image.jpg',mimeType:'image/jpeg',buffer:jpeg}]){
    const chooser=page.waitForEvent('filechooser');
    await clip.click();
    await (await chooser).setFiles(image);
    await tray.getByText(image.name,{exact:true}).waitFor();
    await tray.locator('img').evaluate(img=>img.decode());
    const row=await typingRow();
    assert.ok(row.trayBottom<=row.top-1,'Photo preview must be above the input, not below');
    for(const key of ['top','bottom','left','right'])assert.ok(Math.abs(row[key]-startRow[key])<1,'Typing row moved on attachment: '+key+' '+JSON.stringify(row));
    assert.equal(row.focused,true,'Attach does not focus a hidden control or displace the caret');
    assert.equal(row.selection,4,'The writing caret is preserved across image choice');
    assert.equal(row.value,'Тест снять фото');
    await tray.getByRole('button',{name:'Удалить вложение '+image.name,exact:true}).click();
    assert.equal(await tray.locator('.message-composer__attachment-chip').count(),0);
    const removed=await typingRow();
    assert.equal(removed.focused,true,'Removing a photo leaves the textarea focused');
    assert.equal(removed.selection,4);
    assert.ok(Math.abs(removed.bottom-startRow.bottom)<1,'Removing a photo does not move the typing row');
  }
  await page.keyboard.insertText('!');
  assert.equal(await draftInput.inputValue(),'Тест! снять фото','Typing after gallery/camera stays in the same actual textarea');
  await draftInput.fill('');
  console.log('PASS User Chat: native gallery/camera File chooser, visible image preview above input, remove, stable typing row and caret with keyboard inset');
  await page.evaluate(()=>{
    document.activeElement?.blur();
    document.documentElement.classList.remove('keyboard-open');
    document.documentElement.style.removeProperty('--ui-bottom-safe');
    document.documentElement.style.removeProperty('--ui-keyboard-inset');
  });
  messages.a.splice(0,24);
  const portrait=page.locator('.user-h-header .user-chat-avatar');
  assert.equal(await portrait.getAttribute('src'),actualPhoto,'Header uses exact selected Professional profile photo');
  assert.equal(await portrait.evaluate(node=>getComputedStyle(node).objectPosition),'40% 65%');
  const searchToggle=page.getByRole('button',{name:'Поиск по переписке'});
  const threadSearch=page.locator('.user-chat-thread-search');
  const threadSearchInput=threadSearch.locator('[data-user-chat-search]');
  await threadSearch.waitFor({state:'hidden'});
  await searchToggle.click();
  await threadSearch.waitFor({state:'visible'});
  assert.equal(await searchToggle.getAttribute('aria-expanded'),'true');
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:844});
    const layout=await threadSearch.evaluate(node=>{
      const panel=node.nextElementSibling,head=node.closest('.user-h-shell').querySelector('.user-h-header');
      const style=getComputedStyle(panel),box=panel.getBoundingClientRect(),search=node.getBoundingClientRect(),composer=panel.querySelector('[data-message-composer]').getBoundingClientRect();
      return {out:node.parentElement.classList.contains('user-h-body')&&getComputedStyle(node.parentElement).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(node.closest('.user-h-shell')).backgroundColor==='rgb(47, 51, 56)',
        aligned:search.top>=head.getBoundingClientRect().bottom-1&&search.bottom<=box.top+1&&search.left>=box.left-1&&search.right<=box.right+1,
        rounded:style.borderTopLeftRadius===style.borderBottomLeftRadius&&style.borderTopRightRadius===style.borderBottomRightRadius&&parseFloat(style.borderBottomLeftRadius)>0,
        inside:composer.left>=box.left&&composer.right<=box.right+1&&composer.bottom<=box.bottom+1,
        title:getComputedStyle(head.querySelector('h1')).fontSize==='18px'&&getComputedStyle(head.querySelector('h1')).whiteSpace==='nowrap',
        controls:head.querySelector('.user-h-identity>.user-h-control').getBoundingClientRect().width===28&&head.querySelector('.user-chat-avatar').getBoundingClientRect().width===36&&getComputedStyle(head.querySelector('.user-chat-avatar')).borderRadius==='50%'};
    });
    assert.ok(Object.values(layout).every(Boolean),JSON.stringify({width,...layout}));
  }
  await page.setViewportSize({width:390,height:844});
  await threadSearchInput.fill('Добрый');
  await page.getByText('Добрый день',{exact:true}).waitFor();
  await page.getByText('Событие записи',{exact:true}).waitFor({state:'hidden'});
  await page.getByText('Добрый день',{exact:true}).click();
  await threadSearch.waitFor({state:'hidden'});
  await page.getByText('Событие записи',{exact:true}).waitFor();
  await searchToggle.click();
  await page.locator('[data-user-chat-log]').dispatchEvent('wheel');
  await threadSearch.waitFor({state:'hidden'});
  await searchToggle.click();
  await threadSearchInput.fill('Старинное');
  await page.getByText('Старинное сообщение',{exact:true}).waitFor();
  await page.getByText('Старинное сообщение',{exact:true}).click();
  await threadSearch.waitFor({state:'visible'});
  await page.locator('[data-message-composer] textarea').click();
  await threadSearch.waitFor({state:'hidden'});
  await page.getByText('Добрый день',{exact:true}).waitFor();
  await searchToggle.click();
  await threadSearchInput.fill('Несуществующий');
  await page.getByText('Ничего не найдено',{exact:true}).waitFor();
  await searchToggle.click();
  await threadSearch.waitFor({state:'hidden'});
  assert.equal(await searchToggle.getAttribute('aria-expanded'),'false');
  assert.equal(await threadSearchInput.inputValue(),'');
  await searchToggle.click();
  await threadSearchInput.fill('Добрый');
  assert.equal(await nav.count(),0,'Dialog is a separate conversation screen');
  assert.equal(creates,0);
  await page.getByRole('button',{name:'Назад в контакт'}).click();
  await page.locator('[data-contact-chat]').waitFor();
  await page.locator('[data-contact-chat]').click();
  await page.getByText('Добрый день',{exact:true}).waitFor();
  await threadSearch.waitFor({state:'hidden'});
  assert.equal(await threadSearchInput.inputValue(),'','Search never survives leaving a conversation');
  await page.getByRole('button',{name:'Назад в контакт'}).click();
  await page.locator('[data-contact-chat]').waitFor();
  await badge.waitFor({state:'hidden'});
  for(let i=1;i<=3;i++)messages.a.push({id:'a-new-'+i,conversationId:'d-a',direction:'outbound',body:'Входящее '+i,createdAt:'2026-12-24T05:13:00Z',status:'sent'});
  assert.equal(await page.evaluate(()=>{
    document.querySelector('[data-user-h-tab="chat"]').click();
    return document.querySelector('.user-h-identity h1')?.textContent;
  }),'Чат','The next screen is mounted on tap before any network wait');
  await page.locator('[data-user-chat-row]').nth(1).waitFor();
  assert.equal(await page.locator('[data-user-chat-row]').count(),2,'Every linked professional appears, even without history');
  await page.getByRole('button',{name:'Открыть чат с Мария'}).getByText('Нет переписки',{exact:true}).waitFor();
  assert.equal(creates,0,'Listing must not create empty chats');
  await badge.filter({hasText:/^3$/}).waitFor();
  await page.locator('.user-chat-row.is-unread .list-entry__right small').filter({hasText:/^3$/}).waitFor();
  await page.getByRole('button',{name:'Фильтр',exact:true}).click();
  await page.getByRole('checkbox',{name:'Прочитанные',exact:true}).click();
  await page.getByText('Ничего не найдено',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Фильтр',exact:true}).click();
  await page.getByRole('checkbox',{name:'Непрочитанные',exact:true}).click();
  await page.locator('[data-user-chat-row]').waitFor();
  await page.getByRole('button',{name:'Фильтр',exact:true}).click();
  await page.getByRole('checkbox',{name:'Все контакты',exact:true}).click();
  await page.getByRole('searchbox',{name:'Поиск'}).fill('0018');
  assert.equal(await page.locator('[data-user-chat-row]').count(),1);
  await page.getByRole('searchbox',{name:'Поиск'}).fill('Мария');
  await page.getByRole('button',{name:'Открыть чат с Мария'}).waitFor();
  assert.equal(creates,0,'Searching a known contact must not create a conversation');
  await page.getByRole('searchbox',{name:'Поиск'}).fill('0034');
  await page.getByRole('button',{name:'Открыть чат с Мария'}).waitFor();
  await page.getByRole('searchbox',{name:'Поиск'}).fill('Несуществующий');
  await page.getByText('Ничего не найдено',{exact:true}).waitFor();
  await page.getByRole('searchbox',{name:'Поиск'}).fill('');
  await page.getByRole('button',{name:'Найти профессионала'}).click();
  await page.getByRole('heading',{name:'Найти профессионала',exact:true}).waitFor();
  assert.equal(await page.locator('[data-user-chat-row]').count(),0,'Discovery reuses Contacts search, not another list of known contacts');
  await page.locator('[data-account-contact-search]').fill('+79991234567');
  await page.locator('[data-found-professional="d"]').waitFor();
  assert.equal(searches,1);assert.equal(adds,0);assert.equal(creates,0);
  await page.locator('[data-found-professional="d"]').click();
  await page.getByRole('button',{name:'Добавить',exact:true}).click();
  await page.getByRole('button',{name:'Открыть чат с Новый специалист'}).getByText('Нет переписки',{exact:true}).waitFor();
  assert.equal(adds,1);assert.equal(creates,0,'Explicitly adding a relationship does not create a chat');
  const savedA=messages.a;messages.a=[];
  await page.evaluate(async()=>{window.testState.relationships=[];window.testState.relationshipsLoaded=true;await window.renderChatFixture();});
  await page.getByText('Нет переписки',{exact:true}).nth(2).waitFor();
  await page.getByRole('searchbox',{name:'Поиск'}).fill('Мария');
  await page.getByRole('button',{name:'Открыть чат с Мария'}).waitFor();
  assert.equal(creates,0,'Empty chat list and stale contacts still permit a search');
  await page.getByRole('button',{name:'Открыть чат с Мария'}).click();
  await page.getByText('Сообщений пока нет',{exact:true}).waitFor();
  assert.equal(await portrait.count(),0,'No invented or unrelated profile photo');
  messages.a=savedA;
  assert.equal(creates,1);
  const paperclip=page.getByRole('button',{name:'Прикрепить файл'});
  assert.equal(await paperclip.locator('svg').count(),1);
  assert.equal(await paperclip.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await paperclip.evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
  assert.equal(await page.locator('[data-message-send]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(47, 51, 56)');
  assert.equal(await page.locator('[data-message-attachment-input]').getAttribute('accept'),'image/*,video/*,application/pdf,.pdf','Ordinary conversation picker unchanged');
  await page.locator('[data-message-composer] textarea').fill('Сообщение для Марии');
  await page.locator('[data-message-attachment-input]').setInputFiles({name:'Документ.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')});
  await page.locator('[data-message-attachment-preview]').getByText('Документ.pdf').waitFor();
  // The server has saved the message (and could already notify the professional)
  // but the POST response is deliberately held back until the visible pending state is verified.
  let releaseDirect;directGate=new Promise(resolve=>{releaseDirect=resolve;});
  let posted=new Promise(resolve=>{directPosted=resolve;});
  await page.locator('[data-message-send]').click();
  const pending=page.locator('[data-message-id^="local:"]');
  try{await pending.waitFor({timeout:3500});}catch(error){
    console.error('Pending send diagnostic',JSON.stringify({errors,sends,log:await page.locator('[data-user-chat-log]').innerHTML(),draft:await page.locator('[data-message-composer] textarea').inputValue(),error:await page.locator('[data-user-chat-error]').textContent()}));
    throw error;
  }
  await posted;
  assert.equal(await page.locator('[data-message-composer] textarea').inputValue(),'');
  assert.equal(await page.locator('[data-message-attachment-preview] .message-composer__attachment-chip').count(),0);
  assert.equal(await pending.getByRole('img',{name:'Отправляется'}).count(),1);
  assert.equal(await pending.getByRole('img',{name:'Отправлено'}).count(),0);
  const localId=await pending.getAttribute('data-message-id');
  assert.equal(await page.locator('[data-message-send]').isDisabled(),true);
  assert.equal(messages.b.length,1);
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await page.getByRole('button',{name:'Открыть чат с Мария'}).click();
  await pending.waitFor();
  assert.equal(await pending.getAttribute('data-message-id'),localId);
  assert.equal(await page.locator('[data-message-id="m-b-1"]').count(),0,'Stored server message cannot duplicate the pending bubble before ACK');
  assert.equal(await page.locator('[data-message-send]').isDisabled(),true);
  releaseDirect();directGate=null;
  await page.locator('[data-message-id="m-b-1"]').waitFor();
  assert.equal(await pending.count(),0);
  assert.equal(await page.locator('[data-message-id="m-b-1"]').count(),1);
  assert.equal(await page.locator('[data-message-id="m-b-1"]').getByRole('img',{name:'Отправлено'}).count(),1);
  assert.equal(sends,1);assert.equal(messages.a.length,6);assert.equal(messages.b.length,1);assert.equal(messages.b[0].attachments[0].name,'Документ.pdf');
  // A rejected send restores both draft and attachment after leaving and returning.
  await page.locator('[data-message-composer] textarea').fill('Вернуть черновик');
  await page.locator('[data-message-attachment-input]').setInputFiles({name:'Черновик.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')});
  await page.locator('[data-message-attachment-preview]').getByText('Черновик.pdf').waitFor();
  directGate=new Promise(resolve=>{releaseDirect=resolve;});posted=new Promise(resolve=>{directPosted=resolve;});directReject=true;
  await page.locator('[data-message-send]').click();await pending.waitFor();await posted;
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await page.getByRole('button',{name:'Открыть чат с Мария'}).click();
  await pending.waitFor();
  releaseDirect();directGate=null;
  await page.getByText(/Сообщение отклонено.*Проверьте переписку перед повтором/).waitFor();
  assert.equal(await pending.count(),0);
  assert.equal(await page.locator('[data-message-composer] textarea').inputValue(),'Вернуть черновик');
  assert.equal(await page.locator('[data-message-attachment-preview] .message-composer__attachment-chip').textContent(),'Черновик.pdf');
  assert.equal(await page.locator('[data-message-send]').isDisabled(),false);
  assert.equal(sends,2);assert.equal(messages.b.length,1,'Rejected send is never retried automatically');
  console.log('PASS User Chat: delayed POST gives immediate processing bubble, exact ACK replaces it through back/reopen, error restores text and attachment without retry');
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await page.getByRole('searchbox',{name:'Поиск'}).fill('');
  await page.locator('[data-user-chat-row]').nth(1).waitFor();
  await page.getByRole('button',{name:'Сортировка',exact:true}).click();
  await page.getByRole('checkbox',{name:'Сначала старые',exact:true}).click();
  assert.equal(await page.locator('[data-user-chat-row]').first().getAttribute('aria-label'),'Открыть чат с Александр');
  await page.getByRole('button',{name:'Сортировка',exact:true}).click();
  await page.getByRole('checkbox',{name:'Сначала новые',exact:true}).click();
  assert.equal(await page.locator('[data-user-chat-row]').first().getAttribute('aria-label'),'Открыть чат с Мария');
  await page.getByRole('button',{name:'Открыть чат с Мария'}).click();
  await page.getByText('Сообщение для Марии',{exact:true}).waitFor();
  assert.equal(creates,1,'Opening again reuses the same dialog');
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await page.evaluate(async()=>{window.testState.personalJournalEnabled=true;await window.renderChatFixture();});
  assert.deepEqual(await labels(),['Контакты','Журнал','Чат','Настройки']);
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:844});
    const boxes=await nav.locator('.user-h-control').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect()));
    assert.ok(boxes.every(box=>box.left>=0&&box.right<=width+1),'Navigation controls fit at '+width);
  }
  // A contact with only genuine prior service history must appear without
  // '+' or search, and opening must use the explicit canonical create route.
  contacts.push({tenantId:'c',profile:{name:'Ольга',profession:'Стилист',uei:'0100'},workplaces:[],programs:[]});
  messages.c=[{id:'notification:c',direction:'system',kind:'notification',body:'Первое напоминание',createdAt:'2026-12-24T05:42:00Z',status:'delivered'}];
  await page.evaluate(async()=>{window.testState.accountTab='chat';await window.renderChatFixture();});
  const serviceRow=page.getByRole('button',{name:'Открыть чат с Ольга'});
  await serviceRow.waitFor();
  assert.equal(creates,1,'Real service-history preview is read only');
  await serviceRow.getByText('Первое напоминание',{exact:true}).waitFor();
  await serviceRow.click();
  await page.locator('.message-bubble--system').getByText('Первое напоминание',{exact:true}).waitFor();
  assert.equal(creates,2,'Opening service history creates exactly one canonical dialog');
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await page.getByRole('button',{name:'Открыть чат с Ольга'}).waitFor();
  assert.equal(creates,2,'List never creates additional dialog');
  // No Push or focus event is needed to receive a recent message in the list.
  messages.c.push({id:'m-c-live-1',conversationId:'d-c',direction:'outbound',body:'Ответ специалиста',createdAt:'2026-12-24T05:43:00Z',status:'sent'});
  await serviceRow.getByText('Ответ специалиста',{exact:true}).waitFor({timeout:18000});
  await serviceRow.locator('.list-entry__right small').filter({hasText:/^1$/}).waitFor();
  await badge.filter({hasText:/^4$/}).waitFor();
  failC=true;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.getByText('Не удалось загрузить часть переписки. Повторяем…',{exact:true}).waitFor();
  await serviceRow.getByText('Ответ специалиста',{exact:true}).waitFor();
  failC=false;
  await serviceRow.click();
  await page.getByText('Ответ специалиста',{exact:true}).waitFor();
  messages.c.push({id:'m-c-live-2',conversationId:'d-c',direction:'outbound',body:'Новое сообщение в открытом чате',createdAt:'2026-12-24T05:44:00Z',status:'sent'});
  await page.getByText('Новое сообщение в открытом чате',{exact:true}).waitFor({timeout:12000});
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await serviceRow.getByText('Новое сообщение в открытом чате',{exact:true}).waitFor();
  await badge.filter({hasText:/^3$/}).waitFor();
  assert.equal(await serviceRow.locator('.list-entry__right small').count(),0);
  assert.equal(creates,2);assert.equal(sends,2);
  const official=page.getByRole('button',{name:'Открыть чат поддержки'});
  await official.getByText('Напишите в поддержку').waitFor();
  assert.equal(await official.count(),1);
  assert.equal(await page.locator('[data-user-support-row]').evaluate(row=>row===row.parentElement.firstElementChild),true,'Official support remains first independently of sorting');
  assert.equal(supportPosts.length,0);assert.equal(supportReceipts.length,0);

  const savedContacts=contacts.splice(0);
  await page.evaluate(async()=>{window.testState.relationships=[];await window.renderChatFixture();});
  await official.getByText('Напишите в поддержку').waitFor();
  assert.equal(await page.locator('[data-user-chat-row]').count(),0,'Support appears even without any linked professional');
  await official.click();
  await page.getByRole('heading',{name:'Поддержка',exact:true}).waitFor();
  await page.getByText('Сообщений пока нет',{exact:true}).waitFor();
  assert.equal(supportPosts.length,0);assert.equal(supportReceipts.length,0);
  assert.equal(await page.locator('.user-chat-avatar').count(),0);
  const supportFiles=page.locator('[data-message-attachment-input]');
  assert.equal(await supportFiles.getAttribute('accept'),'image/png,image/jpeg,image/webp,image/gif,application/pdf,video/mp4,video/quicktime,video/webm');
  await supportFiles.setInputFiles({name:'invalid.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
  await page.getByText('Для поддержки доступны PNG, JPEG, WebP, GIF, PDF, MP4, MOV и WebM',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Закрыть',exact:true}).last().click();
  assert.equal(await page.locator('[data-message-attachment-preview] .message-composer__attachment-chip').count(),0);
  await supportFiles.setInputFiles(Array.from({length:4},(_,i)=>({name:'extra'+i+'.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')})));
  await page.getByText('Можно прикрепить не более трёх файлов',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Закрыть',exact:true}).last().click();
  assert.equal(supportPosts.length,0);
  await page.locator('[data-message-composer] textarea').fill('Нужна помощь');
  await page.locator('[data-message-attachment-input]').setInputFiles({name:'Скриншот.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0BsAAAAASUVORK5CYII=','base64')});
  await page.getByText('Скриншот.png',{exact:true}).waitFor();
  await page.locator('[data-message-send]').click();
  await page.getByText(/Ответ отправки потерян.*Проверьте переписку перед повтором/).waitFor();
  assert.equal(supportPosts.length,1);assert.equal(supportRows.length,1);
  assert.equal(await page.locator('[data-message-composer] textarea').inputValue(),'Нужна помощь');
  await page.locator('[data-message-send]').click();
  await page.locator('[data-message-id="support-own-1"]').waitFor();
  await pending.waitFor({state:'detached'});
  assert.equal(supportPosts.length,2);assert.deepEqual(supportPosts[1],supportPosts[0],'Ambiguous send retry must retain the exact client ID and attachment payload');
  assert.equal(supportPosts[0].attachments[0].name,'Скриншот.png');
  assert.equal(supportRows.length,1);assert.equal(creates,2);assert.equal(sends,2);
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await official.getByText('Нужна помощь',{exact:true}).waitFor();
  contacts.push(...savedContacts);
  supportRows.push(supportMessage('support-admin','outbound','Ответ поддержки'),supportMessage('support-system','system','Техническое уведомление','notification'));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await official.getByText('Техническое уведомление',{exact:true}).waitFor({timeout:18000});
  await official.locator('.list-entry__right small').filter({hasText:/^2$/}).waitFor();
  await badge.filter({hasText:/^5$/}).waitFor();
  assert.equal(supportReceipts.length,0,'List preview never acknowledges support history');
  await page.getByRole('searchbox',{name:'Поиск'}).fill('Поддержка');
  assert.equal(await official.count(),1);assert.equal(await page.locator('[data-user-chat-row]').count(),0);
  assert.equal(supportReceipts.length,0,'List search never acknowledges support history');
  await page.getByRole('searchbox',{name:'Поиск'}).fill('');
  const firstSupportReceipt=page.waitForResponse(r=>r.url().endsWith('/account/support/read')&&r.ok());
  await official.click();
  await page.getByText('Ответ поддержки',{exact:true}).waitFor();
  await page.locator('.message-bubble--system').getByText('Техническое уведомление',{exact:true}).waitFor();
  await firstSupportReceipt;
  assert.deepEqual(supportReceipts,[['support-admin','support-system']],'Read only the received IDs actually loaded in this support thread');

  supportArchive.push({...supportMessage('support-old-unloaded','outbound','Старое обращение поддержки'),createdAt:'2020-01-01T10:00:00Z'});
  await page.getByRole('button',{name:'Поиск по переписке'}).click();
  await page.locator('.user-chat-thread-search input').fill('Старое обращение');
  await page.getByText('Старое обращение поддержки',{exact:true}).waitFor();
  assert.equal(supportReceipts.length,1,'Server-side search is read-only');
  supportRows.push(supportMessage('support-live','outbound','Новое сообщение поддержки'));
  const polled=page.waitForResponse(r=>r.url().includes('/account/support/messages?limit=300')&&!r.url().includes('&q=')&&r.request().method()==='GET'&&r.ok());
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await polled;
  assert.equal(supportReceipts.length,1,'Ordinary history polling while search is active does not mark unshown messages read');
  const readLatest=page.waitForResponse(r=>r.url().endsWith('/account/support/read')&&r.ok());
  await page.getByRole('button',{name:'Поиск по переписке'}).click();
  await page.getByText('Новое сообщение поддержки',{exact:true}).waitFor();
  await readLatest;
  assert.deepEqual(supportReceipts.at(-1),['support-live']);
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await official.locator('.list-entry__right small').filter({hasText:/^1$/}).waitFor();
  await badge.filter({hasText:/^4$/}).waitFor();
  await page.getByRole('button',{name:'Открыть чат с Мария'}).click();
  await page.getByText('Сообщение для Марии',{exact:true}).waitFor();
  assert.equal(await page.getByText('Нужна помощь',{exact:true}).count(),0);
  assert.equal(await page.getByText('Ответ поддержки',{exact:true}).count(),0,'Professional thread cannot expose support data');
  assert.equal(creates,2);assert.equal(sends,2);assert.equal(supportPosts.length,2);

  const linked=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  try{
    await linked.addInitScript(()=>{window.__USER_API_BASE__='/api';localStorage.setItem('user.account.token','fixture');});
    await linked.goto('http://127.0.0.1:'+server.address().port+'/?support=1');
    await linked.getByRole('heading',{name:'Поддержка',exact:true}).waitFor({timeout:15000});
    await linked.getByText('Новое сообщение поддержки',{exact:true}).waitFor();
    assert.equal(await linked.getByText('Сообщение для Марии',{exact:true}).count(),0);
    await linked.getByRole('button',{name:'Назад в чат'}).click();
    await linked.getByRole('button',{name:'Открыть чат поддержки'}).waitFor();
    assert.equal(await linked.locator('[data-user-support-row]').count(),1);
  }finally{await linked.close();}
  supportUnavailable=true;
  await page.getByRole('button',{name:'Назад в чат'}).click();
  await official.getByText('Не удалось загрузить переписку',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Открыть чат с Мария'}).waitFor();
  await official.click();
  await page.getByText('Поддержка временно недоступна',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-message-composer]').isVisible(),false,'Never offer sends before support API confirms the dialogue');
  assert.equal(await page.getByText('Сообщений пока нет',{exact:true}).count(),0,'An unavailable API is not an empty history');
  assert.equal(supportPosts.length,2);
  assert.deepEqual(errors,[]);
  console.log('PASS User Support: first official dialogue without contacts, screenshots and idempotent native send retry, account-scoped reads/search, aggregated badge, push deep link, no professional leakage');
  console.log('PASS User Chat: actual contact and bottom-menu navigation, both modes, name/code search, one shared dialog, one send, 320/390/1280 layout; isolated test API');
}finally{await browser.close();await new Promise(r=>server.close(r));}
