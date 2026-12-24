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
  /**
   * How far the visible part starts below the origin of `getBoundingClientRect` and touches. Not `offsetTop`: with the
   * keyboard open and the page moved by iOS, WebKit counts both from `scrollY`, which includes that offset.
   */
  const shift = () => window.visualViewport.pageTop - window.scrollY;
  let samples = [];
  let events = [];
  let last = '';

  function sample() {
    const vv = window.visualViewport;
    const field = document.querySelector('[data-composer-field]');
    const head = box('[data-page-head]');
    const foot = box('[data-page-footer]');
    const now = {
      scrollY: round(window.scrollY),
      list: round(document.querySelector('[data-page-shell]')?.scrollTop ?? 0),
      toastGap:
        foot && box('[data-sonner-toast][data-front=true]')
          ? round(foot.top - box('[data-sonner-toast][data-front=true]').bottom)
          : null,
      assistant: !!document.querySelector('.ai-btn'),
      innerHeight: window.innerHeight,
      vvHeight: round(vv.height),
      vvTop: round(vv.offsetTop),
      vvPageTop: round(vv.pageTop),
      // What the eye sees: distance from the top edge of the visible part.
      headOnScreen: head && round(head.top - shift()),
      footOnScreen: foot && round(foot.bottom - shift()),
      footTop: foot && round(foot.top - shift()),
      firstRow: box('[data-entry]') && round(box('[data-entry]').top - shift()),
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
          shift: touch && round(shift()),
          selected: type.startsWith('select') ? String(getSelection()).slice(0, 80) : undefined,
        });
      },
      { capture: true, passive: true },
    );

  const errors = [];
  const told = console.error;
  console.error = (...a) => {
    errors.push(a.map((e) => (e instanceof Error ? `${e.message} ${e.stack}` : String(e)).slice(0, 700)).join(' | '));
    told(...a);
  };
  addEventListener('error', (e) => errors.push(`${e.message} ${e.error?.stack}`.slice(0, 700)));
  addEventListener('unhandledrejection', (e) => errors.push(`${e.reason} ${e.reason?.stack}`.slice(0, 700)));

  window.probe = {
    errors: () => [...errors, (localStorage.getItem('ft.errorLog') ?? '').slice(-1500)],
    start() {
      samples = [];
      events = [];
      last = '';
    },
    /** A red screen for a moment: where the film and the timeline meet. */
    async flash() {
      const red = document.createElement('div');
      red.style.cssText = 'position:fixed;inset:0;z-index:9999;background:red;pointer-events:none';
      document.body.append(red);
      await new Promise((r) => setTimeout(r, 400));
      red.remove();
    },
    stop: () => ({ samples, events }),
    /** How often the layout has changed since then. */
    changes: (since) => samples.filter((s) => s.t > since).length,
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
    field: () => document.querySelector('[data-composer-field]'),
    shell: () => document.querySelector('[data-page-shell]'),
    toastGap() {
      const toast = box('[data-sonner-toast][data-front=true]');
      return toast && round(box('[data-page-footer]').top - toast.bottom);
    },
    /** Centre of an element, from the top left corner of the visible part. */
    at(el) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 - shift() };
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
