import { accountRequest, accountSession, assertAccountSession } from '../account/index.js';

let syncInFlight = null;
let lastSyncAt = 0;
let syncSession=null;
function validProviderState(value,provider,withPlatform=false){return value&&value.provider===provider&&typeof value.available==='boolean'&&typeof value.connected==='boolean'&&typeof value.exportCalendarId==='string'&&(!withPlatform||typeof value.platformEnabled==='boolean')&&Array.isArray(value.calendars)&&value.calendars.every(calendar=>calendar&&typeof calendar.id==='string'&&calendar.id.trim()&&typeof calendar.name==='string'&&typeof calendar.writable==='boolean'&&typeof calendar.enabled==='boolean'&&typeof calendar.primary==='boolean'&&typeof calendar.export==='boolean');}
function validStatus(value,withPlatform=false){return validProviderState(value?.google,'google',withPlatform)&&validProviderState(value?.yandex,'yandex',withPlatform);}

export async function getAccountCalendarStatus() {
  const result=await accountRequest('/account/calendar', { auth: true }, 'Не удалось загрузить календарь.');
  if(!validStatus(result,true))throw new Error('Не удалось проверить состояние календарей.');
  return result;
}

export async function beginGoogleCalendarConnection() {
  const payload = await accountRequest(
    '/account/calendar/google/connect',
    { auth: true, method: 'POST' },
    'Не удалось подключить Google Calendar.',
  );
  let url;
  try {url=new URL(String(payload?.url||''));}catch{throw new Error('Google не вернул ссылку подключения.');}
  if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth')throw new Error('Google не вернул ссылку подключения.');
  window.location.assign(url.href);
}

export async function connectYandexCalendar({ login = '', password = '' } = {}) {
  const result=await accountRequest(
    '/account/calendar/yandex/connect',
    {
      auth: true,
      method: 'POST',
      body: JSON.stringify({ login, password }),
    },
    'Не удалось подключить Яндекс Календарь.',
  );
  if(!(validStatus(result)&&result.yandex.connected===true))throw new Error('Сервер не подтвердил подключение Яндекс Календаря.');
  return result;
}

export async function disconnectAccountCalendar(provider) {
  const result=await accountRequest(
    `/account/calendar/${encodeURIComponent(String(provider || ''))}`,
    { auth: true, method: 'DELETE' },
    'Не удалось отключить календарь.',
  );
  if(!(validStatus(result)&&result?.[provider]?.connected===false))throw new Error('Сервер не подтвердил отключение календаря.');
  return result;
}

export async function setAccountCalendarExport(provider, calendarId) {
  const result=await accountRequest(
    `/account/calendar/${encodeURIComponent(String(provider || ''))}/export`,
    {
      auth: true,
      method: 'PUT',
      body: JSON.stringify({ calendarId }),
    },
    'Не удалось изменить экспорт календаря.',
  );
  if(!(validStatus(result)&&result?.[provider]?.exportCalendarId===calendarId&&result[provider].calendars.some(calendar=>calendar.id===calendarId&&calendar.export===true)))throw new Error('Сервер не подтвердил выбранный календарь.');
  return result;
}

export function syncAccountCalendars({ force = false } = {}) {
  const session=accountSession();
  if(!syncSession||syncSession.token!==session.token||syncSession.revision!==session.revision){syncSession=session;syncInFlight=null;lastSyncAt=0;}
  if (!session.token) return Promise.resolve({ connected: 0, synced: 0, skipped: true });
  if (syncInFlight) return syncInFlight;
  if (!force && Date.now() - lastSyncAt < 60_000) return Promise.resolve({ connected: 0, synced: 0, skipped: true });
  const pending=accountRequest(
    '/account/calendar/sync',
    { auth: true, method: 'POST' },
    'Не удалось синхронизировать календарь.',
  )
    .then((result) => {
      assertAccountSession(session);
      if(!Number.isInteger(result?.connected)||result.connected<0||!Number.isInteger(result?.synced)||result.synced<0||result.synced>result.connected||!Array.isArray(result.errors))throw new Error('Сервер не подтвердил синхронизацию календаря.');
      if(!result.errors.length)lastSyncAt=Date.now();
      if (result.connected > 0) {
        window.dispatchEvent(new CustomEvent('cova:account-calendar-synced', { detail: result }));
      }
      return result;
    })
    .finally(()=>{if(syncInFlight===pending)syncInFlight=null;});
  syncInFlight=pending;
  return pending;
}
