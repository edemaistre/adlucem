import { deserializeDocument, encodeShareDetailed } from '@adlucem/document';
import { Button } from '../components/Button.tsx';
import { Icon, Logo } from '../components/icons.tsx';
import { Segmented } from '../components/Segmented.tsx';
import { useToast } from '../components/Toast.tsx';
import { Tooltip } from '../components/Tooltip.tsx';
import { PUBLIC_LOCALES, setLocale, useLocale, useT, type Locale } from '../i18n/index.ts';
import { THEME_CHOICES, useTheme, type ThemeChoice } from '../theme.ts';
import { useCanUndoRedo, useDoc, useExportDialog, useStore, useUi } from '../state/hooks.tsx';
import { MenuButton, type MenuItem } from './Menu.tsx';
import { keep, useKeptDocs, writeLibrary } from './documentLibrary.ts';
import { createLocalStorageAdapter } from '../state/storage.ts';

const storage = createLocalStorageAdapter();

/** Last guided step (7 steps, zero based): from there Export is the primary action of the window. */

function useShare(): () => void {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const toast = useToast();
  return () => {
    let url = '';
    try {
      const share = encodeShareDetailed(doc);
      if (!share.tooLong) url = `${location.origin}${location.pathname}#${share.data}`;
    } catch {
      url = '';
    }
    const fallback = (): void => store.setUi({ dialog: 'documents' });
    if (!url || !navigator.clipboard) return fallback();
    navigator.clipboard.writeText(url).then(() => toast(t('docs.linkCopied')), fallback);
  };
}

