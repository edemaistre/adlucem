import { Button } from '../components/Button.tsx';
import { Icon } from '../components/icons.tsx';
import { useT } from '../i18n/index.ts';
import { useStore, useUi } from '../state/hooks.tsx';

type Kind = 'info' | 'warning' | 'error';

/** Triangle with a bar and a dot, drawn in the grid of the icon set (24, stroke 1.6, round). Used by warning and error. */
function AlertIcon() {
  return (
    <svg className="gn-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4.5l8.5 14.5h-17z" />
      <path d="M12 10v4M12 16.4v.1" />
    </svg>
  );
}

/** Banner message of the application, drawn as a gn-callout: info (sky), warning (neutral plate) or error (danger ring). */
export function NoticeBar() {
  const t = useT();
  const store = useStore();
  const { notice } = useUi();
  if (!notice) return null;
  const kind = notice.kind as Kind;
  return (
    <div className="gn-notice" role={kind === 'error' ? 'alert' : 'status'} data-testid="notice" data-kind={kind}>
      <div className={`gn-callout${kind === 'info' ? '' : ` gn-callout--${kind}`}`}>
        {kind === 'info' ? <Icon name="info" /> : <AlertIcon />}
        <div className="gn-callout__body">
          {t(notice.key, notice.vars)}
          {notice.detail ? ` ${notice.detail}` : ''}
        </div>
        <Button sm onClick={() => store.notify(null)}>
          {t('common.dismiss')}
        </Button>
      </div>
    </div>
  );
}
