import {
  accountErrorMessage,
  getAccountToken,
  getAccountConsentState,
  getContactNotificationChannels,
  setContactNotificationChannel,
  getGlobalAccountContact,
  getGlobalAccountPlatformState,
  getGlobalAccountRelationships,
  getGlobalAccountRecords,
  getGlobalContactWorkplaceHistory,
  getGlobalContactRecord,
  getGlobalContactPersonalAccount,
  getGlobalContactDeposit,
  searchGlobalAccountContacts,
  submitAccountConsents,
  updateGlobalAccount,
  accountSession,
  assertAccountSession,
  deleteGlobalAccount,
  deleteGlobalAccountRelationship,
} from '../core/account/index.js';
import { exactDirectoryPhone } from './contact-search.js';
import { formatPhone } from '../core/phone/index.js';
import { getContactRecordContext, getRecordContacts } from '../core/record/platform-api.js';
import { projectRecordStatuses } from '../core/record/state.js';
import { disableWebPush, enableWebPush, getWebPushState, webPushOptedOut } from '../core/notifications/web-push.js';
import { getAccountEmailVerification } from '../core/account/email.js';
import {
  button,
  details,
  emptyState,
  entityCardRail,
  entityCardStack,
  entityVisualCard,
  normalizeEntityCardAppearance,
  recordMiniCard,
  miniCard,
  miniCardRail,
  miniCardStack,
  escapeHtml,
  field,
  v2ListEntries,
  v2ListEntry,
  modal,
  openNotice,
  page,
  shortDateTime,
  select,
  v2Section,
  mountModal,
} from '../ui/user-ui.js';
import { searchField, selectPhotoFile } from '../ui/inputs/index.js';
import { compactControl, NOTIFICATION_BELL_PATH } from '../ui/buttons/index.js';
import { selectionCheckbox } from '../ui/selection/index.js';
import { setSurfaceHeaderActions, v2ZBody, v2ZHeader } from '../ui/v2/z-layout.js';
import { syncV2HorizontalAffordances } from '../ui/v2/horizontal-affordance.js';
import { v2BackIcon } from '../ui/v2/z-affordance.js';
import { documentTile, documentTiles, openDocumentViewer } from '../ui/documents/index.js';

import { notificationSettings } from '../ui/settings/index.js';
import { openAccountConsentSettings } from './consent-settings.js';
import { openAccountPasswordSettings } from './password-settings.js';
import { openAccountPersonalDataZ } from './personal-data.js';
import { canSetUserRecordReminder, openUserRecordActions, recordDiscountLabel, recordDurationLabel, renderJournal, targetSourceFor, userRecordMiniCard, preliminaryBookingCards, openPreliminaryBooking } from './journal.js';
import { accountEventActions, getAccountEvents, loadAccountEvents } from '../core/event/account-owner.js';
import { getServiceUnseenState, journalHiddenSnapshot, loadJournalHiddenRecords, markRecordsSeen } from '../core/notifications/service-unseen.js';
import { getChatUnreadCount } from '../core/notifications/app-badge.js';
import { refreshChatUnread } from '../core/chat/api.js';
import { renderUserChat } from './chat.js';
import {
  PERSONAL_REMINDERS_EVENT, markPersonalEntitySeen, markPersonalRemindersSeen,
  personalReminders, refreshPersonalReminders, unreadPersonalReminders,
} from '../core/notifications/personal-reminders.js';
import { setV2Y, v2HorizontalRail } from '../ui/v2/index.js';
import { initNoteReels, noteReels } from '../ui/note/index.js';
import { openUserNoteView } from './note-view.js';
import { noteTargetLabel } from './note-target.js';
import { openUserEventActions, openUserEventPreviewS, userEventSticker } from './event-view.js';
import { accountNoteActions, getAccountNotes, loadAccountNotes } from '../core/note/account-owner.js';
import { createUserEventFlow } from './event-create.js';
import { createUserNoteFlow } from './note-create.js';
import { renderAccountCalendarIntegrations } from './calendar-integrations.js';

function accountName(state) {
  const account = state.account || {};
  return [account.name, account.surname].filter(Boolean).join(' ').trim() || 'Профиль';
}

function accountPhoto(state) {
  const profile = state.account?.profileData && typeof state.account.profileData === 'object' ? state.account.profileData : {};
  return String(profile.photo || '');
}


const ACCOUNT_ICONS = {
  profile: '<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',
  contacts: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m5 9v-2a6 6 0 0 0-4-5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h4"/>',
  overview: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  history: '<path d="M3 11a9 9 0 1 1 2.6 7.4M3 5v6h6m3-4v5l4 2"/>',
  settings: '<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z M9.5 3.1l.6 2.2a7.2 7.2 0 0 1 3.8 0l.6-2.2 2.7 1.6-.6 2.2a7 7 0 0 1 1.9 3.2h2.3v3.2h-2.3a7 7 0 0 1-1.9 3.3l.6 2.2-2.7 1.6-.6-2.2a7.2 7.2 0 0 1-3.8 0l-.6 2.2-2.7-1.6.6-2.2a7 7 0 0 1-1.9-3.3H3.2v-3.2h2.3a7 7 0 0 1 1.9-3.2l-.6-2.2 2.7-1.6Z"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  photo: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-4 4 3 4-5 5 5"/>',
  bell: NOTIFICATION_BELL_PATH,
  documents: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8m-8 4h8"/>',
  info: '<circle cx="12" cy="4" r="2" fill="currentColor" stroke="none"/><path d="M9 10h3v11m-3 0h6" stroke-width="2.6"/>',
  account: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 10-4m1 4h7m-3-3 3 3-3 3"/>',
  key: '<circle cx="8" cy="9" r="4"/><path d="m11 12 8 8m-3-3 3-3"/>',
  exit: '<path d="M11 4H4v16h7m-1-8h11m-4-4 4 4-4 4"/>',
  trash: '<path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  chat: '<path d="M12 4c-4.7 0-8 2.8-8 6.7 0 2.5 1.4 4.6 3.8 5.8L7.2 20l3.6-2.1c.4.1.8.1 1.2.1 4.7 0 8-2.8 8-7.3S16.7 4 12 4Z"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
};

function accountIcon(name) {
  if (name === 'back') return v2BackIcon();
  return `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${ACCOUNT_ICONS[name]}</svg>`;
}

function accountControl(icon, label, data, { caption = false, menu = false } = {}) {
  const count=icon==='chat'&&caption?getChatUnreadCount():0;
  const badge=icon==='chat'&&caption?`<span class="v2-header__badge" data-user-chat-badge${count?'':' hidden'}>${count>99?'99+':count}</span>`:'';
  return `<button type="button" class="user-h-control" ${data} aria-label="${label}"${menu ? ' aria-expanded="false"' : ''}>${accountIcon(icon)}${caption ? `<span>${label}</span>` : ''}${badge}</button>`;
}

function accountMenu(icon, label, items, { compact = false, appearance = 'plain' } = {}) {
  const trigger = compact ? compactControl({
    icon, appearance, aria: label, data: 'data-user-h-menu-toggle aria-expanded="false"',
  }) : accountControl(icon, label, 'data-user-h-menu-toggle', { caption: icon === 'settings', menu: true });
  return `<div class="user-h-menu" data-user-h-menu>${trigger}<div class="user-h-dropdown" data-user-h-dropdown hidden>${items}</div></div>`;
}

function accountOption(id, label, { icon = '', danger = false, checked = null } = {}) {
  return `<button type="button" class="user-h-option${danger ? ' is-danger' : ''}" data-user-h-option="${id}"${checked === null ? '' : ` role="checkbox" aria-checked="${Boolean(checked)}"`}>${icon ? accountIcon(icon) : ''}<span>${escapeHtml(label)}</span>${checked === null ? '' : `<span class="user-h-check" aria-hidden="true">${checked ? '✓' : ''}</span>`}</button>`;
}

function journalPreferenceKey(state) {
  const account = state.account || {};
  const identity = account.id || account.globalAccountId || account.uuid || account.phone || account.email;
  return identity ? `user:personal-journal:${encodeURIComponent(identity)}` : '';
}

function journalEnabled(state) {
  if (typeof state.personalJournalEnabled === 'boolean') return state.personalJournalEnabled;
  const key = journalPreferenceKey(state);
  try { return Boolean(key && localStorage.getItem(key) === '1'); } catch { return false; }
}

function setJournalEnabled(state, enabled) {
  state.personalJournalEnabled = enabled;
  const key = journalPreferenceKey(state);
  if (key) try { localStorage.setItem(key, enabled ? '1' : '0'); } catch { /* session choice is still kept */ }
}

function bindAccountMenus(root, actions) {
  const shell = root.matches('[data-v2-layer]') ? root : root.querySelector('[data-user-h-shell]');
  const menus = Array.from(shell.querySelectorAll('[data-user-h-menu]'), (owner) => ({
    owner,
    trigger: owner.querySelector('[data-user-h-menu-toggle]'),
    panel: owner.querySelector('[data-user-h-dropdown]'),
  }));
  function show(menu, opened) {
    menu.panel.hidden = !opened;
    menu.trigger.setAttribute('aria-expanded', String(opened));
  }
  shell.addEventListener('click', (event) => {
    const current = menus.find((menu) => menu.owner.contains(event.target));
    const option = event.target.closest('[data-user-h-option]');
    const toggle = event.target.closest('[data-user-h-menu-toggle]');
    const shouldOpen = Boolean(current && toggle === current.trigger && current.panel.hidden);
    menus.forEach((menu) => {
      if (menu !== current || toggle || option) show(menu, menu === current && shouldOpen);
    });
    if (current && option && current.panel.contains(option)) void actions[option.dataset.userHOption]?.();
  });
  menus.forEach((menu) => {
    menu.owner.addEventListener('focusout', (event) => {
      if (event.relatedTarget && !menu.owner.contains(event.relatedTarget)) show(menu, false);
    });
    menu.owner.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !menu.panel.hidden) {
        event.stopPropagation();
        show(menu, false);
        menu.trigger.focus();
      }
    });
  });
}

function identityAvatarMarkup(identityPhoto) {
  const position=value=>Math.max(0,Math.min(100,Number.isFinite(Number(value))?Number(value):50));
  return identityPhoto?.photo?`<img class="user-chat-avatar" src="${escapeHtml(identityPhoto.photo)}" alt="" style="object-position:${position(identityPhoto.photoCropX)}% ${position(identityPhoto.photoCropY)}%">`:'';
}

function renderHShell(root, state, handlers, { title = '', body = '', tools = '', headerActions = '', identityPhoto = null, home = false, showBack = true, backTab = 'home', backLabel = '', navigation = true, menuActions = {} } = {}) {
  const photo = accountPhoto(state);
  const contactAvatar=identityAvatarMarkup(identityPhoto);
  const avatar = `<button type="button" class="user-h-avatar" data-user-h-tab="profile" aria-label="Профиль">${photo ? `<img src="${escapeHtml(photo)}" alt="">` : accountIcon('profile')}</button>`;
  root.innerHTML = `<section class="v2-app user-h-shell" data-v2-app data-user-h-shell>
    <header class="user-h-header${headerActions ? ' user-h-header--two-rows' : ''}" data-v2-header>
      <div class="user-h-identity">
        ${home ? avatar : showBack ? accountControl('back', backLabel || (backTab === 'contacts' ? 'Назад в контакты' : journalEnabled(state) ? 'Назад в журнал' : 'Назад в обзор'), `data-user-h-tab="${backTab}"`) : ''}
        ${contactAvatar}<h1>${escapeHtml(title || accountName(state))}</h1>
      </div>
      ${tools ? `<div class="user-h-tools">${tools}</div>` : ''}
      ${headerActions}
    </header>
    <div class="v2-y-host" data-v2-y-host hidden></div>
    <div class="v2-app__stage user-h-stage">
      <main class="user-h-body">${body}</main>
      ${navigation ? accountNavigation(state) : ''}
    </div>
  </section>`;
  root.querySelectorAll('[data-user-h-tab]').forEach((control) => control.addEventListener('click', () => {
    const next = control.dataset.userHTab;
    if (state.accountTab === next) return;
    if (state.accountTab === 'contact-detail') state.accountSelectedContactTenantId = '';
    state.accountTab = next;
    if (next === 'contacts') void handlers.onContacts?.();
    void handlers.render();
  }));
  bindAccountMenus(root, Object.assign(menuActions, {
    integrations: () => openGlobalIntegrations(),
    journal: () => {
      const enabled = !journalEnabled(state);
      setJournalEnabled(state, enabled);
      state.accountTab = enabled ? 'journal' : 'home';
      return handlers.render();
    },
  }));
}


function accountNavigation(state) {
  const tab = (id, icon, label) => accountControl(icon, label,
    `data-user-h-tab="${id}"${(state.accountTab === id || (id === 'contacts' && state.accountTab === 'contact-detail')) ? ' aria-current="page"' : ''}`, { caption: true });
  return `<nav class="user-h-navigation" data-user-nav-count="${journalEnabled(state)?4:5}" aria-label="Меню">
    ${tab('contacts', 'contacts', 'Контакты')}
    ${journalEnabled(state)
      ? tab('journal', 'calendar', 'Журнал') + tab('chat', 'chat', 'Чат')
      : tab('home', 'overview', 'Обзор') + tab('chat', 'chat', 'Чат') + tab('history', 'history', 'История')}
    ${accountMenu('settings', 'Настройки', [
      accountOption('integrations', 'Интеграции'),
      accountOption('journal', 'Личный журнал', { checked: journalEnabled(state) }),
    ].join(''))}
  </nav>`;
}


function accountProfileControl() {
  return accountControl('profile', 'Профиль', 'data-user-h-tab="profile" data-user-h-d');
}

function overviewBookingRows(records) {
  return (Array.isArray(records) ? records : []).map((record) => {
    const date = String(record?.date || '').slice(0, 10);
    const from = String(record?.from || '00:00').slice(0, 5);
    const to = String(record?.to || '').slice(0, 5);
    const starts = Date.parse(`${date}T${from}:00`);
    let ends = Date.parse(`${date}T${to}:00`);
    if (!Number.isFinite(ends)) ends = starts;
    if (Number.isFinite(starts) && ends < starts) {
      const overnight = new Date(ends);
      overnight.setDate(overnight.getDate() + 1);
      ends = overnight.getTime();
    }
    return { record, starts, ends };
  }).filter(({ record, starts }) => Number.isFinite(starts) && !record.deleted
    && String(record.status || '').toLowerCase() !== 'deleted')
    .sort((a, b) => a.starts - b.starts);
}

function activeOverviewBooking({ record, ends }, now) {
  const state = String(record.status || '').toLowerCase();
  return ends > now && !record.completed && record.attendance !== 'no-show'
    && !['cancelled', 'canceled', 'completed', 'no-show'].includes(state);
}

export function overviewBookings(records, now = Date.now()) {
  const rows = overviewBookingRows(records);
  const active = rows.filter((entry) => activeOverviewBooking(entry, now));
  if (active.length) return active;
  const last = rows.at(-1);
  return last ? [{ ...last, past: true }] : [];
}

function overviewProgramTime(program = {}) {
  const value = Date.parse(program.issuedAt || program.createdAt || program.fundedAt || '');
  return Number.isFinite(value) ? value : 0;
}

function overviewProgramId(program = {}) {
  return String(program.depositId || '').trim();
}

function projectOverviewProgramSnapshot(programs, previous, now = Date.now()) {
  const rows = programs.filter((program) => program?.type === 'deposit' && String(program.status || '').toLowerCase() === 'active' && overviewProgramId(program) && hasClientDepositCardContent(program));
  const known = new Set((previous?.rows || []).map(overviewProgramId));
  const firstSeen = new Map(previous?.firstSeen || []);
  if (previous?.rows) rows.forEach((program) => {
    const id = overviewProgramId(program);
    if (!known.has(id)) firstSeen.set(id, now);
  });
  return { rows, firstSeen, checkedAt: now };
}

function overviewIssuedPrograms(relationships, cache) {
  const entries = new Map();
  for (const relationship of relationships) {
    const tenantId = String(relationship?.tenantId || '').trim();
    if (!tenantId) continue;
    const snapshot = cache.get(tenantId);
    for (const program of snapshot?.rows || []) {
      const id = overviewProgramId(program);
      const key = JSON.stringify([tenantId, id]);
      entries.set(key, { key, relationship, program, time: overviewProgramTime(program) || snapshot.firstSeen?.get(id) || 0 });
    }
  }
  return [...entries.values()].sort((a, b) => b.time - a.time);
}

function overviewDayKey(time = Date.now()) {
  const date = new Date(time);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value, index) => String(value).padStart(index ? 2 : 4, '0')).join('-');
}

