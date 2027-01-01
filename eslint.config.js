import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// A class string may carry the important mark (`text-xl!`, `!text-xl`) or a modifier (`text-2xl/7`).
// esquery regexes cannot hold a slash: `\x2F` stands for it.
const START = '(^|[\\s:!])';
const END = '([!\\x2F\\s]|$)';

// One design language for tappable elements (docs/design-system.md).
const TAPPABLE = [
  `Literal[value=/hover:bg-accent|${START}underline${END}/]`,
  `TemplateElement[value.raw=/hover:bg-accent|${START}underline${END}/]`,
].map((selector) => ({
  selector,
  message: 'Use ItemRow, InlineTarget, FooterRow or TextLink from components/.',
}));

// Dates and times of day have one field each (design system E1, E2).
const DATE_TIME = [
  {
    selector: 'JSXAttribute[name.name="type"][value.value=/^(date|time|datetime-local|month|week)$/]',
    message: 'Use DateField or TimeField from components/DateField.',
  },
];

// Tokens only (design system E15, E18, E24): no free text sizes, no palette colours, two radii plus full.
const classRule = (pattern, message) =>
  [`Literal[value=/${pattern}/]`, `TemplateElement[value.raw=/${pattern}/]`].map((selector) => ({
    selector,
    message,
  }));
const STYLE = [
  ...classRule(
    `${START}text-(\\[[0-9.]+(px|rem|em)\\]|[2-9]?xl)${END}`,
    'Text sizes: text-micro, xs, text-caption, sm, base, lg, text-title, text-stat, text-stat-md, text-stat-lg, text-stat-xl (index.css; a free size takes the next larger step).',
  ),
  ...classRule(
    `${START}(bg|text|border|ring|from|to|via|fill|stroke|outline|divide|decoration)-(black|white|(neutral|gray|zinc|slate|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]+)`,
    'Colours come from the tokens in index.css (on a photo: scrim, on-photo, photo-bg, photo-surface).',
  ),
  ...classRule(
    `${START}(bg|text|border|ring|from|to|via|fill|stroke|outline|divide|decoration|shadow|caret|accent)-\\[(#|rgb|hsl|oklch|oklab|color:)`,
    'Colours come from the tokens in index.css, never a free value.',
  ),
  ...classRule(
    `${START}rounded(-[trblse]{1,2})?(-(xs|sm|xl|[2-9]xl|\\[[^\\]]+\\]))?${END}`,
    'Radii: rounded-md (control), rounded-lg (surface), rounded-full (chip, pill).',
  ),
  ...classRule(
    'backdrop-',
    'No blur behind a surface: fill it with an opaque token (bg-background, bg-card).',
  ),
];

// Raw controls in features (design system 8.11): every control comes from components/.
const CONTROL_MESSAGE =
  'Build from components/: Button, RowButton, ItemRow, TextLink, InlineTarget, ChoiceChips, PhotoButton, FileInput, SearchField, TextAreaField. Nothing fits: propose a component to the owner, add it to components/ and the gallery first (docs/design-system.md).';
