import { Callout } from '../components/Callout.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Logo } from '../components/icons.tsx';
import { useT } from '../i18n/index.ts';
import { BUILD } from '../buildInfo.ts';

/** Libraries shipped in the application (not the development tools). */
const LIBRARIES: { name: string; version: string; licence: string; role: string }[] = [
  { name: 'React and React DOM', version: '19.3.1', licence: 'MIT', role: 'about.role.ui' },
  { name: 'fflate', version: '0.8.4', licence: 'MIT', role: 'about.role.share' },
  { name: 'three.js', version: '0.187.0', licence: 'MIT', role: 'about.role.view3d' },
];

/** About and data: what stays on this computer first, then the libraries, how the calculations were made, and what accuracy to expect. */
export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t('about.title')}>
      <div className="gn-about" tabIndex={0} role="region" aria-label={t('about.title')}>
        <div className="gn-about__brand">
          <Logo size={28} />
          <span className="gn-h">{t('app.title')}</span>
          <span className="gn-hint gn-mono" data-testid="build-id">{BUILD}</span>
        </div>
        <Callout>{t('about.privacy')}</Callout>
        <section aria-labelledby="about-data">
          <h3 id="about-data" className="gn-over">{t('about.dataHeading')}</h3>
          <p className="gn-body">{t('about.dataText')}</p>
        </section>
        <section aria-labelledby="about-lib">
          <h3 id="about-lib" className="gn-over">{t('about.libHeading')}</h3>
          <div className="gn-tablewrap">
            <table className="gn-table">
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
                    <td className="gn-mono">{l.version}</td>
                    <td>{l.licence}</td>
                    <td>{t(l.role)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="gn-hint">{t('about.devNote')}</p>
        </section>
        <section aria-labelledby="about-clean">
          <h3 id="about-clean" className="gn-over">{t('about.cleanHeading')}</h3>
          <p className="gn-body">{t('about.cleanText')}</p>
        </section>
        <section aria-labelledby="about-limits">
          <h3 id="about-limits" className="gn-over">{t('about.accuracyHeading')}</h3>
          <p className="gn-body">{t('about.accuracyText')}</p>
        </section>
      </div>
    </Dialog>
  );
}
