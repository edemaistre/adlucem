import { useEffect, useState } from 'react';
import { PRESET_IDS, PRESET_LABELS, serializeDocument, type PresetId } from '@adlucem/document';
import { Button } from '../components/Button.tsx';
import { Callout } from '../components/Callout.tsx';
import { DialTypeArt } from '../components/DialTypeArt.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { TextField } from '../components/fields.tsx';
import { useLocale, useT } from '../i18n/index.ts';
import { docLang } from '../i18n/docLang.ts';
import { useDoc, useStore } from '../state/hooks.tsx';
import { slugify } from '../state/parsers.ts';
import { createLocalStorageAdapter, eraseOwnStorage, ownStorageKeys } from '../state/storage.ts';
import { keep, readLibrary, remove, useKeptDocs, writeLibrary } from './documentLibrary.ts';
import { byteSize, downloadFile } from './download.ts';

const storage = createLocalStorageAdapter();

/** Start a new dial: says what happens to the current one (autosaved, kept on request, Undo brings it back) before replacing it. */
export function NewDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const [problem, setProblem] = useState('');
  const [preset, setPreset] = useState<PresetId>('horizontal');
  const lang = docLang(useLocale());
  const title = doc.meta.title.trim() || t('shell.untitled');

  const start = (): void => {
    store.startNewDial(preset);
    setProblem('');
    onClose();
  };
  const keepThenStart = (): void => {
    if (!writeLibrary(storage, keep(readLibrary(storage), doc, title, Date.now()))) {
      setProblem(t('doc.fullStorage'));
      return;
    }
    start();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title={t('new.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('doc.cancel')}</Button>
          <Button variant="secondary" onClick={start} data-testid="new-start">{t('new.startOnly')}</Button>
          <Button variant="primary" onClick={keepThenStart} data-testid="new-keep-start">{t('new.keepAndStart')}</Button>
        </>
      }
    >
      <div className="gn-docs">
        <p className="gn-body">{t('new.body', { name: title })}</p>
        <div className="gn-typegrid" role="radiogroup" aria-label={t('docs.newPreset')}>
          {PRESET_IDS.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={preset === p} className="gn-typecard" onClick={() => setPreset(p)} data-testid={`new-type-${p}`}>
              <DialTypeArt preset={p} />
              <span className="gn-typecard__label">{PRESET_LABELS[p][lang]}</span>
            </button>
          ))}
        </div>
        <p className="gn-hint">{t('new.undoHint')}</p>
        {problem ? <Callout kind="error">{problem}</Callout> : null}
      </div>
    </Dialog>
  );
}

/** Erase every piece of data the application keeps in this browser, after an offer to download a backup file. */
export function EraseDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const [saved, setSaved] = useState('');
  const kept = open ? readLibrary(storage).length : 0;
  const keys = open ? ownStorageKeys().length : 0;

  const backup = (): void => {
    const text = serializeDocument(doc, { pretty: true });
    const name = `${slugify(doc.meta.title)}.adlucem.json`;
    downloadFile(name, text, 'application/json');
    setSaved(t('docs.saved', { name, size: byteSize(text.length) }));
  };
  const erase = (): void => {
    store.stopAutosave();
    eraseOwnStorage();
    // Back to the bare address: a share link in the address would bring a dial back.
    location.replace(`${location.origin}${location.pathname}`);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('erase.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('doc.cancel')}</Button>
          <Button variant="danger" onClick={erase} data-testid="erase-confirm">{t('erase.confirm')}</Button>
        </>
      }
    >
      <div className="gn-docs">
        <p className="gn-body">{t('erase.body')}</p>
        <ul className="gn-hint">
          <li>{t('erase.itemDial')}</li>
          <li>{t('erase.itemKept', { count: kept })}</li>
          <li>{t('erase.itemPrefs')}</li>
        </ul>
        <p className="gn-hint">{t('erase.scope', { count: keys })}</p>
        <div className="gn-cluster">
          <Button variant="secondary" icon="export" onClick={backup} data-testid="erase-backup">{t('erase.backup')}</Button>
        </div>
        {saved ? <Callout kind="ok">{saved}</Callout> : null}
      </div>
    </Dialog>
  );
}

/** Delete a dial: the one on screen (a blank dial replaces it, Undo brings it back) or any dial kept in this browser. */
export function DeleteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const kept = useKeptDocs(storage);
  const [asking, setAsking] = useState<string | null>(null);
  const title = doc.meta.title.trim() || t('shell.untitled');

  const row = (id: string, name: string, note: string | null, onDelete: () => void) => (
    <li key={id} className="gn-kept">
      <div className="gn-kept__text">
        <span className="gn-kept__name">{name}</span>
        {note ? <span className="gn-hint">{note}</span> : null}
      </div>
      <div className="gn-kept__actions">
        {asking === id ? (
          <>
            <Button sm variant="danger" autoFocus onClick={() => { onDelete(); setAsking(null); }} data-testid={`delete-yes-${id}`}>{t('doc.deleteYes')}</Button>
            <Button sm onClick={() => setAsking(null)}>{t('doc.cancel')}</Button>
          </>
        ) : (
          <Button sm variant="secondary" icon="close" onClick={() => setAsking(id)} aria-label={t('doc.deleteNamed', { name })} data-testid={`delete-${id}`}>{t('doc.delete')}</Button>
        )}
      </div>
    </li>
  );

  return (
    <Dialog open={open} onClose={() => { setAsking(null); onClose(); }} title={t('delete.title')} footer={<Button onClick={onClose}>{t('delete.done')}</Button>}>
      <div className="gn-docs">
        <p className="gn-hint">{t('delete.body')}</p>
        <ul className="gn-kept-list">
          {row('current', title, t('delete.currentNote'), () => store.startNewDial())}
          {kept.map((k) => row(k.id, k.name, null, () => writeLibrary(storage, remove(readLibrary(storage), k.id))))}
        </ul>
      </div>
    </Dialog>
  );
}

/** Rename the dial on screen. The name is the title printed with the dial and used for file names. */
export function RenameDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  // The name field gets focus (and its text is selected) when the dialog opens, so typing replaces the name.
  useEffect(() => {
    if (!open) return undefined;
    const id = setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>('dialog[open] [data-path="meta.title"]');
      el?.focus();
      el?.select();
    }, 30);
    return () => clearTimeout(id);
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={t('rename.title')} footer={<Button variant="primary" onClick={onClose} data-testid="rename-done">{t('rename.done')}</Button>}>
      <form className="gn-docs" onSubmit={(e) => { e.preventDefault(); onClose(); }}>
        <TextField path="meta.title" label={t('doc.name')} maxLength={200} help={t('doc.nameHint')} />
      </form>
    </Dialog>
  );
}