const RAW_TAGS = '^(button|input|textarea|select|a|summary|details)$';
const RAW_CONTROLS = [
  { selector: 'JSXOpeningElement[name.name=/^(button|input|textarea|select)$/]', message: CONTROL_MESSAGE },
  {
    // An `<a>` only as the child of a component that takes it `asChild` (an address outside the app, a
    // download): TextLink, Button, InlineTarget, DashedAddButton, FooterRow.
    selector:
      'JSXOpeningElement[name.name="a"]:not(JSXElement[openingElement.name.name=/^(TextLink|Button|InlineTarget|DashedAddButton|FooterRow)$/] > JSXElement > JSXOpeningElement)',
    message: 'Use Link (a route), TextLink asChild (a word), ItemRow to (a row) or Button asChild.',
  },
  {
    selector: 'JSXOpeningElement[name.name=/^(summary|details)$/]',
    message: 'Use DisclosureRow or SectionToggle.',
  },
  // A control built from a neutral element: an interactive role, a click or key handler, a tab stop.
  {
    selector:
      'JSXAttribute[name.name="role"] Literal[value=/^(button|link|radio|radiogroup|checkbox|switch|tab|tablist|slider|option|listbox|menu|menuitem|menuitemcheckbox|menuitemradio|combobox|textbox|spinbutton|searchbox)$/]',
    message: CONTROL_MESSAGE,
  },
  // HTML elements only: an own SVG chart drags on its drawing (its focusable parts still need a role).
  {
    selector:
      'JSXOpeningElement[name.name=/^(a|abbr|article|aside|b|dd|div|em|figcaption|figure|footer|h[1-6]|header|i|img|label|li|main|nav|ol|p|section|small|span|strong|table|tbody|td|th|thead|tr|ul|video)$/] > JSXAttribute[name.name=/^on(Click|DoubleClick|PointerDown|PointerUp|MouseDown|MouseUp|TouchStart|TouchEnd|KeyDown|KeyUp|KeyPress)$/]',
    message: CONTROL_MESSAGE,
  },
  {
    selector:
      'JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name="tabIndex"] > JSXExpressionContainer > Literal',
    message: CONTROL_MESSAGE,
  },
  // The same tags reached another way: `motion.button`, `createElement('button')`, `const Tag = 'button'`.
  {
    selector: `JSXOpeningElement > JSXMemberExpression[property.name=/${RAW_TAGS}/]`,
    message: CONTROL_MESSAGE,
  },
  // React's createElement (a DOM element built for a download or a canvas, `document.createElement`, is no UI).
  {
    selector: 'CallExpression[callee.object.name="React"][callee.property.name="createElement"]',
    message: CONTROL_MESSAGE,
  },
  { selector: 'CallExpression[callee.name="createElement"]', message: CONTROL_MESSAGE },
  ...[
    `VariableDeclarator[id.name=/^[A-Z]/] > Literal[value=/${RAW_TAGS}/]`,
    `VariableDeclarator[id.name=/^[A-Z]/] > ConditionalExpression > Literal[value=/${RAW_TAGS}/]`,
    `VariableDeclarator[id.name=/^[A-Z]/] > LogicalExpression > Literal[value=/${RAW_TAGS}/]`,
    // A library primitive under another name (`const F = Input`).
    'VariableDeclarator[id.name=/^[A-Z]/] > Identifier.init[name=/^(Input|Textarea|Label|Switch|Slider|Checkbox|RadioGroup|RadioGroupItem|ToggleGroup|ToggleGroupItem|Tabs|TabsTrigger|SelectTrigger|Wheel)$/]',
  ].map((selector) => ({ selector, message: CONTROL_MESSAGE })),
];

// Figures and label/value pairs (plan Z3, Z4): one look each, built in components/.
const FIGURES = [
  {
    selector: 'JSXOpeningElement[name.name=/^(dl|dt)$/]',
    message: 'Use StatGrid or KeyValueList.',
  },
];

// Cards, notes, rows and spacing (plan section 6 and 7, rule 2): one look each, built in components/.
// esquery regexes cannot hold a slash, hence `.` in `border-border.70` and `bg-foreground.\[`.
const has = (pattern) => `(?=.*${START}(${pattern})${END})`;
// A card split over several strings of one class helper (`cn('rounded-lg', 'shadow-card')`).
const CLASS_CALL = 'CallExpression[callee.name=/^(cn|clsx|cva|twMerge)$/]';
// One card head: `Section` draws the title column and the action box
// itself; a page passes its icons as a fragment and its title as text or a name component.
const HEAD_BOX = 'JSXElement[openingElement.name.name=/^(div|span)$/]';
// A title box with layout or height of its own (a span with an id or `tabular` stays allowed).
const TITLE_BOX = `${HEAD_BOX} > JSXOpeningElement > JSXAttribute[name.name="className"] Literal[value=/(^|\\s)(flex|inline-flex|grid|block|truncate|min-h-[^\\s]+|h-[^\\s]+|min-w-0)(\\s|$)/]`;
const CARD_HEADS = ['', 'LogicalExpression > ', 'ConditionalExpression > '].flatMap((via) => [
  {
    selector: `JSXOpeningElement[name.name="Section"] > JSXAttribute[name.name="action"] > JSXExpressionContainer > ${via}${HEAD_BOX}`,
    message: 'Section draws the box of its action: pass the icon buttons as a fragment.',
  },
  {
    selector: `JSXOpeningElement[name.name="Section"] > JSXAttribute[name.name="title"] > JSXExpressionContainer > ${via}${TITLE_BOX}`,
    message:
      'Section draws its title column and head height: pass the title as text or a name component (MarqueeText).',
  },
]);
const CARDS = [
  ...CARD_HEADS,
  ...classRule(
    `${has('rounded-lg')}${has('bg-card|shadow-card|border-border.70')}`,
    'Use Section (and SectionBody for its content).',
  ),
  {
    selector: `${CLASS_CALL}:has(Literal[value=/${START}rounded-lg${END}/]):has(Literal[value=/${START}(bg-card|shadow-card|border-border.70)${END}/])`,
    message: 'Use Section (and SectionBody for its content).',
  },
  ...classRule(
    `${has('bg-muted')}(?=.*${START}(p[xytblrse]?-|rounded-(md|lg)))`,
    'Use Callout or SectionBody.',
  ),
  ...classRule(`${has('min-h-1[0-6]')}${has('items-center')}(?=.*${START}px-)`, 'Use ItemRow.'),
  ...classRule(`${START}bg-foreground.\\[`, 'Use a token.'),
  ...classRule(
    `${START}bg-card${END}`,
    'The card surface belongs to Section (a dragged row: liftedRowClass from components/tappable).',
  ),
  ...classRule(
    `${START}shadow-(2xs|xs|sm|md|lg|xl|2xl|inner|\\[[^\\]]+\\])${END}`,
    'The one shadow is shadow-card (Section).',
  ),
  ...classRule(
    `${START}drop-shadow(-(2xs|xs|sm|md|lg|xl|2xl|\\[[^\\]]+\\]))?${END}`,
    'The one shadow is shadow-card (Section); no drop-shadow.',
  ),
  ...classRule(
    `${START}(p-(3|3\\.5|5|6)|px-3|py-2\\.5|py-3\\.5|pb-(2|3|3\\.5)|space-y-[^\\s]+)${END}`,
    'Spacing (docs/design-system/tokens-and-spacing.md): card content is SectionBody (px-4 pb-4, p-4 without a title, gap-4); rows ItemRow; lists ItemList.',
  ),
  ...classRule(
    `${START}-?(p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y)-\\[-?[0-9.]+[a-z%]*\\]`,
    'Spacing: take a step of the scale (mb-4.5, not mb-[18px]).',
  ),
];

