import { escapeHtml } from '../ui/utils/escape-html.js';
import {
  durationText,
  emptyState,
  initCalendar,
  initMultiSelect,
  openNotice,
  openRecordCreationOwner,
  recordCreationTimeRows,
  recordProcedureList,
} from '../ui/user-ui.js';

function dateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || '').slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function selectionEntry(provider, raw, workplaceId) {
  return {
    id: provider.procedureId(raw),
    name: provider.procedureName(raw),
    cost: provider.procedureCost(raw, workplaceId),
    priceText: provider.procedurePriceText?.(raw, workplaceId) || '',
    duration: provider.procedureDuration(raw),
    raw,
  };
}

export function openRecords({
  workplaceId = '',
  date = '',
  procedures = [],
  participants = [],
  provider = {},
  creationOwner = null,
  onCreated = () => {},
  onCancel = () => {},
  stepBack = false,
  onBackFromStart = null,
} = {}) {
  const source = provider;
  const state = {
    workplaceId: String(workplaceId || ''),
    date: date ? dateKey(date) : '',
    from: '',
    to: '',
    procedures: Array.isArray(procedures) ? procedures.map((entry) => ({ ...entry })) : [],
    participants: participants.map((person) => ({ ...person, procedures: [] })),
    // Quote is created on selection changes, never by the preview renderer.
    quote: typeof source.quote === 'function' ? source.quote(procedures, workplaceId) : null,
  };

  const owner = creationOwner || openRecordCreationOwner({ onCancel });
  if (!owner) return null;
  const backEnabled = Boolean(stepBack);
  const stepHistory = [];
  let restoringHistory = false;
  let currentRenderer = null;
  let procedureController = null;
  let creating = false;

  const stateSnapshot = () => ({
    ...state,
    procedures: state.procedures.map((item) => ({ ...item })),
    participants: state.participants.map((person) => ({ ...person, procedures: person.procedures.map((item) => ({ ...item })) })),
  });

  const restoreState = (snapshot = {}) => {
    Object.assign(state, {
      ...snapshot,
      procedures: (snapshot.procedures || []).map((item) => ({ ...item })),
      participants: (snapshot.participants || []).map((person) => ({ ...person, procedures: person.procedures.map((item) => ({ ...item })) })),
    });
  };

  const enterStep = (step, renderer) => {
    currentRenderer = renderer;
    if (!backEnabled) return;
    if (restoringHistory) {
      restoringHistory = false;
      return;
    }
    const current = stepHistory.at(-1);
    if (current?.step === step && current?.renderer === renderer) return;
    stepHistory.push({ step, renderer, snapshot: stateSnapshot() });
  };

  const renderProcedures = (index = 0) => {
    enterStep('procedures-' + index, () => renderProcedures(index));
    const participant = state.participants[index];
    const available = source.procedures(state.workplaceId);
    const selected = new Map((participant?.procedures || state.procedures).map((entry) => [String(entry.id || ''), entry]));
    const commitSelection = () => {
      if (participant) participant.procedures = [...selected.values()];
      state.procedures = participant ? state.participants.flatMap((person) => person.procedures) : [...selected.values()];
      if (typeof source.quote === 'function') state.quote = source.quote(state.procedures, state.workplaceId);
    };
    const body = recordProcedureList(available.map((item) => ({
      id: source.procedureId(item),
      name: source.procedureName(item),
      durationText: durationText(source.procedureDuration(item)),
      costText: typeof source.procedurePriceText === 'function'
        ? source.procedurePriceText(item, state.workplaceId)
        : (source.procedureCost(item, state.workplaceId) !== ''
          ? `${source.procedureCost(item, state.workplaceId)} ₽` : ''),
    })), {
      data: 'data-records-procedure',
      selected: [...selected.keys()],
      empty: 'Для этого рабочего пространства процедуры не настроены.',
    });
    const view = owner.render({
      step: 'procedures',
      body: (participant ? `<p class="record-booking-person-name">${escapeHtml(participant.name)}</p>` : '') + body,
      action: { label: 'Далее', data: 'data-records-procedures-next', disabled: selected.size === 0 },
    });
    procedureController?.destroy?.();
    procedureController = initMultiSelect(view?.body, {
      selectedValues: [...selected.keys()],
      selector: '[data-records-procedure]',
      valueAttribute: 'recordsProcedure',
      onChange: (values) => {
        const next = new Map();
        values.forEach((id) => {
          const raw = available.find((item) => source.procedureId(item) === String(id));
          if (raw) next.set(String(id), selected.get(String(id)) || selectionEntry(source, raw, state.workplaceId));
        });
        selected.clear();
        next.forEach((value, key) => selected.set(key, value));
        commitSelection();
        const nextButton = view?.action;
        if (nextButton) nextButton.disabled = selected.size === 0;
      },
    });
    view?.action?.addEventListener('click', () => {
      if (!selected.size) return;
      commitSelection();
      if (backEnabled && stepHistory.at(-1)) stepHistory.at(-1).snapshot = stateSnapshot();
      if (participant && index + 1 < state.participants.length) renderProcedures(index + 1);
      else renderDates();
    });
  };

  const renderDates = () => {
    enterStep('date', renderDates);
    const dates = source.workingDates(state.workplaceId);
    const selectedDate = state.date ? new Date(`${state.date}T00:00:00`) : new Date();
    const view = owner.render({
      step: 'date',
      body: dates.length
        ? '<div data-records-calendar></div>'
        : emptyState('Свободных дат нет', 'В графике пока нет доступных дат.'),
    });
    const calendar = view?.body?.querySelector('[data-records-calendar]');
    if (!calendar) return;
    initCalendar(calendar, {
      month: new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1),
      selectedValue: state.date || '',
      workingDates: dates,
      compact: true,
      onDateSelect: (value) => {
        if (!dates.includes(value)) return;
        state.date = value;
        state.from = '';
        state.to = '';
        renderTimes();
      },
    });
  };

  const renderTimes = () => {
    enterStep('time', renderTimes);
    const rows = source.timeRows({
      workplaceId: state.workplaceId,
      date: state.date,
      procedures: state.procedures,
      state,
    });
    const view = owner.render({
      step: 'time',
      body: `<div class="record-screen record-screen--time">${rows.length
        ? recordCreationTimeRows(rows, { data: 'data-records-time', selected: state.from })
        : emptyState('Свободного времени нет', 'На эту дату нет доступного времени.')}</div>`,
    });
    view?.body?.querySelectorAll('[data-records-time]:not(:disabled)').forEach((node) => node.addEventListener('click', () => {
      const value = String(node.dataset.recordsTime || '');
      if (!value) return;
      const row = rows.find((item) => String(item.value ?? item.from ?? '') === value);
      state.from = value;
      state.to = String(row?.to || '');
      renderConfirmation();
    }));
  };

  const renderConfirmation = () => {
    enterStep('confirmation', renderConfirmation);
    const snapshot = stateSnapshot();
    const draw = (quote, pending = false) => owner.render({
      step: 'confirmation',
      body: (source.confirmation?.(snapshot, quote) || '') + (pending
        ? '<p class="record-contact-query__status" role="status">Уточняем итог…</p>' : ''),
      action: { label: 'Подтвердить', data: 'data-records-confirm', disabled: pending },
    });
    const bindSave = (view) => {
      view?.action?.addEventListener('click', async (event) => {
        const submit = event.currentTarget;
        if (!submit || !submit.isConnected || creating) return;
        const submitted = stateSnapshot();
        creating = true;
        owner.setBusy?.(true);
        submit.dataset.recordsBusy = 'true';
        submit.disabled = true;
        submit.setAttribute('aria-busy', 'true');
        const release = () => {
          creating = false;
          owner.setBusy?.(false);
          if (!submit.isConnected) return;
          delete submit.dataset.recordsBusy;
          submit.disabled = false;
          submit.removeAttribute('aria-busy');
        };
        try {
          const saved = await source.create(submitted);
          if (!saved) return;
          procedureController?.destroy?.();
          release();
          owner.commit();
          onCreated(saved, submitted);
        } catch (error) {
          if (!owner.isOpen()) return;
          if (source.onCreateError) await source.onCreateError(error, submitted, { renderTimes, renderConfirmation });
          else openNotice({ title: 'Запись недоступна', message: 'Не удалось создать.' });
        } finally {
          release();
        }
      });
    };
    if (!source.loadQuote) { bindSave(draw(null)); return; }
    const pending = draw(null, true);
    const complete = (quote) => {
      if (owner.isOpen() && pending?.action?.isConnected) bindSave(draw(quote));
    };
    void source.loadQuote(snapshot).then(complete, () => complete(null));
  };

  const backFromCurrentStep = () => {
    if (creating) return true;
    if (!backEnabled) return false;
    if (stepHistory.length > 1) {
      stepHistory.pop();
      const previous = stepHistory.at(-1);
      if (!previous?.renderer) return false;
      restoreState(previous.snapshot);
      restoringHistory = true;
      previous.renderer();
      return true;
    }
    if (typeof onBackFromStart === 'function') return onBackFromStart(stateSnapshot()) !== false;
    owner.close();
    return true;
  };

  const start = () => {
    if (!state.workplaceId) {
      openNotice({ title: 'Запись недоступна', message: 'Рабочее пространство не выбрано.' });
      owner.close();
      return;
    }
    if (state.participants.length || !state.procedures.length) renderProcedures();
    else if (!state.date) renderDates();
    else if (!state.from) renderTimes();
    else renderConfirmation();
  };

  owner.resumeRecord = () => {
    if (creating) return;
    owner.setBackHandler?.(backEnabled ? backFromCurrentStep : null);
    currentRenderer?.();
  };
  owner.getRecordState = stateSnapshot;
  owner.setBackHandler?.(backEnabled ? backFromCurrentStep : null);
  start();
  return owner;
}
