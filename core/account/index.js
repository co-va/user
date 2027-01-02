import { API_BASE } from '../environment.js';
import { resetApplicationBadge } from '../notifications/app-badge.js';

const ACCOUNT_TOKEN_KEY = 'user.account.token';
const ACCOUNT_IDENTIFIER_KEY = 'user.account.identifier';
const LEGACY_ACCOUNT_EMAIL_KEY = 'user.account.email';
const REQUEST_TIMEOUT_MS = 12000;
let globalAccountCacheToken = '';
let globalAccountCache = null;
// In-flight only: never cache stale records across saves, push or navigation.
let accountRecordsInFlight = null;
let accountRecordsInFlightToken = '';
let accountSessionRevision = 0;
const responseSessions = new WeakMap();
export function accountSession() { return { token: getAccountToken(), revision: accountSessionRevision }; }
export function assertAccountSession(session) {
  if (session && (session.token !== getAccountToken() || session.revision !== accountSessionRevision)) {
    throw new AccountRequestError('Сеанс изменился. Повторите действие.');
  }
}

export function getAccountToken() {
  return localStorage.getItem(ACCOUNT_TOKEN_KEY) || '';
}

export function getRememberedAccountIdentifier() {
  const identifier = localStorage.getItem(ACCOUNT_IDENTIFIER_KEY) || '';
  if (identifier) return identifier;
  const legacyEmail = localStorage.getItem(LEGACY_ACCOUNT_EMAIL_KEY) || '';
  if (!legacyEmail) return '';
  localStorage.setItem(ACCOUNT_IDENTIFIER_KEY, legacyEmail);
  localStorage.removeItem(LEGACY_ACCOUNT_EMAIL_KEY);
  return legacyEmail;
}

function resetAccountSessionCaches() {
  accountSessionRevision += 1;
  globalAccountCacheToken = '';
  globalAccountCache = null;
  accountRecordsInFlight = null;
  accountRecordsInFlightToken = '';
  contactReadsInFlight.clear();
  contactReadToken = '';
  resetApplicationBadge();
}

export function clearAccount() {
  localStorage.removeItem(ACCOUNT_TOKEN_KEY);
  resetAccountSessionCaches();
}

