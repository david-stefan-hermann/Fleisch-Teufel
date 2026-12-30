// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ESLint } from 'eslint';
import { getFileInfo } from 'prettier';
import { describe, expect, it } from 'vitest';

/**
 * Pins what `eslint.config.js` refuses in a page file (features/, app/): the table of hand-built UI from the
 * review of 2026-12-19. A rule that is loosened or dropped by accident fails here. The probes are linted as
 * text under a made-up path inside features/, nothing is written.
 */

const ROOT = join(__dirname, '../../..');
const PAGE = 'apps/web/src/features/probe/Probe.tsx';
const LIBRARY = 'apps/web/src/components/Probe.tsx';
const eslint = new ESLint({ cwd: ROOT });

async function errors(code: string, filePath = PAGE): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.map((m) => m.message);
}

const jsx = (body: string) => `export const A = () => ${body};\n`;

const REFUSED: [string, string, RegExp][] = [
  ['raw button', jsx('<button onClick={() => 1}>x</button>'), /Button, RowButton/],
  ['raw input', jsx('<input />'), /Build from components/],
  ['raw select', jsx('<select />'), /Build from components/],
  ['raw textarea', jsx('<textarea />'), /Build from components/],
  ['raw dialog', jsx('<dialog open>x</dialog>'), /Dialog, ConfirmDialog, FullscreenOverlay/],
  ['progress', jsx('<progress value={1} />'), /AnalyzingOverlay/],
  ['a with onClick', jsx('<a onClick={() => 1}>x</a>'), /Use Link/],
  ['role button', jsx('<div role="button" onClick={() => 1}>x</div>'), /Build from components/],
  ['aria-expanded on a div', jsx('<div aria-expanded="false">x</div>'), /Build from components/],
  ['contentEditable', jsx('<div contentEditable />'), /TextField/],
  ['hand-built row', jsx('<ul><li className="flex items-center gap-3 px-4 py-3">x</li></ul>'), /ItemRow/],
  ['hand-built card', jsx('<div className="rounded-lg border bg-card">x</div>'), /Section/],
  // One card head: the three hand-built heads of the diary.
  [
    'own action box of a card head',
    jsx(
      '<Section title="Training" action={<div className="flex items-center gap-1.5"><b /></div>}>x</Section>',
    ),
    /Section draws the box of its action/,
  ],
  [
    'own action box behind a condition',
    jsx('<Section title="Fotos" action={a && <span className="flex gap-1.5"><b /></span>}>x</Section>'),
    /Section draws the box of its action/,
  ],
  [
    'own title column of a card head',
    jsx('<Section title={<span className="flex min-h-11 items-center">Training</span>}>x</Section>'),
    /Section draws its title column/,
  ],
  ['drop shadow', jsx('<div className="drop-shadow-md" />'), /shadow-card/],
  ['backdrop blur', jsx('<div className="bg-card backdrop-blur-md" />'), /opaque token/],
  ['bare drop shadow', jsx('<div className="drop-shadow" />'), /shadow-card/],
  ['framed box', jsx('<div className="rounded-md border p-4">x</div>'), /Section \(a card\), Callout/],
  ['overlay', jsx('<div className="fixed inset-0 bg-background/80">x</div>'), /FullscreenOverlay/],
  ['palette colour', jsx('<div className="bg-red-500">x</div>'), /tokens/],
  ['colour-mix', jsx('<div className="stroke-[color-mix(in_oklch,red_3%,transparent)]" />'), /token\/NN/],
  ['free text size', jsx('<div className="text-[13px]">x</div>'), /Text sizes/],
  ['free radius', jsx('<div className="rounded-[10px]">x</div>'), /Radii/],
  ['free size', jsx('<div className="h-[22px]">x</div>'), /step of the scale/],
  ['free z-index', jsx('<div className="z-[99]">x</div>'), /step of the scale/],
  ['heading', jsx('<h2>x</h2>'), /Section title/],
  ['img', jsx('<img src="x" alt="" />'), /MealPhoto/],
  ['inline colour', jsx("<div style={{ color: 'red' }}>x</div>"), /inline style/],
  ['inline padding side', jsx('<div style={{ paddingTop: 3 }}>x</div>'), /inline style/],
  ['lucide-react', `import { X } from 'lucide-react';\n${jsx('<X />')}`, /components\/icons/],
  ['sonner', `import { toast } from 'sonner';\nexport const f = () => toast('x');\n`, /notify/],
  ['animate-spin', jsx('<span className="size-4 animate-spin" />'), /Spinner/],
  ['motion-safe:animate-spin', jsx('<span className="motion-safe:animate-spin" />'), /Spinner/],
  ['IconBusy', `import { IconBusy } from '@/components/icons';\n${jsx('<IconBusy />')}`, /Spinner/],
  ['icons.IconBusy', `import * as icons from '@/components/icons';\n${jsx('<icons.IconBusy />')}`, /Spinner/],
  ['ui/switch', `import { Switch } from '@/components/ui/switch';\n${jsx('<Switch />')}`, /SwitchRow/],
  ['ui/drawer', `import { Drawer } from '@/components/ui/drawer';\n${jsx('<Drawer />')}`, /AddSheet/],
  ['ui/toggle', `import { Toggle } from '@/components/ui/toggle';\n${jsx('<Toggle />')}`, /RangeSwitch/],
  [
    'createPortal',
    `import { createPortal } from 'react-dom';\nexport const f = () => createPortal(null, document.body);\n`,
    /FullscreenOverlay/,
  ],
];

