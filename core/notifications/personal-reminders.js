import { accountRequest } from '../account/index.js';
import { createAccountCacheScope } from '../account/session-cache.js';

export const PERSONAL_REMINDERS_EVENT = 'cova:user-personal-reminders';
const MIN_REFRESH_INTERVAL = 45_000;
let rows = [];
let lastCheck = 0;
let loading = null;
let readIds = new Set();
const scope = createAccountCacheScope(() => {
  rows = [];
  lastCheck = 0;
  loading = null;
  readIds = new Set();
});

function normalize(payload) {
  return (Array.isArray(payload?.items) ? payload.items : []).filter((item) =>
    item?.id && item.entityId && ['event', 'note', 'record'].includes(item.entityType)
      && (item.entityType !== 'record' || item.tenantId)).map((item) => ({
    id: String(item.id),
    entityType: item.entityType,
    entityId: String(item.entityId),
    tenantId: String(item.tenantId || ''),
    title: String(item.title || 'Напоминание'),
    body: String(item.body || ''),
    scheduledFor: String(item.scheduledFor || ''),
    occurredAt: String(item.createdAt || ''),
    readAt: String(item.readAt || (readIds.has(String(item.id)) ? item.createdAt || item.scheduledFor || 'прочитано' : '')),
  }));
}

function publish(next) {
  const changed = JSON.stringify(rows) !== JSON.stringify(next);
  rows = next;
  if (changed && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PERSONAL_REMINDERS_EVENT));
}

export function personalReminders() {
  scope.current();
  return rows.slice();
}

export function unreadPersonalReminders(kind, id, tenantId = '') {
  return personalReminders().filter((item) => !item.readAt && item.entityType === kind && item.entityId === String(id || '')
    && (kind !== 'record' || item.tenantId === String(tenantId || '')));
}

export async function refreshPersonalReminders() {
  const snapshot = scope.current();
  if (!snapshot.token) return [];
  if (loading) return loading;
  if (Date.now() - lastCheck < MIN_REFRESH_INTERVAL) return personalReminders();
  lastCheck = Date.now();
  const pending = accountRequest('/account/personal-reminders', { auth: true }, 'Не удалось загрузить напоминания.')
    .then((payload) => {
      if (!scope.matches(snapshot)) return [];
      if(!Array.isArray(payload?.items))throw new Error('Не удалось загрузить напоминания.');
      publish(normalize(payload));
      return personalReminders();
    })
    .catch(() => scope.matches(snapshot) ? personalReminders() : [])
    .finally(() => { if (loading === pending) loading = null; });
  loading = pending;
  return pending;
}

export async function markPersonalRemindersSeen(ids) {
  const snapshot = scope.current();
  const wanted = new Set(ids.map(String));
  const pending = rows.filter((item) => wanted.has(item.id) && !item.readAt).map((item) => item.id);
  if (!snapshot.token || !pending.length) return;
  await accountRequest('/account/personal-reminders/seen', {
    auth: true, method: 'POST', body: JSON.stringify({ ids: pending }),
  }, 'Не удалось отметить напоминание прочитанным.').then((receipt) => {
    if (!scope.matches(snapshot)||receipt?.ok!==true) return;
    pending.forEach((id) => readIds.add(id));
    const seenAt = new Date().toISOString();
    publish(rows.map((item) => readIds.has(item.id) && !item.readAt ? { ...item, readAt: seenAt } : item));
  }).catch(() => {});
}

export function markPersonalEntitySeen(kind, id, tenantId) {
  return markPersonalRemindersSeen(unreadPersonalReminders(kind, id, tenantId).map((item) => item.id));
}
