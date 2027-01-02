import {
  button,
  emptyState,
  escapeHtml,
  initCalendar,
  initDateNavigator,
  initJournalDayTimeline,
  initViewNavigation,
  journalDayTimeline,
  modal,
  mountModal,
  openNotice,
  recordMiniCard,
  shortDate,
  v2ListEntries,
  v2ListEntry,
  viewNavigation,
} from '../ui/user-ui.js';
import { accountRequest, accountSession, assertAccountSession } from '../core/account/index.js';
import { markPersonalEntitySeen } from '../core/notifications/personal-reminders.js';
import { getServiceUnseenState, hideJournalRecord, journalHiddenSnapshot, loadDeletedRecordHistory, loadJournalHiddenRecords, markRecordsSeen } from '../core/notifications/service-unseen.js';
import { setViewNotification } from '../ui/view-navigation/view-navigation.js';
import { clearV2Y } from '../ui/v2/index.js';
import { clearV2ZHeaderRows, setV2ZHeaderRows } from '../ui/v2/z-layout.js';
import {
  recordAppointmentTime,
  recordVisualState,
} from '../core/record/state.js';
import {
  accountEventActions,
  accountEventsLoaded,
  getAccountEvent,
  getAccountEvents,
  loadAccountEvents,
} from '../core/event/account-owner.js';
import { accountNoteActions } from '../core/note/account-owner.js';
import { syncAccountCalendars } from '../core/calendar-sync/account.js';
import { createUserEventFlow } from './event-create.js';
import { openUserEventActions, openUserEventPreviewS, openUserEventPreviewX, userEventSticker } from './event-view.js';
import { confirmRemoval } from '../ui/modals/index.js';
import { openAnchoredPicker } from '../ui/selectors/anchored.js';
import { selectionCheckbox } from '../ui/selection/index.js';
import { createUserNoteFlow } from './note-create.js';
import { openPersonalReminderEditor, paintReminderIndicator, reminderMenuAction } from './personal-reminder.js';

const VIEWS = [
  { id: 'day', label: 'День' },
  { id: 'month', label: 'Месяц' },
  { id: 'list', label: 'Список' },
];
const JOURNAL_DAY_FROM = '09:00';
const JOURNAL_DAY_TO = '23:00';
const RECORD_COLOR = '#EFFFBB';
const PAID_COLOR = '#DDE8D7';
const NO_SHOW_COLOR = '#F1DADA';
const EVENT_DEFAULT_COLOR = '#777A7D';

