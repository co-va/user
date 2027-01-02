import {
  acceptGlobalAccountTerms,
  accountErrorMessage,
  clearAccount,
  getAccountTerms,
  getAccountToken,
  getGlobalAccount,
  getGlobalAccountPlatformState,
  getGlobalAccountRecords,
  getAccountPreliminaryBookings,
  getGlobalAccountRelationships,
  getRememberedAccountIdentifier,
  isAccountSystemError,
  loginGlobalAccount,
  prepareGlobalAccount,
  registerGlobalAccount,
} from '../core/account/index.js';
import { button } from '../ui/buttons/index.js';
import { documentTile, documentTiles, openDocumentViewer } from '../ui/documents/index.js';
import { field, formValidationMessage, initPasswordFields, passwordField, phoneField } from '../ui/inputs/index.js';
import { openNotice } from '../ui/modals/index.js';
import { v2Sticker } from '../ui/v2/sticker.js';
import { formError, formView } from '../ui/forms/index.js';

let shellPromise = null;

function loadShell() {
  if (!shellPromise) shellPromise = import('./account-shell.js').catch((error) => {
    shellPromise = null;
    throw error;
  });
  return shellPromise;
}

async function renderShell(root, state, callbacks) {
  const { renderGlobalAccount } = await loadShell();
  return renderGlobalAccount(root, state, callbacks);
}

function renderLoading(root) {
  root.innerHTML = '<div class="app-bootstrap" role="status" aria-label="Загрузка"></div>';
}

function renderProfileUnavailable(root, initial = {}) {
  root.innerHTML = `<section class="user-account">${v2Sticker({
    title: 'Продолжим?',
    body: 'Не все данные загрузились с первого раза. Нажмите «Продолжить».',
    action: '<button class="ui-button" type="button" data-user-profile-retry>Продолжить</button>',
    className: 'v2-sticker-screen--auth',
  })}</section>`;
  root.querySelector('[data-user-profile-retry]')?.addEventListener('click', () => {
    void renderUser(root, initial);
  });
}

function userError(error, fallbackMessage) {
  const message = accountErrorMessage(error, fallbackMessage);
  if (!isAccountSystemError(error)) return message;
  openNotice({
    title: 'Не удалось выполнить действие',
    message,
    action: 'Закрыть',
    variant: 'technical',
  });
  return '';
}

function openPlatformDocument(document = {}) {
  return openDocumentViewer({
    title: document?.title || 'Документ',
    version: document?.version || 1,
    content: document?.content ?? document?.text ?? '',
  });
}

function createState(initial = {}) {
  const journalDate = String(initial.journalDate || '').trim();
  const tab = String(initial.tab || 'home');
  return {
    accountDraft: {},
    contactErrors: {},
    account: null,
    accountTerms: null,
    accountTermsAccepted: false,
    relationships: [],
    relationshipsLoaded: false,
    relationshipsPromise: null,
    accountRecords: [],
    preliminaryBookings: [],
    accountRecordsLoaded: false,
    error: '',
    accountJournalDate: /^\d{4}-\d{2}-\d{2}$/.test(journalDate)
      ? new Date(`${journalDate}T12:00:00`)
      : null,
    accountTab: tab==='chat'&&initial.support===true?'chat-thread':tab,
    accountChatSupport: tab==='chat'&&initial.support===true,
    accountChatReturn: tab==='chat'&&initial.support===true?'chat':undefined,
    accountChatTargetTenantId: tab==='chat'&&initial.support!==true?String(initial.tenantId||'').trim():'',
    accountSelectedContactTenantId: tab === 'contact-detail' ? String(initial.tenantId || '') : '',
  };
}

function termsFact(state) {
  const document = state.accountTerms || {};
  return {
    key: String(document.key || ''),
    version: Math.max(1, Number(document.version || 1)),
    accepted: Boolean(state.accountTermsAccepted),
    acceptedAt: new Date().toISOString(),
  };
}

function startRecord(contactId, options = {}) {
  const id = String(contactId || '').trim();
  if (!id) return;
  const repeatRequest = options?.repeatRequest && typeof options.repeatRequest === 'object'
    ? options.repeatRequest
    : null;
  const workplaceKey = String(
    options?.workplaceKey
    || repeatRequest?.workplaceId
    || repeatRequest?.workplaceKey
    || ''
  ).trim();
  window.dispatchEvent(new CustomEvent('cova:user-record-start', {
    detail: {
      contactId: id,
      workplaceKey,
      repeatRequest,
    },
  }));
}

