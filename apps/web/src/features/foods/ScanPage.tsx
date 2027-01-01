import { useHasCamera } from '@/hooks/useHasCamera';
import { FileDrop } from '@/components/FileDrop';
import { Callout } from '@/components/Callout';
import { Footnote } from '@/components/Footnote';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { IconKeyboard, IconLabel, IconLibrary, IconUnknownProduct } from '@/components/icons';
import { useCallback, useEffect, useState, useRef } from 'react';
import { useDb } from '@/app/session';
import { BarcodeCamera } from '@/components/BarcodeCamera';
import { validGtin } from '@/components/BarcodeScanner';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/Field';
import { lookupBarcode } from '@/foods/foodService';
import { useAiStatus } from '@/hooks/useAiStatus';

type State =
  | { kind: 'scanning' }
  | { kind: 'looking'; code: string }
  | { kind: 'notfound'; code: string }
  | { kind: 'offline'; code: string }
  | { kind: 'timeout'; code: string }
  | { kind: 'error'; code: string };

export function ScanPage() {
  const hasCamera = useHasCamera();
  const { date, meal, dm, mn, into, code: initialCode } = useSearch({ from: '/authed/scan' });
  const navigate = useNavigate();
  const ai = useAiStatus();
  /** New custom food with the scanned code; `label`: open the label camera right away. */
  const create = useCallback(
    (code: string, label: boolean) =>
      void navigate({
        to: '/custom-food/$id',
        params: { id: 'new' },
        search: {
          barcode: code,
          date,
          meal,
          dm,
          mn,
          ...(into ? { into } : {}),
          ...(label ? { label: '1' as const } : {}),
        },
      }),
    [navigate, date, meal, dm, mn, into],
  );
  const db = useDb();
  const [state, setState] = useState<State>(
    initialCode ? { kind: 'looking', code: initialCode } : { kind: 'scanning' },
  );
  const [manual, setManual] = useState('');

  // A lookup can take seconds: once the page is gone its result must not navigate anywhere.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const apply = useCallback(
    async (code: string, r: Awaited<ReturnType<typeof lookupBarcode>>) => {
      if (!alive.current) return;
      if (r.status === 'found')
        await navigate({
          to: '/food/$foodId',
          params: { foodId: r.food.id },
          search: { date, meal, dm, mn, ...(into ? { into } : {}) },
          replace: true,
        });
      else if (r.status === 'not_found' || r.status === 'offline' || r.status === 'timeout')
        setState({ kind: r.status === 'not_found' ? 'notfound' : r.status, code });
      else setState({ kind: 'error', code });
    },
    [navigate, date, meal, dm, mn, into],
  );
  // State changes only happen once the lookup resolves (keeps the effect below free of sync setState).
  const lookup = useCallback(
    (code: string) => lookupBarcode(db, code).then((r) => apply(code, r)),
    [db, apply],
  );
  const handle = useCallback(
    (code: string) => {
      setState({ kind: 'looking', code });
      return lookup(code);
    },
    [lookup],
  );
  // A code handed over from the photo page is looked up once on arrival.
  useEffect(() => {
    if (initialCode) void lookup(initialCode);
  }, [initialCode, lookup]);

  return (
    <Page title={hasCamera ? 'Barcode scannen' : 'Barcode eingeben'} back withTabBar={false} pattern={false}>
      {hasCamera && (
        <BarcodeCamera
          onDetected={(c) => void handle(c)}
          paused={state.kind !== 'scanning'}
          busy={state.kind === 'looking'}
        />
      )}
      <div className={hasCamera ? 'mt-4 min-h-24' : 'order-last mt-4'} aria-live="polite">
        {state.kind === 'looking' && (
          <Footnote busy size="sm" className="justify-center">
            Suche {state.code}…
          </Footnote>
        )}
        {state.kind === 'notfound' && (
          <Callout
            icon={<IconUnknownProduct />}
            actions={
              <>
                {ai === 'on' ? (
                  <>
                    {/* The label photo fills the new food; "Selbst anlegen" is the empty editor. */}
                    <FileDrop multiple opens={() => create(state.code, true)} />
                    <Button onClick={() => create(state.code, true)}>
                      {hasCamera ? <IconLabel aria-hidden /> : <IconLibrary aria-hidden />}
                      {hasCamera ? 'Etikett fotografieren' : 'Etikett aus Mediathek'}
                    </Button>
                    <Button variant="outline" onClick={() => create(state.code, false)}>
                      Selbst anlegen
                    </Button>
                  </>
                ) : (
                  <Button onClick={() => create(state.code, false)}>Produkt anlegen</Button>
                )}
                {hasCamera && (
                  <Button variant="outline" onClick={() => setState({ kind: 'scanning' })}>
                    Weiter scannen
                  </Button>
                )}
              </>
            }
          >
            <span className="font-medium text-foreground">Produkt {state.code} unbekannt</span>
          </Callout>
        )}
        {(state.kind === 'offline' || state.kind === 'timeout' || state.kind === 'error') && (
          <Callout
            tone="warn"
            actions={
              <>
                <Button onClick={() => void handle(state.code)}>Erneut versuchen</Button>
                {state.kind === 'offline' && (
                  <Button variant="outline" onClick={() => create(state.code, false)}>
                    Selbst anlegen
                  </Button>
                )}
                {hasCamera && (
                  <Button variant="outline" onClick={() => setState({ kind: 'scanning' })}>
                    Weiter scannen
                  </Button>
                )}
              </>
            }
          >
            {state.kind === 'offline'
              ? `Offline: ${state.code} ist noch nicht auf dem Gerät`
              : state.kind === 'timeout'
                ? 'Open Food Facts hat nicht rechtzeitig geantwortet'
                : 'Open Food Facts antwortet gerade nicht'}
          </Callout>
        )}
      </div>

      <form
        className={hasCamera ? 'mt-2 flex items-end gap-2' : 'flex items-end gap-2'}
        onSubmit={(e) => {
          e.preventDefault();
          const code = manual.replace(/\D/g, '');
          if (code) void handle(code);
        }}
      >
        <TextField
          id="manual-code"
          className="flex-1"
          label={
            <>
              <IconKeyboard className="size-4" aria-hidden /> Code eingeben
            </>
          }
          inputMode="numeric"
          enterKeyHint="search"
          placeholder="z. B. 4000417025005…"
          value={manual}
          onChange={setManual}
          aria-invalid={manual.length >= 6 && !validGtin(manual.replace(/\D/g, '')) ? true : undefined}
        />
        {/* As high as the field next to it. */}
        <Button type="submit" size="field" disabled={manual.replace(/\D/g, '').length < 6}>
          Suchen
        </Button>
      </form>
    </Page>
  );
}
