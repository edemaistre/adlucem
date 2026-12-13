import { Button } from '../components/Button.tsx';
import { Icon, Logo } from '../components/icons.tsx';
import { Segmented } from '../components/Segmented.tsx';
import { Tooltip } from '../components/Tooltip.tsx';
import { useT } from '../i18n/index.ts';
import { useCanUndoRedo, useExportDialog, useStore, useUi } from '../state/hooks.tsx';
import { MenuButton, type MenuItem } from './Menu.tsx';
import { AccountMenu } from './AccountMenu.tsx';
import { DialMenu } from './DialMenu.tsx';
import { useShare } from './useShare.ts';

/** Last guided step (7 steps, zero based): from there Export is the primary action of the window. */

export function TopBar() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const { canUndo, canRedo } = useCanUndoRedo();
  const exportDialog = useExportDialog();
  const share = useShare();
  // One primary button per window: the Export dialog and the last Guided step carry their own primary action.
  const exportPrimary = ui.mode === 'expert' && !exportDialog.open;

  // Below 720 px the bar keeps the logo, the dial menu, the "more" menu and the account menu; the rest is a row of "more".
  const moreItems: MenuItem[] = [
    { id: 'm-guided', label: t('mode.guided'), checked: ui.mode === 'guided', testId: 'm-mode-guided', onSelect: () => store.setUi({ mode: 'guided' }) },
    { id: 'm-expert', label: t('mode.expert'), checked: ui.mode === 'expert', testId: 'm-mode-expert', onSelect: () => store.setUi({ mode: 'expert' }) },
    { id: 'm-undo', label: t('history.undo'), icon: 'undo', onSelect: () => store.undo() },
    { id: 'm-redo', label: t('history.redo'), icon: 'redo', onSelect: () => store.redo() },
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
      <DialMenu />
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
      <AccountMenu />
    </header>
  );
}
