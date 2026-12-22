import assert from 'node:assert/strict';

// Model two logins on the SAME browser page and API replies that arrive out of
// order. The real frontend API adapters are imported; no server data is used.
const storage = new Map();
globalThis.localStorage = {
  getItem: (name) => storage.get(name) ?? null,
  setItem: (name, value) => storage.set(name, String(value)),
  removeItem: (name) => storage.delete(name),
};
globalThis.window = new EventTarget();
globalThis.location = { hostname: '127.0.0.1' };
globalThis.__USER_API_BASE__ = 'https://user-session-test.invalid';

let workplaceFixture=[{id:'completed',date:'2026-12-01',payment:{state:'paid'}}];
const counts = new Map();
const held = new Map();
const seenCalls=[];
let invalidSeenReceipt=false;
let invalidHideReceipt=false;
let ownerReceiptMode='ok', bookingReceipt=null;
let financeReceipt={},authReceiptMode=false,authReceipt={};
let personalReminderPayload={},personalSeenReceipt={},recordReminderReceipt={},recordWrites=0;
let calendarTest=false,calendarReceipt={},calendarSyncs=0;const calendarHeld=[];
let pushMode='ok',pushSubscribed=true,pushDeleteCalls=0,pushSaveCalls=0; const pushEndpoint='https://push.invalid/test';
const response = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type':'application/json' },
});
globalThis.fetch = async (url, options = {}) => {
  const path = new URL(url).pathname;
  const token = new Headers(options.headers).get('authorization')?.replace(/^Bearer /, '') || '';
  const method = options.method || 'GET';
  const key = [token, method, path].join(':');
  counts.set(key, (counts.get(key) || 0) + 1);
  if(path==='/account/contacts/t/records/r/reminder'){if(method==='PUT')recordWrites++;return response(recordReminderReceipt);}
  if(path==='/account/personal-reminders'&&method==='GET')return response(personalReminderPayload);
  if(path==='/account/personal-reminders/seen'&&method==='POST')return response(personalSeenReceipt);
  if(calendarTest&&path.startsWith('/account/calendar')){if(path==='/account/calendar/sync'){calendarSyncs++;return await new Promise(resolve=>calendarHeld.push(resolve));}return response(calendarReceipt);}
  if(path==='/account/push/config')return response({enabled:true,publicKey:'dGVzdA'});
  if(path==='/account/push/subscription'&&method==='GET')return response({subscribed:pushSubscribed,enabled:true});
  if(path==='/account/push/subscription'&&method==='PUT'){pushSaveCalls++;if(pushMode==='malformed-save')return response({});if(pushMode==='wrong-save')return response({subscribed:true,endpoint:'https://other.invalid'});pushSubscribed=true;return response({subscribed:true,endpoint:pushEndpoint});}
  if(path==='/account/push/subscription'&&method==='DELETE'){pushDeleteCalls++;if(pushMode==='delete-fail')throw new Error('server offline');if(pushMode==='malformed-delete')return response({});pushSubscribed=false;return response({subscribed:false});}
  if(authReceiptMode)return response(authReceipt);
  if(token==='finance-receipt')return response(financeReceipt);
  if (method === 'POST' && path === '/account/login') {
    const {identifier} = JSON.parse(options.body);
    return response({ accessToken: identifier, account: { id: identifier } });
  }
  if (token === 'profile-old-body' && method === 'GET' && path === '/account/me') {
    return { status: 200, ok: true, json: () => new Promise(resolve => held.set('profile-old-body:json', resolve)) };
  }
  if (token.startsWith('profile-old-') && (path === '/account/me' || path === '/account/contacts/test/personal-account')) {
    return await new Promise(resolve => held.set(key, resolve));
  }
  if (method === 'POST' && path === '/account/journal-hidden-records') {
    const body=JSON.parse(options.body);
    return response(invalidHideReceipt?{hidden:true}:{hidden:true,...body});
  }
  if (method === 'GET' && path === '/account/journal-hidden-records') return await new Promise(resolve => held.set(key, resolve));
  if (method === 'GET' && path === '/account/service-unseen') return await new Promise(resolve => held.set(key, resolve));
  if (method === 'POST' && path === '/account/service-unseen/seen') {
    const body=JSON.parse(options.body); seenCalls.push(body);
    return response(invalidSeenReceipt?{}:{seen:0,...body});
  }
  if(token==='history-test'&&method==='GET'&&path==='/account/records')return await new Promise(resolve=>held.set(key,resolve));
  if(token==='history-test'&&method==='GET'&&path.endsWith('/workplaces/place/history'))return response(workplaceFixture);
  if (method === 'GET' && path === '/account/me') return response({ id: token });
  if (token === 'user-note-race' && method === 'GET' && path === '/account/notes') {
    return await new Promise(resolve => held.set(key, resolve));
  }
  if (token === 'user-C' && method === 'GET' && ['/account/events','/account/notes'].includes(path)) {
    return await new Promise((resolve) => held.set(path, resolve));
  }
  if(token.startsWith('owner-receipt-')&&method==='GET'&&['/account/events','/account/notes'].includes(path))return response(ownerReceiptMode==='bad'?{}:[]);
  if (method === 'GET' && path === '/account/events')
    return response([{id:token+'-event',date:'2026-11-13',from:'12:00',to:'13:00',title:'Событие '+token}]);
  if (method === 'GET' && path === '/account/notes')
    return response([{id:token+'-note',date:'2026-11-13',title:'Заметка '+token}]);
  if (method === 'PUT' && path.startsWith('/account/events/')) {
    const body=JSON.parse(options.body);
    return response(token.startsWith('owner-receipt-')&&ownerReceiptMode==='bad'?{}:token.startsWith('owner-receipt-')&&ownerReceiptMode==='wrong'?{...body.event,id:'foreign'}:body.event);
  }
  if (method === 'PUT' && path.startsWith('/account/notes/')) {
    const body=JSON.parse(options.body);
    return response(token.startsWith('owner-receipt-')&&ownerReceiptMode==='bad'?{}:token.startsWith('owner-receipt-')&&ownerReceiptMode==='wrong'?{...body.note,id:'foreign'}:body.note);
  }
  if(method==='DELETE'&&(path.startsWith('/account/events/')||path.startsWith('/account/notes/')))return response(token.startsWith('owner-receipt-')&&ownerReceiptMode==='bad'?{}:{ok:true});
  if(method==='POST'&&['/account/contacts/test/records','/account/professionals/test/records'].includes(path))return response(bookingReceipt);
  return response({});
};

