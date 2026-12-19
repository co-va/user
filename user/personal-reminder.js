import { button, compactAddControl, compactRemoveControl } from '../ui/buttons/index.js';
import { field } from '../ui/inputs/index.js';
import { select } from '../ui/selectors/index.js';
import { initTimePickers, timePicker } from '../ui/time/index.js';
import { modal, mountModal, openNotice } from '../ui/modals/index.js';
import { escapeHtml } from '../ui/utils/escape-html.js';

const EVENT_OFFSETS = [1440, 180, 60];
const MAX_OFFSETS = 10;
const MAX_OFFSET = 525600;
const VALID_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UNITS = [
  { value: '1440', label: 'Дни' },
  { value: '60', label: 'Часы' },
  { value: '1', label: 'Минуты' },
  { value: '0', label: 'Точно в это время' },
];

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
    annual: valid && value.annual === true,
    time: valid && VALID_TIME.test(value.time) ? value.time : '',
    timeZone: valid && typeof value.timeZone === 'string' ? value.timeZone : localTimeZone(),
  };
}

function offsetRow(minutes) {
  const factor = minutes === 0 ? 0 : minutes % 1440 === 0 ? 1440 : minutes % 60 === 0 ? 60 : 1;
  return `<div class="user-reminder__row" data-reminder-row>
    <div data-reminder-amount ${!factor ? 'hidden' : ''}>${field({ name: 'reminderAmount', type: 'number', label: 'За', min: 1, max: MAX_OFFSET, step: 1, inputmode: 'numeric', value: factor ? minutes / factor : 1, data: 'aria-label="За сколько напомнить"' })}</div>
    ${select({ name: 'reminderUnit', label: 'Единица', value: String(factor), options: UNITS, aria: 'Единица времени' })}
    ${compactRemoveControl({ data: 'data-reminder-remove', aria: 'Убрать напоминание' })}
  </div>`;
}

export function personalReminderMarkup(value, { kind, noteTime = '' } = {}) {
  const reminder = reminderSetup(value, kind);
  return `<fieldset class="user-reminder" data-personal-reminder="${['record', 'event'].includes(kind) ? kind : 'note'}" data-reminder-zone="${escapeHtml(reminder.timeZone)}">
    <legend>Напоминание</legend>
    <label class="user-reminder__check"><input type="checkbox" name="reminderEnabled" ${reminder.enabled ? 'checked' : ''}> Напоминать</label>
    <fieldset class="user-reminder__rows user-reminder__options" data-reminder-options ${!reminder.enabled ? 'hidden' : ''}>
      ${kind === 'note' ? timePicker({ label: 'Время', name: 'reminderTime', value: reminder.time || (VALID_TIME.test(noteTime) ? noteTime : ''), allowEmpty: true, placeholder: 'Выбрать', minuteStep: 1, selector: true }) : ''}
      ${kind !== 'record' ? `<label class="user-reminder__check"><input type="checkbox" name="reminderAnnual" ${reminder.annual ? 'checked' : ''}> Каждый год</label>` : ''}
      <div class="user-reminder__rows" data-reminder-rows>${reminder.offsetsMinutes.map(offsetRow).join('')}</div>
      <div class="user-reminder__add">${compactAddControl({ data: 'data-reminder-add', aria: 'Добавить напоминание' })}</div>
    </fieldset>
  </fieldset>`;
}

function rowMinutes(row) {
  const unit = String(row.querySelector('[name="reminderUnit"]')?.value ?? '');
  const raw = String(row.querySelector('[name="reminderAmount"]')?.value ?? '').trim();
  if (unit === '0') return 0;
  if (!['1', '60', '1440'].includes(unit) || !/^\d+$/.test(raw)) return NaN;
  const amount = Number(raw);
  const total = amount * Number(unit);
  return Number.isInteger(total) && total > 0 && total <= MAX_OFFSET ? total : NaN;
}

