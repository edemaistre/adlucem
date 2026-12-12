import type { DialDocument, TextFrame } from './types.ts';
import { cloneJson } from './json.ts';
import { createDocument } from './presets.ts';
import type { CreateDocumentOptions } from './presets.ts';

export interface GalleryEntry {
  id: string;
  title: { en: string; fr: string };
  description: { en: string; fr: string };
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
      title: { en: 'Horizontal dial, Lyon', fr: 'Cadran horizontal, Lyon' },
      description: {
        en: 'A square horizontal plate for Lyon with apparent solar time lines every half hour and the solstice and equinox declination lines.',
        fr: 'Une plaque horizontale carrée pour Lyon, avec les lignes du temps solaire vrai toutes les demi-heures et les lignes de déclinaison des solstices et des équinoxes.',
      },
      document: make({ preset: 'horizontal', place: LYON }),
    },
    {
      id: 'horizontal-quito',
      title: { en: 'Horizontal dial near the equator, Quito', fr: "Cadran horizontal près de l'équateur, Quito" },
      description: {
        en: 'At latitude 0.18 degrees south the style is almost parallel to the plate, so it stands off the surface and the hour lines run nearly parallel. The hours run from 8 to 16.',
        fr: "À 0,18 degré de latitude sud, le style est presque parallèle à la plaque : il est donc surélevé et les lignes horaires sont presque parallèles. Les heures vont de 8 h à 16 h.",
      },
      document: make({ preset: 'horizontal', place: { name: 'Quito', latitudeDeg: -0.18, longitudeDeg: -78.47, timeZone: 'America/Guayaquil' } }, (d) => {
        d.lines.hours.firstHour = 8;
        d.lines.hours.lastHour = 16;
      }),
    },
    {
      id: 'horizontal-sydney',
      title: { en: 'Horizontal dial, southern hemisphere (Sydney)', fr: 'Cadran horizontal, hémisphère sud (Sydney)' },
      description: {
        en: 'In the southern hemisphere the plate faces north (normal azimuth 0) so that the numeral XII is at the top, pointing to the visible celestial pole.',
        fr: "Dans l'hémisphère sud, la plaque est orientée vers le nord (azimut de la normale 0) : le chiffre XII est en haut, vers le pôle céleste visible.",
      },
      document: make({ preset: 'horizontal', place: { name: 'Sydney', latitudeDeg: -33.87, longitudeDeg: 151.21, timeZone: 'Australia/Sydney' } }),
    },
    {
      id: 'vertical-south-lyon',
      title: { en: 'Vertical dial on a south wall, Lyon', fr: 'Cadran vertical sur un mur plein sud, Lyon' },
      description: {
        en: 'A wall facing due south, so the wall declination is zero. The style starts at the dial centre at the top of the plate.',
        fr: "Un mur orienté plein sud, donc de déclinaison nulle. Le style part du centre du cadran, en haut de la plaque.",
      },
      document: make({ preset: 'verticalDirect', place: LYON }),
    },
    {
      id: 'vertical-north-facing-melbourne',
      title: { en: 'Vertical dial on a north-facing wall, Melbourne', fr: 'Cadran vertical sur un mur orienté nord, Melbourne' },
      description: {
        en: 'The southern-hemisphere counterpart of a south wall: the wall faces the equator, which is north here (normal azimuth 0).',
        fr: "L'équivalent austral d'un mur plein sud : le mur fait face à l'équateur, donc au nord ici (azimut de la normale 0).",
      },
      document: make({ preset: 'verticalDirect', place: { name: 'Melbourne', latitudeDeg: -37.81, longitudeDeg: 144.96, timeZone: 'Australia/Melbourne' } }),
    },
    {
      id: 'declining-wall-analemmas-lyon',
      title: { en: 'Declining wall with mean-time analemmas, Lyon', fr: 'Mur déclinant avec analemmes en temps moyen, Lyon' },
      description: {
        en: 'A wall declining 20 degrees towards the east (normal azimuth 160), with apparent hour lines and the figure-of-eight analemmas of mean time from 10 to 15 hours, averaged over the leap-year cycle.',
        fr: "Un mur déclinant de 20 degrés vers l'est (azimut de la normale 160), avec les lignes du temps vrai et les analemmes du temps moyen de 10 h à 15 h, moyennés sur le cycle des années bissextiles.",
      },
      document: make({ preset: 'verticalDeclining', place: LYON, wallDeclinationDeg: -20, title: 'Declining wall with mean-time analemmas, Lyon' }, (d) => {
        d.time.basis = 'mean';
        d.time.leapCycleMean = true;
        d.lines.analemmas = { enabled: true, hours: [10, 11, 12, 13, 14, 15], branches: 'full' };
      }),
    },
    {
      id: 'inclined-declining-paris',
      title: { en: 'Inclined declining plane, Paris', fr: 'Plan incliné et déclinant, Paris' },
      description: {
        en: 'A plane that declines 25 degrees west and leans back 15 degrees from the vertical (tilt 75), such as a sloping roof or an angled wall face.',
        fr: "Un plan qui décline de 25 degrés vers l'ouest et se couche de 15 degrés par rapport à la verticale (inclinaison 75), comme un pan de toit ou une face de mur inclinée.",
      },
      document: make({ preset: 'inclinedDeclining', place: { name: 'Paris', latitudeDeg: 48.86, longitudeDeg: 2.35, timeZone: 'Europe/Paris' }, wallDeclinationDeg: 25, reclinationDeg: 15 }),
    },
    {
      id: 'polar-lisbon',
      title: { en: 'Polar dial, Lisbon', fr: 'Cadran polaire, Lisbonne' },
      description: {
        en: 'The plate is parallel to the Earth axis, so the hour lines are parallel to each other and the style stands off the plate.',
        fr: "La plaque est parallèle à l'axe de la Terre : les lignes horaires sont parallèles entre elles et le style est surélevé par rapport à la plaque.",
      },
      document: make({ preset: 'polar', place: { name: 'Lisbon', latitudeDeg: 38.72, longitudeDeg: -9.14, timeZone: 'Europe/Lisbon' } }),
    },
    {
      id: 'equatorial-rome',
      title: { en: 'Equatorial dial, Rome', fr: 'Cadran équatorial, Rome' },
      description: {
        en: 'A circular plate perpendicular to the Earth axis with a 30 mm perpendicular gnomon: the hour lines are radial, 15 degrees apart, and the summer solstice circle of radius 2.3 times the gnomon height fits on the plate.',
        fr: "Une plaque circulaire perpendiculaire à l'axe de la Terre avec un gnomon perpendiculaire de 30 mm : les lignes horaires sont radiales, espacées de 15 degrés, et le cercle du solstice d'été, de rayon 2,3 fois la hauteur du gnomon, tient sur la plaque.",
      },
      // The preset gnomon (0.3 x size = 90 mm) puts the summer solstice circle (radius z cot 23.44 deg, about 2.3 z) at 208 mm, beyond the 150 mm plate
      // radius, and the winter and equinox lines never fall on this face, so nothing but the outline would render. 30 mm puts that circle at 69 mm.
      document: make({ preset: 'equatorial', place: { name: 'Rome', latitudeDeg: 41.9, longitudeDeg: 12.5, timeZone: 'Europe/Rome' } }, (d) => {
        d.caster = { kind: 'perpendicular', footMm: [0, 0], heightMm: 30 };
      }),
    },
    {
      id: 'meridian-munich',
      title: { en: 'Meridian dial, Munich', fr: 'Cadran méridien, Munich' },
      description: {
        en: 'A narrow south wall plate that reads only local noon: the noon mark and the noon analemma, with the declination lines of the solstices and equinoxes.',
        fr: "Une plaque étroite sur mur plein sud qui n'indique que midi : la marque de midi et l'analemme de midi, avec les lignes de déclinaison des solstices et des équinoxes.",
      },
      document: make({ preset: 'meridian', place: { name: 'Munich', latitudeDeg: 48.14, longitudeDeg: 11.58, timeZone: 'Europe/Berlin' } }),
    },
    {
      id: 'circular-plate-geneva',
      title: { en: 'Circular plate, Geneva', fr: 'Plaque circulaire, Genève' },
      description: {
        en: 'A horizontal dial cut as a disc of 300 mm diameter instead of a square.',
        fr: 'Un cadran horizontal découpé en disque de 300 mm de diamètre au lieu d’un carré.',
      },
      document: make({ preset: 'horizontal', place: { name: 'Geneva', latitudeDeg: 46.2, longitudeDeg: 6.14, timeZone: 'Europe/Zurich' } }, (d) => {
        d.outline = { kind: 'circle', diameterMm: 300, centerMm: [0, 45] };
      }),
    },
    {
      id: 'polygon-plate-edinburgh',
      title: { en: 'Hexagonal plate, Edinburgh', fr: 'Plaque hexagonale, Édimbourg' },
      description: {
        en: 'A horizontal dial on a regular hexagon of 150 mm circumradius, given as an explicit list of corner points.',
        fr: 'Un cadran horizontal sur un hexagone régulier de 150 mm de rayon, donné par la liste explicite de ses sommets.',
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
      title: { en: 'Civil time with daylight saving, declining wall, Lyon', fr: 'Heure légale avec heure d’été, mur déclinant, Lyon' },
      description: {
        en: 'A wall declining 15 degrees west whose numerals and analemmas are labelled in civil time with daylight saving (UTC+2 in summer), for the 15 degree east zone meridian of Central European Time.',
        fr: "Un mur déclinant de 15 degrés vers l'ouest dont les chiffres et les analemmes sont en heure légale avec l'heure d'été (UTC+2 en été), pour le méridien de zone de 15 degrés est de l'heure d'Europe centrale.",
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
      title: { en: 'Horizontal dial with longitude correction and text, Lyon', fr: 'Cadran horizontal avec correction de longitude et texte, Lyon' },
      description: {
        en: 'Hour lines shifted by the difference between the longitude of Lyon and the zone meridian, Arabic numerals, French labels and two text frames.',
        fr: 'Lignes horaires décalées de la différence entre la longitude de Lyon et le méridien de zone, chiffres arabes, libellés en français et deux cadres de texte.',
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
