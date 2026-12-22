import { accountRequest } from '../account/index.js';
import { createAccountCacheScope } from '../account/session-cache.js';

const NOTE_DEFAULT_COLOR = '#CFC3FF';
let rows = [];
let loaded = false;
let loading = null;
let changesWhileLoading = null;
const sessionScope = createAccountCacheScope(() => {
  rows = [];
  loaded = false;
  loading = null;
  changesWhileLoading = null;
});

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));

function normalize(value = {}) {
  const now = new Date().toISOString();
  const context = value?.context && typeof value.context === 'object' && !Array.isArray(value.context)
    ? clone(value.context) : {};
  const rawReminder = value?.reminder ?? context.reminder;
  const reminder = rawReminder && typeof rawReminder === 'object' && !Array.isArray(rawReminder)
    ? clone(rawReminder) : null;
  const targetType = value?.targetType === 'record' || value?.targetType === 'event'
    ? String(value.targetType)
    : '';
  const targetId = targetType ? String(value?.targetId || '') : '';
  return {
    id: String(value?.id || ''),
    ownerType: 'account',
    ownerId: String(value?.ownerId || ''),
    context: { ...context, scope: 'account', ...(reminder ? { reminder } : {}) },
    ...(reminder ? { reminder } : {}),
    date: String(value?.date || '').slice(0, 10),
    from: String(value?.from || '').slice(0, 5),
    to: String(value?.to || '').slice(0, 5),
    targetType,
    targetId,
    title: String(value?.title || ''),
    text: String(value?.text || ''),
    color: /^#[0-9A-Fa-f]{6}$/.test(String(value?.color || ''))
      ? String(value.color).toUpperCase()
      : NOTE_DEFAULT_COLOR,
    createdAt: String(value?.createdAt || now),
    updatedAt: String(value?.updatedAt || value?.createdAt || now),
  };
}

function noteId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function replaceRow(value) {
  const note = normalize(value);
  const index = rows.findIndex((item) => item.id === note.id);
  if (index >= 0) rows[index] = note;
  else rows.push(note);
  changesWhileLoading?.set(note.id, note);
  return clone(note);
}

export function accountNotesLoaded() { sessionScope.current(); return loaded; }
export function getAccountNotes() { sessionScope.current(); return rows.map(clone); }
export function getAccountNote(id) {
  sessionScope.current();
  const row = rows.find((item) => item.id === String(id || ''));
  return row ? clone(row) : null;
}
export function getAccountNotesForDay(date) {
  const day = String(date || '').slice(0, 10);
  return getAccountNotes().filter((note) => note.date === day);
}

export async function loadAccountNotes({ force = false } = {}) {
  const scope = sessionScope.current();
  if (loaded && !force) return getAccountNotes();
  if (loading && !force) return loading;
  const changes = new Map();
  changesWhileLoading = changes;
  const pending = accountRequest('/account/notes', { auth: true }, 'Не удалось загрузить заметки.')
    .then((payload) => {
      if (!sessionScope.matches(scope)) return [];
      if (changesWhileLoading !== changes) return getAccountNotes();
      if (!Array.isArray(payload)) throw new Error('Не удалось загрузить заметки.');
      const fresh = new Map(payload.map(normalize).filter((item) => item.id).map((item) => [item.id, item]));
      for (const [id, note] of changes) {
        if (note) fresh.set(id, note);
        else fresh.delete(id);
      }
      rows = [...fresh.values()];
      loaded = true;
      return getAccountNotes();
    })
    .catch((error) => {
      if (!sessionScope.matches(scope)) return [];
      throw error;
    })
    .finally(() => {
      if (loading === pending) { loading = null; changesWhileLoading = null; }
    });
  loading = pending;
  return pending;
}

export async function createAccountNote(input = {}) {
  const scope = sessionScope.current();
  const note = normalize({
    ...input,
    id: String(input?.id || noteId()),
    ownerType: 'account',
    context: { ...(input?.context || {}), scope: 'account' },
  });
  const saved = await accountRequest(
    `/account/notes/${encodeURIComponent(note.id)}`,
    {
      auth: true,
      method: 'PUT',
      body: JSON.stringify({ note }),
    },
    'Сервер не подтвердил сохранение заметки.',
  );
  if (!sessionScope.matches(scope)) throw new Error('Сессия изменилась.');
  if(saved?.id!==note.id)throw new Error('Сервер не подтвердил сохранение заметки.');
  loaded = true;
  return replaceRow(saved);
}

export async function updateAccountNote(id, patch = {}) {
  const scope = sessionScope.current();
  const current = getAccountNote(id);
  if (!current) throw new Error('Заметка не найдена.');
  const note = normalize({
    ...current,
    ...clone(patch),
    id: current.id,
    ownerType: 'account',
    ownerId: current.ownerId,
    createdAt: current.createdAt,
    context: { ...(current.context || {}), ...(patch?.context || {}), scope: 'account' },
  });
  const saved = await accountRequest(
    `/account/notes/${encodeURIComponent(current.id)}`,
    {
      auth: true,
      method: 'PUT',
      body: JSON.stringify({ note }),
    },
    'Сервер не подтвердил сохранение заметки.',
  );
  if (!sessionScope.matches(scope)) throw new Error('Сессия изменилась.');
  if(saved?.id!==note.id)throw new Error('Сервер не подтвердил сохранение заметки.');
  loaded = true;
  return replaceRow(saved);
}

export async function removeAccountNote(id) {
  const scope = sessionScope.current();
  const key = String(id || '');
  if (!key) return false;
  const receipt=await accountRequest(
    `/account/notes/${encodeURIComponent(key)}`,
    { auth: true, method: 'DELETE' },
    'Не удалось удалить заметку.',
  );
  if (!sessionScope.matches(scope)) throw new Error('Сессия изменилась.');
  if(receipt?.ok!==true)throw new Error('Сервер не подтвердил удаление заметки.');
  rows = rows.filter((item) => item.id !== key);
  changesWhileLoading?.set(key, null);
  loaded = true;
  return true;
}

export const accountNoteActions = {
  newId:noteId,
  read: getAccountNote,
  create: createAccountNote,
  update: updateAccountNote,
  remove: removeAccountNote,
};
