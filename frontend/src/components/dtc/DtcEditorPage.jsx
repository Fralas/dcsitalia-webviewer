import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Download, FolderOpen, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { AIRCRAFT, AIRCRAFT_IDS, createCartridge } from '@shared/dtc';
import { useUser } from '../../contexts/UserContext';
import {
  cartridgeDownloadUrl,
  copyCartridge,
  deleteCartridge,
  getCartridge,
  listCartridges,
  loadDtcDefaults,
  readDtcFile,
  shareCartridge,
} from '../../services/dtcApi';
import DtcEditor from './DtcEditor';
import { texts } from './dtcUi';
import './DtcEditorPage.css';

function formatDate(value, language) {
  if (!value) return '';
  try {
    return new Date(value).toLocaleString(language === 'it' ? 'it-IT' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return String(value);
  }
}

function NewCartridgeForm({ text, onCreate, onCancel, busy }) {
  const [aircraftId, setAircraftId] = useState(AIRCRAFT_IDS[0]);
  const [name, setName] = useState('');
  return (
    <form
      className="dtc-new"
      onSubmit={(e) => {
        e.preventDefault();
        onCreate(aircraftId, name.trim());
      }}
    >
      <label className="dtc-field">
        <span className="dtc-field__label">{text.aircraft}</span>
        <select className="dtc-input" value={aircraftId} onChange={(e) => setAircraftId(e.target.value)}>
          {AIRCRAFT_IDS.map((id) => <option key={id} value={id}>{AIRCRAFT[id].label}</option>)}
        </select>
      </label>
      <label className="dtc-field">
        <span className="dtc-field__label">{text.name}</span>
        <input
          className="dtc-input"
          value={name}
          maxLength={64}
          placeholder={`${AIRCRAFT[aircraftId].dcsType} DTC`}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="dtc-new__actions">
        <button type="button" className="dtc-btn dtc-btn--ghost" onClick={onCancel}>{text.cancel}</button>
        <button type="submit" className="dtc-btn dtc-btn--primary" disabled={busy}>{text.create}</button>
      </div>
    </form>
  );
}

function CartridgeRow({ item, text, language, squadrons, onOpen, onCopy, onDelete, onShare }) {
  return (
    <li className="dtc-card">
      <button type="button" className="dtc-card__main" onClick={() => onOpen(item)}>
        <span className="dtc-badge">{item.aircraftLabel}</span>
        <span className="dtc-card__name">{item.name}</span>
        <span className="dtc-card__meta">
          {item.isOwner ? '' : `${text.owner}: ${item.owner?.name || '?'} · `}
          {text.updated} {formatDate(item.updatedAt, language)}
        </span>
      </button>
      <div className="dtc-card__actions">
        {item.isOwner && squadrons.length > 0 && (
          <select
            className="dtc-input dtc-card__share"
            value={item.sharedSquadronId || ''}
            title={text.share}
            onChange={(e) => onShare(item, e.target.value || null)}
          >
            <option value="">{text.notShared}</option>
            {squadrons.map((s) => <option key={s.id} value={s.id}>{text.share} {s.name}</option>)}
          </select>
        )}
        <button type="button" className="dtc-icon-btn" title={text.open} onClick={() => onOpen(item)}><FolderOpen size={15} /></button>
        <a className="dtc-icon-btn" title={text.download} href={cartridgeDownloadUrl(item.id)}><Download size={15} /></a>
        {!item.isOwner && (
          <button type="button" className="dtc-icon-btn" title={text.copy} onClick={() => onCopy(item)}><Copy size={15} /></button>
        )}
        {item.isOwner && (
          <button type="button" className="dtc-icon-btn dtc-icon-btn--danger" title={text.delete} onClick={() => onDelete(item)}><Trash2 size={15} /></button>
        )}
      </div>
    </li>
  );
}

export default function DtcEditorPage({ language }) {
  const text = texts(language);
  const { user, loading: userLoading } = useUser();
  const [library, setLibrary] = useState(null);
  const [editing, setEditing] = useState(null); // { aircraftId, cartridge, record?, dirty? }
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setLibrary(null);
      return;
    }
    try {
      setLibrary(await listCartridges());
    } catch (e) {
      setError(e?.message || String(e));
    }
  }, [user?.id]);

  useEffect(() => {
    if (!userLoading) refresh();
  }, [userLoading, refresh]);

  const guard = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  };

  const createNew = (aircraftId, name) => guard(async () => {
    const defaults = await loadDtcDefaults(aircraftId);
    const cartridge = createCartridge(aircraftId, defaults, { name: name || undefined });
    setShowNew(false);
    setEditing({ aircraftId, cartridge, record: null, dirty: true });
  });

  const importFile = (file) => guard(async () => {
    const { aircraftId, cartridge } = await readDtcFile(file);
    setEditing({ aircraftId, cartridge, record: null, dirty: true });
  });

  const open = (item) => guard(async () => {
    const record = await getCartridge(item.id);
    setEditing({ aircraftId: record.aircraft, cartridge: record.cartridge, record, dirty: false });
  });

  const copy = (item) => guard(async () => {
    await copyCartridge(item.id);
    await refresh();
  });

  const remove = (item) => {
    if (!window.confirm(`${text.confirmDelete}\n\n${item.name}`)) return;
    guard(async () => {
      await deleteCartridge(item.id);
      await refresh();
    });
  };

  const share = (item, squadronId) => guard(async () => {
    await shareCartridge(item.id, squadronId);
    await refresh();
  });

  if (editing) {
    return (
      <div className="dtc-page">
        <DtcEditor
          key={editing.record?.id || `${editing.aircraftId}-${editing.cartridge.name}`}
          initial={editing}
          language={language}
          text={text}
          user={user}
          onBack={() => {
            setEditing(null);
            refresh();
          }}
          onSaved={() => refresh()}
        />
      </div>
    );
  }

  const squadrons = library?.squadrons || [];
  return (
    <div className="dtc-page dtc-page--library">
      <div className="dtc-library">
        <header className="dtc-library__head">
          <div>
            <h1 className="dtc-library__title">{text.title}</h1>
            <p className="dtc-hint">{text.subtitle}</p>
          </div>
          <div className="dtc-library__actions">
            <button type="button" className="dtc-btn" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload size={15} /> {text.importFile}
            </button>
            <button type="button" className="dtc-btn dtc-btn--primary" onClick={() => setShowNew((v) => !v)} disabled={busy}>
              <Plus size={15} /> {text.newCartridge}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".dtc,application/json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) importFile(file);
              }}
            />
          </div>
        </header>

        {showNew && <NewCartridgeForm text={text} busy={busy} onCreate={createNew} onCancel={() => setShowNew(false)} />}
        {error && <div className="dtc-banner dtc-banner--error">{error}</div>}
        {busy && <p className="dtc-hint"><Loader2 size={14} className="dtc-spin" /> {text.loading}</p>}

        {!user?.id && !userLoading && <div className="dtc-banner">{text.loginToSave}</div>}

        {user?.id && (
          <>
            <h2 className="dtc-library__section">{text.myCartridges}</h2>
            {!library ? (
              <p className="dtc-hint">{text.loading}</p>
            ) : library.own.length === 0 ? (
              <p className="dtc-hint">{text.noCartridges}</p>
            ) : (
              <ul className="dtc-cards">
                {library.own.map((item) => (
                  <CartridgeRow key={item.id} item={item} text={text} language={language} squadrons={squadrons} onOpen={open} onCopy={copy} onDelete={remove} onShare={share} />
                ))}
              </ul>
            )}
            {library?.limits?.maxCartridges ? (
              <p className="dtc-hint">{library.own.length}/{library.limits.maxCartridges}</p>
            ) : null}

            <h2 className="dtc-library__section">{text.sharedWithMe}</h2>
            {library && library.shared.length === 0 ? (
              <p className="dtc-hint">{text.noShared}</p>
            ) : (
              <ul className="dtc-cards">
                {(library?.shared || []).map((item) => (
                  <CartridgeRow key={item.id} item={item} text={text} language={language} squadrons={squadrons} onOpen={open} onCopy={copy} onDelete={remove} onShare={share} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
