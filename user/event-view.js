import { openPersonalReminderEditor, reminderMenuAction } from './personal-reminder.js';
import { initUserEventEditor, userEventEditorMarkup } from './event-editor.js';
import { actionBlock } from '../ui/page/page.js';
import { button } from '../ui/buttons/index.js';
import { modal, mountModal, openNotice, confirmRemoval } from '../ui/modals/index.js';
import { noteAttachmentStickers } from '../ui/note/index.js';
import { escapeHtml } from '../ui/utils/escape-html.js';
import { accountNoteActions, getAccountNotes } from '../core/note/account-owner.js';
import { openUserNoteView } from './note-view.js';

import { openAnchoredPicker } from '../ui/selectors/anchored.js';
import { setSurfaceHeaderActions } from '../ui/v2/z-layout.js';

let nextEventEditor = 0;

function minutes(value = '') {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function dateLabel(value = '') {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}.${match[2]}.${match[1].slice(-2)}` : String(value || '');
}

function notesForEvent(eventId = '') {
  const id = String(eventId || '');
  return getAccountNotes().filter((note) => note?.targetType === 'event' && String(note?.targetId || '') === id);
}

export function userEventSticker(event, { action = '', inlineMoment = false, interactive = false } = {}) {
  const color = /^#[0-9A-F]{6}$/i.test(String(event.color || '')) ? event.color : '#777A7D';
  const date = dateLabel(event.date || '');
  const time = [event.from, event.to].filter(Boolean).join('–');
  const moment = inlineMoment
    ? `<span class="note-sticker__date">${escapeHtml([date, time].filter(Boolean).join(' – '))}</span>`
    : `<span class="note-sticker__date">${escapeHtml(date)}</span><span class="note-sticker__date">${escapeHtml(time)}</span>`;
  const tag = interactive ? 'button' : 'article';
  const trigger = interactive ? ` type="button" data-user-event-sticker="${escapeHtml(String(event.id || ''))}"` : '';
  return `<${tag}${trigger} class="note-sticker note-sticker--event" style="--note-color:${escapeHtml(color)}">
    ${action}
    <strong class="note-sticker__title">${escapeHtml(event.title || 'Событие')}</strong>
    ${event.description ? `<div class="note-sticker__text">${escapeHtml(event.description)}</div>` : ''}
    <div class="event-sticker__meta">${moment}</div>
  </${tag}>`;
}

export function openUserEventPreviewS(event) {
  return mountUserEventPreview(event);
}

export function openUserEventPreviewX(event, options) {
  return mountUserEventPreview(event, options);
}

function mountUserEventPreview(event, { eventActions, onChanged = () => {} } = {}) {
  if (!event) return null;
  const action = eventActions && event.id ? button('<span aria-hidden="true">⋯</span>', {
    className: 'ui-button--header-action ui-button--header-icon user-event-preview__menu',
    data: 'data-user-event-preview-menu aria-expanded="false"', aria: 'Действия события',
  }) : '';
  const layer = mountModal(document.body, modal(userEventSticker(event, { action, inlineMoment: true }), {
    variant: action ? 'x' : 's', surface: 'app', title: 'Событие',
    className: action ? 'user-event-preview' : 'user-event-preview user-overview-event-preview-s',
  }));
  const control = layer?.querySelector('[data-user-event-preview-menu]');
  control?.addEventListener('click', () => openUserEventActions(control, event, {
    eventActions,
    onChanged: () => { layer.v2Close?.(); onChanged(); },
  }));
  return layer;
}

export function confirmUserEventRemoval(eventId, eventActions, onRemoved) {
  return confirmRemoval({
    title: 'Удалить событие?',
    onConfirm: async () => {
      if (!await eventActions.remove(eventId)) throw new Error('Не удалось удалить событие.');
    },
    onRemoved,
  });
}

const EVENT_EDIT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h8M4 20l4-.8L20 7.3 16.7 4 4.8 15.9 4 20ZM14.8 5.9l3.3 3.3"/></svg>';

export function openUserEventActions(control, event, { eventActions, onChanged = () => {}, clipRoot } = {}) {
  const id = String(event?.id || '');
  if (!id) return null;
  const panel = openAnchoredPicker(control, `
    <button type="button" class="user-h-option" data-history-action="edit">${EVENT_EDIT_ICON}<span>Редактировать</span></button>
    ${reminderMenuAction(event.reminder?.enabled ?? true)}
    <button type="button" class="user-h-option is-danger" data-history-action="delete"><span>Удалить</span></button>
  `, { label: 'Действия события', minWidth: 188, list: true, clipRoot });
  if (!panel) return null;
  panel.querySelector('button')?.focus({ preventScroll: true });
  panel.addEventListener('click', (click) => {
    const action = click.target.closest('[data-history-action]')?.dataset.historyAction;
    if (!action) return;
    panel.closePicker();
    if (action === 'edit') openUserEventView(id, { eventActions, onClose: onChanged, editImmediately: true, chooseDate: true });
    if (action === 'remind') openPersonalReminderEditor({
      kind: 'event', date: event.date, from: event.from, initial: event.reminder,
      save: (reminder) => eventActions.update(id, { reminder }),
      onSaved: () => onChanged(),
    });
    if (action === 'delete') confirmUserEventRemoval(id, eventActions, onChanged);
  });
  return panel;
}

export function openUserEventView(eventOrId, { eventActions, onClose = () => {}, editImmediately = false, chooseDate = false } = {}) {
  if (!eventActions?.read || !eventActions?.update || !eventActions?.remove) return null;
  const eventId = String(typeof eventOrId === 'object' ? eventOrId?.id : eventOrId || '');
  let current = eventActions.read(eventId);
  if (!current) return null;

  const layer = mountModal(document.body, modal('<div data-user-event-view></div>', {
    variant: chooseDate ? 'x' : 'q',
    surface: 'app',
    className: chooseDate ? 'user-overview-event-x' : 'user-event-detail-q',
  }));
  if (!layer) return null;
  layer.setAttribute('aria-label', 'Событие');
  const close = layer.v2Close?.bind(layer);
  if (close) layer.v2Close = () => { if (layer.isConnected) { close(); onClose(); } };
  const host = () => layer.querySelector('[data-user-event-view]');
  const formId = `user-event-edit-${++nextEventEditor}`;
  const actionsFor = (root, content) => {
    if (!chooseDate) return setSurfaceHeaderActions(layer, content);
    const footer = root.querySelector('[data-user-event-x-actions]');
    if (footer) footer.innerHTML = content;
    return footer;
  };
  const xActions = chooseDate ? '<div class="user-event-x-actions" data-user-event-x-actions></div>' : '';
  const xTitle = chooseDate ? '<div class="modal-title"><h2>Событие</h2></div>' : '';

  const removalAction = () => actionBlock(button('Удалить', { variant: 'danger', className: 'ui-button--header-action', data: 'data-user-event-delete' }), { className: 'ui-surface-destructive-actions' });
  const bindRemoval = (root) => {
    root.querySelector('[data-user-event-delete]')?.addEventListener('click', () =>
      confirmUserEventRemoval(eventId, eventActions, () => layer.v2Close?.()));
  };

  const bindAttachedNotes = (root, attachedNotes, refresh) => {
    root.querySelectorAll('[data-note-attachment]').forEach((node) => node.addEventListener('click', () => {
      const noteId = String(node.dataset.noteAttachment || '');
      const note = attachedNotes.find((item) => String(item?.id || '') === noteId);
      if (!note) return;
      openUserNoteView(note, {
        noteActions: accountNoteActions,
        onSaved: refresh,
        onDeleted: refresh,
      });
    }));
  };

  const renderRead = () => {
    current = eventActions.read(eventId);
    const root = host();
    if (!root || !current) return;
    const attachedNotes = notesForEvent(eventId);
    root.innerHTML = `${xTitle}<section class="note-detail event-detail">
      ${userEventSticker(current)}
      ${noteAttachmentStickers(attachedNotes)}
    </section>
    ${removalAction()}${xActions}`;
    const actions = actionsFor(root, button('Изменить', { className: 'ui-button--header-action', data: 'data-user-event-edit' }));
    actions?.querySelector('[data-user-event-edit]')?.addEventListener('click', renderEdit);
    bindAttachedNotes(root, attachedNotes, renderRead);
    bindRemoval(root);
  };

  const renderEdit = () => {
    current = eventActions.read(eventId);
    const root = host();
    if (!root || !current) return;
    root.innerHTML = `${userEventEditorMarkup(current, `id="${formId}" data-user-event-edit-form`)}
      ${editImmediately ? '<div data-user-event-edit-notes></div>' + removalAction() : ''}${xActions}`;
    if (editImmediately) {
      bindRemoval(root);
      const noteHost = root.querySelector('[data-user-event-edit-notes]');
      const syncNotes = () => {
        if (!noteHost?.isConnected) return;
        const attachedNotes = notesForEvent(eventId);
        noteHost.innerHTML = noteAttachmentStickers(attachedNotes);
        bindAttachedNotes(noteHost, attachedNotes, syncNotes);
      };
      syncNotes();
    }
    const form = root.querySelector('[data-user-event-edit-form]');
    const readReminder = initUserEventEditor(form, current.reminder);
    const actions = actionsFor(root, [
      chooseDate ? '' : button('Отмена', { variant: 'outline', className: 'ui-button--header-action', data: 'data-user-event-cancel' }),
      button('Сохранить', { type: 'submit', className: 'ui-button--header-action', data: `form="${formId}" data-user-event-save` }),
    ].join(''));
    actions?.querySelector('[data-user-event-cancel]')?.addEventListener('click', () => {
      if (editImmediately) layer.v2Close?.();
      else renderRead();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const date = String(data.get('date') || '').slice(0, 10);
      const title = String(data.get('title') || '').trim();
      const from = String(data.get('from') || '').slice(0, 5);
      const to = String(data.get('to') || '').slice(0, 5);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return openNotice({ title: 'Событие', message: 'Укажите дату события.' });
      if (!title) return openNotice({ title: 'Событие', message: 'Укажите наименование события.' });
      const start = minutes(from), end = minutes(to);
      if (start == null || end == null || end <= start) return openNotice({ title: 'Событие', message: 'Проверьте время события.' });
      const submit = actions?.querySelector('[data-user-event-save]');
      if (submit?.disabled) return;
      if (submit) submit.disabled = true;
      try {
        await eventActions.update(eventId, {
          date,
          title,
          description: String(data.get('description') || '').trim(),
          from,
          to,
          reminder: readReminder(),
          color: String(data.get('color') || '#777A7D'),
        });
        if (editImmediately || chooseDate) layer.v2Close?.();
        else renderRead();
      } catch (error) {
        openNotice({ title: 'Не удалось сохранить событие', message: String(error?.message || 'Сервер не подтвердил изменения.') });
        if (submit?.isConnected) submit.disabled = false;
      }
    });
  };

  if (editImmediately) renderEdit();
  else renderRead();
  return layer;
}
