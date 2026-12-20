// Start guard: when the app stays blank at start (the service worker stopped or failed before the bundle
// ran), reload once; when the next start is blank too, show a static "Neu laden" in #root.
// Plain script loaded from index.html before the app (the CSP forbids inline scripts), so it works when
// the main bundle never ran. The app marks itself mounted in src/app/startSignal.ts, which also reads the
// reload mark below and writes one line into the device error log.
(function (root) {
  var KEY = 'ft.startGuard';
  var MOUNTED_ATTR = 'data-app-mounted';
  // Visible time without a mounted app before it counts as blank. Generous: a weak phone that renders
  // its loading skeleton counts as mounted long before this.
  var BLANK_MS = 8000;
  var TICK_MS = 500;
  // A mark older than this belongs to an earlier, unrelated start in the same tab.
  var MARK_TTL_MS = 2 * 60 * 1000;

  /**
   * Pure decision for one tick.
   * s: { mounted, visibleMs, mark: { at, by } | null, now, online, controlled }
   * returns 'mounted' | 'wait' | 'reload' | 'fallback'
   */
  function decide(s) {
    if (s.mounted) return 'mounted';
    if (s.visibleMs < BLANK_MS) return 'wait';
    var fresh =
      !!s.mark && typeof s.mark.at === 'number' && s.now >= s.mark.at && s.now - s.mark.at < MARK_TTL_MS;
    // Already reloaded once in this chain: never loop.
    if (fresh) return 'fallback';
    // Offline without a controlling worker a reload cannot load anything either.
    if (!s.online && !s.controlled) return 'fallback';
    return 'reload';
  }

  function parseMark(raw) {
    if (!raw) return null;
    try {
      var mark = JSON.parse(raw);
      return mark && typeof mark.at === 'number' ? mark : null;
    } catch (e) {
      return null;
    }
  }

  /**
   * Runs the guard. env: { now, visible, mounted, readMark, writeMark, online, controlled, reload,
   * showFallback, every(fn, ms) -> stop }.
   */
  function start(env) {
    var visibleMs = 0;
    var last = env.now();
    var stop = env.every(function () {
      var now = env.now();
      // A throttled timer in a tab that just came back must not count its hidden time.
      if (env.visible()) visibleMs += Math.min(Math.max(now - last, 0), TICK_MS * 2);
      last = now;
      var action = decide({
        mounted: env.mounted(),
        visibleMs: visibleMs,
        mark: env.readMark(),
        now: now,
        online: env.online(),
        controlled: env.controlled(),
      });
      if (action === 'wait') return;
      stop();
      if (action === 'reload') {
        env.writeMark({ at: now, by: 'guard' });
        env.reload();
      } else if (action === 'fallback') {
        env.showFallback();
      }
    }, TICK_MS);
  }

  function renderFallback(doc, onReload) {
    var host = doc.getElementById('root');
    if (!host) return;
    var dark = doc.documentElement.classList.contains('dark');
    var box = doc.createElement('div');
    box.setAttribute('data-start-fallback', '');
    // System colours under the theme theme-init.js chose: readable in light and dark without the CSS bundle.
    box.style.cssText =
      'color-scheme:' +
      (dark ? 'dark' : 'light') +
      ';background:Canvas;color:CanvasText;position:fixed;inset:0;display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;gap:24px;padding:24px;box-sizing:border-box;' +
      'font-family:system-ui,-apple-system,sans-serif;';
    var title = doc.createElement('h1');
    title.textContent = 'Fleisch-Teufel';
    title.style.cssText = 'margin:0;font-size:24px;font-weight:600;';
    var button = doc.createElement('button');
    button.type = 'button';
    button.textContent = 'Neu laden';
    button.style.cssText =
      'min-height:44px;min-width:160px;padding:0 24px;font-size:16px;font-weight:600;border-radius:12px;' +
      'border:1px solid ButtonBorder;background:ButtonFace;color:ButtonText;cursor:pointer;';
    button.addEventListener('click', onReload);
    box.appendChild(title);
    box.appendChild(button);
    host.replaceChildren(box);
  }

  function browserEnv(win) {
    var doc = win.document;
    function writeMark(mark) {
      try {
        win.sessionStorage.setItem(KEY, JSON.stringify(mark));
      } catch (e) {
        // Storage blocked: without a mark a reload could loop, so the guard never reloads then.
      }
    }
    function storageWorks() {
      try {
        win.sessionStorage.setItem(KEY + '.probe', '1');
        win.sessionStorage.removeItem(KEY + '.probe');
        return true;
      } catch (e) {
        return false;
      }
    }
    var canMark = storageWorks();
    return {
      now: function () {
        return Date.now();
      },
      visible: function () {
        return doc.visibilityState === 'visible';
      },
      mounted: function () {
        if (doc.documentElement.hasAttribute(MOUNTED_ATTR)) return true;
        // Anything React put into #root counts too (never reload a page that shows something).
        var host = doc.getElementById('root');
        return !!host && host.childElementCount > 0;
      },
      readMark: function () {
        if (!canMark) return { at: Date.now(), by: 'nostorage' };
        try {
          return parseMark(win.sessionStorage.getItem(KEY));
        } catch (e) {
          return null;
        }
      },
      writeMark: writeMark,
      online: function () {
        return win.navigator.onLine !== false;
      },
      controlled: function () {
        return !!(win.navigator.serviceWorker && win.navigator.serviceWorker.controller);
      },
      reload: function () {
        win.location.reload();
      },
      showFallback: function () {
        renderFallback(doc, function () {
          writeMark({ at: Date.now(), by: 'button' });
          win.location.reload();
        });
      },
      every: function (fn, ms) {
        var id = win.setInterval(fn, ms);
        return function () {
          win.clearInterval(id);
        };
      },
    };
  }

  root.ftStartGuard = {
    KEY: KEY,
    MOUNTED_ATTR: MOUNTED_ATTR,
    BLANK_MS: BLANK_MS,
    TICK_MS: TICK_MS,
    MARK_TTL_MS: MARK_TTL_MS,
    decide: decide,
    parseMark: parseMark,
    start: start,
    renderFallback: renderFallback,
  };

  // Tests evaluate this file with ftStartGuardManual set and drive it themselves.
  if (root.ftStartGuardManual || !root.document) return;
  var begin = function () {
    start(browserEnv(root));
  };
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', begin);
  else begin();
})(window);
