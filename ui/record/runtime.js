import { workspaceHeaderContext } from '../header/index.js';
import { mountV2ZLayer, v2ZLayer } from '../v2/index.js';
import { modal, mountModal } from '../modals/index.js';
import { setSurfaceHeaderActions } from '../v2/z-layout.js';
import { bindCalendarHeaderHost } from '../calendar/index.js';
import { entityVisualCard } from '../cards/entity-card-constructor.js';
import { miniCard } from '../cards/mini-card.js';
import { v2ListEntry, v2ListEntries } from '../lists/list-entry.js';
import { v2HorizontalRail } from '../v2/index.js';
import { timeSlots } from '../time/index.js';
import { button } from '../buttons/index.js';
import { actionBlock } from '../page/page.js';

function recordSurface() {
  return document.querySelector('[data-v2-workspace-surface]')
    || document.querySelector('[data-v2-app]')
    || document.body;
}

function escapeRecordText(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  }[char]));
}

function isRecordEditClass(className = '') {
  return String(className || '').split(/\s+/).includes('record-edit-z');
}

function closeRecordEditQ() {
  [...document.querySelectorAll('[data-v2-q="true"]')].reverse().forEach((layer) => {
    if (!layer.querySelector?.('.record-edit-z')) return;
    if (typeof layer.v2Close === 'function') layer.v2Close();
    else layer.remove();
  });
}

function recordHeaderContext({
  title = 'Запись',
  settings = false,
  showA = true,
  aImage = '',
  aImagePosition = '',
  aInitials = '',
} = {}) {
  return workspaceHeaderContext({
    title,
    hideD: true,
    a: showA ? {
      kind: 'avatar',
      label: 'Запись',
      image: aImage,
      imagePosition: aImagePosition,
      initials: aInitials,
    } : null,
    v: showA && settings ? {
      data: 'data-record-owner-settings',
      aria: 'Настройки записи',
    } : null,
  });
}

function promoteRecordHeaderControls(layerRoot, host) {
  queueMicrotask(() => {
    const header = layerRoot?.querySelector?.(':scope > [data-v2-z-header] > [data-v2-z-header-content]');
    if (!header || !host?.isConnected) return;

    const controls = [];
    const modeControl = host.querySelector('[aria-label="Режим записи"]');
    if (modeControl) controls.push(modeControl);

    const searchInput = host.querySelector('[data-record-contact-search]');
    const searchControl = searchInput?.closest?.('.ui-search-field') || null;
    if (searchControl) controls.push(searchControl);

    if (!controls.length) return;

    header.replaceChildren();
    controls.forEach((control, index) => {
      control.dataset.v2ZHeaderControl = '';
      control.style.margin = '0';
      const row = document.createElement('div');
      row.dataset.v2ZHeaderRow = String(index);
      row.style.minWidth = '0';
      row.append(control);
      header.append(row);
    });

    if (searchControl) host.querySelector('.ui-search-divider')?.remove();
  });
}

export function recordWorkplaceCards(items = [], {
  data = 'data-record-workplace',
} = {}) {
  const cards = (Array.isArray(items) ? items : []).map((item = {}) => {
    const key = String(item.key ?? item.id ?? '');
    const name = String(item.name || item.title || 'Рабочее пространство');
    return entityVisualCard({
      appearance: item.appearance || item.cardAppearance || {},
      fields: Array.isArray(item.fields) ? item.fields : [],
      image: String(item.photo || item.image || ''),
      imagePosition: String(item.imagePosition || '50% 50%'),
      interactive: true,
      data: `${data}="${escapeRecordText(key)}"`,
      aria: `Выбрать рабочее пространство ${name}`,
    });
  });
  return cards.length
    ? v2HorizontalRail(cards.join(''), { className: 'v2-profile-workplaces' })
    : '';
}

export function recordProcedureList(items = [], {
  data = 'data-record-procedure',
  selected = [],
  empty = 'Процедур нет.',
} = {}) {
  const selectedSet = new Set((Array.isArray(selected) ? selected : []).map(String));
  const rows = (Array.isArray(items) ? items : []).map((item = {}) => {
    const id = String(item.id || '');
    const name = String(item.name || item.title || 'Процедура');
    return v2ListEntry({
      title: name,
      subtitle: String(item.durationText || item.secondary || ''),
      rightTop: String(item.costText || item.right || ''),
      className: 'list-entry--record-procedure',
      interactive: true,
      selectable: true,
      selected: selectedSet.has(id),
      data: `${data}="${escapeRecordText(id)}"`,
      aria: item.aria || `Выбрать процедуру ${name}`,
    });
  });
  return rows.length
    ? v2ListEntries(rows)
    : `<div class="muted">${escapeRecordText(empty)}</div>`;
}

