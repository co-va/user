import { button } from '../buttons/index.js';
import { modal, mountModal } from '../modals/index.js';
import { actionBlock } from '../page/page.js';
import { timeSlots } from '../time/index.js';
import { setSurfaceHeaderActions, setV2ZHeaderRows } from '../v2/z-layout.js';
import { v2BackIcon } from '../v2/z-affordance.js';

const STEP_TITLES = {
  mode: 'Как оформить запись?',
  participants: 'Данные участников',
  workplace: 'Выбор пространства',
  procedures: 'Выбор процедур',
  date: 'Выбор даты',
  time: 'Выбор времени',
  contact: 'Выбор специалиста',
  confirmation: 'Подтверждение записи',
};

const TITLE_ALIASES = new Map([
  ['Выбор времени начала', 'Выбор времени С'],
  ['Выбор времени до скольки', 'Выбор времени До'],
]);

export function recordCreationStepTitle(step = '') {
  return STEP_TITLES[String(step || '')] || '';
}

function resolveRecordCreationTitle(step = '', title = '') {
  const explicit = String(title || '');
  if (TITLE_ALIASES.has(explicit)) return TITLE_ALIASES.get(explicit);
  return explicit || recordCreationStepTitle(step);
}

export function recordCreationTimeRows(items = [], {
  data = 'data-record-creation-time',
  empty = 'Времени нет.',
  selected = '',
} = {}) {
  const values = (Array.isArray(items) ? items : [])
    .map((item) => typeof item === 'object' ? { ...item } : { value: String(item || ''), label: String(item || '') })
    .map((item) => ({
      ...item,
      value: String(item.value ?? item.from ?? item.label ?? ''),
      label: String(item.label ?? item.value ?? item.from ?? ''),
    }))
    .filter((item) => item.value);
  if (!values.length) return `<div class="muted">${String(empty || 'Времени нет.')}</div>`;

  return timeSlots({
    values,
    selected,
    data,
    ariaLabel: 'Выбор времени',
  });
}

function flowMarkup({ bottomBack = false, headingInForm = false } = {}) {
  return `<div class="record-creation-flow" data-record-creation-flow${headingInForm ? ' data-record-heading-in-form' : ''}>
    ${headingInForm ? '' : `<div class="modal-title record-creation-flow__title">
      ${bottomBack ? `<button type="button" class="record-creation-flow__back" data-record-creation-x-back aria-label="Назад">${v2BackIcon()}</button>` : ''}
      <div data-record-creation-step-header></div>
      <h2 data-record-creation-title></h2>
    </div>`}
    <div class="record-creation-flow__body" data-record-creation-body></div>
    <div class="record-creation-flow__action" data-record-creation-action></div>
  </div>`;
}