function overviewNotes(notes) {
  return notes.filter((note) => !note.date)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function historyNotesTime(note) {
  const time = Date.parse(note.date ? note.date.slice(0, 10) + 'T00:00:00' : (note.updatedAt || note.createdAt || ''));
  return Number.isFinite(time) ? time : 0;
}

function overviewEvents(events, now = Date.now()) {
  const rows = events.map((event) => {
    const start = Date.parse(`${event.date}T${event.from || '00:00'}`);
    const end = new Date(`${event.date}T${event.to || '00:00'}`);
    if (!event.to || end.getTime() < start) end.setDate(end.getDate() + 1);
    return { event, start, end: end.getTime() };
  }).filter(({ event, start }) => !event.deleted
    && !['deleted', 'cancelled', 'canceled'].includes(String(event.status || '').toLowerCase())
    && Number.isFinite(start)).sort((a, b) => a.start - b.start);
  const active = rows.filter(({ end }) => end > now);
  const last = rows.at(-1);
  return active.length ? active : last ? [last] : [];
}

// Three display groups; the key selects the visual variant, not another visit state.
const USER_VISIT_BADGES = {
  waiting: { group: 'waiting', key: 'waiting', label: 'Ожидание визита' },
  confirmed: { group: 'waiting', key: 'confirmed', label: 'Подтверждён' },
  completed: { group: 'completed', key: 'completed', label: 'Визит завершён' },
  cancelled: { group: 'cancelled', key: 'cancelled', label: 'Визит отменён' },
  noShow: { group: 'cancelled', key: 'no-show', label: 'Неявка' },
  deleted: { group: 'cancelled', key: 'deleted', label: 'Удалён' },
};

function bookingVisitStatus(record, past, statuses = requestStatuses(record)) {
  const status = String(record.status || '').toLowerCase();
  if (record.deleted || status === 'deleted') return USER_VISIT_BADGES.deleted;
  if (record.attendance === 'no-show' || status === 'no-show' || statuses.visit === 'no-show') return USER_VISIT_BADGES.noShow;
  if (['cancelled', 'canceled'].includes(status) || statuses.action === 'cancelled') return USER_VISIT_BADGES.cancelled;
  if (record.completed || status === 'completed' || past) return USER_VISIT_BADGES.completed;
  if (record.confirmed || status === 'confirmed') return USER_VISIT_BADGES.confirmed;
  return USER_VISIT_BADGES.waiting;
}

function bookingVenueKey(record) {
  return JSON.stringify([String(record.tenantId || ''), String(record.workplaceId || record.workplaceKey || '')]);
}

function bookingMiniCardAppearance(record, state, projection, past) {
  const tenantId = String(record.tenantId || '');
  const workplaceKey = String(record.workplaceId || record.workplaceKey || '');
  const relationship = (state.relationships || []).find((link) => String(link.tenantId || '') === tenantId);
  const knownWorkplace = workplaceKey && relationship?.workplaces?.find((item) => String(item.key || item.id || '') === workplaceKey);
  const venue = visitPlace(record, projection || knownWorkplace);
  return {
    place: venue.name || venue.address || 'Место не указано',
    provider: bookingProfessionalName(record, state),
    visitStatus: bookingVisitStatus(record, past),
  };
}

function openOverviewEditor(kind, { records, onEvent, onNote }) {
  if (kind === 'note') {
    return createUserNoteFlow({ noteActions: accountNoteActions, targetSource: targetSourceFor(records), onCreated: onNote });
  }
  const today = new Date();
  const proposed = new Date(today);
  proposed.setMinutes(Math.floor(today.getMinutes() / 30) * 30 + 30, 0, 0);
  if (proposed.getDate() !== today.getDate() || proposed.getHours() === 23) {
    proposed.setFullYear(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    proposed.setHours(9, 0, 0, 0);
  }
  const timeHint = [proposed.getHours(), proposed.getMinutes()].map((value) => String(value).padStart(2, '0')).join(':');
  createUserEventFlow({ date: overviewDayKey(proposed.getTime()), timeHint,
    eventActions: accountEventActions, onCreated: onEvent });
}

function renderAccountMenu(root, state, handlers) {
  const records = () => state.accountRecords;
  const create = (kind) => openOverviewEditor(kind, {
    records, onEvent: (created) => renderEvents(created.id), onNote: renderNotes,
  });
  renderHShell(root, state, handlers, {
    home: true,
    tools: `${accountProfileControl()}<div class="user-overview-actions">${accountMenu('more', 'Действия обзора', [
      accountOption('overview-book', 'Записаться'),
      accountOption('overview-event', 'Создать событие'),
      accountOption('overview-note', 'Создать заметку'),
    ].join(''))}</div>`,
    body: `<p data-user-h-record-status role="status" hidden></p>
    <div class="user-overview-content"><div data-user-overview-notes></div><div data-user-overview-bookings></div><div data-user-overview-events></div><div data-user-overview-programs></div></div>`,
    menuActions: {
      'overview-book': () => window.dispatchEvent(new CustomEvent('cova:user-record-open-contacts')),
      'overview-event': () => create('event'),
      'overview-note': () => create('note'),
    },
  });

  const host = root.querySelector('[data-user-overview-bookings]');
  const notesHost = root.querySelector('[data-user-overview-notes]');
  const eventsHost = root.querySelector('[data-user-overview-events]');
  const programsHost = root.querySelector('[data-user-overview-programs]');
  const token = getAccountToken();
  if (state.overviewPrograms?.token !== token) state.overviewPrograms = { token, tenants: new Map() };
  const programCache = state.overviewPrograms.tenants;
  const alive = () => host.isConnected && getAccountToken() === token;
  const venues = state.overviewVenues ||= new Map();
  const requestedVenues = new Set();
  const listener = new AbortController();
  const animatedNotices = new Set();
  let requests = Promise.resolve();
  let programLoad = null;
  let shown = [];
  let shownPreliminary = new Map();
  const bookingKey = (tenantId, id) => JSON.stringify([String(tenantId || ''), String(id || '')]);
  const hiddenSnapshot = journalHiddenSnapshot();
  const hiddenBookings = new Set((hiddenSnapshot || []).map((item) => bookingKey(item.tenantId, item.recordId)));
  let hiddenRecordsLoaded = hiddenSnapshot !== null;
  let hiddenRecordsError = false;
  let expiry = null;
  let calendarExpiry = null;
  let leadKey = '';
  let programLead = '';
  let programItems = [];
  const venueKey = bookingVenueKey;
  const recordId = (record) => String(record.id || record.recordId || record.sourceId || '');
  const professionalRemindersFor = (record) => getServiceUnseenState().items.filter((notice) =>
    notice.type === 'booking.reminder' && String(notice.tenantId || '') === String(record.tenantId || '')
      && notice.recordIds?.includes(recordId(record)));
  const remindersFor = (record) => [
    ...professionalRemindersFor(record),
    ...unreadPersonalReminders('record', recordId(record), record.tenantId),
  ];
  const openReceipt = (event) => {
    const preliminaryCard = event.target.closest('[data-user-preliminary-card]');
    if (preliminaryCard && host.contains(preliminaryCard)) {
      if (event.type === 'keydown') {
        if (event.target !== preliminaryCard || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
      }
      const item = shownPreliminary.get(preliminaryCard.dataset.userPreliminaryCard);
      if (item) openPreliminaryBooking(item.booking, item.participant);
      return;
    }
    const card = event.target.closest('[data-user-overview-receipt]');
    if (!card || !host.contains(card)) return;
    if (event.type === 'keydown') {
      if (event.target !== card || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
    }
    const entry = shown[Number(card.dataset.userOverviewReceipt)];
    const record = entry?.record;
    const control = event.target.closest('[data-user-overview-record-menu]');
    if (control) {
      if (event.type === 'click' && record) openUserRecordActions(control, record, {
        canRemove: Boolean(entry.past), canRepeat: Boolean(entry.past), clipRoot: host.closest('.user-h-body'),
      });
      return;
    }
    if (record) {
      void openHistoryReceiptS(record, state, { overview: true, venue: venues.get(venueKey(record)) });
      if (professionalRemindersFor(record).length) void markRecordsSeen([recordId(record)], { tenantId: record.tenantId });
      void markPersonalEntitySeen('record', recordId(record), record.tenantId);
    }
  };
  host.addEventListener('click', openReceipt);
  host.addEventListener('keydown', openReceipt);
  window.addEventListener('cova:user-record-hidden', ({ detail }) => {
    if (!detail?.tenantId || !detail?.recordId) return;
    hiddenBookings.add(bookingKey(detail.tenantId, detail.recordId));
    renderBookings();
  }, { signal: listener.signal });
  void loadJournalHiddenRecords().then((items) => {
    if (!alive()) return;
    for (const item of items) hiddenBookings.add(bookingKey(item.tenantId, item.recordId));
    hiddenRecordsLoaded = true;
    renderBookings();
  }).catch(() => {
    hiddenRecordsError = true;
    renderBookings();
  });

  function renderNotes() {
    if (!alive()) return;
    const source = targetSourceFor(records);
    const offset = notesHost.querySelector('[data-v2-horizontal-rail]')?.scrollLeft || 0;
    const notes = overviewNotes(getAccountNotes());
    const markup = noteReels(notes, { targetLabel: (note) => noteTargetLabel(note, { source }), showDate: true });
    if (notesHost.overviewMarkup === markup) return;
    notesHost.overviewMarkup = markup;
    notesHost.innerHTML = markup;
    const rail = notesHost.querySelector('[data-v2-horizontal-rail]');
    const lead = String(notes[0]?.id || '');
    if (rail && notesHost.overviewLead === lead) rail.scrollLeft = offset;
    notesHost.overviewLead = lead;
    initNoteReels(notesHost, {
      onOpen: ({ noteId }) => openUserNoteView(noteId, {
        noteActions: accountNoteActions, targetSource: source, fromOverview: true, onSaved: renderNotes, onDeleted: renderNotes,
      }),
    });
  }

  function renderEvents(createdId = '') {
    clearTimeout(calendarExpiry);
    if (!alive()) return;
    const now = Date.now();
    const events = overviewEvents(getAccountEvents(), now);
    const cards = events.map(({ event }) => {
      const id = escapeHtml(String(event.id || ''));
      const menu = accountControl('more', 'Действия события', `data-user-overview-event-menu="${id}"`, { menu: true });
      return `<div class="user-overview-event-card" data-user-overview-event-id="${id}">
        ${userEventSticker(event, { interactive: true, inlineMoment: true })}${menu}
      </div>`;
    }).join('');
    const markup = cards ? `<section class="user-overview-section"><h2 class="user-overview-section__title">События</h2>${v2HorizontalRail(cards, { className: 'user-overview-events-rail' })}</section>` : '';
    if (eventsHost.overviewMarkup !== markup) {
      eventsHost.overviewMarkup = markup;
      eventsHost.innerHTML = markup;
    }
    eventsHost.querySelectorAll('[data-user-event-sticker]').forEach((card) => {
      const alerts = unreadPersonalReminders('event', card.dataset.userEventSticker);
      card.toggleAttribute('data-user-overview-reminder', alerts.length > 0);
      if (alerts.some((item) => !animatedNotices.has(item.id))) {
        alerts.forEach((item) => animatedNotices.add(item.id));
        card.setAttribute('data-user-overview-pulse', '');
      } else if (!alerts.length) {
        card.removeAttribute('data-user-overview-pulse');
      }
    });
    const tomorrow = new Date(now);
    tomorrow.setHours(24, 0, 0, 0);
    const next = Math.min(tomorrow.getTime(), ...events.map(({ end }) => end).filter((end) => end > now));
    calendarExpiry = setTimeout(() => { renderNotes(); renderEvents(); }, next - now + 1);
    if (typeof createdId === 'string' && createdId) {
      const rail = eventsHost.querySelector('[data-v2-horizontal-rail]');
      const card = Array.from(rail?.children || []).find((item) => item.dataset.userOverviewEventId === createdId);
      if (card) rail.scrollLeft += card.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    }
  }
  eventsHost.addEventListener('click', (event) => {
    const menu = event.target.closest('[data-user-overview-event-menu]');
    if (menu && eventsHost.contains(menu)) {
      const id = menu.dataset.userOverviewEventMenu;
      openUserEventActions(menu, accountEventActions.read(id), {
        eventActions: accountEventActions, onChanged: renderEvents, clipRoot: eventsHost.closest('.user-h-body'),
      });
      return;
    }
    const card = event.target.closest('[data-user-event-sticker]');
    const item = card && eventsHost.contains(card) ? accountEventActions.read(card.dataset.userEventSticker) : null;
    if (item && openUserEventPreviewS(item)) void markPersonalEntitySeen('event', item.id);
  });

  function renderPrograms() {
    if (!alive()) return;
    const relationships = Array.isArray(state.relationships) ? state.relationships : [];
    programItems = overviewIssuedPrograms(relationships, programCache);
    const currentRail = programsHost.querySelector('[data-v2-horizontal-rail]');
    const scroll = currentRail?.scrollLeft || 0;
    const nextLead = programItems[0]?.key || '';
    const cards = programItems.map(({ program }, index) =>
      contactProgramCard(program, { actionData: `data-user-overview-program-index="${index}"` }));
    const markup = cards.length ? `<section class="user-overview-section"><h2 class="user-overview-section__title">Программы</h2>${entityCardRail(cards)}</section>` : '';
    if (programsHost.overviewMarkup !== markup) {
      programsHost.overviewMarkup = markup;
      programsHost.innerHTML = markup;
    }
    const rail = programsHost.querySelector('[data-v2-horizontal-rail]');
    if (rail && programLead === nextLead) rail.scrollLeft = scroll;
    else if (rail) rail.scrollLeft = 0;
    programLead = nextLead;
  }
  programsHost.addEventListener('click', (event) => {
    const card = event.target.closest('[data-user-overview-program-index]');
    if (!card || !programsHost.contains(card)) return;
    const item = programItems[Number(card.dataset.userOverviewProgramIndex)];
    if (item) void openGlobalContactDepositQ(item.relationship, item.program);
  });

  function loadPrograms() {
    if (!alive() || programLoad) return;
    const relationships = Array.isArray(state.relationships) ? state.relationships.slice() : [];
    const queue = [...new Map(relationships.map((relationship) => [String(relationship?.tenantId || '').trim(), relationship])).values()];
    const loadNext = async () => {
      while (queue.length && alive()) {
        const relationship = queue.shift();
        const tenantId = String(relationship?.tenantId || '').trim();
        if (!tenantId) continue;
        const cached = programCache.get(tenantId);
        if (cached?.loading) { await cached.loading; renderPrograms(); continue; }
        if (Date.now() - (cached?.checkedAt || 0) < 60_000) continue;
        if (!cached && Array.isArray(relationship.programs)) {
          programCache.set(tenantId, projectOverviewProgramSnapshot(relationship.programs, null));
          renderPrograms();
          continue;
        }
        const loading = getGlobalAccountContact(tenantId).then((detail) => {
          if (getAccountToken() !== token) return;
          if (!Array.isArray(detail?.programs)) throw new Error('Missing program projection');
          programCache.set(tenantId, projectOverviewProgramSnapshot(detail.programs, cached));
        }).catch(() => {
          if (getAccountToken() === token) programCache.set(tenantId, { ...cached, loading: null, checkedAt: Date.now() });
        });
        programCache.set(tenantId, { ...cached, loading });
        await loading;
        renderPrograms();
      }
    };
    // Small bounded fan-out so a slow contact doesn't delay every card.
    programLoad = Promise.all(Array.from({ length: Math.min(3, queue.length) }, loadNext))
      .finally(() => { programLoad = null; });
  }

  function renderBookings() {
    clearTimeout(expiry);
    if (!alive()) return;
    const now = Date.now();
    const preliminary = Array.isArray(state.preliminaryBookings) ? state.preliminaryBookings : [];
    const preliminaryCards = preliminary.flatMap(preliminaryBookingCards);
    shownPreliminary = new Map(preliminaryCards.map(item => [item.key, item]));
    const rail = host.querySelector('[data-v2-horizontal-rail]');
    const offset = rail?.scrollLeft || 0;
    shown = hiddenRecordsLoaded ? overviewBookings((records() || []).filter((record) =>
      !hiddenBookings.has(bookingKey(record.tenantId, recordId(record)))), now) : [];
    const lead = shown[0]?.record;
    const newLead = preliminary.length ? 'preliminary:' + JSON.stringify([preliminary[0].tenantId, preliminary[0].id]) : lead ? JSON.stringify([lead.tenantId, recordId(lead)]) : '';
    const cards = shown.map(({ record, past }, index) => {
      const display = bookingMiniCardAppearance(record, state, venues.get(venueKey(record)), past);
      const reminders = remindersFor(record);
      const reminder = reminders.length ? ' data-user-overview-reminder' : '';
      return userRecordMiniCard(record, {
        showActions: Boolean(past) || canSetUserRecordReminder(record, now),
        overview: { ...display, data: `data-user-overview-receipt="${index}"${reminder}` },
      });
    });
    cards.unshift(...preliminaryCards.map(item => item.card));
    const markup = (hiddenRecordsError && !hiddenRecordsLoaded ? '<div class="muted">Не удалось проверить скрытые записи. Откройте раздел повторно.</div>' : '') + (cards.length ? `<section class="user-overview-section"><h2 class="user-overview-section__title">Запись</h2>${cards.length > 1 ? miniCardRail(cards, { className: 'user-overview-records-rail' }) : miniCardStack(cards)}</section>` : '');
    if (host.overviewMarkup !== markup) {
      host.overviewMarkup = markup;
      host.innerHTML = markup;
    }
    const nextRail = host.querySelector('[data-v2-horizontal-rail]');
    if (nextRail && leadKey === newLead) nextRail.scrollLeft = offset;
    else if (nextRail) nextRail.scrollLeft = 0;
    leadKey = newLead;
    shown.forEach(({ record }, index) => {
      const unread = remindersFor(record).filter((notice) => !animatedNotices.has(notice.id));
      if (!unread.length) return;
      unread.forEach((notice) => animatedNotices.add(notice.id));
      host.querySelector(`[data-user-overview-receipt="${index}"]`)?.setAttribute('data-user-overview-pulse', '');
    });
    for (const { record } of shown) {
      const key = venueKey(record);
      if (visitPlace(record, venues.get(key)).name || requestedVenues.has(key)) continue;
      if (!record.tenantId || !(record.workplaceId || record.workplaceKey)) continue;
      requestedVenues.add(key);
      requests = requests.then(async () => {
        if (!alive() || venues.has(key)) return;
        const place = await loadVisitPlace(record).catch(() => null);
        if (place && alive()) {
          venues.set(key, place);
          renderBookings();
        }
      });
    }
    const boundaries = shown.flatMap(({ starts, ends }) => [starts, ends]).filter((time) => time > now);
    if (boundaries.length) expiry = setTimeout(renderBookings, Math.min(2147483647, Math.min(...boundaries) - now + 1));
  }

  const personalChanged = () => {
    if (!alive()) return;
    renderBookings();
    renderEvents();
    syncPersonalReminderDot(root.querySelector('[data-user-h-profile-menu]') || root.querySelector('[data-user-h-d]'));
  };
  const refresh = () => { renderBookings(); renderNotes(); renderEvents(); renderPrograms(); loadPrograms(); void refreshPersonalReminders().then(personalChanged); };
  host.userOverviewRefresh = refresh;
  window.addEventListener('va-tools:service-unseen', renderBookings, { signal: listener.signal });
  window.addEventListener(PERSONAL_REMINDERS_EVENT, personalChanged, { signal: listener.signal });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); }, { signal: listener.signal });
  const programRefresh = setInterval(() => {
    if (!document.hidden) { loadPrograms(); void refreshPersonalReminders(); }
  }, 60_000);
  root.accountOverviewDispose = () => { clearTimeout(expiry); clearTimeout(calendarExpiry); clearInterval(programRefresh); listener.abort(); };
  refresh();
  void loadAccountNotes().then(renderNotes).catch(() => {});
  void loadAccountEvents().then(renderEvents).catch(() => {});
  handlers.onContacts?.();
  handlers.onRecords?.();
}

function relationshipProfile(relationship = {}) {
  const context = relationship?.context && typeof relationship.context === 'object' ? relationship.context : {};
  const nested = context?.profile && typeof context.profile === 'object' ? context.profile : {};
  const direct = relationship?.profile && typeof relationship.profile === 'object' ? relationship.profile : {};
  const card = relationship?.card && typeof relationship.card === 'object' ? relationship.card : {};
  const cardProfile = card?.profile && typeof card.profile === 'object' ? card.profile : {};
  const source = Object.keys(direct).length ? direct : Object.keys(nested).length ? nested : cardProfile;
  return {
    ...source,
    name: String(source.name || relationship.name || card.name || '').trim(),
    surname: String(source.surname || relationship.surname || card.surname || '').trim(),
    profession: String(source.profession || relationship.profession || card.profession || '').trim(),
    phone: String(source.phone || relationship.phone || card.phone || '').trim(),
    photo: String(source.photo || source.image || source.avatar || relationship.photo || relationship.image || relationship.avatar || card.photo || card.image || card.avatar || ''),
    photoCropX: Number(source.photoCropX ?? relationship.photoCropX ?? card.photoCropX ?? 50),
    photoCropY: Number(source.photoCropY ?? relationship.photoCropY ?? card.photoCropY ?? 50),
  };
}

function relationshipHeaderPhoto(relationship) {
  const profile = relationshipProfile(relationship);
  if (profile.photo) return profile;
  const card = profile.card;
  if (!card?.photo) return null;
  const crop = String(card.photoPosition || '').match(/^(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/);
  return { photo: card.photo, photoCropX: crop?.[1] ?? 50, photoCropY: crop?.[2] ?? 50 };
}

function relationshipTitle(relationship = {}) {
  const profile = relationshipProfile(relationship);
  return [profile.name, profile.surname].filter(Boolean).join(' ').trim() || 'Профиль';
}

// Professional owns the published card. Empty lines, values, and photo are intentional.
function professionalContactCard(card = null) {
  return {
    appearance: card?.appearance && typeof card.appearance === 'object' && !Array.isArray(card.appearance)
      ? card.appearance : { lines: [] },
    fields: Array.isArray(card?.fields) ? card.fields : [],
    image: String(card?.photo ?? ''),
    imagePosition: String(card?.photoPosition || '50% 50%'),
  };
}

function relationshipCard(relationship = {}, { interactive = true, data = '' } = {}) {
  const profile = relationshipProfile(relationship);
  const title = relationshipTitle(relationship);
  const view = professionalContactCard(profile.card);
  return entityVisualCard({
    ...view,
    interactive,
    data: interactive ? (data || `data-global-relationship="${escapeHtml(String(relationship.tenantId || ''))}"`) : '',
    aria: interactive ? `Открыть ${title}` : title,
  });
}

const ACCOUNT_PROFILE_CARD_APPEARANCE = normalizeEntityCardAppearance({
  lines: [
    {}, {}, {}, {}, {}, {},
    { field:'name', zone:'full', align:'left', size:'l', color:'white', bold:true },
    { field:'phone', zone:'full', align:'left', size:'m', color:'white' },
    {},
  ],
});

function profileSummary(state) {
  const account = state.account || {};
  const fullName = [account.name, account.surname].map((value) => String(value || '').trim()).filter(Boolean).join(' ') || 'Имя';
  const phone = formatPhone(account.phone || '') || String(account.phone || '') || '—';
  return entityVisualCard({
    appearance: ACCOUNT_PROFILE_CARD_APPEARANCE,
    fields: [
      { value:'name', label:'Имя и фамилия', text:fullName },
      { value:'phone', label:'Телефон', text:phone },
    ],
    image: accountPhoto(state),
    interactive: true,
    data: 'data-account-profile-card',
    aria: 'Редактировать личные данные',
  });
}

function bindGlobalRelationships(root, state, handlers) {
  const host = root.querySelector('[data-account-contact-list]');
  if (!host || host.dataset.relationshipNavigationBound === 'true') return;
  host.dataset.relationshipNavigationBound = 'true';
  host.addEventListener('click', (event) => {
    const node = event.target?.closest?.('[data-global-relationship]');
    if (!node || !host.contains(node)) return;
    const tenantId = String(node.dataset.globalRelationship || '');
    if (!tenantId) return;
    state.accountSelectedContactTenantId = tenantId;
    void openGlobalContactDetail(root, state, handlers);
  });
}

function accountProfileData(state) {
  return state.account?.profileData && typeof state.account.profileData === 'object'
    ? state.account.profileData
    : {};
}

const ACCOUNT_PHOTO_LIMIT = 5_000_000;
async function prepareAccountPhoto(value) {
  const photo=String(value||'');
  if(photo.length<=ACCOUNT_PHOTO_LIMIT)return photo;
  const image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('Не удалось подготовить фото.'));image.src=photo;});
  const width=image.naturalWidth,height=image.naturalHeight;
  if(!width||!height)throw new Error('Не удалось подготовить фото.');
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  if(!context)throw new Error('Не удалось подготовить фото.');
  const type=/^data:image\/jpe?g;/i.test(photo)?'image/jpeg':'image/webp';
  let scale=Math.min(1,1800/Math.max(width,height));
  for(let attempt=0;attempt<8;attempt++){
    canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const prepared=canvas.toDataURL(type,0.9);
    if(prepared.startsWith('data:image/')&&prepared.length<=ACCOUNT_PHOTO_LIMIT)return prepared;
    scale*=0.8;
  }
  throw new Error('Фото слишком большое. Не удалось уменьшить размер.');
}
async function saveAccountPhoto(state,value,session=accountSession()){
  const photo=await prepareAccountPhoto(value);
  assertAccountSession(session);
  const account=await updateGlobalAccount({profileData:{...accountProfileData(state),photo}});
  assertAccountSession(session);
  if(typeof account?.profileData?.photo!=='string'||account.profileData.photo!==photo)throw new Error('Сервер не подтвердил сохранение фото.');
  state.account=account;return account;
}