function dateKey(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function money(value) {
  const number = Math.max(0, Number(value) || 0);
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(number).replaceAll('\u00a0', ' ')} ₽`;
}

function readRecords(source) {
  const value = typeof source === 'function' ? source() : source;
  return Array.isArray(value) ? value : [];
}

function preliminaryBookingKey(booking) {
  return JSON.stringify([String(booking.tenantId), String(booking.id)]);
}

function preliminaryProvider(booking) {
  return [booking.professional?.name, booking.professional?.surname].filter(Boolean).join(' ');
}

function preliminaryVenue(booking) {
  return [booking.workplace?.name, booking.workplace?.city].filter(Boolean).join(' · ');
}

function preliminaryServices(booking) {
  return booking.participants.flatMap(participant => (participant.procedures || []).map(procedure => String(procedure.name || ''))).filter(Boolean).join(' · ');
}

export function preliminaryBookingCards(booking) {
  return booking.participants.map((participant, index) => {
    const key = JSON.stringify([String(booking.tenantId), String(booking.id), index]);
    const amount = participant.finance?.planTotal;
    const discount = participant.finance?.discountTotal;
    const numeric = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
    const card = recordMiniCard({
      confirmation: true,
      viewer: true,
      viewerIdentity: 'Предварительная запись',
      viewerSubtitle: preliminaryProvider(booking),
      date: 'Желаемая дата · ' + shortDate(booking.date, ''),
      procedures: [
        ...(participant.isBooker === false && String(participant.name || '').trim()
          ? [{ name: String(participant.name).trim() }] : []),
        ...(participant.procedures || []).map(item => ({
          name: String(item.name || 'Процедура'),
          priceText: String(item.priceText || '') || (numeric(item.cost) ? money(item.cost) : '—'),
        })),
      ],
      duration: recordDurationLabel(participant) || '—',
      discount: String(participant.discountText || '') || (numeric(discount) ? money(discount) : '—'),
      total: String(participant.totalText || '') || (numeric(amount) ? money(amount) : '—'),
      aria: 'Предварительная запись',
      data: `data-user-preliminary-card="${escapeHtml(key)}" data-preliminary-booking-key="${escapeHtml(preliminaryBookingKey(booking))}"`,
      interactive: true,
    });
    return { key, booking, participant, card };
  });
}

export function openPreliminaryBooking(booking, participant = null) {
  const content = [
    { label: 'Желаемая дата', value: shortDate(booking.date, '') },
    { label: 'Профессионал', value: preliminaryProvider(booking) },
    { label: 'Место', value: preliminaryVenue(booking) },
    { label: 'Адрес', value: booking.workplace?.address || '' },
    ...(participant ? [participant] : booking.participants).map(person => ({
      label: person.name || '',
      value: (person.procedures || []).map(procedure => String(procedure.name || '')).filter(Boolean).join(' · '),
    })),
  ].filter(row => row.value);
  const fields = content.map(row => `<div class="mini-card__row"><span class="mini-card__row-label">${escapeHtml(row.label)}</span><strong class="mini-card__row-value">${escapeHtml(row.value)}</strong></div>`).join('');
  return mountModal(document.body, modal(
    `<div data-user-preliminary-details>${fields}<p>Дата предварительная. Время ещё не назначено.</p></div>`,
    { variant: 's', surface: 'app', title: 'Предварительная запись' },
  ));
}

function bindPreliminaryList(root, bookings) {
  const byKey = new Map(bookings.map(booking => [preliminaryBookingKey(booking), booking]));
  root.querySelectorAll('[data-user-journal-preliminary]').forEach(node => node.addEventListener('click', () => {
    const booking = byKey.get(node.dataset.userJournalPreliminary);
    if (booking) openPreliminaryBooking(booking);
  }));
}

function recordId(record = {}) {
  return String(record?.id || record?.sourceId || record?.recordId || '');
}

function recordKey(record = {}) {
  return JSON.stringify([String(record?.tenantId || ''), recordId(record)]);
}

export function recordDurationLabel(record = {}) {
  const start = usageMinutes(record?.from);
  const end = usageMinutes(record?.to);
  const elapsed = start != null && end != null && end !== start
    ? (end - start + 1440) % 1440
    : (Array.isArray(record?.procedures) ? record.procedures : [])
      .reduce((sum, p) => sum + Math.max(0, Number(p?.duration) || 0), 0);
  const durationMinutes = Number(record?.durationMinutes);
  const duration = elapsed || (Number.isFinite(durationMinutes) && durationMinutes > 0 ? Math.round(durationMinutes) : 0);
  if (!duration) return String(record?.durationText || '').trim();
  const hours = Math.floor(duration / 60);
  const minutes = duration % 60;
  return [hours ? `${hours} ч` : '', minutes ? `${minutes} мин` : ''].filter(Boolean).join(' ');
}

function recordPaymentLabel(record, payment) {
  const state = String(record?.payment?.state || '').toLowerCase();
  if (state === 'debt' || (payment.due > 0.009 && record?.attendance === 'arrived')) {
    return { label: 'Задолженность', key: 'debt' };
  }
  if (state === 'paid' || payment.paid) return { label: 'Оплачено', key: 'paid' };
  return { label: 'К оплате', key: 'due' };
}

function paymentFor(record = {}) {
  const payment = record?.payment && typeof record.payment === 'object' ? record.payment : {};
  const state = String(payment?.state || '').trim().toLowerCase();
  const due = Math.max(0, Number(payment?.due) || 0);
  const paidAmount = Math.max(0, Number(payment?.paid) || 0);
  const planTotal = Math.max(0, Number(record?.finance?.planTotal) || 0);
  const factTotal = Math.max(0, Number(record?.finance?.factTotal) || 0);
  const paid = state
    ? state === 'paid'
    : (due <= 0.009 && paidAmount > 0.009) || (planTotal > 0.009 && factTotal + 0.009 >= planTotal);
  return {
    paid,
    due,
    paidAmount,
    activity: paid ? { paidAt: payment?.paidAt || payment?.updatedAt || record?.updatedAt || record?.date || '' } : null,
  };
}

function amountDue(record = {}) {
  const planTotal = Number(record?.finance?.planTotal);
  if (Number.isFinite(planTotal)) return Math.max(0, planTotal);
  return [...(Array.isArray(record?.procedures) ? record.procedures : []), ...(Array.isArray(record?.products) ? record.products : [])]
    .reduce((sum, item) => sum + Math.max(0, Number(item?.cost ?? item?.price) || 0), 0);
}

function journalRecordPriceText(item = {}) {
  const prepared = String(item.priceText || item.costText || item.displayPrice || '').trim();
  if (prepared) return prepared;
  const cost = item.cost ?? item.price;
  if (cost == null || cost === '') return '';
  const amount = typeof cost === 'object' ? cost.minimum ?? cost.amount ?? cost.from : cost;
  if (amount == null || amount === '') return '';
  const variable = item.variable === true || (typeof cost === 'object' && cost.variable === true);
  return `${variable ? 'от ' : ''}${money(amount)}`;
}

function userHistoryRecordStatus(record) {
  if (record?.deleted === true) return { label: 'Удалена', key: 'deleted' };
  const state = String(record?.status || '').toLowerCase();
  if (state === 'cancelled' || state === 'canceled') return { label: 'Отменена', key: 'cancelled' };
  return recordPaymentLabel(record, paymentFor(record));
}

export function recordDiscountLabel(record = {}) {
  const { discountTotal, serviceTotal, planTotal } = record?.finance || {};
  const exists = value => value != null && value !== '' && Number.isFinite(Number(value));
  const amount = exists(discountTotal) ? Number(discountTotal)
    : exists(serviceTotal) && exists(planTotal) ? Number(serviceTotal) - Number(planTotal) : 0;
  return amount > 0.009 ? money(amount) : '';
}

export function userRecordMiniCard(record, { history = false, showActions = true, overview = null, preview = null } = {}) {
  const presentation = preview?.appearance || overview || (history ? record?.historyPresentation : null);
  const deleted = record?.deleted === true;
  const cancelled = String(record?.status || '').toLowerCase() === 'cancelled';
  const canRepeat = Boolean(recordId(record) && String(record?.tenantId || ''));
  const workplace = String(record?.workplaceName || record?.workplace?.name || record?.workplaceTitle || '').trim();
  const status = deleted ? 'Удалена' : cancelled ? 'Отменена' : '';
  const historyStatus = history ? userHistoryRecordStatus(record) : null;
  const procedures = (Array.isArray(record?.procedures) ? record.procedures : []).map((item) => ({
    name: String(item?.name || 'Процедура'),
    priceText: deleted ? '' : journalRecordPriceText(item),
  }));
  const person = record?.person && typeof record.person === 'object' ? record.person : {};
  return recordMiniCard({
    confirmation: true,
    viewer: true,
    workplace: presentation?.place || workplace || 'Запись',
    status: presentation?.visitStatus?.label || (historyStatus?.label ?? status),
    statusTone: presentation?.visitStatus?.key || historyStatus?.key,
    viewerSubtitle: presentation?.provider || '',
    momentStatus: presentation?.visitStatus || (history && deleted ? historyStatus : null),
    date: shortDate(record?.date, ''),
    from: String(record?.from || ''),
    identity: [person.uei, person.name, person.surname].map((part) => String(part || '').trim()).filter(Boolean).join(' '),
    phone: String(person.phone || ''),
    procedures,
    duration: recordDurationLabel(record),
    // The shared three-column footer already owns the caption «Скидка».
    discount: deleted ? '' : recordDiscountLabel(record),
    total: deleted ? '' : money(amountDue(record)),
    interactive: history || Boolean(overview) || Boolean(preview?.openable),
    selectionAction: history && deleted && canRepeat ? { value: 'r' + recordKey(record), label: 'Выбрать удалённую запись' } : null,
    data: preview?.openable ? 'data-user-journal-open-receipt' : overview?.data || (history ? 'data-user-history-record-open' : ''),
    aria: preview?.openable ? 'Открыть чек' : overview ? 'Открыть запись' : history ? (deleted ? 'Открыть удалённую запись' : 'Открыть запись') : '',
    compactAction: showActions && canRepeat && (preview || overview || history) ? {
      label: '⋯',
      data: (preview ? 'data-user-journal-record-menu' : overview ? 'data-user-overview-record-menu' : 'data-user-history-menu="record"') + ' aria-expanded="false"',
      aria: 'Действия записи',
      headerAction: true,
    } : null,
  });
}

function repeatUserRecord(record) {
  window.dispatchEvent(new CustomEvent('cova:user-record-start', {
    detail: {
      contactId: String(record?.tenantId || ''),
      workplaceKey: String(record?.workplaceId || record?.workplaceKey || ''),
      ...(record?.deleted === true ? {} : { repeatRequest: record }),
    },
  }));
}

function openUserRecord(record, { openReceipt, appearance, hydrate } = {}) {
  const session=accountSession();
  const removableNotice = record.deleted === true && record.tenantId && recordId(record);
  const remove = removableNotice ? `<div class="modal-actions">${button('Скрыть уведомление', {
    variant: 'danger', data: 'data-user-journal-remove-notice',
  })}</div>` : '';
  const layer = mountModal(document.body, modal(
    `<div class="record-confirmation-view__card" data-user-journal-record-preview>${userRecordMiniCard(record, { preview: { openable: Boolean(openReceipt), appearance } })}</div>${remove}`, {
      variant: 'x',
      className: 'user-journal-record-x',
      surface: 'app',
      title: record.deleted === true ? 'Удалённая запись' : 'Запись',
    },
  ));
  const preview = layer?.querySelector('[data-user-journal-record-preview]');
  preview?.addEventListener('click', (event) => {
    const menu = event.target.closest('[data-user-journal-record-menu]');
    if (menu) {
      openUserRecordActions(menu, record, { beforeRepeat: () => layer.v2Close?.() });
    } else if (event.target.closest('[data-user-journal-open-receipt]') && !event.target.closest('button, a')) {
      void openReceipt(record);
    }
  });
  preview?.addEventListener('keydown', (event) => {
    if (!event.target.matches('[data-user-journal-open-receipt]') || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    void openReceipt(record);
  });
  if (preview && hydrate) void hydrate().then((resolved) => {
    if (!preview.isConnected || !resolved) return;
    const identity = preview.querySelector('.mini-card__record-identity');
    const provider = preview.querySelector('.mini-card__record-phone');
    if (identity && resolved.place) identity.textContent = resolved.place;
    // The existing provider line, when present, stays interactive with the card.
    if (provider && resolved.provider && !record.deleted) provider.textContent = resolved.provider;
  }).catch(() => {});
  layer?.querySelector('[data-user-journal-remove-notice]')?.addEventListener('click', () => {
    const tenantId = String(record.tenantId);
    const id = recordId(record);
    confirmRemoval({
      title: 'Скрыть уведомление?', actionLabel: 'Скрыть', failureTitle: 'Не удалось скрыть уведомление',
      message: 'Оно больше не появится в твоём журнале и истории.',
      onConfirm: () => {assertAccountSession(session);return hideJournalRecord(tenantId,id);},
      onRemoved: () => {
        layer.v2Close?.();
        window.dispatchEvent(new CustomEvent('cova:user-record-hidden', { detail: { tenantId, recordId: id } }));
      },
    });
  });
  return layer;
}
function recordUsage(record) {
  const payment = paymentFor(record);
  return {
    ...record,
    type: 'record',
    sourceId: recordId(record),
    paid: payment.paid,
    financialTotal: amountDue(record),
  };
}

function eventUsage(event = {}) {
  return {
    ...event,
    type: 'event',
    sourceId: String(event?.id || ''),
  };
}

function usageMinutes(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function withOverlaps(values = []) {
  const usages = values.map((usage) => ({ ...usage, overlap: false }));
  const intervals = usages.map((usage, index) => {
    const from = usageMinutes(usage?.from);
    const rawTo = usageMinutes(usage?.to);
    if (from == null || rawTo == null || rawTo === from) return null;
    return { index, from, to: rawTo > from ? rawTo : rawTo + 24 * 60 };
  }).filter(Boolean);
  for (let left = 0; left < intervals.length; left += 1) {
    for (let right = left + 1; right < intervals.length; right += 1) {
      const a = intervals[left], b = intervals[right];
      if (a.from < b.to && b.from < a.to) {
        usages[a.index].overlap = true;
        usages[b.index].overlap = true;
      }
    }
  }
  return usages;
}

export function targetSourceFor(records) {
  const allRecords = readRecords(records);
  return {
    readRecord: (id) => {
      const record = allRecords.find((item) => recordId(item) === String(id || '')) || null;
      return record ? recordUsage(record) : null;
    },
    recordsForDay: (date) => allRecords
      .filter((record) => String(record?.date || '').slice(0, 10) === String(date || '').slice(0, 10))
      .map((record) => recordUsage(record)),
    readEvent: (id) => getAccountEvent(id),
    eventsForDay: (date) => getAccountEvents()
      .filter((event) => String(event?.date || '').slice(0, 10) === String(date || '').slice(0, 10))
      .map(eventUsage),
  };
}

function openDayAction({ day, from, targetSource, rerender, onNoteCreated }) {
  const layer = mountModal(document.body, modal(`<div class="user-journal-slot-actions">
    ${button('Создать заметку', { variant: 'secondary', data: 'data-user-day-note' })}
    ${button('Создать событие', { variant: 'secondary', data: 'data-user-day-event' })}
    ${button('Создать запись', { data: 'data-user-day-record' })}
  </div>`, {
    variant: 'x',
    xRole: 'action',
    surface: 'app',
    title: 'Действия в журнале',
  }));
  layer?.querySelector('[data-user-day-record]')?.addEventListener('click', () => {
    layer.v2Close?.();
    window.dispatchEvent(new CustomEvent('cova:user-record-open-contacts'));
  });
  layer?.querySelector('[data-user-day-event]')?.addEventListener('click', () => {
    layer.v2Close?.();
    createUserEventFlow({ date: day, timeHint: from, journalLayout: true, onCancel: rerender,
      eventActions: accountEventActions, onCreated: rerender,
    });
  });
  layer?.querySelector('[data-user-day-note]')?.addEventListener('click', () => {
    layer.v2Close?.();
    createUserNoteFlow({ date: day, journalLayout: true, onCancel: rerender, noteActions: accountNoteActions, targetSource,
      onCreated: () => { rerender(); onNoteCreated?.(); },
    });
  });
}

function openJournalEventPreview(event, rerender) {
  const preview = openUserEventPreviewX(event, { eventActions: accountEventActions, onChanged: rerender });
  if (preview) void markPersonalEntitySeen('event', eventId(event));
}

function renderDay(root, { date, records, preliminaryBookings, navigationRoot, onChange, openRecord, onNoteCreated }) {
  if (navigationRoot) initDateNavigator(navigationRoot, { date, onChange });
  const day = dateKey(date);
  let disposed = false;
  let disposeClock = () => {};
  const rerender = () => {
    if (disposed || !root.isConnected || root.querySelector('[data-record-creation-flow]')) return;
    disposeClock();
    const preliminary = readRecords(preliminaryBookings).filter(booking => booking.date === day);
    root.innerHTML = '<div data-user-journal-day-content><div data-user-journal-timeline></div></div>';
    const visible = readRecords(records)
      .filter((record) => String(record?.date || '').slice(0, 10) === day)
      .filter((record) => String(record?.status || '').toLowerCase() !== 'cancelled');
    const events = getAccountEvents().filter((event) => String(event?.date || '').slice(0, 10) === day);
    const targetSource = targetSourceFor(records);
    const usages = withOverlaps([
      ...visible.map((record) => recordUsage(record)),
      ...events.map(eventUsage),
    ]);
    const recordById = new Map(visible.map((record) => [recordId(record), record]).filter(([id]) => Boolean(id)));
    const eventById = new Map(events.map((event) => [String(event?.id || ''), event]).filter(([id]) => Boolean(id)));
    const timeline = root.querySelector('[data-user-journal-timeline]');
    if (!timeline) return;
    timeline.innerHTML = journalDayTimeline({ from: JOURNAL_DAY_FROM, to: JOURNAL_DAY_TO, usages, day });
    // The white Journal itself owns the date-only cards. They occupy no time
    // slot and the usage/current-time tracks retain their original alignment.
    const grid = timeline.querySelector('.time-timeline');
    let resizePreliminary = null;
    if (grid && preliminary.length) {
      grid.insertAdjacentHTML('afterbegin', `<div data-user-journal-preliminary-day>${preliminary.map(preliminaryDayEntry).join('')}</div>`);
      bindPreliminaryList(grid, preliminary);
      const cloud = grid.querySelector('[data-user-journal-preliminary-day]');
      const alignTracks = () => grid.style.setProperty('--user-preliminary-offset', cloud.getBoundingClientRect().height + 'px');
      alignTracks();
      if (typeof ResizeObserver === 'function') {
        resizePreliminary = new ResizeObserver(alignTracks);
        resizePreliminary.observe(cloud);
      }
    }
    const stopClock = initJournalDayTimeline(timeline, {
      onUsageClick: ({ usageId }) => {
        const id = String(usageId || '');
        const event = eventById.get(id);
        if (event) {
          openJournalEventPreview(event, rerender);
          return;
        }
        const record = recordById.get(id);
        if (record) openRecord(record);
      },
      onSlotClick: ({ from }) => openDayAction({ day, from, targetSource, rerender, onNoteCreated }),
    });
    disposeClock = () => { resizePreliminary?.disconnect(); stopClock(); };
  };
  if (!accountEventsLoaded()) void loadAccountEvents().then(rerender).catch(() => {});
  void syncAccountCalendars().then(async (result) => {
    if (disposed || Number(result?.synced || 0) <= 0) return;
    await loadAccountEvents({ force: true });
    rerender();
  }).catch(() => {});
  rerender();
  return () => { disposed = true; disposeClock(); };
}

function monthRecordColor(record = {}) {
  const state = recordVisualState(record, { paid: paymentFor(record).paid });
  if (state === 'paid') return PAID_COLOR;
  if (state === 'no-show') return NO_SHOW_COLOR;
  return RECORD_COLOR;
}

function monthEventColor(event = {}) {
  const color = String(event?.color || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(color) ? color : EVENT_DEFAULT_COLOR;
}

function monthData(records = [], events = [], preliminaryBookings = []) {
  const index = new Map();
  const day = (key) => {
    if (!index.has(key)) index.set(key, { records: [], events: [], preliminary: [] });
    return index.get(key);
  };

  records.forEach((record) => {
    if (String(record?.status || '').toLowerCase() === 'cancelled') return;
    const key = String(record?.date || '').slice(0, 10);
    if (!key) return;
    day(key).records.push(record);
  });
  events.forEach((event) => {
    const key = String(event?.date || '').slice(0, 10);
    if (!key) return;
    day(key).events.push(event);
  });
  preliminaryBookings.forEach(booking => {
    if (booking.date) day(booking.date).preliminary.push(booking);
  });
  return index;
}

function monthUsageInterval(value = {}, color = EVENT_DEFAULT_COLOR) {
  const start = usageMinutes(value?.from);
  const rawEnd = usageMinutes(value?.to);
  if (start == null || rawEnd == null || rawEnd === start) return null;
  const end = rawEnd > start ? rawEnd : rawEnd + 24 * 60;
  return { start, end, color };
}

function monthDateContent(day = {}) {
  const records = Array.isArray(day?.records) ? day.records : [];
  const events = Array.isArray(day?.events) ? day.events : [];
  const intervals = [
    ...records.map((record) => monthUsageInterval(record, monthRecordColor(record))),
    ...events.map((event) => monthUsageInterval(event, monthEventColor(event))),
  ].filter(Boolean);

  const rangeStart = usageMinutes(JOURNAL_DAY_FROM) ?? 0;
  const rangeEnd = usageMinutes(JOURNAL_DAY_TO) ?? 24 * 60;
  const total = Math.max(1, rangeEnd - rangeStart);
  const clipped = intervals.map((item) => ({
    ...item,
    start: Math.max(rangeStart, item.start),
    end: Math.min(rangeEnd, item.end),
  })).filter((item) => item.end > item.start);
  const boundaries = [...new Set([
    rangeStart,
    rangeEnd,
    ...clipped.flatMap((item) => [item.start, item.end]),
  ])].sort((left, right) => left - right);
  const pieces = [];

  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index];
    const end = boundaries[index + 1];
    if (end <= start) continue;
    const active = clipped.filter((item) => item.start < end && item.end > start);
    if (!active.length) continue;
    const colors = active.map((item) => item.color);
    const background = colors.length === 1
      ? colors[0]
      : `linear-gradient(180deg,${colors.flatMap((color, colorIndex) => {
        const from = colorIndex / colors.length * 100;
        const to = (colorIndex + 1) / colors.length * 100;
        return [`${color} ${from.toFixed(2)}%`, `${color} ${to.toFixed(2)}%`];
      }).join(',')})`;
    const width = (end - start) / total * 100;
    pieces.push(`<span class="calendar__date-fill-segment" style="width:${width.toFixed(3)}%;background:${background}"></span>`);
  }

  const fill = pieces.length
    ? `<span class="calendar__date-fill" aria-hidden="true">${pieces.join('')}</span>`
    : '';
  const counts = [
    records.length ? `<span>${records.length} зап</span>` : '',
    events.length ? `<span>${events.length} соб</span>` : '',
    day.preliminary?.length ? `<span data-user-month-preliminary title="Предварительных записей: ${day.preliminary.length}">${day.preliminary.length} предв.</span>` : '',
  ].filter(Boolean).join('');
  const count = counts ? `<span class="calendar__date-count">${counts}</span>` : '';
  return `${fill}${count}`;
}

function renderMonth(root, { month, records, preliminaryBookings, onDateSelect, onMonthChange }) {
  let disposed = false;
  let visibleMonth = new Date(month);

  const renderCalendar = () => {
    if (disposed || !root.isConnected) return;
    root.innerHTML = '<div data-user-journal-calendar></div>';
    const calendar = root.querySelector('[data-user-journal-calendar]');
    if (!calendar) return;
    const index = monthData(readRecords(records), getAccountEvents(), readRecords(preliminaryBookings));
    initCalendar(calendar, {
      workingDates: [],
      month: visibleMonth,
      renderDateContent: ({ dateKey: key, isCurrentMonth }) => isCurrentMonth
        ? monthDateContent(index.get(key) || { records: [], events: [] })
        : '',
      resolveDateIndicators: () => [],
      onDateSelect: (key) => {
        const [year, monthNumber, day] = String(key).split('-').map(Number);
        if (year && monthNumber && day) onDateSelect(new Date(year, monthNumber - 1, day));
      },
      onMonthChange: (nextMonth) => {
        visibleMonth = new Date(nextMonth);
        onMonthChange(nextMonth);
      },
    });
  };

  renderCalendar();
  if (!accountEventsLoaded()) void loadAccountEvents().then(renderCalendar).catch(() => {});
  return () => { disposed = true; };
}

// Presentation composition belongs to Journal, not to the generic List Entry.
// Records and Events use the same positions, typography and fill mechanism.
function journalListCard({ label, title, date, from, duration = '', amount = '', amountClass = 'journal-record-total', status = '', statusClass = '', fillColor, className, data, aria }) {
  return v2ListEntry({
    columns: [
      [
        { value: label, strong: true, className: 'journal-record-label' },
        { value: title, muted: true, className: 'journal-record-procedures' },
        { value: duration, muted: true, className: 'journal-record-duration' },
      ],
      [
        { value: [shortDate(date, ''), String(from || '')].filter(Boolean).join(' · '), strong: true, className: 'journal-record-date' },
        { value: amount, strong: true, className: amountClass },
        { value: status, className: statusClass },
      ],
    ],
    fillColor,
    interactive: Boolean(data),
    data,
    aria,
    className: `journal-list-item ${className}`,
  });
}

function preliminaryDayEntry(booking) {
  return `<button type="button" class="journal-record journal-record--preliminary" data-user-journal-preliminary="${escapeHtml(preliminaryBookingKey(booking))}" aria-label="Предварительная запись">
    <strong class="journal-record__identity">Предварительная запись</strong>
    <span class="journal-record__service">${escapeHtml(preliminaryProvider(booking))}</span>
    <span class="journal-record__service">${escapeHtml(preliminaryServices(booking))}</span>
    <span>Желаемая дата · ${escapeHtml(shortDate(booking.date, ''))}</span>
  </button>`;
}

function preliminaryListEntry(booking) {
  return journalListCard({
    label: 'Предварительная запись',
    title: [preliminaryProvider(booking), preliminaryServices(booking)].filter(Boolean).join(' · '),
    date: booking.date,
    status: 'Время не назначено',
    fillColor: '#FFFFFF',
    className: 'journal-list-preliminary',
    data: `data-user-journal-preliminary="${escapeHtml(preliminaryBookingKey(booking))}"`,
    aria: 'Предварительная запись',
  });
}

function listEntry(record) {
  const deleted = record?.deleted === true;
  const payment = deleted ? null : paymentFor(record);
  const status = deleted ? null : recordPaymentLabel(record, payment);
  const procedures = (Array.isArray(record?.procedures) ? record.procedures : [])
    .map((item) => String(item?.name || '').trim())
    .filter(Boolean).join(' · ');
  const visual = deleted ? 'deleted' : recordVisualState(record, { paid: payment.paid });
  const fillColor = deleted ? '#FFFFFF' : visual === 'paid' ? PAID_COLOR : visual === 'no-show' ? NO_SHOW_COLOR : RECORD_COLOR;
  const id = recordId(record);
  return journalListCard({
    label: 'Запись',
    title: procedures,
    date: record?.date,
    from: record?.from,
    duration: recordDurationLabel(record),
    amount: deleted ? 'Удалена' : money(amountDue(record)),
    amountClass: deleted ? 'journal-record-status--deleted' : 'journal-record-total',
    status: deleted ? '' : status.label,
    statusClass: deleted ? '' : `journal-record-status--${status.key}`,
    fillColor,
    className: `journal-list-record journal-list-record--${visual}`,
    data: id ? `data-user-journal-record="${escapeHtml(recordKey(record))}"` : '',
    aria: `Открыть запись ${[procedures, record?.date, record?.from].filter(Boolean).join(' ')}`,
  });
}
function eventId(event = {}) {
  return String(event?.id || '');
}

function eventAppointmentTime(event = {}, edge = 'from') {
  const date = String(event?.date || '').slice(0, 10);
  const minutes = usageMinutes(edge === 'to' ? event?.to : event?.from);
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match || minutes == null) return NaN;
  const stamp = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Math.floor(minutes / 60), minutes % 60).getTime();
  if (!Number.isFinite(stamp)) return NaN;
  if (edge !== 'to') return stamp;
  const from = usageMinutes(event?.from);
  return from != null && minutes <= from ? stamp + 24 * 60 * 60 * 1000 : stamp;
}

function lightEventFill(event = {}) {
  // Stored Event colors are saturated; in a list they become a pale full-card tint.
  const color = monthEventColor(event);
  const result = [1, 3, 5].map((start) => {
    const channel = parseInt(color.slice(start, start + 2), 16);
    return Math.round(255 - (255 - channel) * 0.27).toString(16).padStart(2, '0');
  }).join('');
  const fill = `#${result.toUpperCase()}`;
  return fill === '#FFFFFF' ? '#F3F3F3' : fill;
}

