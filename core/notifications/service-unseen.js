import { accountRequest, accountSession, assertAccountSession } from '../account/index.js';
import { createAccountCacheScope } from '../account/session-cache.js';
import { publishServiceUnseen } from './app-badge.js';
import { refreshChatUnread } from '../chat/api.js';

const SERVICE_UNSEEN_KEY = '__VA_TOOLS_SERVICE_UNSEEN__';
const SERVICE_UNSEEN_ROLLOUT_AT = Date.parse('2026-10-29T17:20:31.000Z');
const REFRESH_INTERVAL_MS = 15_000;
let refreshBusy = false;
let refreshQueued = false;
let refreshAcknowledged = null;
let initialized = false;
const seenInFlight = new Set();

function text(value) {
  return String(value ?? '').trim();
}

function count(value) {
  return Math.max(0, Math.trunc(Number(value) || 0));
}

function recordIds(value) {
  const source = Array.isArray(value) ? value : [];
  return [...new Set(source.map((item) => text(item)).filter(Boolean))];
}

function afterRollout(value) {
  const stamp = Date.parse(String(value || ''));
  return Number.isFinite(stamp) && stamp >= SERVICE_UNSEEN_ROLLOUT_AT;
}

export async function loadDeletedRecordHistory() {
  const payload = await accountRequest('/account/deleted-record-history', { auth: true }, 'Не удалось загрузить историю удалённых записей');
  return Array.isArray(payload?.items) ? payload.items : [];
}

// Visibility is owned by Account, never by the source Record.
let hiddenLoaded = false;
let hiddenInFlight = null;
const knownHidden = new Map();
const hiddenScope = createAccountCacheScope(()=>{
  hiddenLoaded=false; hiddenInFlight=null; knownHidden.clear();
});
function rememberHidden(item) {
  const tenantId=text(item?.tenantId), recordId=text(item?.recordId);
  if(tenantId&&recordId)knownHidden.set(JSON.stringify([tenantId,recordId]),{tenantId,recordId});
}
export function journalHiddenSnapshot() {
  hiddenScope.current();
  return hiddenLoaded?[...knownHidden.values()]:null;
}
export async function loadJournalHiddenRecords() {
  const scope=hiddenScope.current();
  if(hiddenInFlight)return hiddenInFlight;
  const pending=accountRequest('/account/journal-hidden-records',{auth:true},'Не удалось загрузить скрытые записи')
    .then(response=>{
      if(!hiddenScope.matches(scope))throw new Error('Сеанс изменился');
      if(!Array.isArray(response?.items)||response.items.some(item=>!text(item?.tenantId)||!text(item?.recordId)))
        throw new Error('Не удалось проверить скрытые записи');
      for(const item of response.items) rememberHidden(item);
      hiddenLoaded=true;
      return [...knownHidden.values()];
    }).finally(()=>{if(hiddenInFlight===pending)hiddenInFlight=null;});
  hiddenInFlight=pending;
  return pending;
}

export async function hideJournalRecord(tenantId, recordId) {
  const scope=hiddenScope.current();
  const response = await accountRequest('/account/journal-hidden-records', {
    auth: true,
    method: 'POST',
    body: JSON.stringify({ tenantId: String(tenantId || ''), recordId: String(recordId || '') }),
  }, 'Не удалось убрать запись из журнала');
  if (response?.hidden!==true || text(response.tenantId)!==text(tenantId) || text(response.recordId)!==text(recordId))
    throw new Error('Сервер не подтвердил удаление из списка');
  if (hiddenScope.matches(scope))rememberHidden({tenantId,recordId});
  return response;
}

export function getServiceUnseenState() {
  if (typeof globalThis === 'undefined') return { total: 0, items: [] };
  const state = globalThis[SERVICE_UNSEEN_KEY];
  return state && typeof state === 'object'
    ? { total: count(state.total), items: Array.isArray(state.items) ? state.items : [] }
    : { total: 0, items: [] };
}

function normalizeAccountItems(payload) {
  return (Array.isArray(payload?.items) ? payload.items : [])
    .filter((item) => ['record','preliminary-booking'].includes(text(item?.entityType).toLowerCase()) && afterRollout(item?.createdAt))
    .map((item) => ({
      id: text(item?.id),
      tenantId: text(item?.tenantId),
      type: text(item?.type),
      entityType: text(item?.entityType).toLowerCase(),
      entityId: text(item?.entityId),
      recordIds: text(item?.entityType).toLowerCase()==='record'?recordIds(item?.recordIds?.length ? item.recordIds : [item?.entityId]):[],
      date: text(item?.date).slice(0, 10),
      createdAt: item?.createdAt || '',
      owner: 'account',
    }))
    .filter((item) => item.id && (item.entityType==='preliminary-booking'?item.tenantId&&item.entityId:item.recordIds.length));
}

