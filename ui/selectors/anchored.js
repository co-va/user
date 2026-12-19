let active = [];
let nextId = 0;

export function openAnchoredPicker(trigger, content, { kind = 'options', minWidth = 0, maxWidth = Infinity, label, list = false, clipRoot } = {}) {
  if (!trigger?.isConnected) return null;
  const parent = trigger.closest('[data-anchored-picker]');
  const owner = parent || trigger.closest('.v2-layer') || document.body;
  const same = active.find((entry) => entry.trigger === trigger);
  if (same) {
    same.close();
    return null;
  }
  while (active.length && active.at(-1).surface !== parent) active.at(-1).close(false);

  const surface = document.createElement('div');
  surface.className = 'ui-anchored-picker';
  surface.dataset.anchoredPicker = kind;
  surface.id = 'ui-anchored-picker-' + (++nextId);
  surface.setAttribute('role', list ? 'group' : 'dialog');
  surface.setAttribute('aria-label', label || trigger.getAttribute('aria-label') || 'Выбор значения');
  surface.tabIndex = -1;
  surface.innerHTML = content;
  owner.append(surface);

  const native = typeof surface.showPopover === 'function';
  if (native) surface.setAttribute('popover', 'manual');
  trigger.setAttribute('aria-expanded', 'true');
  trigger.setAttribute('aria-controls', surface.id);
  if (native) surface.showPopover();

  const events = new AbortController();
  const options = { capture: true, signal: events.signal };
  const vv = window.visualViewport;
  let frame = 0;
  let resize;
  let dom;
  const entry = { trigger, surface, close };
  active.push(entry);

  function close(restoreFocus = true) {
    const index = active.indexOf(entry);
    if (index < 0) return;
    while (active.length > index + 1) active.at(-1).close(false);
    active.pop();
    events.abort();
    resize?.disconnect();
    dom?.disconnect();
    cancelAnimationFrame(frame);
    surface.remove();
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-controls');
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
  }
  surface.closePicker = close;

  function position() {
    frame = 0;
    if (!trigger.isConnected || !surface.isConnected) return close(false);
    const anchor = trigger.getBoundingClientRect();
    const margin = 8, gap = 4;
    const left = (vv?.offsetLeft || 0) + margin;
    const top = (vv?.offsetTop || 0) + margin;
    const right = left + (vv?.width || document.documentElement.clientWidth) - margin * 2;
    const bottom = top + (vv?.height || window.innerHeight) - margin * 2;
    const clip = (clipRoot || trigger.closest('[data-v2-q-body]'))?.getBoundingClientRect();
    if (!anchor.width || anchor.bottom <= Math.max(top, clip?.top ?? top)
        || anchor.top >= Math.min(bottom, clip?.bottom ?? bottom)) return close(false);
    const width = Math.min(right - left, maxWidth, Math.max(minWidth, anchor.width));
    surface.style.width = width + 'px';
    surface.style.left = Math.max(left, Math.min(anchor.left, right - width)) + 'px';
    const below = Math.max(0, bottom - anchor.bottom - gap);
    const above = Math.max(0, anchor.top - top - gap);
    const desired = surface.scrollHeight + 2;
    const flip = below < desired && above > below;
    surface.style.maxHeight = (flip ? above : below) + 'px';
    surface.style.top = (flip ? anchor.top - gap - surface.offsetHeight : anchor.bottom + gap) + 'px';
  }
  function queuePosition(event) {
    if (event?.type === 'scroll' && surface.contains(event.target) && event.target !== vv) return;
    if (!frame) frame = requestAnimationFrame(position);
  }
  document.addEventListener('pointerdown', (event) => {
    if (surface.contains(event.target) || trigger.contains(event.target)) return;
    close(false);
  }, options);
  document.addEventListener('keydown', (event) => {
    if (active.at(-1) !== entry || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  }, options);
  window.addEventListener('scroll', queuePosition, options);
  window.addEventListener('resize', queuePosition, options);
  vv?.addEventListener('resize', queuePosition, options);
  vv?.addEventListener('scroll', queuePosition, options);
  resize = new ResizeObserver(queuePosition);
  resize.observe(trigger);
  resize.observe(surface);
  dom = new MutationObserver(queuePosition);
  dom.observe(document.body, { childList: true, subtree: true });
  position();
  return surface.isConnected ? surface : null;
}
