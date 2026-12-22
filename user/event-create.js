import { initUserEventEditor, userEventEditorMarkup } from './event-editor.js';
import { openRecordCreationOwner } from '../ui/record/creation-flow.js';
import { openNotice } from '../ui/modals/index.js';

function minutes(value = '') {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function initialTo(from = '09:00') {
  const start = minutes(from);
  if (start == null) return '09:30';
  const next = Math.min(23 * 60 + 59, start + 30);
  return `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

export function createUserEventFlow({ date, timeHint = '', eventActions, onCreated = () => {}, onCancel = () => {}, journalLayout = false } = {}) {
  if (typeof eventActions?.create !== 'function') return null;
  const owner = openRecordCreationOwner({ variant: 'x', bottomTitle: 'Событие', headingInForm: true, journalLayout, onCancel });
  if (!owner) return null;
  const draftId=eventActions.newId?.();
  const state = {
    date: String(date || '').slice(0, 10),
    from: String(timeHint || '09:00').slice(0, 5),
    to: initialTo(String(timeHint || '09:00').slice(0, 5)),
    title: '',
    description: '',
    color: '#777A7D',
  };

  let creating=false;
  const render = () => {
    const view = owner.render({
      step: 'event',
      body: userEventEditorMarkup(state, 'data-user-event-create'),
      action: { label: 'Создать', data: 'data-user-event-create-submit' },
    });
    if (!view) return;
    const form = view.body.querySelector('[data-user-event-create]');
    const readReminder = initUserEventEditor(form, state.reminder);
    view.action?.addEventListener('click', async (event) => {
      if (creating) return;
      const data = new FormData(form);
      const input = {
        date: String(data.get('date') || '').slice(0, 10),
        from: String(data.get('from') || state.from).slice(0, 5),
        to: String(data.get('to') || state.to).slice(0, 5),
        title: String(data.get('title') || '').trim(),
        description: String(data.get('description') || '').trim(),
        color: String(data.get('color') || state.color),
      };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return openNotice({ title: 'Событие', message: 'Укажите дату события.' });
      if (!input.title) return openNotice({ title: 'Событие', message: 'Укажите наименование события.' });
      if (minutes(input.from) == null || minutes(input.to) == null || minutes(input.to) <= minutes(input.from)) {
        return openNotice({ title: 'Событие', message: 'Время окончания должно быть позже времени начала.' });
      }
      const submit = event.currentTarget;
      creating=true;
      owner.setBusy?.(true);
      submit.disabled=true;
      try {
        const created = await eventActions.create({ ...input, ...(draftId?{id:draftId}:{}), reminder: readReminder() });
        if (!created) throw new Error('Не удалось создать событие.');
        owner.setBusy?.(false);
        owner.commit?.();
        onCreated(created);
      } catch (error) {
        creating=false;
        owner.setBusy?.(false);
        openNotice({ title: 'Не удалось создать событие', message: String(error?.message || 'Сервер не подтвердил сохранение.') });
        if (submit.isConnected) submit.disabled = false;
      }
    });
  };

  render();
  return owner;
}
