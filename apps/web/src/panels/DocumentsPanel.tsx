import { useMemo, useRef, useState } from 'react';
import { PRESET_IDS, PRESET_LABELS, createDocument, deserializeDocument, encodeShareDetailed, gallery, MAX_SHARE_CHARS, serializeDocument, type PresetId } from '@adlucem/document';
import { useLocale, useT } from '../i18n/index.ts';
import { useDoc, useStore } from '../state/hooks.tsx';
import { slugify } from '../state/parsers.ts';
import { byteSize, downloadFile } from './download.ts';

function ErrorList({ errors, titleKey }: { errors: { path: string; message: string }[]; titleKey: string }) {
  const t = useT();
  return (
    <div className="status-error" role="alert" data-testid="open-errors">
      <p>{t(titleKey)}</p>
      <ul>
        {errors.slice(0, 6).map((e, i) => (
          <li key={i}>
            <code>{e.path || '(root)'}</code> {e.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DocumentsPanel({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const doc = useDoc();
  const fileRef = useRef<HTMLInputElement>(null);
  const [openErrors, setOpenErrors] = useState<{ path: string; message: string }[] | null>(null);
  const [message, setMessage] = useState('');
  const [preset, setPreset] = useState<PresetId>('horizontal');
  const [copied, setCopied] = useState(false);
  const lang: 'en' | 'fr' = locale === 'fr' ? 'fr' : 'en';

  const share = useMemo(() => {
    try {
      return encodeShareDetailed(doc);
    } catch {
      return null;
    }
  }, [doc]);
  const shareUrl = share ? `${location.origin}${location.pathname}#${share.data}` : '';

  const save = (): void => {
    const text = serializeDocument(doc, { pretty: true });
    const name = `${slugify(doc.meta.title)}.adlucem.json`;
    downloadFile(name, text, 'application/json');
    setMessage(t('docs.saved', { name, size: byteSize(text.length) }));
  };

  const onFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const text = await file.text();
    const res = deserializeDocument(text);
    if (!res.ok) {
      setOpenErrors(res.errors);
      setMessage('');
      return;
    }
    setOpenErrors(null);
    store.loadDocument(res.document);
    setMessage(t('docs.opened', { name: file.name }));
    onDone?.();
  };

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setMessage(t('docs.linkCopied'));
    } catch {
      setCopied(false);
      setMessage(t('docs.copyFailed'));
    }
  };

  const createNew = (): void => {
    try {
      const fresh = createDocument({ preset, place: doc.place, language: doc.layout.language, epochYear: doc.time.epochYear });
      store.loadDocument(fresh, preset);
      setMessage(t('docs.created'));
      onDone?.();
    } catch (e) {
      setMessage(t('export.failed', { what: t('docs.new'), message: e instanceof Error ? e.message : String(e) }));
    }
  };

  return (
    <div className="documents">
      <section aria-labelledby="docs-file">
        <h3 id="docs-file">{t('docs.fileHeading')}</h3>
        <div className="buttons">
          <button type="button" onClick={save} data-testid="save-file">{t('docs.save')}</button>
          <button type="button" onClick={() => fileRef.current?.click()}>{t('docs.open')}</button>
          <input ref={fileRef} type="file" accept=".json,application/json,.adlucem.json,.gnomon.json" className="sr-only" tabIndex={-1} aria-label={t('docs.openInput')} data-testid="open-input" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {openErrors ? <ErrorList errors={openErrors} titleKey="docs.openFailed" /> : null}
      </section>
      <section aria-labelledby="docs-share">
        <h3 id="docs-share">{t('docs.shareHeading')}</h3>
        {share ? (
          <>
            <div className="field">
              <label className="field-label" htmlFor="share-url">{t('docs.shareUrl')}</label>
              <input id="share-url" type="text" readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} data-testid="share-url" />
            </div>
            <div className="buttons">
              <button type="button" onClick={() => void copy()} data-testid="copy-link">{copied ? t('docs.copied') : t('docs.copyLink')}</button>
            </div>
            <p className="field-help" data-testid="share-size">{t('docs.shareSize', { chars: share.chars, limit: MAX_SHARE_CHARS, json: share.jsonBytes })}</p>
            {share.tooLong ? <p className="status-error" role="alert">{t('docs.shareTooLong')}</p> : null}
          </>
        ) : (
          <p className="status-error" role="alert">{t('docs.shareFailed')}</p>
        )}
      </section>
      <section aria-labelledby="docs-new">
        <h3 id="docs-new">{t('docs.new')}</h3>
        <div className="field">
          <label className="field-label" htmlFor="new-preset">{t('docs.newPreset')}</label>
          <select id="new-preset" value={preset} onChange={(e) => setPreset(e.target.value as PresetId)}>
            {PRESET_IDS.map((p) => (
              <option key={p} value={p}>{PRESET_LABELS[p][lang]}</option>
            ))}
          </select>
        </div>
        <p className="field-help">{t('docs.newHelp')}</p>
        <button type="button" onClick={createNew} data-testid="new-from-preset">{t('docs.newCreate')}</button>
      </section>
      <section aria-labelledby="docs-gallery">
        <h3 id="docs-gallery">{t('docs.gallery')}</h3>
        <ul className="gallery" data-testid="gallery">
          {gallery.map((g) => (
            <li key={g.id}>
              <h4>{g.title[lang]}</h4>
              <p>{g.description[lang]}</p>
              <button type="button" data-testid={`gallery-${g.id}`} onClick={() => { store.loadDocument(g.document); onDone?.(); }} aria-label={t('docs.openExample', { title: g.title[lang] })}>
                {t('docs.openExampleShort')}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <p className="sr-only" role="status" aria-live="polite">{message}</p>
      {message ? <p className="status-ok">{message}</p> : null}
    </div>
  );
}
