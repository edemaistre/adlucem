import { useId, useMemo, useRef, useState } from 'react';
import { PRESET_IDS, PRESET_LABELS, createDocument, deserializeDocument, encodeShareDetailed, gallery, MAX_SHARE_CHARS, serializeDocument, type PresetId } from '@adlucem/document';
import { Button } from '../components/Button.tsx';
import { Callout } from '../components/Callout.tsx';
import { Field, SelectInput, TextInput } from '../components/controls.tsx';
import { TextField } from '../components/fields.tsx';
import { Icon } from '../components/icons.tsx';
import { intlTag, useLocale, useT } from '../i18n/index.ts';
import { useDoc, useStore } from '../state/hooks.tsx';
import { slugify } from '../state/parsers.ts';
import { createLocalStorageAdapter } from '../state/storage.ts';
import { duplicate, keep, readLibrary, remove, rename, writeLibrary, type KeptDoc } from './documentLibrary.ts';
import { byteSize, downloadFile } from './download.ts';

function ErrorList({ errors, titleKey }: { errors: { path: string; message: string }[]; titleKey: string }) {
  const t = useT();
  return (
    <div data-testid="open-errors">
      <Callout kind="error">
        <p>{t(titleKey)}</p>
        <ul className="gn-errlist">
          {errors.slice(0, 6).map((e, i) => (
            <li key={i}>
              <code>{e.path || '(root)'}</code> {e.message}
            </li>
          ))}
        </ul>
      </Callout>
    </div>
  );
}

const storage = createLocalStorageAdapter();