const events = await import('../../core/event/account-owner.js');
const notes = await import('../../core/note/account-owner.js');
const account = await import('../../core/account/index.js');

const use = (token) => storage.set('user.account.token', token);
const eventIds = () => events.getAccountEvents().map(x => x.id);
const noteIds = () => notes.getAccountNotes().map(x => x.id);

use('user-A');
await Promise.all([
  events.loadAccountEvents(), events.loadAccountEvents(),
  notes.loadAccountNotes(), notes.loadAccountNotes(),
]);
assert.deepEqual(eventIds(), ['user-A-event']);
assert.deepEqual(noteIds(), ['user-A-note']);
assert.equal(counts.get('user-A:GET:/account/events'), 1, 'Parallel event loads must coalesce');
assert.equal(counts.get('user-A:GET:/account/notes'), 1, 'Parallel note loads must coalesce');

use('user-B');
assert.deepEqual(eventIds(), [], 'New login must never see previous account events');
assert.deepEqual(noteIds(), [], 'New login must never see previous account notes');
assert.equal(events.getAccountEvent('user-A-event'), null);
assert.equal(notes.getAccountNote('user-A-note'), null);
assert.equal(events.accountEventsLoaded(), false);
assert.equal(notes.accountNotesLoaded(), false);
await Promise.all([events.loadAccountEvents(), notes.loadAccountNotes()]);
assert.deepEqual(eventIds(), ['user-B-event']);
assert.deepEqual(noteIds(), ['user-B-note']);
await Promise.all([events.loadAccountEvents(), notes.loadAccountNotes()]);
assert.equal(counts.get('user-B:GET:/account/events'), 1, 'Cached event GET must not duplicate');
assert.equal(counts.get('user-B:GET:/account/notes'), 1, 'Cached note GET must not duplicate');

// A slow reply from C must be discarded after D logs in, even if D's new
// request finishes first. Logout also wipes already loaded rows immediately.
use('user-C');
const oldEventLoad = events.loadAccountEvents();
const oldNoteLoad = notes.loadAccountNotes();
assert.equal(held.size, 2, 'Both old-session requests must be pending');
window.dispatchEvent(new Event('user:auth-logout'));
storage.delete('user.account.token');
assert.deepEqual(eventIds(), []);
assert.deepEqual(noteIds(), []);
use('user-D');
await Promise.all([events.loadAccountEvents(), notes.loadAccountNotes()]);
assert.deepEqual(eventIds(), ['user-D-event']);
assert.deepEqual(noteIds(), ['user-D-note']);
held.get('/account/events')(response([{id:'user-C-event',date:'2026-11-13'}]));
held.get('/account/notes')(response([{id:'user-C-note',date:'2026-11-13'}]));
await Promise.all([oldEventLoad,oldNoteLoad]);
assert.deepEqual(eventIds(), ['user-D-event'], 'Late C response may not replace D events');
assert.deepEqual(noteIds(), ['user-D-note'], 'Late C response may not replace D notes');

// PUT creates have client-owned IDs: a single confirmed save yields one row.
// A second account never inherits that saved row.
await events.createAccountEvent({ title:'Одно событие', date:'2026-11-13', from:'10:00',to:'11:00' });
await notes.createAccountNote({ title:'Одна заметка', date:'2026-11-13' });
assert.equal(new Set(eventIds()).size,eventIds().length);
assert.equal(new Set(noteIds()).size,noteIds().length);
use('user-E');
assert.deepEqual(eventIds(), []);
assert.deepEqual(noteIds(), []);
console.log('PASS: User events/notes cache isolation across logins and logout, coalesced GETs, late replies, unique saved rows');

// Delayed responses from a previous account cannot affect the current login.
const loginAs = (id) => account.loginGlobalAccount(id, 'synthetic');
const checkNewAccount = async (id) => {
  assert.equal(account.getAccountToken(), id);
  assert.equal((await account.getGlobalAccount()).id, id, 'New account cache remains authoritative');
};
const exerciseOldResponse = async ({ token, run, key, reply, newId }) => {
  use(token);
  const old = run();
  const rejected = assert.rejects(old, /Сеанс изменился/);
  assert.equal(typeof held.get(key), 'function', 'Old-session request has started');
  await loginAs(newId);
  held.get(key)(reply);
  await rejected;
  await checkNewAccount(newId);
};
await exerciseOldResponse({
  token:'profile-old-update', run:() => account.updateGlobalAccount({name:'Other account'}),
  key:'profile-old-update:PUT:/account/me', reply:response({id:'profile-old-update'}), newId:'profile-new-update',
});
await exerciseOldResponse({
  token:'profile-old-401', run:() => account.getGlobalAccount(),
  key:'profile-old-401:GET:/account/me', reply:response({message:'Истёк сеанс'},401), newId:'profile-new-401',
});
await exerciseOldResponse({
  token:'profile-old-delete', run:() => account.deleteGlobalAccount(),
  key:'profile-old-delete:DELETE:/account/me', reply:response({deleted:true}), newId:'profile-new-delete',
});
await exerciseOldResponse({
  token:'profile-old-ledger', run:() => account.getGlobalContactPersonalAccount('test'),
  key:'profile-old-ledger:GET:/account/contacts/test/personal-account', reply:response({balance:999}), newId:'profile-new-ledger',
});
use('profile-old-body');
const oldBody = account.getGlobalAccount();
const rejectedBody = assert.rejects(oldBody, /Сеанс изменился/);
for (let tick = 0; tick < 30 && !held.has('profile-old-body:json'); tick++) await Promise.resolve();
assert.equal(typeof held.get('profile-old-body:json'), 'function');
await loginAs('profile-new-body');
held.get('profile-old-body:json')({id:'profile-old-body'});
await rejectedBody;
await checkNewAccount('profile-new-body');
use('profile-old-same-token');
const oldSameToken = account.updateGlobalAccount({name:'Before logout'});
const rejectedSameToken = assert.rejects(oldSameToken, /Сеанс изменился/);
account.clearAccount();
await loginAs('profile-old-same-token');
held.get('profile-old-same-token:PUT:/account/me')(response({id:'stale-same-token'}));
await rejectedSameToken;
await checkNewAccount('profile-old-same-token');
console.log('PASS: User rejects stale account profile, 401, deletion, ledger and delayed JSON after a new session, including reused token');