describe('a page file refuses hand-built UI', () => {
  it.each(REFUSED)('%s', async (_name, code, message) => {
    const found = await errors(code);
    expect(
      found.some((m) => message.test(m)),
      found.join('\n') || 'no error',
    ).toBe(true);
  });

  it('cannot switch a rule off with a comment (noInlineConfig)', async () => {
    const found = await errors(`/* eslint-disable */\n${jsx('<button>x</button>')}`);
    expect(found.some((m) => /Build from components/.test(m))).toBe(true);
  });

  it('lets layout math over tokens and the library components through', async () => {
    const code = `import { Section } from '@/components/Page';\n${jsx(
      '<Section title="t"><div className="aspect-[3/4] grid-cols-[1fr_auto] pt-[var(--safe-top)] h-[calc(100dvh-2rem)]" /></Section>',
    )}`;
    expect(await errors(code)).toEqual([]);
  });
});

describe('the one spinner', () => {
  it('lets a page take Spinner, Button busy and the other icons', async () => {
    const code = `import { IconAdd } from '@/components/icons';\nimport { Spinner } from '@/components/Spinner';\nimport { Button } from '@/components/ui/button';\n${jsx(
      '<div><Spinner size={5} /><Button busy><IconAdd aria-hidden />x</Button></div>',
    )}`;
    expect(await errors(code)).toEqual([]);
  });

  it('every refusal says Spinner and ends with the doc', async () => {
    const found = await errors(jsx('<span className="animate-spin" />'));
    expect(found.find((m) => /Spinner/.test(m))).toMatch(/See docs\/design-system\.md\.$/);
  });
});

describe('busy buttons', () => {
  const BUSY = /useSubmitting takes busy.* See docs\/design-system\.md\.$/;
  it.each([
    ['a Button that calls run', '<Button disabled={busy} onClick={() => void run(save)}>x</Button>'],
    ['a Button that calls run without disabled', '<Button onClick={() => { void run(save); }}>x</Button>'],
    ['a RowAction that calls x.run', '<RowAction onClick={() => void flow.run(save)}>x</RowAction>'],
    [
      'a DashedAddButton that calls run',
      '<DashedAddButton onClick={() => void run(add)}>x</DashedAddButton>',
    ],
    [
      'a submit button disabled by saving',
      '<Button type="submit" form="f" disabled={!valid || saving}>x</Button>',
    ],
  ])('refuses %s without busy', async (_name, body) => {
    expect((await errors(jsx(body))).some((m) => BUSY.test(m))).toBe(true);
  });

  it.each([
    ['busy', '<Button disabled={!valid} busy={busy} onClick={() => void run(save)}>x</Button>'],
    [
      'busy of its key',
      "<Button disabled={busy} busy={active === 'delete'} onClick={() => void run(remove, 'delete')}>x</Button>",
    ],
    [
      'a cancel button beside it',
      '<Button variant="outline" disabled={busy} onClick={onClose}>Abbrechen</Button>',
    ],
    ['a submit button with busy', '<Button type="submit" form="f" disabled={!valid} busy={busy}>x</Button>'],
  ])('lets %s through', async (_name, body) => {
    expect((await errors(jsx(body))).filter((m) => BUSY.test(m))).toEqual([]);
  });
});

