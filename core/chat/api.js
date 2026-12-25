import { accountRequest, accountSession, assertAccountSession } from '../account/index.js';
import { publishChatUnreadCount } from '../notifications/app-badge.js';

let unreadRead=null;
export async function refreshChatUnread(afterRead=false) {
  const session=accountSession();
  if(!session.token)return;
  if(unreadRead?.session.token===session.token&&unreadRead.session.revision===session.revision) {
    if(!afterRead)return unreadRead.promise;
    unreadRead.stale=true;
    await unreadRead.promise;
    try{assertAccountSession(session);}catch{return;}
    return refreshChatUnread();
  }
  const active={session,stale:false};
  unreadRead=active;
  active.promise=(async()=>{
    try{
      const payload=await accountRequest('/account/unread-summary',{auth:true},'Не удалось проверить непрочитанные сообщения');
      assertAccountSession(session);
      if(!active.stale&&Number.isInteger(payload?.total)&&payload.total>=0&&Array.isArray(payload.byTenant))
        publishChatUnreadCount(payload.total);
    }catch{ /* Keep the last known count on temporary failures. */ }
    finally{if(unreadRead===active)unreadRead=null;}
  })();
  return active.promise;
}

const key = (value) => String(value ?? '').trim();
const endpoint = (tenantId) => {
  const tenant = key(tenantId);
  if (!tenant) throw new Error('Не указан контакт');
  return '/account/contacts/' + encodeURIComponent(tenant) + '/messenger';
};
const list = (value) => {
  if (!Array.isArray(value) || value.some(item => !item || typeof item !== 'object' || !key(item.id))) {
    throw new Error('Сервер не подтвердил данные переписки');
  }
  return value;
};
function conversationPath(tenantId, conversationId) {
  const id = key(conversationId);
  if (!id) throw new Error('Не указан диалог');
  return endpoint(tenantId) + '/conversations/' + encodeURIComponent(id);
}
export function directConversation(rows) {
  const dialogs = list(rows).filter(item => item.type === 'DIRECT');
  if (dialogs.length > 1) throw new Error('Сервер вернул несколько прямых диалогов');
  return dialogs[0] || null;
}
export async function getDirectConversation(tenantId) {
  const rows = await accountRequest(endpoint(tenantId) + '/conversations', { auth: true }, 'Не удалось открыть диалог');
  return directConversation(rows);
}
// A verified service history without a direct conversation is a real
// summary, not an invented conversation ID. Opening it explicitly creates
// the canonical conversation through the same endpoint as a contact.
export async function getDirectDialogSummary(tenantId) {
  const rows=await accountRequest(endpoint(tenantId)+'/conversations?includeHistorySummary=true',{auth:true},'Не удалось загрузить диалог');
  if(!Array.isArray(rows))throw new Error('Сервер не подтвердил данные переписки');
  const pending=rows.filter(row=>row?.pendingDirect===true);
  if(pending.length>1||pending.some(row=>row.id!==null||row.type!=='DIRECT'||key(row.tenantId)!==key(tenantId)||!Number.isFinite(Date.parse(row.lastMessageAt))))throw new Error('Сервер не подтвердил историю');
  const dialog=directConversation(rows.filter(row=>row?.pendingDirect!==true));
  if(dialog&&pending.length)throw new Error('Сервер вернул противоречивое состояние диалога');
  return dialog||pending[0]||null;
}
export async function openDirectConversation(tenantId) {
  const session=accountSession();
  const existing=await getDirectConversation(tenantId);
  assertAccountSession(session);
  if(existing)return existing;
  const result=await accountRequest(endpoint(tenantId)+'/direct',{auth:true,method:'POST'},'Не удалось создать диалог');
  if(!key(result?.id)||result.type!=='DIRECT'||key(result.tenantId)!==key(tenantId))throw new Error('Сервер не подтвердил диалог');
  return result;
}
export async function getChatMessages(tenantId, conversationId) {
  return list(await accountRequest(conversationPath(tenantId, conversationId) + '/messages?limit=1000',
    { auth: true }, 'Не удалось загрузить сообщения'));
}
export async function searchChatMessages(tenantId, conversationId, query) {
  const params=new URLSearchParams({conversationId:key(conversationId),q:key(query)});
  if(!params.get('conversationId')||!params.get('q'))return [];
  return list(await accountRequest(endpoint(tenantId)+'/search?'+params,{auth:true},'Не удалось выполнить поиск по переписке')).reverse();
}
export async function sendChatMessage(tenantId, conversationId, { body='', attachments=[] }={}) {
  const result = await accountRequest(conversationPath(tenantId, conversationId) + '/messages',
    { auth: true, method: 'POST', body: JSON.stringify({body,attachments}) }, 'Не удалось отправить сообщение');
  if (!key(result?.id) || key(result?.conversationId) !== key(conversationId) || result.direction !== 'inbound') {
    throw new Error('Сервер не подтвердил отправку сообщения. Проверьте переписку.');
  }
  return result;
}
export async function loadDirectDialogs(relationships, load = getDirectDialogSummary) {
  const session = accountSession();
  const unique = [...new Map(relationships.filter(row => key(row?.tenantId)).map(row => [key(row.tenantId),row])).values()];
  const items = [], failed = [];
  // Do not open arbitrary professionals or make a flood of parallel requests.
  // The canonical list does not create conversations. Only actual history is listed.
  for (let i=0;i<unique.length;i+=3) {
    assertAccountSession(session);
    await Promise.all(unique.slice(i,i+3).map(async relationship => {
      try {
        const conversation = await load(relationship.tenantId);
        assertAccountSession(session);
        if (conversation?.lastMessageAt) items.push({relationship,conversation});
      } catch {
        assertAccountSession(session);
        failed.push(relationship.tenantId);
      }
    }));
  }
  items.sort((a,b) => (Date.parse(b.conversation.lastMessageAt)||0)-(Date.parse(a.conversation.lastMessageAt)||0));
  return {items,failed};
}

