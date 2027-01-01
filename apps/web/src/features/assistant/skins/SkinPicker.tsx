/**
 * Mehr → Aussehen, section "Assistent": whether the floating button shows (the add sheet always has
 * it), its size and its figure (standard, the built-in ones, uploaded packs). The choice goes to every device.
 */
import { SwitchRow } from '@/components/tappable';
import { IconAdd } from '@/components/icons';
import type { ComponentProps, ReactNode } from 'react';
import { ChoiceTiles, type ChoiceTile } from '@/components/ChoiceTiles';
import { ItemList } from '@/components/ItemRow';
import { Section, SectionBody } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import {
  setAssistantButton,
  setAssistantSize,
  setAssistantSkin,
  useAppearance,
  type AssistantSize,
} from '@/lib/appearance';
import { initialState } from '../machine';
import { BUILTIN_SKINS } from './builtin';
import { SkinFace, STANDARD_SKIN, type SkinView } from './SkinFace';
import { builtinView } from './useSkin';

/** The button at rest, as a picture on a tile. */
export function SkinPreview({ skin }: { skin: SkinView }) {
  // Pixel art stands on the foot of the 56 px button and reaches above it: on a tile it sits in the middle, moved by
  // whole pixels.
  const box = skin.kind === 'pictures' ? skin.pixel : null;
  const down = box ? Math.round(28 - (box.y + box.size / 2)) : 0;
  return (
    <span
      className="ai-btn ai-still"
      data-skin={skin.id}
      data-style={skin.style}
      data-state="idle"
      data-edge="right"
      style={down ? { translate: `0 ${down}px` } : undefined}
    >
      <SkinFace skin={skin} state={initialState} warn={false} />
    </span>
  );
}

const SIZES: { value: AssistantSize; label: string }[] = [
  { value: 'small', label: 'Klein' },
  { value: 'medium', label: 'Mittel' },
  { value: 'large', label: 'Groß' },
];

/** What the uploaded figures add to the tiles (`useUploadedSkins`). */
export interface SkinUploads {
  options: ChoiceTile<string>[];
  /** Chooses an uploaded figure (loads it first when the device has no copy). */
  choose: (id: string) => void;
  add: NonNullable<ComponentProps<typeof ChoiceTiles>['add']>;
  /** The question before a figure is deleted. */
  dialog: ReactNode;
}

export function AssistantAppearance({ uploads }: { uploads?: SkinUploads }) {
  const a = useAppearance();
  const skins = [STANDARD_SKIN, ...BUILTIN_SKINS.map((b) => builtinView(b))];
  const own = new Set(skins.map((s) => s.id));
  return (
    <Section title="Assistent">
      <ItemList>
        <li>
          <SwitchRow
            label="Schwebender Knopf"
            checked={a.assistantButton}
            onCheckedChange={setAssistantButton}
          />
        </li>
      </ItemList>
      <SectionBody divided>
        <RangeSwitch
          label="Größe des Knopfs"
          size="lg"
          options={SIZES}
          value={a.assistantSize}
          onChange={setAssistantSize}
        />
        <ChoiceTiles
          label="Figur des Assistenten"
          value={a.assistantSkin}
          onChange={(id) => (own.has(id) ? setAssistantSkin(id) : uploads?.choose(id))}
          options={[
            ...skins.map((s) => ({ value: s.id, label: s.name, picture: <SkinPreview skin={s} /> })),
            ...(uploads?.options ?? []),
          ]}
          add={uploads?.add}
        />
      </SectionBody>
      {uploads?.dialog}
    </Section>
  );
}

/** The picture of the tile "Eigene Figur". */
export function AddSkinPicture() {
  return (
    <span className="grid size-14 place-items-center rounded-full border-2 border-dashed border-input text-muted-foreground">
      <IconAdd className="size-5" aria-hidden />
    </span>
  );
}
