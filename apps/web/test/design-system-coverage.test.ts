import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * The library is closed: every building block in `apps/web/src/components` is named in the lookup table of the
 * design system and shown in the gallery, so whoever adds one (any person, any agent) cannot forget either.
 *
 * What counts: every exported React component of a `.tsx` file under `src/components` (ui primitives included),
 * that is a value export whose name starts with a capital and a lower-case letter (`ItemRow`, `Stat`; constants
 * such as `CAM_ERRORS` are no component). A part named after a component of the same file (`DialogContent` of
 * `Dialog`, `SectionBody` of `Section`) is covered by that component.
 *
 * Named in the table: the name stands as a whole word in a section "Task → component", that is the index of the
 * core `docs/design-system.md` or the full entries of an area file `docs/design-system/*.md`.
 * In the gallery: the name stands as a whole word in `src/features/design/DesignPage.tsx`; a block of
 * `components/desktop` in `DesktopGallery.tsx`, which that page shows.
 */

const ROOT = join(__dirname, '../../..');
const COMPONENTS = join(__dirname, '../src/components');
const GALLERY = join(__dirname, '../src/features/design/DesignPage.tsx');
/** The desktop building blocks have their own part of the gallery, loaded on a computer only. */
const DESKTOP_GALLERY = join(__dirname, '../src/features/design/DesktopGallery.tsx');
const DOC = join(ROOT, 'docs/design-system.md');
const AREAS = join(ROOT, 'docs/design-system');

/** No gallery entry needed, each with its reason. Keep it short: a new component goes into the gallery. */
const NOT_IN_GALLERY: Record<string, string> = {
  PhotoCaptureSheet: 'needs a camera (the gallery shows the FullscreenOverlay it is built on)',
  LabelCaptureSheet: 'needs a camera and the label call',
  BarcodeScanSheet: 'needs a camera (the gallery shows BarcodeScanner without its picture)',
  BarcodeCamera: 'needs a camera (the gallery shows BarcodeScanner, CameraControls and CameraUnavailable)',
  AddSheetProvider: 'the provider of the signed-in layout; the gallery opens the AddSheet through it',
  PageFooter: 'drawn by Page footer and FullscreenOverlay, both in the gallery',
  RowEnd: 'the end line inside ItemRow, FooterRow and DisclosureRow, all in the gallery',
  FieldNote: 'the hint and error line inside Field, TextField and TextAreaField',
  HintCount: 'the counter inside HintField near its limit',
  MacroShareBar: 'a part of NutrientBreakdown',
  EnergySplitBar: 'a part of NutrientBreakdown',
  MicroRow: 'a part of NutrientBreakdown',
  AppLogo: 'drawn by BrandHeader',
  AppIcon: 'drawn by the install Banner',
  ScanFoodIcon: 'drawn by the food tile of the AddSheet',
  Wheel: 'only inside AmountEditor',
  ComposerField: 'the editable element inside EntryComposer',
  PageShell: 'the scrolling box of Page followKeyboard (/design/composer)',
  DragStateProvider: 'hands the state of a drag to the rows, draws nothing',
};

/** Primitives of components/ui that pages never take (ESLint refuses them in features/ and app/); the table
 *  names the component built on each. They need neither a row nor a gallery entry. */
const PRIMITIVES: Record<string, string> = {
  Input: 'TextField, SearchField, NameField',
  Textarea: 'TextAreaField, HintField',
  Label: 'Field',
  Checkbox: 'CheckboxRow',
  Switch: 'SwitchRow',
  Slider: 'Scrubber, AmountEditor, TotalAmount',
  RadioGroup: 'ChoiceList',
  Tabs: 'SearchScopeTabs',
  ToggleGroup: 'RangeSwitch, ChoiceList',
  Toggle: 'RangeSwitch, ChoiceChips',
  Drawer: 'AddSheet, Dialog, FullscreenOverlay',
};

/** Named in the doc but outside the table today. Each line here is a missing table entry: add the entry to its
 *  area file and the index of docs/design-system.md, then delete the line. */
const NOT_IN_TABLE: Record<string, string> = {};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return name.endsWith('.tsx') ? [path] : [];
  });
}

const COMPONENT_NAME = /^[A-Z][a-z]/;

/** The exported component names of one source text (value exports only, no types). */
function exportedComponents(source: string): string[] {
  const file = ts.createSourceFile('x.tsx', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  const names: string[] = [];
  const exported = (node: ts.Node) =>
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  for (const node of file.statements) {
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name && exported(node))
      names.push(node.name.text);
    if (ts.isVariableStatement(node) && exported(node))
      for (const d of node.declarationList.declarations) if (ts.isIdentifier(d.name)) names.push(d.name.text);
    if (ts.isExportDeclaration(node) && !node.isTypeOnly && !node.moduleSpecifier && node.exportClause)
      if (ts.isNamedExports(node.exportClause))
        for (const el of node.exportClause.elements) if (!el.isTypeOnly) names.push(el.name.text);
  }
  return [...new Set(names)].filter((n) => COMPONENT_NAME.test(n));
}