// A deleting button has its own variants (plan K7): never a colour class on a Button.
const DESTRUCTIVE = [
  'JSXOpeningElement[name.name="Button"] JSXAttribute[name.name="className"] Literal[value=/(^|[\\s:])text-destructive/]',
  'JSXOpeningElement[name.name="Button"] JSXAttribute[name.name="className"] TemplateElement[value.raw=/(^|[\\s:])text-destructive/]',
].map((selector) => ({ selector, message: 'Use variant destructive-outline or ghost-destructive.' }));

// Sizes and colours that come with a component (skill: "height overrides", "never colour classes on a
// Badge"): a control keeps its height (44 px), a badge its variant, an icon its step.
const inClassName = (element, pattern) => [
  `JSXOpeningElement[name.name=${element}] > JSXAttribute[name.name="className"] Literal[value=/${pattern}/]`,
  `JSXOpeningElement[name.name=${element}] > JSXAttribute[name.name="className"] TemplateElement[value.raw=/${pattern}/]`,
];
const OVERRIDES = [
  ...inClassName(
    '/^(Button|ToggleGroupItem|SelectTrigger|TextLink|InlineTarget|RowAction|DashedAddButton|ItemRow|RowButton)$/',
    '(^|[\\s!])(h|min-h|max-h|size)-[^\\s]+',
  ).map((selector) => ({
    selector,
    message:
      'A control keeps its height: take its size prop (Button size, SelectTrigger size, DashedAddButton size).',
  })),
  ...inClassName(
    '"Badge"',
    `${START}(bg|text|border)-(good|warn|over|primary|destructive|muted|foreground|exercise|bolus|protein|carbs?|fat|accent|secondary|card|background|on-photo|ring|input|\\[)`,
  ).map((selector) => ({
    selector,
    message:
      'A Badge takes its variant (secondary, exercise, good, warn, bolus, muted), never colour classes.',
  })),
  {
    selector:
      'JSXAttribute[name.name="style"] Property[key.name=/^(color|background|backgroundColor|borderColor|fontSize|fontWeight|lineHeight|borderRadius|boxShadow|padding|margin)$/]',
    message:
      'Colours, type, radii, shadows and spacing come from the tokens as classes, never an inline style.',
  },
];

// Text inputs and number fields (plan K11, K18, section 7 rules 4 and 5): label, hint, error and the
// keyboard attributes come with the component.
const FIELDS = [
  {
    selector: 'JSXOpeningElement[name.name=/^(Input|Textarea|Label)$/]',
    message: 'Use TextField, TextAreaField, SearchField, NameField or Field.',
  },
  {
    selector: 'JSXAttribute[name.name=/^(unitAfter|inputClassName)$/]',
    message: 'Use NumberField size.',
  },
];

// Icon sizes are steps (skill design-system, "Tokens"): size-3 in a Badge, 4, 5, 6, 8.
const ICON_MESSAGE =
  'Icon sizes: size-4 (text, buttons), size-5 (rows), size-6 (header, bars), size-8 (tiles, state pictures).';
