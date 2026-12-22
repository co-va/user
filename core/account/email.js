import { accountRequest } from './index.js';

export async function getAccountEmailVerification() {
  const result=await accountRequest(
    '/account/email-verification/status',
    { auth: true },
    'Не удалось проверить email',
  );
  if(typeof result?.verified!=='boolean'||typeof result?.email!=='string')throw new Error('Не удалось проверить email');
  return result;
}

export function requestAccountEmailVerification() {
  return accountRequest(
    '/account/email-verification/request',
    { auth: true, method: 'POST' },
    'Не удалось отправить письмо подтверждения',
  );
}

export async function confirmAccountEmailVerification(token) {
  const result=await accountRequest(
    '/account/email-verification/confirm',
    {
      method: 'POST',
      body: JSON.stringify({ token: String(token || '').trim() }),
    },
    'Не удалось подтвердить email',
  );
  if(result?.verified!==true||typeof result.email!=='string'||!result.email.trim())throw new Error('Сервер не подтвердил email');
  return result;
}

export function changeAccountEmail(email) {
  return accountRequest(
    '/account/email-verification/change',
    {
      auth: true,
      method: 'POST',
      body: JSON.stringify({ email }),
    },
    'Не удалось изменить email',
  );
}
