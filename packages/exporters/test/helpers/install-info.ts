import type { BuildInstallInfo } from '../../src/index.ts';

/** Strings supplied by "the caller" in two languages: the writer itself holds no wording. */
export function installInfo(lang: 'en' | 'fr', stepCount = 6, eotRows = 24): BuildInstallInfo {
  const en = lang === 'en';
  const eot: string[][] = [];
  for (let i = 0; i < eotRows; i++) eot.push([`${1 + (i % 28)} ${en ? 'Jan' : 'janv.'}`, `${(i * 0.37 - 5).toFixed(1)} min`, `${(i * 1.9).toFixed(0)} min ${i % 60} s`, i % 2 ? '+' : '-']);
  return {
    title: en ? 'Build and install sheet: horizontal dial' : 'Fiche de réalisation et de pose : cadran horizontal',
    subtitle: en ? 'Generated from the dial document. Check every dimension before cutting.' : 'Générée à partir du document. Vérifiez chaque cote avant la découpe.',
    place: { label: en ? 'Place' : 'Lieu', value: en ? 'Lyon, France (45.7600 N, 4.8400 E), time zone Europe/Paris' : 'Lyon, France (45,7600 N, 4,8400 E), fuseau Europe/Paris' },
    orientation: { label: en ? 'Orientation' : 'Orientation', value: en ? 'Horizontal plane, XII towards true north' : 'Plan horizontal, XII vers le nord géographique' },
    dimensions: {
      heading: en ? 'Dimensions' : 'Dimensions',
      rows: [
        { label: en ? 'Plate width' : 'Largeur de la plaque', value: '320.0 mm' },
        { label: en ? 'Plate height' : 'Hauteur de la plaque', value: '220.0 mm' },
        { label: en ? 'Style height above the plate at the nodus' : 'Hauteur du style au-dessus de la plaque au nodus', value: '63.6 mm' },
      ],
    },
    styleAngle: { heading: en ? 'Style angle' : 'Angle du style', label: en ? 'Angle between the style and the plate' : 'Angle entre le style et la plaque', value: '45.76°', note: en ? 'The style is parallel to the Earth axis.' : "Le style est parallèle à l'axe de la Terre." },
    alignment: {
      heading: en ? 'Alignment' : 'Mise en place',
      steps: Array.from({ length: stepCount }, (_, i) =>
        en
          ? `Step ${i + 1}: level the plate with a spirit level in two perpendicular directions, then turn it until the XII line points to true north. Use the value of the magnetic declination given for the date of the installation, and recheck after tightening the fixings so that the plate cannot move afterwards.`
          : `Étape ${i + 1} : mettez la plaque de niveau dans deux directions perpendiculaires, puis tournez-la jusqu'à ce que la ligne XII pointe vers le nord géographique. Utilisez la déclinaison magnétique de la date de pose et contrôlez après serrage des fixations.`,
      ),
    },
    howToRead: {
      heading: en ? 'How to read the dial' : 'Comment lire le cadran',
      paragraphs: [
        en ? 'Read the time where the edge of the shadow of the style crosses an hour line. The dial shows apparent solar time. Add the longitude correction and subtract the equation of time to get legal time, and add one hour in summer time.' : "Lisez l'heure là où l'ombre du style coupe une ligne horaire. Le cadran indique l'heure solaire vraie. Ajoutez la correction de longitude, retranchez l'équation du temps et ajoutez une heure en heure d'été.",
        en ? 'Declination curves show the season.' : 'Les courbes de déclinaison indiquent la saison.',
      ],
    },
    equationOfTime: { heading: en ? 'Equation of time' : "Équation du temps", columns: en ? ['Date', 'Value', 'Longitude', 'Sign'] : ['Date', 'Valeur', 'Longitude', 'Signe'], rows: eot, note: en ? 'Values in minutes, apparent minus mean solar time.' : 'Valeurs en minutes, temps vrai moins temps moyen.' },
    footer: en ? 'Page {page} of {pages}' : 'Page {page} sur {pages}',
  };
}
