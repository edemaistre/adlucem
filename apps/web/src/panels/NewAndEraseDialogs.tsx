import { useState } from 'react';
import { PRESET_IDS, PRESET_LABELS, serializeDocument, type PresetId } from '@adlucem/document';
import { Button } from '../components/Button.tsx';
import { Callout } from '../components/Callout.tsx';
import { Field, SelectInput } from '../components/controls.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { useLocale, useT } from '../i18n/index.ts';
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
  const lang: 'en' | 'fr' = useLocale() === 'fr' ? 'fr' : 'en';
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
        <Field id="new-dial-preset" label={t('docs.newPreset')}>
          <SelectInput id="new-dial-preset" value={preset} onChange={(e) => setPreset(e.target.value as PresetId)}>
            {PRESET_IDS.map((p) => (
              <option key={p} value={p}>{PRESET_LABELS[p][lang]}</option>
            ))}
          </SelectInput>
        </Field>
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
