import { button, compactAddControl, compactRemoveControl, notificationBellIcon } from '../ui/buttons/index.js';
import { datePicker, initDatePickers } from '../ui/calendar/index.js';
import { selectionCheckbox } from '../ui/selection/index.js';
import { select } from '../ui/selectors/index.js';
import { initTimePickers, timePicker } from '../ui/time/index.js';
import { modal, mountModal, openNotice } from '../ui/modals/index.js';
import { escapeHtml } from '../ui/utils/escape-html.js';
import { actionBlock } from '../ui/page/page.js';

const EVENT_OFFSETS = [1440, 180, 60];
const MAX_OFFSETS = 10;
const MAX_OFFSET = 525600;
const VALID_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PRESETS = [
  ...EVENT_OFFSETS,
  5, 10, 15, 20, 30, 45, 90,
  ...Array.from({ length: 24 }, (_, i) => (i + 1) * 60),
  ...Array.from({ length: 30 }, (_, i) => (i + 2) * 1440),
];

function timeLabel(minutes, kind) {
  if (minutes === 0) return kind === 'record' ? 'В момент визита' : 'В дату и время';
  if (minutes === 60) return 'За час';
  if (minutes === 1440) return 'За сутки';
  const unit = minutes % 1440 === 0 ? 1440 : minutes % 60 === 0 ? 60 : 1;
  const amount = minutes / unit;
  const names = unit === 1440 ? ['день', 'дня', 'дней'] : unit === 60 ? ['час', 'часа', 'часов'] : ['минуту', 'минуты', 'минут'];
  const form = amount % 100 >= 11 && amount % 100 <= 14 ? 2 : amount % 10 === 1 ? 0
    : amount % 10 >= 2 && amount % 10 <= 4 ? 1 : 2;
  return `За ${amount} ${names[form]}`;
}

function offsetOptions(current, kind) {
  const values = [...new Set([...(kind === 'record' ? [] : [0]), ...PRESETS, current])];
  return values.map((value) => ({ value: String(value), label: timeLabel(value, kind) }));
}

function reminderCheckbox(key, label, checked) {
  return selectionCheckbox({ value: key, label })
    .replace('type="checkbox"', `type="checkbox"${checked ? ' checked' : ''}`);
}

function reminderSwitch(key, label, checked) {
  return `<span class="user-reminder__check">${reminderCheckbox(key, label, checked)}<span aria-hidden="true">${escapeHtml(label)}</span></span>`;
}

function validDate(value) {
  if (!VALID_DATE.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';
  } catch {
    return 'Europe/Moscow';
  }
}

function reminderSetup(value, kind) {
  const valid = value && typeof value === 'object' && !Array.isArray(value);
  const offsets = valid && Array.isArray(value.offsetsMinutes)
    ? [...new Set(value.offsetsMinutes.filter((n) => Number.isInteger(n) && n >= 0 && n <= MAX_OFFSET))]
      .sort((a, b) => b - a).slice(0, MAX_OFFSETS)
    : [];
  return {
    enabled: valid ? value.enabled === true : kind === 'event',
    offsetsMinutes: offsets.length ? offsets : kind === 'note' ? [0] : EVENT_OFFSETS,
    annual: kind !== 'record' && valid && value.annual === true,
    disabledOffsetsMinutes: valid && Array.isArray(value.disabledOffsetsMinutes)
      ? value.disabledOffsetsMinutes.filter((n) => offsets.includes(n)) : [],
    date: valid && validDate(value.date) ? value.date : '',
    time: valid && VALID_TIME.test(value.time) ? value.time : '',
    timeZone: valid && typeof value.timeZone === 'string' ? value.timeZone : localTimeZone(),
  };
}

export function defaultEventReminder() {
  const { date, time, ...defaults } = reminderSetup(null, 'event');
  return defaults;
}

function offsetRow(minutes, kind, active = true) {
  return `<div class="user-reminder__row" data-reminder-row>
    ${reminderCheckbox('offset-active', 'Включить это напоминание', active)}
    ${select({ name: 'reminderOffset', value: String(minutes), options: offsetOptions(minutes, kind), aria: 'Когда напомнить' })}
    ${compactRemoveControl({ data: 'data-reminder-remove', aria: 'Убрать напоминание' })}
  </div>`;
}

