import { formValidationMessage, phoneField } from '../ui/inputs/index.js';
import { getAccountConsentState, getGlobalAccount, searchGlobalAccountContacts } from '../core/account/index.js';
import { searchField } from '../ui/inputs/index.js';
import { compactControl } from '../ui/buttons/index.js';
import { openAnchoredPicker } from '../ui/selectors/anchored.js';
import { exactDirectoryPhone } from './contact-search.js';
import { openAccountConsentSettings } from './consent-settings.js';
import {
  createContactRecord,
  createParticipantRecord,
  UnconfirmedRecordCreation,
  getContactRecordContext,
  getContactRecordQuote,
  getRecordContacts,
} from '../core/record/platform-api.js';
import {
  getRecordProcedures,
  getRecordSlots,
  getRecordTimeRows,
  getRecordWorkingDates,
  recordProcedureCost,
  recordProcedurePriceText,
  recordSelectionQuote,
} from '../core/record/availability.js';
import {
  escapeHtml,
  field,
  openNotice,
  openRecordCreationOwner,
  recordMiniCard,
  durationText,
  recordContactList,
  v2ListEntry,
  v2ListEntries,
} from '../ui/user-ui.js';
import { openRecords } from './record-flow.js';

let activeOwner = null;

function text(value) {
  return String(value ?? '').trim();
}

function money(value) {
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Number(value) || 0)} ₽`;
}

function formatDate(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}.${match[2]}.${match[1].slice(-2)}` : String(value || '');
}

function contactProfile(target = {}) {
  const context = target?.context && typeof target.context === 'object' ? target.context : {};
  return context?.profile || target?.profile || {};
}

function contactTitle(target = {}) {
  const profile = contactProfile(target);
  return [profile.name, profile.surname].filter(Boolean).join(' ').trim() || 'Контакт';
}

function contactSearchText(target = {}) {
  const profile = contactProfile(target);
  return [contactTitle(target), profile.profession, profile.phone]
    .map((value) => text(value).toLocaleLowerCase('ru'))
    .filter(Boolean)
    .join(' ');
}

function contactList(targets = []) {
  return recordContactList(targets.map((target) => {
    const profile = contactProfile(target);
    const title = contactTitle(target);
    return {
      key: text(target.tenantId),
      name: title,
      overline: text(profile.profession),
      phone: text(profile.phone),
      aria: `Выбрать специалиста ${title}`,
    };
  }), {
    data: 'data-user-record-contact',
    empty: 'Специалист не найден.',
  });
}

function workplaceRows(context = {}, workplaces = []) {
  return v2ListEntries(workplaces.map((workplace) => {
    const workplaceKey = text(workplace?.key);
    const available = getRecordWorkingDates(context, workplaceKey).length > 0;
    return v2ListEntry({
      title: text(workplace?.name) || 'Рабочее пространство',
      subtitle: [workplace?.city, workplace?.address].map(text).filter(Boolean).join(', '),
      interactive: available,
      data: available ? `data-user-record-workplace="${escapeHtml(workplaceKey)}"` : '',
      aria: available ? `Выбрать рабочее пространство ${text(workplace?.name)}` : '',
    });
  }));
}

function procedureEntry(procedure, workplaceKey) {
  return {
    id: text(procedure?.id),
    name: text(procedure?.name),
    cost: recordProcedureCost(procedure, workplaceKey),
    priceText: recordProcedurePriceText(procedure, workplaceKey),
    duration: Math.max(0, Number(procedure?.duration) || 0),
    raw: procedure,
  };
}

function summaryMarkup(state = {}, workplaceKey = '', context = {}, professionalName = '', confirmedQuote = null) {
  const workplace = (Array.isArray(context?.workplaces) ? context.workplaces : [])
    .find((item) => text(item?.key) === text(workplaceKey));
  // No price or duration calculations on the confirmation surface.
  // Both values were prepared once when the selected procedures changed.
  const quote = state.quote || {};
  return `<div class="record-confirmation-view__card">${recordMiniCard({
    confirmation: true,
    viewer: true,
    viewerSubtitle: professionalName,
    workplace: text(workplace?.name) || 'Рабочее пространство',
    date: formatDate(state.date),
    from: text(state.from),
    procedures: state.participants?.length ? state.participants.flatMap((person) => [
      { name: person.name },
      ...person.procedures,
    ]) : state.procedures,
    duration: text(quote.durationText),
    discount: confirmedQuote?.discountTotal > 0 ? money(confirmedQuote.discountTotal) : '',
    total: confirmedQuote ? money(confirmedQuote.planTotal) : 'Уточняется',
  })}</div>`;
}