// A confirmed save must not disappear or reappear from an older GET.
use('user-note-race');
const noteLoad = notes.loadAccountNotes();
const createdNote = await notes.createAccountNote({id:'new-note', title:'Новая заметка'});
const snapshotNote = {id:'snapshot-note',title:'Прежняя заметка',date:'2026-11-13'};
held.get('user-note-race:GET:/account/notes')(response([snapshotNote]));
await noteLoad;
assert.deepEqual(new Set(noteIds()), new Set([snapshotNote.id, createdNote.id]), 'New note survives an old history GET');
const refreshNotes = notes.loadAccountNotes({force:true});
await notes.updateAccountNote(snapshotNote.id, {title:'Исправленная заметка'});
await notes.removeAccountNote(createdNote.id);
held.get('user-note-race:GET:/account/notes')(response([snapshotNote,createdNote]));
await refreshNotes;
assert.equal(notes.getAccountNote(snapshotNote.id)?.title, 'Исправленная заметка');
assert.equal(notes.getAccountNote(createdNote.id), null, 'Deleted note does not return from stale GET');
console.log('PASS: confirmed note creation, edit and deletion survive older in-flight history snapshots');

const hidden = await import('../../core/notifications/service-unseen.js');
const appBadge = await import('../../core/notifications/app-badge.js');
use('user-hidden-A');
assert.equal(hidden.journalHiddenSnapshot(), null);
const hideLoad = hidden.loadJournalHiddenRecords();
const sameHideLoad = hidden.loadJournalHiddenRecords();
assert.equal(counts.get('user-hidden-A:GET:/account/journal-hidden-records'), 1);
invalidHideReceipt=true;
await assert.rejects(hidden.hideJournalRecord('t','unconfirmed'),/Сервер не подтвердил/);
invalidHideReceipt=false;
await hidden.hideJournalRecord('t','new-hidden');
held.get('user-hidden-A:GET:/account/journal-hidden-records')(response({items:[{tenantId:'t',recordId:'saved-hidden'}]}));
const exclusions = [{tenantId:'t',recordId:'new-hidden'},{tenantId:'t',recordId:'saved-hidden'}];
assert.deepEqual(await hideLoad, exclusions);
assert.deepEqual(await sameHideLoad, exclusions);
assert.deepEqual(hidden.journalHiddenSnapshot(), exclusions);
const malformed = hidden.loadJournalHiddenRecords();
const malformedRejected = assert.rejects(malformed, /Не удалось проверить скрытые записи/);
held.get('user-hidden-A:GET:/account/journal-hidden-records')(response({})); await malformedRejected;
assert.deepEqual(hidden.journalHiddenSnapshot(), exclusions);
use('user-hidden-B');
assert.equal(hidden.journalHiddenSnapshot(), null);
const initialFailure = hidden.loadJournalHiddenRecords();
const failed = assert.rejects(initialFailure, /Не удалось/);
held.get('user-hidden-B:GET:/account/journal-hidden-records')(response({})); await failed;
assert.equal(hidden.journalHiddenSnapshot(), null);
const b = hidden.loadJournalHiddenRecords();
held.get('user-hidden-B:GET:/account/journal-hidden-records')(response({items:[]}));
assert.deepEqual(await b, []);
console.log('PASS: hidden record exclusions coalesce, survive stale snapshots, preserve on invalid result and isolate accounts');