describe('one group row', () => {
  const GROUP = /opens its parts is GroupRow.* See docs\/design-system\.md\.$/;
  it.each([
    [
      'a RowButton that toggles with a hand-placed chevron',
      `import { IconExpand } from '@/components/icons';\nimport { RowButton } from '@/components/tappable';\n${jsx(
        '<RowButton onClick={toggle}>2 Aktivitäten<IconExpand className="size-4" aria-hidden /></RowButton>',
      )}`,
    ],
    ['IconCollapse', `import { IconCollapse } from '@/components/icons';\n${jsx('<IconCollapse />')}`],
    ['icons.IconExpand', `import * as icons from '@/components/icons';\n${jsx('<icons.IconExpand />')}`],
    [
      'IconExpand under another name',
      `import { IconExpand as Down } from '@/components/icons';\n${jsx('<Down />')}`,
    ],
  ])('refuses %s in a page file', async (_name, code) => {
    expect((await errors(code)).some((m) => GROUP.test(m))).toBe(true);
  });

  it('lets a page take GroupRow and the other icons', async () => {
    const code = `import { GroupPart, GroupRow } from '@/components/GroupRow';\nimport { IconAdd } from '@/components/icons';\n${jsx(
      '<GroupRow id="g" to={{ to: "/" }} title="t" partsText="2 Zutaten" partsNoun="Zutaten" value={<IconAdd aria-hidden />} swipe={{}}><GroupPart to={{ to: "/" }} swipe={{}}>x</GroupPart></GroupRow>',
    )}`;
    expect(await errors(code)).toEqual([]);
  });

  it('the library draws the chevron (GroupRow, DisclosureRow)', async () => {
    const code = `import { IconExpand } from '@/components/icons';\n${jsx('<IconExpand className="size-3.5" />')}`;
    expect(await errors(code, LIBRARY)).toEqual([]);
  });

  it('each diary row takes only the one diary row class', async () => {
    const helper = (name: string) =>
      `import { ${name} } from '@/components/tappable';\nexport const c = ${name};\n`;
    const TAPPABLE_HELPERS = /Use the component: ItemRow/;
    const refused = async (name: string, file: string) =>
      (await errors(helper(name), `apps/web/src/features/${file}`)).some((m) => TAPPABLE_HELPERS.test(m));
    for (const file of [
      'diary/ExerciseCard.tsx',
      'diary/MealCard.tsx',
      'diary/DiaryDnd.tsx',
      'diary/share/DayShareImage.tsx',
      'diary/PendingAnalysisRow.tsx',
      'steps/StepsRow.tsx',
    ]) {
      expect(await refused('diaryRowClass', file), file).toBe(false);
      expect(await refused('rowClass', file), file).toBe(true);
      expect(await refused('rowWithLinkClass', file), file).toBe(true);
    }
    expect(await refused('diaryRowClass', 'diary/DiaryTrainingPage.tsx')).toBe(true);
    expect(await refused('rowClass', 'diary/DiaryTrainingPage.tsx')).toBe(true);
  });
});

describe('lint messages name building blocks that exist', () => {
  it('the hand-built row points at GroupRow and GroupPart', async () => {
    const found = await errors(jsx('<ul><li className="flex gap-3">x</li></ul>'));
    const message = found.find((m) => /ItemRow in an ItemList/.test(m));
    expect(message).toMatch(/GroupRow/);
    expect(message).toMatch(/GroupPart/);
    expect(message).not.toMatch(/SubRow/);
  });
});

describe('the assistant figure has its two exceptions', () => {
  const FIGURE = 'apps/web/src/features/assistant/AssistantButton.tsx';
  const takes = (name: string) =>
    `import { ${name} } from '@/components/ui/${name.toLowerCase()}';\n${jsx(`<${name} />`)}`;

  it.each(['Textarea', 'Label'])('may import ui %s, no other page file may', async (name) => {
    expect(await errors(takes(name), FIGURE)).toEqual([]);
    expect((await errors(takes(name))).length).toBeGreaterThan(0);
  });

  it('but no other primitive', async () => {
    expect((await errors(takes('Input'), FIGURE)).length).toBeGreaterThan(0);
  });
});

describe('worktrees of other sessions are not linted or formatted', () => {
  // The patterns are relative to their own file: inside a worktree (itself under `.claude/worktrees` of the main
  // checkout) they only hit worktrees nested in it, so its own files are still checked.
  const NESTED = '.claude/worktrees/other/apps/web/src/features/probe/Probe.tsx';
  const prettierIgnores = async (path: string) =>
    (
      await getFileInfo(join(ROOT, path), {
        ignorePath: [join(ROOT, '.gitignore'), join(ROOT, '.prettierignore')],
      })
    ).ignored;

  it('ESLint skips them and checks the files here', async () => {
    expect(await eslint.isPathIgnored(NESTED)).toBe(true);
    expect(await eslint.isPathIgnored(PAGE)).toBe(false);
  });

  it('Prettier skips them and checks the files here', async () => {
    expect(await prettierIgnores(NESTED)).toBe(true);
    expect(await prettierIgnores(PAGE)).toBe(false);
  });
});

describe('the library itself may use raw elements', () => {
  it('turns the busy icon in components/ (Spinner)', async () => {
    const code = `import { IconBusy } from '@/components/icons';\n${jsx('<IconBusy className="animate-spin" />')}`;
    expect(await errors(code, LIBRARY)).toEqual([]);
  });

  it('takes a button and a heading in components/', async () => {
    expect(await errors(jsx('<div><h2>x</h2><button type="button">x</button></div>'), LIBRARY)).toEqual([]);
  });
});