async function loadRelationships(state) {
  if (state.relationshipsLoaded) return state.relationships;
  if (!state.relationshipsPromise) {
    state.relationshipsPromise = getGlobalAccountRelationships()
      .then((relationships) => {
        state.relationships = Array.isArray(relationships) ? relationships : [];
        state.relationshipsLoaded = true;
        return state.relationships;
      })
      .finally(() => {
        state.relationshipsPromise = null;
      });
  }
  return state.relationshipsPromise;
}

function shellCallbacks(root, state) {
  return {
    onStartRecord: startRecord,
    onContacts: () => loadAccountContacts(root, state),
    onRecords: () => loadAccountRecords(root, state),
    onLogout: () => {
      window.dispatchEvent(new Event('user:auth-logout'));
      clearAccount();
      state.account = null;
      state.relationships = [];
      state.relationshipsLoaded = false;
      state.relationshipsPromise = null;
      state.accountRecords = [];
      state.preliminaryBookings = [];
      state.preliminaryBookingsPromise = null;
      state.overviewVenues?.clear();
      state.bookingProfessionalNames?.clear();
      state.accountRecordsLoaded = false;
      state.accountTab = 'home';
      delete state.personalJournalEnabled;
      state.recordsPromise = null;
      root.accountJournalDispose?.();
      root.accountJournalDispose = null;
      root.accountOverviewDispose?.();
      root.accountOverviewDispose = null;
      root.accountChatDispose?.();
      root.accountChatDispose = null;
      delete state.accountChatTargetTenantId; delete state.accountChatSupport; delete state.accountChatContact; delete state.accountChatConversation; delete state.accountChatReturn; delete state.accountChatListQuery; delete state.accountChatContactQuery;
      root.accountRecordEvents?.abort();
      state.error = '';
      renderEntry(root, state);
    },
  };
}

function loadAccountContacts(root, state) {
  if (state.relationshipsLoaded || state.relationshipsPromise) return;
  state.relationshipsError = false;
  const refresh = () => {
    if (!root.isConnected || root.userRelationshipState !== state || !state.account) return;
    if (state.accountTab === 'contacts') root.querySelector('[data-account-contact-list]')?.userContactSearchRefresh?.();
    if (state.accountTab === 'home') root.querySelector('[data-user-overview-bookings]')?.userOverviewRefresh?.();
    root.querySelector('[data-account-journal-root]')?.userJournalRefresh?.();
  };
  void loadRelationships(state).then(refresh).catch(() => {
    state.relationshipsError = true;
    refresh();
  });
}

function refreshVisibleRecords(root, state, { afterPending = false } = {}) {
  if (state.recordsPromise && !afterPending) {
    loadPreliminaryBookings(root, state);
    return;
  }
  state.accountRecordsLoaded = false;
  if (root.querySelector('[data-user-overview-bookings], [data-account-journal-root]')) {
    if (state.recordsPromise) void state.recordsPromise.then(() => {
      if (root.userRelationshipState === state && state.account) {
        state.accountRecordsLoaded = false;
        loadAccountRecords(root, state);
      }
    });
    else loadAccountRecords(root, state);
  }
}

function loadPreliminaryBookings(root, state) {
  if (state.preliminaryBookingsPromise) return;
  const account = state.account;
  const pending = getAccountPreliminaryBookings().then((items) => {
    if (!root.isConnected || root.userRelationshipState !== state || state.account !== account) return;
    state.preliminaryBookings = items;
    root.querySelector('[data-account-journal-root]')?.userJournalRefresh?.();
    root.querySelector('[data-user-overview-bookings]')?.userOverviewRefresh?.();
  }).catch(() => {
    // Preserve the last confirmed snapshot on a failed refresh. Ordinary records
    // are independently loaded and do not depend on the preliminary endpoint.
  }).finally(() => {
    if (state.preliminaryBookingsPromise === pending) state.preliminaryBookingsPromise = null;
  });
  state.preliminaryBookingsPromise = pending;
}

function loadAccountRecords(root, state) {
  loadPreliminaryBookings(root, state);
  if (state.accountRecordsLoaded || state.recordsPromise) return;
  const account = state.account;
  const pending = getGlobalAccountRecords().then((records) => {
    if (!root.isConnected || root.userRelationshipState !== state || state.account !== account) return;
    state.accountRecords = Array.isArray(records) ? records : [];
    state.accountRecordsLoaded = true;
    const status = root.querySelector('[data-user-h-record-status]');
    if (status) { status.hidden = true; status.textContent = ''; }
    root.querySelector('[data-account-journal-root]')?.userJournalRefresh?.();
    root.querySelector('[data-user-overview-bookings]')?.userOverviewRefresh?.();
  }).catch(() => {
    if (root.userRelationshipState === state && state.account === account) {
      const status = root.querySelector('[data-user-h-record-status]');
      if (status) { status.hidden = false; status.textContent = 'Не удалось загрузить записи.'; }
    }
  }).finally(() => {
    if (state.recordsPromise === pending) state.recordsPromise = null;
  });
  state.recordsPromise = pending;
}

