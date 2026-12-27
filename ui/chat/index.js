import { button, attachmentIcon } from '../buttons/index.js';
import { escapeHtml } from '../utils/escape-html.js';
import { openNotice } from '../modals/index.js';

function text(value = '') {
  return escapeHtml(String(value ?? ''));
}

function attachmentMarkup(attachment = {}) {
  const dataUrl = String(attachment?.dataUrl || '').trim();
  const type = String(attachment?.type || '').toLowerCase();
  const name = text(attachment?.name || 'Вложение');
  if (type.startsWith('image/') && dataUrl.startsWith('data:image/')) {
    return `<a class="message-attachment message-attachment--image" href="${text(dataUrl)}" target="_blank" rel="noopener" aria-label="Открыть ${name}"><img src="${text(dataUrl)}" alt="${name}"></a>`;
  }
  if (type.startsWith('video/') && dataUrl.startsWith('data:video/')) {
    return `<video class="message-attachment message-attachment--video" controls preload="metadata"><source src="${text(dataUrl)}" type="${text(type)}"></video>`;
  }
  if (type === 'application/pdf' && dataUrl.startsWith('data:application/pdf')) {
    return `<a class="message-attachment message-attachment--file" href="${text(dataUrl)}" target="_blank" rel="noopener" aria-label="Открыть ${name}"><strong>PDF</strong><span>${name}</span></a>`;
  }
  return '';
}

function messageStatusMarkup(message = {}, outgoing = false, system = false) {
  if (!outgoing || system) return '';
  const status = String(message.status || '').trim().toLowerCase();
  const failed = Boolean(message.failedAt) || status === 'failed';
  const read = Boolean(message.readAt) || status === 'read';
  const delivered = Boolean(message.deliveredAt) || status === 'delivered';
  const sent = Boolean(message.sentAt) || ['sent', 'delivered', 'read'].includes(status);
  if (status==='unknown'||status==='processing') {
    const label=status==='unknown'?'Результат не подтверждён':'Отправляется';
    return `<span class="message-bubble__status" role="img" aria-label="${label}" title="${label}">${status==='unknown'?'?':'…'}</span>`;
  }
  if (failed) {
    return '<span class="message-bubble__status message-bubble__status--failed" role="img" aria-label="Не отправлено" title="Не отправлено">!</span>';
  }
  if (read) {
    return '<span class="message-bubble__status message-bubble__status--read" role="img" aria-label="Прочитано" title="Прочитано"><span class="message-bubble__status-tick message-bubble__status-tick--read-primary">✓</span><span class="message-bubble__status-tick message-bubble__status-tick--read-secondary">✓</span></span>';
  }
  if (delivered) {
    return '<span class="message-bubble__status message-bubble__status--delivered" role="img" aria-label="Доставлено" title="Доставлено"><span class="message-bubble__status-tick">✓</span><span class="message-bubble__status-tick">✓</span></span>';
  }
  if (sent) {
    return '<span class="message-bubble__status message-bubble__status--sent" role="img" aria-label="Отправлено" title="Отправлено">✓</span>';
  }
  return '';
}

function reactionsMarkup(message = {}) {
  const values = Array.isArray(message.reactions) ? message.reactions : [];
  const counts = new Map();
  values.forEach((reaction) => {
    const emoji = String(reaction?.emoji || '').trim();
    if (!emoji) return;
    counts.set(emoji, (counts.get(emoji) || 0) + 1);
  });
  if (!counts.size) return '';
  return `<div class="message-bubble__reactions">${[...counts.entries()].map(([emoji, count]) => `<span class="message-bubble__reaction">${text(emoji)}${count > 1 ? ` ${count}` : ''}</span>`).join('')}</div>`;
}

function pollMarkup(message = {}) {
  const poll = message?.poll && typeof message.poll === 'object' ? message.poll : null;
  const options = Array.isArray(poll?.options) ? poll.options : [];
  if (!poll || !options.length) return '';
  return `<div class="message-poll" data-message-poll>${options.map((option) => {
    const votes = Array.isArray(option?.votes) ? option.votes.length : 0;
    return `<button type="button" class="message-poll__option" data-message-poll-option="${text(option?.id || '')}"><span>${text(option?.label || '')}</span><strong>${votes}</strong></button>`;
  }).join('')}</div>`;
}

