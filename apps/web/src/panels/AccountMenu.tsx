import { Icon } from '../components/icons.tsx';
import { Popover } from '../components/Popover.tsx';
import { Segmented } from '../components/Segmented.tsx';
import { PUBLIC_LOCALES, setLocale, useLocale, useT, type Locale } from '../i18n/index.ts';
import { useStore } from '../state/hooks.tsx';
import { createLocalStorageAdapter } from '../state/storage.ts';
import { THEME_CHOICES, useTheme, type ThemeChoice } from '../theme.ts';
import { useKeptDocs } from './documentLibrary.ts';

const storage = createLocalStorageAdapter();

/** A neutral person glyph for the avatar (no photo, no initials: there is no account, the profile is local). */
function Person({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="9" r="3.6" />
      <path d="M5 19.5c.9-3.4 3.7-5.2 7-5.2s6.1 1.8 7 5.2" />
    </svg>
  );
}

/**
 * Top right of the window: settings and data. AdLucem has no sign-in (it runs on this computer), so the menu says so plainly and holds
 * what an account menu usually holds: language, theme, where the data lives, files, about, and erasing everything.
 */
export function AccountMenu() {
  const t = useT();
  const store = useStore();
  const locale = useLocale();
  const { choice, setChoice } = useTheme();
  const kept = useKeptDocs(storage);
  const langName = (l: Locale): string => ((PUBLIC_LOCALES as readonly string[]).includes(l) ? t(`lang.${l}`) : l);

  return (
    <Popover label={t('account.label')} triggerLabel={t('account.label')} title={t('account.label')} testId="account-menu" triggerClassName="gn-avatar" align="end" panelClassName="gn-accountpop" trigger={<Person size={18} />}>
      {(close) => (
        <>
          <section className="gn-pop__sec gn-account__head">
            <span className="gn-avatar gn-avatar--lg" aria-hidden="true"><Person size={24} /></span>
            <div>
              <p className="gn-pop__title">{t('account.local')}</p>
              <p className="gn-pop__sub">{t('account.localNote')}</p>
            </div>
          </section>
          <section className="gn-pop__sec">
            <p className="gn-pop__eyebrow">{t('lang.label')}</p>
            <Segmented
              label={t('lang.label')}
              value={locale}
              onChange={(l) => setLocale(l)}
              options={PUBLIC_LOCALES.map((l) => ({ value: l, label: l.toUpperCase(), ariaLabel: langName(l), testId: `locale-${l}` }))}
              className="gn-seg--full"
            />
            <p className="gn-pop__eyebrow gn-pop__eyebrow--gap">{t('theme.label')}</p>
            <Segmented
              label={t('theme.label')}
              value={choice}
              onChange={(c: ThemeChoice) => setChoice(c)}
              options={THEME_CHOICES.map((c) => ({ value: c, label: t(`theme.${c}`), testId: `theme-${c}` }))}
              className="gn-seg--full"
            />
          </section>
          <section className="gn-pop__sec">
            <p className="gn-pop__eyebrow">{t('account.data')}</p>
            <p className="gn-pop__sub gn-pop__sub--plain">{t('account.dataLine', { n: kept.length })}</p>
          </section>
          <section className="gn-pop__sec gn-pop__sec--foot">
            <button type="button" className="gn-pop__item" onClick={() => { close(); store.setUi({ dialog: 'documents' }); }} data-testid="account-files">
              <Icon name="export" size={16} />
              {t('menu.saveDial')}
            </button>
            <button type="button" className="gn-pop__item" onClick={() => { close(); store.setUi({ dialog: 'welcome' }); }} data-testid="account-welcome">
              <Icon name="compass" size={16} />
              {t('account.welcome')}
            </button>
            <button type="button" className="gn-pop__item" onClick={() => { close(); store.setUi({ dialog: 'about' }); }} data-testid="open-about">
              <Icon name="info" size={16} />
              {t('about.open')}
            </button>
            <button type="button" className="gn-pop__item gn-pop__item--danger" onClick={() => { close(); store.setUi({ dialog: 'erase' }); }} data-testid="menu-erase">
              <Icon name="close" size={16} />
              {t('menu.erase')}
            </button>
          </section>
        </>
      )}
    </Popover>
  );
}