const ICON_SIZES = [
  ...classRule(`${START}size-\\[[^\\]]+\\]`, ICON_MESSAGE),
  // An icon of components/icons with another step (`size-7`, `h-[18px]`).
  ...inClassName('/^Icon[A-Z]/', `${START}(size|h|w)-(?!(4|5|6|8)${END})[^\\s]+`).map((selector) => ({
    selector,
    message: ICON_MESSAGE,
  })),
];
// Text in an own SVG chart takes the text tokens too (axis labels text-micro).
const SVG_TEXT = [
  {
    selector: 'JSXAttribute[name.name="fontSize"]',
    message: 'SVG text takes a text token as className (axis labels text-micro).',
  },
];

// The closed system (2026-12-19): what a page could still build by hand without one of the rules above.
// Every message names the component and the doc that lists them all.
const DOC = ' See docs/design-system.md.';

// One action per head (plan 2026-12-koepfe-ein-menue, H1): a fragment passed as `actions` of `Page` or `action`
// of `Section` holds at most one action; two or more go into one `HeadMenu`. Status signs and values beside the
// menu do not count: `SyncIndicator`, `BolusSyringeButton`, `HeaderMealPicker`, the steps of the training card
// (`StepsRefreshButton`, owner H1-b), the X that ends a selection (`SelectionClose`) and any element marked `data-head-indicator`. A conditional child counts
// (a head that shows two actions in any state holds two). Paste is always a `HeadMenu` item.
const HEAD_SIGNS = new Set([
  'SyncIndicator',
  'BolusSyringeButton',
  'HeaderMealPicker',
  'StepsRefreshButton',
  'SelectionClose',
]);
const HEAD_MESSAGE = `One action per head: put them into HeadMenu (status signs and values stay beside it, data-head-indicator).${DOC}`;
const oneHeadAction = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const elementName = (el) => {
      const n = el.openingElement.name;
      return n.type === 'JSXIdentifier' ? n.name : n.type === 'JSXMemberExpression' ? n.property.name : '';
    };
    const isSign = (el) =>
      HEAD_SIGNS.has(elementName(el)) ||
      el.openingElement.attributes.some(
        (a) => a.type === 'JSXAttribute' && a.name.name === 'data-head-indicator',
      );
    /** How many actions an expression adds to a head (an element, `a && <X />`, `a ? <X /> : <Y />`). */
    const count = (node) => {
      if (!node) return 0;
      switch (node.type) {
        case 'JSXElement':
          return isSign(node) ? 0 : 1;
        case 'JSXFragment':
          return node.children.reduce((sum, child) => sum + count(child), 0);
        case 'JSXExpressionContainer':
          return count(node.expression);
        case 'LogicalExpression':
          return count(node.right);
        case 'ConditionalExpression':
          return Math.max(count(node.consequent), count(node.alternate));
        default:
          return 0;
      }
    };
    return {
      JSXAttribute(node) {
        const parent = node.parent;
        const owner = parent?.name?.type === 'JSXIdentifier' ? parent.name.name : '';
        const prop = node.name.name;
        if (!((owner === 'Page' && prop === 'actions') || (owner === 'Section' && prop === 'action'))) return;
        if (count(node.value) > 1) context.report({ node, message: HEAD_MESSAGE });
      },
    };
  },
};
const DESIGN_PLUGIN = { rules: { 'one-head-action': oneHeadAction } };
const GUARD_LAYERS = [
  {
    selector: 'JSXOpeningElement[name.name=/^(dialog|iframe|progress|meter)$/]',
    message: `A layer is Dialog, ConfirmDialog, FullscreenOverlay or DropdownMenu; progress is AnalyzingOverlay or Footnote busy.${DOC}`,
  },
  {
    selector: 'JSXAttribute[name.name=/^contenteditable$/i]',
    message: `Use TextField or TextAreaField.${DOC}`,
  },
  ...classRule(
    `${has('fixed')}${has('(-?inset|inset-[xy]|top|bottom|left|right|start|end)-[^\\s]+')}`,
    `A layer over the page is Dialog, ConfirmDialog, FullscreenOverlay, DropdownMenu or AddSheet; a bar at the foot is PageFooter (Page footer).${DOC}`,
  ),
];
const GUARD_ROWS = [
  ...[
    'JSXOpeningElement[name.name="li"] > JSXAttribute[name.name="className"] Literal[value=/(^|\\s)(flex|inline-flex|grid)(\\s|$)/]',
    'JSXOpeningElement[name.name="li"] > JSXAttribute[name.name="className"] TemplateElement[value.raw=/(^|\\s)(flex|inline-flex|grid)(\\s|$)/]',
  ].map((selector) => ({
    selector,
    message: `A row is ItemRow in an ItemList (RowButton for a row of its own make, GroupRow and GroupPart for parts, SwitchRow, CheckboxRow); an li only holds the component.${DOC}`,
  })),
  ...classRule(
    `${has('rounded-(md|lg)')}${has('border(-[0-9])?')}`,
    `A framed box is Section (a card), Callout (a note), a field component (a frame around input) or DashedAddButton (a dashed area).${DOC}`,
  ),
];
const GUARD_HEADINGS = [
  {
    selector: 'JSXOpeningElement[name.name=/^h[1-6]$/]',
    message: `Headings come with their component: Page title, Section title, ListHeading, DialogHeader, BrandHeader.${DOC}`,
  },
];
const GUARD_IMAGES = [
  {
    selector: 'JSXOpeningElement[name.name="img"]',
    message: `Photos are MealPhoto, PhotoButton, PhotoTile or PhotoStrip (progress photos ProgressImage), the logo AppLogo.${DOC}`,
  },
];
// A state attribute on a plain element is a control built by hand (the components set them themselves).
const GUARD_STATES = [
  {
    selector:
      'JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name=/^aria-(haspopup|expanded|pressed|checked|selected)$/]',
    message: `${CONTROL_MESSAGE}${DOC}`,
  },
];
// Free numbers in sizes and positions (a calc() or var() over tokens stays: safe areas, viewport math).
const FREE_NUMBERS = [
  ...classRule(
    `${START}-?(w|h|min-w|min-h|max-w|max-h|size|inset|inset-[xy]|top|bottom|left|right|start|end|z|leading|tracking|font|border|border-[trblxyse]|outline|outline-offset|ring|ring-offset|stroke|opacity|scale|scale-[xy]|rotate|translate-[xy]|blur|basis|duration|delay)-\\[-?[0-9.]+(px|rem|em|%|deg|ms|s)?\\]`,
    `Take a step of the scale (h-1.25 is 5 px, w-97.5 is 390 px, bottom-4/5 is 80 %, blur-md is 12 px); a control's size comes with the component.${DOC}`,
  ),
  ...classRule(
    `${START}[a-z-]+-\\[color-mix`,
    `Colours come from the tokens; a lighter one is token/NN (stroke-primary-foreground/30).${DOC}`,
  ),
  {
    selector:
      'JSXAttribute[name.name="style"] Property[key.name=/^((padding|margin)(Top|Bottom|Left|Right|Inline|Block|InlineStart|InlineEnd|BlockStart|BlockEnd)|border(Top|Bottom|Left|Right|Inline|Block)?(Color|Width|Style|Radius)|border(Top|Bottom)(Left|Right)Radius|outline(Color|Width|Style)?|fontFamily|fontStyle|letterSpacing|textDecoration|textDecorationColor|textTransform|textShadow|gap|rowGap|columnGap)$/]',
    message: `Type, frames and spacing come from the tokens as classes, never an inline style.${DOC}`,
  },
];
// One loading and busy sign (2026-12-19): the turning ring is Spinner, a busy button Button busy.
const SPINNER_MESSAGE = `A loading or busy sign is Spinner (components/Spinner); a busy button takes Button busy.${DOC}`;
// The busy icon turns only inside Spinner: no named import and no `icons.IconBusy` (the gallery's grid of every
// icon reads the namespace without naming it).
const GUARD_SPINNER = [
  ...classRule(`${START}animate-spin${END}`, SPINNER_MESSAGE),
  ...[
    'ImportDeclaration[source.value=/components\\x2Ficons$/] > ImportSpecifier[imported.name="IconBusy"]',
    'JSXMemberExpression[property.name="IconBusy"]',
    'MemberExpression[property.name="IconBusy"]',
  ].map((selector) => ({ selector, message: SPINNER_MESSAGE })),
];
// Busy buttons (2026-12-20): a button whose tap runs through useSubmitting shows that it works. Caught: a
// Button, RowAction, SectionTextAction or DashedAddButton without a `busy` prop whose onClick calls `run(…)`
// (or `x.run(…)`) anywhere inside it, and a submit button (`type="submit"`) whose `disabled` names busy,
// saving or logging. Not caught: an onClick that calls a function which calls run, and controls without
// a busy look (rows, tiles, chips, menu items, text links).
const BUSY_BUTTONS = '/^(Button|RowAction|SectionTextAction|DashedAddButton)$/';
const BUSY_MESSAGE = `A button that runs through useSubmitting takes busy (busy={busy}, or busy={active === 'key'} when several share one guard; the others disabled={busy}).${DOC}`;
const GUARD_BUSY = [
  // esquery's `:has(> a b)` matches nothing: the attribute is found by a plain descendant search.
  `JSXOpeningElement[name.name=${BUSY_BUTTONS}]:has(JSXAttribute[name.name="onClick"] CallExpression:matches([callee.name="run"], [callee.property.name="run"])):not(:has(> JSXAttribute[name.name="busy"]))`,
  `JSXOpeningElement[name.name=${BUSY_BUTTONS}]:has(> JSXAttribute[name.name="type"][value.value="submit"]):has(JSXAttribute[name.name="disabled"] Identifier[name=/^(busy|saving|logging)$/]):not(:has(> JSXAttribute[name.name="busy"]))`,
].map((selector) => ({ selector, message: BUSY_MESSAGE }));
// One group row: the chevrons that open and close something
// live in the library (GroupRow, ItemRow, TrainingRow, DisclosureRow, SectionToggle, Select,
// HeaderMealPicker). A page that imports one is assembling such a row by hand (a RowButton that toggles
// with a hand-placed arrow). Named imports and `icons.IconExpand` are refused; the gallery's grid of every
// icon reads the namespace without naming them.
const GROUP_MESSAGE = `A row that opens its parts is GroupRow (a diary group); a row that opens its fields ItemRow expanded or TrainingRow; a disclosure DisclosureRow or SectionToggle. The chevrons live in the library.${DOC}`;
const GUARD_GROUPS = [
  'ImportDeclaration[source.value=/components\\x2Ficons$/] > ImportSpecifier[imported.name=/^Icon(Expand|Collapse)$/]',
  'JSXMemberExpression[property.name=/^Icon(Expand|Collapse)$/]',
  'MemberExpression[property.name=/^Icon(Expand|Collapse)$/]',
].map((selector) => ({ selector, message: GROUP_MESSAGE }));
const GUARDS = {
  busy: GUARD_BUSY,
  groups: GUARD_GROUPS,
  layers: GUARD_LAYERS,
  rows: GUARD_ROWS,
  headings: GUARD_HEADINGS,
  images: GUARD_IMAGES,
  states: GUARD_STATES,
  numbers: FREE_NUMBERS,
  spinner: GUARD_SPINNER,
};
const guards = (skip = []) =>
  Object.entries(GUARDS)
    .filter(([name]) => !skip.includes(name))
    .flatMap(([, rules]) => rules);
