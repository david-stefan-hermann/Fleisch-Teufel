/**
 * An exercise as a moving 3D figure. `full` with muscles and common mistakes, `mini` the picture only. Each form has
 * a fixed height. The player (three.js) and the files are loaded only once there is a clip to show, and closing
 * drops them together with the drawing surface. Without a chunk, a file or WebGL the place stays empty and quiet.
 */
import { useEffect, useRef, useState } from 'react';
import { ChoiceChips } from '@/components/ChoiceChips';
import { IconPause, IconPlay } from '@/components/icons';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Spinner } from '@/components/Spinner';
import { Button } from '@/components/ui/button';
import { EXERCISE_3D_DATA, useSex, type CatalogEntry } from '@/lib/exerciseCatalog';
import { MISTAKES, MUSCLES } from '@/lib/exerciseWords';
import { cn } from '@/lib/utils';
import type { ExercisePlayer } from '@/vendor/exercise-player/index';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A token of the app as `rgb()`: three.js reads no `oklch`. */
function tokenColor(name: string) {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return 'gray';
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'gray';
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

const NO_LOOK = { muscle: 0, mistake: '', wrong: true };

export function Exercise3D({
  clip,
  entry,
  variant = 'full',
  className,
}: {
  /** `null`: this exercise has no clip, the place stays empty. */
  clip: string | null;
  /** The entry of the collection for `clip`, once it is loaded (`useCatalog`). */
  entry: CatalogEntry | undefined;
  variant?: 'full' | 'mini';
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const onHit = useRef<(muscle: number) => void>(() => {});
  const [player, setPlayer] = useState<ExercisePlayer | null>(null);
  const [wanted, setWanted] = useState(false);
  if (clip && !wanted) setWanted(true);
  const [noPlayer, setNoPlayer] = useState(false);
  const [failed, setFailed] = useState('');
  const [shown, setShown] = useState('');
  const [playing, setPlaying] = useState(() => !reduced());
  const [slow, setSlow] = useState(false);
  const [look, setLook] = useState({ clip: '', ...NO_LOOK });
  const [sex, setSex] = useSex();
  const key = `${clip}-${sex}`;
  const { muscle, mistake, wrong } = look.clip === clip ? look : NO_LOOK;
  const set = (patch: Partial<typeof look>) =>
    setLook({ clip: clip ?? '', muscle, mistake, wrong, ...patch });
  const broken = !!clip && (noPlayer || failed === key);

  useEffect(() => {
    onHit.current = (hit) => {
      if (variant === 'full') set({ muscle: hit === muscle ? 0 : hit });
    };
  });

  useEffect(() => {
    if (!wanted) return;
    const box = host.current!;
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 size-full touch-none select-none';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Übung in 3D');
    box.append(canvas);
    let made: ExercisePlayer | null = null;
    let closed = false;
    import('@/vendor/exercise-player/index')
      .then(({ ExercisePlayer }) => {
        if (closed) return;
        made = new ExercisePlayer(canvas, {
          data: EXERCISE_3D_DATA,
          accent: tokenColor('--primary'),
          onMuscle: (hit) => onHit.current(hit),
        });
        setPlayer(made);
      })
      .catch(() => setNoPlayer(true));
    const theme = new MutationObserver(() => made?.setColors(tokenColor('--primary'), null));
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      closed = true;
      theme.disconnect();
      if (made) {
        made.dispose();
        // Browsers keep only a few WebGL contexts: give this one back at once.
        canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
      }
      canvas.remove();
      setPlayer(null);
    };
  }, [wanted]);

  useEffect(() => {
    if (!player || !clip || !entry) return;
    let current = true;
    const target = `${clip}-${sex}`;
    // A short wait: running over a list loads only where the pointer stays.
    const wait = window.setTimeout(() => {
      player
        .load(
          clip,
          sex,
          entry.muscles.map((m) => m.share),
        )
        .then((ok) => {
          if (!ok || !current) return;
          setShown(target);
          setFailed('');
        })
        .catch(() => current && setFailed(target));
    }, 120);
    return () => {
      current = false;
      window.clearTimeout(wait);
    };
  }, [player, clip, sex, entry]);

  useEffect(() => {
    if (!player) return;
    const apply = () => (playing && !document.hidden ? player.play() : player.pause());
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => document.removeEventListener('visibilitychange', apply);
  }, [player, playing]);

  useEffect(() => {
    if (player) Object.assign(player, { speed: slow ? 0.5 : 1 });
  }, [player, slow]);

  useEffect(() => {
    if (!player || shown !== key) return;
    player.select(muscle);
    const m = entry?.mistakes.find((x) => x.id === mistake);
    player.compare(m ? { id: m.id, region: m.region } : null, wrong);
  }, [player, shown, key, entry, muscle, mistake, wrong]);

  const ready = !!clip && shown === key && !broken;
  const heading = 'text-xs font-semibold text-muted-foreground';
  return (
    <div
      data-3d={variant}
      data-3d-shown={ready ? key : ''}
      data-3d-broken={broken ? '' : undefined}
      className={cn('flex min-w-0 flex-col gap-3', variant === 'full' && 'h-154', className)}
    >
      <div
        className={cn(
          'relative shrink-0 overflow-hidden rounded-lg bg-muted',
          variant === 'mini' ? 'size-28' : 'h-72',
        )}
      >
        <div ref={host} hidden={broken} className={cn('absolute inset-0', !ready && 'invisible')} />
        {clip && !ready && !broken && (
          <div className="absolute inset-0 grid place-items-center">
            <Spinner />
          </div>
        )}
      </div>
      {variant === 'full' && clip && !broken && (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={playing ? 'Pause' : 'Abspielen'}
            title={playing ? 'Pause' : 'Abspielen'}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <IconPause /> : <IconPlay />}
          </Button>
          <ChoiceChips
            label="Tempo"
            options={[{ value: 'half', label: 'Halbes Tempo' }]}
            value={slow ? 'half' : null}
            onChange={(v) => setSlow(v !== null)}
            allowNone
          />
          <RangeSwitch
            label="Körper"
            className="ml-auto w-36"
            options={[
              { value: 'male', label: 'Mann' },
              { value: 'female', label: 'Frau' },
            ]}
            value={sex}
            onChange={setSex}
          />
        </div>
      )}
      {variant === 'full' && entry && !broken && (
        <>
          <div className="grid gap-1.5">
            <h3 className={heading}>Muskeln</h3>
            <ChoiceChips
              label="Muskeln"
              className="min-h-20 content-start"
              options={entry.muscles.map((m, i) => ({ value: i + 1, label: MUSCLES[m.name] ?? m.name }))}
              value={muscle || null}
              onChange={(v) => set({ muscle: v ?? 0, mistake: '' })}
              allowNone
            />
          </div>
          {entry.mistakes.length > 0 && (
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className={cn(heading, 'whitespace-nowrap')}>Häufige Fehler</h3>
                <RangeSwitch
                  label="Form"
                  className="w-44 shrink-0"
                  options={[
                    { value: 'wrong', label: 'Falsch' },
                    { value: 'right', label: 'Richtig' },
                  ]}
                  value={mistake ? (wrong ? 'wrong' : 'right') : null}
                  onChange={(v) => set({ wrong: v === 'wrong' })}
                  disabled={!mistake}
                />
              </div>
              <ChoiceChips
                label="Häufige Fehler"
                className="content-start"
                options={entry.mistakes.map((m) => ({
                  value: m.id,
                  label: MISTAKES.get(m.label) ?? m.label,
                }))}
                value={mistake || null}
                onChange={(v) => set({ mistake: v ?? '', muscle: 0, wrong: true })}
                allowNone
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