use('user-seen');
const notice = {id:'notice',recordIds:['r'],entityType:'record',entityId:'r',tenantId:'tenant-A',createdAt:'2026-12-20'};
const seenKey = 'user-seen:GET:/account/service-unseen';
let seenRefresh = hidden.refreshServiceUnseen();
held.get(seenKey)(response({items:[notice]})); await seenRefresh;
assert.equal(hidden.getServiceUnseenState().total,1);
seenRefresh = hidden.refreshServiceUnseen();
assert.equal(await hidden.markRecordsSeen(['r'],{tenantId:'tenant-A'}),true);
assert.equal(hidden.getServiceUnseenState().total,0);
held.get(seenKey)(response({items:[notice]})); await seenRefresh;
assert.equal(hidden.getServiceUnseenState().total,0,'Old notification list cannot undo acknowledged read');
seenRefresh = hidden.refreshServiceUnseen();
held.get(seenKey)(response({items:[{...notice,id:'future-reminder'}]})); await seenRefresh;
assert.equal(hidden.getServiceUnseenState().total,1,'A later reminder is independent');
const other={...notice,tenantId:'tenant-B',id:'notice-B'};
seenRefresh=hidden.refreshServiceUnseen();
held.get(seenKey)(response({items:[notice,other]})); await seenRefresh;
assert.equal(await hidden.markRecordsSeen(['r']),false);
assert.equal(hidden.getServiceUnseenState().total,2);
invalidSeenReceipt = true;
assert.equal(await hidden.markRecordsSeen(['r'],{tenantId:'tenant-A'}),false);
assert.equal(hidden.getServiceUnseenState().total,2);
invalidSeenReceipt = false;
seenRefresh=hidden.refreshServiceUnseen();
assert.equal(await hidden.markRecordsSeen(['r'],{tenantId:'tenant-A'}),true);
assert.deepEqual(seenCalls.at(-1),{tenantId:'tenant-A',recordIds:['r']});
assert.deepEqual(hidden.getServiceUnseenState().items.map(i=>i.id),['notice-B']);
held.get(seenKey)(response({items:[notice,other]})); await seenRefresh;
assert.deepEqual(hidden.getServiceUnseenState().items.map(i=>i.id),['notice-B']);
seenRefresh=hidden.refreshServiceUnseen(); held.get(seenKey)(response({})); await seenRefresh;
assert.deepEqual(hidden.getServiceUnseenState().items.map(i=>i.id),['notice-B']);
appBadge.publishChatUnreadCount(2);
assert.equal(appBadge.getApplicationBadgeCount(),3);
await loginAs('user-seen-new');
assert.equal(hidden.getServiceUnseenState().total,0);
assert.deepEqual(hidden.getServiceUnseenState().items,[]);
assert.equal(appBadge.getApplicationBadgeCount(),0);
console.log('PASS: confirmed service acknowledgement survives old GET; tenant isolation, malformed receipts and login reset');

use('history-test');const historyKey='history-test:GET:/account/records';
let global=account.getGlobalAccountRecords();let malformedHistory=assert.rejects(global,/Не удалось загрузить историю/);held.get(historyKey)(response({}));await malformedHistory;
const fallback=[{id:'completed',tenantId:'tenant',workplaceId:'place',date:'2026-12-01',payment:{state:'due'}},{id:'future',tenantId:'tenant',workplaceId:'place',date:'2027-01-01'},{id:'foreign',tenantId:'other',workplaceId:'place',date:'2027-01-01'}];
let partial;let merged=account.getGlobalContactWorkplaceHistory('tenant','place',null,{fallbackAccountRecords:fallback,onScopedHistory:rows=>partial=rows});let failedHistory=assert.rejects(merged);held.get(historyKey)(response({message:'Temporary'},503));await failedHistory;
assert.deepEqual(partial.map(x=>x.id),['completed'],'Only verified scoped rows are visible while global snapshot failed');assert.equal(partial.find(x=>x.id==='completed').payment.state,'paid');
merged=account.getGlobalContactWorkplaceHistory('tenant','place');held.get(historyKey)(response([{id:'fresh',tenantId:'tenant',workplaceId:'place',date:'2027-02-01'}]));assert.deepEqual((await merged).map(x=>x.id),['fresh','completed']);
const oldRows=[{id:'completed',tenantId:'tenant',workplaceId:'place',date:'2026-12-01',payment:{state:'due'}},{id:'deleted-old',tenantId:'tenant',workplaceId:'place',date:'2026-12-01'},{id:'moved',tenantId:'tenant',workplaceId:'place',date:'2026-12-01'}];
workplaceFixture=[{id:'completed',date:'2026-12-01',payment:{state:'paid'}},{id:'moved',date:'2026-12-01'},{id:'scoped-only',date:'2026-11-01'}];
let latestAccount;
merged=account.getGlobalContactWorkplaceHistory('tenant','place',oldRows,{onAccountRecords:rows=>latestAccount=rows});
held.get(historyKey)(response([{id:'completed',tenantId:'tenant',workplaceId:'place',date:'2026-12-01',payment:{state:'paid'}},{id:'moved',tenantId:'tenant',workplaceId:'other',date:'2026-12-01'},{id:'new-future',tenantId:'tenant',workplaceId:'place',date:'2027-01-01'},{id:'completed',tenantId:'foreign',workplaceId:'other',date:'2027-01-01'}]));
const renewed=await merged;
assert.deepEqual(renewed.map(x=>x.id),['new-future','completed','scoped-only']);
assert.equal(renewed.find(x=>x.id==='completed').payment.state,'paid');
assert.equal(latestAccount.length,4);assert.ok(!renewed.some(x=>x.id==='deleted-old'||x.id==='moved'));
console.log('PASS history fresh account snapshot after external paid/moved/deleted operation, exact tenant and scoped-only retained, transient preserves only verified scoped rows');

for(const [kind,owner,suffix] of [['event',events,'Event'],['note',notes,'Note']]){
 use('owner-receipt-'+kind); const actions=owner['account'+suffix+'Actions'];const id=actions.newId();const get=owner['getAccount'+suffix+'s'],load=owner['loadAccount'+suffix+'s'];
 ownerReceiptMode='bad';await assert.rejects(actions.create({id,title:'Тест'}),/Сервер не подтвердил/);assert.equal(get().length,0);
 ownerReceiptMode='ok';assert.equal((await actions.create({id,title:'Тест'})).id,id);assert.equal(get().length,1);
 ownerReceiptMode='wrong';await assert.rejects(actions.update(id,{title:'Changed'}),/Сервер не подтвердил/);assert.equal(get()[0].title,'Тест');
 ownerReceiptMode='bad';await assert.rejects(actions.remove(id),/Сервер не подтвердил/);assert.equal(get().length,1);await assert.rejects(load({force:true}),/Не удалось загрузить/);assert.equal(get().length,1);
 ownerReceiptMode='ok';await actions.remove(id);assert.equal(get().length,0);
}
const bookingApi=await import('../../core/record/platform-api.js');use('booking-receipt');bookingReceipt={};await assert.rejects(bookingApi.createContactRecord('test',{}),bookingApi.UnconfirmedRecordCreation);await assert.rejects(bookingApi.createParticipantRecord('test',{}),bookingApi.UnconfirmedRecordCreation);
bookingReceipt={recordId:'r',recordIds:['other']};await assert.rejects(bookingApi.createContactRecord('test',{}),bookingApi.UnconfirmedRecordCreation);
bookingReceipt={recordId:'r',recordIds:['r','r']};await assert.rejects(bookingApi.createParticipantRecord('test',{}),bookingApi.UnconfirmedRecordCreation);
bookingReceipt={recordId:'r',recordIds:['r']};assert.deepEqual(await bookingApi.createContactRecord('test',{}),bookingReceipt);bookingReceipt={recordId:'r',recordIds:['r','s']};assert.deepEqual(await bookingApi.createParticipantRecord('test',{}),bookingReceipt);
console.log('PASS event/note write/delete receipts and record-list validation; valid self/group receipts unchanged');