/** One row of the "kept in this browser" list: open, rename, duplicate, delete (the delete asks for confirmation in the row). */
function KeptRow({ item, onOpen, onRename, onDuplicate, onDelete }: { item: KeptDoc; onOpen: () => void; onRename: (name: string) => void; onDuplicate: () => void; onDelete: () => void }) {
  const t = useT();
  const locale = useLocale();
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [draft, setDraft] = useState(item.name);
  const id = useId();
  const date = (() => {
    try {
      return new Intl.DateTimeFormat(intlTag(locale), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.savedAt));
    } catch {
      return new Date(item.savedAt).toISOString();
    }
  })();
  if (mode === 'rename') {
    const ok = draft.trim() !== '';
    return (
      <li className="gn-kept gn-kept--edit">
        <Field id={id} label={t('doc.renameField')}>
          <TextInput id={id} value={draft} maxLength={200} autoFocus onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ok) { onRename(draft.trim()); setMode('view'); } else if (e.key === 'Escape') { e.stopPropagation(); setMode('view'); } }} />
        </Field>
        <div className="gn-cluster">
          <Button sm variant="secondary" disabled={!ok} onClick={() => { onRename(draft.trim()); setMode('view'); }}>{t('doc.renameSave')}</Button>
          <Button sm onClick={() => { setDraft(item.name); setMode('view'); }}>{t('doc.cancel')}</Button>
        </div>
      </li>
    );
  }
  if (mode === 'delete') {
    return (
      <li className="gn-kept gn-kept--edit">
        <p role="alert">{t('doc.deleteConfirm', { name: item.name })}</p>
        <div className="gn-cluster">
          <Button sm variant="danger" onClick={onDelete} autoFocus>{t('doc.deleteYes')}</Button>
          <Button sm onClick={() => setMode('view')}>{t('doc.cancel')}</Button>
        </div>
      </li>
    );
  }
  return (
    <li className="gn-kept">
      <div className="gn-kept__text">
        <span className="gn-kept__name">{item.name}</span>
        <span className="gn-hint">{t('doc.savedAt', { date })}</span>
      </div>
      <div className="gn-kept__actions">
        <Button sm variant="secondary" onClick={onOpen} aria-label={t('doc.openNamed', { name: item.name })}>{t('doc.open')}</Button>
        <Button sm iconOnly icon="doc" onClick={() => setMode('rename')} aria-label={t('doc.renameNamed', { name: item.name })} title={t('doc.rename')} />
        <Button sm iconOnly icon="copy" onClick={onDuplicate} aria-label={t('doc.duplicateNamed', { name: item.name })} title={t('doc.duplicate')} />
        <Button sm iconOnly icon="close" onClick={() => setMode('delete')} aria-label={t('doc.deleteNamed', { name: item.name })} title={t('doc.delete')} />
      </div>
    </li>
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
  const [problem, setProblem] = useState('');
  const [preset, setPreset] = useState<PresetId>('horizontal');
  const [copied, setCopied] = useState(false);
  const [kept, setKept] = useState<KeptDoc[]>(() => readLibrary(storage));
  const lang: 'en' | 'fr' = locale === 'fr' ? 'fr' : 'en';

  const share = useMemo(() => {
    try {
      return encodeShareDetailed(doc);
    } catch {
      return null;
    }
  }, [doc]);
  const shareUrl = share ? `${location.origin}${location.pathname}#${share.data}` : '';

  const commit = (next: KeptDoc[], ok: string): void => {
    if (writeLibrary(storage, next)) {
      setKept(next);
      setProblem('');
      setMessage(ok);
    } else {
      setProblem(t('doc.fullStorage'));
      setMessage('');
    }
  };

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

  const openKept = (k: KeptDoc): void => {
    const res = deserializeDocument(k.json);
    if (!res.ok) {
      setOpenErrors(res.errors);
      return;
    }
    setOpenErrors(null);
    store.loadDocument(res.document);
    onDone?.();
  };

  const title = doc.meta.title.trim() || t('shell.untitled');

  return (
    <div className="gn-docs">
      <section className="gn-docs__block" aria-labelledby="docs-file">
        <h3 id="docs-file" className="gn-over">{t('docs.fileHeading')}</h3>
        <TextField path="meta.title" label={t('doc.name')} maxLength={200} help={t('doc.nameHint')} />
        <div className="gn-cluster">
          <Button variant="secondary" icon="export" onClick={save} data-testid="save-file">{t('docs.save')}</Button>
          <Button variant="secondary" icon="doc" onClick={() => fileRef.current?.click()}>{t('docs.open')}</Button>
          <Button variant="secondary" icon="check" onClick={() => commit(keep(kept, doc, title, Date.now()), t('doc.kept', { name: title }))} data-testid="keep-doc">{t('doc.keep')}</Button>
          <input ref={fileRef} type="file" accept=".json,application/json,.adlucem.json,.gnomon.json" className="sr-only" tabIndex={-1} aria-label={t('docs.openInput')} data-testid="open-input" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {openErrors ? <ErrorList errors={openErrors} titleKey="docs.openFailed" /> : null}
        {problem ? <Callout kind="error">{problem}</Callout> : null}
      </section>
      <section className="gn-docs__block" aria-labelledby="docs-kept">
        <h3 id="docs-kept" className="gn-over">{t('doc.libraryHeading')}</h3>
        {kept.length === 0 ? (
          <div className="gn-empty gn-card" data-testid="kept-empty">
            <Icon name="doc" />
            <p className="gn-h">{t('doc.empty')}</p>
            <p className="gn-hint">{t('doc.emptyHint')}</p>
          </div>
        ) : (
          <>
            <p className="gn-hint">{t('doc.libraryHint')}</p>
            <ul className="gn-kept-list" data-testid="kept-list">
              {kept.map((k) => (
                <KeptRow
                  key={k.id}
                  item={k}
                  onOpen={() => openKept(k)}
                  onRename={(name) => commit(rename(kept, k.id, name), '')}
                  onDuplicate={() => commit(duplicate(kept, k.id, t('doc.copyOf', { name: k.name }), Date.now()), '')}
                  onDelete={() => commit(remove(kept, k.id), t('doc.deleted', { name: k.name }))}
                />
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="gn-docs__block" aria-labelledby="docs-share">
        <h3 id="docs-share" className="gn-over">{t('docs.shareHeading')}</h3>
        {share ? (
          <>
            <Field id="share-url" label={t('docs.shareUrl')}>
              <input id="share-url" type="text" className="gn-input gn-mono" readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} data-testid="share-url" />
            </Field>
            <div className="gn-cluster">
              <Button variant="secondary" icon="copy" onClick={() => void copy()} data-testid="copy-link">{copied ? t('docs.copied') : t('docs.copyLink')}</Button>
            </div>
            <p className="gn-hint" data-testid="share-size">{t('docs.shareSize', { chars: share.chars, limit: MAX_SHARE_CHARS, json: share.jsonBytes })}</p>
            {share.tooLong ? <Callout kind="error">{t('docs.shareTooLong')}</Callout> : null}
          </>
        ) : (
          <Callout kind="error">{t('docs.shareFailed')}</Callout>
        )}
      </section>
      <section className="gn-docs__block" aria-labelledby="docs-new">
        <h3 id="docs-new" className="gn-over">{t('docs.new')}</h3>
        <Field id="new-preset" label={t('docs.newPreset')} hint={t('docs.newHelp')}>
          <SelectInput id="new-preset" value={preset} onChange={(e) => setPreset(e.target.value as PresetId)}>
            {PRESET_IDS.map((p) => (
              <option key={p} value={p}>{PRESET_LABELS[p][lang]}</option>
            ))}
          </SelectInput>
        </Field>
        <div className="gn-cluster">
          <Button variant="secondary" icon="plus" onClick={createNew} data-testid="new-from-preset">{t('docs.newCreate')}</Button>
        </div>
      </section>
      <section className="gn-docs__block" aria-labelledby="docs-gallery">
        <h3 id="docs-gallery" className="gn-over">{t('docs.gallery')}</h3>
        <ul className="gn-gallery" data-testid="gallery">
          {gallery.map((g) => (
            <li key={g.id} className="gn-card">
              <h4 className="gn-h">{g.title[lang]}</h4>
              <p className="gn-hint">{g.description[lang]}</p>
              <Button sm variant="secondary" data-testid={`gallery-${g.id}`} onClick={() => { store.loadDocument(g.document); onDone?.(); }} aria-label={t('docs.openExample', { title: g.title[lang] })}>
                {t('docs.openExampleShort')}
              </Button>
            </li>
          ))}
        </ul>
      </section>
      <p className="sr-only" role="status" aria-live="polite">{message}</p>
      {message ? <Callout kind="ok">{message}</Callout> : null}
    </div>
  );
}
