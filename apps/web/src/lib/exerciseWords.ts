/** German names for the 3D collection (`lib/exerciseCatalog.ts`): muscles, common mistakes and search words. */
export const MUSCLES: Record<string, string> = {
  Abductors: 'Abduktoren',
  Adductors: 'Adduktoren',
  Biceps: 'Bizeps',
  Calves: 'Waden',
  Chest: 'Brust',
  Core: 'Rumpf',
  Forearms: 'Unterarme',
  'Front Delts': 'Vordere Schulter',
  Glutes: 'Gesäß',
  Hamstrings: 'Beinbeuger',
  'Hip Flexors': 'Hüftbeuger',
  Lats: 'Latissimus',
  'Lower Back': 'Unterer Rücken',
  Neck: 'Nacken',
  Obliques: 'Schräge Bauchmuskeln',
  Quads: 'Quadrizeps',
  'Rear Delts': 'Hintere Schulter',
  'Side Delts': 'Seitliche Schulter',
  Tibialis: 'Schienbein',
  Traps: 'Trapezmuskel',
  Triceps: 'Trizeps',
  'Upper Back': 'Oberer Rücken',
};

const MISTAKE_LINES = `
Arm does not straighten|Arm wird nicht gestreckt
Arm stops short|Arm bleibt zu früh stehen
Arms do not lock out|Arme werden nicht durchgestreckt
Arms do not straighten|Arme werden nicht gestreckt
Arms go too far back|Arme gehen zu weit nach hinten
Arms go too high|Arme gehen zu hoch
Arms go too low|Arme gehen zu tief
Arms stop short|Arme bleiben zu früh stehen
Arms stop too early|Arme stoppen zu früh
Back knee stays too high|Hinteres Knie bleibt zu hoch
Back leaves the pad|Rücken löst sich vom Polster
Back leaves the wall|Rücken löst sich von der Wand
Back moves only a little|Rücken bewegt sich kaum
Back rounds|Rücken wird rund
Back rounds in the pull|Rücken wird beim Ziehen rund
Back stays flat|Rücken bleibt flach
Back stays straight|Rücken bleibt gerade
Bar stops too high|Stange stoppt zu hoch
Bending forward as well|Oberkörper beugt mit
Body jerks up|Körper reißt nach oben
Body leans away|Körper lehnt sich weg
Body leans forward to help|Körper hilft nach vorn mit
Body rocks forward|Körper wippt nach vorn
Body swings|Körper schwingt
Body swings to help|Körper holt Schwung
Body tips forward to help|Körper kippt zur Hilfe vor
Body tips to one side|Körper kippt zur Seite
Catching with stiff legs|Mit steifen Beinen auffangen
Chest caves in|Brust fällt ein
Chest falls forward|Brust fällt nach vorn
Chest rolls forward|Brust rollt nach vorn
Chest stays far from the bar|Brust bleibt weit von der Stange
Chest stays far from the door|Brust bleibt weit von der Tür
Chest swings up|Brust schwingt hoch
Chin is pulled to the chest|Kinn wird zur Brust gezogen
Chin reaches for the bar|Kinn reckt sich zur Stange
Chin stays below the bar|Kinn bleibt unter der Stange
Elbow drops|Ellbogen sackt ab
Elbow leaves the side|Ellbogen löst sich vom Körper
Elbows bend into a press|Ellbogen beugen, es wird ein Drücken
Elbows bend into a row|Ellbogen beugen, es wird ein Rudern
Elbows bend too much|Ellbogen beugen zu stark
Elbows bend, it becomes a pushdown|Ellbogen beugen, es wird ein Trizepsdrücken
Elbows drift forward|Ellbogen wandern nach vorn
Elbows drop|Ellbogen sacken ab
Elbows flare out|Ellbogen stehen ab
Elbows go too high|Ellbogen gehen zu hoch
Elbows spread apart|Ellbogen gehen auseinander
Elbows stop too early|Ellbogen stoppen zu früh
Eyes leave the weight|Blick verlässt das Gewicht
Feet move only half of the way|Füße bewegen sich nur halb
Feet stay too far out|Füße bleiben zu weit außen
Foot lands too far in front|Fuß setzt zu weit vorn auf
Forearms lift off the legs|Unterarme lösen sich von den Beinen
Going up too far|Zu weit nach oben
Handles stop too high|Griffe stoppen zu hoch
Hands drop from the face|Hände sinken vom Gesicht weg
Hands stop too high|Hände stoppen zu hoch
Hanging on the handles|An den Griffen hängen
Hanging on the straps|In den Schlaufen hängen
Head drops forward|Kopf fällt nach vorn
Head hangs back|Kopf hängt nach hinten
Head is thrown back|Kopf wird nach hinten geworfen
Head lifts off the mat|Kopf hebt von der Matte ab
Head lifts out of the water|Kopf hebt aus dem Wasser
Head moves only a little|Kopf bewegt sich kaum
Head pokes forward|Kopf schiebt sich vor
Head pushes forward|Kopf drückt nach vorn
Heel comes off the floor|Ferse hebt ab
Heels come off the floor|Fersen heben ab
Heels rise only half of the way|Fersen heben nur halb
Heels sink only half of the way|Fersen sinken nur halb
Hip drops to the side|Hüfte sackt zur Seite
Hips are too high|Hüfte ist zu hoch
Hips bend|Hüfte knickt ein
Hips come off the bench|Gesäß hebt von der Bank ab
Hips drop|Hüfte sackt ab
Hips lift to help|Hüfte hilft mit
Hips roll back|Hüfte rollt zurück
Hips roll back with the chest|Hüfte dreht mit der Brust zurück
Hips roll open|Hüfte dreht auf
Hips sag|Hüfte hängt durch
Hips sit back to pull|Gesäß schiebt zum Ziehen zurück
Hips start too low|Hüfte startet zu tief
Hips stop too low|Hüfte bleibt zu tief
Hips turn with the row|Hüfte dreht beim Rudern mit
Knee bends only a little|Knie beugt kaum
Knee caves in|Knie knickt nach innen
Knees bend|Knie beugen
Knees bend too much|Knie beugen zu stark
Knees cave in|Knie knicken nach innen
Knees do not straighten|Knie werden nicht gestreckt
Knees point outwards|Knie zeigen nach außen
Knees pull up|Knie ziehen hoch
Knees stay too low|Knie bleiben zu tief
Landing on stiff legs|Auf steifen Beinen landen
Leaning back at the top|Oben zurücklehnen
Leaning back to help|Zur Hilfe zurücklehnen
Leaning back to pull|Zum Ziehen zurücklehnen
Leaning far back|Weit zurücklehnen
Leaning on the weight|Auf dem Gewicht abstützen
Leaning over to push off|Zum Abdrücken vorbeugen
Leaning too far back|Zu weit zurücklehnen
Leg does not reach down|Bein kommt nicht ganz nach unten
Leg slides only halfway|Bein gleitet nur halb
Leg stops halfway|Bein stoppt auf halbem Weg
Legs close only halfway|Beine schließen nur halb
Legs drop|Beine sacken ab
Legs kick to help|Beine holen Schwung
Legs lift only a little|Beine heben kaum
Legs open only halfway|Beine öffnen nur halb
Legs sink|Beine sinken
Legs stay too straight|Beine bleiben zu gestreckt
Lower back arches|Hohlkreuz
Lower back arches too much|Starkes Hohlkreuz
Lower back lifts off the floor|Unterer Rücken hebt ab
Movement is too small|Bewegung ist zu klein
Not deep enough|Nicht tief genug
Not far enough|Nicht weit genug
Only half of the way|Nur der halbe Weg
Only half of the way down|Nur halb nach unten
Only the arms move|Nur die Arme bewegen sich
Pulling on the neck|Am Nacken ziehen
Ribs lift and the back arches|Rippen heben, Hohlkreuz
Rushing the reps|Zu schnelle Wiederholungen
Shoulders creep up to the ears|Schultern wandern zu den Ohren
Shoulders lift|Schultern heben sich
Shoulders lift to help|Schultern helfen mit
Shoulders rise only a little|Schultern heben kaum
Shoulders roll forward|Schultern rollen nach vorn
Shoulders sink to the ears|Schultern sacken zu den Ohren
Sitting too high|Zu hoch sitzen
Squat is too shallow|Kniebeuge zu flach
Squatting instead of hinging|Kniebeuge statt Hüftbeuge
Stopping too early|Zu früh stoppen
Toes lift only half of the way|Zehen heben nur halb
Too much up and down|Zu viel Auf und Ab
Torso tips over the front leg|Oberkörper kippt über das vordere Bein
Trunk gives way to the pull|Rumpf gibt dem Zug nach
Trunk twists|Rumpf verdreht sich
Upper back slouches|Oberer Rücken sackt ein
Weight drifts forward|Gewicht wandert nach vorn
Wrists bend back|Handgelenke knicken ab`;