function reopenWorkplaceOrigin(workplaceKey) {
  const key = text(workplaceKey);
  if (!key) return false;
  const node = [...document.querySelectorAll('[data-global-contact-workplace]')]
    .find((item) => text(item?.dataset?.globalContactWorkplace) === key);
  if (!node) return false;
  node.click();
  return true;
}

async function startUserRecord(contactId, owner, options = {}) {
  const id = text(contactId);
  if (!id || !owner?.isOpen?.()) return;
  const booking = options.booking || { mode: 'self', participants: [] };

  const [contextResult, knownContacts] = await Promise.all([
    getContactRecordContext(id).then((value) => ({ value })).catch((error) => ({ error })),
    options.contact ? Promise.resolve([]) : getRecordContacts().catch(() => []),
  ]);
  const professionalName = contactTitle(options.contact || knownContacts.find((target) => text(target.tenantId) === id));
  if (!owner.isOpen()) return;
  if (contextResult?.error) {
    openNotice({ title: 'Запись недоступна', message: 'Не удалось получить данные для записи.' });
    return;
  }

  let recordContext = contextResult?.value && typeof contextResult.value === 'object' ? contextResult.value : {};
  const workplaces = Array.isArray(recordContext.workplaces) ? recordContext.workplaces : [];
  if (!workplaces.length) {
    openNotice({ title: 'Запись недоступна', message: 'Рабочие пространства не настроены.' });
    return;
  }

  const slotStep = Math.max(0, Number(recordContext?.slotStep) || 0);
  const repeatRequest = options?.repeatRequest && typeof options.repeatRequest === 'object' ? options.repeatRequest : null;
  const requestedWorkplace = text(options?.workplaceKey || repeatRequest?.workplaceId || repeatRequest?.workplaceKey);
  const explicitWorkplaceEntry = Boolean(text(options?.workplaceKey) || repeatRequest);
  const returnToContactSelector = typeof options?.onBackToContactSelector === 'function'
    ? options.onBackToContactSelector
    : null;
  let activeWorkplaceKey = '';

  const provider = {
    procedures: (workplaceKey) => getRecordProcedures(recordContext, workplaceKey),
    procedureId: (procedure) => text(procedure?.id),
    procedureName: (procedure) => text(procedure?.name),
    procedureCost: (procedure, workplaceKey) => recordProcedureCost(procedure, workplaceKey),
    procedurePriceText: (procedure, workplaceKey) => recordProcedurePriceText(procedure, workplaceKey),
    quote: (procedures, workplaceKey) => {
      const quote = recordSelectionQuote(procedures, workplaceKey);
      return { ...quote, durationText: durationText(quote.durationMinutes) };
    },
    procedureDuration: (procedure) => Math.max(0, Number(procedure?.duration) || 0),
    workingDates: (workplaceKey) => getRecordWorkingDates(recordContext, workplaceKey),
    timeRows: ({ workplaceId, date, procedures }) => getRecordTimeRows(recordContext, {
      workplaceKey: workplaceId,
      date,
      duration: procedures.reduce((sum, item) => sum + Math.max(0, Number(item?.duration) || 0), 0),
      step: slotStep,
    }),
    loadQuote: (state) => booking.mode !== 'self' ? Promise.resolve(null) : getContactRecordQuote(id, {
      workplaceKey: state.workplaceId, date: state.date,
      procedureIds: state.procedures.map((item) => text(item.id)).filter(Boolean),
    }),
    confirmation: (state, quote) => summaryMarkup(state, activeWorkplaceKey, recordContext, professionalName, quote),
    async create(state) {
      if (booking.mode !== 'self') {
        return createParticipantRecord(id, {
          mode: booking.mode, workplaceKey: state.workplaceId, date: state.date, from: state.from,
          participants: state.participants.map(({ id, name, phone, email, procedures }) => ({
            id, name, phone, email, procedureIds: procedures.map((item) => text(item.id)).filter(Boolean),
          })),
        });
      }
      return createContactRecord(id, {
        workplaceKey: state.workplaceId,
        date: state.date,
        from: state.from,
        procedureIds: state.procedures.map((item) => text(item?.id)).filter(Boolean),
      });
    },
    async onCreateError(error, state, { renderTimes, renderConfirmation }) {
      if(error instanceof UnconfirmedRecordCreation){
        owner.setBusy?.(false);owner.close?.();
        document.querySelector('[data-user-runtime], #user-content')?.userRelationshipState?.refreshRecords?.({afterPending:true});
        openNotice({title:'Запись не подтверждена',message:error.message});return;
      }
      recordContext = await getContactRecordContext(id, state.workplaceId).catch(() => recordContext);
      const duration = state.procedures.reduce((sum, item) => sum + Math.max(0, Number(item?.duration) || 0), 0);
      const stillAvailable = getRecordSlots(recordContext, {
        workplaceKey: state.workplaceId,
        date: state.date,
        duration,
        step: slotStep,
      }).some((slot) => text(slot.from) === text(state.from));
      if (!stillAvailable) {
        openNotice({ title: 'Запись недоступна', message: 'Выбранное время уже занято. Выберите другое.' });
        renderTimes();
        return;
      }
      openNotice({ title: 'Не удалось подтвердить запись', message: text(error?.message) || 'Повторите попытку.' });
      renderConfirmation();
    },
  };

  const returnToOrigin = () => {
    if (returnToContactSelector) return returnToContactSelector() !== false;
    if (options.onBackToEntry) return options.onBackToEntry() !== false;
    owner.close?.();
    if (explicitWorkplaceEntry && requestedWorkplace) {
      queueMicrotask(() => reopenWorkplaceOrigin(requestedWorkplace));
    }
    return true;
  };

  const openFlow = (workplaceKey, procedures = [], { backToWorkplaces = false } = {}) => {
    activeWorkplaceKey = text(workplaceKey);
    openRecords({
      workplaceId: activeWorkplaceKey,
      procedures,
      participants: booking.participants,
      provider,
      creationOwner: owner,
      stepBack: true,
      onBackFromStart: () => backToWorkplaces ? renderWorkplaces() : returnToOrigin(),
      onCreated: (result) => {
        window.dispatchEvent(new CustomEvent('cova:user-record-created', {
          detail: { ...(result || {}), tenantId: id, professionalName,
            workplace: recordContext.workplaces.find((item) => text(item.key) === activeWorkplaceKey) },
        }));
      },
    });
  };

  const renderWorkplaces = () => {
    if (!owner.isOpen()) return false;
    owner.setBackHandler?.(() => {
      if (returnToContactSelector) return returnToContactSelector() !== false;
    if (options.onBackToEntry) return options.onBackToEntry() !== false;
      owner.close?.();
      return true;
    });
    const view = owner.render({
      step: 'workplace',
      body: workplaceRows(recordContext, workplaces),
    });
    view?.body?.querySelectorAll('[data-user-record-workplace]').forEach((node) => node.addEventListener('click', () => {
      const workplaceKey = text(node.dataset.userRecordWorkplace);
      if (workplaceKey) openFlow(workplaceKey, [], { backToWorkplaces: true });
    }));
    return true;
  };

  if (repeatRequest) {
    const workplaceKey = requestedWorkplace;
    const procedureIds = new Set((Array.isArray(repeatRequest.procedures) ? repeatRequest.procedures : [])
      .map((item) => text(item?.id)).filter(Boolean));
    const available = getRecordProcedures(recordContext, workplaceKey);
    const procedures = available.filter((item) => procedureIds.has(text(item?.id))).map((item) => procedureEntry(item, workplaceKey));
    if (!workplaceKey || !workplaces.some((item) => text(item?.key) === workplaceKey) || !procedures.length) {
      openNotice({ title: 'Повтор записи', message: 'Предыдущие параметры записи больше недоступны.' });
      return;
    }
    openFlow(workplaceKey, procedures);
    return;
  }

  if (requestedWorkplace && workplaces.some((item) => text(item?.key) === requestedWorkplace)) {
    openFlow(requestedWorkplace);
    return;
  }
  if (workplaces.length === 1) {
    openFlow(text(workplaces[0]?.key));
    return;
  }
  renderWorkplaces();
}

