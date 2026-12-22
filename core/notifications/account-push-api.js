import { accountRequest } from '../account/index.js';

function pushRequest(path, options = {}) {
  return accountRequest(
    `/account/push${path}`,
    { auth: true, ...options },
    'Не удалось выполнить настройку Push',
  );
}

export async function getGlobalWebPushConfiguration() {
  const result=await pushRequest('/config');
  if(typeof result?.enabled!=='boolean'||typeof result.publicKey!=='string'||(result.enabled&&!result.publicKey.trim()))throw new Error('Не удалось проверить настройку Push');
  return result;
}

export async function getGlobalWebPushSubscriptionState(endpoint) {
  const value = String(endpoint || '').trim();
  const result=await pushRequest(`/subscription?endpoint=${encodeURIComponent(value)}`);
  if(typeof result?.subscribed!=='boolean'||typeof result.enabled!=='boolean')throw new Error('Не удалось проверить Push-подписку');
  return result;
}

export async function saveGlobalWebPushSubscription(subscription) {
  const result=await pushRequest('/subscription', {
    method: 'PUT',
    body: JSON.stringify({ subscription }),
  });
  if(result?.subscribed!==true||result.endpoint!==subscription?.endpoint)throw new Error('Сервер не подтвердил Push-подписку');
  return result;
}

export async function deleteGlobalWebPushSubscription(endpoint) {
  const result=await pushRequest('/subscription', {
    method: 'DELETE',
    body: JSON.stringify({ endpoint }),
  });
  if(result?.subscribed!==false)throw new Error('Сервер не подтвердил отключение Push');
  return result;
}