function accountPhotoOptions(state) {
  return accountPhoto(state)
    ? accountOption('photo-pick', 'Заменить фото') + accountOption('photo-delete', 'Удалить фото', { danger: true })
    : accountOption('photo-pick', 'Загрузить фото');
}

function openProfileCardEditor(root, state, handlers) {
  if (document.querySelector('[data-account-personal-form]')) return;
  let changed = false;
  let photoPending = false;
  const editor = openAccountPersonalDataZ(root, state, {
    headerActions: accountMenu('photo', 'Фото', accountPhotoOptions(state)),
    onClosed: () => queueMicrotask(() => { if (changed) void handlers.render?.(); }),
    onSaved: () => {
      changed = false;
      return handlers.render?.();
    },
  });
  if (!editor) return;
  const form = editor.querySelector('[data-account-personal-form]');
  const save = editor.querySelector('[data-account-personal-save]');
  const trigger = editor.querySelector('[data-user-h-menu-toggle]');
  const panel = editor.querySelector('[data-user-h-dropdown]');
  form?.addEventListener('submit', (event) => {
    if (!photoPending) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  const updatePhoto = async (remove) => {
    if (photoPending || save?.disabled) return;
    const session=accountSession();
    photoPending = true;
    if (save) save.disabled = true;
    if (trigger) trigger.disabled = true;
    try {
      const file = remove ? '' : await selectPhotoFile();
      if (!editor.isConnected || (!remove && !file)) return;
      assertAccountSession(session);
      await saveAccountPhoto(state,file,session);
      changed = true;
      if (panel?.isConnected) panel.innerHTML = accountPhotoOptions(state);
      else void handlers.render?.();
    } catch (error) {
      try{assertAccountSession(session);openNotice({title:'Фото не сохранено',message:accountErrorMessage(error,error instanceof Error?error.message:'Не удалось изменить фото'),action:'Закрыть',variant:'technical'});}catch{}
    } finally {
      photoPending = false;
      if (save) save.disabled = false;
      if (trigger) trigger.disabled = false;
    }
  };
  bindAccountMenus(editor, {
    'photo-pick': () => updatePhoto(false),
    'photo-delete': () => updatePhoto(true),
  });
}

async function loadGlobalNotificationState() {
  const [pushState, emailState] = await Promise.all([
    getWebPushState().catch(() => ({
      supported: false,
      enabled: false,
      subscribed: false,
      permission: 'unsupported',
    })),
    getAccountEmailVerification().catch(() => ({ unavailable: true, verified: false, email: '' })),
  ]);
  return { pushState, emailState };
}

function syncPersonalReminderDot(control) {
  if (!control?.isConnected) return;
  const count = personalReminders().filter((item) => !item.readAt).length;
  const label = control.dataset.personalReminderLabel || control.getAttribute('aria-label') || 'Уведомления';
  control.dataset.personalReminderLabel = label;
  control.toggleAttribute('data-user-personal-unseen', count > 0);
  control.setAttribute('aria-label', count ? `${label}: непрочитанных напоминаний ${count}` : label);
}

function personalReminderHistoryMarkup() {
  const reminders = personalReminders();
  if (!reminders.length) return '';
  return v2ListEntries(reminders.map((item) => {
    const date = new Date(item.occurredAt || item.scheduledFor);
    return v2ListEntry({
      overline: item.title,
      title: item.body || item.title,
      rightTop: item.readAt ? '' : 'Новое',
      rightBottom: Number.isFinite(date.getTime()) ? shortDateTime(date) : '',
      data: `data-user-reminder-notice="${escapeHtml(item.id)}"`,
    });
  }));
}

async function openPersonalReminderNotice(notice, state, session) {
  try{assertAccountSession(session);}catch{return null;}
  if (notice.entityType === 'event') {
    await loadAccountEvents().catch(() => []);
    try{assertAccountSession(session);}catch{return null;}
    const event = accountEventActions.read(notice.entityId);
    if (event) return openUserEventPreviewS(event);
  } else if (notice.entityType === 'note') {
    await loadAccountNotes().catch(() => []);
    try{assertAccountSession(session);}catch{return null;}
    const note = accountNoteActions.read(notice.entityId);
    if (note) return openUserNoteView(note, {
      noteActions: accountNoteActions, targetSource: targetSourceFor(() => state.accountRecords), fromOverview: true,
    });
  } else if (notice.entityType === 'record') {
    const record = (state.accountRecords || []).find((item) => String(item.tenantId || '') === notice.tenantId
      && String(item.id || item.recordId || item.sourceId || '') === notice.entityId);
    if (record) return openHistoryReceiptS(record, state);
  }
  return openNotice({ title: notice.title, message: notice.body });
}

async function openGlobalAccountDocuments(root, state) {
  const session=accountSession();
  const current=()=>{try{assertAccountSession(session);return true;}catch{return false;}};
  const existing=root.querySelector('[data-account-documents-modal]');
  if(existing)return existing;
  const platformState=await getGlobalAccountPlatformState().catch(()=>null);
  if(!current())return null;
  const platformDocument = platformState?.document && typeof platformState.document === 'object'
    ? platformState.document
    : null;
  const privacyPolicy = platformState?.privacyPolicy && typeof platformState.privacyPolicy === 'object'
    ? platformState.privacyPolicy
    : null;
  const platformAccepted = Boolean(platformState?.accepted);
  // The platform API already returns the actual recorded acceptance moment.
  // Show its date; never substitute today's date or the document's issue date.
  const acceptedDay = String(platformState?.acceptedAt || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const acceptedDate = acceptedDay ? `${acceptedDay[3]}.${acceptedDay[2]}.${acceptedDay[1].slice(-2)}` : '';
  const documentCards = [];
  if (platformDocument) {
    documentCards.push(documentTile({
      title: platformDocument.title || 'Условия использования учетной записи',
      version: platformDocument.version || 1,
      meta: platformAccepted && acceptedDate ? acceptedDate : '',
      status: platformAccepted ? 'Принято' : 'Требует принятия',
      statusState: platformAccepted ? 'signed' : 'pending',
      data: 'data-account-platform-document',
      aria: 'Открыть Условия использования',
    }));
  }
  if (privacyPolicy) {
    documentCards.push(documentTile({
      title: privacyPolicy.title || 'Политика обработки персональных данных',
      version: privacyPolicy.version || 1,
      data: 'data-account-platform-privacy',
      aria: 'Открыть Политику обработки персональных данных',
    }));
  }
  const platformDocuments = documentCards.length
    ? documentTiles(documentCards, { layout: 'rail' })
    : emptyState('Документы недоступны', 'Не удалось загрузить документы платформы.');


  const layer=mountModal(document.body,modal(`<div data-account-documents-modal>${v2Section('Документы',platformDocuments)}</div>`,{
    variant:'x',title:'Документы',className:'modal--account-controls',
  }));
  layer?.querySelector('[data-account-platform-document]')?.addEventListener('click', () => {
    if (!current()||!platformDocument) return;
    openDocumentViewer({
      title: platformDocument.title || 'Условия использования учетной записи',
      version: platformDocument.version || 1,
      content: platformDocument.content ?? platformDocument.text ?? '',
    });
  });

  layer?.querySelector('[data-account-platform-privacy]')?.addEventListener('click', () => {
    if (!current()||!privacyPolicy) return;
    openDocumentViewer({
      title: privacyPolicy.title || 'Политика обработки персональных данных',
      version: privacyPolicy.version || 1,
      content: privacyPolicy.content ?? privacyPolicy.text ?? '',
    });
  });


  return layer;
}

async function mountContactNotificationSettings(host, tenantId) {
  const scopeTenantId=String(tenantId||'').trim();
  if(!host?.isConnected||!scopeTenantId)return;
  const session=accountSession();
  const current=()=>{try{assertAccountSession(session);return host.isConnected;}catch{return false;}};
  host.innerHTML='<p class="muted" role="status">Загрузка…</p>';
  const [delivery,pushState]=await Promise.all([
    getContactNotificationChannels(scopeTenantId).catch(()=>null),
    getWebPushState().catch(()=>null),
  ]);
  if(!current())return;
  if(typeof delivery?.push!=='boolean'||typeof delivery?.email!=='boolean'){
    host.innerHTML='<p class="muted" role="status">Не удалось загрузить настройки Push и Email.</p>';
    return;
  }
  const pushAvailable=Boolean(pushState?.supported&&pushState?.enabled&&pushState?.subscribed&&!webPushOptedOut());
  const pendingChannels=new Set();
  host.innerHTML=notificationSettings([
    {label:'Push',description:pushAvailable?'Push от этого профессионала.':'Сначала включите Push приложения в своём профиле на этом устройстве.',
      checked:pushAvailable&&delivery.push,disabled:!pushAvailable,data:'data-contact-notification-channel="PUSH"'},
    {label:'Email',description:'Письма от этого профессионала. Не влияет на письма платформы.',
      checked:delivery.email,data:'data-contact-notification-channel="EMAIL"'},
  ]);
  host.querySelectorAll('[data-contact-notification-channel]').forEach(control=>{
    control.addEventListener('change',async()=>{
      if(!current())return;
      const channel=control.dataset.contactNotificationChannel,key=channel.toLowerCase();
      if(pendingChannels.has(channel)||typeof delivery[key]!=='boolean'||(channel==='PUSH'&&!pushAvailable))return;
      pendingChannels.add(channel);
      const previous=delivery[key],requested=control.checked;
      const status=host.querySelector('[data-notification-status]');
      control.checked=previous;control.disabled=true;
      if(status)status.textContent='';
      try{
        const saved=await setContactNotificationChannel(scopeTenantId,channel,requested);
        if(typeof saved?.enabled!=='boolean')throw new Error('Сервер не подтвердил изменение');
        delivery[key]=saved.enabled;
        if(current())control.checked=saved.enabled;
      }catch(error){
        if(current()){control.checked=previous;if(status)status.textContent=accountErrorMessage(error,'Не удалось изменить уведомления');}
      }finally{
        pendingChannels.delete(channel);
        if(current()){control.checked=delivery[key];control.disabled=false;}
      }
    });
  });
}

async function openGlobalProfileNotifications(root,state) {
  const session=accountSession();
  const existing=document.querySelector('[data-account-notification-controls]');
  if(existing)return existing.closest('[data-modal]');
  const layer=mountModal(document.body,modal('<div data-account-notification-controls aria-busy="true"><div class="muted" role="status">Загрузка…</div></div>',{
    variant:'x',title:'Уведомления',className:'modal--account-controls',
  }));
  const host=layer?.querySelector('[data-account-notification-controls]');
  if(!host)return layer;
  const current=()=>{try{assertAccountSession(session);return host.isConnected&&root.isConnected&&state.accountTab==='profile';}catch{return false;}};
  const [notificationState]=await Promise.all([
    loadGlobalNotificationState(),
    refreshPersonalReminders(),
  ]);
  if(!current())return layer;
  const pushSupported=Boolean(notificationState.pushState?.supported&&notificationState.pushState?.enabled);
  const pushSubscribed=Boolean(notificationState.pushState?.subscribed);
  const emailAvailable=notificationState.emailState?.unavailable!==true;
  const emailVerified=emailAvailable&&notificationState.emailState?.verified===true;
  const accountEmail=String(notificationState.emailState?.email||state.account?.email||'').trim();
  host.removeAttribute('aria-busy');
  host.innerHTML=`
    ${v2Section('Приложение', notificationSettings([
      {
        label: 'Push',
        description: pushSupported ? 'Push-уведомления на этом устройстве.' : 'Push на этом устройстве сейчас недоступны.',
        checked: pushSubscribed,
        disabled: !pushSupported,
        data: 'data-account-notification-push',
      },
      {
        label: 'Email',
        description: !emailAvailable
          ? 'Не удалось проверить подтверждение адреса.'
          : emailVerified
            ? `Email аккаунта ${accountEmail} подтверждён.`
            : `Email аккаунта ${accountEmail} не подтверждён.`,
        checked: emailVerified,
        disabled: true,
        data: 'data-account-notification-email-status',
      },
    ]) + '<div data-user-personal-reminder-history>' + personalReminderHistoryMarkup() + '</div>')}`;
  const reminderHistory = host.querySelector('[data-user-personal-reminder-history]');
  reminderHistory?.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-user-reminder-notice]');
    if (!target || target.disabled || !current()) return;
    const notice = personalReminders().find((item) => item.id === target.dataset.userReminderNotice);
    if (!notice) return;
    target.disabled = true;
    try {
      await openPersonalReminderNotice(notice, state, session);
      if (current()) await markPersonalRemindersSeen([notice.id]);
    } finally {
      if (current() && reminderHistory.isConnected) {
        reminderHistory.innerHTML = personalReminderHistoryMarkup();
        syncPersonalReminderDot(root.querySelector('[data-user-h-profile-menu]'));
      }
    }
  });
  host.querySelector('[data-account-notification-push]')?.addEventListener('change',async event=>{
    if(!current())return;
    const control=event.currentTarget;
    control.disabled=true;
    const status=control.closest('.app-notification-list')?.querySelector('[data-notification-status]');
    if(status)status.textContent='Сохраняем…';
    try{
      if(control.checked)await enableWebPush();
      else await disableWebPush();
      if(current()&&status)status.textContent='Сохранено.';
    }catch(error){
      if(!current())return;
      control.checked=!control.checked;
      if(status)status.textContent=accountErrorMessage(error,'Не удалось изменить Push');
    }finally{if(current())control.disabled=!pushSupported;}
  });
  return layer;
}

