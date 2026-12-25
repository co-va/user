import assert from 'node:assert/strict';
const storage=new Map([['user.account.token','test-session']]);
globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
globalThis.__USER_API_BASE__='https://example.invalid';
const requests=[];
globalThis.fetch=async (url,options)=>{
  requests.push({url,method:options.method||'GET',authorization:options.headers.get('Authorization'),body:options.body});
  const data=url.endsWith('/conversations')?[{id:'dialog',type:'DIRECT',lastMessageAt:'2026-12-24T05:30:00Z'},{id:'group',type:'GROUP',lastMessageAt:'2026-12-24T05:31:00Z'}]:
    options.method==='POST'?{id:'message-1',conversationId:'dialog',direction:'inbound'}:[{id:'message-1',conversationId:'dialog',direction:'inbound',body:'Привет'}];
  return new Response(JSON.stringify(data),{status:200});
};
const {getDirectConversation,openDirectConversation,getChatMessages,searchChatMessages,sendChatMessage,loadDirectDialogs,directConversation,getDirectDialogSummary}=await import('../../core/chat/api.js');
assert.equal((await getDirectConversation('tenant 1')).id,'dialog');
assert.equal((await getChatMessages('tenant 1','dialog'))[0].body,'Привет');
assert.equal((await searchChatMessages('tenant 1','dialog','Привет'))[0].body,'Привет');
await sendChatMessage('tenant 1','dialog',{body:'Привет'});
assert.ok(requests.every(x=>x.authorization==='Bearer test-session'));
assert.ok(requests.every(x=>x.url.startsWith('https://example.invalid/account/contacts/tenant%201/messenger/')));
assert.equal(requests.filter(x=>x.method==='POST').length,1);
assert.deepEqual(JSON.parse(requests.at(-1).body),{body:'Привет',attachments:[]});
assert.throws(()=>directConversation([{id:'empty',type:'DIRECT'},{id:'with-history',type:'DIRECT',lastMessageAt:'2026-12-24T05:30:00Z'}]),/несколько прямых диалогов/);
const asked=[];
const {items,failed}=await loadDirectDialogs([{tenantId:'a'},{tenantId:'b'},{tenantId:'a'},{tenantId:'c'},{}],async id=>{
  asked.push(id);if(id==='c')throw Error('offline');
  return id==='a'?{id:'dialog',lastMessageAt:'2026-12-24T05:30:00Z'}:{id:'empty'};
});
assert.deepEqual(asked,['a','b','c']);assert.equal(items.length,1);assert.deepEqual(failed,['c']);
const previous=globalThis.fetch;
globalThis.fetch=async (url,options)=>{
  assert.match(url,/\/conversations\?includeHistorySummary=true$/);
  assert.equal(options.method||'GET','GET');
  return new Response(JSON.stringify([{id:null,type:'DIRECT',tenantId:'a',pendingDirect:true,body:'Existing notice',lastMessageAt:'2026-12-24T05:30:00Z'}]));
};
const noticeOnly=await getDirectDialogSummary('a');
assert.equal(noticeOnly.id,null);
assert.equal(noticeOnly.body,'Existing notice');
assert.deepEqual((await loadDirectDialogs([{tenantId:'a'}])).items.map(x=>x.conversation),[noticeOnly]);
globalThis.fetch=async()=>new Response(JSON.stringify([{id:'dialog',type:'DIRECT',tenantId:'a'},noticeOnly]));
await assert.rejects(getDirectDialogSummary('a'),/противоречивое состояние/);
let creation=0;
globalThis.fetch=async (url,options)=>{
  if(url.endsWith('/conversations'))return new Response('[]');
  assert.equal(options.method,'POST');assert.match(url,/\/direct$/);creation++;
  return new Response(JSON.stringify({id:'new',tenantId:'a',type:'DIRECT'}));
};
assert.equal(await getDirectConversation('a'),null);
assert.equal(creation,0);
assert.equal((await openDirectConversation('a')).id,'new');
assert.equal(creation,1);

globalThis.fetch=async()=>new Response('{}',{status:200});
await assert.rejects(getChatMessages('a','dialog'));
await assert.rejects(sendChatMessage('a','dialog',{body:'test'}));
globalThis.fetch=previous;
console.log('PASS User Chat API: exact tenant and conversation, one authenticated send, empty contacts excluded, failures explicit');