// The offenders these guards found on 2026-12-19, each skipping only the named guard. This list only
// shrinks: a new entry needs the owner's word (a missing building block goes into components/ instead).
const GUARD_EXCEPTIONS = {
  // Five h3 over the data sources inside one card; no component for a sub-heading inside SectionBody yet.
  'apps/web/src/features/more/AboutPage.tsx': ['headings'],
  // A static tree rasterized off screen to a PNG: its own h1 (its photos are data URLs in `SavedPicture src`).
  'apps/web/src/features/diary/share/DayShareImage.tsx': ['headings'],
  // The big photo view's date heading over a dark photo ground.
  'apps/web/src/features/progress/verlauf/Lightbox.tsx': ['headings'],
  // The progress photo component itself (thumbnail under the big image, blur), kept with its feature.
  'apps/web/src/features/progress/photos/ProgressImage.tsx': ['images'],
  // The app icon files as the pictures of the icon choice (ChoiceList picture).
  'apps/web/src/features/more/AppearancePage.tsx': ['images'],
  // "Kein Foto" as a dashed 3:4 frame where the photo of the day would stand.
  'apps/web/src/features/progress/verlauf/VerlaufView.tsx': ['rows'],
  // The gallery draws its own section headings, token swatches and the drawing grid.
  'apps/web/src/features/design/DesignPage.tsx': ['headings', 'rows'],
};

