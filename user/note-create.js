import { openNotice } from '../ui/modals/index.js';
import { openRecordCreationOwner } from '../ui/record/creation-flow.js';
import { NOTE_DEFAULT_COLOR } from '../ui/note/index.js';
import {
  initUserNoteEditor,
  readUserNoteEditor,
  userNoteEditorMarkup,
} from './note-editor.js';

export function createUserNoteFlow({
  date, noteActions, targetSource = null, onCreated = () => {}, onCancel = () => {},
  journalLayout = false, surfaceRoot = null, bodyRoot = null,
} = {}) {
  if (typeof noteActions?.create !== 'function') return null;
  const owner = openRecordCreationOwner({
    variant: 'x', bottomTitle: 'Заметка', headingInForm: true, journalLayout, surfaceRoot, bodyRoot, onCancel,
  });
  if (!owner) return null;
  const draftId=noteActions.newId?.();
  const state = {
    date: String(date || '').slice(0, 10),
    targetType: '',
    targetId: '',
    title: '',
    text: '',
    color: NOTE_DEFAULT_COLOR,
  };

  let creating=false;
  const render = () => {
    const view = owner.render({
      step: 'note',
      body: userNoteEditorMarkup(state, {
        targetSource,
        formData: 'data-user-note-create',
      }),
      action: { label: 'Создать', data: 'data-user-note-create-submit' },
    });
    if (!view) return;
    initUserNoteEditor(view.body);
    view.action?.addEventListener('click', async (event) => {
      if (creating) return;
      const form = view.body.querySelector('[data-user-note-create]');
      const input = readUserNoteEditor(form, {
        currentContext: { scope: 'account' },
        targetSource,
        fallbackDate: state.date,
      });
      if (input.error) return openNotice({ title: 'Напоминание', message: input.error });
      if (!input.title && !input.text) return openNotice({ title: 'Заметка', message: 'Укажите наименование или текст заметки.' });
      const submit = event.currentTarget;
      creating=true;
      owner.setBusy?.(true);
      submit.disabled=true;
      try {
        const created = await noteActions.create({...input,...(draftId?{id:draftId}:{})});
        if (!created) throw new Error('Не удалось создать заметку.');
        owner.setBusy?.(false);
        owner.commit?.();
        onCreated(created);
      } catch (error) {
        creating=false;
        owner.setBusy?.(false);
        openNotice({ title: 'Не удалось создать заметку', message: String(error?.message || 'Сервер не подтвердил сохранение.') });
        if (submit.isConnected) submit.disabled = false;
      }
    });
  };

  render();
  return owner;
}