async function request(path, { auth = false, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  const session = auth ? accountSession() : null;
  if (session?.token) headers.set('Authorization', `Bearer ${session.token}`);
  if (options.body != null && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE}${path}`, { ...options, headers, signal: controller.signal });
    assertAccountSession(session);
    if (session) responseSessions.set(response, session);
    return response;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

const TECHNICAL_ACCOUNT_MESSAGE = /(?:\b(?:Account|tenant|Prisma|Exception|Error|stack|SQL|token|undefined|null)\b|\bid\b|\.js\b|\.ts\b|\/api\/|\{.*\}|\[.*\])/i;

function safeAccountApiMessage(value, fallbackMessage) {
  const raw = Array.isArray(value) ? value[0] : value;
  const message = String(raw || '').trim();
  const system = !message
    || message.length > 240
    || message.includes('\n')
    || TECHNICAL_ACCOUNT_MESSAGE.test(message)
    || !/[А-Яа-яЁё]/.test(message);
  return { message: system ? fallbackMessage : message, system };
}

class AccountRequestError extends Error {
  constructor(message, { system = false } = {}) {
    super(message);
    this.name = 'AccountRequestError';
    this.userSafe = true;
    this.system = Boolean(system);
  }
}

export function accountErrorMessage(error, fallbackMessage) {
  return error instanceof AccountRequestError && error.userSafe === true
    ? error.message
    : fallbackMessage;
}

export function isAccountSystemError(error) {
  return !(error instanceof AccountRequestError) || error.system === true;
}

async function jsonResponse(response, fallbackMessage) {
  const session = responseSessions.get(response);
  assertAccountSession(session);
  const payload = await response.json().catch(() => ({}));
  assertAccountSession(session);
  if (!response.ok) {
    const safe = safeAccountApiMessage(payload?.message, fallbackMessage);
    throw new AccountRequestError(safe.message, { system: safe.system });
  }
  return payload;
}

function accountObject(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function finiteAccountMoney(value){return typeof value==='number'&&Number.isFinite(value)&&value>=0;}
function accountText(value){return typeof value==='string'&&value.trim().length>0;}
function validAccountMovement(value,idField='id'){
  return accountObject(value)&&accountText(value[idField])&&accountText(value.kind)
    &&['IN','OUT'].includes(String(value.direction||'').trim().toUpperCase())
    &&finiteAccountMoney(value.amount)&&finiteAccountMoney(value.balanceAfter)
    &&accountText(value.occurredAt)&&Number.isFinite(Date.parse(value.occurredAt));
}
function validContactConsentState(value){
  return accountObject(value)&&typeof value.pdnActive==='boolean'&&Array.isArray(value.consents)
   &&value.consents.every(item=>accountObject(item)&&accountText(item.documentId)&&Number.isInteger(item.documentVersion)&&item.documentVersion>0&&typeof item.accepted==='boolean');
}
function validAccountIdentity(value){return accountObject(value)&&accountText(value.id);}
function validAccountTermsDocument(value){return accountObject(value)&&accountText(value.key)&&accountText(value.title)&&Number.isInteger(value.version)&&value.version>0&&accountText(value.content);}
function validAccountTermsState(value){return accountObject(value)&&typeof value.accepted==='boolean'&&validAccountTermsDocument(value.document);}
function requireAccountPayload(value,valid,message){if(!valid(value))throw new AccountRequestError(message);return value;}

export async function accountRequest(path, options = {}, fallbackMessage = 'Не удалось выполнить запрос') {
  return jsonResponse(await request(path, options), fallbackMessage);
}

function storeSession(payload, identifier = '') {
  requireAccountPayload(payload,value=>accountObject(value)&&accountText(value.accessToken)&&validAccountIdentity(value.account),'Сервер не подтвердил вход в аккаунт');
  if (payload?.accessToken) {
    resetAccountSessionCaches();
    localStorage.setItem(ACCOUNT_TOKEN_KEY, payload.accessToken);
  }
  const remembered = String(identifier || payload?.account?.email || payload?.account?.phone || '').trim();
  if (remembered) localStorage.setItem(ACCOUNT_IDENTIFIER_KEY, remembered);
  localStorage.removeItem(LEGACY_ACCOUNT_EMAIL_KEY);
  if (payload?.account && payload?.accessToken) {
    globalAccountCacheToken = String(payload.accessToken);
    globalAccountCache = payload.account;
  }
  return payload;
}

export async function getAccountTerms() {
  const terms=await jsonResponse(
    await request('/account/terms'),
    'Не удалось загрузить Условия использования учетной записи',
  );
  return requireAccountPayload(terms,validAccountTermsDocument,'Не удалось загрузить Условия использования учетной записи');
}

export async function getGlobalAccountPlatformState() {
  const state = await jsonResponse(
    await request('/account/platform-state', { auth: true }),
    'Не удалось проверить Условия использования учетной записи',
  );
  // All platform legal documents are returned by core; no local text copies.
  return requireAccountPayload(state,validAccountTermsState,'Не удалось проверить Условия использования учетной записи');
}

export async function acceptGlobalAccountTerms(accountTerms) {
  const result=await jsonResponse(
    await request('/account/platform-terms', {
      auth: true,
      method: 'POST',
      body: JSON.stringify({ accountTerms }),
    }),
    'Не удалось сохранить принятие Условий использования учетной записи',
  );
  return requireAccountPayload(result,value=>validAccountTermsState(value)&&value.accepted===true&&value.document.key===accountTerms?.key&&Number.isInteger(value.acceptedVersion)&&value.acceptedVersion>=Number(accountTerms?.version),'Сервер не подтвердил принятие Условий использования учетной записи');
}

export async function prepareGlobalAccount(input) {
  const body = input && typeof input === 'object' && !Array.isArray(input)
    ? input
    : { identifier: String(input || '').trim() };
  return jsonResponse(
    await request('/account/prepare', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    'Не удалось проверить аккаунт',
  );
}

export async function registerGlobalAccount(data) {
  const session = accountSession();
  const payload = await jsonResponse(
    await request('/account/register', {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
    'Не удалось создать аккаунт',
  );
  assertAccountSession(session);
  return storeSession(payload, data?.email || data?.phone || '');
}

export async function loginGlobalAccount(identifier, password) {
  const session = accountSession();
  const payload = await jsonResponse(
    await request('/account/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
    'Не удалось войти',
  );
  assertAccountSession(session);
  return storeSession(payload, identifier);
}

export async function getGlobalAccount() {
  const session = accountSession();
  const token = session.token;
  if (!token) return null;
  if (globalAccountCache && globalAccountCacheToken === token) return globalAccountCache;

  const response = await request('/account/me', { auth: true });
  assertAccountSession(session);
  if (response.status === 401) {
    clearAccount();
    return null;
  }

  const account = await jsonResponse(response, 'Не удалось открыть аккаунт');
  assertAccountSession(session);
  requireAccountPayload(account,validAccountIdentity,'Не удалось открыть аккаунт');
  globalAccountCacheToken = token;
  globalAccountCache = account;
  return account;
}

export async function updateGlobalAccount(data) {
  const session = accountSession();
  const account = await jsonResponse(
    await request('/account/me', {
      auth: true,
      method: 'PUT',
      body: JSON.stringify(data || {}),
    }),
    'Не удалось обновить аккаунт',
  );
  assertAccountSession(session);
  requireAccountPayload(account,value=>validAccountIdentity(value)&&(globalAccountCacheToken!==session.token||!globalAccountCache?.id||value.id===globalAccountCache.id),'Сервер не подтвердил обновление аккаунта');
  if(accountObject(data?.profileData)&&Object.hasOwn(data.profileData,'photo')&&typeof data.profileData.photo==='string')
    requireAccountPayload(account,value=>value?.profileData?.photo===data.profileData.photo,'Сервер не подтвердил сохранение фото.');
  globalAccountCacheToken = session.token;
  globalAccountCache = account;
  return account;
}

export async function deleteGlobalAccount() {
  const session = accountSession();
  const result = await jsonResponse(
    await request('/account/me', {
      auth: true,
      method: 'DELETE',
    }),
    'Не удалось удалить профиль',
  );
  assertAccountSession(session);
  requireAccountPayload(result,value=>value?.deleted===true,'Сервер не подтвердил удаление профиля');
  clearAccount();
  return result;
}

export async function changeGlobalAccountPassword(currentPassword, newPassword) {
  const result=await jsonResponse(
    await request('/account/password', {
      auth: true,
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
    'Не удалось изменить пароль',
  );
  return requireAccountPayload(result,value=>value?.changed===true,'Сервер не подтвердил изменение пароля');
}

export async function getGlobalAccountRelationships() {
  const relationships=await jsonResponse(
    await request('/account/contacts', { auth: true }),
    'Не удалось загрузить контакты',
  );
  return requireAccountPayload(relationships,value=>Array.isArray(value)&&value.every(item=>accountObject(item)&&accountText(item.tenantId)),'Не удалось загрузить контакты');
}

export async function searchGlobalAccountContacts(phone) {
  const params = new URLSearchParams({ phone: String(phone || '').trim() });
  return jsonResponse(
    await request(`/account/contacts/search?${params}`, { auth: true }),
    'Не удалось выполнить поиск в системе',
  );
}

let contactReadToken = '';
const contactReadsInFlight = new Map();

function sharedContactRead(path, fallback) {
  const token = getAccountToken();
  if (contactReadToken !== token) {
    contactReadsInFlight.clear();
    contactReadToken = token;
  }
  if (contactReadsInFlight.has(path)) return contactReadsInFlight.get(path);
  const pending = accountRequest(path, { auth: true }, fallback)
    .finally(() => { if (contactReadsInFlight.get(path) === pending) contactReadsInFlight.delete(path); });
  contactReadsInFlight.set(path, pending);
  return pending;
}

export function getGlobalAccountContact(tenantId) {
  return sharedContactRead(`/account/contacts/${encodeURIComponent(String(tenantId || ''))}`, 'Не удалось открыть контакт').then(value=>requireAccountPayload(value,item=>accountObject(item)&&item.tenantId===String(tenantId||'').trim()&&accountObject(item.profile)&&Array.isArray(item.workplaces)&&Array.isArray(item.programs),'Не удалось открыть контакт'));
}

export async function getGlobalContactWorkplaceHistory(tenantId, workplaceKey, _knownAccountRecords = null, { onScopedHistory, onAccountRecords } = {}) {
  const tenant = String(tenantId || '').trim();
  const workplace = String(workplaceKey || '').trim();
  // Only an in-flight authorized account read can be shared. A previously
  // completed snapshot may contain visits that another device changed/deleted.
  const records = getGlobalAccountRecords().then(rows => { onAccountRecords?.(rows); return { rows }; }, error => ({ error }));
  const scoped = sharedContactRead(
    `/account/contacts/${encodeURIComponent(tenant)}/workplaces/${encodeURIComponent(workplace)}/history`,
    'Не удалось загрузить историю пространства',
  ).then(history => {
    if (!Array.isArray(history)) throw new AccountRequestError('Не удалось загрузить историю пространства');
    onScopedHistory?.(mergeWorkplaceHistory(history, [], tenant, workplace));
    return history;
  });
  const [history, result] = await Promise.all([scoped, records]);
  if (result.error) throw result.error;
  return mergeWorkplaceHistory(history, result.rows, tenant, workplace);
}

function mergeWorkplaceHistory(history, accountRecords, tenant, workplace) {
  const merged = new Map();
  for (const record of Array.isArray(history) ? history : []) {
    const id = String(record?.id || '').trim();
    if (id) merged.set(id, record);
  }
  for (const record of Array.isArray(accountRecords) ? accountRecords : []) {
    const id = String(record?.id || record?.sourceId || '').trim();
    if (!id || String(record?.tenantId || '').trim() !== tenant) continue;
    if (String(record?.workplaceId || record?.workplaceKey || '').trim() !== workplace ||
        record.deleted === true || ['cancelled','canceled','deleted'].includes(String(record?.status || '').trim().toLowerCase())) {
      merged.delete(id); continue;
    }
    merged.set(id, record);
  }
  return [...merged.values()].sort((left, right) => {
    const a = `${String(left?.date || '').slice(0, 10)}T${String(left?.from || '')}`;
    const b = `${String(right?.date || '').slice(0, 10)}T${String(right?.from || '')}`;
    return b.localeCompare(a);
  });
}

export async function getGlobalContactRecord(tenantId, recordId) {
  const detail=await jsonResponse(
    await request(`/account/contacts/${encodeURIComponent(String(tenantId || ''))}/records/${encodeURIComponent(String(recordId || ''))}`, { auth: true }),
    'Не удалось открыть чек',
  );
  return requireAccountPayload(detail,value=>accountObject(value)&&value.id===String(recordId||'').trim()&&(!value.tenantId||value.tenantId===String(tenantId||'').trim())&&(!('procedures' in value)||Array.isArray(value.procedures))&&(!('finance' in value)||value.finance===null||accountObject(value.finance))&&(!('payment' in value)||value.payment===null||accountObject(value.payment)),'Не удалось открыть чек');
}

export async function getGlobalContactPersonalAccount(tenantId) {
  const detail=await jsonResponse(
    await request(`/account/contacts/${encodeURIComponent(String(tenantId || ''))}/personal-account`, { auth: true }),
    'Не удалось открыть Личный счёт',
  );
  return requireAccountPayload(detail,value=>accountObject(value)&&[value.balance,value.debtTotal,value.spendLimitPercent].every(finiteAccountMoney)&&value.spendLimitPercent<=100&&Array.isArray(value.movements)&&value.movements.every(row=>validAccountMovement(row))&&Array.isArray(value.debts)&&value.debts.every(row=>accountObject(row)&&accountText(row.id)&&finiteAccountMoney(row.originalAmount)&&finiteAccountMoney(row.outstandingAmount)&&['open','closed'].includes(row.status)&&accountText(row.occurredAt)&&Number.isFinite(Date.parse(row.occurredAt))),'Не удалось открыть Личный счёт');
}

export async function getGlobalContactDeposit(tenantId, depositId) {
  const detail=await jsonResponse(
    await request(`/account/contacts/${encodeURIComponent(String(tenantId || ''))}/deposits/${encodeURIComponent(String(depositId || ''))}`, { auth: true }),
    'Не удалось открыть депозит',
  );
  return requireAccountPayload(detail,value=>accountObject(value)&&value.depositId===String(depositId||'').trim()&&accountObject(value.terms)&&finiteAccountMoney(value.fundedAmount)&&finiteAccountMoney(value.balance)&&accountText(value.status)&&Array.isArray(value.history)&&value.history.every(row=>validAccountMovement(row,'operationId')),'Не удалось открыть депозит');
}

export async function deleteGlobalAccountRelationship(tenantId) {
  const result=await jsonResponse(
    await request(`/account/contacts/${encodeURIComponent(String(tenantId || ''))}`, {
      auth: true,
      method: 'DELETE',
    }),
    'Не удалось удалить контакт',
  );
  return requireAccountPayload(result,value=>value?.deleted===true,'Сервер не подтвердил удаление контакта');
}

export async function getAccountPreliminaryBookings() {
  const result = await accountRequest('/account/preliminary-bookings', { auth: true }, 'Не удалось загрузить предварительные записи');
  if (!Array.isArray(result?.items)) throw new AccountRequestError('Не удалось загрузить предварительные записи');
  return result.items.filter(item => item && accountText(item.id) && accountText(item.tenantId)
    && /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || '')) && Array.isArray(item.participants));
}

export async function getGlobalAccountRecords() {
  const token = getAccountToken();
  if (accountRecordsInFlight && accountRecordsInFlightToken === token) return accountRecordsInFlight;
  accountRecordsInFlightToken = token;
  const current = accountRequest('/account/records', { auth: true }, 'Не удалось загрузить историю аккаунта').then((rows) => {
    if (!Array.isArray(rows)) throw new AccountRequestError('Не удалось загрузить историю аккаунта');
    return rows;
  });
  accountRecordsInFlight = current;
  try {
    return await current;
  } finally {
    if (accountRecordsInFlight === current) {
      accountRecordsInFlight = null;
      accountRecordsInFlightToken = '';
    }
  }
}

export async function getContactNotificationChannels(tenantId) {
  const response = await request(`/account/contacts/${encodeURIComponent(tenantId)}/notification-channels`, { auth: true });
  // An older Core does not yet expose the contact-control route.
  if (response.status === 404) return null;
  const result=await jsonResponse(response, 'Не удалось загрузить каналы уведомлений');
  return requireAccountPayload(result,value=>accountObject(value)&&typeof value.push==='boolean'&&typeof value.email==='boolean','Не удалось загрузить каналы уведомлений');
}

export async function setContactNotificationChannel(tenantId, channel, enabled) {
  const result=await jsonResponse(
    await request(`/account/contacts/${encodeURIComponent(tenantId)}/notification-channels/${encodeURIComponent(channel)}`, {
      auth: true,
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    }),
    'Не удалось сохранить настройку уведомлений',
  );
  return requireAccountPayload(result,value=>typeof enabled==='boolean'&&value?.enabled===enabled,'Сервер не подтвердил сохранение настройки уведомлений');
}

export async function getAccountConsentState(tenantId) {
  const result=await jsonResponse(
    await request(`/account/contacts/${encodeURIComponent(String(tenantId || ''))}/consents`, {
      auth: true,
    }),
    'Не удалось проверить согласия',
  );
  return requireAccountPayload(result,validContactConsentState,'Не удалось проверить согласия');
}

export async function submitAccountConsents(tenantId, consents = []) {
  const result=await jsonResponse(
    await request(`/account/contacts/${encodeURIComponent(String(tenantId || ''))}/consents`, {
      auth: true,
      method: 'POST',
      body: JSON.stringify({ consents }),
    }),
    'Не удалось сохранить согласия',
  );
  const requested=(Array.isArray(consents)?consents:[]).filter(item=>item?.accepted===true);
  return requireAccountPayload(result,value=>validContactConsentState(value)&&requested.every(fact=>value.consents.some(item=>item.documentId===fact.documentId&&item.documentVersion===fact.documentVersion&&item.accepted===true)),'Сервер не подтвердил сохранение согласия');
}

export async function revokeAccountConsent(tenantId, documentId) {
  const result=await jsonResponse(
    await request(`/account/contacts/${encodeURIComponent(String(tenantId || ''))}/consents/${encodeURIComponent(String(documentId || ''))}/revoke`, {
      auth: true,
      method: 'POST',
    }),
    'Не удалось отозвать согласие',
  );
  return requireAccountPayload(result,value=>validContactConsentState(value)&&value.consents.some(item=>item.documentId===documentId&&item.accepted===false),'Сервер не подтвердил отзыв согласия');
}