export function recordContactList(items = [], {
  data = 'data-record-contact',
  selected = '',
  empty = 'Контакты не найдены.',
} = {}) {
  const selectedSet = new Set((Array.isArray(selected) ? selected : [selected]).map(String).filter(Boolean));
  const rows = (Array.isArray(items) ? items : []).map((item = {}) => {
    const key = String(item.key || item.id || '');
    return v2ListEntry({
      overline: item.overline || '',
      title: item.name || '',
      subtitle: item.phone || '',
      initial: '',
      className: 'list-entry--record-contact',
      interactive: true,
      selected: selectedSet.has(key),
      data: `${data}="${escapeRecordText(key)}"`,
      aria: item.aria || `Выбрать ${item.name || ''}`,
    });
  });
  return rows.length ? v2ListEntries(rows) : `<div class="muted">${escapeRecordText(empty)}</div>`;
}

function timeValue(item) {
  return String(item && typeof item === 'object' ? (item.from ?? item.value ?? '') : item ?? '');
}

export function recordTimeRows(items = [], {
  data = 'data-record-time',
  empty = 'Нет свободного времени',
  accentEvery = 30,
} = {}) {
  const values = (Array.isArray(items) ? items : []).map(timeValue).filter(Boolean);
  if (!values.length) return `<div class="muted">${escapeRecordText(empty)}</div>`;
  return timeSlots({
    values: values.map((value) => {
      const minute = Number(value.split(':')[1] || 0);
      return {
        value,
        label: value,
        emphasized: Number(accentEvery) > 0 && minute % Number(accentEvery) === 0,
      };
    }),
    data,
    ariaLabel: 'Выбор времени',
    className: 'time-slots--record-vertical',
  });
}

// One receipt-shaped mini-card for both contact history and booking confirmation.
// No second confirmation layout, no external V2 service list and no repeated styling.
// The shared Record mini-card owns geometry and the fixed header/body/footer.
export function recordMiniCard({
  confirmation = false,
  viewer = false,
  viewerSubtitle = '',
  viewerIdentity = null,
  momentStatus = null,
  workplace = '',
  status = '',
  statusTone = '',
  date = '',
  from = '',
  identity = '',
  phone = '',
  procedures = [],
  duration = '',
  discount = '',
  total = '',
  details = [],
  compactAction = null,
  selectionAction = null,
  interactive = false,
  data = '',
  aria = '',
} = {}) {
  const serviceLines = (Array.isArray(procedures) ? procedures : []).map((item) => ({
    value: [String(item?.name || item?.title || 'Услуга'), String(item?.durationText || '')].filter(Boolean).join(' · '),
    ...(confirmation ? { rightValue: String(item?.priceText || '') } : {}),
  }));
  return miniCard({
    className: `record-summary-mini-card${confirmation ? ' record-summary-mini-card--confirmation' : ''}`,
    recordLayout: {
      // User viewer reuses the Professional-approved person-first geometry,
      // presenting the provider/workplace instead of duplicating the user's own name.
      workplace: viewer ? '' : workplace,
      headerMode: viewer ? 'person' : '',
      // A client card shows arrival; elapsed time belongs in the duration footer.
      moment: [date, from].filter(Boolean).join(' · '),
      identity: viewer ? (viewerIdentity ?? (workplace || 'Рабочее пространство')) : identity,
      phone: viewer ? (viewerSubtitle || (statusTone ? '' : status)) : phone,
      status: viewer && statusTone && !momentStatus?.label ? status : '',
      momentStatus: viewer ? momentStatus : null,
      statusTone: viewer ? statusTone : '',
      services: serviceLines,
      details,
      duration: confirmation ? duration : 'Стоимость',
      footerLayout: viewer ? 'three-column' : '',
      discount,
      total,
      rightAction: compactAction,
      leftAction: selectionAction ? { label: selectionAction.label, data: 'data-selection-action', checkbox: selectionAction } : null,
    },
    interactive,
    data,
    aria,
  });
}