async function openContactNotifications(relationship) {
  const tenantId=String(relationship?.tenantId||'').trim();
  if(!tenantId)return null;
  const existing=document.querySelector('[data-contact-notification-host]');
  if(existing)return existing.closest('[data-modal]');
  const layer=mountModal(document.body,modal('<div data-contact-notification-host></div>',{
    variant:'x',title:'Уведомления',className:'modal--account-controls',
  }));
  const host=layer?.querySelector('[data-contact-notification-host]');
  if(host)await mountContactNotificationSettings(host,tenantId);
  return layer;
}

function confirmDeleteAccount(state, handlers) {
  const session=accountSession();
  const content = `<div class="form-grid">
    <div class="muted">Все действующие согласия будут отозваны. Профиль станет недоступен, исторические данные сохранятся.</div>
    <div class="modal-actions">
      ${button('Удалить профиль', { variant: 'critical', data: 'data-account-delete-confirm' })}
      ${button('Отмена', { variant: 'outline', data: 'data-account-delete-cancel' })}
    </div>
  </div>`;
  const layer = mountModal(document.body, modal(content, { variant: 'x', title: 'Удалить профиль' }));
  layer?.querySelector('[data-account-delete-cancel]')?.addEventListener('click', () => layer.v2Close?.());
  layer?.querySelector('[data-account-delete-confirm]')?.addEventListener('click', async (event) => {
    if(event.currentTarget.disabled)return;
    try{assertAccountSession(session);}catch{return;}
    event.currentTarget.disabled = true;
    try {
      await deleteGlobalAccount();
      layer.v2Close?.();
      handlers.onLogout?.();
    } catch (error) {
      try{assertAccountSession(session);}catch{return;}
      event.currentTarget.disabled = false;
      openNotice({
        title: 'Профиль не удалён',
        message: accountErrorMessage(error, 'Не удалось удалить профиль'),
        action: 'Закрыть',
        variant:'technical',
      });
    }
  });
}

function renderGlobalProfile(root, state, handlers, { settings = false } = {}) {
  renderHShell(root, state, handlers, {
    title: 'Профиль',
    tools: [
      accountMenu('more', 'Действия профиля', [
        accountOption('notifications', 'Уведомления', { icon: 'bell' }),
        accountOption('documents', 'Документы', { icon: 'documents' }),
        accountOption('password', 'Изменить пароль', { icon: 'key' }),
        accountOption('logout', 'Выйти', { icon: 'exit', danger: true }),
        accountOption('delete', 'Удалить профиль', { icon: 'trash', danger: true }),
      ].join('')),
    ].join(''),
    body: entityCardStack([profileSummary(state)]),
    menuActions: {
      notifications: () => openGlobalProfileNotifications(root,state),
      documents: () => openGlobalAccountDocuments(document.body, state),
      password: () => openAccountPasswordSettings(state),
      logout: () => handlers.onLogout?.(),
      delete: () => confirmDeleteAccount(state, handlers),
    },
  });
  const notifications = root.querySelector('.user-h-tools [data-user-h-menu-toggle]');
  notifications?.setAttribute('data-user-h-profile-menu', '');
  syncPersonalReminderDot(notifications);
  void refreshPersonalReminders().then(()=>syncPersonalReminderDot(notifications));
  root.querySelector('[data-account-profile-card]')?.addEventListener('click', () => openProfileCardEditor(root, state, handlers));
  if (settings) root.querySelector('.user-h-tools [data-user-h-menu-toggle]')?.click();
}

async function openGlobalIntegrations() {
  const layer = mountModal(document.body, modal('<div data-account-calendar-integrations-root></div>', {
    title: 'Интеграции',
    variant: 'q',
    className: 'user-integrations-q',
  }));
  const host = layer?.querySelector('[data-account-calendar-integrations-root]');
  if (host) await renderAccountCalendarIntegrations(host);
  return layer;
}

function disposeGlobalAccountJournal(root) {
  root.accountJournalDispose?.();
  root.accountJournalDispose = null;
}

const HISTORY_FILTERS = [
  ['all', 'Всё'], ['records', 'Записи'], ['events', 'События'], ['deleted', 'Удалённые записи'],
];
const HISTORY_SORT = [
  ['newest', 'Сначала новые'], ['oldest', 'Сначала старые'],
];

function accountListQuery({ section, placeholder, status = '', hidden = false, aria = '' }) {
  const label = aria || (section === 'contact' ? 'Поиск по имени, телефону или email'
    : section === 'journal' ? 'Поиск в журнале' : 'Поиск в истории');
  return `<form class="user-account-query user-${section}-search" data-user-${section}-search role="search"${hidden ? ' hidden' : ''}>
    <div class="ui-header-query">
      ${searchField({ name: section === 'contact' ? 'accountContactSearch' : 'accountHistorySearch', placeholder, aria: label, data: `data-account-${section}-search` })}
      <div data-user-${section}-filter>${accountMenu('filter', 'Фильтр', '', { compact: true })}</div>
      <div data-user-${section}-sort>${accountMenu('sort', 'Сортировка', '', { compact: true })}</div>
    </div>${status}
  </form>`;
}

function bindCalendarQuery(root, menuActions, query, refresh, { section = 'history', sorts = HISTORY_SORT } = {}) {
  const toolbar = root.querySelector(`[data-user-${section}-search]`);
  const drawOptions = (key, values) => {
    const owner = toolbar.querySelector(`[data-user-${section}-${key}]`);
    owner.querySelector('[data-user-h-dropdown]').innerHTML = values.map(([value, label]) => {
      const action = `${section}-${key}-${value}`;
      menuActions[action] = () => {
        if (query[key] === value) return;
        query[key] = value;
        drawOptions(key, values);
        owner.querySelector('[data-user-h-menu-toggle]').focus({ preventScroll: true });
        refresh();
      };
      return accountOption(action, label, { checked: query[key] === value });
    }).join('');
    owner.querySelector('[data-user-h-menu-toggle]').classList.toggle('is-active', query[key] !== values[0][0]);
  };
  drawOptions('filter', HISTORY_FILTERS);
  drawOptions('sort', sorts);
  const input = toolbar.querySelector(`[data-account-${section}-search]`);
  input.addEventListener('input', () => {
    query.text = input.value;
    refresh();
  });
  toolbar.addEventListener('submit', (event) => {
    event.preventDefault();
    input.blur();
  });
}

function bindJournalGuide(root, state) {
  const button = root.querySelector('[data-user-journal-info]');
  if (!button) return;
  const guide = root.querySelector('[data-user-journal-guide]');
  const owner = button.parentElement;
  const accountKey = journalPreferenceKey(state);
  const key = accountKey ? accountKey + ':guide-seen' : '';
  let seen = state.seenJournalGuide === accountKey;
  try { seen ||= Boolean(key && localStorage.getItem(key) === '1'); } catch { /* session marker still works */ }
  if (!seen && guide) {
    state.seenJournalGuide = accountKey;
    try { if (key) localStorage.setItem(key, '1'); } catch { /* session marker still works */ }
    owner.classList.add('is-guided');
    guide.hidden = false;
    button.setAttribute('aria-describedby', guide.id);
  }
  button.addEventListener('click', () => {
    owner.classList.remove('is-guided');
    if (guide) guide.hidden = true;
    button.removeAttribute('aria-describedby');
    mountModal(document.body, modal(`
      <section class="user-journal-help">
        <h2>О журнале</h2>
        <p><strong>Это ваш календарь, не расписание специалиста.</strong></p>
        <p><strong>День.</strong> Планируйте день по времени: создавайте события и сохраняйте важное в заметках.</p>
        <p><strong>Месяц.</strong> Смотрите все записи и события за месяц, чтобы заранее видеть, какие дни заняты.</p>
        <p><strong>Список.</strong> Вся история записей, событий и заметок в одном месте. Поиск помогает быстро найти нужную запись или событие.</p>
      </section>
    `, { variant: 'technical', title: 'О журнале' }));
  });
}

function renderGlobalJournal(root, state, handlers, { history = false } = {}) {
  const historyQuery = history ? { text: '', filter: 'all', sort: 'newest' } : null;
  const journalListQuery = history ? null : { text: '', filter: 'all', sort: 'newest' };
  let selectedJournalDate = state.accountJournalDate instanceof Date ? state.accountJournalDate : new Date();
  const menuActions = {};
  renderHShell(root, state, handlers, {
    title: history ? 'История' : 'Журнал',
    menuActions,
    home: !history,
    showBack: !history,
    tools: history ? '' : accountProfileControl()
      + `<div class="user-journal-info">
        ${accountControl('info', 'О журнале', 'data-user-journal-info')}
        <p id="user-journal-guide" data-user-journal-guide role="status" hidden>Обратите внимание: это ваш журнал. Нажмите i, чтобы узнать, как им пользоваться.</p>
      </div>`,
    body: history
      ? `<div class="user-history-screen">
        ${accountListQuery({ section: 'history', placeholder: 'Поиск по истории' })}
        <div class="user-history-selection" data-history-selection-toolbar>
          <div class="user-history-selection__counts">
            ${selectionCheckbox({ value: 'all', label: 'Выбрать всё' })}
            <span data-history-count aria-hidden="true">0 / 0</span>
            <span class="sr-only" data-history-count-label role="status">Всего 0, выбрано 0</span>
          </div>
          <div data-user-history-notes></div>
          ${button('Удалить', { variant: 'danger', className: 'ui-button--header-action', data: 'data-history-remove-selected hidden' })}
        </div>
        <section class="user-h-history"><p data-user-h-record-status hidden></p><div data-account-journal-root></div></section>
      </div>`
      : `<section class="v2-z user-h-journal" data-v2-z data-v2-dismissible="false">
        ${v2ZHeader()}
        ${accountListQuery({ section: 'journal', placeholder: 'Поиск по журналу', hidden: true })}
        ${v2ZBody('<p data-user-h-record-status hidden></p><div data-account-journal-root></div>')}
      </section>`,
  });
  const journalRoot = root.querySelector('[data-account-journal-root]');
  const journalToolbar = root.querySelector('[data-user-journal-search]');
  bindJournalGuide(root, state);
  const notesHost = root.querySelector(history ? '[data-user-history-notes]' : '[data-v2-y-host]');
  if (notesHost && !history) notesHost.dataset.userJournalNotes = '';
  let journalView = 'day';
  const historyVenues = history ? (state.overviewVenues ||= new Map()) : null;
  const requestedHistoryVenues = new Set();
  const historyToken = getAccountToken();
  let historyRequests = Promise.resolve();
  function historyRecordAppearance(record) {
    const key = bookingVenueKey(record);
    const cached = historyVenues.get(key);
    const past = !overviewBookingRows([record]).some((entry) => activeOverviewBooking(entry, Date.now()));
    const display = bookingMiniCardAppearance(record, state, cached, past);
    if (!cached && display.place === 'Место не указано' && record.tenantId
      && (record.workplaceId || record.workplaceKey) && !requestedHistoryVenues.has(key)) {
      requestedHistoryVenues.add(key);
      historyRequests = historyRequests.then(async () => {
        if (!journalRoot.isConnected || getAccountToken() !== historyToken || historyVenues.has(key)) return;
        const place = await loadVisitPlace(record).catch(() => null);
        if (!place || !journalRoot.isConnected || getAccountToken() !== historyToken) return;
        historyVenues.set(key, place);
        journalRoot.userJournalRefresh?.();
      });
    }
    return display;
  }
  const workplaceNames = new Map((Array.isArray(state.relationships) ? state.relationships : [])
    .flatMap((relationship) => (Array.isArray(relationship.workplaces) ? relationship.workplaces : [])
      .map((workplace) => [
        JSON.stringify([String(relationship.tenantId || ''), String(workplace.key || '')]),
        String(workplace.name || ''),
      ])));
  handlers.onRecords?.();
  if (!history) handlers.onContacts?.();
  root.accountJournalDispose = renderJournal(journalRoot, {
    context: 'account',
    historyOnly: history,
    historyQuery,
    onOpenHistoryReceipt: (record) => {
      void markPersonalEntitySeen('record', record.id || record.recordId || record.sourceId, record.tenantId);
      return openHistoryReceiptS(record, state);
    },
    recordPreviewAppearance: history ? null : (record) => {
      const key = bookingVenueKey(record);
      const cache = state.overviewVenues ||= new Map();
      const past = !overviewBookingRows([record]).some((entry) => activeOverviewBooking(entry, Date.now()));
      const appearance = bookingMiniCardAppearance(record, state, cache.get(key), past);
      const hydrate = appearance.place === 'Место не указано' && record.tenantId && (record.workplaceId || record.workplaceKey)
        ? () => loadVisitPlace(record).then((place) => {
          if (!place || getAccountToken() !== historyToken) return null;
          cache.set(key, place);
          return bookingMiniCardAppearance(record, state, place, past);
        })
        : null;
      return { appearance, hydrate };
    },
    historySelectionToolbar: history ? root.querySelector('[data-history-selection-toolbar]') : null,
    historyRecordAppearance: history ? historyRecordAppearance : null,
    journalListQuery,
    onNoteCreated: history ? null : drawNotes,
    onViewChange: journalToolbar ? (view) => {
      journalToolbar.hidden = view !== 'list';
      if (journalView !== view) { journalView = view; drawNotes(); }
    } : null,
    onDateChange: history ? null : (date) => {
      selectedJournalDate = state.accountJournalDate = date;
      if (journalView === 'day') drawNotes();
    },
    initialView: history ? 'list' : undefined,
    initialDate: selectedJournalDate,
    preliminaryBookings: history ? [] : () => state.preliminaryBookings,
    records: () => (Array.isArray(state.accountRecords) ? state.accountRecords : []).map((record) => ({
      ...record,
      workplaceName: String(record.workplaceName || '') || workplaceNames.get(JSON.stringify([
        String(record.tenantId || ''), String(record.workplaceId || record.workplaceKey || ''),
      ])) || '',
    })),
  }) || null;
  function drawNotes() {
    if (!notesHost?.isConnected || !state.account || getAccountToken() !== historyToken) return;
    const records = targetSourceFor(() => state.accountRecords);
    const selectedDay = overviewDayKey(selectedJournalDate.getTime());
    const notes = getAccountNotes().filter((note) => {
      if (history || journalView === 'list') return true;
      if (journalView === 'month') return false;
      const created = Date.parse(note.createdAt || '');
      // A scheduled date wins; creation day is used only for undated notes.
      const day = note.date?.slice(0, 10) || (Number.isFinite(created) ? overviewDayKey(created) : '');
      return day === selectedDay;
    }).sort((a, b) => historyNotesTime(b) - historyNotesTime(a)
      || String(b.createdAt).localeCompare(String(a.createdAt)));
    const scroll = notesHost.querySelector('[data-v2-horizontal-rail]')?.scrollLeft || 0;
    const markup = noteReels(notes, { showDate: true, targetLabel: (note) => noteTargetLabel(note, { source: records }) });
    if (history) notesHost.innerHTML = markup;
    else setV2Y(journalRoot, markup);
    const rail = notesHost.querySelector('[data-v2-horizontal-rail]');
    const lead = String(notes[0]?.id || '');
    if (rail && notesHost.leadNote === lead) rail.scrollLeft = scroll;
    notesHost.leadNote = lead;
    initNoteReels(notesHost, { onOpen: ({ noteId }) => {
      if (openUserNoteView(noteId, {
        noteActions: accountNoteActions, targetSource: records, fromOverview: true, onSaved: drawNotes, onDeleted: drawNotes,
      })) void markPersonalEntitySeen('note', noteId);
    } });
  }
  if (notesHost) {
    void refreshPersonalReminders();
    drawNotes();
    void loadAccountNotes().then(drawNotes).catch(() => {});
  }
  if (journalListQuery) bindCalendarQuery(root, menuActions, journalListQuery, () => {
    const body = journalRoot.closest('[data-v2-z-body]');
    if (body) body.scrollTop = 0;
    journalRoot.userJournalRefresh?.();
  }, { section: 'journal' });
  if (historyQuery) bindCalendarQuery(root, menuActions, historyQuery, () => {
    journalRoot.closest('.user-h-history').scrollTop = 0;
    journalRoot.userJournalRefresh?.();
  });
}