// One undo toast (design system E33, Z12): "Rückgängig", its time and look live in notify.undo.
const UNDO = [
  'CallExpression[callee.name="notify"] > ObjectExpression > Property[key.name="action"]',
  'CallExpression[callee.object.name="notify"][callee.property.name!="undo"] > ObjectExpression > Property[key.name="action"]',
].map((selector) => ({ selector, message: 'Use notify.undo.' }));

// Imports (design system E21, E33 and the table of the skill). Patterns, so another path to the same
// module (`lucide-react/icons/x`, `@/components/ui/slider.tsx`, `../../components/ui/tabs`) is refused too.
const mod = (path) => `^(@/|(\\.\\.?/)+)${path}(\\.tsx?)?$`;
// One icon per meaning (E21): pages import from components/icons. One place shows toasts (E33).
const ICONS = {
  regex: '^lucide-react(/.*)?$',
  message: 'Import icons from @/components/icons (add a new one there).',
};
const TOASTS = { regex: '^sonner(/.*)?$', message: 'Use notify from @/lib/notify.' };
// Primitives of the library: components/ui wraps them, pages take the component built on top.
const PRIMITIVES = {
  regex: '^(radix-ui|@radix-ui/.*|vaul|cmdk)(/.*)?$',
  message: 'Primitives live in components/ui; take the component built on them (docs/design-system.md).',
};
// Inside apps/web/src a component is imported as `@/components/…`, never by a relative path.
const RELATIVE_COMPONENTS = {
  regex: '^(\\.\\.?/)+(.*/)?components/',
  message: 'Import components as @/components/… (the rules below see only that path).',
};
const ui = (name, message) => ({ regex: mod(`components/ui/${name}`), message });
// Inputs with one home: features take the component built on them.
const FEATURE_ONLY = [
  ui('switch', 'Use SwitchRow from components/tappable.'),
  ui('slider', 'Amounts use AmountEditor or TotalAmount, a playback position Scrubber.'),
  { regex: mod('components/Wheel'), message: 'Wheels belong to AmountEditor only.' },
  // Search scopes (plan section 7, rule 6): 44 px tabs with the filter X live in one place.
  ui('tabs', 'Use SearchScopeTabs.'),
  ui('input', 'Use TextField, SearchField or NameField.'),
  ui('checkbox', 'Use CheckboxRow.'),
  ui('toggle-group', 'Use RangeSwitch (2 to 5 steps) or ChoiceList.'),
  ui('radio-group', 'Use ChoiceList.'),
  ui('drawer', 'Use AddSheet, Dialog or FullscreenOverlay (docs/design-system.md).'),
  ui('toggle', 'Use RangeSwitch, ChoiceChips or Button with aria-pressed (docs/design-system.md).'),
  {
    regex: '^react-dom$',
    importNames: ['createPortal'],
    message:
      'A layer is Dialog, ConfirmDialog, FullscreenOverlay, DropdownMenu or AddSheet (docs/design-system.md).',
  },
];
const TEXTAREA = ui('textarea', 'Use TextAreaField (or HintField for an analysis hint).');
// Class helpers of components/tappable are the insides of rows and targets (M4): a page takes the
// component. The diary rows that draw their own row keep the one row class they need (DIARY_ROWS).
const tappableHelpers = (allowed = []) => ({
  regex: mod('components/tappable'),
  importNames: [
    'rowClass',
    'rowWithLinkClass',
    'diaryRowClass',
    'inlineTargetClass',
    'choiceHoverClass',
    'dashedAddClass',
    'textLinkClass',
  ].filter((n) => !allowed.includes(n)),
  message: 'Use the component: ItemRow, InlineTarget, DashedAddButton, TextLink (docs/design-system.md).',
});
const LABEL = ui('label', 'Use TextField, TextAreaField or Field (the label comes with the field).');
const featureImports = ({ textarea = false, label = false, helpers = [] } = {}) => [
  'error',
  {
    patterns: [
      ICONS,
      TOASTS,
      PRIMITIVES,
      RELATIVE_COMPONENTS,
      ...FEATURE_ONLY,
      ...(label ? [] : [LABEL]),
      ...(textarea ? [] : [TEXTAREA]),
      tappableHelpers(helpers),
    ],
  },
];