export function openRecordCreationOwner({
  onCancel = () => {},
  surfaceRoot = null,
  bodyRoot = null,
  variant = 'q',
  bottomTitle = '',
  journalLayout = false,
  bottomBack = false,
  headingInForm = false,
} = {}) {
  const inline = Boolean(surfaceRoot && bodyRoot);
  const bottom = !inline && variant === 'x';
  const technical = !inline && variant === 'technical';
  const internalActions = bottom || technical;
  let layer = null;
  let savedHeader = null;
  let savedBody = null;
  let inlineHeaderHost = null;
  let inlineDismissControl = null;
  let inlineDismissHandler = null;
  const previousInlineBack = inline ? surfaceRoot?.v2Back : null;

  if (inline) {
    inlineHeaderHost = surfaceRoot.querySelector?.(':scope > [data-v2-z-header] > [data-v2-z-header-content]') || null;
    if (!inlineHeaderHost) return null;
    savedHeader = document.createDocumentFragment();
    while (inlineHeaderHost.firstChild) savedHeader.append(inlineHeaderHost.firstChild);
    savedBody = document.createDocumentFragment();
    while (bodyRoot.firstChild) savedBody.append(bodyRoot.firstChild);
    bodyRoot.innerHTML = flowMarkup({ headingInForm });
    layer = bodyRoot;
  } else {
    layer = mountModal(document.body, modal(flowMarkup({ bottomBack: internalActions && bottomBack, headingInForm }), {
      variant: technical ? 'technical' : bottom ? 'x' : 'q',
      surface: technical ? '' : 'app',
      title: internalActions ? bottomTitle : '',
      className: technical ? 'record-creation-technical' : bottom ? (journalLayout ? 'record-creation-x' : 'user-overview-event-x') : 'record-creation-q',
    }));
  }
  if (!layer) return null;
  if (technical) {
    const paper = layer.querySelector('.v2-layer--technical');
    const back = paper?.querySelector('[data-record-creation-x-back]');
    const heading = paper?.querySelector('[data-record-creation-title]');
    const close = paper?.querySelector('[data-modal-close]');
    if (heading && close) {
      const header = document.createElement('header');
      header.className = 'v2-layer__technical-header';
      if (back) header.append(back);
      header.append(heading, close);
      paper.prepend(header);
    }
  }

  let committed = false;
  let closed = false;
  let busy = false;
  let backHandler = null;
  const originalClose = !inline
    ? (layer.v2Close?.bind(layer) || (() => layer.remove()))
    : null;

  const invokeBack = () => {
    if (busy) return true;
    if (typeof backHandler !== 'function') return false;
    return backHandler() !== false;
  };

  const restoreInline = () => {
    if (!inline || closed) return;
    closed = true;
    if (inlineDismissControl && inlineDismissHandler) inlineDismissControl.removeEventListener('click', inlineDismissHandler, true);
    if (surfaceRoot?.v2Back === invokeBack) surfaceRoot.v2Back = previousInlineBack || null;
    inlineHeaderHost.replaceChildren(savedHeader);
    bodyRoot.replaceChildren(savedBody);
  };

  const cancelInline = () => {
    if (!inline || closed || busy) return;
    restoreInline();
    if (!committed) onCancel?.();
  };

  const handleBackControl = (event) => {
    if (!invokeBack()) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  };

  if (inline) {
    surfaceRoot.v2Back = invokeBack;
    inlineDismissControl = surfaceRoot.querySelector?.(':scope > [data-v2-z-header] > [data-v2-z-dismiss]') || null;
    inlineDismissHandler = (event) => {
      if (handleBackControl(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancelInline();
    };
    inlineDismissControl?.addEventListener('click', inlineDismissHandler, true);
  } else {
    layer.v2Back = invokeBack;
    if (!technical) layer.querySelector('[data-modal-close]')?.addEventListener('click', handleBackControl, true);
    layer.querySelector('[data-record-creation-x-back]')?.addEventListener('click', (event) => {
      if (!handleBackControl(event)) layer.v2Close?.();
    });
    layer.v2Close = () => {
      if (!layer.isConnected || busy) return;
      const cancelled = !committed;
      originalClose();
      if (cancelled) onCancel?.();
    };
  }

  const headerHost = inline ? null : layer.querySelector('[data-v2-q-header-content]');
  const titleHost = layer.querySelector('[data-record-creation-title]');
  const titleWrap = layer.querySelector('.record-creation-flow__title');
  const bodyHost = layer.querySelector('[data-record-creation-body]');
  const actionHost = layer.querySelector('[data-record-creation-action]');
  const inlineStepHeaderHost = inline || internalActions ? layer.querySelector('[data-record-creation-step-header]') : null;
  if (headerHost && !headingInForm) {
    headerHost.innerHTML = '<div data-record-creation-shell-header></div><h2 class="v2-q-title" data-record-creation-header-title hidden></h2><div data-record-creation-step-header></div>';
  }
  const shellHeaderHost = headerHost?.querySelector('[data-record-creation-shell-header]') || null;
  const headerTitleHost = headerHost?.querySelector('[data-record-creation-header-title]') || null;
  const stepHeaderHost = inlineStepHeaderHost || headerHost?.querySelector('[data-record-creation-step-header]') || headerHost;

  const render = ({
    step = '',
    title = '',
    header = '',
    body = '',
    secondaryActions = [],
    action = null,
  } = {}) => {
    if (!bodyHost || !actionHost) return null;
    layer.dataset.recordCreationStep = String(step || '');
    const firstContactStep = step === 'mode' || (!technical && step === 'contact');
    const back = internalActions ? layer.querySelector('[data-record-creation-x-back]') : layer.querySelector('[data-modal-close]');
    if (back) back.hidden = firstContactStep;
    if (stepHeaderHost) stepHeaderHost.innerHTML = String(header || '');
    const resolvedTitle = title === false ? '' : resolveRecordCreationTitle(step, title);
    if (headerTitleHost) {
      headerTitleHost.textContent = resolvedTitle;
      headerTitleHost.hidden = !resolvedTitle;
      if (titleHost) titleHost.textContent = '';
      if (titleWrap) titleWrap.hidden = true;
    } else if (titleHost) {
      titleHost.textContent = resolvedTitle;
      if (titleWrap) titleWrap.hidden = technical ? !String(header || '').trim()
        : !(bottom && bottomBack && !firstContactStep) && !resolvedTitle && !String(header || '').trim();
    }
    bodyHost.innerHTML = body;

    const items = (Array.isArray(secondaryActions) ? secondaryActions : []).filter((item) => item?.label);
    if (action?.label) items.push({ ...action, primary: true });
    const destructive = (item) => ['danger', 'critical'].includes(item.variant);
    const renderButton = (item) => button(item.label, {
      data: item.data || (item.primary ? 'data-record-creation-primary' : ''),
      disabled: Boolean(item.disabled),
      variant: item.variant || (item.primary ? 'primary' : 'secondary'),
      className: 'ui-button--header-action',
    });
    const headerRow = setSurfaceHeaderActions(inline ? surfaceRoot : layer,
      internalActions ? '' : items.filter((item) => !destructive(item)).map(renderButton).join(''));
    const footer = (internalActions ? items : items.filter(destructive)).map(renderButton).join('');
    actionHost.innerHTML = footer ? actionBlock(footer, { className: internalActions ? 'user-event-x-actions' : 'ui-surface-destructive-actions' }) : '';
    const actionRoot = internalActions || destructive(action || {}) ? actionHost : headerRow;
    return {
      layer,
      header: stepHeaderHost,
      body: bodyHost,
      action: action?.label ? actionRoot?.querySelector(`[${action.data || 'data-record-creation-primary'}]`) || null : null,
    };
  };

  return {
    layer,
    render,
    setShellHeader(content = '') {
      if (headingInForm) return null;
      if (inline) {
        const existing = inlineHeaderHost.querySelector(':scope > [data-v2-header-actions]');
        const rows = setV2ZHeaderRows(surfaceRoot, [String(content || '')]);
        if (existing) inlineHeaderHost.append(existing);
        return rows[0] || null;
      }
      if (!shellHeaderHost) return null;
      shellHeaderHost.innerHTML = String(content || '');
      return shellHeaderHost;
    },
    setBackHandler(handler = null) {
      backHandler = typeof handler === 'function' ? handler : null;
    },
    setBusy(value) {
      busy = Boolean(value);
      const controls = inline
        ? [inlineDismissControl]
        : [...layer.querySelectorAll('[data-record-creation-x-back], [data-modal-close]')];
      controls.filter(Boolean).forEach(control => { control.disabled = busy; });
    },
    commit() {
      committed = true;
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('va-tools:record-creation-committed'));
      if (inline) restoreInline();
      else layer.v2Close?.();
    },
    close() {
      if (inline) cancelInline();
      else layer.v2Close?.();
    },
    isOpen() {
      return inline ? !closed && Boolean(bodyRoot.isConnected) : Boolean(layer.isConnected);
    },
  };
}