use('finance-receipt');
await assert.rejects(account.getGlobalContactPersonalAccount('t'),/Личный счёт/);await assert.rejects(account.getGlobalContactDeposit('t','d'),/депозит/);await assert.rejects(account.getGlobalContactRecord('t','r'),/чек/);await assert.rejects(account.getGlobalAccountContact('t'),/контакт/);await assert.rejects(account.deleteGlobalAccountRelationship('t'),/подтвердил/);await assert.rejects(account.deleteGlobalAccount(),/подтвердил/);assert.equal(account.getAccountToken(),'finance-receipt');await assert.rejects(account.changeGlobalAccountPassword('a','b'),/подтвердил/);await assert.rejects(account.setContactNotificationChannel('t','PUSH',false),/подтвердил/);
financeReceipt={balance:0,debtTotal:0,spendLimitPercent:100,movements:[],debts:[]};assert.deepEqual(await account.getGlobalContactPersonalAccount('t'),financeReceipt);
financeReceipt={...financeReceipt,movements:[{id:'m',kind:'funding',direction:'IN',amount:1200,balanceAfter:1200,occurredAt:'2026-12-22T10:00:00Z'}],balance:1200};assert.deepEqual(await account.getGlobalContactPersonalAccount('t'),financeReceipt);
financeReceipt={...financeReceipt,movements:[{id:'m',kind:'funding',direction:'IN',amount:null,balanceAfter:1200,occurredAt:'2026-12-22T10:00:00Z'}]};await assert.rejects(account.getGlobalContactPersonalAccount('t'),/Личный счёт/);
financeReceipt={depositId:'wrong',terms:{},fundedAmount:0,balance:0,status:'pending',history:[]};await assert.rejects(account.getGlobalContactDeposit('t','d'),/депозит/);financeReceipt={...financeReceipt,depositId:'d'};assert.deepEqual(await account.getGlobalContactDeposit('t','d'),financeReceipt);
financeReceipt={...financeReceipt,history:[{operationId:'op',kind:'deposit-funding',direction:'IN',amount:500,balanceAfter:500,occurredAt:'2026-12-22T10:00:00Z'}],fundedAmount:500,balance:500,status:'active'};assert.deepEqual(await account.getGlobalContactDeposit('t','d'),financeReceipt);
financeReceipt={id:'wrong',procedures:[]};await assert.rejects(account.getGlobalContactRecord('t','r'),/чек/);financeReceipt={id:'r',tenantId:'wrong',procedures:[]};await assert.rejects(account.getGlobalContactRecord('t','r'),/чек/);financeReceipt={id:'r',procedures:[],finance:null,payment:{state:'due'}};assert.deepEqual(await account.getGlobalContactRecord('t','r'),financeReceipt);
financeReceipt={tenantId:'wrong',profile:{},programs:[],workplaces:[]};await assert.rejects(account.getGlobalAccountContact('t'),/контакт/);financeReceipt={tenantId:'t',profile:{},programs:[],workplaces:[]};assert.deepEqual(await account.getGlobalAccountContact('t'),financeReceipt);
financeReceipt={enabled:false};assert.deepEqual(await account.setContactNotificationChannel('t','PUSH',false),financeReceipt);financeReceipt={changed:true};assert.deepEqual(await account.changeGlobalAccountPassword('a','b'),financeReceipt);financeReceipt={deleted:true};assert.deepEqual(await account.deleteGlobalAccountRelationship('t'),financeReceipt);assert.deepEqual(await account.deleteGlobalAccount(),financeReceipt);assert.equal(account.getAccountToken(),'');
console.log('PASS financial details preserve real zero/paid values and reject malformed identities/amounts; mutations require exact receipts');

authReceiptMode=true;use('auth-receipt');authReceipt={};await assert.rejects(account.getGlobalAccount(),/Не удалось открыть аккаунт/);assert.equal(account.getAccountToken(),'auth-receipt');authReceipt={id:'A',name:'Old'};assert.deepEqual(await account.getGlobalAccount(),authReceipt);
authReceipt={};await assert.rejects(account.updateGlobalAccount({name:'New'}),/подтвердил/);assert.equal((await account.getGlobalAccount()).name,'Old');authReceipt={id:'B',name:'Wrong'};await assert.rejects(account.updateGlobalAccount({name:'New'}),/подтвердил/);assert.equal((await account.getGlobalAccount()).id,'A');authReceipt={id:'A',name:'New'};assert.deepEqual(await account.updateGlobalAccount({name:'New'}),authReceipt);
authReceipt={accessToken:'B-token'};await assert.rejects(account.loginGlobalAccount('B','secret'),/подтвердил/);assert.equal(account.getAccountToken(),'auth-receipt');authReceipt={accessToken:'B-token',account:{id:'B'}};assert.deepEqual(await account.loginGlobalAccount('B','secret'),authReceipt);
authReceipt={};await assert.rejects(account.registerGlobalAccount({}),/подтвердил/);assert.equal(account.getAccountToken(),'B-token');authReceipt={accessToken:'C-token',account:{id:'C'}};assert.deepEqual(await account.registerGlobalAccount({}),authReceipt);assert.equal(account.getAccountToken(),'C-token');
authReceipt={};await assert.rejects(account.getAccountTerms(),/Не удалось/);await assert.rejects(account.getGlobalAccountPlatformState(),/Не удалось/);const doc={key:'account-terms',title:'Условия',version:2,content:'Текст действующих условий'};authReceipt=doc;assert.deepEqual(await account.getAccountTerms(),doc);
authReceipt={accepted:false,document:doc,acceptedVersion:1};assert.equal((await account.getGlobalAccountPlatformState()).accepted,false);await assert.rejects(account.acceptGlobalAccountTerms({key:doc.key,version:2}),/подтвердил/);authReceipt={accepted:true,document:doc,acceptedVersion:1};await assert.rejects(account.acceptGlobalAccountTerms({key:doc.key,version:2}),/подтвердил/);authReceipt={accepted:true,document:doc,acceptedVersion:2};assert.deepEqual(await account.acceptGlobalAccountTerms({key:doc.key,version:2}),authReceipt);authReceipt={accepted:true,document:{...doc,version:3},acceptedVersion:2};assert.deepEqual(await account.acceptGlobalAccountTerms({key:doc.key,version:2}),authReceipt);
console.log('PASS auth profile and legal receipts preserve current session, reject false success');

