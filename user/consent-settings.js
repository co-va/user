import {
  accountErrorMessage,
  getAccountConsentState,
  revokeAccountConsent,
  submitAccountConsents,
} from '../core/account/index.js';
import {
  button,
  documentTile,
  documentTiles,
  emptyState,
  mountModal,
  modal,
  openDocumentViewer,
  openNotice,
  v2Section,
} from '../ui/user-ui.js';

import { setSurfaceHeaderActions } from '../ui/v2/z-layout.js';

function openConsentDocument(item = {}) {
  return openDocumentViewer({
    title: String(item.title || item.documentId || 'Согласие'),
    version: item.displayVersion || item.documentVersion || 1,
    content: String(item.documentText || item.text || ''),
  });
}

function consentCards(consents = [], { contactControls = false, pendingConsents = new Set() } = {}) {
  if (!consents.length) return emptyState('Согласий пока нет', 'Здесь появятся доступные согласия.');
  return documentTiles(consents.map((item, index) => documentTile({
    title: item?.title || item?.documentId || 'Согласие',
    version: item?.displayVersion || item?.documentVersion || 1,
    data: `data-account-consent-document="${index}"`,
    openData: `data-account-consent-document="${index}"`,
    toggleData: `data-account-consent-toggle="${index}"`,
    toggleChecked: Boolean(item?.accepted),
    toggleDisabled:pendingConsents.size>0,
    aria: `Открыть документ ${item?.title || item?.documentId || ''}`,
    toggleAria: `${item?.accepted ? 'Отозвать' : 'Дать'} согласие: ${item?.title || item?.documentId || ''}`,
  })), { layout: contactControls ? 'rail' : 'stack' });
}

function confirmRevoke(consent, onConfirm, onClosed) {
  const title = String(consent?.title || consent?.documentId || 'Согласие');
  const content = `<div class="form-grid">
    <div class="muted">После отзыва функции, которым необходимо это согласие, будут недоступны до повторного согласия.</div>
    <div class="modal-actions">
      ${button('Отозвать согласие', { variant: 'critical', data: 'data-confirm-consent-revoke' })}
      ${button('Отмена', { variant: 'outline', data: 'data-cancel-consent-revoke' })}
    </div>
  </div>`;
  const layer = mountModal(document.body, modal(content, { variant: 'x', title }));
  if(!layer)return null;
  const close=layer.v2Close?.bind(layer);
  let confirming=false;
  const cancel=layer.querySelector('[data-cancel-consent-revoke]');
  layer.v2Close=()=>{if(confirming)return;close?.();onClosed?.();};
  cancel?.addEventListener('click',()=>layer.v2Close?.());
  layer?.querySelector('[data-confirm-consent-revoke]')?.addEventListener('click', async (event) => {
    if(confirming)return;
    confirming=true;
    event.currentTarget.disabled=true;
    if(cancel)cancel.disabled=true;
    try {
      await onConfirm?.();
      confirming=false;
      layer.v2Close?.();
    } catch (error) {
      confirming=false;
      if(!layer.isConnected){onClosed?.();return;}
      event.currentTarget.disabled=false;
      if(cancel)cancel.disabled=false;
      openNotice({
        title: 'Согласие не отозвано',
        message: accountErrorMessage(error, 'Не удалось отозвать согласие'),
      });
    }
  });
  return layer;
}

async function resolveRecordAllowed(getRecordAllowed) {
  if (typeof getRecordAllowed !== 'function') return false;
  try {
    return (await getRecordAllowed()) === true;
  } catch {
    return false;
  }
}

export async function openAccountConsentSettings(state, {
  tenantId = state?.tenantId,
  getRecordAllowed,
  onRecord,
  onChanged,
  contactControls = false,
  booking = false,
} = {}) {
  const scopeTenantId = String(tenantId || '').trim();
  if (!scopeTenantId) {
    return openNotice({ title: 'Согласия недоступны', message: 'Не выбран контакт.' });
  }

  let consentState;
  try {
    consentState = await getAccountConsentState(scopeTenantId);
  } catch (error) {
    return openNotice({
      title: 'Согласия недоступны',
      message: accountErrorMessage(error, 'Не удалось загрузить согласия'),
    });
  }

  let consents = Array.isArray(consentState?.consents) ? consentState.consents : [];
  let recordAllowed = await resolveRecordAllowed(getRecordAllowed);
  const content = '<div class="account-consent-sheet" data-account-consent-content data-v2-stage-gesture-ignore></div>';
  const layer = mountModal(document.body, modal(content, {
    variant: booking ? 'technical' : contactControls ? 'x' : 'q',
    title: contactControls ? 'Документы' : 'Согласия',
    className: 'modal--consent-sheet',
  }));
  const host = layer?.querySelector('[data-account-consent-content]');
  if (!layer || !host) return layer;

  const pendingConsents = new Set();
  const refresh = async (documentId, confirmed) => {
    consentState = confirmed;
    consents = confirmed.consents;
    recordAllowed = await resolveRecordAllowed(getRecordAllowed);
    if (host.isConnected) render();
    try { await onChanged?.(documentId, { recordAllowed }); }
    catch { if(host.isConnected)openNotice({title:'Документы',message:'Состояние согласия сохранено. Не удалось обновить связанный экран. Откройте раздел повторно.'}); }
  };

  const bind = () => {
    host.querySelectorAll('[data-account-consent-document]').forEach((node) => node.addEventListener('click', () => {
      const item = consents[Number(node.dataset.accountConsentDocument)];
      if (item) openConsentDocument(item);
    }));

    const updateConsent = async (node, consent) => {
      const id = consent?.documentId;
      if (!id || pendingConsents.size) return;
      pendingConsents.add(id);
      host.querySelectorAll('[data-account-consent-toggle]').forEach(control=>{control.disabled=true;});
      const unlock = () => { if (pendingConsents.delete(id) && host.isConnected) render(); };
      if (consent.accepted) {
        const confirmation = confirmRevoke(consent, async () => {
          const saved = await revokeAccountConsent(scopeTenantId, id);
          await refresh(id, saved); unlock();
        }, unlock);
        if (!confirmation) unlock();
        return;
      }
      try {
        const saved = await submitAccountConsents(scopeTenantId, [{documentId:id,documentVersion:Math.max(1,Number(consent.documentVersion||1)),accepted:true,acceptedAt:new Date().toISOString()}]);
        await refresh(id,saved); unlock();
      } catch(error){unlock();openNotice({title:'Согласие не сохранено',message:accountErrorMessage(error,'Не удалось сохранить согласие')});}
    };
    host.querySelectorAll('[data-account-consent-toggle]').forEach((node) => node.addEventListener('click', () =>
      void updateConsent(node, consents[Number(node.dataset.accountConsentToggle)])));
    layer.querySelector('[data-account-consent-record]')?.addEventListener('click', () => {
      layer.v2Close?.();
      onRecord?.();
    });
  };

  function render() {
    const documents = consentCards(consents, { contactControls, pendingConsents });
    host.innerHTML = contactControls ? v2Section('Документы', documents) : documents;
    if (!contactControls) {
      const action = recordAllowed ? button('Записаться', {
        className: 'ui-button--header-action', data: 'data-account-consent-record',
      }) : '';
      if (booking) {
        host.insertAdjacentHTML('afterbegin', '<div class="modal-title"><h2>Согласия</h2></div>');
        if (action) host.insertAdjacentHTML('beforeend', '<div class="modal-actions">' + action + '</div>');
      } else setSurfaceHeaderActions(layer, action);
    }
    bind();
  }

  render();
  return layer;
}
