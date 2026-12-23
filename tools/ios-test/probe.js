/**
 * Runs inside the tested page (`serve.mjs` puts it into every HTML page). It evaluates what `run.mjs` asks for
 * (long polling, so it works the same in Safari and in the home screen app) and samples the layout in every frame.
 */
(() => {
  const id = Math.random().toString(36).slice(2);
  const round = (n) => Math.round(n * 10) / 10;
  const box = (selector) => {
    const r = document.querySelector(selector)?.getBoundingClientRect();
    return r ? { top: round(r.top), bottom: round(r.bottom) } : null;
  };
  let samples = [];
  let events = [];
  let last = '';

  function sample() {
    const vv = window.visualViewport;
    const field = document.querySelector('[data-composer-field], [data-page-footer] textarea');
    const head = box('[data-page-head]');
    const foot = box('[data-page-footer]');
    const now = {
      scrollY: round(window.scrollY),
      innerHeight: window.innerHeight,
      vvHeight: round(vv.height),
      vvTop: round(vv.offsetTop),
      // What the eye sees: distance from the top edge of the visible part.
      headOnScreen: head && round(head.top - vv.offsetTop),
      footOnScreen: foot && round(foot.bottom - vv.offsetTop),
      firstRow: box('[data-entry]') && round(box('[data-entry]').top - vv.offsetTop),
      fieldHeight: field && round(field.getBoundingClientRect().height),
      fieldScroll: field && round(field.scrollTop),
      caret:
        field && document.activeElement === field ? `${field.selectionStart}/${field.value.length}` : null,
    };
    const key = JSON.stringify(now);
    if (key !== last) samples.push({ t: Date.now(), ...now });
    last = key;
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);

  for (const type of [
    'touchstart',
    'touchend',
    'touchcancel',
    'pointercancel',
    'contextmenu',
    'focusin',
    'focusout',
    'visibilitychange',
    'selectionchange',
    'selectstart',
  ])
    document.addEventListener(
      type,
      (e) => {
        const touch = e.changedTouches?.[0];
        events.push({
          t: Date.now(),
          type,
          target: e.target?.tagName,
          prevented: e.defaultPrevented || undefined,
          x: touch && round(touch.clientX),
          y: touch && round(touch.clientY),
          vvTop: touch && round(window.visualViewport.offsetTop),
          selected: type.startsWith('select') ? String(getSelection()).slice(0, 80) : undefined,
        });
      },
      { capture: true, passive: true },
    );

  window.probe = {
    start() {
      samples = [];
      events = [];
      last = '';
    },
    stop: () => ({ samples, events }),
    lastTouch: () => events.findLast((e) => e.type === 'touchstart') ?? null,
    /** The first visible control with this name (label or text), else null. */
    named(name) {
      return (
        [...document.querySelectorAll('button, a, [role=menuitem], [role=checkbox]')].find((el) => {
          const label = el.getAttribute('aria-label') ?? el.textContent.trim();
          return label === name && el.getBoundingClientRect().width > 0;
        }) ?? null
      );
    },
    row: (text) =>
      [...document.querySelectorAll('[data-entry]')].find((el) => el.textContent.includes(text)) ?? null,
    field: () => document.querySelector('[data-composer-field], [data-page-footer] textarea'),
    /** Centre of an element, from the top left corner of the visible part. */
    at(el) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const vv = window.visualViewport;
      return { x: r.left + r.width / 2 - vv.offsetLeft, y: r.top + r.height / 2 - vv.offsetTop };
    },
    /** Writes without a keyboard, to fill the list. */
    fill(text) {
      const field = this.field();
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, text);
      field.dispatchEvent(new InputEvent('input', { bubbles: true }));
    },
  };

  async function poll() {
    for (;;) {
      try {
        const answer = await fetch(`/__probe/next?id=${id}&standalone=${navigator.standalone === true}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });
        if (answer.status !== 200) continue;
        const { call, code } = await answer.json();
        let result;
        try {
          result = { value: await (0, eval)(`(async () => (${code}))()`) };
        } catch (e) {
          result = { error: String(e) };
        }
        await fetch('/__probe/result', { method: 'POST', body: JSON.stringify({ call, ...result }) });
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
  }
  void poll();
})();