const resetApi=await import('../../core/account/password-reset.js'),emailApi=await import('../../core/account/email.js');
authReceipt={};await assert.rejects(resetApi.requestAccountPasswordReset('fixture@example.org'));await assert.rejects(resetApi.confirmAccountPasswordReset('fixture-token','fixture-password'));await assert.rejects(emailApi.getAccountEmailVerification());await assert.rejects(emailApi.confirmAccountEmailVerification('fixture-token'));
authReceipt={accepted:true};assert.deepEqual(await resetApi.requestAccountPasswordReset('fixture@example.org'),authReceipt);
authReceipt={changed:true};assert.deepEqual(await resetApi.confirmAccountPasswordReset('fixture-token','fixture-password'),authReceipt);
authReceipt={verified:false,email:''};assert.deepEqual(await emailApi.getAccountEmailVerification(),authReceipt);
authReceipt={verified:true,email:'fixture@example.org'};assert.deepEqual(await emailApi.confirmAccountEmailVerification('fixture-token'),authReceipt);
console.log('PASS recovery and email adapters require actual confirmation');

const docA={documentId:'pdn',documentVersion:1,accepted:true};
const docB={documentId:'second',documentVersion:2,accepted:false};
authReceipt={};await assert.rejects(account.getAccountConsentState('t'),/согласия/);await assert.rejects(account.submitAccountConsents('t',[docA]),/подтвердил/);await assert.rejects(account.revokeAccountConsent('t','pdn'),/подтвердил/);
authReceipt={pdnActive:true,consents:[{...docA,accepted:false},docB]};await assert.rejects(account.submitAccountConsents('t',[docA]),/подтвердил/);
authReceipt={pdnActive:true,consents:[{...docA,documentVersion:2},docB]};await assert.rejects(account.submitAccountConsents('t',[docA]),/подтвердил/);
authReceipt={pdnActive:true,consents:[docA,docB]};assert.deepEqual(await account.getAccountConsentState('t'),authReceipt);assert.deepEqual(await account.submitAccountConsents('t',[docA]),authReceipt);await assert.rejects(account.revokeAccountConsent('t','pdn'),/подтвердил/);
authReceipt={pdnActive:false,consents:[{...docA,accepted:false},docB]};assert.deepEqual(await account.revokeAccountConsent('t','pdn'),authReceipt);assert.deepEqual(await account.submitAccountConsents('t',[]),authReceipt);
authReceipt={};await assert.rejects(account.getContactNotificationChannels('t'),/каналы/);
authReceipt={push:true,email:false};assert.deepEqual(await account.getContactNotificationChannels('t'),authReceipt);
console.log('PASS consent document version, acceptance and revocation exact receipt, contact channel state');

authReceiptMode=false;const pushToken='h.'+Buffer.from(JSON.stringify({sub:'push-user'})).toString('base64url')+'.x';use(pushToken);
globalThis.Notification={permission:'granted',requestPermission:async()=> 'granted'};window.Notification=globalThis.Notification;window.PushManager=function(){};window.setTimeout=globalThis.setTimeout;
let unsubscribeCalls=0,holdRegistration=false,releaseRegistration;const subscription={endpoint:pushEndpoint,toJSON:()=>({endpoint:pushEndpoint,keys:{auth:'fake',p256dh:'fake'}}),unsubscribe:async()=>{unsubscribeCalls++;return false;}};const registration={pushManager:{getSubscription:async()=>subscription,subscribe:async()=>subscription}};
Object.defineProperty(globalThis,'navigator',{value:{serviceWorker:{ready:Promise.resolve(registration),getRegistration:async()=>holdRegistration?new Promise(r=>releaseRegistration=r):registration,register:async()=>registration}},configurable:true});
const webPush=await import('../../core/notifications/web-push.js');assert.equal((await webPush.getWebPushState()).subscribed,true);
pushMode='malformed-save';await assert.rejects(webPush.enableWebPush(),/не подтвердил Push/);pushMode='wrong-save';await assert.rejects(webPush.enableWebPush(),/не подтвердил Push/);
pushMode='delete-fail';await assert.rejects(webPush.disableWebPush(),/server offline/);assert.equal(unsubscribeCalls,0);assert.equal(webPush.webPushOptedOut(),false);assert.equal(pushSubscribed,true);
pushMode='malformed-delete';await assert.rejects(webPush.disableWebPush(),/не подтвердил отключение/);assert.equal(unsubscribeCalls,0);assert.equal(webPush.webPushOptedOut(),false);
pushMode='ok';holdRegistration=true;const oldDevice=webPush.disableWebPush();const staleDevice=assert.rejects(oldDevice,/Сеанс изменился/);for(let n=0;n<100&&!releaseRegistration;n++)await Promise.resolve();assert.equal(typeof releaseRegistration,'function');let beforeDelete=pushDeleteCalls;account.clearAccount();await loginAs(pushToken);assert.equal(account.getAccountToken(),pushToken);releaseRegistration(registration);await staleDevice;assert.equal(pushDeleteCalls,beforeDelete);assert.equal(unsubscribeCalls,0);assert.equal(webPush.webPushOptedOut(),false);
holdRegistration=false;await webPush.disableWebPush();assert.equal(unsubscribeCalls,1);assert.equal(pushSubscribed,false);assert.equal(webPush.webPushOptedOut(),true);
pushMode='malformed-save';await assert.rejects(webPush.enableWebPush(),/не подтвердил Push/);assert.equal(webPush.webPushOptedOut(),true,'prior manual opt-out restored after failed enable');pushMode='ok';await webPush.enableWebPush();assert.equal(webPush.webPushOptedOut(),false);assert.equal(pushSubscribed,true);
Notification.permission='denied';pushMode='delete-fail';await assert.rejects(webPush.syncWebPush(),/server offline/);assert.equal(unsubscribeCalls,1);assert.equal(pushSubscribed,true);pushMode='ok';const denied=await webPush.syncWebPush();assert.equal(denied.subscribed,false);assert.equal(unsubscribeCalls,2);assert.equal(pushSubscribed,false);
console.log('PASS Push receipts, failed disable preserves actual state, prior manual opt-out, same-token logout, denied cleanup');

