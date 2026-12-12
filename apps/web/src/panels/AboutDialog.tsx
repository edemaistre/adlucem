import { Dialog } from '../components/Dialog.tsx';
import { useT } from '../i18n/index.ts';

/** Libraries shipped in the application (not the development tools). */
const LIBRARIES: { name: string; version: string; licence: string; role: string }[] = [
  { name: 'React and React DOM', version: '19.3.1', licence: 'MIT', role: 'about.role.ui' },
  { name: 'fflate', version: '0.8.4', licence: 'MIT', role: 'about.role.share' },
  { name: 'three.js', version: '0.187.0', licence: 'MIT', role: 'about.role.view3d' },
];

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t('about.title')}>
      <section aria-labelledby="about-data">
        <h3 id="about-data">{t('about.dataHeading')}</h3>
        <p>{t('about.dataText')}</p>
      </section>
      <section aria-labelledby="about-lib">
        <h3 id="about-lib">{t('about.libHeading')}</h3>
        <table className="lib-table">
          <thead>
            <tr>
              <th scope="col">{t('about.colName')}</th>
              <th scope="col">{t('about.colVersion')}</th>
              <th scope="col">{t('about.colLicence')}</th>
              <th scope="col">{t('about.colRole')}</th>
            </tr>
          </thead>
          <tbody>
            {LIBRARIES.map((l) => (
              <tr key={l.name}>
                <th scope="row">{l.name}</th>
                <td>{l.version}</td>
                <td>{l.licence}</td>
                <td>{t(l.role)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="field-help">{t('about.devNote')}</p>
      </section>
      <section aria-labelledby="about-clean">
        <h3 id="about-clean">{t('about.cleanHeading')}</h3>
        <p>{t('about.cleanText')}</p>
      </section>
      <section aria-labelledby="about-limits">
        <h3 id="about-limits">{t('about.accuracyHeading')}</h3>
        <p>{t('about.accuracyText')}</p>
      </section>
    </Dialog>
  );
}
