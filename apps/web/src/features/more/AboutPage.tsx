import { TextLink } from '@/components/tappable';
import { BrandHeader } from '@/components/BrandHeader';
import { Page, Section, SectionBody } from '@/components/Page';
import { useSessionContext } from '@/app/session';

export function AboutPage() {
  const { serverInfo } = useSessionContext();
  return (
    <Page title="Über Fleisch-Teufel" back="/more" withTabBar={false}>
      <BrandHeader className="mb-6">
        <p>
          App {__APP_VERSION__}
          {serverInfo && ` · Server ${serverInfo.version} · BLS ${serverInfo.blsVersion.split('+')[0]}`}
        </p>
        <p>Selbst gehostetes Ernährungstagebuch, offline-fähig. Open Source (MIT-Lizenz).</p>
        <p>Zeichnungen: Annabell Kästner, alle Rechte vorbehalten.</p>
      </BrandHeader>
      <Section title="Datenquellen">
        <SectionBody className="text-sm text-pretty">
          <div>
            <h3 className="font-medium">Bundeslebensmittelschlüssel (BLS) 4.0</h3>
            <p className="text-muted-foreground">
              Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0. Karlsruhe. 7.140
              Lebensmittel mit 138 Nährstoffen, kostenfrei bereitgestellt.{' '}
              <TextLink inline asChild>
                <a href="https://www.blsdb.de" rel="noreferrer" target="_blank">
                  blsdb.de
                </a>
              </TextLink>
            </p>
          </div>
          <div>
            <h3 className="font-medium">Open Food Facts</h3>
            <p className="text-muted-foreground">
              Produktdaten © Open-Food-Facts-Mitwirkende, lizenziert unter der{' '}
              <TextLink inline asChild>
                <a href="https://opendatacommons.org/licenses/odbl/1-0/" rel="noreferrer" target="_blank">
                  Open Database License (ODbL)
                </a>
              </TextLink>
              . Angaben ohne Gewähr.{' '}
              <TextLink inline asChild>
                <a href="https://world.openfoodfacts.org" rel="noreferrer" target="_blank">
                  openfoodfacts.org
                </a>
              </TextLink>
            </p>
          </div>
          <div>
            <h3 className="font-medium">MET-Werte für Training</h3>
            <p className="text-muted-foreground">
              Compendium of Physical Activities: Ainsworth BE et al. (2011), Med Sci Sports Exerc
              43(8):1575-1581; Herrmann SD et al. (2024), J Sport Health Sci 13(1):6-12. Werte gerundet.
            </p>
          </div>
          <div>
            <h3 className="font-medium">Formeln & Empfehlungen</h3>
            <p className="text-muted-foreground">
              Grundumsatz nach Mifflin-St Jeor (1990). Nährstoff-Orientierungswerte der Deutschen Gesellschaft
              für Ernährung (DGE): Ballaststoffe ≥ 30 g, Salz ≤ 6 g, gesättigte Fettsäuren ≤ 10 % der Energie.
              Der Zuckerwert ist eine Orientierung für den Gesamtzucker: die DGE/WHO-Grenze von 10 % gilt für
              freie Zucker, die Datenbanken weisen aber nur den Gesamtzucker aus (mit Milch- und
              Fruchtzucker). 7700 kcal ≈ 1 kg Körpergewicht (Näherung).
            </p>
          </div>
          <div>
            <h3 className="font-medium">KI-Foto-Analyse</h3>
            <p className="text-muted-foreground">
              Claude von Anthropic erkennt Lebensmittel und schätzt Mengen. Die Fotos liegen auf deinem Gerät
              und deinem eigenen Server (für die anderen Geräte); an Anthropic gehen sie nur zur Analyse und
              werden dort nicht gespeichert. Nährwerte kommen aus BLS, Open Food Facts und deinen eigenen
              Lebensmitteln; nur wenn nichts passt, schätzt die KI selbst, und das steht dann dran
              („KI-Schätzung“).
            </p>
          </div>
        </SectionBody>
      </Section>
      <Section title="3D-Übungen">
        <SectionBody className="text-sm text-pretty">
          <div>
            <h3 className="font-medium">TalktoFit 3D Exercises</h3>
            <p className="text-muted-foreground">
              Bewegungen, Körper und Darstellung © 2026 Mustafa Cihat Aykaş, MIT-Lizenz.{' '}
              <TextLink inline asChild>
                <a
                  href="https://github.com/cihataykas/talktofit-3d-exercises"
                  rel="noreferrer"
                  target="_blank"
                >
                  github.com/cihataykas/talktofit-3d-exercises
                </a>
              </TextLink>
            </p>
          </div>
          <div>
            <h3 className="font-medium">gym3d</h3>
            <p className="text-muted-foreground">
              Geräte, Bänke und Kabelzüge © 2026 devteamdrew, MIT-Lizenz.{' '}
              <TextLink inline asChild>
                <a href="https://github.com/devteamdrew/gym3d" rel="noreferrer" target="_blank">
                  github.com/devteamdrew/gym3d
                </a>
              </TextLink>
            </p>
          </div>
        </SectionBody>
      </Section>
      <p className="text-center text-xs text-muted-foreground">
        Kein Medizinprodukt. Bei gesundheitlichen Fragen ärztlichen Rat einholen.
      </p>
    </Page>
  );
}
