import { MAX_LOOK_VIEWS, MAX_VIEW_NAME } from '@ft/shared';
import { ChoiceChips } from '@/components/ChoiceChips';
import { DashCard } from '@/components/desktop/DashGrid';
import { NewName } from '@/components/desktop/NewName';
import { useStored } from '@/lib/deskStore';
import { SwatchCheck } from '@/components/desktop/SwatchCheck';
import { HeadMenu } from '@/components/HeadMenu';
import { ListHeading } from '@/components/Page';
import { notify } from '@/lib/notify';
import { GROUPS, MEASURES } from '../shared/measures';
import { known, START_VIEWS, type Picked, type View } from './views';

/** The choice of measures at the top: saved views and every measure by itself. It holds for everything below. */
export function Picker({ picked: { keys, setKeys, add, drop } }: { picked: Picked }) {
  const [views, setViews] = useStored<View[]>('analysis.sets', START_VIEWS);
  const current = views.find((v) => known(v.keys).join() === keys.join()) ?? null;
  const remove = (v: View) => {
    setViews(views.filter((x) => x.name !== v.name));
    notify.undo(`„${v.name}“ gelöscht`, () => setViews(views));
  };
  const save = (name: string) => {
    setViews([...views.filter((v) => v.name !== name), { name, keys: [...keys] }]);
    notify.undo(`„${name}“ gespeichert`, () => setViews(views));
  };
  return (
    <DashCard
      span={12}
      title="Größen"
      action={
        current ? (
          <HeadMenu
            label={`Aktionen für ${current.name}`}
            items={[{ kind: 'destructive', label: 'Ansicht löschen', onSelect: () => remove(current) }]}
          />
        ) : (
          <NewName
            label="Ansicht speichern"
            field="Name der Ansicht"
            maxLength={MAX_VIEW_NAME}
            disabled={!keys.length || views.length >= MAX_LOOK_VIEWS}
            className="[&:has(input)]:w-64"
            onAdd={save}
          />
        )
      }
    >
      <div className="grid gap-3 px-4 pb-4">
        <ChoiceChips
          label="Gespeicherte Ansichten"
          options={views.map((v) => ({ value: v.name, label: v.name }))}
          value={current?.name ?? null}
          onChange={(name) => {
            const v = views.find((x) => x.name === name);
            if (v) setKeys(v.keys);
          }}
        />
        <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border/70 pt-3">
          {GROUPS.map((g) => (
            <div key={g} role="group" aria-label={g}>
              <ListHeading inset className="mb-0.5 px-2 pb-0 text-xs">
                {g}
              </ListHeading>
              <div className="flex flex-wrap">
                {MEASURES.filter((m) => m.group === g).map((m) => (
                  <SwatchCheck
                    key={m.key}
                    label={m.label}
                    color={m.ink ?? m.color}
                    checked={keys.includes(m.key)}
                    onChange={(on) => (on ? add(m.key) : drop(m.key))}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </DashCard>
  );
}
