import { useId, useMemo, useState } from 'react';
import { deserializeDocument } from '@adlucem/document';
import { Button } from '../components/Button.tsx';
import { Icon, type IconName } from '../components/icons.tsx';
import { Popover } from '../components/Popover.tsx';
import { useToast } from '../components/Toast.tsx';
import { intlTag, useLocale, useT } from '../i18n/index.ts';
import { useDoc, useExportDialog, useStore } from '../state/hooks.tsx';
import { createLocalStorageAdapter } from '../state/storage.ts';
import { duplicate, keep, readLibrary, remove, rename, useKeptDocs, writeLibrary, type KeptDoc } from './documentLibrary.ts';
import { useShare } from './useShare.ts';

const storage = createLocalStorageAdapter();

function Action({ icon, label, onClick, testId }: { icon: IconName; label: string; onClick: () => void; testId: string }) {
  return (
    <button type="button" className="gn-pop__act" onClick={onClick} data-testid={testId}>
      <Icon name={icon} size={18} />
      <span>{label}</span>
    </button>
  );
}

/** One kept dial: a click opens it; rename, duplicate and delete appear on hover or focus, and the delete asks in the row. */
function DialRow({ item, onOpen, onChange }: { item: KeptDoc; onOpen: () => void; onChange: (next: KeptDoc[], message: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [draft, setDraft] = useState(item.name);
  const fieldId = useId();
  const date = (() => {
    try {
      return new Intl.DateTimeFormat(intlTag(locale), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.savedAt));
    } catch {
      return new Date(item.savedAt).toISOString();
    }
  })();
  const apply = (fn: (l: KeptDoc[]) => KeptDoc[], message: string): void => onChange(fn(readLibrary(storage)), message);

  if (mode === 'rename') {
    const ok = draft.trim() !== '';
    const commit = (): void => {
      if (!ok) return;
      apply((l) => rename(l, item.id, draft.trim()), t('doc.renamed', { name: draft.trim() }));
      setMode('view');
    };
    return (
      <li className="gn-dialrow gn-dialrow--edit">
        <label htmlFor={fieldId} className="gn-sr-only">{t('doc.renameField')}</label>
        <input id={fieldId} className="gn-input" value={draft} maxLength={200} autoFocus onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') { e.stopPropagation(); setDraft(item.name); setMode('view'); } }} />
        <Button sm variant="secondary" disabled={!ok} onClick={commit}>{t('doc.renameSave')}</Button>
      </li>
    );
  }
  if (mode === 'delete') {
    return (
      <li className="gn-dialrow gn-dialrow--edit">
        <span className="gn-dialrow__ask" role="alert">{t('dial.deleteAsk', { name: item.name })}</span>
        <Button sm variant="danger" autoFocus onClick={() => apply((l) => remove(l, item.id), t('doc.deleted', { name: item.name }))} data-testid={`dial-delete-yes-${item.id}`}>{t('doc.deleteYes')}</Button>
        <Button sm onClick={() => setMode('view')}>{t('doc.cancel')}</Button>
      </li>
    );
  }
  return (
    <li className="gn-dialrow">
      <button type="button" className="gn-dialrow__open" onClick={onOpen} aria-label={t('doc.openNamed', { name: item.name })} data-testid={`menu-kept-${item.id}`}>
        <Icon name="doc" size={16} />
        <span className="gn-dialrow__text">
          <span className="gn-dialrow__name">{item.name}</span>
          <span className="gn-dialrow__date">{date}</span>
        </span>
      </button>
      <span className="gn-dialrow__tools">
        <Button sm iconOnly icon="doc" onClick={() => { setDraft(item.name); setMode('rename'); }} aria-label={t('doc.renameNamed', { name: item.name })} title={t('doc.rename')} />
        <Button sm iconOnly icon="copy" onClick={() => apply((l) => duplicate(l, item.id, t('doc.copyOf', { name: item.name }), Date.now()), t('dial.copied'))} aria-label={t('doc.duplicateNamed', { name: item.name })} title={t('doc.duplicate')} />
        <Button sm iconOnly icon="close" onClick={() => setMode('delete')} aria-label={t('doc.deleteNamed', { name: item.name })} title={t('doc.delete')} />
      </span>
    </li>
  );
}

/**
 * The dial menu under the document name. Top: the dial on screen (name, place, autosave state) with its four actions. Then "My dials",
 * the copies kept in this browser. At the bottom: New dial, files, and the one destructive action, apart from the rest.
 */
export function DialMenu() {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const toast = useToast();
  const exportDialog = useExportDialog();
  const share = useShare();
  const kept = useKeptDocs(storage);
  const [query, setQuery] = useState('');
  const searchId = useId();
  const title = doc.meta.title.trim() || t('shell.untitled');
  const placeName = (doc.place.name ?? '').trim();

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? kept.filter((k) => k.name.toLowerCase().includes(q)) : kept;
  }, [kept, query]);

  const commit = (next: KeptDoc[], message: string): void => {
    toast(writeLibrary(storage, next) ? message : t('doc.fullStorage'));
  };
  const duplicateCurrent = (): void => {
    const list = readLibrary(storage);
    const base = t('doc.copyOf', { name: title });
    let name = base;
    for (let n = 2; list.some((k) => k.name === name); n += 1) name = `${base} ${n}`;
    commit(keep(list, doc, name, Date.now()), t('dial.copied'));
  };
  const openKept = (k: KeptDoc, close: () => void): void => {
    const res = deserializeDocument(k.json);
    close();
    if (res.ok) {
      store.loadDocument(res.document);
      toast(t('dial.opened', { name: k.name }));
    } else toast(t('docs.openFailed'));
  };

  return (
    <Popover label={t('shell.menu')} testId="document-menu" triggerClassName="gn-btn gn-topbar__doc" align="start" panelClassName="gn-dialpop"
      trigger={
        <>
          <span className="gn-topbar__docname">{title}</span>
          {placeName ? <span className="gn-topbar__docplace">{placeName}</span> : null}
          <Icon name="chev" size={16} />
        </>
      }
    >
      {(close) => (
        <>
          <section className="gn-pop__sec" aria-label={t('doc.current')}>
            <p className="gn-pop__eyebrow">{t('doc.current')}</p>
            <p className="gn-pop__title" data-testid="menu-current">{title}</p>
            <p className="gn-pop__sub">
              <Icon name="check" size={14} />
              {placeName ? `${placeName} · ` : ''}
              {t('dial.autosaved')}
            </p>
            <div className="gn-pop__acts">
              <Action icon="doc" label={t('doc.rename')} testId="menu-rename" onClick={() => { close(); store.setUi({ dialog: 'rename' }); }} />
              <Action icon="copy" label={t('doc.duplicate')} testId="menu-duplicate" onClick={() => { close(); duplicateCurrent(); }} />
              <Action icon="export" label={t('shell.export')} testId="menu-export" onClick={() => { close(); exportDialog.setOpen(true); }} />
              <Action icon="share" label={t('shell.share')} testId="menu-share" onClick={() => { close(); share(); }} />
            </div>
          </section>

          <section className="gn-pop__sec gn-pop__sec--list" aria-label={t('dial.mine')}>
            <div className="gn-pop__row">
              <p className="gn-pop__eyebrow">{t('dial.mine')}{kept.length ? <span className="gn-pop__count">{kept.length}</span> : null}</p>
            </div>
            {kept.length > 5 ? (
              <>
                <label htmlFor={searchId} className="gn-sr-only">{t('dial.search')}</label>
                <input id={searchId} className="gn-input gn-pop__search" type="search" placeholder={t('dial.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
              </>
            ) : null}
            {kept.length === 0 ? (
              <p className="gn-pop__empty">{t('dial.mineEmpty')}</p>
            ) : shown.length === 0 ? (
              <p className="gn-pop__empty">{t('dial.noMatch')}</p>
            ) : (
              <ul className="gn-dials">
                {shown.map((k) => (
                  <DialRow key={k.id} item={k} onOpen={() => openKept(k, close)} onChange={commit} />
                ))}
              </ul>
            )}
          </section>

          <section className="gn-pop__sec gn-pop__sec--foot">
            <button type="button" className="gn-pop__item gn-pop__item--main" onClick={() => { close(); store.setUi({ dialog: 'new' }); }} data-testid="menu-new">
              <Icon name="plus" size={16} />
              {t('menu.newDial')}
            </button>
            <button type="button" className="gn-pop__item" onClick={() => { close(); store.setUi({ dialog: 'documents' }); }} data-testid="open-documents">
              <Icon name="export" size={16} />
              {t('menu.saveDial')}
            </button>
            <button type="button" className="gn-pop__item gn-pop__item--danger" onClick={() => { close(); store.setUi({ dialog: 'delete' }); }} data-testid="menu-delete">
              <Icon name="close" size={16} />
              {t('dial.deleteThis')}
            </button>
          </section>
        </>
      )}
    </Popover>
  );
}