describe('one action per head (plan 2026-12-koepfe-ein-menue, H1)', () => {
  const HEAD = /One action per head: put them into HeadMenu.* See docs\/design-system\.md\.$/;
  const refused = async (code: string, file = PAGE) => (await errors(code, file)).some((m) => HEAD.test(m));
  it.each([
    [
      'two icons in a page head',
      '<Page title="t" actions={<><Button>a</Button><Button>b</Button></>}>x</Page>',
    ],
    [
      'a conditional pin beside a trash',
      '<Page title="t" actions={<>{stored && <PinButton pin={p} />}<Button>b</Button></>}>x</Page>',
    ],
    [
      'paste, menu and add in a card head',
      '<Section title="t" action={<>{c && <PasteButton />}<DiaryMealMenu /><Button>+</Button></>}>x</Section>',
    ],
    [
      'a menu beside another icon',
      '<Section title="t" action={<><HeadMenu label="a" items={[]} /><Button>+</Button></>}>x</Section>',
    ],
  ])('refuses %s', async (_name, body) => {
    expect(await refused(jsx(body))).toBe(true);
  });

  it.each([
    [
      'the menu of a selection beside the X that ends it',
      '<Page title="t" actions={<><HeadMenu label="a" items={[]} /><SelectionClose onClose={f} /></>}>x</Page>',
    ],
    [
      'the arrow that takes back beside the menu',
      '<Page title="t" actions={<><UndoButton last={l} onUndo={f} /><HeadMenu label="a" items={[]} /></>}>x</Page>',
    ],
    [
      'the cloud beside the menu',
      '<Page title="t" actions={<><SyncIndicator /><HeadMenu label="a" items={[]} /></>}>x</Page>',
    ],
    [
      'the syringe beside the menu',
      '<Section title="t" action={<><BolusSyringeButton state={s} mealId="m" mealName="n" /><HeadMenu label="a" items={[]} /></>}>x</Section>',
    ],
    [
      'the picker beside one icon',
      '<Page title="t" actions={<><HeaderMealPicker date="d" meal={0} onChange={f} /><Button>a</Button></>}>x</Page>',
    ],
    [
      'a marked sign beside the menu',
      '<Section title="t" action={<><Button data-head-indicator="">s</Button><HeadMenu label="a" items={[]} /></>}>x</Section>',
    ],
    ['one icon alone', '<Page title="t" actions={<Button>a</Button>}>x</Page>'],
  ])('lets %s through', async (_name, body) => {
    expect(await refused(jsx(body))).toBe(false);
  });

  it('no page is let through any more: GUARD_EXCEPTIONS holds no `heads` (blocks 3 to 5 done)', async () => {
    const body = jsx('<Page title="t" actions={<><Button>a</Button><Button>b</Button></>}>x</Page>');
    expect(await refused(body, 'apps/web/src/features/meals/MealEditor.tsx')).toBe(true);
    expect(readFileSync(join(ROOT, 'eslint.config.js'), 'utf8')).not.toMatch(/\['heads'\]|'heads'/);
  });
});

describe('the head cluster (plan 2026-12-koepfe-ein-menue, H6)', () => {
  const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
  it('Page, Section and DialogHeader draw their action box as the one head cluster', () => {
    const page = read('apps/web/src/components/Page.tsx');
    expect(page.match(/className="head-icons[^"]*"|cn\('head-icons[^']*'/g)).toHaveLength(2);
    expect(page.match(/data-head-cluster=""/g)).toHaveLength(2);
    const dialog = read('apps/web/src/components/ui/dialog.tsx');
    expect(dialog).toMatch(/className="head-icons[^"]*" data-head-action="" data-head-cluster=""/);
  });

  it('the pitch is one token of 36 px', () => {
    const css = read('apps/web/src/index.css');
    expect(css).toMatch(/--head-icon-pitch: 2\.25rem;/);
    expect(css).toMatch(/\.head-icons > \[data-size='icon'\] \{\s*width: var\(--head-icon-pitch\);/);
  });
});

/**
 * `radix-ui` and `vaul` (the assistant's drawer) share one copy of every Radix package. With two, each keeps its own
 * stack of layers and focus traps, so a dialog or menu over the drawer no longer knows the drawer below it. A
 * bump of `radix-ui` alone leaves `vaul` on the old copy in the lockfile.
 */
it('the lockfile holds one version of every Radix package', () => {
  const lock = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');
  const versions = new Map<string, Set<string>>();
  for (const [, name, version] of lock.matchAll(/^ {2}'(@radix-ui\/[^@']+)@([^('"]+)/gm))
    versions.set(name!, (versions.get(name!) ?? new Set()).add(version!));
  expect(versions.size).toBeGreaterThan(20);
  expect([...versions].filter(([, v]) => v.size > 1).map(([name, v]) => [name, ...v])).toEqual([]);
});