function openBookingOwner() {
  return openRecordCreationOwner({ variant: 'technical', bottomBack: true, bottomTitle: 'Создать запись' });
}

export async function openUserRecordContactSelector(owner, booking, back) {
  if (!owner?.isOpen()) return null;
  owner.setBackHandler?.(back);

  const query = owner.contactQuery ||= { text: '', profession: '', sort: '' };
  const filter = compactControl({ icon: 'filter', appearance: 'plain', aria: 'Фильтр', data: 'data-user-record-contact-filter' });
  const sort = compactControl({ icon: 'sort', appearance: 'plain', aria: 'Сортировка', data: 'data-user-record-contact-sort' });
  const view = owner.render({
    step: 'contact',
    header: `<form class="record-contact-query" role="search"><div class="ui-header-query">
      ${searchField({ name: 'userRecordContactSearch', value: query.text,
        data: 'data-user-record-contact-search', aria: 'Поиск специалиста' })}
      ${filter}${sort}</div><p class="record-contact-query__status" data-user-record-search-status role="status" hidden></p></form>`,
    body: '<div class="record-screen record-screen--people"><div class="record-contact-list" data-user-record-contact-list></div></div>',
  });
  const listHost = view?.body?.querySelector('[data-user-record-contact-list]');
  const search = view?.header?.querySelector('[data-user-record-contact-search]');
  if (!listHost || !search) return owner;

  const filterButton = view.header.querySelector('[data-user-record-contact-filter]');
  const sortButton = view.header.querySelector('[data-user-record-contact-sort]');
  const status = view.header.querySelector('[data-user-record-search-status]');
  const collator = new Intl.Collator('ru', { sensitivity: 'base' });
  let contacts = [], remote = [], directoryPhone = '', loading = true, failed = false, revision = 0, timer;
  let openingContact = false;
  const live = () => search.isConnected && owner.isOpen();
  const announce = (message) => { status.textContent = message; status.hidden = !message; };
  const matchesText = (target, needle) => {
    if (!needle) return true;
    const phone = exactDirectoryPhone(needle);
    return contactSearchText(target).includes(needle) || (phone && exactDirectoryPhone(contactProfile(target).phone) === phone);
  };
  const show = (rows, message = '') => {
    const filtered = rows.filter((item) => !query.profession || contactProfile(item).profession === query.profession);
    if (query.sort) filtered.sort((a,b) => collator.compare(contactTitle(a),contactTitle(b)) * (query.sort === 'desc' ? -1 : 1));
    listHost.innerHTML = filtered.length ? contactList(filtered) : '';
    announce(rows.length && !filtered.length ? 'Совпадения скрыты фильтром.' : message);
    listHost.onclick = async (event) => {
      const row = event.target.closest('[data-user-record-contact]');
      const target = filtered.find((item) => text(item.tenantId) === text(row?.dataset.userRecordContact));
      if (!target || openingContact) return;
      const id = text(target.tenantId);
      const start = () => live() && startUserRecord(id, owner, {
        contact: target, booking,
        onBackToContactSelector: () => { void openUserRecordContactSelector(owner, booking, back); return true; },
      });
      openingContact = true;
      try {
        if (contacts.some((item) => text(item.tenantId) === id)) { await start(); return; }
        const allowed = async () => (await getRecordContacts()).some((item) => text(item.tenantId) === id);
        if (await allowed()) { await start(); return; }
        const consent = await getAccountConsentState(id);
        if (!live()) return;
        if (consent?.pdnActive || !consent?.consents?.length) {
          openNotice({ title: 'Запись недоступна', message: 'У этого специалиста сейчас недоступна онлайн-запись.' });
          return;
        }
        await openAccountConsentSettings(null, { tenantId: id, booking: true, getRecordAllowed: allowed, onRecord: start });
      } catch {
        if (live()) openNotice({ title: 'Запись недоступна', message: 'Не удалось проверить доступ к записи.' });
      } finally { openingContact = false; }
    };
  };
  const update = () => {
    clearTimeout(timer);
    const version = ++revision;
    const value = text(search.value).toLocaleLowerCase('ru');
    query.text = search.value;
    filterButton.classList.toggle('is-active', Boolean(query.profession));
    sortButton.classList.toggle('is-active', Boolean(query.sort));
    if (loading) { show([], 'Загружаем контакты…'); return; }
    const local = contacts.filter((target) => matchesText(target, value));
    if (local.length) { show(local); return; }
    const phone = exactDirectoryPhone(value);
    if (!phone) {
      show([], failed && !value ? 'Не удалось загрузить контакты. Поиск по телефону доступен.'
        : 'Введите полный номер для поиска по всему приложению.');
      return;
    }
    if (directoryPhone === phone) { show(remote, remote.length ? 'Найдено в приложении' : 'Специалист не найден.'); return; }
    show([], 'Ищем специалиста…');
    timer = setTimeout(async () => {
      if (!live() || revision !== version) return;
      try {
        const result = await searchGlobalAccountContacts(phone);
        if (!live() || revision !== version) return;
        remote = [...new Map((Array.isArray(result) ? result : []).filter((item) => text(item?.tenantId)).map((item) => [text(item.tenantId), item])).values()];
        directoryPhone = phone;
        show(remote, remote.length ? 'Найдено в приложении' : 'Специалист не найден.');
      } catch {
        if (live() && revision === version) show([], 'Не удалось выполнить поиск.');
      }
    }, 350);
  };
  const choices = (trigger, options, key) => {
    const panel = openAnchoredPicker(trigger, options.map(([value, title], index) =>
      `<button type="button" class="user-h-option" data-record-query-option="${index}" role="checkbox" aria-checked="${query[key] === value}">${escapeHtml(title)}${query[key] === value ? '<span aria-hidden="true">✓</span>' : ''}</button>`
    ).join(''), { label: trigger.getAttribute('aria-label'), minWidth: 180, list: true });
    panel?.querySelectorAll('[data-record-query-option]').forEach((option) => option.addEventListener('click', () => {
      query[key] = options[Number(option.dataset.recordQueryOption)][0];
      panel.closePicker();
      update();
    }));
  };
  filterButton.addEventListener('click', () => {
    const values = [...new Set([...contacts, ...remote].map((item) => contactProfile(item).profession).filter(Boolean))].sort(collator.compare);
    choices(filterButton, [['', 'Все профессии'], ...values.map((name) => [name, name])], 'profession');
  });
  sortButton.addEventListener('click', () => choices(sortButton, [
    ['', 'По умолчанию'], ['asc', 'Имя: от А до Я'], ['desc', 'Имя: от Я до А'],
  ], 'sort'));
  search.addEventListener('input', update);
  search.closest('form').addEventListener('submit', (event) => { event.preventDefault(); update(); });
  update();

  try {
    contacts = (await getRecordContacts()).filter((item) => text(item?.tenantId));
  } catch { failed = true; }
  loading = false;
  if (live()) update();
  return owner;
}

