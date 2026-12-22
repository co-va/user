import { accountRequest } from './index.js';

export async function requestAccountPasswordReset(identifier) {
  const result=await accountRequest('/account/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ identifier: String(identifier || '').trim() }),
  }, 'Не удалось отправить ссылку восстановления');
  if(result?.accepted!==true)throw new Error('Сервис восстановления не подтвердил запрос.');
  return result;
}

export async function confirmAccountPasswordReset(token, newPassword) {
  const result=await accountRequest('/account/password-reset/confirm', {
    method: 'POST',
    body: JSON.stringify({
      token: String(token || '').trim(),
      newPassword: String(newPassword || ''),
    }),
  }, 'Не удалось изменить пароль');
  if(result?.changed!==true)throw new Error('Сервер не подтвердил изменение пароля.');
  return result;
}