function displayContactMatches(relationship, raw) {
  const query = String(raw || '').trim().toLocaleLowerCase('ru-RU');
  if (!query) return true;
  const profile = relationshipProfile(relationship);
  const fields = Array.isArray(profile.card?.fields) ? profile.card.fields : [];
  const visibleValues = fields
    .filter((entry) => ['phone', 'email'].includes(String(entry?.value || entry?.key || '')))
    .map((entry) => String(entry?.text || ''));
  const searchable = [relationshipTitle(relationship), profile.profession, profile.email, profile.phone, ...visibleValues]
    .map((part) => String(part || '').toLocaleLowerCase('ru-RU'));
  if (searchable.some((part) => part.includes(query))) return true;
  if (!/^[+\d\s().-]+$/.test(query) || !/\d/.test(query)) return false;
  const digits = (value) => String(value || '').replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7');
  return [profile.phone, ...visibleValues.filter((value) => /^[+\d\s().-]+$/.test(value))]
    .some((value) => digits(value).includes(digits(query)));
}

async function refreshRelationships(state) {
  const relationships = await getGlobalAccountRelationships();
  state.relationships = Array.isArray(relationships) ? relationships : [];
  state.relationshipsLoaded = true;
  return state.relationships;
}

async function getContactRecordAllowed(tenantId) {
  const id = String(tenantId || '').trim();
  if (!id) return false;
  try {
    const targets = await getRecordContacts();
    return (Array.isArray(targets) ? targets : [])
      .some((target) => String(target?.tenantId || '').trim() === id);
  } catch {
    return null;
  }
}

function setContactBookingAvailability(screen, allowed) {
  const action = screen?.querySelector('[data-global-contact-record-slot]');
  if (action) action.hidden = !allowed;
}

async function openContactConsentX(state, handlers, relationship, screen) {
  const tenantId = String(relationship?.tenantId || '').trim();
  if (!tenantId) return null;
  return openAccountConsentSettings(state, {
    tenantId,
    contactControls: true,
    getRecordAllowed: () => getContactRecordAllowed(tenantId),
    onChanged: async (_documentId, { recordAllowed } = {}) => {
      if (screen.isConnected) setContactBookingAvailability(screen, recordAllowed === true);
      await refreshRelationships(state).catch(() => []);
    },
  });
}

function openFoundProfessional(root, state, handlers, relationship) {
  const tenantId = String(relationship?.tenantId || '').trim();
  if (!tenantId) return null;
  const title = relationshipTitle(relationship);
  const layer = mountModal(document.body, modal(
    `${entityCardStack([relationshipCard(relationship, { interactive: false })])}<div class="form-error" data-found-professional-error role="status"></div>`,
    { variant: 'q', title, className: 'account-contact-detail-q' },
  ));
  if (!layer) return null;
  const errorHost = layer.querySelector('[data-found-professional-error]');
  const actions = setSurfaceHeaderActions(layer, [
    button('Добавить', { variant: 'outline', className: 'ui-button--header-action', data: 'data-found-professional-add' }),
    button('Записаться', { className: 'ui-button--header-action', data: 'data-found-professional-book' }),
  ].join(''));
  const start = () => {
    layer.v2Close?.();
    handlers.onStartRecord?.(tenantId);
  };
  actions?.querySelector('[data-found-professional-add]')?.addEventListener('click', async (event) => {
    const control = event.currentTarget;
    if (control.disabled) return;
    if (errorHost) errorHost.textContent = '';
    control.disabled = true;
    try {
      // This is the existing explicit Add action, not an automatic consent.
      await submitAccountConsents(tenantId, []);
      const current = Array.isArray(state.relationships) ? state.relationships : [];
      state.relationships = current.some((item) => item?.tenantId === tenantId)
        ? current : [...current, { ...relationship, connected: true }];
      root.querySelector('[data-account-contact-list]')?.userContactSearchRefresh?.();
      control.textContent = 'Добавлено';
      await refreshRelationships(state).catch(() => []);
      if(state.accountTab==='chat-contacts'&&layer.isConnected){
        layer.v2Close?.();
        state.accountTab='chat';
        void handlers.render();
        return;
      }
      root.querySelector('[data-account-contact-list]')?.userContactSearchRefresh?.();
    } catch (error) {
      control.disabled = false;
      if (errorHost) errorHost.textContent = accountErrorMessage(error, 'Не удалось добавить контакт');
    }
  });
  actions?.querySelector('[data-found-professional-book]')?.addEventListener('click', async (event) => {
    const control = event.currentTarget;
    if (control.disabled) return;
    control.disabled = true;
    if (errorHost) errorHost.textContent = '';
    try {
      const allowed = await getContactRecordAllowed(tenantId);
      if (!layer.isConnected) return;
      if (allowed === true) { start(); return; }
      if (allowed === null) throw new Error('Не удалось проверить доступ к записи. Попробуйте ещё раз.');
      const consent = await getAccountConsentState(tenantId);
      if (!layer.isConnected) return;
      if (consent?.pdnActive === true || !Array.isArray(consent?.consents) || !consent.consents.length) {
        if (errorHost) errorHost.textContent = 'Онлайн-запись к этому специалисту сейчас недоступна.';
        return;
      }
      await openAccountConsentSettings(state, {
        tenantId, booking: true,
        getRecordAllowed: () => getContactRecordAllowed(tenantId),
        onRecord: start,
        onChanged: async () => {
          await refreshRelationships(state).catch(() => []);
          root.querySelector('[data-account-contact-list]')?.userContactSearchRefresh?.();
        },
      });
    } catch (error) {
      if (errorHost) errorHost.textContent = accountErrorMessage(error, 'Не удалось открыть запись');
    } finally {
      if (control.isConnected) control.disabled = false;
    }
  });
  return layer;
}