export function personalReminderMarkup(value, { kind, date = '', from = '', heading = true } = {}) {
  const reminder = reminderSetup(value, kind);
  const explicit = kind === 'note' || reminder.annual
    || reminder.offsetsMinutes.some((n) => n === 0 && !reminder.disabledOffsetsMinutes.includes(n));
  const initialDate = reminder.date || (validDate(date) ? date : '');
  const initialTime = reminder.time || (VALID_TIME.test(from) ? from : '');
  const exact = reminder.offsetsMinutes.findIndex((n) => n === 0 && !reminder.disabledOffsetsMinutes.includes(n));
  const firstActive = reminder.offsetsMinutes.findIndex((n) => !reminder.disabledOffsetsMinutes.includes(n));
  const anchor = exact >= 0 ? exact : Math.max(firstActive, 0);
  const dateTime = kind === 'record' ? '' : `<div class="user-reminder__date-time" data-reminder-date-time ${!explicit ? 'hidden' : ''}>
    ${datePicker({ label: 'Дата', name: 'reminderDate', value: initialDate, placeholder: 'Выбрать', modalSurface: 'app', allowClear: false })}
    ${timePicker({ label: 'Время', name: 'reminderTime', value: initialTime, allowEmpty: true, clearable: false, placeholder: 'Выбрать', minuteStep: 1, selector: true })}
  </div>`;
  return `<fieldset class="user-reminder" ${heading ? '' : 'aria-label="Напоминание"'} data-personal-reminder="${['record', 'event'].includes(kind) ? kind : 'note'}" data-reminder-zone="${escapeHtml(reminder.timeZone)}">
    ${heading ? '<legend>Напоминание</legend>' : ''}
    <div class="user-reminder__checks">
      ${reminderSwitch('enabled', 'Напоминать', reminder.enabled)}
      ${kind === 'record' ? '' : reminderSwitch('annual', 'Каждый год', reminder.annual)}
      ${compactAddControl({ data: `data-reminder-add${!reminder.enabled || reminder.offsetsMinutes.length >= MAX_OFFSETS ? ' disabled' : ''}`, aria: 'Добавить напоминание' })}
    </div>
    <fieldset class="user-reminder__options" data-reminder-options ${!reminder.enabled ? 'hidden disabled' : ''}>
      <div class="user-reminder__rows" data-reminder-rows>${reminder.offsetsMinutes.map((n, index) =>
        offsetRow(n, kind, !reminder.disabledOffsetsMinutes.includes(n)) + (index === anchor ? dateTime : '')).join('')}</div>
    </fieldset>
  </fieldset>`;
}

function rowMinutes(row) {
  const raw = String(row.querySelector('[name="reminderOffset"]')?.value ?? '');
  const value = Number(raw);
  return /^\d+$/.test(raw) && Number.isInteger(value) && value >= 0 && value <= MAX_OFFSET ? value : NaN;
}

function reminderChecked(root, key) {
  return root.querySelector(`input[data-selection-value="${key}"]`)?.checked === true;
}

export function initPersonalReminder(root) {
  root?.querySelectorAll('[data-personal-reminder]').forEach((host) => {
    if (host.dataset.reminderReady) return;
    host.dataset.reminderReady = '1';
    const kind = host.dataset.personalReminder;
    const rows = host.querySelector('[data-reminder-rows]');
    const options = host.querySelector('[data-reminder-options]');
    const dateTime = host.querySelector('[data-reminder-date-time]');
    const add = host.querySelector('[data-reminder-add]');
    const sync = () => {
      const enabled = reminderChecked(host, 'enabled');
      const annual = host.querySelector('input[data-selection-value="annual"]');
      if (annual) annual.disabled = !enabled;
      options.hidden = !enabled;
      options.disabled = !enabled;
      const all = [...rows.querySelectorAll('[data-reminder-row]')];
      add.disabled = !enabled || all.length >= MAX_OFFSETS;
      all.forEach((row) => {
        row.querySelector('[data-reminder-remove]').disabled = all.length <= 1;
      });
      if (dateTime) {
        const firstActive = all.find((row) => reminderChecked(row, 'offset-active'));
        const exact = all.find((row) => reminderChecked(row, 'offset-active') && rowMinutes(row) === 0);
        const anchor = exact || firstActive || all[0];
        dateTime.hidden = !exact && kind !== 'note' && !annual?.checked;
        if (anchor && anchor.nextElementSibling !== dateTime) anchor.after(dateTime);
      }
    };
    host.addEventListener('change', sync);
    host.addEventListener('click', (event) => {
      const caption = event.target.closest('.user-reminder__check > span');
      if (caption) {
        caption.previousElementSibling?.querySelector('input')?.click();
        return;
      }
      if (event.target.closest('[data-reminder-add]') === add && !add.disabled) {
        const used = new Set([...rows.querySelectorAll('[data-reminder-row]')].map(rowMinutes));
        const minutes = PRESETS.find((offset) => !used.has(offset));
        rows.insertAdjacentHTML('beforeend', offsetRow(minutes, kind));
        sync();
        [...rows.querySelectorAll('[data-reminder-row]')].at(-1)?.querySelector('[data-ui-select-trigger]')?.focus({ preventScroll: true });
        return;
      }
      const remove = event.target.closest('[data-reminder-remove]');
      if (remove && !remove.disabled) {
        remove.closest('[data-reminder-row]')?.remove();
        sync();
        add.focus({ preventScroll: true });
      }
    });
    sync();
  });
}