calendarTest=true;use('calendar-A');const calendars=await import('../../core/calendar-sync/account.js');let navigated='';window.location={assign:url=>{navigated=url;}};
calendarReceipt={};await assert.rejects(calendars.getAccountCalendarStatus(),/Не удалось/);
calendarReceipt={url:'https://evil.invalid/o/oauth2/v2/auth'};await assert.rejects(calendars.beginGoogleCalendarConnection(),/не вернул/);assert.equal(navigated,'');
calendarReceipt={url:'https://accounts.google.com/o/oauth2/v2/auth?fixture=true'};await calendars.beginGoogleCalendarConnection();assert.equal(navigated,calendarReceipt.url);
const google={provider:'google',available:true,connected:false,exportCalendarId:'',calendars:[],platformEnabled:true};const yandex={provider:'yandex',available:true,connected:false,exportCalendarId:'',calendars:[],platformEnabled:true};
calendarReceipt={google,yandex};assert.deepEqual(await calendars.getAccountCalendarStatus(),calendarReceipt);await assert.rejects(calendars.connectYandexCalendar({login:'fixture',password:'fake'}),/не подтвердил/);
calendarReceipt={google,yandex:{...yandex,connected:true,exportCalendarId:'cal',calendars:[{id:'cal',name:'Календарь',enabled:true,writable:true,primary:true,export:true}]}};
assert.deepEqual(await calendars.connectYandexCalendar({login:'fixture',password:'fake'}),calendarReceipt);assert.deepEqual(await calendars.setAccountCalendarExport('yandex','cal'),calendarReceipt);await assert.rejects(calendars.setAccountCalendarExport('yandex','other'),/не подтвердил/);await assert.rejects(calendars.disconnectAccountCalendar('yandex'),/не подтвердил/);calendarReceipt={google,yandex};assert.deepEqual(await calendars.disconnectAccountCalendar('yandex'),calendarReceipt);
let oldCalendar=calendars.syncAccountCalendars();const rejectedCalendar=assert.rejects(oldCalendar,/Сеанс изменился/);assert.equal(calendarSyncs,1);account.clearAccount();await loginAs('calendar-A');let freshCalendar=calendars.syncAccountCalendars();assert.equal(calendarSyncs,2);calendarHeld[1](response({connected:1,synced:1,errors:[]}));await freshCalendar;calendarHeld[0](response({connected:1,synced:1,errors:[]}));await rejectedCalendar;assert.equal((await calendars.syncAccountCalendars()).skipped,true);
await loginAs('calendar-B');let nextCalendar=calendars.syncAccountCalendars();calendarHeld[2](response({}));await assert.rejects(nextCalendar,/не подтвердил/);nextCalendar=calendars.syncAccountCalendars();calendarHeld[3](response({connected:1,synced:0,errors:[{provider:'google',message:'failed'}]}));await nextCalendar;nextCalendar=calendars.syncAccountCalendars();calendarHeld[4](response({connected:1,synced:1,errors:[]}));await nextCalendar;assert.equal(calendarSyncs,5);
console.log('PASS calendar status and exact mutation acknowledgement, OAuth origin, independent session sync and partial failure retry');