async function renderHome(root, state) {
  const account = state.account || await getGlobalAccount();
  if (!account) {
    renderEntry(root, state);
    return;
  }
  state.account = account;
  root.userRelationshipState = state;
  root.accountRecordEvents?.abort();
  const events = new AbortController();
  root.accountRecordEvents = events;
  state.refreshRecords = (options) => {
    if (root.isConnected && root.userRelationshipState === state && state.account) refreshVisibleRecords(root, state, options);
  };
  window.addEventListener('cova:user-record-created', ({ detail }) => {
    if (root.isConnected && root.userRelationshipState === state && state.account) {
      const { tenantId, professionalName, workplace } = detail || {};
      if (tenantId && professionalName) (state.bookingProfessionalNames ||= new Map()).set(tenantId, professionalName);
      if (tenantId && workplace?.key) (state.overviewVenues ||= new Map()).set(JSON.stringify([tenantId, workplace.key]), workplace);
      const date = String(detail?.date || '');
      state.accountJournalDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T12:00:00') : null;
      state.accountTab = 'journal';
      state.refreshRecords({ afterPending: true });
      // Keep the authorized session, contacts and hydrated names when returning
      // from booking. Only records changed; don't reboot the app.
      void renderShell(root, state, shellCallbacks(root, state));
    }
  }, { signal: events.signal });
  if(state.accountTab==='chat'&&state.accountChatTargetTenantId){
    const target=state.accountChatTargetTenantId;
    delete state.accountChatTargetTenantId;
    const relationships=await loadRelationships(state).catch(()=>[]);
    if(!root.isConnected||root.userRelationshipState!==state||!state.account)return;
    const contact=relationships.find(row=>String(row.tenantId)===target);
    if(contact){state.accountChatContact=contact;state.accountChatConversation=null;state.accountChatReturn='chat';state.accountTab='chat-thread';}
  }
  if (state.accountTab === 'contacts' || state.accountTab === 'contact-detail') {
    await loadRelationships(state).catch(() => { state.relationshipsError = true; });
  }
  await renderShell(root, state, shellCallbacks(root, state));

  // Verification never blocks the menu or its pages.
  if (root.isConnected && root.userRelationshipState === state) {
    void import('./email-verification-reminder.js')
      .then(({ offerAccountEmailVerificationReminder }) => offerAccountEmailVerificationReminder(root, state))
      .catch(() => undefined);
  }
}

async function continueIdentity(root, state) {
  const platformState = await getGlobalAccountPlatformState();
  state.accountTerms = platformState?.document || state.accountTerms;
  state.accountTermsAccepted = Boolean(platformState?.accepted);
  if (!platformState?.accepted) {
    renderLegal(root, state);
    return;
  }
  await renderHome(root, state);
}