// Files of features/ and app/ under the full rules (H3: modules without JSX hold class strings too).
const PAGE_FILES = ['apps/web/src/features/**/*.{ts,tsx}', 'apps/web/src/app/**/*.{ts,tsx}'];
// The diary rows that draw their own row take the one diary row class (`diaryRowClass`, 64 px, content
// centred): a single entry's link (`EntryRowBody`, `ExerciseRowBody`), the drag overlay, the day image and
// the rows with a stretched link and a second target (steps, a pending analysis). Group rows are GroupRow.
const DIARY_ROWS = {
  'apps/web/src/features/diary/MealCard.tsx': ['diaryRowClass'],
  'apps/web/src/features/diary/ExerciseCard.tsx': ['diaryRowClass'],
  'apps/web/src/features/diary/DiaryDnd.tsx': ['diaryRowClass'],
  'apps/web/src/features/diary/share/DayShareImage.tsx': ['diaryRowClass'],
  'apps/web/src/features/diary/PendingAnalysisRow.tsx': ['diaryRowClass'],
  'apps/web/src/features/steps/StepsRow.tsx': ['diaryRowClass'],
};
// The assistant's own figure is a control of its own: its buttons are the figure (drag, record, the
// side buttons), drawn by its stylesheet; it gets only the rules every component file gets.
const ASSISTANT_BUTTON = 'apps/web/src/features/assistant/AssistantButton.tsx';
// The figure's face: its icons are drawn to the pixel art (26 px, 13 px), not to the icon steps.
const SKIN_FACE = 'apps/web/src/features/assistant/skins/SkinFace.tsx';