function journalRecordIdentity(row) {
  const raw = text(row?.dataset?.journalListRecord || row?.dataset?.userJournalRecord);
  if (!raw) return { recordId: '', tenantId: '' };
  // The User Journal stores a composite [tenantId, recordId] key so identical
  // IDs in different spaces never get mixed up. Other consumers use raw IDs.
  if (raw.startsWith('[')) {
    try {
      const tuple = JSON.parse(raw);
      if (Array.isArray(tuple) && tuple.length === 2) {
        return { tenantId: text(tuple[0]), recordId: text(tuple[1]) };
      }
    } catch { /* Legacy raw identifier. */ }
  }
  return { recordId: raw, tenantId: '' };
}

function unseenForRow(row) {
  const { tenantId, recordId } = journalRecordIdentity(row);
  if (!recordId) return false;
  return getServiceUnseenState().items.some((item) =>
    (!tenantId || !text(item?.tenantId) || text(item.tenantId) === tenantId)
    && recordIds(item?.recordIds).includes(recordId));
}

function markerNode(label = '🔴 Новая') {
  const marker = document.createElement('small');
  marker.dataset.serviceUnseenMarker = 'true';
  marker.textContent = label;
  return marker;
}

function syncMarkers() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('[data-service-unseen-marker]').forEach((marker) => {
    const owner = marker.closest('[data-journal-list-record],[data-user-journal-record]');
    if (!owner || !unseenForRow(owner)) marker.remove();
  });

  document.querySelectorAll('[data-journal-list-record],[data-user-journal-record]').forEach((row) => {
    if (!unseenForRow(row) || row.querySelector('[data-service-unseen-marker]')) return;
    const target = row.querySelector('.list-entry__right') || row;
    target.prepend(markerNode());
  });

}

function seenKey(tenantId, recordId) { return JSON.stringify([text(tenantId), text(recordId)]); }
function removeSeenLocally(ids, tenantId) {
  const seen = new Set(recordIds(ids));
  const current = getServiceUnseenState().items;
  const remaining = current.filter(item => text(item.tenantId) !== tenantId || !item.recordIds.some(id => seen.has(id)));
  publishServiceUnseen(remaining);
  syncMarkers();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('va-tools:service-unseen', { detail: { total: remaining.length, items: remaining } }));
}

export async function markRecordsSeen(ids, { force = false, tenantId = '' } = {}) {
  const session=accountSession();const token=session.token;
  if (!token) return false;
  const tenant = text(tenantId), requested = recordIds(ids);
  if (!requested.length) return true;
  if (!tenant) {
    const groups = new Map();
    for (const id of requested) {
      const tenants = [...new Set(getServiceUnseenState().items.filter(item => item.recordIds.includes(id)).map(item => text(item.tenantId)).filter(Boolean))];
      if (tenants.length !== 1) continue;
      const group = groups.get(tenants[0]) || [];
      group.push(id); groups.set(tenants[0], group);
    }
    const handled = [...groups.values()].reduce((sum, group) => sum + group.length, 0);
    const results = await Promise.all([...groups].map(([key, group]) => markRecordsSeen(group, { force, tenantId: key })));
    return handled === requested.length && results.every(Boolean);
  }
  const values = requested.filter(id => !seenInFlight.has(JSON.stringify([token, session.revision, tenant, id])));
  if (!values.length) return true;
  const items = getServiceUnseenState().items.filter(item => text(item.tenantId) === tenant && item.recordIds.some(id => values.includes(id)));
  if (!items.length && !force) return true;
  const keys = values.map(id => JSON.stringify([token, session.revision, tenant, id]));
  keys.forEach(key => seenInFlight.add(key));
  try {
    const acknowledgement = await accountRequest('/account/service-unseen/seen', {
      auth: true, method: 'POST', body: JSON.stringify({ tenantId: tenant, recordIds: values }),
    }, 'Не удалось отметить уведомления прочитанными');
    assertAccountSession(session);
    if (acknowledgement?.tenantId!==tenant || !Number.isInteger(acknowledgement?.seen) || acknowledgement.seen<0
      || !Array.isArray(acknowledgement.recordIds) || acknowledgement.recordIds.length!==values.length
      || new Set(acknowledgement.recordIds).size!==values.length || !values.every(id=>acknowledgement.recordIds.includes(id))) return false;
    if (refreshAcknowledged?.token===token&&refreshAcknowledged.revision===session.revision) values.forEach(id => refreshAcknowledged.ids.add(seenKey(tenant, id)));
    removeSeenLocally(values, tenant);
    return true;
  } catch { return false; }
  finally { keys.forEach(key => seenInFlight.delete(key)); }
}

function preliminaryIdentity(row) {
  try {
    const key=JSON.parse(row?.dataset?.preliminaryBookingKey||row?.dataset?.userJournalPreliminary||'');
    return Array.isArray(key)&&key.length===2?{tenantId:text(key[0]),id:text(key[1])}:null;
  } catch {return null;}
}