function renderEntry(root, state) {
  root.userRelationshipState = state;
  const rememberedIdentifier = state.accountDraft?.identifier
    || state.accountDraft?.email
    || state.accountDraft?.phone
    || getRememberedAccountIdentifier()
    || '';

  const form = formView(`
    ${field({ label: 'Телефон или email', name: 'identifier', value: rememberedIdentifier, required: true, autocomplete: 'username' })}
    ${passwordField({ label: 'Пароль', name: 'password', required: true, autocomplete: 'current-password' })}
    ${formError(state.error)}
    <button type="button" class="v2-sticker-link" data-global-account-forgot>Забыли пароль?</button>
    <button type="button" class="v2-sticker-link" data-global-account-register>Зарегистрироваться</button>
  `, { data: 'id="global-account-entry" data-global-account-entry' });

  root.innerHTML = `<section class="user-account">${v2Sticker({
    title: 'Вход',
    body: form,
    action: '<button class="ui-button" type="submit" form="global-account-entry">Войти</button>',
    className: 'v2-sticker-screen--auth',
    closeData: 'data-global-account-u-close',
  })}</section>`;

  initPasswordFields(root);
  let submitting=false;
  const lockEntry=()=>{
    submitting=true;
    root.querySelectorAll('[data-global-account-u-close], [data-global-account-register], [data-global-account-forgot], [form="global-account-entry"]')
      .forEach(control=>{control.disabled=true;});
  };
  root.querySelector('[data-global-account-u-close]')?.addEventListener('click', () => {
    if(submitting)return;
    if (window.history.length > 1) window.history.back();
  });

  const authForm = root.querySelector('[data-global-account-entry]');
  root.querySelector('[data-global-account-register]')?.addEventListener('click', async () => {
    if(submitting)return;
    lockEntry();
    const data = new FormData(authForm);
    const identifier = String(data.get('identifier') || '').trim();
    state.accountDraft = {
      ...(state.accountDraft || {}),
      identifier,
      ...(identifier.includes('@') ? { email: identifier.toLowerCase() } : { phone: identifier }),
    };
    state.error = '';
    try {
      state.accountTerms = await getAccountTerms();
      state.accountTermsAccepted = false;
      renderDetails(root, state);
    } catch (error) {
      state.error = userError(error, 'Не удалось открыть регистрацию');
      renderEntry(root, state);
    }
  });

  authForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if(submitting)return;
    const validationError = formValidationMessage(authForm);
    if (validationError) {
      state.error = validationError;
      renderEntry(root, state);
      return;
    }

    const data = new FormData(authForm);
    const identifier = String(data.get('identifier') || '').trim();
    const password = String(data.get('password') || '');
    lockEntry();

    let loginSucceeded = false;
    try {
      // Fetch the workspace in parallel with login, without blocking auth.
      void loadShell().catch(() => undefined);
      const payload = await loginGlobalAccount(identifier, password);
      loginSucceeded = true;
      state.account = payload.account;
      state.error = '';
      await continueIdentity(root, state);
    } catch (error) {
      if (loginSucceeded) {
        if (root.isConnected) renderProfileUnavailable(root);
        return;
      }
      state.error = userError(error, 'Не удалось войти');
      renderEntry(root, state);
    }
  });
}

function renderDetails(root, state) {
  const draft = state.accountDraft || {};
  const contactErrors = state.contactErrors || {};

  const form = formView(`
    ${field({ label: 'Имя', name: 'name', value: draft.name || '', required: true, autocomplete: 'given-name' })}
    ${field({ label: 'Фамилия', name: 'surname', value: draft.surname || '', autocomplete: 'family-name' })}
    ${phoneField({ label: 'Телефон', name: 'phone', value: draft.phone || '', required: true })}
    ${formError(contactErrors.phone || '')}
    ${field({ label: 'Email', name: 'email', value: draft.email || '', type: 'email', required: true, autocomplete: 'email' })}
    ${formError(contactErrors.email || '')}
    ${passwordField({ label: 'Пароль', name: 'password', required: true, autocomplete: 'new-password' })}
    ${passwordField({ label: 'Повтор пароля', name: 'repeatPassword', required: true, autocomplete: 'new-password' })}
    ${formError(state.error)}
  `, { data: 'id="global-account-registration" data-global-account-form' });

  root.innerHTML = `<section class="user-account">${v2Sticker({
    title: 'Регистрация',
    body: form,
    action: '<button class="ui-button" type="submit" form="global-account-registration">Подтвердить</button>',
    className: 'v2-sticker-screen--auth',
    closeData: 'data-global-registration-u-close',
  })}</section>`;

  initPasswordFields(root);
  let submitting=false;
  root.querySelector('[data-global-registration-u-close]')?.addEventListener('click', () => {
    if(submitting)return;
    state.error = '';
    renderEntry(root, state);
  });

  const registrationForm = root.querySelector('[data-global-account-form]');
  registrationForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if(submitting)return;
    const validationError = formValidationMessage(registrationForm);
    if (validationError) {
      state.error = validationError;
      renderDetails(root, state);
      return;
    }

    const data = new FormData(registrationForm);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const phone = String(data.get('phone') || '').trim();
    const password = String(data.get('password') || '');
    const repeatPassword = String(data.get('repeatPassword') || '');

    if (password !== repeatPassword) {
      state.error = 'Пароли не совпадают.';
      renderDetails(root, state);
      return;
    }

    state.accountDraft = {
      ...(state.accountDraft || {}),
      name: String(data.get('name') || '').trim(),
      surname: String(data.get('surname') || '').trim(),
      email,
      phone,
      password,
    };

    submitting=true;
    root.querySelectorAll('[data-global-registration-u-close], [form="global-account-registration"]').forEach(control=>{control.disabled=true;});
    try {
      const prepared = await prepareGlobalAccount({ email, phone });
      const conflict = 'Этот контакт уже зарегистрирован. Войдите в учетную запись.';
      state.contactErrors = {
        email: prepared?.conflicts?.email ? conflict : '',
        phone: prepared?.conflicts?.phone ? conflict : '',
      };
      if (state.contactErrors.email || state.contactErrors.phone) {
        state.error = '';
        renderDetails(root, state);
        return;
      }
      if (!state.accountTerms) state.accountTerms = await getAccountTerms();
      state.accountTermsAccepted = false;
      renderLegal(root, state);
    } catch (error) {
      state.error = userError(error, 'Не удалось проверить контакты');
      renderDetails(root, state);
    }
  });
}