export function TopBar() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const locale = useLocale();
  const doc = useDoc();
  const { canUndo, canRedo } = useCanUndoRedo();
  const { choice, setChoice } = useTheme();
  const exportDialog = useExportDialog();
  const share = useShare();
  const toast = useToast();
  const title = doc.meta.title.trim() || t('shell.untitled');
  const placeName = (doc.place.name ?? '').trim();
  // One primary button per window: the Export dialog and the last Guided step carry their own primary action.
  const exportPrimary = ui.mode === 'expert' && !exportDialog.open;

  const kept = useKeptDocs(storage);
  const saveHere = (): void => {
    if (writeLibrary(storage, keep(kept, doc, title, Date.now()))) toast(t('doc.kept', { name: title }));
    else toast(t('doc.fullStorage'));
  };
  const openKept = (id: string): void => {
    const k = kept.find((x) => x.id === id);
    const res = k ? deserializeDocument(k.json) : null;
    if (res?.ok) store.loadDocument(res.document);
    else toast(t('docs.openFailed'));
  };
  const docItems: MenuItem[] = [
    { id: 'current', label: title, icon: 'doc', detail: t('menu.current'), testId: 'menu-current', onSelect: () => store.setUi({ dialog: 'rename' }) },
    { id: 'rename', label: t('menu.rename'), icon: 'doc', testId: 'menu-rename', onSelect: () => store.setUi({ dialog: 'rename' }) },
    ...kept.map((k) => ({ id: `kept-${k.id}`, label: k.name, icon: 'doc' as const, testId: `menu-kept-${k.id}`, onSelect: () => openKept(k.id) })),
    { id: 'new', label: t('menu.newDial'), icon: 'plus', testId: 'menu-new', onSelect: () => store.setUi({ dialog: 'new' }) },
    { id: 'save', label: t('menu.saveHere'), icon: 'check', testId: 'menu-save', onSelect: saveHere },
    { id: 'documents', label: t('menu.saveDial'), icon: 'export', testId: 'open-documents', onSelect: () => store.setUi({ dialog: 'documents' }) },
    { id: 'delete', label: t('menu.deleteDial'), icon: 'close', testId: 'menu-delete', onSelect: () => store.setUi({ dialog: 'delete' }) },
    { id: 'about', label: t('about.open'), icon: 'info', testId: 'open-about', onSelect: () => store.setUi({ dialog: 'about' }) },
    { id: 'erase', label: t('menu.erase'), icon: 'close', testId: 'menu-erase', onSelect: () => store.setUi({ dialog: 'erase' }) },
  ];
  const themeItems: MenuItem[] = THEME_CHOICES.map((c: ThemeChoice) => ({ id: c, label: t(`theme.${c}`), checked: c === choice, testId: `theme-${c}`, onSelect: () => setChoice(c) }));
  const langName = (l: Locale): string => (l === 'en' || l === 'fr' ? t(`lang.${l}`) : l);
  const code = locale === 'en-XA' ? 'XA' : locale.toUpperCase();

  // Below 720 px the bar keeps the logo, the document name and one menu: everything else is a row of it.
  const moreItems: MenuItem[] = [
    { id: 'm-guided', label: t('mode.guided'), checked: ui.mode === 'guided', testId: 'm-mode-guided', onSelect: () => store.setUi({ mode: 'guided' }) },
    { id: 'm-expert', label: t('mode.expert'), checked: ui.mode === 'expert', testId: 'm-mode-expert', onSelect: () => store.setUi({ mode: 'expert' }) },
    { id: 'm-undo', label: t('history.undo'), icon: 'undo', onSelect: () => store.undo() },
    { id: 'm-redo', label: t('history.redo'), icon: 'redo', onSelect: () => store.redo() },
    ...themeItems.map((i) => ({ ...i, id: `m-${i.id}`, testId: `m-${i.testId}`, label: `${t('theme.label')}: ${i.label}` })),
    ...PUBLIC_LOCALES.map((l) => ({ id: `m-${l}`, label: `${t('lang.label')}: ${langName(l)}`, checked: l === locale, testId: `m-locale-${l}`, onSelect: () => setLocale(l) })),
    { id: 'm-share', label: t('shell.share'), icon: 'share', onSelect: share },
    { id: 'm-export', label: t('shell.export'), icon: 'export', testId: 'm-export', onSelect: () => exportDialog.setOpen(true) },
  ];

  return (
    <header className="gn-topbar">
      <div className="gn-topbar__brand">
        <Logo size={22} />
        <h1 className="gn-topbar__name">{t('app.title')}</h1>
      </div>
      <span className="gn-divider gn-topbar__rule" aria-hidden="true" />
      <MenuButton menuLabel={t('shell.menu')} items={docItems} className="gn-btn gn-topbar__doc" testId="document-menu" align="start">
        <span className="gn-topbar__docname">{title}</span>
        {placeName ? <span className="gn-topbar__docplace">{placeName}</span> : null}
        <Icon name="chev" size={16} />
      </MenuButton>
      <div className="gn-topbar__mode">
        <Segmented
          label={t('mode.label')}
          value={ui.mode}
          onChange={(mode) => store.setUi({ mode })}
          options={[
            { value: 'guided', label: t('mode.guided'), testId: 'mode-guided' },
            { value: 'expert', label: t('mode.expert'), testId: 'mode-expert' },
          ]}
        />
      </div>
      <div className="gn-topbar__actions">
        <Tooltip label={t('history.undoHint')}>
          <Button iconOnly icon="undo" aria-label={t('history.undo')} onClick={() => store.undo()} disabled={!canUndo} data-testid="undo" />
        </Tooltip>
        <Tooltip label={t('history.redoHint')}>
          <Button iconOnly icon="redo" aria-label={t('history.redo')} onClick={() => store.redo()} disabled={!canRedo} data-testid="redo" />
        </Tooltip>
        <span className="gn-divider" aria-hidden="true" />
        <MenuButton label={t('shell.themeButton', { choice: t(`theme.${choice}`) })} menuLabel={t('theme.label')} items={themeItems} className="gn-btn gn-btn--icon" testId="theme" align="end" title={t('shell.themeButton', { choice: t(`theme.${choice}`) })}>
          <Icon name="contrast" size={18} />
        </MenuButton>
        <div className="gn-langbtn gn-btn" title={t('lang.label')}>
          <span aria-hidden="true">{code}</span>
          <Icon name="chev" size={16} />
          <select id="locale" className="gn-langbtn__select" aria-label={t('lang.label')} value={locale} onChange={(e) => setLocale(e.target.value as Locale)} data-testid="locale">
            {PUBLIC_LOCALES.map((l) => (
              <option key={l} value={l}>
                {langName(l)}
              </option>
            ))}
            {!PUBLIC_LOCALES.includes(locale) ? <option value={locale}>{locale}</option> : null}
          </select>
        </div>
        <Tooltip label={t('shell.newHint')}>
          <Button variant="secondary" icon="plus" className="gn-topbar__collapse" aria-label={t('shell.newDial')} onClick={() => store.setUi({ dialog: 'new' })} data-testid="new-dial">
            <span className="gn-topbar__label">{t('shell.newDial')}</span>
          </Button>
        </Tooltip>
        <Tooltip label={t('shell.saveHint')}>
          <Button variant="secondary" icon="check" className="gn-topbar__collapse" aria-label={t('shell.save')} onClick={saveHere} data-testid="save-dial">
            <span className="gn-topbar__label">{t('shell.save')}</span>
          </Button>
        </Tooltip>
        <Tooltip label={t('shell.shareHint')}>
          <Button variant="secondary" icon="share" className="gn-topbar__collapse gn-topbar__collapse--narrow" aria-label={t('shell.share')} onClick={share} data-testid="share">
            <span className="gn-topbar__label">{t('shell.share')}</span>
          </Button>
        </Tooltip>
        <Button variant={exportPrimary ? 'primary' : 'secondary'} icon="export" onClick={() => exportDialog.setOpen(true)} data-testid="open-export">
          {t('shell.export')}
        </Button>
      </div>
      <MenuButton label={t('shell.more')} menuLabel={t('shell.more')} items={moreItems} className="gn-btn gn-btn--secondary gn-topbar__more" testId="topbar-more" align="end">
        {t('shell.more')}
        <Icon name="chev" size={16} />
      </MenuButton>
    </header>
  );
}
