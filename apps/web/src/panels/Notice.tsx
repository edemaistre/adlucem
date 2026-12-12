import { useT } from '../i18n/index.ts';
import { useStore, useUi } from '../state/hooks.tsx';

export function NoticeBar() {
  const t = useT();
  const store = useStore();
  const { notice } = useUi();
  if (!notice) return null;
  return (
    <div className={`notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} data-testid="notice">
      <span>
        {t(notice.key, notice.vars)}
        {notice.detail ? ` ${notice.detail}` : ''}
      </span>
      <button type="button" onClick={() => store.notify(null)}>
        {t('common.dismiss')}
      </button>
    </div>
  );
}