async function renderGlobalContacts(root, state, handlers) {
  const mode=state.accountTab, discovery=mode==='chat-contacts';
  const menuActions = Object.create(null);
  renderHShell(root, state, handlers, {
    title: discovery?'Найти профессионала':'Контакты',
    showBack: discovery,
    backTab: 'chat',
    backLabel: 'Назад в чат',
    navigation: !discovery,
    menuActions,
    body: `${accountListQuery({
      section: 'contact',
      placeholder: 'Имя, телефон или email',
      status: '<div class="user-contact-search__status" data-user-contact-search-status role="status" aria-live="polite" hidden></div>',
    })}<div data-account-contact-list></div>`,
  });
  const form = root.querySelector('[data-user-contact-search]');
  const search = form.querySelector('[data-account-contact-search]');
  const status = root.querySelector('[data-user-contact-search-status]');
  const host = root.querySelector('[data-account-contact-list]');
  let timer = null;
  let revision = 0;
  let remote = [];
  // Coalesce duplicate lookups while staying on this view. No searches are
  // persisted, and an older reply cannot overwrite a more recent query.
  let pending = null;

  let pendingPhone = '';
  const filterPanel = form.querySelector('[data-user-contact-filter] [data-user-h-dropdown]');
  const sortPanel = form.querySelector('[data-user-contact-sort] [data-user-h-dropdown]');
  const collator = new Intl.Collator('ru', { sensitivity: 'base' });
  let profession = discovery?'':state.contactSearchProfession || '';
  let sort = discovery?'':state.contactSearchSort || '';
  let directoryResultPhone = '';
  let directoryResult = null;

  function visibleContacts(relationships) {
    const filtered = profession ? relationships.filter((item) => relationshipProfile(item).profession === profession) : relationships;
    if (!sort) return filtered;
    return [...filtered].sort((a, b) => collator.compare(relationshipTitle(a), relationshipTitle(b)) * (sort === 'desc' ? -1 : 1));
  }

  function syncMenus(relationships) {
    const professions = [...new Set(relationships.map((item) => relationshipProfile(item).profession).filter(Boolean))].sort(collator.compare);
    if (profession && !professions.includes(profession) && state.relationshipsLoaded) {
      profession = '';
      state.contactSearchProfession = '';
    }
    filterPanel.innerHTML = ['', ...professions].map((value, index) => {
      const id = 'profession-' + index;
      menuActions[id] = () => { profession=value;if(!discovery)state.contactSearchProfession=value;update({ immediate: true }); };
      return accountOption(id, value || 'Все профессии', { checked: value === profession });
    }).join('');
    sortPanel.innerHTML = [
      ['', 'По умолчанию'], ['asc', 'Имя: от А до Я'], ['desc', 'Имя: от Я до А'],
    ].map(([value, label], index) => {
      const id = 'sort-' + index;
      menuActions[id] = () => { sort=value;if(!discovery)state.contactSearchSort=value;update({ immediate: true }); };
      return accountOption(id, label, { checked: value === sort });
    }).join('');
    form.querySelector('[data-user-contact-filter] [data-user-h-menu-toggle]').classList.toggle('is-active', Boolean(profession));
    form.querySelector('[data-user-contact-sort] [data-user-h-menu-toggle]').classList.toggle('is-active', Boolean(sort));
  }

  function announce(message) {
    status.textContent = message;
    status.hidden = !message;
  }

  function showCards(relationships, directory = false) {
    host.innerHTML = entityCardStack(relationships.map((relationship) => {
      const key = escapeHtml(String(relationship.tenantId || ''));
      return relationshipCard(relationship, directory ? { data: `data-found-professional="${key}"` } : {});
    }));
  }

  function showDirectory(items) {
    remote = items;
    const visible = visibleContacts(remote);
    if (visible.length) {
      announce('Найдено в приложении');
      showCards(visible, true);
    } else {
      announce(remote.length ? 'Специалист найден, но скрыт фильтром.' : 'По этому номеру специалист не найден.');
    }
  }

  async function findDirectory(phone, version) {
    if (directoryResultPhone === phone && directoryResult) {
      showDirectory(directoryResult);
      return;
    }
    if (pendingPhone !== phone || !pending) {
      pendingPhone = phone;
      const request = searchGlobalAccountContacts(phone);
      pending = request;
      void request.catch(() => null).finally(() => { if (pending === request) pending = null; });
    }
    try {
      const result = await pending;
      if (version !== revision || !host.isConnected || state.accountTab !== mode) return;
      const seen = new Set();
      directoryResultPhone = phone;
      directoryResult = (Array.isArray(result) ? result : []).filter((item) => {
        const id = String(item?.tenantId || '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      if(discovery&&directoryResult.some(item=>item.connected||state.relationships?.some(r=>r.tenantId===item.tenantId))){
        directoryResult=directoryResult.filter(item=>!item.connected&&!state.relationships?.some(r=>r.tenantId===item.tenantId));
        if(!directoryResult.length){host.replaceChildren();announce('Этот профессионал уже есть в списке чата.');return;}
      }
      showDirectory(directoryResult);
    } catch (error) {
      if (version !== revision || !host.isConnected || state.accountTab !== mode) return;
      announce(accountErrorMessage(error, 'Не удалось выполнить поиск. Попробуйте ещё раз.'));
    }
  }

  function update({ immediate = false } = {}) {
    clearTimeout(timer);
    const version = ++revision;
    const value = search.value.trim();
    const relationships = Array.isArray(state.relationships) ? state.relationships : [];
    remote = [];
    announce('');
    syncMenus(relationships);
    if (!state.relationshipsLoaded) {
      host.replaceChildren();
      announce(state.relationshipsError ? 'Не удалось загрузить контакты. Откройте раздел ещё раз.' : 'Загружаем контакты…');
      return;
    }
    if(discovery&&!value){
      host.innerHTML=emptyState('Поиск профессионала','Введите полный номер телефона специалиста.');
      return;
    }
    const local = relationships.filter((item) => displayContactMatches(item, value));
    if(discovery&&local.length){
      host.replaceChildren();
      announce('Этот профессионал уже есть в списке чата.');
      return;
    }
    if (local.length) {
      const visible = visibleContacts(local);
      if (visible.length) showCards(visible);
      else {
        host.replaceChildren();
        announce('Совпадения в контактах скрыты фильтром.');
      }
      return;
    }
    if (!value) {
      host.innerHTML = emptyState('Контактов пока нет', 'Введите полный номер телефона специалиста.');
      return;
    }
    host.replaceChildren();
    const phone = exactDirectoryPhone(value);
    if (!phone) {
      announce(value.includes('@')
        ? 'Среди ваших контактов такого email нет. Для поиска по всему приложению введите телефон.'
        : 'Совпадений в контактах нет. Для поиска по всему приложению введите полный номер телефона.');
      return;
    }
    announce('Ищем специалиста…');
    if (immediate) void findDirectory(phone, version);
    else timer = setTimeout(() => {
      if (version === revision && host.isConnected && state.accountTab === mode) void findDirectory(phone, version);
    }, 500);
  }

  bindGlobalRelationships(root, state, handlers);
  host.addEventListener('click', (event) => {
    const node = event.target.closest('[data-found-professional]');
    if (!node || !host.contains(node)) return;
    const tenantId = node.dataset.foundProfessional;
    const result = remote.find((item) => String(item.tenantId) === tenantId);
    if (!result) return;
    const local = state.relationships?.find((item) => String(item.tenantId) === tenantId);
    if (local || result.connected) {
      state.accountSelectedContactTenantId = tenantId;
      void openGlobalContactDetail(root, state, handlers, local || result);
      return;
    }
    openFoundProfessional(root, state, handlers, result);
  });
  host.userContactSearchRefresh = update;
  search.addEventListener('input', () => {
    directoryResultPhone = '';
    directoryResult = null;
    update();
  });
  form.addEventListener('submit', (event) => { event.preventDefault(); update({ immediate: true }); });
  update();
}

function selectedGlobalRelationship(state) {
  const tenantId = String(state.accountSelectedContactTenantId || '');
  return (Array.isArray(state.relationships) ? state.relationships : [])
    .find((relationship) => String(relationship?.tenantId || '') === tenantId) || null;
}

async function loadGlobalContactDetail(state, relationship) {
  if (!relationship?.tenantId) return relationship;
  const detail = await getGlobalAccountContact(relationship.tenantId);
  const merged = { ...relationship, ...detail };
  const index = (Array.isArray(state.relationships) ? state.relationships : [])
    .findIndex((item) => String(item?.tenantId || '') === String(relationship.tenantId || ''));
  if (index >= 0) state.relationships.splice(index, 1, merged);
  return merged;
}

function money(value) {
  const number = Number(value || 0);
  return `${(Number.isFinite(number) ? number : 0).toLocaleString('ru-RU').replaceAll('\u00a0', ' ')} ₽`;
}

function formatDate(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}.${match[2]}.${match[1].slice(-2)}` : String(value || '');
}

function requestProcedures(request = {}) {
  return Array.isArray(request.procedures) ? request.procedures : [];
}

function requestPricing(request = {}) {
  const finance = request.finance && typeof request.finance === 'object' ? request.finance : {};
  return {
    subtotal: Math.max(0, Number(finance.serviceTotal || 0)),
    total: Math.max(0, Number(finance.planTotal || 0)),
  };
}

function requestPayment(request = {}) {
  const payment = request.payment && typeof request.payment === 'object' ? request.payment : {};
  return {
    state: String(payment.state || 'unpaid'),
    paid: Math.max(0, Number(payment.paid || 0)),
    due: Math.max(0, Number(payment.due || 0)),
  };
}

const ACTION_STATUS_LABELS = Object.freeze({
  booked: 'Записался',
  rescheduled: 'Перенёс',
  cancelled: 'Отменил',
});

function requestStatuses(request = {}) {
  return projectRecordStatuses(request, request.history, requestPayment(request));
}

function contactWorkplaceCard(relationship, workplace, { interactive = true } = {}) {
  const view = professionalContactCard(workplace?.card);
  return entityVisualCard({
    ...view,
    interactive,
    data: interactive ? `data-global-contact-workplace="${escapeHtml(String(workplace?.key || ''))}"` : '',
    aria: interactive ? `Открыть ${String(workplace?.name || 'пространство')}` : String(workplace?.name || 'Пространство'),
  });
}

function contactProgramCard(program = {}, { actionData = '', interactive = true } = {}) {
  const personal = String(program.type || '') === 'personal-account';
  const title = String(program.title || (personal ? 'Личный счёт' : 'Программа'));
  const view = professionalContactCard(program.card);
  return entityVisualCard({
    ...view,
    interactive,
    data: interactive ? actionData || (personal
      ? 'data-global-contact-personal-account'
      : `data-global-contact-deposit="${escapeHtml(String(program.depositId || ''))}"`) : '',
    aria: interactive ? `Открыть ${title}` : title,
  });
}

function programWorkplaceKeys(program = {}) {
  const direct = [program.workplaceKey, program.workplaceId, program.spaceKey, program.spaceId];
  const grouped = [program.workplaceKeys, program.workplaceIds, program.spaceKeys, program.spaceIds]
    .flatMap((value) => Array.isArray(value) ? value : []);
  return [...new Set([...direct, ...grouped].map((value) => String(value || '').trim()).filter(Boolean))];
}

// A deposit can exist without a renderable published card. Its financial
// record and details stay intact, but a client never sees a placeholder card.
function hasClientDepositCardContent(program = {}) {
  if (program?.type !== 'deposit') return true;
  const card = program.card;
  if (String(card?.photo ?? '').trim()) return true;
  if (!Array.isArray(card?.fields) || !Array.isArray(card?.appearance?.lines)) return false;
  const values = new Set(card.fields.filter((item) => String(item?.text ?? '').trim()).map((item) => item.value));
  return normalizeEntityCardAppearance(card.appearance).lines.some((row) =>
    Object.values(row.cells).some((cell) => values.has(cell.field)),
  );
}

function programBelongsToWorkplace(program, workplaceKey) {
  const key = String(workplaceKey || '').trim();
  return Boolean(key && programWorkplaceKeys(program).includes(key));
}

function contactProfessionalPrograms(programs = []) {
  return (Array.isArray(programs) ? programs : []).filter((program) => programWorkplaceKeys(program).length === 0 && hasClientDepositCardContent(program));
}

function contactWorkplacePrograms(programs = [], workplaceKey = '') {
  return (Array.isArray(programs) ? programs : []).filter((program) => programBelongsToWorkplace(program, workplaceKey) && hasClientDepositCardContent(program));
}

function requestTimestamp(request = {}) {
  const date = String(request?.date || '').slice(0, 10);
  if (!date) return Number.NaN;
  const from = String(request?.from || '00:00').slice(0, 5) || '00:00';
  const value = new Date(`${date}T${from}:00`).getTime();
  return Number.isFinite(value) ? value : Number.NaN;
}

function preferredHistoryIndex(records = []) {
  const now = Date.now();
  let upcomingIndex = -1;
  let upcomingTime = Number.POSITIVE_INFINITY;
  let previousIndex = -1;
  let previousTime = Number.NEGATIVE_INFINITY;

  records.forEach((request, index) => {
    if (requestStatuses(request).action === 'cancelled') return;
    const timestamp = requestTimestamp(request);
    if (!Number.isFinite(timestamp)) return;
    if (timestamp >= now && timestamp < upcomingTime) {
      upcomingTime = timestamp;
      upcomingIndex = index;
    } else if (timestamp < now && timestamp > previousTime) {
      previousTime = timestamp;
      previousIndex = index;
    }
  });

  if (upcomingIndex >= 0) return upcomingIndex;
  if (previousIndex >= 0) return previousIndex;
  return records.length ? 0 : -1;
}

// One adapter for the shared Record MiniCard: History and Q details differ
// only in data/actions, never in geometry or rendering.
function contactRecordMiniCard(workplace, request, {
  compactAction = null, interactive = false, data = '', aria = '',
  viewerIdentity = null,
} = {}) {
  const pricing = requestPricing(request);
  const statuses = requestStatuses(request);
  const services = requestProcedures(request).map((item) => {
    const storedText = String(item?.priceText || item?.costText || item?.displayPrice || '').trim();
    const sourcePrice = item?.cost ?? item?.price;
    const amount = sourcePrice && typeof sourcePrice === 'object'
      ? (sourcePrice.minimum ?? sourcePrice.amount ?? sourcePrice.from)
      : sourcePrice;
    const variable = item?.variable === true || (sourcePrice && typeof sourcePrice === 'object' && sourcePrice.variable === true);
    return {
      name: String(item?.name || item?.title || 'Услуга'),
      durationText: String(item?.durationText || ''),
      priceText: storedText || (amount != null && amount !== '' && Number.isFinite(Number(amount))
        ? `${variable ? 'от ' : ''}${money(amount)}` : ''),
    };
  });
  const finance = request?.finance && typeof request.finance === 'object' ? request.finance : {};
  const total = finance.planTotal != null ? pricing.total : pricing.subtotal;
  return recordMiniCard({
    confirmation: true,
    viewer: true,
    viewerIdentity,
    workplace: String(workplace?.name || 'Рабочее пространство'),
    status: statuses.action === 'booked' ? '' : (ACTION_STATUS_LABELS[statuses.action] || ''),
    date: formatDate(request?.date),
    from: String(request?.from || ''),
    procedures: services,
    duration: recordDurationLabel(request),
    discount: recordDiscountLabel(request),
    total: money(total),
    compactAction,
    interactive,
    data,
    aria,
  });
}

function contactHistoryMiniCard(workplace, request, index, { professionalName, canRepeat = false, current = false } = {}) {
  return contactRecordMiniCard(workplace, request, {
    viewerIdentity: professionalName,
    compactAction: canRepeat ? {
      label: '↻',
      data: `data-global-contact-repeat="${index}"`,
      aria: 'Повторить запись',
    } : null,
    interactive: true,
    data: `data-global-contact-history="${index}"${current ? ' data-v2-rail-current' : ''}`,
    aria: `Открыть запись ${formatDate(request.date)}`,
  });
}

function receiptAmount(value) {
  if (value == null || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

const historyReceiptMoment = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit',
});

function receiptMoment(value) {
  const date = new Date(value || '');
  return Number.isFinite(date.getTime()) ? historyReceiptMoment.format(date) : '';
}

function receiptProfessionalName(actor, state, tenantId) {
  const role = String(actor?.role || actor?.kind || actor?.type || '').toLowerCase();
  if (['self', 'account', 'user', 'client', 'customer', 'online', 'system', 'booking'].includes(role)) return '';
  const knownName = String(actor?.displayName || actor?.name || '').trim();
  if (knownName && !/^(?:admin|owner|администратор|специалист|сотрудник|самозапись|онлайн[- ]запись|[-–—])$/iu.test(knownName)) {
    return knownName;
  }
  const link = (state.relationships || []).find((relation) => String(relation.tenantId || '') === String(tenantId || ''));
  if (!link || !tenantId) return '';
  const profile = relationshipProfile(link);
  const sameProfile = actor?.profileId && String(actor.profileId) === String(profile.id || '');
  const sameAccount = (actor?.platformAccountId || actor?.accountId)
    && String(actor.platformAccountId || actor.accountId) === String(profile.platformAccountId || '');
  return sameProfile || sameAccount ? [profile.name, profile.surname].filter(Boolean).join(' ') : '';
}

function visitPlace(record, projection = null) {
  const workplace = record.workplace && typeof record.workplace === 'object' ? record.workplace : {};
  const name = String(record.workplaceName || record.workplaceTitle || workplace.name || projection?.name || '').trim();
  const city = String(record.workplaceCity || workplace.city || projection?.city || '').trim();
  const address = String(record.workplaceAddress || workplace.address || projection?.address || '').trim();
  return { name, address: [city === address ? '' : city, address].filter(Boolean).join(', ') };
}

async function loadVisitPlace(record) {
  const key = String(record.workplaceId || record.workplaceKey || '').trim();
  if (!record.tenantId || !key) return null;
  const context = await getContactRecordContext(record.tenantId, key);
  return context.workplaces.find((item) => item.key === key) || null;
}

function bookingProfessionalName(record, state) {
  const tenantId = String(record.tenantId || '').trim();
  const link = tenantId && (state.relationships || []).find((item) => String(item.tenantId || '') === tenantId);
  const profile = link ? relationshipProfile(link) : {};
  return String(record.professionalName || record.providerName || '').trim()
    || [profile.name, profile.surname].filter(Boolean).join(' ')
    || state.bookingProfessionalNames?.get(tenantId) || '';
}

function bookingCreationEvent(record) {
  const events = Array.isArray(record.history) ? record.history : [];
  return events.filter((event) => event?.type === 'created' && Number.isFinite(Date.parse(event?.at)))
    .sort((left, right) => Date.parse(left.at) - Date.parse(right.at))[0];
}

function journalReceiptProfileTenant(record, created) {
  const source = String(created?.source || record.source || '').trim().toLowerCase();
  if (source !== 'journal') return '';
  const saved = record.createdBy || {};
  const authored = created?.actor || {};
  const role = String(saved.role || saved.kind || saved.type || authored.role || authored.kind || authored.type || '').trim().toLowerCase();
  const profileId = String(saved.profileId || authored.profileId || '').trim();
  const accountId = String(saved.platformAccountId || saved.accountId || authored.platformAccountId || authored.accountId || '').trim();
  // Journal is owned by its linked Professional. Do not replace an explicitly
  // identified creator or label a client booking with the profile name.
  if (!['', 'profile', 'professional', 'owner'].includes(role) || accountId || (profileId && profileId !== 'profile')) return '';
  return String(record.tenantId || '').trim();
}

function journalReceiptProfileName(record, state, created) {
  const tenantId = journalReceiptProfileTenant(record, created);
  if (!tenantId) return '';
  const matches = (state.relationships || []).filter((link) => String(link?.tenantId || '').trim() === tenantId);
  if (matches.length !== 1) return '';
  const profile = relationshipProfile(matches[0]);
  return [profile.name, profile.surname].filter(Boolean).join(' ');
}

function historyReceiptCreator(record, state, created) {
  const actor = record.createdBy || {};
  const recordedActor = created?.actor || {};
  const actorRole = String(actor.role || actor.kind || actor.type || recordedActor.role || recordedActor.kind || recordedActor.type || '').trim().toLowerCase();
  const actorProfileId = String(actor.profileId || recordedActor.profileId || '').trim();
  const creatorId = String(actor.platformAccountId || actor.accountId || recordedActor.platformAccountId || recordedActor.accountId || '').trim();
  const self = ['self', 'account', 'user', 'client', 'customer', 'online', 'booking'].includes(actorRole)
    || (!actorRole && !actorProfileId && Boolean(creatorId && creatorId === String(state.account?.id || '')));
  const historicalName = String(record.historicalCreatorName || '').trim();
  return self ? '' : receiptProfessionalName(actor, state, record.tenantId)
    || receiptProfessionalName(recordedActor, state, record.tenantId)
    || receiptProfessionalName({ displayName: historicalName, type: actorRole }, state, record.tenantId)
    || journalReceiptProfileName(record, state, created);
}

function historyReceiptContent(record, state, { showVenue = false, venue = null } = {}) {
  const events = Array.isArray(record.history) ? record.history : [];
  const created = bookingCreationEvent(record);
  const createdAt = created?.at || record.createdAt;
  const historicalCreation = record.historicalCreatedDate
    ? [formatDate(record.historicalCreatedDate), record.historicalCreatedTime].filter(Boolean).join(' ')
    : '';
  const createdLabel = historicalCreation || receiptMoment(createdAt);
  const creator = historyReceiptCreator(record, state, created);
  const removedBy = record.deleted ? receiptProfessionalName(record.deletedBy, state, record.tenantId) : '';
  const removedAt = record.deleted ? receiptMoment(record.deletedAt) : '';
  const statuses = requestStatuses(record);
  const cancelled = ['cancelled', 'canceled'].includes(String(record.status || '').toLowerCase());
  const now = Date.now();
  const booking = overviewBookingRows([record])[0];
  const expectedVisit = Boolean(booking && activeOverviewBooking(booking, now));
  const recordStatus = bookingVisitStatus(record, !expectedVisit, statuses).label;
  const payment = record.payment || {};
  const paid = receiptAmount(payment.paid);
  const due = receiptAmount(payment.due);
  const total = receiptAmount(record.finance?.planTotal);
  const paymentState = String(payment.state || '').toLowerCase();
  // A receipt labels an existing unpaid balance; it does not create debt or change attendance.
  const visitEnded = record.completed === true || (booking && booking.ends <= now);
  const debt = due > 0.009 && visitEnded && !record.deleted
    && !cancelled && statuses.action !== 'cancelled'
    && record.attendance !== 'no-show' && statuses.visit !== 'no-show';
  const arrival = String(record.from || '');
  const visit = [formatDate(record.date), arrival].filter(Boolean).join(' – ');
  const place = visitPlace(record, venue);
  const row = (label, value, extra = [], tone = '') => `<div class="record-confirmation-notice__row ${tone}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}${extra.filter(Boolean).map((part) => `<br><span>${escapeHtml(part)}</span>`).join('')}</strong></div>`;
  const changes = events.filter((event) => ['rescheduled', 'cancelled'].includes(event?.type) && Number.isFinite(Date.parse(event?.at)));
  if ((cancelled || statuses.action === 'cancelled') && !changes.some((event) => event.type === 'cancelled')
      && Number.isFinite(Date.parse(record.cancelledAt))) {
    changes.push({ type: 'cancelled', at: record.cancelledAt });
  }
  const changeRows = changes.sort((left, right) => Date.parse(left.at) - Date.parse(right.at))
    .map((event) => row(event.type === 'rescheduled' ? 'Перенос записи' : 'Отмена записи', receiptMoment(event.at))).join('');
  const serviceRows = [...requestProcedures(record), ...(Array.isArray(record.products) ? record.products : [])]
    .map((item) => {
      const title = String(item?.name || item?.title || '').trim();
      const price = item?.cost ?? item?.price;
      const amount = receiptAmount(typeof price === 'object' && price !== null ? price.minimum ?? price.amount ?? price.from : price);
      const text = String(item?.priceText || item?.costText || item?.displayPrice || '').trim();
      if (!title) return '';
      const priceLabel = text || (amount == null ? '' : money(amount));
      return `<div class="history-receipt__service">
        <span class="history-receipt__service-name" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
        ${priceLabel ? `<strong class="history-receipt__service-price">${escapeHtml(priceLabel)}</strong>` : ''}
      </div>`;
    }).join('');
  const paymentStatus = paymentState === 'paid' || (paid > 0.009 && due === 0) ? 'Оплачено'
    : debt ? 'Задолженность'
    : ['unpaid', 'partial', 'due', 'debt'].includes(paymentState) || due > 0.009 ? 'Не оплачено'
    : '—';
  return `<section class="record-confirmation-notice">
    <h2 class="record-confirmation-notice__headline">Запись</h2>
    ${row('Запись создана', creator || createdLabel || '—', creator ? [createdLabel] : [])}
    ${row('Время визита', visit || '—')}
    ${showVenue ? `<div class="overview-receipt__place">
      <div class="record-confirmation-notice__row"><span>Место визита</span><strong class="overview-receipt__place-name history-receipt__service-name" title="${escapeHtml(place.name)}">${escapeHtml(place.name || (place.address ? '' : '—'))}</strong></div>
      ${place.address ? `<div class="overview-receipt__place-address history-receipt__service-name" title="${escapeHtml(place.address)}">${escapeHtml(place.address)}</div>` : ''}
    </div>` : ''}
    ${recordStatus ? row(record.deleted ? 'Статус записи' : 'Статус визита', recordStatus, record.deleted ? [removedBy, removedAt || '—'] : []) : ''}
    ${changeRows}
    ${serviceRows ? `<div class="record-confirmation-notice__procedures">${serviceRows}</div>` : ''}
    ${total == null ? '' : row('Итого', money(total))}
    ${row('Статус оплаты', paymentStatus)}
    ${paid > 0.009 ? row(visitEnded ? 'Оплата' : 'Внесено', money(paid), [], 'finance-amount--credit') : ''}
    ${due > 0.009 ? row(debt ? 'Задолженность' : 'К оплате', money(due), [], debt ? 'finance-amount--debit' : '') : ''}
  </section>`;
}

async function openHistoryReceiptS(record, state, { overview = false, venue = null } = {}) {
  const session = accountSession();
  const showVenue = overview || Boolean(venue);
  const id = String(record.id || record.sourceId || record.recordId || '');
  const tenantId = String(record.tenantId || '');
  const verify = !record.deleted && Boolean(tenantId && id);
  const layer = mountModal(document.body, modal(
    `<div data-history-receipt${verify ? ' aria-busy="true"' : ''}>${verify ? '<div class="muted" role="status">Загрузка…</div>' : historyReceiptContent(record, state, { showVenue, venue })}</div>`,
    { variant: 's', surface: 'app', title: 'Запись' },
  ));
  const host = layer?.querySelector('[data-history-receipt]');
  const alive = () => { try { assertAccountSession(session); return Boolean(host?.isConnected); } catch { return false; } };
  let activeRecord = verify ? null : record;
  let activeVenue = venue;
  const refresh = () => {
    if (alive() && activeRecord) {
      host.removeAttribute('aria-busy');
      host.innerHTML = historyReceiptContent(activeRecord, state, { showVenue, venue: activeVenue });
    }
  };
  const enrich = () => {
    if (!activeRecord || !alive()) return;
    const initialCreation = bookingCreationEvent(activeRecord);
    if (journalReceiptProfileTenant(activeRecord, initialCreation) && !historyReceiptCreator(activeRecord, state, initialCreation)) {
      void refreshRelationships(state).then(refresh).catch(() => {});
    }
    if (showVenue && !visitPlace(activeRecord, activeVenue).address) {
      void loadVisitPlace(activeRecord).then(place => {
        if (alive() && place) { activeVenue = place; refresh(); }
      }).catch(() => {});
    }
  };
  if (!host) return layer;
  if (!verify) { enrich(); return layer; }
  try {
    try {
      const detail = await getGlobalContactRecord(tenantId, id);
      if (!alive()) return layer;
      activeRecord = { ...detail, tenantId };
    } catch (detailError) {
      // The completed-only detail route can legitimately reject a future
      // visit. Verify its exact identity in a fresh authorized global read.
      const rows = await getGlobalAccountRecords();
      if (!alive()) return layer;
      state.accountRecords = rows;
      state.accountRecordsLoaded = true;
      document.querySelector('[data-account-journal-root]')?.userJournalRefresh?.();
      document.querySelector('[data-user-overview-bookings]')?.userOverviewRefresh?.();
      activeRecord = rows.find(item => String(item.tenantId || '') === tenantId &&
        String(item.id || item.sourceId || item.recordId || '') === id && item.deleted !== true) || null;
      if (!activeRecord) throw new Error('Запись недоступна.');
    }
    refresh();
    enrich();
  } catch (error) {
    if (alive()) {
      host.removeAttribute('aria-busy');
      host.innerHTML = emptyState('Запись недоступна', 'Не удалось подтвердить актуальные данные записи. Откройте раздел повторно.');
    }
  }
  return layer;
}

async function openGlobalContactWorkplaceQ(relationship, workplace, state, handlers) {
  const tenantId = String(relationship?.tenantId || '');
  const workplaceKey = String(workplace?.key || '');
  if (!tenantId || !workplaceKey) return null;
  const scopedPrograms = contactWorkplacePrograms(relationship?.programs, workplaceKey);
  const programRail = scopedPrograms.length
    ? v2Section('Программы', entityCardRail(scopedPrograms.map(contactProgramCard)))
    : '';
  const layer = mountModal(document.body, modal(
    `<div data-contact-workplace-q>${v2Section('История', '<div data-workplace-history aria-busy="true"><div class="muted" role="status">Загрузка…</div></div>')}${programRail}</div>`,
    { variant: 'q', title: String(workplace?.name || 'Пространство'), className: 'modal--contact-title-row' },
  ));
  const host = layer?.querySelector('[data-contact-workplace-q]');
  if (!host) return null;
  const historyHost = host.querySelector('[data-workplace-history]');
  const session = accountSession();
  const alive = () => { try { assertAccountSession(session); return host.isConnected; } catch { return false; } };
  const profile = relationshipProfile(relationship);
  const professionalName = [profile.name, profile.surname].filter(Boolean).join(' ');
  let records = [];
  let unfiltered = [];
  let hidden = null;
  let canRecord = false;
  let loaded = false;
  let markup = '';
  let historyError = '';
  const drawHistory = (rows, complete = false) => {
    if (!alive()) return;
    if (complete) { loaded = true; historyHost.removeAttribute('aria-busy'); }
    unfiltered = Array.isArray(rows) ? rows : [];
    records = hidden === null ? [] : unfiltered.filter(record => !hidden.some(item => String(item.tenantId || '') === tenantId && String(item.recordId || '') === String(record.id || record.recordId || record.sourceId || '')));
    if (hidden === null && !historyError) return;
    if (!records.length && !loaded) return;
    const currentIndex = preferredHistoryIndex(records);
    const cards = records.length
      ? miniCardRail(records.map((record, index) => contactHistoryMiniCard(workplace, record, index, {
        professionalName, canRepeat: canRecord, current: index === currentIndex,
      })), { affordanceMinItems: 3 })
      : '';
    const next = historyError
      ? (cards ? `<p class="muted" role="status">${escapeHtml(historyError)}</p>${cards}` : emptyState('История не открылась', historyError))
      : cards || emptyState('История пока пустая', 'Обслуживание в этом пространстве появится здесь.');
    if (markup === next) return;
    const offset = historyHost.querySelector('[data-v2-horizontal-rail]')?.scrollLeft;
    markup = next;
    historyHost.innerHTML = next;
    syncV2HorizontalAffordances(historyHost);
    const rail = historyHost.querySelector('[data-v2-horizontal-rail]');
    if (rail && offset != null) rail.scrollLeft = offset;
  };
  const open = (node) => {
    const request = records[Number(node.dataset.globalContactHistory)];
    if (request && alive()) void openHistoryReceiptS({ ...request, tenantId, workplaceKey }, state, { venue: workplace });
  };
  historyHost.addEventListener('click', (event) => {
    const repeat = event.target.closest('[data-global-contact-repeat]');
    if (repeat) {
      event.stopPropagation();
      const record = records[Number(repeat.dataset.globalContactRepeat)];
      if (record && canRecord && alive()) {
        layer.v2Close?.();
        handlers?.onStartRecord?.(tenantId, { workplaceKey, repeatRequest: record });
      }
      return;
    }
    const card = event.target.closest('[data-global-contact-history]');
    if (card) open(card);
  });
  historyHost.addEventListener('keydown', (event) => {
    if (!event.target.matches('[data-global-contact-history]') || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    open(event.target);
  });
  host.querySelector('[data-global-contact-personal-account]')?.addEventListener('click', () => {
    void openGlobalContactPersonalAccountQ(relationship, scopedPrograms.find(program => program.type === 'personal-account'));
  });
  host.querySelectorAll('[data-global-contact-deposit]').forEach((node) => node.addEventListener('click', () => {
    const program = scopedPrograms.find((item) => String(item?.depositId || '') === String(node.dataset.globalContactDeposit || ''));
    if (program) void openGlobalContactDepositQ(relationship, program);
  }));
  void getContactRecordAllowed(tenantId).then((allowed) => {
    if (!alive() || allowed !== true) return;
    canRecord = true;
    const actions = setSurfaceHeaderActions(layer, button('Записаться', {
      className: 'ui-button--header-action', data: 'data-contact-workplace-record',
    }));
    actions?.querySelector('[data-contact-workplace-record]')?.addEventListener('click', () => {
      layer.v2Close?.();
      handlers?.onStartRecord?.(tenantId, { workplaceKey });
    });
    drawHistory(unfiltered);
  });
  const hiddenReady = loadJournalHiddenRecords().then(items => {
    if (!alive()) return;
    hidden = items;
    drawHistory(unfiltered, loaded);
  }).catch(() => {
    if (!alive()) return;
    historyError = 'Не удалось проверить скрытые записи. Откройте раздел повторно.';
    drawHistory(unfiltered, true);
  });
  try {
    const rows = await getGlobalContactWorkplaceHistory(tenantId, workplaceKey, null, {
      onScopedHistory: drawHistory,
      onAccountRecords: accountRows => {
        if (!alive()) return;
        state.accountRecords = accountRows;
        state.accountRecordsLoaded = true;
      },
    });
    await hiddenReady;
    drawHistory(rows, true);
  } catch (error) {
    await hiddenReady;
    if (alive() && hidden !== null) {
      historyError = accountErrorMessage(error, 'Не удалось загрузить историю пространства').replace(/[.!?]+$/, '') + '. Откройте раздел повторно.';
      drawHistory(unfiltered, true);
    }
  }
  return layer;
}

const FINANCE_HISTORY_LABELS = {
  deposit: {
    'deposit-funding': 'Внесение', 'deposit-benefit': 'Выгода',
    'deposit-benefit-reversal': 'Отмена выгоды', 'deposit-withdrawal': 'Возврат',
    payment: 'Списание', refund: 'Возврат', 'deposit-import-spend': 'Списание',
  },
  personal: { funding: 'Пополнение', withdrawal: 'Возврат денег', payment: 'Оплата', refund: 'Возврат оплаты', 'payment-refund': 'Возврат оплаты' },
};

function financeMovementLabel(kind, movement) {
  return FINANCE_HISTORY_LABELS[kind][movement.kind] || 'Операция';
}

function financeMovementAmount(movement) {
  return (String(movement.direction || '').toUpperCase() === 'IN' ? '+' : '−') + money(movement.amount);
}

function financeMovementTone(movement) {
  if (['deposit-benefit', 'deposit-benefit-reversal'].includes(movement.kind)) return 'finance-amount--benefit';
  return String(movement.direction || '').toUpperCase() === 'IN' ? 'finance-amount--credit' : 'finance-amount--debit';
}

function financePaymentMethod(movement) {
  if (movement.paymentMethod === 'cash') return 'Наличными';
  if (movement.paymentMethod === 'cashless') return 'Безналичный расчёт';
  if (movement.paymentMethod === 'transfer') return 'Перевод';
  return '';
}

function openFinanceReceipt(title, rows) {
  const values = rows.map(({ label, value, tone = '' }) =>
    `<div class="record-confirmation-notice__row ${tone}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
  return mountModal(document.body, modal(
    `<section class="record-confirmation-notice" data-contact-finance-receipt><h2 class="record-confirmation-notice__headline">${escapeHtml(title)}</h2>${values}</section>`,
    { variant: 's', surface: 'app', title },
  ));
}

function financeHistoryMarkup(kind, movements) {
  if (!movements.length) return emptyState('Истории пока нет', kind === 'deposit'
    ? 'Движения депозита появятся здесь.' : 'Движения появятся после использования Личного счёта.');
  const cards = movements.map((movement, index) => {
    const title = financeMovementLabel(kind, movement);
    const subtitle = shortDateTime(movement.occurredAt, '—');
    const value = financeMovementAmount(movement);
    const data = `data-contact-finance-movement="${index}"`;
    const aria = `Открыть ${title.toLowerCase()}`;
    const className = financeMovementTone(movement);
    return kind === 'deposit'
      ? v2ListEntry({ title, subtitle, rightTop: value, rightBottom: movement.origin === 'excel_import' ? 'Excel' : '', interactive: true, data, aria, className })
      : miniCard({ title, subtitle, value, rows: movement.balanceAfter == null ? [] : [{ label: 'Остаток', value: money(movement.balanceAfter) }], interactive: true, data, aria, className });
  });
  return kind === 'deposit' ? v2ListEntries(cards) : miniCardRail(cards);
}

function bindFinanceViewer(host, kind, movements, title, summary) {
  host.querySelector('[data-contact-finance-summary]')?.addEventListener('click', () => openFinanceReceipt(title, summary));
  host.querySelectorAll('[data-contact-finance-movement]').forEach(node => node.addEventListener('click', () => {
    const movement = movements[Number(node.dataset.contactFinanceMovement)];
    if (!movement) return;
    const method = financePaymentMethod(movement);
    // Account movements are posted ledger entries; only incoming funding and payments
    // represent a paid operation. Refunds and benefits have their own operation titles.
    const isPayment = ['funding', 'deposit-funding', 'payment'].includes(movement.kind);
    const posted = movement.status === 'completed' || (kind === 'personal' && !movement.status);
    const paymentStatus = !isPayment ? '' : posted ? 'Оплачено'
      : movement.status === 'pending' ? 'Не оплачено' : '';
    const rows = [
      { label: 'Дата', value: shortDateTime(movement.occurredAt, '—') },
      { label: 'Сумма', value: financeMovementAmount(movement), tone: financeMovementTone(movement) },
      ...(paymentStatus ? [{ label: 'Статус оплаты', value: paymentStatus }] : []),
      ...(method ? [{ label: 'Способ оплаты', value: method }] : []),
      ...(movement.paymentMethod === 'transfer' && movement.paymentDestination
        ? [{ label: 'Куда перевели', value: String(movement.paymentDestination) }] : []),
      ...(movement.origin === 'excel_import' ? [{ label: 'Источник', value: 'Импорт Excel' }] : []),
      ...(movement.balanceAfter == null ? [] : [{ label: 'Остаток', value: money(movement.balanceAfter) }]),
      ...(Number(movement.dueToFund) > 0.009 ? [{ label: 'Задолженность', value: money(movement.dueToFund), tone: 'finance-amount--debit' }] : []),
      ...(!movement.recordedAt ? [] : [{ label: 'Дата формирования', value: shortDateTime(movement.recordedAt, '—') }]),
    ];
    openFinanceReceipt(financeMovementLabel(kind, movement), rows);
  }));
}

function currentVisibleProgram(relationship, expected) {
  const personal = expected?.type === 'personal-account';
  const id = String(expected?.depositId || '').trim();
  const programs = Array.isArray(relationship?.programs) ? relationship.programs : [];
  const found = programs.filter(program => personal ? program?.type === 'personal-account'
    : program?.type === 'deposit' && id && String(program.depositId || '').trim() === id);
  if (found.length !== 1 || !hasClientDepositCardContent(found[0])) throw new Error('Программа больше недоступна.');
  return found[0];
}

async function loadVisibleFinanceProgram(tenantId, program, loadLedger, onVerified) {
  const session = accountSession();
  const ledger = Promise.resolve().then(loadLedger).then(value => ({ value }), error => ({ error }));
  const detail = await getGlobalAccountContact(tenantId);
  assertAccountSession(session);
  const current = currentVisibleProgram(detail, program);
  onVerified?.(current);
  const result = await ledger;
  assertAccountSession(session);
  if (result.error) throw result.error;
  return { program: current, ledger: result.value };
}

async function openGlobalContactPersonalAccountQ(relationship, program) {
  const tenantId = String(relationship?.tenantId || '');
  if (!tenantId || !program) return null;
  const title = 'Личный счёт';
  const layer = mountModal(document.body, modal(`<div data-contact-personal-account-q aria-busy="true">${page([
    v2Section('История', '<div class="muted" role="status">Загрузка…</div>'),
  ])}</div>`, {
    variant: 'q', title, className: 'modal--contact-title-row',
  }));
  const host = layer?.querySelector('[data-contact-personal-account-q]');
  try {
    const { program: currentProgram, ledger: account } = await loadVisibleFinanceProgram(tenantId, program, () => getGlobalContactPersonalAccount(tenantId), current => {
      if (host?.isConnected) host.innerHTML = page([
        contactProgramCard(current, { interactive: false }),
        v2Section('История', '<div class="muted" role="status">Загрузка…</div>'),
      ]);
    });
    if (!host?.isConnected) return layer;
    host.removeAttribute('aria-busy');
    const movements = Array.isArray(account?.movements) ? account.movements : [];
    const debts = (Array.isArray(account?.debts) ? account.debts : [])
      .filter(debt => String(debt?.status || '') !== 'closed' && Number(debt?.outstandingAmount || 0) > 0.009);
    host.innerHTML = page([
      contactProgramCard(currentProgram, { actionData: 'data-contact-finance-summary' }),
      debts.length ? v2Section('Задолженности', v2ListEntries(debts.map((debt, index) => v2ListEntry({
        title: 'Задолженность', subtitle: shortDateTime(debt.occurredAt, '—'),
        rightTop: money(debt.outstandingAmount), interactive: true, className: 'finance-amount--debit',
        data: `data-contact-finance-debt="${index}"`, aria: 'Открыть задолженность',
      })))) : '',
      v2Section('История', financeHistoryMarkup('personal', movements)),
    ]);
    host.querySelectorAll('[data-contact-finance-debt]').forEach(node => node.addEventListener('click', () => {
      const debt = debts[Number(node.dataset.contactFinanceDebt)];
      if (!debt) return;
      openFinanceReceipt('Задолженность', [
        ...(debt.occurredAt ? [{ label: 'Дата', value: shortDateTime(debt.occurredAt, '—') }] : []),
        { label: 'Статус оплаты', value: 'Не оплачено' },
        { label: 'Задолженность', value: money(debt.outstandingAmount), tone: 'finance-amount--debit' },
      ]);
    }));
    bindFinanceViewer(host, 'personal', movements, title, [
      { label: 'Денежный остаток', value: money(account?.balance) },
      { label: 'Лимит оплаты', value: Number(account?.spendLimitPercent ?? 100) >= 100 ? 'Без ограничений' : `До ${Number(account?.spendLimitPercent || 0)}%` },
      { label: 'Долг за обслуживание', value: money(account?.debtTotal) },
    ]);
  } catch (error) {
    if (host?.isConnected) {
      host.removeAttribute('aria-busy');
      host.innerHTML = emptyState('Личный счёт не открыт', accountErrorMessage(error, 'Не удалось открыть Личный счёт'));
    }
  }
  return layer;
}

function depositStatus(status = '') {
  if (status === 'pending') return 'Ожидает оплаты';
  if (status === 'expired' || status === 'inactive') return 'Неактивен';
  if (status === 'closed') return 'Закрыт';
  if (status === 'active') return 'Активен';
  return 'Состояние не определено';
}

// Render the original program terms once, including for expired deposits.
function contactDepositDetails(deposit = {}, fallbackTitle = 'Депозит') {
  const terms = deposit?.terms && typeof deposit.terms === 'object' ? deposit.terms : {};
  const benefitMode = String(deposit?.benefitMode || terms.benefitType || '').trim();
  const nominal = Number(terms.amount);
  const hasNominal = Number.isFinite(nominal) && nominal > 0;
  const funded = Number(deposit?.fundedAmount);
  const fixed = hasNominal && String(terms.amountMode || 'fixed').trim() === 'fixed';
  // Mirror the published card's nominal minus funded amount, never the spendable balance
  // or the historical liability recorded on an individual payment.
  const unfunded = fixed && deposit?.fundedAmount != null && Number.isFinite(funded)
    ? Math.max(0, Math.round((nominal - Math.max(0, funded)) * 100) / 100) : null;
  const fullyFunded = unfunded === 0;
  const due = ['active', 'expired', 'inactive'].includes(deposit?.status) ? unfunded : null;
  const benefitValue = Number(terms.benefitValue || 0);
  const storedBenefit = String(terms.benefit || '').trim();
  const benefitText = storedBenefit || (
    benefitMode === 'discount' && benefitValue > 0 ? `На обслуживание ${benefitValue}%`
      : benefitMode === 'accrual' && benefitValue > 0 ? `Начисление ${benefitValue}%`
        : 'Без дополнительной выгоды'
  );
  // Use the same spending entries as the published deposit card: service spending
  // and imported spending, net of any incoming corrections of those entries.
  const spent = Array.isArray(deposit.history) ? Math.max(0, deposit.history.reduce((total, entry) => {
    const amount = Number(entry?.amount);
    if (!['payment', 'deposit-import-spend'].includes(entry?.kind) || !Number.isFinite(amount) || amount <= 0) return total;
    const direction = String(entry?.direction || '').trim().toUpperCase();
    const cents = Math.round(amount * 100);
    return direction === 'OUT' ? total + cents : direction === 'IN' ? total - cents : total;
  }, 0)) / 100 : null;
  const termText = String(terms.termRule || 'Бессрочно')
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, year, month, day) => `${day}.${month}.${year.slice(-2)}`);
  const description = String(terms.description || '').trim();
  // The existing payment projection includes completed discounts attributable to
  // this specific deposit (net of refunds), even without a debit or balance.
  const actualBenefit = deposit.conditionalBenefit;
  return [
    { label: 'Депозит', value: String(deposit?.programName || fallbackTitle) },
    ...(hasNominal ? [{ label: 'Номинал', value: money(nominal) }] : []),
    { label: 'Условия выгоды', value: benefitText },
    { label: 'Срок действия', value: termText },
    { label: 'Состояние', value: depositStatus(String(deposit?.status || '')) },
    ...(deposit?.fundedAt ? [{ label: 'Дата оформления', value: shortDateTime(deposit.fundedAt, '—') }] : []),
    ...(fullyFunded ? [] : [{ label: 'Внесено', value: money(deposit?.fundedAmount), tone: 'finance-amount--credit' }]),
    ...(due > 0 ? [{ label: 'Задолженность', value: money(due), tone: 'finance-amount--debit' }] : []),
    { label: 'Остаток', value: money(deposit?.balance), tone: fullyFunded ? 'finance-amount--credit' : '' },
    ...(spent == null ? [] : [{ label: 'Списано', value: money(spent), tone: 'finance-amount--debit' }]),
    ...(deposit?.status === 'pending' ? [{ label: 'Статус оплаты', value: 'Не оплачено' }] : []),
    ...(description ? [{ label: 'Условия программы', value: description }] : []),
    ...(benefitMode === 'discount' && actualBenefit != null && Number.isFinite(Number(actualBenefit))
      ? [{ label: 'Реальная выгода', value: money(actualBenefit), tone: 'finance-amount--benefit' }] : []),
  ];
}

async function openGlobalContactDepositQ(relationship, program) {
  const tenantId = String(relationship?.tenantId || '');
  const depositId = String(program?.depositId || '');
  if (!tenantId || !depositId) return null;
  const title = 'Депозит';
  const layer = mountModal(document.body, modal(`<div data-contact-deposit-q aria-busy="true">${page([
    v2Section('История', '<div class="muted" role="status">Загрузка…</div>'),
  ])}</div>`, {
    variant: 'q', title, className: 'modal--contact-title-row',
  }));
  const host = layer?.querySelector('[data-contact-deposit-q]');
  try {
    const { program: currentProgram, ledger: deposit } = await loadVisibleFinanceProgram(tenantId, program, () => getGlobalContactDeposit(tenantId, depositId), current => {
      if (host?.isConnected) host.innerHTML = page([
        contactProgramCard(current, { interactive: false }),
        v2Section('История', '<div class="muted" role="status">Загрузка…</div>'),
      ]);
    });
    if (!host?.isConnected) return layer;
    host.removeAttribute('aria-busy');
    const movements = (Array.isArray(deposit.history) ? deposit.history : []).slice()
      .sort((a, b) => String(b?.occurredAt || '').localeCompare(String(a?.occurredAt || '')));
    host.innerHTML = page([
      contactProgramCard(currentProgram, { actionData: 'data-contact-finance-summary' }),
      v2Section('История', financeHistoryMarkup('deposit', movements)),
    ]);
    bindFinanceViewer(host, 'deposit', movements, 'Оформление депозита', contactDepositDetails(deposit, currentProgram.title));
  } catch (error) {
    if (host?.isConnected) {
      host.removeAttribute('aria-busy');
      host.innerHTML = emptyState('Депозит не открыт', accountErrorMessage(error, 'Не удалось открыть депозит'));
    }
  }
  return layer;
}

function confirmDeleteGlobalContact(state, handlers, relationship) {
  const tenantId = String(relationship?.tenantId || '');
  const title = relationshipTitle(relationship);
  if (!tenantId) return;
  const layer = mountModal(document.body, modal(`<div class="modal-title"><h2>Удалить профиль из контактов?</h2><p>${escapeHtml(title)} будет убран из Контактов. Все действующие согласия будут отозваны.</p></div><div class="form-error" data-contact-delete-error></div><div class="modal-actions">${button('Удалить', { variant: 'danger', data: 'data-confirm-delete-contact' })}${button('Отмена', { variant: 'secondary', data: 'data-cancel-delete-contact' })}</div>`, { variant: 'x', title: 'Удалить профиль из контактов' }));
  layer?.querySelector('[data-cancel-delete-contact]')?.addEventListener('click', () => layer.v2Close?.());
  layer?.querySelector('[data-confirm-delete-contact]')?.addEventListener('click', async (event) => {
    event.currentTarget.disabled = true;
    try {
      await deleteGlobalAccountRelationship(tenantId);
      state.relationships = (Array.isArray(state.relationships) ? state.relationships : [])
        .filter((item) => String(item?.tenantId || '') !== tenantId);
      state.accountSelectedContactTenantId = '';
      state.accountTab = 'contacts';
        layer.v2Close?.();
      await handlers.render?.();
    } catch (error) {
      event.currentTarget.disabled = false;
      const errorNode = layer.querySelector('[data-contact-delete-error]');
      if (errorNode) errorNode.textContent = accountErrorMessage(error, 'Не удалось удалить контакт');
    }
  });
}

async function openGlobalContactDetail(root, state, handlers, found = null) {
  let relationship = found || selectedGlobalRelationship(state);
  const tenantId = String(relationship?.tenantId || '').trim();
  if (!tenantId) {
    state.accountTab = 'contacts';
    state.accountSelectedContactTenantId = '';
    return renderGlobalContacts(root, state, handlers);
  }
  state.accountTab = 'contact-detail';
  state.accountSelectedContactTenantId = tenantId;

  renderHShell(root, state, handlers, {
    title: relationshipTitle(relationship),
    showBack: false,
    identityPhoto: relationshipHeaderPhoto(relationship),
    tools: accountControl('chat', 'Чат с профессионалом', 'data-contact-chat'),
    headerActions: `<div class="user-overview-actions user-contact-profile-actions" data-v2-q-cover-row>
      <span data-global-contact-record-slot hidden>${button('Записаться', {
        className: 'ui-button--header-action', data: 'data-global-contact-record',
      })}</span>
      ${accountMenu('more', 'Настройки контакта', [
        accountOption('contact-notifications', 'Уведомления', { icon: 'bell' }),
        accountOption('contact-documents', 'Документы', { icon: 'documents' }),
        accountOption('contact-delete', 'Удалить профиль', { icon: 'trash', danger: true }),
      ].join(''))}
    </div>`,
    body: '<div class="user-contact-profile-content" data-contact-detail-content aria-busy="true"><div class="muted" role="status">Загрузка…</div></div>',
    menuActions: {
      'contact-notifications': () => openContactNotifications(relationship),
      'contact-documents': () => openContactConsentX(state, handlers, relationship, root.querySelector('[data-user-h-shell]')),
      'contact-delete': () => confirmDeleteGlobalContact(state, handlers, relationship),
    },
  });
  const screen = root.querySelector('[data-user-h-shell]');
  const host = screen.querySelector('[data-contact-detail-content]');
  screen.querySelector('[data-global-contact-record]').addEventListener('click', () => handlers.onStartRecord?.(tenantId));

  screen.querySelector('[data-contact-chat]').addEventListener('click', () => {
    delete state.accountChatSupport;
    state.accountChatContact = relationship;
    state.accountChatConversation = null;
    state.accountChatReturn = 'contact-detail';
    state.accountTab = 'chat-thread';
    void handlers.render();
  });

  const recordAllowed = getContactRecordAllowed(tenantId);
  try {
    relationship = await loadGlobalContactDetail(state, relationship);
  } catch (error) {
    if (!screen.isConnected) return screen;
    host.removeAttribute('aria-busy');
    host.innerHTML = emptyState('Контакт не открыт', accountErrorMessage(error, 'Не удалось загрузить данные контакта'));
    return screen;
  }
  if (!screen.isConnected) return screen;

  const identity = screen.querySelector('.user-h-identity');
  const title = identity.querySelector('h1');
  title.textContent = relationshipTitle(relationship);
  identity.querySelector('.user-chat-avatar')?.remove();
  title.insertAdjacentHTML('beforebegin', identityAvatarMarkup(relationshipHeaderPhoto(relationship)));
  const workplaces = Array.isArray(relationship?.workplaces) ? relationship.workplaces : [];
  const programs = contactProfessionalPrograms(relationship?.programs);
  const workplaceRail = workplaces.length
    ? v2Section('Пространства', entityCardRail(workplaces.map((workplace) => contactWorkplaceCard(relationship, workplace))))
    : '';
  const programRail = programs.length
    ? v2Section('Программы', entityCardRail(programs.map(contactProgramCard)))
    : '';
  host.removeAttribute('aria-busy');
  host.innerHTML = [workplaceRail, programRail].filter(Boolean).join('')
    || emptyState('Пока пусто', 'Данные взаимодействия появятся здесь.');
  syncV2HorizontalAffordances(host);

  host.querySelectorAll('[data-global-contact-workplace]').forEach((node) => node.addEventListener('click', () => {
    const workplace = workplaces.find((item) => String(item?.key || '') === String(node.dataset.globalContactWorkplace || ''));
    if (workplace) void openGlobalContactWorkplaceQ(relationship, workplace, state, handlers);
  }));
  host.querySelector('[data-global-contact-personal-account]')?.addEventListener('click', () => {
    void openGlobalContactPersonalAccountQ(relationship, programs.find(program => program.type === 'personal-account'));
  });
  host.querySelectorAll('[data-global-contact-deposit]').forEach((node) => node.addEventListener('click', () => {
    const program = programs.find((item) => String(item?.depositId || '') === String(node.dataset.globalContactDeposit || ''));
    if (program) void openGlobalContactDepositQ(relationship, program);
  }));

  void recordAllowed.then((allowed) => {
    if (screen.isConnected) setContactBookingAvailability(screen, allowed === true);
  });
  return screen;
}

export async function renderGlobalAccount(root, state, callbacks = {}) {
  state.globalAccount = true;
  state.accountTab ||= 'home';
  void refreshChatUnread();
  disposeGlobalAccountJournal(root);
  root.accountOverviewDispose?.();
  root.accountOverviewDispose = null;
  root.accountChatDispose?.();
  root.accountChatDispose = null;

  const handlers = {
    render: () => renderGlobalAccount(root, state, callbacks),
    onStartRecord: callbacks.onStartRecord,
    onLogout: callbacks.onLogout,
    onContacts: callbacks.onContacts,
    onRecords: callbacks.onRecords,
  };

  if (state.accountTab === 'profile-settings' || state.accountTab === 'profile') {
    const settings = state.accountTab === 'profile-settings';
    state.accountTab = 'profile';
    return renderGlobalProfile(root, state, handlers, { settings });
  }
  if (state.accountTab === 'integrations') {
    state.accountTab = 'home';
    if (journalEnabled(state)) renderGlobalJournal(root, state, handlers);
    else renderAccountMenu(root, state, handlers);
    return openGlobalIntegrations();
  }
  if (journalEnabled(state) && ['home', 'journal', 'history'].includes(state.accountTab)) {
    state.accountTab = 'journal';
    return renderGlobalJournal(root, state, handlers);
  }
  if (state.accountTab === 'history' || state.accountTab === 'journal') {
    state.accountTab = 'history';
    return renderGlobalJournal(root, state, handlers, { history: true });
  }
  if(['notifications','notification-settings','chat-notifications'].includes(state.accountTab)){
    // Legacy notification links now use the same profile-owned editor.
    state.accountTab='profile';
    renderGlobalProfile(root,state,handlers);
    return openGlobalProfileNotifications(root,state);
  }
  if (state.accountTab==='chat-contacts')return renderGlobalContacts(root,state,handlers);
  if (['chat','chat-thread'].includes(state.accountTab)) {
    if(!root.isConnected)return;
    return renderUserChat(root,state,{
      mountShell:options=>renderHShell(root,state,handlers,options),
      control:accountControl,contactTitle:relationshipTitle,contactProfile:relationshipProfile,
      listQuery:accountListQuery,menuOption:accountOption,
      render:handlers.render,
    });
  }
  if (state.accountTab === 'contact-detail') return openGlobalContactDetail(root, state, handlers);
  if (state.accountTab === 'contacts') return renderGlobalContacts(root, state, handlers);
  return renderAccountMenu(root, state, handlers);
}