function eventListEntry(event) {
  const id = eventId(event);
  const title = String(event?.title || '').trim() || 'Событие';
  return journalListCard({
    label: 'Событие',
    title,
    date: event?.date,
    from: event?.from,
    amount: recordDurationLabel(event),
    fillColor: lightEventFill(event),
    className: 'journal-list-event',
    data: id ? `data-user-journal-event="${escapeHtml(id)}"` : '',
    aria: id ? `Открыть событие ${title}` : '',
  });
}
function deletedNoticeEntry(notice = {}) {
  return listEntry({ ...notice, id: notice.recordId, deleted: true });
}

function listItemAppointmentTime(item, edge = 'from') {
  // Date-only sorting key; never passed to the timed grid.
  if (item?.type === 'preliminary') return Date.parse(item.value.date + 'T00:00:00');
  if (item?.type === 'deleted-notice') {
    const scheduled = eventAppointmentTime(item.value, edge);
    return Number.isFinite(scheduled) ? scheduled : Date.parse(String(item.value?.removedAt || ''));
  }
  const value = item?.type === 'event'
    ? eventAppointmentTime(item.value, edge)
    : recordAppointmentTime(item?.value, edge);
  return Number.isFinite(value) ? value : NaN;
}

function listItemEntry(item) {
  if (item?.type === 'preliminary') return preliminaryListEntry(item.value);
  if (item?.type === 'deleted-notice') return deletedNoticeEntry(item.value);
  return item?.type === 'event'
    ? eventListEntry(item.value)
    : listEntry(item?.value);
}

