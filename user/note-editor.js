import { initPersonalReminder, personalReminderMarkup, readPersonalReminder } from './personal-reminder.js';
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

export function userNoteEditorMarkup(note = {}, {
  targetSource = null,
  includeNote = null,
  formData = 'data-user-note-editor',
} = {}) {
  return `<form class="form-grid user-note-editor" ${formData}>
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
    ${personalReminderMarkup(note.reminder, { kind: 'note', date: note.date, from: note.from })}
  </form>`;
}

export function initUserNoteEditor(root) {
  initDatePickers(root);
  initTimePickers(root);
  initColorPickers(root);
  initPersonalReminder(root);
}

export function readUserNoteEditor(form, {
  currentContext = { scope: 'account' },
  targetSource = null,
  fallbackDate = '',
} = {}) {
  const data = form ? new FormData(form) : new FormData();
  const target = parseNoteTargetValue(data.get('target'));
  const date = String((data.has('date') ? data.get('date') : fallbackDate) || '').slice(0, 10);
  const schedule = readPersonalReminder(form, { date });
  return {
    context: noteContextWithTarget(currentContext, target.targetType, target.targetId, { source: targetSource }),
    date,
    ...schedule,
    from: String(data.get('from') || '').slice(0, 5),
    to: String(data.get('to') || '').slice(0, 5),
    targetType: target.targetType,
    targetId: target.targetId,
    title: String(data.get('title') || '').trim(),
    text: String(data.get('text') || '').trim(),
    color: String(data.get('color') || NOTE_DEFAULT_COLOR),
  };
}
