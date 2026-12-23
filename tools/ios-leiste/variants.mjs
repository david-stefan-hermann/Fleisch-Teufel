/**
 * Every idea for a text field without the form accessory bar of iOS. `html` is the only control of its page (unless it
 * says otherwise), `js` runs after it, `read` returns what was typed. `#f` is what the finger taps.
 */
const ta = (attrs = '', style = '') => `<textarea id="f" rows="2" ${attrs} style="${style}"></textarea>`;
const input = (attrs) => `<input id="f" ${attrs}>`;
const editable = (attrs = 'contenteditable="true"') => `<div id="f" class="box" ${attrs}></div>`;
const button = '<button id="f">Tippen</button>';

export const VARIANTS = {
  // Element types
  textarea: { html: ta() },
  'textarea-neighbours': { html: `<input value="davor">${ta()}<input value="danach">` },
  text: { html: input('type="text"') },
  search: { html: input('type="search"') },
  'search-form': {
    html: `<form action="/" role="search" onsubmit="return false">${input('type="search" name="search" enterkeyhint="search"')}</form>`,
  },
  email: { html: input('type="email"') },
  url: { html: input('type="url"') },
  tel: { html: input('type="tel"') },
  number: { html: input('type="number"') },
  password: { html: input('type="password"') },
  datalist: {
    html: `${input('type="text" list="l"')}<datalist id="l"><option>hallo<option>hammer</datalist>`,
  },
  // Editing hosts
  contenteditable: { html: editable() },
  'contenteditable-span': { html: '<p class="box"><span id="f" contenteditable="true">x</span></p>' },
  'plaintext-only': { html: editable('contenteditable="plaintext-only"') },
  'contenteditable-textbox': {
    html: editable('contenteditable="true" role="textbox" aria-multiline="true" tabindex="-1"'),
  },
  'user-modify': {
    html: '<div id="f" class="box" style="-webkit-user-modify: read-write-plaintext-only"></div>',
  },
  'user-modify-tabindex': {
    html: '<div id="f" class="box" tabindex="0" style="-webkit-user-modify: read-write-plaintext-only"></div>',
  },
  'body-editable': { html: '<div id="f" class="box">x</div>', js: `document.body.contentEditable = 'true'` },
  'design-mode': { html: '<div id="f" class="box">x</div>', js: `document.designMode = 'on'` },
  'design-mode-iframe': {
    html: '<iframe id="f" class="box" srcdoc="<body style=\'font:20px sans-serif\'>x</body>"></iframe>',
    js: `f.onload = () => (f.contentDocument.designMode = 'on'); if (f.contentDocument) f.contentDocument.designMode = 'on'`,
    read: 'f.contentDocument.body.innerText',
  },
  'iframe-textarea': {
    html: `<iframe id="f" class="box" srcdoc="<body style='margin:0'><textarea style='font-size:20px;width:95%;height:70px'></textarea>"></iframe>`,
    read: `f.contentDocument.querySelector('textarea').value`,
  },
  'iframe-sandbox': {
    html: `<iframe id="f" class="box" sandbox srcdoc="<body style='margin:0'><textarea style='font-size:20px;width:95%;height:70px'></textarea>"></iframe>`,
    read: 'null',
  },
  // Shadow trees
  'shadow-textarea': {
    html: '<div id="f" class="box"></div>',
    js: `f.attachShadow({ mode: 'closed' }).innerHTML = '<textarea style="font-size:20px;width:95%;height:70px"></textarea>'`,
    read: 'null',
  },
  'shadow-editable': {
    html: '<div id="f" class="box"></div>',
    js: `f.attachShadow({ mode: 'closed', delegatesFocus: true }).innerHTML = '<div contenteditable="true" style="height:70px"></div>'`,
    read: 'null',
  },
  // Attributes
  'all-off': {
    html: ta(
      'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" writingsuggestions="false" tabindex="-1" enterkeyhint="send"',
    ),
  },
  'one-time-code': { html: input('type="text" autocomplete="one-time-code"') },
  'inputmode-none': { html: ta('inputmode="none"') },
  'inputmode-text': { html: ta('inputmode="text"') },
  'inputmode-search': { html: ta('inputmode="search"') },
  'inputmode-numeric': { html: ta('inputmode="numeric"') },
  'inputmode-decimal': { html: input('type="text" inputmode="decimal"') },
  // Switching at the focus
  'inputmode-switch': {
    html: ta('inputmode="none"'),
    js: `f.onfocus = () => setTimeout(() => (f.inputMode = 'text'), 400)`,
  },
  'inputmode-toggle': {
    html: ta(),
    js: `f.onfocus = () => { setTimeout(() => (f.inputMode = 'none'), 500); setTimeout(() => (f.inputMode = 'text'), 1000) }`,
  },
  'readonly-switch': {
    html: ta('readonly'),
    js: `f.onfocus = () => setTimeout(() => (f.readOnly = false), 300)`,
  },
  'readonly-inputmode': {
    html: ta('readonly inputmode="none"'),
    js: `f.onfocus = () => setTimeout(() => { f.readOnly = false; f.inputMode = 'text' }, 300)`,
  },
  'date-to-text': {
    html: input('type="date"'),
    js: `f.onfocus = () => setTimeout(() => (f.type = 'text'), 400)`,
  },
  'text-to-date-to-text': {
    html: input('type="text" inputmode="text"'),
    js: `f.onfocus = () => { setTimeout(() => { f.type = 'date'; f.inputMode = 'search' }, 600); setTimeout(() => { f.type = 'text'; f.inputMode = 'text' }, 1000) }`,
  },
  'button-to-text': {
    html: input('type="button" value="x"'),
    js: `f.onclick = () => { f.type = 'text'; f.focus() }`,
  },
  'select-to-textarea': {
    html: `<select id="f"><option>eins<option>zwei</select><textarea id="t"></textarea>`,
    js: `f.onfocus = () => setTimeout(() => t.focus(), 300)`,
    read: 't.value',
  },
  'editable-late': {
    html: '<div id="f" class="box" tabindex="0">x</div>',
    js: `f.onfocus = () => (f.contentEditable = 'true')`,
  },
  'button-editable': { html: input('type="button" value="x" contenteditable="true"') },
  'editable-removed': {
    html: editable(),
    js: `f.onfocus = () => { setTimeout(() => (f.contentEditable = 'false'), 700); setTimeout(() => (f.contentEditable = 'true'), 900) }`,
  },
  // Focus from script, special places
  'script-focus': {
    html: `${button}<textarea id="t"></textarea>`,
    js: `f.onclick = () => t.focus()`,
    read: 't.value',
  },
  'script-focus-new': {
    html: button,
    js: `f.onclick = () => { const t = document.createElement('textarea'); t.id = 't'; document.body.append(t); t.focus({ preventScroll: true }) }`,
    read: 't.value',
  },
  'hidden-field': {
    html: `<div class="box" style="position:relative">Eigene Anzeige${ta('', 'position:absolute;inset:0;opacity:0')}</div>`,
  },
  'modal-dialog': { html: `<dialog id="d">${ta()}</dialog>`, js: `d.showModal()` },
  popover: { html: `<div id="d" popover="manual">${ta()}</div>`, js: `d.showPopover()` },
  fullscreen: {
    html: `<div id="d" style="background:#fff">${button}<textarea id="t"></textarea></div>`,
    js: `f.onclick = async () => { try { await d.requestFullscreen() } catch (e) { log(e) } t.focus() }`,
    read: 't.value',
  },
  'overlays-content': { html: ta(), viewport: ', interactive-widget=overlays-content' },
  'resizes-content': { html: ta(), viewport: ', interactive-widget=resizes-content' },
  'edit-context': {
    html: '<div id="f" class="box" tabindex="0">x</div>',
    js: `log('EditContext' in window ? 'EditContext exists' : 'no EditContext'); if ('EditContext' in window) f.editContext = new EditContext()`,
    read: 'f.editContext?.text ?? null',
  },
  // The system's own dialog with a text field
  prompt: {
    html: button,
    js: `f.onclick = () => setTimeout(() => (window.answer = prompt('Neuer Eintrag')), 50)`,
    read: 'window.answer ?? null',
    dialog: true,
  },
  'prompt-direct': {
    html: button,
    js: `f.onclick = () => (window.answer = prompt('Neuer Eintrag'))`,
    read: 'window.answer ?? null',
    dialog: true,
  },
};

export const html = (id) => {
  const v = VARIANTS[id];
  const links = Object.keys(VARIANTS).map((k) => `<p>${k}</p>`);
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1${v?.viewport ?? ''}">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Leiste"><link rel="manifest" href="/manifest.webmanifest">
<title>Leiste</title><style>
body { font: 20px -apple-system, sans-serif; margin: 16px; color: #111; background: #fff }
textarea, input, select, button, .box { font: 20px -apple-system, sans-serif; box-sizing: border-box; width: 100%; min-height: 48px; padding: 8px; border: 2px solid #c33; border-radius: 8px; margin: 8px 0 }
iframe.box { height: 100px } dialog, [popover] { width: 80vw } h1 { font-size: 22px }
</style></head><body><h1>${id || 'Übersicht'}</h1>${v?.html ?? links.join('')}<pre id="log"></pre>
<script>const log = (t) => (document.getElementById('log').textContent += t + '\\n');${v?.js ?? ''}</script></body></html>`;
};