function historyItemRecord(item) {
  return item.type === 'deleted-notice'
    ? { ...item.value, id: item.value.recordId, deleted: true }
    : item.value;
}

function historyItemCard(item) {
  if (item.type === 'event') {
    const action = eventId(item.value) ? button('<span aria-hidden="true">⋯</span>', {
      className: 'ui-button--header-action ui-button--header-icon user-history-event__menu',
      data: 'data-user-history-menu="event" aria-expanded="false"', aria: 'Действия события',
    }) : '';
    const id = eventId(item.value);
    const select = id ? selectionCheckbox({ value: 'e' + id, label: 'Выбрать событие' }) : '';
    return `<div class="user-history-event" data-user-history-event="${escapeHtml(id)}">${userEventSticker(item.value, { interactive: true, inlineMoment: true })}${select}${action}</div>`;
  }
  const record = historyItemRecord(item);
  return `<article class="user-history-record" data-user-history-record="${escapeHtml(recordKey(record))}">
    ${userRecordMiniCard(record, { history: true })}
  </article>`;
}

function bindListItems(root, records, events, deletedNotices, rerender, onOpenHistoryReceipt, openRecord) {
  const allRecords = [
    ...records,
    ...deletedNotices.map((notice) => ({ ...notice, id: notice.recordId, deleted: true })),
  ];
  const recordById = new Map(allRecords.map((record) => [recordKey(record), record]).filter(([, record]) => Boolean(recordId(record))));
  root.querySelectorAll('[data-user-journal-record]').forEach((node) => node.addEventListener('click', () => {
    const record = recordById.get(String(node.dataset.userJournalRecord || ''));
    if (record) openRecord(record);
  }));

  root.querySelectorAll('[data-user-history-record-open]').forEach((card) => {
    const open = () => {
      const row = card.closest('[data-user-history-record]');
      const record = recordById.get(row?.dataset.userHistoryRecord);
      if (!record) return;
      if (onOpenHistoryReceipt) void onOpenHistoryReceipt(record);
      else openRecord(record);
    };
    card.addEventListener('click', (event) => {
      if (!event.target.closest('button, [data-selection-action]')) open();
    });
    card.addEventListener('keydown', (event) => {
      if (event.target !== card || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      open();
    });
  });
  const eventById = new Map(events.map((event) => [eventId(event), event]).filter(([id]) => Boolean(id)));
  root.querySelectorAll('[data-user-journal-event]').forEach((node) => node.addEventListener('click', () => {
    const event = eventById.get(String(node.dataset.userJournalEvent || ''));
    openJournalEventPreview(event, rerender);
  }));
  root.querySelectorAll('[data-user-history-event] [data-user-event-sticker]').forEach((card) => {
    card.addEventListener('click', () => {
      const key = card.dataset.userEventSticker;
      if (openUserEventPreviewS(eventById.get(key))) void markPersonalEntitySeen('event', key);
    });
  });
  root.querySelectorAll('[data-user-history-menu]').forEach((control) => {
    control.addEventListener('click', () => {
      const isEvent = control.dataset.userHistoryMenu === 'event';
      const row = control.closest(isEvent ? '[data-user-history-event]' : '[data-user-history-record]');
      const item = isEvent ? eventById.get(row?.dataset.userHistoryEvent) : recordById.get(row?.dataset.userHistoryRecord);
      if (!item) return;
      if (isEvent) return openUserEventActions(control, item, {
        eventActions: accountEventActions, onChanged: rerender, clipRoot: control.closest('.user-h-history'),
      });
      openUserRecordActions(control, item, { canRemove: item.deleted === true });
    });
  });
}

export function canSetUserRecordReminder(record, now = Date.now()) {
  const status = String(record?.status || '').toLowerCase();
  const startsAt = recordAppointmentTime(record, 'from');
  return Boolean(recordId(record) && record?.tenantId && !record.deleted && !record.completed
    && record.attendance !== 'no-show' && !['cancelled', 'canceled', 'completed', 'deleted', 'no-show'].includes(status)
    && Number.isFinite(startsAt) && startsAt > now);
}

function userRecordReminderPath(record) {
  return `/account/contacts/${encodeURIComponent(String(record.tenantId))}/records/${encodeURIComponent(recordId(record))}/personal-reminder`;
}

function validReminderOffsets(value){return Array.isArray(value)&&value.length<=10&&new Set(value).size===value.length&&value.every(minutes=>Number.isInteger(minutes)&&minutes>=0&&minutes<=365*24*60);}
function validRecordReminderState(value){
  const reminder=value?.reminder,disabled=reminder?.disabledOffsetsMinutes===undefined?[]:reminder.disabledOffsetsMinutes;
  return typeof value?.canEdit==='boolean'&&typeof reminder?.enabled==='boolean'&&reminder.annual===false&&typeof reminder.timeZone==='string'&&reminder.timeZone.trim()&&validReminderOffsets(reminder.offsetsMinutes)&&validReminderOffsets(disabled)&&disabled.every(minutes=>reminder.offsetsMinutes.includes(minutes));
}
function sameReminderOffsets(left,right){const a=left||[],b=right||[];return validReminderOffsets(a)&&validReminderOffsets(b)&&a.length===b.length&&a.every(minutes=>b.includes(minutes));}
async function openUserRecordReminder(record, pending = null) {
  const session=accountSession();
  if (!session.token || !recordId(record) || !record?.tenantId) return;
  const path = userRecordReminderPath(record);
  try {
    const current = await (pending || accountRequest(path, { auth: true }, 'Не удалось загрузить напоминание.'));
    assertAccountSession(session);
    if(!validRecordReminderState(current))throw new Error('Не удалось загрузить напоминание.');
    if (current?.canEdit !== true) return openNotice({ title: 'Напоминание', message: 'Уже поздно менять напоминание об этом визите.' });
    openPersonalReminderEditor({
      kind: 'record', initial: current.reminder, date: String(record.date || '').slice(0, 10), from: record.from,
      save: async (reminder) => {
        assertAccountSession(session);
        const result = await accountRequest(path, {
          auth: true, method: 'PUT',
          body: JSON.stringify({ reminder: {
            enabled: reminder.enabled, offsetsMinutes: reminder.offsetsMinutes,
            disabledOffsetsMinutes: reminder.disabledOffsetsMinutes,
          } }),
        }, 'Не удалось сохранить напоминание.');
        assertAccountSession(session);
        if(!validRecordReminderState(result)||result.reminder.enabled!==reminder.enabled||!sameReminderOffsets(result.reminder.offsetsMinutes,reminder.offsetsMinutes)||!sameReminderOffsets(result.reminder.disabledOffsetsMinutes,reminder.disabledOffsetsMinutes))throw new Error('Сервер не подтвердил сохранение напоминания.');
        return result.reminder;
      },
    });
  } catch (error) {
    try{assertAccountSession(session);openNotice({ title: 'Напоминание', message: String(error?.message || 'Не удалось загрузить напоминание.') });}catch{}
  }
}

export function openUserRecordActions(control, item, { canRemove = false, canRepeat = true, clipRoot = control.closest('.user-h-history'), beforeRepeat } = {}) {
  const canRemind = canSetUserRecordReminder(item);
  if (!canRepeat && !canRemind && !canRemove) return null;
  const panel = openAnchoredPicker(control, `
    ${canRepeat ? '<button type="button" class="user-h-option" data-history-action="repeat"><span class="user-history-menu-icon" aria-hidden="true">↻</span><span>Повторить запись</span></button>' : ''}
    ${canRemind ? reminderMenuAction(null) : ''}
    ${canRemove ? '<button type="button" class="user-h-option is-danger" data-history-action="delete">Убрать из списка</button>' : ''}
  `, { minWidth: 188, list: true, clipRoot });
  if (!panel) return;
  const session=accountSession();
  const pending = session.token && canRemind
    ? accountRequest(userRecordReminderPath(item), { auth: true }, 'Не удалось загрузить напоминание.') : null;
  pending?.then((current) => {
    try{assertAccountSession(session);if(panel.isConnected&&validRecordReminderState(current))paintReminderIndicator(panel.querySelector('[data-history-action="remind"]'),current.reminder.enabled);}catch{}
  }, () => {});
  panel.querySelector('button')?.focus({ preventScroll: true });
  panel.addEventListener('click', (click) => {
    const action = click.target.closest('[data-history-action]')?.dataset.historyAction;
    if (!action) return;
    panel.closePicker();
    try{assertAccountSession(session);}catch{return;}
    if (action === 'repeat' && canRepeat) {
      beforeRepeat?.();
      return repeatUserRecord(item);
    }
    if (action === 'remind' && canRemind) return void openUserRecordReminder(item, pending);
    if (action !== 'delete' || !canRemove) return;
    const tenantId = String(item.tenantId || '');
    const id = recordId(item);
    return confirmRemoval({
      title: 'Убрать запись из списка?',
      message: 'Запись исчезнет из твоего списка. У специалиста ничего не изменится.',
      onConfirm: () => {assertAccountSession(session);return hideJournalRecord(tenantId,id);},
      onRemoved: () => window.dispatchEvent(new CustomEvent('cova:user-record-hidden', { detail: { tenantId, recordId: id } })),
    });
  });
}

function searchHistoryText(value) {
  return String(value || '').toLocaleLowerCase('ru').replaceAll('ё', 'е');
}

function filterCalendarItems(items, query) {
  const words = searchHistoryText(query.text).trim().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const value = item.value;
    const event = item.type === 'event';
    const deleted = item.type === 'deleted-notice' || value.deleted === true;
    if (query.filter === 'deleted' ? !deleted : deleted) return false;
    if (query.filter === 'events' && !event) return false;
    if (query.filter === 'records' && event) return false;
    if (!words.length) return true;
    if (item.type === 'preliminary') {
      const text = searchHistoryText(['Предварительная запись', preliminaryProvider(value), preliminaryVenue(value),
        preliminaryServices(value), value.date, shortDate(value.date, '')].join(' '));
      return words.every(word => text.includes(word));
    }
    const name = event ? value.title : (Array.isArray(value.procedures) ? value.procedures.map((item) => item?.name || '').join(' ') : '');
    const label = event ? 'Событие' : `Запись ${userHistoryRecordStatus(deleted ? { deleted: true } : value).label}`;
    const text = searchHistoryText([label, name, event ? value.description : '', value.workplaceName,
      value.professionalName, value.date, shortDate(value.date, ''), value.from].join(' '));
    return words.every((word) => text.includes(word));
  });
}