async function markPreliminarySeen({tenantId,id}) {
  const session=accountSession();const token=session.token;
  if(!token||!tenantId||!id)return;
  const items=getServiceUnseenState().items.filter(item=>item.entityType==='preliminary-booking'&&item.tenantId===tenantId&&item.entityId===id);
  const completed=new Set();
  await Promise.all(items.map(async item=>{
    const key=JSON.stringify([token,session.revision,'preliminary-notice',item.id]);
    if(seenInFlight.has(key))return;
    seenInFlight.add(key);
    try {
      const result=await accountRequest('/account/service-unseen/seen',{
        auth:true,method:'POST',body:JSON.stringify({tenantId,notificationIds:[item.id]})
      },'Не удалось отметить уведомление прочитанным');
      assertAccountSession(session);
      if(result?.tenantId!==tenantId||!Array.isArray(result.notificationIds)||result.notificationIds.length!==1||result.notificationIds[0]!==item.id||!Number.isInteger(result.seen)||result.seen<1)return;
      completed.add(item.id);
      if(refreshAcknowledged?.token===token&&refreshAcknowledged.revision===session.revision)refreshAcknowledged.noticeIds.add(item.id);
    } catch { /* Leave unread until the server confirms the exact notice. */ }
    finally {seenInFlight.delete(key);}
  }));
  if(completed.size){
    try{assertAccountSession(session);}catch{return;}
    publish(getServiceUnseenState().items.filter(item=>!completed.has(item.id)));
  }
}

function publish(items) {
  const state = publishServiceUnseen(items);
  syncMarkers();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('va-tools:service-unseen', { detail: state }));
  }
  return state;
}

export async function refreshServiceUnseen() {
  const session=accountSession();const token=session.token;
  if (!token) {
    if (getServiceUnseenState().total) publish([]);
    return;
  }
  if (refreshBusy&&refreshAcknowledged?.token===token&&refreshAcknowledged.revision===session.revision) {
    refreshQueued = true;
    return;
  }
  refreshBusy=true;refreshQueued=false;
  const acknowledged=new Set();
  const active={token,revision:session.revision,ids:acknowledged,noticeIds:new Set()};
  refreshAcknowledged=active;
  try {
    const payload = await accountRequest('/account/service-unseen', { auth: true }, 'Не удалось обновить сервисные уведомления');
    assertAccountSession(session);
    if (payload && Array.isArray(payload.items))
      publish(normalizeAccountItems(payload).filter(item=>!active.noticeIds.has(item.id)&&!item.recordIds.some(id=>acknowledged.has(seenKey(item.tenantId,id)))));
  } catch {
    // Notifications must never block the User application.
  } finally {
    if(refreshAcknowledged!==active)return;
    refreshAcknowledged = null;
    refreshBusy = false;
    if (refreshQueued) {
      refreshQueued = false;
      queueMicrotask(() => void refreshServiceUnseen());
    }
  }
}

export function startServiceUnseenRuntime() {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  initialized = true;
  let disposed = false;
  const observer = new MutationObserver(() => {
    if (disposed) return;
    syncMarkers();
    });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  const onRefresh = () => void refreshServiceUnseen();
  const onFocus = () => {
    if (!document.hidden) {void refreshServiceUnseen();void refreshChatUnread();}
  };
  const onPush = (event)=>{if(event.data?.type==='va-tools:push-unread')onFocus();};
  const onClick = (event) => {
    const pre=event.target.closest?.('[data-preliminary-booking-key],[data-user-journal-preliminary]');
    if(pre){const identity=preliminaryIdentity(pre);if(identity)void markPreliminarySeen(identity);return;}
    const row = event.target.closest?.('[data-journal-list-record],[data-user-journal-record]');
    if (!row || !unseenForRow(row)) return;
    const { recordId, tenantId } = journalRecordIdentity(row);
    if (recordId) void markRecordsSeen([recordId],{tenantId});
  };
  const onLogout = () => publish([]);

  window.addEventListener('user:auth-logout', onLogout);
  window.addEventListener('va-tools:service-unseen-refresh', onRefresh);
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onFocus);
  document.addEventListener('click', onClick, true);
  navigator.serviceWorker?.addEventListener('message',onPush);

  onFocus();
  const interval = window.setInterval(onFocus, REFRESH_INTERVAL_MS);

  return () => {
    disposed = true;
    observer.disconnect();
    window.clearInterval(interval);
    window.removeEventListener('user:auth-logout', onLogout);
    window.removeEventListener('va-tools:service-unseen-refresh', onRefresh);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onFocus);
    document.removeEventListener('click', onClick, true);
    navigator.serviceWorker?.removeEventListener('message',onPush);
    initialized = false;
  };
}

if (typeof window !== 'undefined') startServiceUnseenRuntime();