const SUPPORT_PATH='/account/support';
function supportMessages(value) {
  const rows=list(value);
  if(rows.some(row=>row.conversationId!=='support'||!['inbound','outbound','system'].includes(row.direction)))
    throw new Error('Сервер не подтвердил переписку поддержки');
  return rows;
}
function supportUnread(value) {
  if(!Number.isInteger(value?.unreadCount)||value.unreadCount<0)throw new Error('Сервер не подтвердил непрочитанные сообщения поддержки');
  return value.unreadCount;
}
export async function getSupportSummary(){
  const result=await accountRequest(SUPPORT_PATH,{auth:true},'Не удалось загрузить чат поддержки');
  if(result?.id!=='support'||typeof result.body!=='string'||(result.lastMessageAt!==null&&!Number.isFinite(Date.parse(result.lastMessageAt))))
    throw new Error('Сервер не подтвердил чат поддержки');
  supportUnread(result);
  return result;
}
export async function getSupportMessages(query=''){
  const params=new URLSearchParams({limit:'300'});
  if(key(query))params.set('q',key(query));
  return supportMessages(await accountRequest(SUPPORT_PATH+'/messages?'+params,{auth:true},'Не удалось загрузить переписку поддержки'));
}
export async function sendSupportMessage({body='',attachments=[],clientMessageId}={}){
  const result=await accountRequest(SUPPORT_PATH+'/messages',{auth:true,method:'POST',body:JSON.stringify({body,attachments,clientMessageId})},'Не удалось отправить сообщение в поддержку');
  if(supportMessages([result])[0].direction!=='inbound')throw new Error('Сервер не подтвердил отправку сообщения. Проверьте переписку.');
  return result;
}
export async function markSupportMessagesRead(messageIds){
  const ids=[...new Set(messageIds.map(key).filter(Boolean))];
  if(!ids.length)return;
  return supportUnread(await accountRequest(SUPPORT_PATH+'/read',{auth:true,method:'POST',body:JSON.stringify({messageIds:ids})},'Не удалось подтвердить прочтение'));
}