function sortCalendarItems(items, order) {
  return [...items].sort((a, b) => {
    const left = listItemAppointmentTime(a, 'from');
    const right = listItemAppointmentTime(b, 'from');
    if (!Number.isFinite(left)) return Number.isFinite(right) ? 1 : 0;
    if (!Number.isFinite(right)) return -1;
    return order === 'oldest' ? left - right : right - left;
  });
}

function historyRemovable(item) {
  if (item.type === 'event') {
    const id = eventId(item.value);
    return id ? { key: 'e' + id, id, type: 'event' } : null;
  }
  if (item.type !== 'deleted-notice' && item.value?.deleted !== true) return null;
  const tenantId = String(item.value?.tenantId || '');
  const id = recordId(item.type === 'deleted-notice' ? { id: item.value.recordId } : item.value);
  const hidden = recordKey({ tenantId, id });
  return tenantId && id ? { key: 'r' + hidden, tenantId, id, hidden, type: 'record' } : null;
}

function bindHistorySelection(root, selection, ordered, hiddenKeys, draw) {
  if (!selection) return;
  const { toolbar, keys } = selection;
  const allowed = new Map(ordered.map(historyRemovable).filter(Boolean).map((item) => [item.key, item]));
  for (const key of keys) if (!allowed.has(key)) keys.delete(key);

  const counter = toolbar.querySelector('[data-history-count]');
  const counterLabel = toolbar.querySelector('[data-history-count-label]');
  const selectAll = toolbar.querySelector('[data-selection-value="all"]');
  const remove = toolbar.querySelector('[data-history-remove-selected]');
  const controls = Array.from(root.querySelectorAll('[data-selection-value]'));
  const total = ordered.length.toLocaleString('ru-RU');
  const sync = () => {
    const selected = keys.size.toLocaleString('ru-RU');
    counter.textContent = `${total} / ${selected}`;
    counterLabel.textContent = `Всего ${total}, выбрано ${selected}`;
    selectAll.disabled = !allowed.size || selection.busy;
    selectAll.checked = allowed.size > 0 && keys.size === allowed.size;
    selectAll.indeterminate = keys.size > 0 && !selectAll.checked;
    remove.hidden = !keys.size;
    remove.disabled = selection.busy;
    controls.forEach((control) => {
      control.checked = keys.has(control.dataset.selectionValue);
      control.disabled = selection.busy;
    });
  };
  sync();
  selectAll.onchange = () => {
    if (selection.busy) return sync();
    const checked = selectAll.checked;
    keys.clear();
    if (checked) for (const key of allowed.keys()) keys.add(key);
    sync();
  };
  controls.forEach((control) => control.addEventListener('change', () => {
    const key = control.dataset.selectionValue;
    if (!allowed.has(key) || selection.busy) return sync();
    if (control.checked) keys.add(key);
    else keys.delete(key);
    sync();
  }));

  remove.onclick = () => {
    const targets = [...keys].map((key) => allowed.get(key)).filter(Boolean);
    if (!targets.length || selection.busy) return;
    confirmRemoval({
      title: 'Удалить выбранное?',
      message: `Выбрано: ${targets.length}. События будут удалены, а удалённые записи исчезнут только из твоей истории.`,
      onConfirm: async () => {
        if (selection.busy) return;
        selection.busy = true;
        sync();
        let failures = 0;
        try {
          for (const target of targets) {
            if (!keys.has(target.key)) continue;
            try {
              if (target.type === 'event') {
                if (!await accountEventActions.remove(target.id)) throw new Error('Событие не удалено');
              } else {
                await hideJournalRecord(target.tenantId, target.id);
                hiddenKeys.add(target.hidden);
              }
              keys.delete(target.key);
            } catch {
              failures++;
            }
          }
        } finally {
          selection.busy = false;
          draw();
        }
        if (failures) throw new Error(`Не удалось удалить: ${failures}. Эти позиции остались выбранными. Можно повторить.`);
      },
    });
  };
}

