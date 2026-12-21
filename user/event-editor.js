import { compactControl } from '../ui/buttons/index.js';
import { initDatePickers } from '../ui/calendar/index.js';
import { initColorPickers } from '../ui/colors/index.js';
import { field, textareaField } from '../ui/inputs/index.js';
import { initTimePickers } from '../ui/time/index.js';
import { overviewEventScheduleFields } from './event-schedule-fields.js';
import { defaultEventReminder, openPersonalReminderEditor, paintReminderIndicator, reminderIndicatorLabel } from './personal-reminder.js';

export function userEventEditorMarkup(event, attributes) {
  const enabled = event.reminder?.enabled ?? true;
  return `<form class="form-grid user-event-editor" ${attributes}>
    <div class="modal-title user-event-editor__heading"><h2>Событие</h2>${compactControl({
      icon: 'bell', className: 'user-event-reminder-bell',
      data: `data-user-event-reminder data-reminder-indicator="${enabled ? 'on' : 'off'}" aria-haspopup="dialog"`,
      aria: reminderIndicatorLabel(enabled),
    })}</div>
    ${overviewEventScheduleFields({ ...event, color: event.color || '#777A7D' })}
    ${field({ label: 'Наименование', name: 'title', value: event.title, required: true })}
    ${textareaField({ label: 'Описание', name: 'description', value: event.description, rows: 6 })}
  </form>`;
}

export function initUserEventEditor(form, initialReminder) {
  initDatePickers(form);
  initTimePickers(form);
  initColorPickers(form);
  let reminder = initialReminder ?? defaultEventReminder();
  const bell = form.querySelector('[data-user-event-reminder]');
  bell?.addEventListener('click', () => {
    const data = new FormData(form);
    openPersonalReminderEditor({
      kind: 'event', initial: reminder,
      date: String(data.get('date') || '').slice(0, 10),
      from: String(data.get('from') || '').slice(0, 5),
      // Commit the reminder with the event, not when closing the settings.
      save: (draft) => draft,
      onSaved: (draft) => {
        reminder = draft;
        if (!bell.isConnected) return;
        paintReminderIndicator(bell, reminder.enabled);
        bell.focus({ preventScroll: true });
      },
    });
  });
  return () => reminder;
}
