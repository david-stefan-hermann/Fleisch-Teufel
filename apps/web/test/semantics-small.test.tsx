import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalyzingOverlay } from '@/components/AnalyzingOverlay';
import { CalorieRing } from '@/components/CalorieRing';
import { ConflictBanner } from '@/components/ConflictBanner';
import { EditableNameList } from '@/components/EditableNameList';
import { IngredientCard } from '@/components/IngredientCard';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { ListHeading } from '@/components/Page';
import { PageSkeleton } from '@/components/PageSkeleton';
import { SearchScopeTabs } from '@/components/SearchScopeTabs';
import { SubRow, SubRows } from '@/components/SubRows';
import { SuggestionRow } from '@/components/SuggestionTile';
import { SyncIndicator } from '@/components/SyncIndicator';
import { TabBar } from '@/components/TabBar';
import { SectionToggle, SwitchRow } from '@/components/tappable';
import { Badge } from '@/components/ui/badge';
import { Collapsible } from '@/components/ui/collapsible';
import type { SyncState } from '@/sync/syncEngine';

/** Findings N12, N15 to N19, N23, N24 of the library review (semantics and small states). */

afterEach(cleanup);

let syncState: SyncState;
const listeners = new Set<() => void>();
const sync = {
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getState: () => syncState,
  sync: vi.fn(async () => {}),
};
vi.mock('@/app/session', () => ({ useSession: () => ({ sync }) }));
vi.mock('@/components/AddSheet', () => ({ useAddSheet: () => ({ open: () => {} }) }));

async function renderInRouter(ui: ReactNode) {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const result = render(<RouterProvider router={router} />);
  await router.load();
  return result;
}

