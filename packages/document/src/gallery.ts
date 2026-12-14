import type { DialDocument, TextFrame } from './types.ts';
import { cloneJson } from './json.ts';
import { createDocument } from './presets.ts';
import type { CreateDocumentOptions } from './presets.ts';

export interface GalleryEntry {
  id: string;
  title: { en: string; fr: string; es: string; de: string; it: string };
  description: { en: string; fr: string; es: string; de: string; it: string };
  document: DialDocument;
}

/** Year the example documents take the Sun from. A constant, so the gallery never depends on the clock. */
export const GALLERY_EPOCH_YEAR = 2026;

// City coordinates are rounded to 0.01 degree: they place an example, they are not survey data.
const LYON = { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' };

function make(options: Omit<CreateDocumentOptions, 'epochYear'>, tweak?: (doc: DialDocument) => void): DialDocument {
  const doc = createDocument({ ...options, epochYear: GALLERY_EPOCH_YEAR });
  if (tweak) tweak(doc);
  return doc;
}

const frame = (id: string, text: string, x: number, y: number, heightMm: number): TextFrame => ({
  id,
  text,
  positionMm: [x, y],
  heightMm,
  angleDeg: 0,
  anchor: 'middle',
});

function buildGallery(): GalleryEntry[] {
  return [
    {
      id: 'horizontal-lyon',
      title: { en: 'Horizontal dial, Lyon', fr: 'Cadran horizontal, Lyon', es: 'Cuadrante horizontal, Lyon', de: "Horizontale Sonnenuhr, Lyon", it: "Meridiana orizzontale, Lione" },
      description: {
        en: 'A square horizontal plate for Lyon with apparent solar time lines every half hour and the solstice and equinox declination lines.',
        fr: 'Une plaque horizontale carrée pour Lyon, avec les lignes du temps solaire vrai toutes les demi-heures et les lignes de déclinaison des solstices et des équinoxes.',
        es: "Una placa horizontal cuadrada para Lyon, con líneas de hora solar verdadera cada media hora y las líneas de declinación de los solsticios y los equinoccios.",
        de: "Eine quadratische waagerechte Platte für Lyon mit Linien der wahren Ortszeit im Halbstundentakt und den Deklinationslinien der Sonnenwenden und Tagundnachtgleichen.",
        it: "Una piastra orizzontale quadrata per Lione, con linee del tempo solare vero ogni mezz’ora e le linee di declinazione dei solstizi e degli equinozi.",
      },
      document: make({ preset: 'horizontal', place: LYON }),
    },
    {
      id: 'horizontal-quito',
      title: { en: 'Horizontal dial near the equator, Quito', fr: "Cadran horizontal près de l'équateur, Quito", es: 'Cuadrante horizontal cerca del ecuador, Quito', de: "Horizontale Sonnenuhr nahe dem Äquator, Quito", it: "Meridiana orizzontale vicino all’equatore, Quito" },
      description: {
        en: 'At latitude 0.18 degrees south the style is almost parallel to the plate, so it stands off the surface and the hour lines run nearly parallel. The hours run from 8 to 16.',
        fr: "À 0,18 degré de latitude sud, le style est presque parallèle à la plaque : il est donc surélevé et les lignes horaires sont presque parallèles. Les heures vont de 8 h à 16 h.",
        es: "A 0,18 grados de latitud sur, el estilo es casi paralelo a la placa, por lo que se eleva sobre la superficie y las líneas horarias son casi paralelas. Las horas van de 8 a 16.",
        de: "Bei 0,18 Grad südlicher Breite liegt der Polstab fast parallel zur Platte, steht also von der Oberfläche ab, und die Stundenlinien verlaufen nahezu parallel. Die Stunden reichen von 8 bis 16.",
        it: "A 0,18 gradi di latitudine sud lo stilo è quasi parallelo alla piastra, quindi si solleva dalla superficie e le linee orarie sono quasi parallele. Le ore vanno dalle 8 alle 16.",
      },
      document: make({ preset: 'horizontal', place: { name: 'Quito', latitudeDeg: -0.18, longitudeDeg: -78.47, timeZone: 'America/Guayaquil' } }, (d) => {
        d.lines.hours.firstHour = 8;
        d.lines.hours.lastHour = 16;
      }),
    },
    {
      id: 'horizontal-sydney',
      title: { en: 'Horizontal dial, southern hemisphere (Sydney)', fr: 'Cadran horizontal, hémisphère sud (Sydney)', es: 'Cuadrante horizontal, hemisferio sur (Sídney)', de: "Horizontale Sonnenuhr, Südhalbkugel (Sydney)", it: "Meridiana orizzontale, emisfero sud (Sydney)" },
      description: {
        en: 'In the southern hemisphere the plate faces north (normal azimuth 0) so that the numeral XII is at the top, pointing to the visible celestial pole.',
        fr: "Dans l'hémisphère sud, la plaque est orientée vers le nord (azimut de la normale 0) : le chiffre XII est en haut, vers le pôle céleste visible.",
        es: "En el hemisferio sur la placa mira al norte (acimut de la normal 0) para que el número XII quede arriba, hacia el polo celeste visible.",
        de: "Auf der Südhalbkugel blickt die Platte nach Norden (Azimut der Normalen 0), damit die Ziffer XII oben liegt und zum sichtbaren Himmelspol zeigt.",
        it: "Nell’emisfero sud la piastra è rivolta a nord (azimut della normale 0), così il numero XII sta in alto, verso il polo celeste visibile.",
      },
      document: make({ preset: 'horizontal', place: { name: 'Sydney', latitudeDeg: -33.87, longitudeDeg: 151.21, timeZone: 'Australia/Sydney' } }),
    },
    {
      id: 'vertical-south-lyon',
      title: { en: 'Vertical dial on a south wall, Lyon', fr: 'Cadran vertical sur un mur plein sud, Lyon', es: 'Cuadrante vertical en un muro orientado al sur, Lyon', de: "Vertikale Sonnenuhr an einer Südwand, Lyon", it: "Meridiana verticale su un muro a sud, Lione" },
      description: {
        en: 'A wall facing due south, so the wall declination is zero. The style starts at the dial centre at the top of the plate.',
        fr: "Un mur orienté plein sud, donc de déclinaison nulle. Le style part du centre du cadran, en haut de la plaque.",
        es: "Un muro orientado exactamente al sur, por lo que su declinación gnomónica es cero. El estilo parte del centro del cuadrante, en la parte superior de la placa.",
        de: "Eine Wand genau nach Süden, daher ist die Wanddeklination null. Der Polstab beginnt am Mittelpunkt der Sonnenuhr am oberen Rand der Platte.",
        it: "Un muro esattamente a sud, quindi la declinazione del muro è zero. Lo stilo parte dal centro del quadrante, nella parte alta della piastra.",
      },
      document: make({ preset: 'verticalDirect', place: LYON }),
    },
    {
      id: 'vertical-north-facing-melbourne',
      title: { en: 'Vertical dial on a north-facing wall, Melbourne', fr: 'Cadran vertical sur un mur orienté nord, Melbourne', es: 'Cuadrante vertical en un muro orientado al norte, Melbourne', de: "Vertikale Sonnenuhr an einer Nordwand, Melbourne", it: "Meridiana verticale su un muro a nord, Melbourne" },
      description: {
        en: 'The southern-hemisphere counterpart of a south wall: the wall faces the equator, which is north here (normal azimuth 0).',
        fr: "L'équivalent austral d'un mur plein sud : le mur fait face à l'équateur, donc au nord ici (azimut de la normale 0).",
        es: "El equivalente austral de un muro orientado al sur: el muro mira al ecuador, que aquí está al norte (acimut de la normal 0).",
        de: "Das Gegenstück zur Südwand auf der Südhalbkugel: Die Wand blickt zum Äquator, der hier im Norden liegt (Azimut der Normalen 0).",
        it: "L’equivalente australe di un muro a sud: il muro guarda l’equatore, che qui è a nord (azimut della normale 0).",
      },
      document: make({ preset: 'verticalDirect', place: { name: 'Melbourne', latitudeDeg: -37.81, longitudeDeg: 144.96, timeZone: 'Australia/Melbourne' } }),
    },
    {
      id: 'declining-wall-analemmas-lyon',
      title: { en: 'Declining wall with mean-time analemmas, Lyon', fr: 'Mur déclinant avec analemmes en temps moyen, Lyon', es: 'Muro declinante con analemas en hora media, Lyon', de: "Deklinierende Wand mit Analemmen in mittlerer Zeit, Lyon", it: "Muro declinante con analemmi in tempo medio, Lione" },
      description: {
        en: 'A wall declining 20 degrees towards the east (normal azimuth 160), with apparent hour lines and the figure-of-eight analemmas of mean time from 10 to 15 hours, averaged over the leap-year cycle.',
        fr: "Un mur déclinant de 20 degrés vers l'est (azimut de la normale 160), avec les lignes du temps vrai et les analemmes du temps moyen de 10 h à 15 h, moyennés sur le cycle des années bissextiles.",
        es: "Un muro que declina 20 grados hacia el este (acimut de la normal 160), con líneas de hora solar verdadera y los analemas de hora media de 10 a 15 h, promediados sobre el ciclo de años bisiestos.",
        de: "Eine Wand, die um 20 Grad nach Osten abweicht (Azimut der Normalen 160), mit Linien der wahren Ortszeit und den achterförmigen Analemmen der mittleren Zeit von 10 bis 15 Uhr, gemittelt über den Schaltjahrzyklus.",
        it: "Un muro che declina di 20 gradi verso est (azimut della normale 160), con linee orarie del tempo solare vero e gli analemmi a otto del tempo medio dalle 10 alle 15, mediati sul ciclo degli anni bisestili.",
      },
      document: make({ preset: 'verticalDeclining', place: LYON, wallDeclinationDeg: -20, title: 'Declining wall with mean-time analemmas, Lyon' }, (d) => {
        d.time.basis = 'mean';
        d.time.leapCycleMean = true;
        d.lines.analemmas = { enabled: true, hours: [10, 11, 12, 13, 14, 15], branches: 'full' };
      }),
    },
    {
      id: 'inclined-declining-paris',
      title: { en: 'Inclined declining plane, Paris', fr: 'Plan incliné et déclinant, Paris', es: 'Plano inclinado declinante, París', de: "Geneigte deklinierende Ebene, Paris", it: "Piano inclinato e declinante, Parigi" },
      description: {
        en: 'A plane that declines 25 degrees west and leans back 15 degrees from the vertical (tilt 75), such as a sloping roof or an angled wall face.',
        fr: "Un plan qui décline de 25 degrés vers l'ouest et se couche de 15 degrés par rapport à la verticale (inclinaison 75), comme un pan de toit ou une face de mur inclinée.",
        es: "Un plano que declina 25 grados hacia el oeste y se reclina 15 grados respecto a la vertical (inclinación 75), como una vertiente de tejado o una cara de muro inclinada.",
        de: "Eine Ebene, die um 25 Grad nach Westen abweicht und 15 Grad aus der Senkrechten nach hinten geneigt ist (Neigung 75), etwa eine Dachschräge oder eine geneigte Wandfläche.",
        it: "Un piano che declina di 25 gradi verso ovest e si reclina di 15 gradi rispetto alla verticale (inclinazione 75), come una falda di tetto o una faccia di muro inclinata.",
      },
      document: make({ preset: 'inclinedDeclining', place: { name: 'Paris', latitudeDeg: 48.86, longitudeDeg: 2.35, timeZone: 'Europe/Paris' }, wallDeclinationDeg: 25, reclinationDeg: 15 }),
    },
    {
      id: 'polar-lisbon',
      title: { en: 'Polar dial, Lisbon', fr: 'Cadran polaire, Lisbonne', es: 'Cuadrante polar, Lisboa', de: "Polare Sonnenuhr, Lissabon", it: "Meridiana polare, Lisbona" },
      description: {
        en: 'The plate is parallel to the Earth axis, so the hour lines are parallel to each other and the style stands off the plate.',
        fr: "La plaque est parallèle à l'axe de la Terre : les lignes horaires sont parallèles entre elles et le style est surélevé par rapport à la plaque.",
        es: "La placa es paralela al eje de la Tierra: las líneas horarias son paralelas entre sí y el estilo se eleva sobre la placa.",
        de: "Die Platte liegt parallel zur Erdachse, daher verlaufen die Stundenlinien parallel zueinander und der Polstab steht von der Platte ab.",
        it: "La piastra è parallela all’asse terrestre: le linee orarie sono parallele tra loro e lo stilo si solleva dalla piastra.",
      },
      document: make({ preset: 'polar', place: { name: 'Lisbon', latitudeDeg: 38.72, longitudeDeg: -9.14, timeZone: 'Europe/Lisbon' } }),
    },
    {
      id: 'equatorial-rome',
      title: { en: 'Equatorial dial, Rome', fr: 'Cadran équatorial, Rome', es: 'Cuadrante ecuatorial, Roma', de: "Äquatorialsonnenuhr, Rom", it: "Meridiana equatoriale, Roma" },
      description: {
        en: 'A circular plate perpendicular to the Earth axis with a 45 mm style standing perpendicular to it: the hour lines are radial, 15 degrees apart, and the summer solstice circle of radius 2.3 times the style height fits on the plate.',
        fr: "Une plaque circulaire perpendiculaire à l'axe de la Terre avec un style de 45 mm perpendiculaire à la plaque : les lignes horaires sont radiales, espacées de 15 degrés, et le cercle du solstice d'été, de rayon 2,3 fois la hauteur du style, tient sur la plaque.",
        es: "Una placa circular perpendicular al eje de la Tierra, con un estilo de 45 mm perpendicular a ella: las líneas horarias son radiales, separadas 15 grados, y el círculo del solsticio de verano, de radio 2,3 veces la altura del estilo, cabe en la placa.",
        de: "Eine runde Platte senkrecht zur Erdachse mit einem 45 mm langen Polstab senkrecht darauf: Die Stundenlinien sind radial, 15 Grad voneinander entfernt, und der Sommersonnenwendkreis mit dem 2,3-fachen Radius der Polstabhöhe passt auf die Platte.",
        it: "Una piastra circolare perpendicolare all’asse terrestre, con uno stilo di 45 mm perpendicolare ad essa: le linee orarie sono radiali, distanti 15 gradi, e il cerchio del solstizio d’estate, di raggio 2,3 volte l’altezza dello stilo, sta sulla piastra.",
      },
      // The preset is a polar style perpendicular to the plate, 0.15 x size = 45 mm: the hour lines are rays from its foot and the summer solstice
      // circle (radius z cot 23.44 deg, about 2.3 z = 104 mm) lies inside the 150 mm plate radius (README of this package, plate size rule).
      document: make({ preset: 'equatorial', place: { name: 'Rome', latitudeDeg: 41.9, longitudeDeg: 12.5, timeZone: 'Europe/Rome' } }),
    },
    {
      id: 'meridian-munich',
      title: { en: 'Meridian dial, Munich', fr: 'Cadran méridien, Munich', es: 'Cuadrante meridiano, Múnich', de: "Meridianuhr, München", it: "Meridiana del mezzogiorno, Monaco di Baviera" },
      description: {
        en: 'A narrow south wall plate that reads only local noon: the noon mark and the noon analemma, with the declination lines of the solstices and equinoxes.',
        fr: "Une plaque étroite sur mur plein sud qui n'indique que midi : la marque de midi et l'analemme de midi, avec les lignes de déclinaison des solstices et des équinoxes.",
        es: "Una placa estrecha en un muro orientado al sur que solo indica el mediodía local: la marca del mediodía y el analema del mediodía, con las líneas de declinación de los solsticios y los equinoccios.",
        de: "Eine schmale Platte an einer Südwand, die nur den Ortsmittag anzeigt: die Mittagsmarke und das Mittagsanalemma, mit den Deklinationslinien der Sonnenwenden und Tagundnachtgleichen.",
        it: "Una piastra stretta su un muro a sud che indica solo il mezzogiorno locale: il segno di mezzogiorno e l’analemma di mezzogiorno, con le linee di declinazione dei solstizi e degli equinozi.",
      },
      document: make({ preset: 'meridian', place: { name: 'Munich', latitudeDeg: 48.14, longitudeDeg: 11.58, timeZone: 'Europe/Berlin' } }),
    },
    {
      id: 'circular-plate-geneva',
      title: { en: 'Circular plate, Geneva', fr: 'Plaque circulaire, Genève', es: 'Placa circular, Ginebra', de: "Runde Platte, Genf", it: "Piastra circolare, Ginevra" },
      description: {
        en: 'A horizontal dial cut as a disc of 300 mm diameter instead of a square.',
        fr: 'Un cadran horizontal découpé en disque de 300 mm de diamètre au lieu d’un carré.',
        es: "Un cuadrante horizontal cortado como un disco de 300 mm de diámetro en lugar de un cuadrado.",
        de: "Eine horizontale Sonnenuhr, die statt als Quadrat als Scheibe mit 300 mm Durchmesser geschnitten ist.",
        it: "Una meridiana orizzontale tagliata a disco di 300 mm di diametro invece che a quadrato.",
      },
      document: make({ preset: 'horizontal', place: { name: 'Geneva', latitudeDeg: 46.2, longitudeDeg: 6.14, timeZone: 'Europe/Zurich' } }, (d) => {
        d.outline = { kind: 'circle', diameterMm: 300, centerMm: [0, 45] };
      }),
    },
    {
      id: 'polygon-plate-edinburgh',
      title: { en: 'Hexagonal plate, Edinburgh', fr: 'Plaque hexagonale, Édimbourg', es: 'Placa hexagonal, Edimburgo', de: "Sechseckige Platte, Edinburgh", it: "Piastra esagonale, Edimburgo" },
      description: {
        en: 'A horizontal dial on a regular hexagon of 150 mm circumradius, given as an explicit list of corner points.',
        fr: 'Un cadran horizontal sur un hexagone régulier de 150 mm de rayon, donné par la liste explicite de ses sommets.',
        es: "Un cuadrante horizontal sobre un hexágono regular de 150 mm de radio, dado por la lista explícita de sus vértices.",
        de: "Eine horizontale Sonnenuhr auf einem regelmäßigen Sechseck mit 150 mm Umkreisradius, angegeben als ausdrückliche Liste der Eckpunkte.",
        it: "Una meridiana orizzontale su un esagono regolare di 150 mm di raggio circoscritto, data come elenco esplicito dei vertici.",
      },
      document: make({ preset: 'horizontal', place: { name: 'Edinburgh', latitudeDeg: 55.95, longitudeDeg: -3.19, timeZone: 'Europe/London' } }, (d) => {
        d.outline = {
          kind: 'polygon',
          pointsMm: [
            [150, 60],
            [75, 189.9],
            [-75, 189.9],
            [-150, 60],
            [-75, -69.9],
            [75, -69.9],
          ],
        };
      }),
    },
    {
      id: 'civil-time-dst-wall-lyon',
      title: { en: 'Civil time with daylight saving, declining wall, Lyon', fr: 'Heure légale avec heure d’été, mur déclinant, Lyon', es: 'Hora legal con horario de verano, muro declinante, Lyon', de: "Zonenzeit mit Sommerzeit, deklinierende Wand, Lyon", it: "Ora civile con ora legale, muro declinante, Lione" },
      description: {
        en: 'A wall declining 15 degrees west whose numerals and analemmas are labelled in civil time with daylight saving (UTC+2 in summer), for the 15 degree east zone meridian of Central European Time.',
        fr: "Un mur déclinant de 15 degrés vers l'ouest dont les chiffres et les analemmes sont en heure légale avec l'heure d'été (UTC+2 en été), pour le méridien de zone de 15 degrés est de l'heure d'Europe centrale.",
        es: "Un muro que declina 15 grados hacia el oeste, cuyos números y analemas están en hora legal con horario de verano (UTC+2 en verano), para el meridiano de zona de 15 grados este de la hora de Europa central.",
        de: "Eine Wand, die um 15 Grad nach Westen abweicht und deren Ziffern und Analemmen in Zonenzeit mit Sommerzeit (UTC+2 im Sommer) beschriftet sind, für den Zonenmeridian 15 Grad Ost der Mitteleuropäischen Zeit.",
        it: "Un muro che declina di 15 gradi verso ovest, con numeri e analemmi in ora civile con ora legale (UTC+2 in estate), per il meridiano del fuso di 15 gradi est dell’ora dell’Europa centrale.",
      },
      document: make({ preset: 'verticalDeclining', place: LYON, wallDeclinationDeg: 15, title: 'Civil time with daylight saving, declining wall, Lyon' }, (d) => {
        d.time.basis = 'civil';
        d.time.daylightSaving = true;
        d.time.zoneMeridianDeg = 15;
        d.time.leapCycleMean = true;
        d.lines.hours.firstHour = 8;
        d.lines.hours.lastHour = 19;
        d.lines.analemmas = { enabled: true, hours: [10, 11, 12, 13, 14, 15, 16, 17], branches: 'full' };
        d.layout.frames = [frame('time-note', 'Summer time UTC+2', 0, -190, 8)];
      }),
    },
    {
      id: 'horizontal-longitude-corrected-lyon-fr',
      title: { en: 'Horizontal dial with longitude correction and text, Lyon', fr: 'Cadran horizontal avec correction de longitude et texte, Lyon', es: 'Cuadrante horizontal con corrección de longitud y texto, Lyon', de: "Horizontale Sonnenuhr mit Längenkorrektur und Text, Lyon", it: "Meridiana orizzontale con correzione di longitudine e testo, Lione" },
      description: {
        en: 'Hour lines shifted by the difference between the longitude of Lyon and the zone meridian, Arabic numerals, French labels and two text frames.',
        fr: 'Lignes horaires décalées de la différence entre la longitude de Lyon et le méridien de zone, chiffres arabes, libellés en français et deux cadres de texte.',
        es: "Líneas horarias desplazadas por la diferencia entre la longitud de Lyon y el meridiano de zona, números arábigos, rótulos en francés y dos marcos de texto.",
        de: "Stundenlinien, verschoben um die Differenz zwischen der Länge von Lyon und dem Zonenmeridian, arabische Ziffern, französische Beschriftungen und zwei Textfelder.",
        it: "Linee orarie spostate della differenza tra la longitudine di Lione e il meridiano del fuso, numeri arabi, etichette in francese e due riquadri di testo.",
      },
      document: make({ preset: 'horizontal', place: LYON, language: 'fr', title: 'Cadran horizontal avec correction de longitude, Lyon' }, (d) => {
        d.lines.hours.longitudeCorrected = true;
        d.layout.numerals.style = 'arabic';
        d.layout.frames = [frame('place', 'Lyon 45,76° N 4,84° E', 0, -55, 9), frame('note', 'Heure solaire corrigée de la longitude', 0, -72, 6)];
      }),
    },
  ];
}

/** Example documents covering the dial families, hemispheres, plate shapes and time bases. All validate. */
export const gallery: GalleryEntry[] = buildGallery();

/** A fresh copy of a gallery document by id, or undefined. Safe to edit. */
export function galleryDocument(id: string): DialDocument | undefined {
  const entry = gallery.find((g) => g.id === id);
  return entry ? cloneJson(entry.document) : undefined;
}