export function messageBubble(message = {}, { viewer = 'account' } = {}) {
  const direction = String(message.direction || '').toLowerCase();
  const system = direction === 'system' || String(message.kind || '').toLowerCase() === 'system';
  const outgoing = viewer === 'profile' ? direction === 'outbound' : direction === 'inbound';
  const classes = ['message-bubble', system ? 'message-bubble--system' : outgoing ? 'message-bubble--outgoing' : 'message-bubble--incoming'].join(' ');
  const time = message.time || message.createdAt || '';
  const deleted = Boolean(message.deleted || message.deletedAt);
  const attachments = deleted ? '' : (Array.isArray(message.attachments) ? message.attachments : []).map(attachmentMarkup).filter(Boolean).join('');
  const body = deleted ? 'Сообщение удалено' : text(message.body || '').replaceAll('\n', '<br>');
  const status = messageStatusMarkup(message, outgoing, system);
  const channel=String(message.channel||'').toUpperCase();
  const channelLabel=!system&&channel==='EMAIL'?'Email':!system&&channel==='TELEGRAM'?'Telegram':'';
  const transport=channelLabel?`<span class="message-bubble__time">${channelLabel}</span>`:'';
  const edited = !deleted && message.editedAt ? '<span class="message-bubble__edited">изменено</span>' : '';
  const meta = time || status || edited || transport ? `<span class="message-bubble__meta">${transport}${edited}${time ? `<span class="message-bubble__time">${text(time)}</span>` : ''}${status}</span>` : '';
  const reply = !deleted && message.replyToId
    ? `<div class="message-bubble__reply"><strong>Ответ</strong><span>${text(message.replyPreview || 'Сообщение')}</span></div>`
    : '';
  const forwarded = !deleted && message.forwardedFromId ? '<div class="message-bubble__forwarded">Переслано</div>' : '';
  const poll = deleted ? '' : pollMarkup(message);
  const reactions = deleted ? '' : reactionsMarkup(message);
  return `<div class="${classes}${deleted ? ' message-bubble--deleted' : ''}" data-message-id="${text(message.id || '')}">${forwarded}${reply}${attachments ? `<div class="message-bubble__attachments">${attachments}</div>` : ''}${body ? `<div class="message-bubble__body">${body}</div>` : ''}${poll}${reactions}${meta}</div>`;
}

export function messageThread(messages = [], options = {}) {
  const values = Array.isArray(messages) ? messages : [];
  const byId = new Map(values.map((message) => [String(message?.id || ''), message]));
  return `<div class="message-thread" data-message-thread>${values.map((message) => {
    const replied = message?.replyToId ? byId.get(String(message.replyToId)) : null;
    return messageBubble({ ...message, replyPreview: replied?.body || '' }, options);
  }).join('')}</div>`;
}

export function bindMessageActivation(node, onActivate, { delay = 480 } = {}) {
  if (!node || typeof onActivate !== 'function') return () => {};
  let timer = 0;
  let longPressed = false;
  const ignored = (event) => Boolean(event?.target?.closest?.('a,video,button,input,textarea'));
  const open = (event) => {
    if (!ignored(event)) onActivate(event);
  };
  const click = (event) => {
    if (longPressed) {
      longPressed = false;
      return;
    }
    open(event);
  };
  const pointerDown = (event) => {
    if (ignored(event)) return;
    longPressed = false;
    timer = window.setTimeout(() => {
      longPressed = true;
      open(event);
    }, delay);
  };
  const cancel = () => {
    if (timer) window.clearTimeout(timer);
    timer = 0;
  };
  node.addEventListener('click', click);
  node.addEventListener('pointerdown', pointerDown);
  node.addEventListener('pointerup', cancel);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('pointerleave', cancel);
  return () => {
    cancel();
    node.removeEventListener('click', click);
    node.removeEventListener('pointerdown', pointerDown);
    node.removeEventListener('pointerup', cancel);
    node.removeEventListener('pointercancel', cancel);
    node.removeEventListener('pointerleave', cancel);
  };
}

async function fileAttachment(file, allowedTypes = null) {
  if (!(file instanceof File)) return null;
  const type=String(file.type||'').toLowerCase();
  if(allowedTypes?!allowedTypes.includes(type):! /^(image|video)\//i.test(type)&&type!=='application/pdf'){
    throw new Error(allowedTypes?'Для поддержки доступны PNG, JPEG, WebP, GIF, PDF, MP4, MOV и WebM':'Можно прикрепить фото, видео или PDF');
  }
  if (file.size > 8 * 1024 * 1024) throw new Error('Один файл должен быть не больше 8 МБ');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });
  return { name: file.name || 'Файл', type: file.type || '', size: file.size || 0, dataUrl };
}