describe('N12 SearchScopeTabs', () => {
  it('names the tab list and points every tab at the result list', () => {
    render(
      <SearchScopeTabs
        tabs={[
          { id: 'frequent', label: 'Häufig' },
          { id: 'recent', label: 'Kürzlich' },
        ]}
        value="frequent"
        filter={null}
        onPick={() => {}}
        controls="results"
      />,
    );
    expect(screen.getByRole('tablist', { name: 'Liste' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Kürzlich' }).getAttribute('aria-controls')).toBe('results');
  });
});

describe('N15 headings and lists', () => {
  it('SectionToggle: the heading holds the button, not the other way round', () => {
    render(
      <Collapsible>
        <SectionToggle>Offene Analysen (2)</SectionToggle>
      </Collapsible>,
    );
    const heading = screen.getByRole('heading', { level: 2, name: 'Offene Analysen (2)' });
    const button = screen.getByRole('button', { name: 'Offene Analysen (2)' });
    expect(heading.contains(button)).toBe(true);
    expect(button.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
    expect(button.getAttribute('data-row-foot')).toBe('');
  });

  it('ListHeading inset is an h3 under the card title, with the same look', () => {
    render(
      <>
        <ListHeading>Alle Sportarten</ListHeading>
        <ListHeading inset>Zuletzt</ListHeading>
      </>,
    );
    const page = screen.getByRole('heading', { name: 'Alle Sportarten' });
    const inset = screen.getByRole('heading', { name: 'Zuletzt' });
    expect(page.tagName).toBe('H2');
    expect(inset.tagName).toBe('H3');
    const look = (el: HTMLElement) =>
      el.className
        .split(' ')
        .filter((c) => !c.startsWith('pt-'))
        .sort();
    expect(look(inset)).toEqual(look(page));
  });

  it('the lists keep their list role (Safari drops it with list-style none)', () => {
    render(
      <>
        <ItemList label="Fotos">
          <ItemRow title="Apfel" />
        </ItemList>
        <SubRows id="parts" label="Zutaten">
          <SubRow>Haferflocken</SubRow>
        </SubRows>
        <SuggestionRow caption="Zuletzt" label="Vorschläge">
          <li>Apfel</li>
        </SuggestionRow>
        <EditableNameList
          names={['Rücken']}
          noun="Posen"
          empty="Keine"
          maxLength={40}
          onRemove={() => Promise.resolve(null)}
        />
      </>,
    );
    for (const name of ['Fotos', 'Zutaten', 'Vorschläge', 'Posen'])
      expect(screen.getByRole('list', { name }).getAttribute('role')).toBe('list');
  });
});

describe('N16 states are announced', () => {
  it('the skeleton says that it loads', async () => {
    await renderInRouter(<PageSkeleton title="Konto" />);
    expect((await screen.findByRole('status')).textContent).toBe('Lädt…');
  });

  it('the conflict banner is an alert, read when it appears', () => {
    render(<ConflictBanner onReload={() => {}} onKeep={() => {}} />);
    expect(screen.getByRole('alert').textContent).toContain('Auf einem anderen Gerät geändert');
  });

  it('the sync cloud keeps a live region that speaks only of errors', () => {
    syncState = {
      status: 'idle',
      lastSyncAt: null,
      pending: 0,
      error: null,
      rejected: 0,
      needsUpdate: false,
      clockOffset: 0,
    };
    render(<SyncIndicator />);
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    act(() => {
      syncState = { ...syncState, status: 'error', error: 'Server nicht erreichbar' };
      listeners.forEach((l) => l());
    });
    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Server nicht erreichbar');
  });

  it('the "+" of the tab bar says that it opens a dialog', async () => {
    await renderInRouter(<TabBar />);
    expect((await screen.findByRole('button', { name: 'Eintragen' })).getAttribute('aria-haspopup')).toBe(
      'dialog',
    );
  });
});

describe('N17 ItemRow select', () => {
  it('a tap on the trailing action does not toggle the selection', () => {
    const onCheck = vi.fn();
    const onAction = vi.fn();
    render(
      <ItemList>
        <ItemRow
          title="Apfel"
          onOpen={() => {}}
          trailing={<button onClick={onAction}>Löschen</button>}
          select={{ active: true, checked: false, onCheck, label: 'Apfel auswählen' }}
        />
        <ItemRow
          title="Birne"
          trailing={<button onClick={onAction}>Entfernen</button>}
          select={{ active: true, checked: false, onCheck, label: 'Birne auswählen' }}
        />
      </ItemList>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Entfernen' }));
    expect(onAction).toHaveBeenCalledTimes(2);
    expect(onCheck).not.toHaveBeenCalled();
    // The rest of the row still toggles.
    fireEvent.click(screen.getByRole('button', { name: 'Apfel' }).parentElement!);
    expect(onCheck).toHaveBeenCalledWith(true);
  });
});

describe('N18 SwitchRow', () => {
  it('a disabled row looks disabled as a whole; keyboard focus draws the row ring', () => {
    render(<SwitchRow label="Schritte anrechnen" checked onCheckedChange={() => {}} disabled />);
    const row = screen.getByRole('switch').closest('label')!;
    expect(row.className).toContain('has-[button:disabled]:opacity-50');
    expect(row.className).toContain('has-[button:disabled]:pointer-events-none');
    expect(row.className).toContain('has-[button:focus-visible]:ring-2');
    expect(row.className).toContain('has-[button:focus-visible]:ring-focus-ring');
    expect(row.className).toContain('has-[button:focus-visible]:ring-inset');
  });
});

describe('N19 CalorieRing', () => {
  it('draws no arc (no round-capped dot) at 0 kcal', () => {
    const { container } = render(<CalorieRing eaten={0} budget={2000} />);
    const arcs = container.querySelectorAll('circle');
    expect(arcs[1]?.getAttribute('stroke')).toBe('none');
  });

  it('draws the arc once something is eaten', () => {
    const { container } = render(<CalorieRing eaten={500} budget={2000} />);
    expect(container.querySelectorAll('circle')[1]?.getAttribute('stroke')).toBe('var(--primary)');
  });
});

describe('N23 AnalyzingOverlay', () => {
  it('the status reads the title, not all three steps at once', () => {
    const { container } = render(<AnalyzingOverlay />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(container.querySelector('.ai-steps')!.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('N24 long texts', () => {
  it('a badge is at most as wide as its place and a text-only badge ends with an ellipsis', () => {
    render(<Badge>Gespeichert als „Sehr langer Name eines Trainings“</Badge>);
    const badge = screen.getByText(/Gespeichert als/);
    expect(badge.className).toContain('max-w-full');
    expect(badge.className).toContain('[&:not(:has(>*))]:text-ellipsis');
  });

  it('a long brand in an ingredient card wraps', () => {
    render(
      <IngredientCard name="Joghurt" brand="Molkereigenossenschaftsverbund" kcal={120} onRemove={() => {}}>
        <p>x</p>
      </IngredientCard>,
    );
    expect(screen.getByText('Molkereigenossenschaftsverbund').className).toContain('break-words');
  });
});