export function mountRecordZ({
  title = 'Запись',
  settings = false,
  showA = true,
  className = '',
  stack = true,
  onClose = null,
  aImage = '',
  aImagePosition = '',
  aInitials = '',
} = {}) {
  if (isRecordEditClass(className) && title !== 'Выбор времени') {
    return mountRecordQ({
      title,
      settings,
      showA,
      className,
      onClose,
      aImage,
      aImagePosition,
      aInitials,
    });
  }
  if (isRecordEditClass(className)) closeRecordEditQ();

  const header = recordHeaderContext({
    title,
    settings,
    showA,
    aImage,
    aImagePosition,
    aInitials,
  });
  const classes = ['record-shared-z', className].filter(Boolean).join(' ');
  return mountV2ZLayer(recordSurface(), v2ZLayer(
    `${header}<div data-record-owner-host></div>`,
    { className: classes },
  ), { stack, onClose });
}

export function mountRecordQ({
  title = 'Запись',
  settings = false,
  showA = true,
  className = '',
  onClose = null,
  aImage = '',
  aImagePosition = '',
  aInitials = '',
} = {}) {
  const header = recordHeaderContext({
    title,
    settings,
    showA,
    aImage,
    aImagePosition,
    aInitials,
  });
  const classes = ['record-shared-q', className].filter(Boolean).join(' ');
  const layer = mountModal(document.body, modal(
    `${header}<div data-record-owner-host></div>`,
    { variant: 'q', surface: 'app', title, className: classes },
  ));
  if (!layer) return null;

  const disposeCalendarHeaderHost = title === 'Выбор даты'
    ? bindCalendarHeaderHost(recordZHost(layer), recordQHeaderHost(layer))
    : () => {};

  const originalClose = layer.v2Close?.bind(layer);
  layer.v2Close = () => {
    if (!layer.isConnected) return;
    disposeCalendarHeaderHost();
    originalClose?.();
    queueMicrotask(() => {
      window.dispatchEvent(new CustomEvent('user:v2-context-changed'));
      onClose?.();
    });
  };
  window.dispatchEvent(new CustomEvent('user:v2-context-changed'));
  return layer;
}

export function recordZHost(layerRoot) {
  return layerRoot?.querySelector('[data-record-owner-host]') || null;
}

export function recordQHeaderHost(layerRoot) {
  return layerRoot?.querySelector('[data-v2-q-header-content]') || null;
}

export function renderRecordZ(layerRoot, content = '') {
  const host = recordZHost(layerRoot);
  if (!host) return null;
  host.innerHTML = String(content || '');
  promoteRecordHeaderControls(layerRoot, host);
  return host;
}

export function setRecordPrimaryAction(layerRoot, {
  label = '',
  variant = '',
  onClick = null,
} = {}) {
  const host = recordZHost(layerRoot);
  if (!host) return;
  host.querySelector('[data-record-owner-primary-actions]')?.remove();
  if (!label || typeof onClick !== 'function') {
    setSurfaceHeaderActions(layerRoot);
    return;
  }
  const markup = button(label, {
    data: 'data-record-owner-primary',
    aria: label,
    variant,
    className: 'ui-button--header-action',
  });
  const destructive = ['danger', 'critical'].includes(variant);
  let container;
  if (destructive) {
    setSurfaceHeaderActions(layerRoot);
    host.insertAdjacentHTML('beforeend', actionBlock(markup, { className: 'ui-surface-destructive-actions' }));
    container = host.querySelector('.modal-actions:last-of-type');
    if (container) container.dataset.recordOwnerPrimaryActions = '';
  } else {
    container = setSurfaceHeaderActions(layerRoot, markup);
  }
  container?.querySelector('[data-record-owner-primary]')?.addEventListener('click', onClick);
}

export function bindRecordSettings(layerRoot, onOpen) {
  if (typeof onOpen !== 'function') return;
  layerRoot?.querySelector('[data-record-owner-settings]')?.addEventListener('click', onOpen);
}

export function closeRecordZStack(className = 'record-flow-z') {
  const selector = className
    ? `[data-v2-z-layer].${className}`
    : '[data-v2-z-layer].record-shared-z';
  [...document.querySelectorAll(selector)].reverse().forEach((layer) => layer.v2Close?.());
  if (className) {
    [...document.querySelectorAll('[data-v2-q="true"]')].reverse().forEach((layer) => {
      if (!layer.querySelector?.(`.${className}`)) return;
      layer.v2Close?.();
    });
  }
}