const BOOKING_MODES = [
  ['self', 'Записаться'],
  ['other', 'Записать другого человека'],
  ['joint', 'Совместная запись'],
];

function startBookingEntry(detail = {}) {
  if (activeOwner?.isOpen?.()) return;
  const owner = openBookingOwner();
  if (!owner) return;
  activeOwner = owner;
  let mode = '';
  let guests = [{ id: 'guest-1', name: '', phone: '', email: '' }];
  let nextGuest = 2;
  let own = null;

  const continueBooking = (back) => {
    const booking = { mode, participants: mode === 'self' ? [] : [...(mode === 'joint' ? [own] : []), ...guests] };
    const contactId = text(detail.contactId);
    if (!contactId) void openUserRecordContactSelector(owner, booking, back);
    else void startUserRecord(contactId, owner, {
      booking, onBackToEntry: back, workplaceKey: text(detail.workplaceKey),
      repeatRequest: detail.repeatRequest && typeof detail.repeatRequest === 'object' ? detail.repeatRequest : null,
    });
    return true;
  };

  function renderParticipants() {
    if (!owner.isOpen()) return false;
    owner.setBackHandler(renderMode);
    const view = owner.render({
      step: 'participants',
      body: `<form class="record-booking-participants" data-record-booking-participants>
        ${mode === 'joint' ? `<p class="record-booking-person-name">${escapeHtml(own.name)}</p>` : ''}
        ${guests.map((person, index) => `<section class="record-booking-participant">
          ${mode === 'joint' ? `<strong>Участник ${index + 1}</strong>` : ''}
          ${field({ name: 'guestName' + index, label: 'Имя', value: person.name, required: true })}
          ${phoneField({ name: 'guestPhone' + index, label: 'Телефон', value: person.phone })}
          ${field({ name: 'guestEmail' + index, label: 'Email', type: 'email', value: person.email })}
          ${guests.length > 1 ? `<button type="button" class="ui-button ui-button--secondary" data-record-remove-guest="${index}">Удалить</button>` : ''}
        </section>`).join('')}
        ${mode === 'joint' && guests.length < 10 ? '<button type="button" class="ui-button ui-button--secondary" data-record-add-guest>Добавить участника</button>' : ''}
        <p class="form-error" data-record-participants-error role="status" hidden></p>
      </form>`,
      action: { label: 'Далее', data: 'data-record-participants-next' },
    });
    const form = view.body.querySelector('form');
    const sync = () => {
      const data = new FormData(form);
      guests = guests.map((person, i) => ({ id: person.id, name: text(data.get('guestName' + i)),
        phone: text(data.get('guestPhone' + i)), email: text(data.get('guestEmail' + i)) }));
    };
    form.addEventListener('input', sync);
    form.querySelector('[data-record-add-guest]')?.addEventListener('click', () => {
      sync();
      guests.push({ id: 'guest-' + nextGuest++, name: '', phone: '', email: '' });
      renderParticipants();
    });
    form.querySelectorAll('[data-record-remove-guest]').forEach((button) => button.addEventListener('click', () => {
      sync();
      guests.splice(Number(button.dataset.recordRemoveGuest), 1);
      renderParticipants();
    }));
    const next = () => {
      sync();
      const error = formValidationMessage(form) || (guests.some((person) => !person.name) ? 'Укажите имя.' : '');
      const status = form.querySelector('[data-record-participants-error]');
      status.textContent = error;
      status.hidden = !error;
      if (!error) continueBooking(renderParticipants);
    };
    view.action.addEventListener('click', next);
    form.addEventListener('submit', (event) => { event.preventDefault(); next(); });
    return true;
  }

  function renderMode() {
    if (!owner.isOpen()) return false;
    owner.setBackHandler(null);
    const view = owner.render({
      step: 'mode',
      body: v2ListEntries(BOOKING_MODES.map(([value, label]) => v2ListEntry({
        title: label, interactive: true, data: `data-booking-mode="${value}"`, aria: label,
      }))),
    });
    view.body.querySelectorAll('[data-booking-mode]').forEach((row) => row.addEventListener('click', async () => {
      const chosen = row.dataset.bookingMode;
      if (chosen === 'self') { mode = chosen; continueBooking(renderMode); return; }
      if (chosen === 'joint' && !own) {
        view.body.querySelectorAll('[data-booking-mode]').forEach((button) => { button.disabled = true; });
        const account = await getGlobalAccount().catch(() => null);
        if (!owner.isOpen() || !row.isConnected) return;
        const name = [account?.name, account?.surname].map(text).filter(Boolean).join(' ');
        if (!name || !text(account?.phone)) {
          openNotice({ title: 'Запись недоступна', message: 'Проверьте имя и телефон в профиле.' });
          view.body.querySelectorAll('[data-booking-mode]').forEach((button) => { button.disabled = false; });
          return;
        }
        own = { id: 'booker', name, phone: text(account.phone), email: text(account.email) };
      }
      mode = chosen;
      if (mode === 'other') guests = guests.slice(0, 1);
      renderParticipants();
    }));
    return true;
  }

  renderMode();
}

window.addEventListener('cova:user-record-open-contacts', () => startBookingEntry());
window.addEventListener('cova:user-record-start', (event) => {
  if (text(event.detail?.contactId)) startBookingEntry(event.detail);
});
