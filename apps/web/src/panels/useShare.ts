import { encodeShareDetailed } from '@adlucem/document';
import { useToast } from '../components/Toast.tsx';
import { useT } from '../i18n/index.ts';
import { useDoc, useStore } from '../state/hooks.tsx';

/** Copies a link that holds the whole dial; when the browser or the size refuses, the Documents dialog shows the link instead. */
export function useShare(): () => void {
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
