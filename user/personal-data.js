import { accountErrorMessage, updateGlobalAccount } from '../core/account/index.js';
import { changeAccountEmail, getAccountEmailVerification } from '../core/account/email.js';
import {
  formValidationMessage,
  openNotice,
  openSharedPersonalDataEditor,
  readSharedPersonalDataEditor,
  setSharedActionVisible,
} from '../ui/user-ui.js';

function profileData(account = {}) {
  return account.profileData && typeof account.profileData === 'object' ? account.profileData : {};
}

function formSignature(form) {
  return JSON.stringify([...new FormData(form).entries()].map(([key, value]) => [key, String(value)]));
}

async function syncEmailStatus(layer) {
  const status = layer?.querySelector('[data-account-email-status]');
  if (!status) return;
  try {
    const state = await getAccountEmailVerification();
    status.textContent = state?.verified ? 'Email подтверждён.' : 'Email не подтверждён.';
  } catch {
    status.textContent = 'Статус email сейчас недоступен.';
  }
}

export function openAccountPersonalDataZ(root, state, { onSaved, onDirtyChange, onClosed, headerActions = '' } = {}) {
  const layer = openSharedPersonalDataEditor({
    account: state.account || {},
    headerActions,
    onClose: () => {
      onDirtyChange?.(false);
      onClosed?.();
    },
  });
  if (!layer) return null;

  void syncEmailStatus(layer);

  const form = layer.querySelector('[data-account-personal-form]');
  const errorNode = layer.querySelector('[data-account-personal-error]');
  const saveButton = layer.querySelector('[data-account-personal-save]');
  const saveActions = saveButton?.closest('[data-account-personal-save-slot]');
  const initialSignature = form ? formSignature(form) : '';
  let submitting = false;
  const syncDirty = () => {
    const dirty = Boolean(form && formSignature(form) !== initialSignature);
    setSharedActionVisible(saveActions, dirty);
    onDirtyChange?.(dirty);
  };
  form?.addEventListener('input', syncDirty);
  form?.addEventListener('change', syncDirty);

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting) return;
    const validationError = formValidationMessage(form);
    if (validationError) {
      if (errorNode) errorNode.textContent = validationError;
      return;
    }

    if (errorNode) errorNode.textContent = '';
    if (saveButton) saveButton.disabled = true;
    submitting = true;
    let profileSaved = false;
    let changingEmail = false;
    try {
      const values = readSharedPersonalDataEditor(form);
      const currentProfile = profileData(state.account || {});
      const requestedEmail = values.email;
      const currentEmail = String(state.account?.email || '').trim().toLowerCase();
      const payload = {
        name: values.name,
        surname: values.surname,
        phone: values.phone,
        profileData: {
          ...currentProfile,
          phones: values.phones,
          emails: values.emails,
          telegram: values.telegram,
          telegrams: values.telegrams,
          gender: values.gender,
          birthDate: values.birthDate,
          links: values.links,
        },
      };
      const account = await updateGlobalAccount(payload);
      state.account = account;
      profileSaved = true;

      if (requestedEmail && requestedEmail !== currentEmail) {
        changingEmail = true;
        const result = await changeAccountEmail(requestedEmail);
        if (result?.accepted !== true) throw new Error('Отправка письма не подтверждена сервером. Попробуйте позже.');
        if (result.alreadyVerified === true) openNotice({ title: 'Подтверждение email', message: 'Email уже подтверждён.', action: 'Закрыть' });
        else if (result.sent === true) openNotice({ title: 'Подтвердите новый email', message: `Письмо принято почтовым сервером для ${requestedEmail}. Email изменится после подтверждения по ссылке.`, action: 'Закрыть' });
        else throw new Error(result.throttled === true ? 'Повторная отправка письма временно ограничена. Попробуйте позже.' : 'Отправка письма не подтверждена сервером. Попробуйте позже.');
        changingEmail = false;
      }

      onDirtyChange?.(false);
      layer.v2Close?.();
      await onSaved?.(account);
    } catch (error) {
      if (profileSaved && changingEmail) {
        try { await onSaved?.(state.account); } catch { /* The profile was already saved. */ }
      }
      submitting = false;
      if (saveButton) saveButton.disabled = false;
      const message = accountErrorMessage(error, error instanceof Error ? error.message : 'Не удалось сохранить данные');
      openNotice({
        title: profileSaved ? (changingEmail ? 'Email не изменён' : 'Данные сохранены') : 'Данные не сохранены',
        message: profileSaved ? (changingEmail ? 'Остальные данные сохранены. ' + message : 'Не удалось обновить экран. Откройте раздел повторно.') : message,
        action: 'Закрыть',
        variant: 'technical',
      });
    }
  });

  setSharedActionVisible(saveActions, false);
  return layer;
}