await loginAs('reminder-same-token');const reminders=await import('../../core/notifications/personal-reminders.js');
const reminderNotice={id:'11111111-1111-1111-1111-111111111111',entityType:'event',entityId:'e',title:'Тест',createdAt:'2026-12-22'};personalReminderPayload={items:[reminderNotice]};await reminders.refreshPersonalReminders();assert.equal(reminders.personalReminders().length,1);await reminders.markPersonalRemindersSeen([reminderNotice.id]);assert.equal(reminders.personalReminders()[0].readAt,'');personalSeenReceipt={ok:true};await reminders.markPersonalRemindersSeen([reminderNotice.id]);assert.ok(reminders.personalReminders()[0].readAt);
const realNow=Date.now;try{Date.now=()=>realNow()+60_000;personalReminderPayload={};await reminders.refreshPersonalReminders();assert.equal(reminders.personalReminders().length,1);}finally{Date.now=realNow;}
account.clearAccount();await loginAs('reminder-same-token');assert.deepEqual(reminders.personalReminders(),[]);
console.log('PASS personal reminder malformed read and seen receipt, same-token logout');
await loginAs('user-seen-same-token');const sameSeenKey='user-seen-same-token:GET:/account/service-unseen';const staleSeen=hidden.refreshServiceUnseen();const staleResolve=held.get(sameSeenKey);account.clearAccount();await loginAs('user-seen-same-token');assert.equal(hidden.getServiceUnseenState().total,0);const freshSeen=hidden.refreshServiceUnseen();const freshResolve=held.get(sameSeenKey);assert.notEqual(staleResolve,freshResolve);freshResolve(response({items:[notice]}));await freshSeen;staleResolve(response({items:[other]}));await staleSeen;assert.deepEqual(hidden.getServiceUnseenState().items.map(i=>i.id),[notice.id]);
console.log('PASS same-token service unseen requests isolate old session');
authReceiptMode=true;use('photo-receipt');authReceipt={id:'photo-A',profileData:{photo:'old'}};await account.getGlobalAccount();authReceipt={id:'photo-A',profileData:{photo:'bad-truncated'}};await assert.rejects(account.updateGlobalAccount({profileData:{photo:'new'}}),/не подтвердил сохранение фото/);assert.equal((await account.getGlobalAccount()).profileData.photo,'old');authReceipt={id:'photo-A',profileData:{photo:''}};assert.deepEqual(await account.updateGlobalAccount({profileData:{photo:''}}),authReceipt);
console.log('PASS mismatched photo receipt preserves prior known cache; explicit removal confirmed');

authReceiptMode=false;await loginAs('record-reminder-token');
const {readFile:readReminderSource}=await import('node:fs/promises');
const journalSource=await readReminderSource(new URL('../../user/journal.js',import.meta.url),'utf8');
const reminderSource=journalSource.slice(journalSource.indexOf('function validReminderOffsets'),journalSource.indexOf('export function openUserRecordActions'));
let reminderEditor=null,reminderNotices=[];
const openReminder=new Function('accountSession','assertAccountSession','recordId','userRecordReminderPath','accountRequest','openNotice','openPersonalReminderEditor',reminderSource+'\nreturn openUserRecordReminder;')(account.accountSession,account.assertAccountSession,r=>r.id,()=>'/account/contacts/t/records/r/reminder',account.accountRequest,n=>reminderNotices.push(n),opts=>{reminderEditor=opts;});
const reminderRecord={id:'r',tenantId:'t',date:'2027-01-01',from:'12:00'};
const reminderValid={enabled:true,offsetsMinutes:[1440,60],disabledOffsetsMinutes:[60],annual:false,timeZone:'Europe/Moscow'};
recordReminderReceipt={};await openReminder(reminderRecord);assert.equal(reminderEditor,null);assert.match(reminderNotices.at(-1).message,/Не удалось загрузить/);
recordReminderReceipt={canEdit:false,reminder:reminderValid};await openReminder(reminderRecord);assert.equal(reminderEditor,null);assert.match(reminderNotices.at(-1).message,/Уже поздно/);
recordReminderReceipt={canEdit:true,reminder:reminderValid};await openReminder(reminderRecord);assert.ok(reminderEditor);
recordReminderReceipt={reminder:{}};await assert.rejects(reminderEditor.save(reminderValid),/не подтвердил/);
recordReminderReceipt={canEdit:true,reminder:{...reminderValid,offsetsMinutes:[60,1440]}};assert.deepEqual(await reminderEditor.save(reminderValid),recordReminderReceipt.reminder);
recordReminderReceipt={canEdit:true,reminder:{...reminderValid,disabledOffsetsMinutes:[]}};await assert.rejects(reminderEditor.save(reminderValid),/не подтвердил/);
const beforeReminderWrites=recordWrites;account.clearAccount();await loginAs('record-reminder-token');await assert.rejects(reminderEditor.save(reminderValid),/Сеанс изменился/);assert.equal(recordWrites,beforeReminderWrites);
console.log('PASS actual record reminder editor validates state, exact offsets and account session');

const shellSource=await readReminderSource(new URL('../../user/account-shell.js',import.meta.url),'utf8');
const financeSource=shellSource.slice(shellSource.indexOf('function currentVisibleProgram'),shellSource.indexOf('async function openGlobalContactPersonalAccountQ'));
let freshContact={programs:[]};
const loadFinance=new Function('hasClientDepositCardContent','accountSession','assertAccountSession','getGlobalAccountContact',financeSource+'\nreturn loadVisibleFinanceProgram;')(p=>Boolean(p.card),account.accountSession,account.assertAccountSession,async()=>freshContact);
await loginAs('finance-refresh');
let verified=[];
const staleDeposit={type:'deposit',depositId:'d',card:{fields:[{text:'old'}]}};
const freshDeposit={...staleDeposit,card:{fields:[{text:'new 69400'}]}};
freshContact={programs:[freshDeposit]};
let linked=await loadFinance('t',staleDeposit,async()=>({balance:69400,history:[{operationId:'visit',amount:5600}]}),value=>verified.push(value));
assert.equal(linked.program.card.fields[0].text,'new 69400');assert.equal(linked.ledger.balance,69400);assert.equal(linked.ledger.history[0].operationId,'visit');
freshContact={programs:[]};await assert.rejects(loadFinance('t',staleDeposit,async()=>({balance:75000,history:[]}),value=>verified.push(value)),/недоступна/);assert.equal(verified.length,1);
freshContact={programs:[{type:'personal-account',card:{fields:[{text:'fresh 0'}]}}]};
linked=await loadFinance('t',{type:'personal-account',card:{fields:[{text:'old debt'}]}},async()=>({balance:0,debtTotal:0}));assert.equal(linked.program.card.fields[0].text,'fresh 0');assert.equal(linked.ledger.debtTotal,0);
console.log('PASS stale finance program reference resolves exact current authorized projection and ledger; hidden denies; PA true zero');