export const MISTAKES = new Map(
  MISTAKE_LINES.trim()
    .split('\n')
    .map((l) => l.split('|') as [string, string]),
);

/** Englisches Wort im Namen und die deutschen Wörter, unter denen man die Übung auch sucht. */
const WORDS: [RegExp, string][] = [
  [/bench press/, 'bankdrücken'],
  [/press|pushdown|push-down/, 'drücken presse'],
  [/overhead press|shoulder press|military/, 'schulterdrücken'],
  [/squat/, 'kniebeuge'],
  [/deadlift/, 'kreuzheben'],
  [/row/, 'rudern'],
  [/pull-?up|chin-?up/, 'klimmzug klimmzüge'],
  [/pulldown|pull-down/, 'latzug'],
  [/push-?up/, 'liegestütz'],
  [/curl/, 'curls'],
  [/lunge/, 'ausfallschritt ausfallschritte'],
  [/raise/, 'heben'],
  [/lateral raise/, 'seitheben'],
  [/calf/, 'waden wadenheben'],
  [/fly|flye/, 'fliegende flys'],
  [/shrug/, 'schulterheben'],
  [/hip thrust|bridge/, 'hüftheben beckenheben brücke'],
  [/dip/, 'dips barren'],
  [/plank/, 'unterarmstütz'],
  [/crunch|sit-?up/, 'bauchpresse'],
  [/dumbbell/, 'kurzhantel kh'],
  [/barbell/, 'langhantel lh'],
  [/kettlebell/, 'kugelhantel'],
  [/ez.bar/, 'curlstange'],
  [/band/, 'band widerstandsband'],
  [/cable/, 'kabel kabelzug'],
  [/machine|lever|smith/, 'maschine multipresse'],
  [/incline/, 'schrägbank schräg'],
  [/single.arm|one.arm/, 'einarmig'],
  [/single.leg/, 'einbeinig'],
  [/hanging/, 'hängend'],
  [/neck/, 'hals nacken'],
  [/leg/, 'bein'],
  [/shoulder/, 'schulter'],
  [/stretch/, 'dehnen dehnung'],
];

export const germanWords = (name: string) =>
  WORDS.flatMap(([re, words]) => (re.test(name.toLowerCase()) ? [words] : [])).join(' ');