export function initPersonalReminder(root) {
  root?.querySelectorAll('[data-personal-reminder]').forEach((host) => {
    const rows = host.querySelector('[data-reminder-rows]');
    const options = host.querySelector('[data-reminder-options]');
    const add = host.querySelector('[data-reminder-add]');
    const enabled = host.querySelector('[name="reminderEnabled"]');
    const sync = () => {
      options.hidden = !enabled.checked;
      options.disabled = !enabled.checked;
      const all = [...rows.querySelectorAll('[data-reminder-row]')];
      add.disabled = all.length >= MAX_OFFSETS;
      all.forEach((row) => {
        row.querySelector('[data-reminder-remove]').disabled = all.length <= 1;
        const at = row.querySelector('[name="reminderUnit"]').value === '0';
        const amount = row.querySelector('[data-reminder-amount]');
        amount.hidden = at;
        amount.querySelector('input').disabled = at;
      });
    };
    host.addEventListener('change', (event) => {
      if (event.target === enabled || event.target.name === 'reminderUnit') sync();
    });
    host.addEventListener('click', (event) => {
      if (event.target.closest('[data-reminder-add]') === add && !add.disabled) {
        const used = new Set([...rows.children].map(rowMinutes));
        const minutes = [1440, 180, 60, 30, 15, 5, 0].find((offset) => !used.has(offset))
          ?? Array.from({ length: MAX_OFFSETS }, (_, i) => i + 1).find((offset) => !used.has(offset));
        rows.insertAdjacentHTML('beforeend', offsetRow(minutes));
        sync();
        rows.lastElementChild?.querySelector('[data-ui-select-trigger]')?.focus({ preventScroll: true });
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

export function readPersonalReminder(form, { date, from } = {}) {
  const host = form?.querySelector('[data-personal-reminder]');
  if (!host) return {};
  const isNote = host.dataset.personalReminder === 'note';
  const enabled = host.querySelector('[name="reminderEnabled"]').checked;
  const annual = host.querySelector('[name="reminderAnnual"]')?.checked === true;
  const time = String((isNote ? host.querySelector('[name="reminderTime"]')?.value : from) || '').slice(0, 5);
  const raw = [...host.querySelectorAll('[data-reminder-row]')].map(rowMinutes);
  const offsetsMinutes = [...new Set(raw.filter(Number.isFinite))].sort((a, b) => b - a);
  if (enabled && (!VALID_DATE.test(date) || !VALID_TIME.test(time))) return { error: 'Укажите дату и время напоминания.' };
  if (enabled && (!raw.length || raw.length > MAX_OFFSETS || raw.some((n) => !Number.isFinite(n)))) {
    return { error: 'Выберите от одного до десяти напоминаний, не раньше чем за год.' };
  }
  if (enabled && raw.length !== offsetsMinutes.length) return { error: 'У напоминаний должно быть разное время.' };
  return {
    reminder: {
      enabled, annual, offsetsMinutes: offsetsMinutes.slice(0, MAX_OFFSETS),
      ...(VALID_TIME.test(time) ? { time } : {}),
      timeZone: host.dataset.reminderZone || localTimeZone(),
    },
  };
}

/** Use the existing X editor for an entity's explicit «Напоминание» menu action. */
export function openPersonalReminderEditor({ kind, initial, date, from, save, onSaved = () => {} } = {}) {
  if (typeof save !== 'function') return null;
  const layer = mountModal(document.body, modal(`
    <div class="modal-title"><h2>Напоминание</h2></div>
    <form class="form-grid" data-user-reminder-edit>
      ${personalReminderMarkup(initial, { kind })}
      <div class="user-event-x-actions">
        ${button('Отмена', { variant: 'outline', className: 'ui-button--header-action', data: 'data-user-reminder-cancel' })}
        ${button('Сохранить', { type: 'submit', className: 'ui-button--header-action' })}
      </div>
    </form>
  `, { variant: 'x', surface: 'app', title: 'Напоминание' }));
  if (!layer) return null;
  const form = layer.querySelector('[data-user-reminder-edit]');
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