function renderList(root, { records, preliminaryBookings, hiddenKeys, deletedHistory, loadDeletedHistory, historyQuery, journalListQuery, onOpenHistoryReceipt, historySelection, historyRecordAppearance, openRecord }) {
  let disposed = false;
  // Keep the same deleted rows while switching List modes; never flash them away.
  let deletedNotices = deletedHistory.items;
  const showDeleted = (historyQuery || journalListQuery)?.filter === 'deleted';

  const draw = () => {
    if (disposed || !root.isConnected) return;
    if (showDeleted && !deletedHistory.loaded) {
      root.innerHTML = '<div class="muted" role="status">Загрузка…</div>';
      if (historyQuery) bindHistorySelection(root, historySelection, [], hiddenKeys, draw);
      return;
    }
    const recordRows = readRecords(records);
    const eventRows = getAccountEvents();
    const preliminaryRows = historyQuery ? [] : readRecords(preliminaryBookings);
    const currentKeys = new Set(recordRows.map((row) => JSON.stringify([
      String(row.tenantId || ''), recordId(row),
    ])));
    const deletedRows = deletedNotices.filter((notice) => {
      const key = recordKey({ tenantId: notice.tenantId, id: notice.recordId });
      if (currentKeys.has(key) || hiddenKeys.has(key)) return false;
      currentKeys.add(key);
      return true;
    });
    const allItems = [
      ...recordRows.map((value) => ({ type: 'record', value })),
      ...eventRows.map((value) => ({ type: 'event', value })),
      ...preliminaryRows.map(value => ({ type: 'preliminary', value })),
      ...deletedRows.map((value) => ({ type: 'deleted-notice', value })),
    ];

    const items = journalListQuery ? filterCalendarItems(allItems, journalListQuery) : allItems;
    if (journalListQuery && !items.length && allItems.length) {
      root.innerHTML = emptyState('Ничего не найдено', 'Измените запрос или фильтр.');
      return;
    }
    if (!items.length) {
      root.innerHTML = emptyState(historyQuery ? 'История пуста' : 'Список', 'Записей и событий пока нет.');
      if (historyQuery) bindHistorySelection(root, historySelection, items, hiddenKeys, draw);
      return;
    }

    if (historyQuery) {
      const ordered = sortCalendarItems(filterCalendarItems(items, historyQuery), historyQuery.sort).map((item) => {
        if (item.type === 'event' || !historyRecordAppearance) return item;
        const historyPresentation = historyRecordAppearance(historyItemRecord(item));
        return { ...item, value: { ...item.value, historyPresentation } };
      });
      root.innerHTML = ordered.length
        ? v2ListEntries(ordered.map(historyItemCard))
        : emptyState('Ничего не найдено', 'Измените запрос или фильтр.');
      bindListItems(root, recordRows, eventRows, deletedRows, draw, onOpenHistoryReceipt, openRecord);
      bindHistorySelection(root, historySelection, ordered, hiddenKeys, draw);
      return;
    }

    const ordered = sortCalendarItems(items, journalListQuery?.sort || 'newest');
    root.innerHTML = v2ListEntries(ordered.map((item) => listItemEntry(item)));
    bindPreliminaryList(root, preliminaryRows);
    bindListItems(root, recordRows, eventRows, deletedRows, draw, onOpenHistoryReceipt, openRecord);
  };

  draw();
  if (showDeleted) void loadDeletedHistory().then((items) => {
    if (disposed) return;
    if (deletedNotices !== items) {
      deletedNotices = items;
      draw();
    }
    // A deleted record is acknowledged once only after it is present in List.
    const shownKeys = new Set([...root.querySelectorAll('[data-user-journal-record], [data-user-history-record]')]
      .map((row) => row.dataset.userJournalRecord || row.dataset.userHistoryRecord));
    const grouped = new Map();
    for (const notice of items) {
      const tenantId = String(notice.tenantId || '');
      const id = String(notice.recordId || '');
      const key = recordKey({ tenantId, id });
      if (!tenantId || !id || notice.read || !shownKeys.has(key) || deletedHistory.seen.has(key) || deletedHistory.marking.has(key)) continue;
      const group = grouped.get(tenantId) || new Set(); group.add(id); grouped.set(tenantId, group);
    }
    for (const [tenantId, group] of grouped) {
      const ids = [...group];
      for (let i = 0; i < ids.length; i += 100) {
        const batch = ids.slice(i, i + 100);
        const keys = batch.map(id => recordKey({ tenantId, id }));
        keys.forEach(key => deletedHistory.marking.add(key));
        void markRecordsSeen(batch, { force: true, tenantId }).then(success => {
          if (success) keys.forEach(key => deletedHistory.seen.add(key));
        }).finally(() => keys.forEach(key => deletedHistory.marking.delete(key)));
      }
    }
  }).catch(() => {
    if (!disposed && root.isConnected) {
      const error = document.createElement('div');
      error.className = 'muted';
      error.textContent = 'Историю удалённых записей не удалось загрузить.';
      root.replaceChildren(error);
    }
  });
  if (!accountEventsLoaded()) void loadAccountEvents().then(draw).catch(() => {});
  return () => { disposed = true; };
}



