import { openPersonalReminderEditor, paintReminderIndicator, reminderIndicatorLabel } from './personal-reminder.js';
import { compactControl } from '../ui/buttons/index.js';
import { escapeHtml } from '../ui/utils/escape-html.js';
import { initTimePickers } from '../ui/time/index.js';
import { overviewEventScheduleFields } from './event-schedule-fields.js';
import { initDatePickers } from '../ui/calendar/index.js';
import { field, textareaField } from '../ui/inputs/index.js';
import { initColorPickers } from '../ui/colors/index.js';
import { select } from '../ui/selectors/index.js';
import { NOTE_DEFAULT_COLOR } from '../ui/note/index.js';
import {
  noteContextWithTarget,
  noteTargetOptions,
  noteTargetValue,
  parseNoteTargetValue,
} from './note-target.js';

function noteReminder(note) {
  return note.reminder || note.context?.reminder || null;
}

export function noteEditorReminderBell(note) {
  const enabled = noteReminder(note)?.enabled === true;
  return compactControl({ icon: 'bell', className: 'user-note-reminder-bell',
    data: `data-user-note-reminder data-reminder-indicator="${enabled ? 'on' : 'off'}" aria-haspopup="dialog"`,
    aria: reminderIndicatorLabel(enabled),
  });
}

export function userNoteEditorMarkup(note = {}, {
  targetSource = null,
  includeNote = null,
  formData = 'data-user-note-editor',
  embeddedHeading = true,
} = {}) {
  return `<form class="form-grid user-note-editor" ${formData}>
    ${embeddedHeading ? `<div class="modal-title user-note-editor__heading"><h2>Заметка</h2>${noteEditorReminderBell(note)}</div>` : ''}
    <input type="hidden" data-note-reminder-draft value="${escapeHtml(JSON.stringify(noteReminder(note)))}">
    ${overviewEventScheduleFields({ ...note, color: note.color || NOTE_DEFAULT_COLOR }, { allowEmpty: true })}
    ${select({
      label: 'Прикрепить к',
      name: 'target',
      value: noteTargetValue(note),
      options: noteTargetOptions(note.date, { includeNote, source: targetSource }),
      aria: 'Прикрепить заметку',
    })}
    ${field({ label: 'Наименование', name: 'title', value: note.title || '' })}
    ${textareaField({ label: 'Текст', name: 'text', value: note.text || '', rows: 8, placeholder: 'Текст заметки' })}
  </form>`;
}

export function initUserNoteEditor(root, { reminderControl = null } = {}) {
  initDatePickers(root);
  initTimePickers(root);
  initColorPickers(root);
  const scope = root.matches?.('.user-note-editor') ? [root] : root.querySelectorAll('.user-note-editor');
  scope.forEach((form) => {
    const bell = reminderControl || form.querySelector('[data-user-note-reminder]');
    const draft = form.querySelector('[data-note-reminder-draft]');
    if (!bell || !draft || bell.dataset.noteReminderReady) return;
    bell.dataset.noteReminderReady = '1';
    bell.addEventListener('click', () => {
      const current = new FormData(form);
      openPersonalReminderEditor({
        kind: 'note', initial: readNoteReminder(form),
        date: String(current.get('date') || '').slice(0, 10), from: String(current.get('from') || '').slice(0, 5),
        // Save settings to the note draft only; creating/saving the note persists both.
        save: (reminder) => reminder,
        onSaved: (reminder) => {
          if (!bell.isConnected || !draft.isConnected) return;
          draft.value = JSON.stringify(reminder);
          paintReminderIndicator(bell, reminder.enabled === true);
          bell.focus({ preventScroll: true });
        },
      });
    });
  });
}

function readNoteReminder(form) {
  try {
    return JSON.parse(form?.querySelector('[data-note-reminder-draft]')?.value || 'null');
  } catch {
    return null;
  }
}

export function readUserNoteEditor(form, {
  currentContext = { scope: 'account' },
  targetSource = null,
  fallbackDate = '',
} = {}) {
  const data = form ? new FormData(form) : new FormData();
  const target = parseNoteTargetValue(data.get('target'));
  const date = String((data.has('date') ? data.get('date') : fallbackDate) || '').slice(0, 10);
  const reminder = readNoteReminder(form);
  return {
    context: noteContextWithTarget(reminder ? { ...currentContext, reminder } : currentContext, target.targetType, target.targetId, { source: targetSource }),
    date,
    ...(reminder ? { reminder } : {}),
    from: String(data.get('from') || '').slice(0, 5),
    to: String(data.get('to') || '').slice(0, 5),
    targetType: target.targetType,
    targetId: target.targetId,
    title: String(data.get('title') || '').trim(),
    text: String(data.get('text') || '').trim(),
    color: String(data.get('color') || NOTE_DEFAULT_COLOR),
  };
}
