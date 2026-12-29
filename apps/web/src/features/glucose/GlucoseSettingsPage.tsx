import { useDb, useFeatures } from '@/app/session';
import { AccessSetup } from '@/components/AccessSetup';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Page } from '@/components/Page';
import { InlineCode } from '@/components/StepList';
import { fetchGlucoseStatus, glucoseApi, glucoseUrl, useGlucoseStatus } from '@/lib/glucose';

/**
 * Mehr → Blutzucker, only for accounts with the bolus feature: the access for Zukka, the iPhone app that uploads
 * the readings of the CGM.
 */
export function GlucoseSettingsPage() {
  const { bolus } = useFeatures();
  if (!bolus)
    return <NotFoundPage title="Blutzucker" what="Für dieses Konto nicht verfügbar" offline={false} />;
  return <GlucoseAccess />;
}

function GlucoseAccess() {
  const db = useDb();
  return (
    <Page title="Blutzucker" back="/more" withTabBar={false}>
      <AccessSetup
        title="Zukka"
        status={useGlucoseStatus()}
        fetchStatus={() => fetchGlucoseStatus(db)}
        createToken={() => glucoseApi.createToken()}
        deleteToken={() => glucoseApi.deleteToken()}
        tokenFields={(token) => ({ secret: { label: 'Passwort', value: token }, address: glucoseUrl() })}
        replaceNote="Der bisherige Zugang hört sofort auf zu gelten; Zukka braucht das neue Passwort."
        deleteNote="Zukka kann dann keine Werte mehr senden."
        steps={[
          { title: 'Zukka: Einstellungen → Nightscout', detail: 'Nightscout und Upload einschalten' },
          { title: 'URL', detail: 'Adresse von oben · Port leer' },
          { title: <InlineCode>API_SECRET</InlineCode>, detail: 'Passwort von oben · Token leer' },
          { title: 'Verbindung testen' },
        ]}
      />
    </Page>
  );
}