export function renderJournal(root, options = {}) {
  let activeView = VIEWS.some((view) => view.id === options.initialView) ? options.initialView : 'day';
  const journalListQuery = options.historyOnly ? null : (options.journalListQuery || { text: '', filter: 'all', sort: 'newest' });
  let selectedDate = options.initialDate instanceof Date && !Number.isNaN(options.initialDate.getTime())
    ? new Date(options.initialDate)
    : new Date();
  let disposeView = () => {};
  const records = options.records;
  const openRecord = (record) => {
    if (!root.isConnected) return;
    const resolved = options.recordPreviewAppearance?.(record) || {};
    openUserRecord(record, { openReceipt: options.onOpenHistoryReceipt, ...resolved });
  };
  const historySelection = options.historySelectionToolbar
    ? { toolbar: options.historySelectionToolbar, keys: new Set(), busy: false }
    : null;
  const hiddenSnapshot = journalHiddenSnapshot();
  const hiddenKeys = new Set((hiddenSnapshot || []).map((item) => recordKey({ tenantId: item.tenantId, id: item.recordId })));
  let hiddenRecordsLoaded = hiddenSnapshot !== null;
  let hiddenRecordsError = false;
  // Never show archived notices before applying the account's saved exclusions.
  const deletedHistory = { items: [], loaded: false, promise: null, seen: new Set(), marking: new Set() };
  const loadDeletedHistory = () => {
    if (deletedHistory.loaded) return Promise.resolve(deletedHistory.items);
    if (!deletedHistory.promise) {
      deletedHistory.promise = hiddenRecordsReady.then((ready) => {
        if (!ready) throw new Error('Не удалось проверить скрытые уведомления.');
        return loadDeletedRecordHistory();
      }).then((items) => {
        deletedHistory.items = items;
        deletedHistory.loaded = true;
        return items;
      }).finally(() => { deletedHistory.promise = null; });
    }
    return deletedHistory.promise;
  };
  const visibleRecords = () => readRecords(records).filter((record) =>
    hiddenRecordsLoaded && !hiddenKeys.has(recordKey(record)));

  const render = () => {
    disposeView();
    disposeView = () => {};
    options.onViewChange?.(activeView);
    const secondary = activeView === 'day' ? '<div data-user-journal-period-navigation></div>' : '';
    const views = VIEWS.map((view) => view.id === 'list'
      ? { ...view, notification: getServiceUnseenState().total > 0 }
      : view);
    const primary = options.historyOnly ? '' : viewNavigation({ views, activeView });
    let rows;
    if (options.historyOnly) {
      rows = [];
    } else {
      rows = setV2ZHeaderRows(root, secondary ? [primary, secondary] : [primary]);
    }
    const primaryRoot = rows[0] || null;
    const secondaryRoot = rows[1] || null;
    root.innerHTML = '<div data-user-journal-view></div>';
    const viewRoot = root.querySelector('[data-user-journal-view]');
    if (!viewRoot) return;
    if (hiddenRecordsError && !hiddenRecordsLoaded) {
      const error = document.createElement('div');
      error.className = 'muted';
      error.textContent = 'Не удалось проверить скрытые записи. Откройте раздел повторно.';
      root.insertBefore(error, viewRoot);
    }

    if (activeView === 'day') {
      const navigationRoot = secondaryRoot?.querySelector('[data-user-journal-period-navigation]') || secondaryRoot;
      disposeView = renderDay(viewRoot, {
        date: selectedDate,
        records: visibleRecords,
        preliminaryBookings: options.preliminaryBookings,
        navigationRoot,
        openRecord,
        onNoteCreated: options.onNoteCreated,
        onChange: (nextDate) => {
          selectedDate = nextDate;
          options.onDateChange?.(selectedDate);
          render();
        },
      });
    } else if (activeView === 'month') {
      disposeView = renderMonth(viewRoot, {
        month: selectedDate,
        records: visibleRecords,
        preliminaryBookings: options.preliminaryBookings,
        onMonthChange: (nextMonth) => {
          const day = Math.min(selectedDate.getDate(), new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate());
          selectedDate = new Date(nextMonth.getFullYear(), nextMonth.getMonth(), day);
          options.onDateChange?.(selectedDate);
        },
        onDateSelect: (nextDate) => {
          selectedDate = nextDate;
          activeView = 'day';
          options.onDateChange?.(selectedDate);
          render();
        },
      });
    } else {
      disposeView = renderList(viewRoot, { records: visibleRecords, preliminaryBookings: options.preliminaryBookings, hiddenKeys, deletedHistory, loadDeletedHistory, historyQuery: options.historyQuery, journalListQuery, onOpenHistoryReceipt: options.onOpenHistoryReceipt, historySelection, historyRecordAppearance: options.historyRecordAppearance, openRecord });
    }

    if (primaryRoot && !options.historyOnly) initViewNavigation(primaryRoot, {
      views: VIEWS,
      activeView,
      onChange: (nextView) => {
        activeView = nextView;
        render();
      },
    });
  };

  const refresh = () => {
    if (!root.isConnected || root.querySelector('[data-record-creation-flow]')) return;
    render();
  };
  root.userJournalRefresh = refresh;
  const onRecordHidden = (event) => {
    const detail = event?.detail || {};
    if (!detail.tenantId || !detail.recordId) return;
    hiddenKeys.add(recordKey({ tenantId: detail.tenantId, id: detail.recordId }));
    refresh();
  };
  window.addEventListener('cova:user-record-hidden', onRecordHidden);
  const hiddenRecordsReady = loadJournalHiddenRecords().then((items) => {
    if (!root.isConnected) return false;
    for (const item of items) {
      hiddenKeys.add(recordKey({ tenantId: item.tenantId, id: item.recordId }));
    }
    hiddenRecordsLoaded = true;
    refresh();
    return true;
  }).catch(() => {
    hiddenRecordsError = true;
    refresh();
    return hiddenRecordsLoaded;
  });
  const onServiceUnseen = () => {
    if (!root.isConnected) return;
    setViewNotification(root.closest('[data-v2-app]') || document, 'list', getServiceUnseenState().total > 0);
  };
  window.addEventListener('va-tools:service-unseen', onServiceUnseen);

  render();
  return () => {
    if (root.userJournalRefresh === refresh) delete root.userJournalRefresh;
    disposeView();
    window.removeEventListener('va-tools:service-unseen', onServiceUnseen);
    window.removeEventListener('cova:user-record-hidden', onRecordHidden);
    clearV2ZHeaderRows(root);
    clearV2Y(root);
  };
}