const PAGE_RULES = [
  ...TAPPABLE,
  ...DATE_TIME,
  ...STYLE,
  ...RAW_CONTROLS,
  ...FIGURES,
  ...CARDS,
  ...UNDO,
  ...DESTRUCTIVE,
  ...OVERRIDES,
  ...FIELDS,
  ...SVG_TEXT,
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/*.gen.ts',
      'apps/api/drizzle/**',
      '**/playwright-report/**',
      '**/test-results/**',
      // Third-party code, copied unchanged (see its ORIGIN.txt).
      'apps/web/src/vendor/exercise-player/**',
      // Worktrees of other sessions (their own checkout lints itself). Relative to this file, so a run
      // inside a worktree still checks that worktree.
      '.claude/worktrees/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // The design system (docs/plans/2026-12-designsystem-bestandsaufnahme.md, skill `design-system`):
    // pages build from `components/`, never around it. Each rule names the component to use.
    files: ['apps/web/**/*.tsx'],
    ignores: [
      'apps/web/src/components/ui/**',
      'apps/web/src/components/tappable.tsx',
      'apps/web/src/components/DateField.tsx',
    ],
    rules: {
      'no-restricted-syntax': ['error', ...TAPPABLE, ...DATE_TIME, ...STYLE, ...UNDO, ...DESTRUCTIVE],
    },
  },
  {
    // Tests name classes and use words like "rounded" in their titles.
    files: ['apps/web/test/**/*.tsx', 'apps/web/e2e/**/*.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...TAPPABLE, ...DATE_TIME] },
  },
  {
    // The date and time fields themselves still follow the rules for tappable elements.
    files: ['apps/web/src/components/DateField.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...TAPPABLE, ...STYLE, ...UNDO] },
  },
  {
    files: ['apps/web/src/components/tappable.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...DATE_TIME, ...STYLE, ...UNDO] },
  },
  {
    // Toasts from modules without JSX (queues, controllers) too.
    files: ['apps/web/src/**/*.ts'],
    ignores: ['apps/web/src/lib/notify.ts'],
    rules: { 'no-restricted-syntax': ['error', ...UNDO] },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/components/icons.ts', 'apps/web/src/lib/notify.ts', 'apps/web/src/main.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: [ICONS, TOASTS, RELATIVE_COMPONENTS] }] },
  },
  {
    // main.tsx mounts the Toaster; it still takes icons from components/icons.
    files: ['apps/web/src/main.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: [ICONS, RELATIVE_COMPONENTS] }] },
  },
  {
    // Pages and the app shell (features/, app/), .ts modules included (H3): no raw controls, no
    // primitives, no class helpers, no inline disables (the skill: never work around a rule).
    files: PAGE_FILES,
    linterOptions: { noInlineConfig: true },
    plugins: { design: DESIGN_PLUGIN },
    rules: {
      'no-restricted-imports': featureImports(),
      'no-restricted-syntax': ['error', ...PAGE_RULES, ...ICON_SIZES, ...guards()],
      'design/one-head-action': 'error',
    },
  },
  ...Object.entries(GUARD_EXCEPTIONS).map(([file, skip]) => ({
    files: [file],
    rules: {
      'no-restricted-syntax': ['error', ...PAGE_RULES, ...ICON_SIZES, ...guards(skip)],
    },
  })),
  ...Object.entries(DIARY_ROWS).map(([file, helpers]) => ({
    files: [file],
    rules: { 'no-restricted-imports': featureImports({ helpers }) },
  })),
  {
    // The week strip's day is a dense grid cell of its own kind (data-tap-exempt="grid").
    files: ['apps/web/src/features/diary/WeekStrip.tsx'],
    rules: { 'no-restricted-imports': featureImports({ helpers: ['choiceHoverClass'] }) },
  },
  {
    // Exceptions of the skill (plan section 7, rule 8), each named in "Enforced" and no others.
    files: [ASSISTANT_BUTTON],
    rules: {
      'no-restricted-imports': featureImports({ textarea: true, label: true }),
      'no-restricted-syntax': ['error', ...TAPPABLE, ...DATE_TIME, ...STYLE, ...UNDO, ...DESTRUCTIVE],
    },
  },
  {
    // SkinFace (see above) keeps every other rule of a page file; its picture and its 26 and 13 px sizes
    // belong to the pixel figure (guards images and numbers).
    files: [SKIN_FACE],
    rules: { 'no-restricted-syntax': ['error', ...PAGE_RULES, ...guards(['images', 'numbers'])] },
  },
);
