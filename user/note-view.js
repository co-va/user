import { actionBlock } from '../ui/page/page.js';
import { button } from '../ui/buttons/index.js';
import { modal, mountModal, openNotice, confirmRemoval } from '../ui/modals/index.js';
import { setSurfaceHeaderActions } from '../ui/v2/z-layout.js';
import { noteDetail } from '../ui/note/index.js';
import {
  initUserNoteEditor,
  noteEditorReminderBell,
  readUserNoteEditor,
  userNoteEditorMarkup,
} from './note-editor.js';

export function openUserNoteView(noteOrId, {
  noteActions,
  targetSource = null,
  fromOverview = false,
  onClose = () => {},
  onSaved = () => {},
  onDeleted = () => {},
} = {}) {
  if (!noteActions?.read || !noteActions?.update || !noteActions?.remove) return null;
  const noteId = String(typeof noteOrId === 'object' ? noteOrId?.id : noteOrId || '');
  let current = noteActions.read(noteId);
  if (!current) return null;

  const layer = mountModal(document.body, modal('<div data-user-note-view></div>', {
    variant: fromOverview ? 'x' : 'q',
    surface: 'app',
    className: fromOverview ? 'user-overview-note-x' : 'user-note-detail-q',
  }));
  if (!layer) return null;
  layer.setAttribute('aria-label', 'Заметка');
  const close = layer.v2Close?.bind(layer);
  if (close) layer.v2Close = () => { if (layer.isConnected) { close(); onClose(); } };
  const host = () => layer.querySelector('[data-user-note-view]');
  const header = layer.querySelector('[data-v2-q-header-content]');
  const showEditorTitle = (show) => {
    if (!header) return;
    const title = header.querySelector(':scope > .v2-q-title');
    if (show && !title) header.insertAdjacentHTML('afterbegin', '<h2 class="v2-q-title">Заметка</h2>');
    if (!show) title?.remove();
  };
  const removeNote = () => {
    const snapshot = noteActions.read(noteId);
    return confirmRemoval({
      title: 'Удалить заметку?',
      onConfirm: async () => {
        if (!await noteActions.remove(noteId)) throw new Error('Не удалось удалить заметку.');
      },
      onRemoved: () => {
        onDeleted(snapshot);
        layer.v2Close?.();
      },
    });
  };

  const renderRead = () => {
    current = noteActions.read(noteId);
    const root = host();
    if (!root || !current) return;
    showEditorTitle(false);
    const edit = button('Изменить', { className: 'ui-button--header-action', data: 'data-user-note-edit' });
    const remove = button('Удалить', { variant: 'danger', className: 'ui-button--header-action', data: 'data-user-note-delete' });
    root.innerHTML = `${noteDetail(current)}${actionBlock(fromOverview ? remove + edit : remove, {
      className: fromOverview ? 'user-note-edit-actions' : 'ui-surface-destructive-actions',
    })}`;
    const actions = fromOverview ? root : setSurfaceHeaderActions(layer, edit);
    actions?.querySelector('[data-user-note-edit]')?.addEventListener('click', renderEdit);
    root.querySelector('[data-user-note-delete]')?.addEventListener('click', removeNote);
  };

  const renderEdit = () => {
    current = noteActions.read(noteId);
    const root = host();
    if (!root || !current) return;
    const cancel = button('Отменить', { variant: 'outline', className: 'ui-button--header-action', data: 'data-user-note-cancel' });
    const save = button('Сохранить', { className: 'ui-button--header-action', data: 'data-user-note-save' });
    root.innerHTML = `${userNoteEditorMarkup(current, {
      targetSource,
      includeNote: current,
      formData: 'data-user-note-edit-form',
      embeddedHeading: fromOverview,
    })}${actionBlock(cancel + (fromOverview ? save : ''), { className: 'user-note-edit-actions' })}`;
    showEditorTitle(true);
    const headerActions = fromOverview ? null : setSurfaceHeaderActions(layer, noteEditorReminderBell(current) + save);
    initUserNoteEditor(root, { reminderControl: headerActions?.querySelector('[data-user-note-reminder]') });
    const footerActions = root.querySelector('.user-note-edit-actions');
    const saveActions = fromOverview ? footerActions : headerActions;
    footerActions?.querySelector('[data-user-note-cancel]')?.addEventListener('click', renderRead);
    saveActions?.querySelector('[data-user-note-save]')?.addEventListener('click', async (event) => {
      const form = root.querySelector('[data-user-note-edit-form]');
      const patch = readUserNoteEditor(form, {
        currentContext: current.context || { scope: 'account' },
        targetSource,
        fallbackDate: current.date,
      });
      if (patch.error) return openNotice({ title: 'Напоминание', message: patch.error });
      if (!patch.title && !patch.text) return openNotice({ title: 'Заметка', message: 'Укажите наименование или текст заметки.' });
      const submit = event.currentTarget;
      submit.disabled = true;
      try {
        const updated = await noteActions.update(noteId, patch);
        if (!updated) throw new Error('Не удалось сохранить заметку.');
        current = updated;
        onSaved(updated);
        renderRead();
      } catch (error) {
        openNotice({ title: 'Не удалось сохранить заметку', message: String(error?.message || 'Сервер не подтвердил изменения.') });
        if (submit.isConnected) submit.disabled = false;
      }
    });
  };

  renderRead();
  return layer;
}
