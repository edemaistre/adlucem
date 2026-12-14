import { useEffect, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { DialTypeArt } from '../components/DialTypeArt.tsx';
import { Icon, Logo } from '../components/icons.tsx';
import { useT } from '../i18n/index.ts';
import { useStore } from '../state/hooks.tsx';
import { WELCOME_KEY } from '../state/storage.ts';

const PAGES = 3;

/** True on a first visit: not seen yet, no shared link in the address, not an automated browser, not the test URL (?welcome=1 forces it). */
export function shouldShowWelcome(): boolean {
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('welcome') === '1') return true;
    if (q.has('test') || location.hash.length > 1 || navigator.webdriver) return false;
    return localStorage.getItem(WELCOME_KEY) === null;
  } catch {
    return false;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(WELCOME_KEY, new Date().toISOString().slice(0, 10));
  } catch {
    // storage blocked: it will be offered again next time, which is harmless
  }
}

/** Three short pages: what it does, the two ways to work, where the data lives. Closing it (any way) counts as seen. */
export function WelcomeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const store = useStore();
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (open) setPage(0);
  }, [open]);
  // After each page change the primary button keeps focus (the buttons of the previous page are gone), so the keyboard continues from there.
  useEffect(() => {
    if (open && page > 0) document.querySelector<HTMLElement>('dialog[open] .gn-btn--primary')?.focus();
  }, [open, page]);
  const done = (): void => {
    markSeen();
    onClose();
  };
  const go = (mode: 'guided' | 'expert'): void => {
    store.setUi(mode === 'guided' ? { mode, step: 0, dialog: null } : { mode, dialog: null });
    markSeen();
  };
  const last = page === PAGES - 1;

  return (
    <Dialog
      open={open}
      onClose={done}
      title={t('welcome.title')}
      footer={
        <>
          {last ? null : <Button onClick={done} data-testid="welcome-skip">{t('welcome.skip')}</Button>}
          {page > 0 ? <Button onClick={() => setPage(page - 1)} data-testid="welcome-back">{t('welcome.back')}</Button> : null}
          {last ? (
            <>
              <Button variant="secondary" onClick={() => go('expert')} data-testid="welcome-expert">{t('welcome.goExpert')}</Button>
              <Button variant="primary" onClick={() => go('guided')} data-testid="welcome-start">{t('welcome.goGuided')}</Button>
            </>
          ) : (
            <Button variant="primary" onClick={() => setPage(page + 1)} data-testid="welcome-next">{t('welcome.next')}</Button>
          )}
        </>
      }
    >
      <div className="gn-welcome" data-testid="welcome-dialog" data-page={page}>
        <ol className="gn-welcome__dots" aria-label={t('welcome.stepOf', { n: page + 1, total: PAGES })}>
          {Array.from({ length: PAGES }, (_, i) => (
            <li key={i} className={i === page ? 'is-on' : i < page ? 'is-done' : ''} aria-current={i === page ? 'step' : undefined} />
          ))}
        </ol>
        {page === 0 ? (
          <section>
            <div className="gn-welcome__art"><DialTypeArt preset="horizontal" /></div>
            <h3 className="gn-welcome__h">{t('welcome.1.title')}</h3>
            <p className="gn-welcome__lead">{t('welcome.1.lead')}</p>
            <ul className="gn-welcome__list">
              {(['a', 'b', 'c'] as const).map((k) => (
                <li key={k}><Icon name="check" size={16} />{t(`welcome.1.${k}`)}</li>
              ))}
            </ul>
          </section>
        ) : page === 1 ? (
          <section>
            <h3 className="gn-welcome__h">{t('welcome.2.title')}</h3>
            <p className="gn-welcome__lead">{t('welcome.2.lead')}</p>
            <div className="gn-welcome__modes">
              <div className="gn-welcome__mode">
                <Icon name="compass" size={20} />
                <strong>{t('mode.guided')}</strong>
                <em className="gn-welcome__badge">{t('welcome.recommended')}</em>
                <span>{t('welcome.2.guidedText')}</span>
              </div>
              <div className="gn-welcome__mode">
                <Icon name="layout" size={20} />
                <strong>{t('mode.expert')}</strong>
                <span>{t('welcome.2.expertText')}</span>
              </div>
            </div>
            <p className="gn-welcome__tip"><span className="gn-helpbtn gn-helpbtn--static" aria-hidden="true"><span>?</span></span>{t('welcome.2.tip')}</p>
          </section>
        ) : (
          <section>
            <div className="gn-welcome__art gn-welcome__art--logo"><Logo size={44} /></div>
            <h3 className="gn-welcome__h">{t('welcome.3.title')}</h3>
            <p className="gn-welcome__lead">{t('welcome.3.lead')}</p>
            <ul className="gn-welcome__list">
              {(['a', 'b', 'c'] as const).map((k) => (
                <li key={k}><Icon name="check" size={16} />{t(`welcome.3.${k}`)}</li>
              ))}
            </ul>
            <p className="gn-welcome__tip">{t('welcome.anytime')}</p>
          </section>
        )}
      </div>
    </Dialog>
  );
}