export function readPersonalReminder(form, { date = '', from = '' } = {}) {
  const host = form?.querySelector('[data-personal-reminder]');
  if (!host) return {};
  const kind = host.dataset.personalReminder;
  const enabled = reminderChecked(host, 'enabled');
  const annual = kind !== 'record' && reminderChecked(host, 'annual');
  const chosenDate = kind === 'record' ? '' : String(host.querySelector('[name="reminderDate"]')?.value || '');
  const chosenTime = kind === 'record' ? '' : String(host.querySelector('[name="reminderTime"]')?.value || '');
  const rows = [...host.querySelectorAll('[data-reminder-row]')];
  const raw = rows.map(rowMinutes);
  const offsetsMinutes = [...new Set(raw.filter(Number.isFinite))].sort((a, b) => b - a).slice(0, MAX_OFFSETS);
  const disabledOffsetsMinutes = offsetsMinutes.filter((offset) => !rows.some((row, i) =>
    raw[i] === offset && reminderChecked(row, 'offset-active')));
  const active = offsetsMinutes.filter((offset) => !disabledOffsetsMinutes.includes(offset));
  if (enabled && (!rows.length || rows.length > MAX_OFFSETS || raw.some((n) => !Number.isFinite(n)) || !active.length)) {
    return { error: 'Оставьте хотя бы одно включённое напоминание.' };
  }
  if (enabled && raw.length !== offsetsMinutes.length) return { error: 'У напоминаний должно быть разное время.' };
  const requireExplicit = kind !== 'record' && (kind === 'note' || annual || active.includes(0));
  if (enabled && requireExplicit && (!validDate(chosenDate) || !VALID_TIME.test(chosenTime))) {
    return { error: 'Выберите дату и время напоминания.' };
  }
  if (enabled && !requireExplicit && (!validDate(date) || !VALID_TIME.test(from))) {
    return { error: 'Укажите дату и время начала.' };
  }
  return {
    reminder: {
      enabled, annual, offsetsMinutes, disabledOffsetsMinutes,
      ...(validDate(chosenDate) ? { date: chosenDate } : {}),
      ...(VALID_TIME.test(chosenTime) ? { time: chosenTime } : {}),
      timeZone: host.dataset.reminderZone || localTimeZone(),
    },
  };
}

export function reminderIndicatorLabel(enabled) {
  return enabled == null ? 'Напоминание' : enabled ? 'Напоминание включено' : 'Напоминание выключено';
}

export function paintReminderIndicator(control, enabled) {
  if (!control) return;
  control.dataset.reminderIndicator = enabled ? 'on' : 'off';
  control.setAttribute('aria-label', reminderIndicatorLabel(enabled));
  control.title = reminderIndicatorLabel(enabled);
}

export function reminderMenuAction(enabled) {
  const label = reminderIndicatorLabel(enabled);
  return `<button type="button" class="user-h-option" data-history-action="remind" data-reminder-indicator="${enabled ? 'on' : 'off'}" aria-label="${label}" title="${label}">${notificationBellIcon()}<span>Напоминание</span></button>`;
}

/** Use the existing X editor for an entity's explicit «Напоминание» menu action. */
export function openPersonalReminderEditor({ kind, initial, date, from, save, onSaved = () => {} } = {}) {
  if (typeof save !== 'function') return null;
  const layer = mountModal(document.body, modal(`
    <div class="modal-title"><h2>Напоминание</h2></div>
    <form class="form-grid" data-user-reminder-edit>
      ${personalReminderMarkup(initial, { kind, date, from, heading: false })}
      ${actionBlock([
        button('Отменить', { variant: 'outline', className: 'ui-button--header-action', data: 'data-user-reminder-cancel' }),
        button('Сохранить', { type: 'submit', className: 'ui-button--header-action' }),
      ].join(''))}
    </form>
  `, { variant: 'x', surface: 'app', title: 'Напоминание' }));
  if (!layer) return null;
  const form = layer.querySelector('[data-user-reminder-edit]');
  initDatePickers(form);
  initTimePickers(form);
  initPersonalReminder(form);
  form.querySelector('[data-user-reminder-cancel]')?.addEventListener('click', () => layer.v2Close?.());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const draft = readPersonalReminder(form, { date, from });
    if (draft.error) return openNotice({ title: 'Напоминание', message: draft.error });
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const result = await save(draft.reminder);
      if (!result) throw new Error('Сервер не подтвердил сохранение.');
      layer.v2Close?.();
      onSaved(result);
    } catch (error) {
      openNotice({ title: 'Не удалось сохранить напоминание', message: String(error?.message || 'Сервер не подтвердил сохранение.') });
      if (submit.isConnected) submit.disabled = false;
    }
  });
  return layer;
}