function renderLegal(root, state) {
  const document = state.accountTerms;
  if (!document) {
    renderLoading(root);
    void getAccountTerms()
      .then((terms) => {
        state.accountTerms = terms;
        renderLegal(root, state);
      })
      .catch((error) => {
        state.error = userError(error, 'Не удалось загрузить Условия использования');
        renderEntry(root, state);
      });
    return;
  }

  const cards = documentTiles([documentTile({
    title: document.title || 'Условия использования учетной записи',
    version: document.version || 1,
    openData: 'data-global-platform-document',
    toggleData: 'data-global-platform-toggle',
    toggleChecked: Boolean(state.accountTermsAccepted),
    aria: 'Открыть Условия использования учетной записи',
    toggleAria: 'Принять Условия использования учетной записи',
  })], { layout: 'rail' });

  root.innerHTML = `<section class="user-account">${v2Sticker({
    title: 'Документы',
    body: `${cards}${button('Продолжить', {
      data: 'data-global-platform-continue',
      disabled: !state.accountTermsAccepted,
    })}${formError(state.error)}`,
    className: 'v2-sticker-screen--legal',
    closeData: 'data-global-legal-u-close',
  })}</section>`;

  let saving=false;
  root.querySelector('[data-global-legal-u-close]')?.addEventListener('click', () => {
    if(saving)return;
    if (state.account) {
      clearAccount();
      state.account = null;
      renderEntry(root, state);
      return;
    }
    renderDetails(root, state);
  });
  root.querySelector('[data-global-platform-document]')?.addEventListener('click', () => {
    openPlatformDocument(document);
  });
  root.querySelector('[data-global-platform-toggle]')?.addEventListener('click', () => {
    if(saving)return;
    state.accountTermsAccepted = !state.accountTermsAccepted;
    renderLegal(root, state);
  });
  root.querySelector('[data-global-platform-continue]')?.addEventListener('click', async (event) => {
    if(saving || !state.accountTermsAccepted) return;
    saving=true;
    root.querySelectorAll('[data-global-legal-u-close], [data-global-platform-toggle], [data-global-platform-continue]').forEach(control=>{control.disabled=true;});
    try {
      if (!state.account) {
        const payload = await registerGlobalAccount({
          ...state.accountDraft,
          password: state.accountDraft.password,
          accountTerms: termsFact(state),
        });
        state.account = payload.account;
      } else {
        await acceptGlobalAccountTerms(termsFact(state));
      }
      state.error = '';
      await renderHome(root, state);
    } catch (error) {
      state.error = userError(error, 'Не удалось сохранить документ');
      renderLegal(root, state);
    }
  });
}

export async function renderUser(root, initial = {}) {
  const state = createState(initial);
  root.accountRecordEvents?.abort();
  root.accountOverviewDispose?.();
  root.accountOverviewDispose = null;
  root.accountChatDispose?.();
  root.accountChatDispose = null;
  root.userRelationshipState = state;
  if (!getAccountToken()) {
    renderEntry(root, state);
    return;
  }
  renderLoading(root);
  // Overlap Shared workspace module loading with the two existing session
  // requests instead of serially waiting for the API before fetching the UI.
  void loadShell().catch(() => undefined);

  try {
    const [account, platformState] = await Promise.all([
      getGlobalAccount(),
      getGlobalAccountPlatformState(),
    ]);
    if (!root.isConnected) return;
    if (!account) {
      renderEntry(root, state);
      return;
    }

    state.account = account;
    state.accountTerms = platformState?.document || state.accountTerms;
    state.accountTermsAccepted = Boolean(platformState?.accepted);
    if (!platformState?.accepted) {
      renderLegal(root, state);
      return;
    }
    await renderHome(root, state);
  } catch {
    if (!root.isConnected) return;
    if (!getAccountToken()) {
      renderEntry(root, state);
      return;
    }
    renderProfileUnavailable(root, initial);
  }
}