export function bindMessageAttachments(form, {allowedTypes=null}={}) {
  const selected = [];
  let attachmentRevision=0;
  let pickerCaret=null;
  const input = form?.querySelector('[data-message-attachment-input]');
  const textarea = form?.querySelector('.message-composer__input');
  if(input&&allowedTypes)input.accept=allowedTypes.join(',');
  const trigger = form?.querySelector('[data-message-attachment]');
  const preview = form?.querySelector('[data-message-attachment-preview]');
  const keepDraftFocus=event=>{
    // Clicking an attachment action while typing must not send focus to the
    // file input or the tray (Safari can then paint its caret at the old row).
    if(document.activeElement===textarea)event.preventDefault();
  };
  const draftCaret=()=>document.activeElement===textarea
    ? {start:textarea.selectionStart,end:textarea.selectionEnd,direction:textarea.selectionDirection}
    : null;
  const restoreDraftCaret=caret=>{
    if(!caret||!textarea?.isConnected||textarea.readOnly||textarea.disabled)return;
    const active=document.activeElement;
    if(active!==textarea&&active!==trigger&&active!==input&&active!==document.body&&!preview?.contains(active))return;
    if(active!==textarea)textarea.focus({preventScroll:true});
    textarea.setSelectionRange(caret.start,caret.end,caret.direction||'none');
  };
  const redraw = () => {
    if (!preview) return;
    preview.innerHTML = selected.map((item,index) => {
      const name=text(item.name||'Медиа');
      const url=String(item.dataUrl||'');
      const isImage=/^image\//i.test(String(item.type||''))&&/^data:image\/[a-z0-9.+-]+;base64,/i.test(url);
      const thumb=isImage?`<img class="message-composer__attachment-thumb" src="${text(url)}" alt="">`:'';
      return `<span class="message-composer__attachment-chip">${thumb}<span class="message-composer__attachment-name">${name}</span><button type="button" class="message-composer__attachment-remove" data-message-attachment-remove="${index}" aria-label="Удалить вложение ${name}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></span>`;
    }).join('');
  };
  trigger?.addEventListener('pointerdown',keepDraftFocus);
  trigger?.addEventListener('click', () => {
    pickerCaret=draftCaret();
    input?.click();
  });
  input?.addEventListener('cancel',()=>{
    restoreDraftCaret(pickerCaret);
    pickerCaret=null;
  });
  preview?.addEventListener('pointerdown',event=>{
    if(event.target.closest('[data-message-attachment-remove]'))keepDraftFocus(event);
  });
  preview?.addEventListener('click',event=>{
    const button=event.target.closest('[data-message-attachment-remove]');
    if(!button||form?.dataset.attachmentsLoading==='true')return;
    const index=Number(button.dataset.messageAttachmentRemove);
    if(!Number.isInteger(index)||index<0||index>=selected.length)return;
    const caret=draftCaret();
    selected.splice(index,1);
    redraw();
    restoreDraftCaret(caret);
  });
  input?.addEventListener('change', async () => {
    const chosen=[...(input.files||[])];
    // Cancelling the native camera/gallery must leave the existing draft.
    const caret=pickerCaret||draftCaret();
    pickerCaret=null;
    restoreDraftCaret(caret);
    if(!chosen.length)return;
    input.value='';
    const revision=++attachmentRevision;
    const send=form?.querySelector('[data-message-send]');
    const files = chosen.slice(0, 3);
    if(send)send.disabled=true;
    if(form)form.dataset.attachmentsLoading='true';
    try {
      if(allowedTypes&&chosen.length>3)throw new Error('Можно прикрепить не более трёх файлов');
      const next = (await Promise.all(files.map(file=>fileAttachment(file,allowedTypes)))).filter(Boolean);
      if(revision!==attachmentRevision)return;
      selected.splice(0, selected.length, ...next);
      redraw();
    } catch (error) {
      if(revision!==attachmentRevision)return;
      openNotice({
        title: 'Файл не прикреплён',
        message: error instanceof Error ? error.message : 'Не удалось прикрепить файл',
        action: 'Закрыть',
        variant: 'technical',
      });
    } finally {
      if(revision===attachmentRevision){if(form)delete form.dataset.attachmentsLoading;if(send)send.disabled=false;}
    }
  });
  const get=()=>[...selected];
  get.set=(items)=>{
    ++attachmentRevision;
    pickerCaret=null;
    if(input)input.value='';
    selected.splice(0,selected.length,...items);redraw();
  };
  return get;
}

export function initMessageComposer(root = document) {
  root.querySelectorAll?.('[data-message-composer]').forEach((form) => {
    const input = form.querySelector('.message-composer__input');
    if (!input || input.dataset.messageComposerReady === 'true') return;
    input.dataset.messageComposerReady = 'true';
    const resize = () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 116)}px`;
      input.style.overflowY = input.scrollHeight > 116 ? 'auto' : 'hidden';
    };
    input.addEventListener('input', resize);
    requestAnimationFrame(resize);
  });
}

export function messageComposer({
  placeholder = 'Написать сообщение...',
  data = 'data-message-composer',
  sendData = 'data-message-send',
  attachments = false,
  attachmentTrigger = 'composer',
} = {}) {
  const externalAttachmentTrigger = attachments && attachmentTrigger === 'external';
  const classes = [
    'message-composer',
    attachments && !externalAttachmentTrigger ? 'message-composer--with-attachments' : 'message-composer--plain',
  ].filter(Boolean).join(' ');
  return `<form class="${classes}" ${data}>${attachments ? `<input type="file" accept="image/*,video/*,application/pdf,.pdf" multiple data-message-attachment-input hidden tabindex="-1"><div class="message-composer__attachments" data-message-attachment-preview></div><button type="button" class="message-composer__attach${externalAttachmentTrigger ? ' sr-only' : ''}" data-message-attachment aria-label="Прикрепить файл">${attachmentIcon()}</button>` : ''}<textarea class="message-composer__input" name="message" rows="1" placeholder="${text(placeholder)}" aria-label="${text(placeholder)}"></textarea>${button('➤', { className: 'message-composer__send', type: 'submit', data: sendData, aria: 'Отправить' })}</form>`;
}