/** The component of the same file a part is named after (`DialogContent` → `Dialog`), else the name itself. */
function familyOf(name: string, sameFile: string[]): string {
  const roots = sameFile.filter(
    (other) => other !== name && name.startsWith(other) && /^[A-Z]/.test(name.slice(other.length)),
  );
  return roots.sort((a, b) => a.length - b.length)[0] ?? name;
}

/** The section "Task → component" of one design system document. */
function lookupTable(doc: string): string {
  const start = doc.search(/^## Task → component/m);
  if (start < 0) return '';
  const rest = doc.slice(start + 1);
  const end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
}

const word = (text: string, name: string) => new RegExp(`\\b${name}\\b`).test(text);

describe('helpers', () => {
  it('finds exported components and leaves types, constants and private functions out', () => {
    const src = `
      export function ItemRow() { return null; }
      export const Stat = () => null;
      export const CAM_ERRORS = {};
      export type RowProps = {};
      function Inner() { return null; }
      const Dialog = () => null; const DialogContent = () => null;
      export { Dialog, DialogContent, type RowProps as P };
    `;
    expect(exportedComponents(src).sort()).toEqual(['Dialog', 'DialogContent', 'ItemRow', 'Stat']);
  });
  it('maps a part to the component it is named after', () => {
    expect(familyOf('DialogContent', ['Dialog', 'DialogContent'])).toBe('Dialog');
    expect(familyOf('ItemList', ['ItemRow', 'ItemList'])).toBe('ItemList');
    expect(familyOf('Stat', ['StatGrid', 'Stat'])).toBe('Stat');
  });
  it('reads only the lookup table of the document', () => {
    const doc = '# T\nIntro Foo\n## Task → component\n| a | `Bar` |\n## Tokens\nBaz';
    expect(word(lookupTable(doc), 'Bar')).toBe(true);
    expect(word(lookupTable(doc), 'Foo')).toBe(false);
    expect(word(lookupTable(doc), 'Baz')).toBe(false);
  });
});

/** The whole lookup table: the index of the core plus the entries of every area file. */
function lookupTables(): string {
  const areas = existsSync(AREAS)
    ? readdirSync(AREAS)
        .filter((name) => name.endsWith('.md'))
        .map((name) => join(AREAS, name))
    : [];
  return [DOC, ...areas].map((path) => lookupTable(readFileSync(path, 'utf8'))).join('\n');
}

describe('every building block is in the lookup table and the gallery', () => {
  const table = lookupTables();
  const gallery = readFileSync(GALLERY, 'utf8');
  const desktopGallery = readFileSync(DESKTOP_GALLERY, 'utf8');
  const shownIn = (b: { file: string }) => (b.file.startsWith('desktop/') ? desktopGallery : gallery);
  const blocks = files(COMPONENTS).flatMap((path) => {
    const names = exportedComponents(readFileSync(path, 'utf8'));
    return names.map((name) => ({ name, family: familyOf(name, names), file: relative(COMPONENTS, path) }));
  });
  const isPrimitive = (b: { family: string }) => b.family in PRIMITIVES;

  it('reads a lookup table and finds components', () => {
    expect(table.length, 'no section "Task → component" in docs/design-system.md').toBeGreaterThan(1000);
    expect(blocks.length).toBeGreaterThan(100);
  });

  it('names each in the table (docs/design-system.md and docs/design-system/*.md)', () => {
    const missing = blocks
      .filter((b) => !isPrimitive(b) && !(b.family in NOT_IN_TABLE))
      .filter((b) => !word(table, b.name) && !word(table, b.family))
      .map((b) => `${b.name} (components/${b.file})`);
    expect(
      missing,
      'add an entry to an area file of docs/design-system and a line to the core index',
    ).toEqual([]);
  });

  it('shows each in the gallery (features/design/DesignPage.tsx)', () => {
    const missing = blocks
      .filter((b) => !isPrimitive(b) && !(b.name in NOT_IN_GALLERY) && !(b.family in NOT_IN_GALLERY))
      .filter((b) => !word(shownIn(b), b.name) && !word(shownIn(b), b.family))
      .map((b) => `${b.name} (components/${b.file})`);
    expect(missing, 'show the component in the gallery /design').toEqual([]);
    expect(gallery, 'the gallery shows its desktop part').toContain('<DesktopGallery />');
  });

  it('keeps the exemption lists honest: each names an existing component that still needs it', () => {
    const names = new Set(blocks.map((b) => b.name));
    const stale = [
      ...Object.keys(NOT_IN_GALLERY).filter(
        (n) => !names.has(n) || word(gallery, n) || word(desktopGallery, n),
      ),
      ...Object.keys(NOT_IN_TABLE).filter((n) => !names.has(n) || word(table, n)),
      ...Object.keys(PRIMITIVES).filter((n) => !names.has(n)),
    ];
    expect(stale, 'delete these lines from the exemption lists').toEqual([]);
  });
});
