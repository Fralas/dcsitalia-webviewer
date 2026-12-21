import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, MapPinned, Plus, Save, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  addMapItem,
  addVertex,
  dcsToLatLon,
  describeLayers,
  getAircraft,
  getLayer,
  getTerrain,
  isInsideTheater,
  moveMapItem,
  removeMapItem,
  removeVertex,
  setCartridgeName,
  toFeatureCollection,
  updateMapItem,
} from '@shared/dtc';
import { downloadDtcFile, importCartridge, saveCartridge } from '../../services/dtcApi';
import DtcMap from './DtcMap';
import DtcDataTree from './DtcDataTree';
import { HIDDEN_FIELDS, decorations, drawMode, layerColor, layerFields, refKey } from './dtcUi';

const EMPTY = { type: 'FeatureCollection', features: [] };
const SAME_CLICK_DEG = 1e-7;

function isTyping(target) {
  const tag = String(target?.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
}

function getItem(aircraftId, cartridge, ref) {
  if (!ref) return null;
  try {
    const layer = getLayer(aircraftId, ref.layer);
    const collection = layer.collections(cartridge.data).find((c) => c.key === ref.collection);
    const item = collection?.items[ref.index];
    return item ? { layer, item } : null;
  } catch {
    return null;
  }
}

function setPath(obj, path, value) {
  let node = obj;
  for (let i = 0; i < path.length - 1; i += 1) node = node[path[i]];
  node[path[path.length - 1]] = value;
}

// 5 decimals of a degree is about 1 m.
const fmt = (n, d = 5) => (Number.isFinite(n) ? n.toFixed(d) : '');

export default function DtcEditor({ initial, language, text, user, onBack, onSaved }) {
  const { aircraftId } = initial;
  const aircraft = getAircraft(aircraftId);
  const [cartridge, setCartridge] = useState(initial.cartridge);
  const [record, setRecord] = useState(initial.record || null);
  const [dirty, setDirty] = useState(Boolean(initial.dirty));
  const [nameDraft, setNameDraft] = useState(initial.cartridge.name);
  const [tab, setTab] = useState('map');
  const [selected, setSelected] = useState(null);
  const [tool, setTool] = useState(null); // { layerId, collection, mode, ref?, pending: [] }
  const [cursor, setCursor] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [focus, setFocus] = useState(null);
  const lastClick = useRef(null);
  const lang = language === 'it' ? 0 : 1;

  const layers = useMemo(() => describeLayers(aircraftId, cartridge), [aircraftId, cartridge]);
  // AH-64 missions and F-14 plans: one group at a time, shared by every layer.
  const groups = useMemo(() => {
    const multi = layers.find((l) => l.collections.length > 1);
    return multi ? multi.collections.map((c) => ({ key: c.key, label: c.label })) : [];
  }, [layers]);
  const [group, setGroup] = useState(() => groups[0]?.key || null);
  const collectionFor = useCallback((layer) => {
    if (layer.collections.length > 1 && layer.collections.some((c) => c.key === group)) return group;
    return layer.collections[0]?.key;
  }, [group]);

  const apply = useCallback((next, { keepNotice = false } = {}) => {
    setCartridge(next);
    setDirty(true);
    setError('');
    if (!keepNotice) setNotice('');
  }, []);

  const run = useCallback((fn) => {
    try {
      return fn();
    } catch (e) {
      setError(e?.message || String(e));
      return undefined;
    }
  }, []);

  // ---------------------------------------------------------------- map data
  const features = useMemo(() => {
    const fc = run(() => toFeatureCollection(aircraftId, cartridge)) || EMPTY;
    const byLayer = Object.fromEntries(layers.map((l) => [l.id, l]));
    return {
      type: 'FeatureCollection',
      features: fc.features
        .filter((f) => {
          const layer = byLayer[f.properties.layer];
          return !layer || layer.collections.length < 2 || f.properties.collection === collectionFor(layer);
        })
        .map((f) => ({ ...f, properties: { ...f.properties, color: layerColor(f.properties.layer, f.properties.kind) } })),
    };
  }, [aircraftId, cartridge, layers, collectionFor, run]);
  const deco = useMemo(() => decorations(features), [features]);
  const draft = useMemo(() => {
    if (!tool || !tool.pending.length) return EMPTY;
    const coords = tool.pending.map((p) => [p.lon, p.lat]);
    if (cursor) coords.push([cursor.lon, cursor.lat]);
    const out = tool.pending.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: {} }));
    if (coords.length >= 2) {
      const line = tool.mode === 'rect' && cursor
        ? [coords[0], [coords[1][0], coords[0][1]], coords[1], [coords[0][0], coords[1][1]], coords[0]]
        : coords;
      out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: line }, properties: {} });
    }
    return { type: 'FeatureCollection', features: out };
  }, [tool, cursor]);

  // ---------------------------------------------------------------- tools
  const startTool = (layer) => {
    setSelected(null);
    setTool({ layerId: layer.id, collection: collectionFor(layer), mode: drawMode(layer), pending: [], ref: null });
    setNotice('');
    setError('');
  };
  const stopTool = useCallback(() => {
    setTool(null);
    setCursor(null);
  }, []);

  const finishLine = useCallback(() => {
    setTool((t) => {
      if (t?.ref) setSelected({ layer: t.ref.layer, collection: t.ref.collection, index: t.ref.index });
      return null;
    });
    setCursor(null);
  }, []);

  const handleMapClick = (pos) => {
    if (!tool) return;
    if (!isInsideTheater(pos.lat, pos.lon, getTerrain(cartridge))) {
      setError(text.outside);
      return;
    }
    const prev = lastClick.current;
    lastClick.current = pos;
    if (prev && Math.abs(prev.lat - pos.lat) < SAME_CLICK_DEG && Math.abs(prev.lon - pos.lon) < SAME_CLICK_DEG) return;
    const where = { layer: tool.layerId, collection: tool.collection };

    if (tool.mode === 'point') {
      const res = run(() => addMapItem(aircraftId, cartridge, where, pos));
      if (!res) return;
      apply(res.cartridge);
      setSelected({ ...where, index: res.index });
      return;
    }

    if (tool.mode === 'rect') {
      if (!tool.pending.length) {
        setTool({ ...tool, pending: [pos] });
        return;
      }
      const res = run(() => addMapItem(aircraftId, cartridge, where, tool.pending[0], { corner: pos }));
      stopTool();
      if (!res) return;
      apply(res.cartridge);
      setSelected({ ...where, index: res.index });
      return;
    }

    // Line: the object is created at the second click, then each click adds a vertex.
    if (!tool.ref) {
      if (!tool.pending.length) {
        setTool({ ...tool, pending: [pos] });
        return;
      }
      const res = run(() => addMapItem(aircraftId, cartridge, where, tool.pending[0], { corner: pos }));
      if (!res) {
        stopTool();
        return;
      }
      let next = res.cartridge;
      const ref = { ...where, index: res.index };
      const created = getItem(aircraftId, next, ref);
      if (created && created.layer.vertices(created.item).length < 2) {
        const added = run(() => addVertex(aircraftId, next, ref, pos));
        if (added) next = added.cartridge;
      }
      apply(next);
      setSelected(ref);
      setTool({ ...tool, ref, pending: [pos] });
      return;
    }
    const added = run(() => addVertex(aircraftId, cartridge, tool.ref, pos));
    if (!added) {
      finishLine();
      return;
    }
    apply(added.cartridge);
    setTool({ ...tool, pending: [pos] });
  };

  // ---------------------------------------------------------------- edits
  const handleDragEnd = (ref, pos) => {
    if (!isInsideTheater(pos.lat, pos.lon, getTerrain(cartridge))) {
      setError(text.outside);
      return;
    }
    const next = run(() => moveMapItem(aircraftId, cartridge, ref, pos));
    if (next) apply(next);
  };

  const selectedInfo = useMemo(() => getItem(aircraftId, cartridge, selected), [aircraftId, cartridge, selected]);

  const updateFields = (fields) => {
    if (!selected) return;
    const next = run(() => updateMapItem(aircraftId, cartridge, selected, fields));
    if (!next) return;
    apply(next);
    // Sorted layers (F/A-18 waypoints) may move the item: follow it by identity.
    const info = getItem(aircraftId, next, selected);
    if (!info) setSelected(null);
  };

  const removeSelected = useCallback(() => {
    if (!selected) return;
    const next = run(() => removeMapItem(aircraftId, cartridge, selected));
    if (next) {
      apply(next);
      setSelected(null);
    }
  }, [aircraftId, cartridge, selected, apply, run]);

  const removeVertexAt = (vertex) => {
    const next = run(() => removeVertex(aircraftId, cartridge, { ...selected, vertex }));
    if (!next) return;
    apply(next);
    if (!getItem(aircraftId, next, selected)) setSelected(null);
  };

  const moveTo = (ref, lat, lon) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (!isInsideTheater(lat, lon, getTerrain(cartridge))) {
      setError(text.outside);
      return;
    }
    const next = run(() => moveMapItem(aircraftId, cartridge, ref, { lat, lon }));
    if (next) apply(next);
  };

  const continueLine = () => {
    const layer = layers.find((l) => l.id === selected.layer);
    setTool({ layerId: selected.layer, collection: selected.collection, mode: drawMode(layer), pending: [], ref: { ...selected } });
  };

  const handleDataChange = (path, value) => {
    const next = structuredClone(cartridge);
    setPath(next.data, path, value);
    apply(next);
  };

  const commitName = () => {
    if (nameDraft === cartridge.name) return;
    const next = run(() => setCartridgeName(cartridge, nameDraft));
    if (next) apply(next);
    else setNameDraft(cartridge.name);
  };

  // ---------------------------------------------------------------- save
  const canSaveInPlace = Boolean(record?.isOwner);
  const save = async () => {
    if (!user?.id || saving) return;
    setSaving(true);
    setError('');
    try {
      const saved = canSaveInPlace
        ? await saveCartridge(record.id, { version: record.version, cartridge })
        : await importCartridge(cartridge);
      setRecord(saved);
      setCartridge(saved.cartridge);
      setNameDraft(saved.cartridge.name);
      setDirty(false);
      setNotice(text.saved);
      onSaved?.(saved);
    } catch (e) {
      setError(e?.status === 409 && e?.code === 'DTC_CONFLICT' ? text.conflict : (e?.message || String(e)));
    } finally {
      setSaving(false);
    }
  };

  // ---------------------------------------------------------------- keyboard / leave
  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e.target)) return;
      if (e.key === 'Escape') {
        if (tool?.ref) finishLine();
        else if (tool) stopTool();
        else setSelected(null);
      } else if (e.key === 'Enter' && tool?.mode === 'line') {
        finishLine();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !tool) {
        e.preventDefault();
        removeSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const leave = () => {
    if (dirty && !window.confirm(text.confirmLeave)) return;
    onBack();
  };

  // ---------------------------------------------------------------- render
  const terrain = getTerrain(cartridge);
  const toolLayer = tool && layers.find((l) => l.id === tool.layerId);

  return (
    <div className="dtc-editor">
      <div className="dtc-toolbar">
        <div className="dtc-toolbar__group">
          <button type="button" className="dtc-btn dtc-btn--ghost" onClick={leave}>
            <ArrowLeft size={15} /> {text.back}
          </button>
          <span className="dtc-badge">{aircraft.label}</span>
          <input
            className="dtc-input dtc-toolbar__name"
            value={nameDraft}
            maxLength={64}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            aria-label={text.name}
          />
          {groups.length > 0 && (
            <select className="dtc-input dtc-toolbar__group-select" value={group || ''} onChange={(e) => { setGroup(e.target.value); setSelected(null); stopTool(); }}>
              {groups.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
            </select>
          )}
        </div>
        <div className="dtc-toolbar__group">
          <div className="dtc-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'map'} className={`dtc-tab${tab === 'map' ? ' is-active' : ''}`} onClick={() => setTab('map')}>
              <MapPinned size={14} /> {text.layers}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'data'} className={`dtc-tab${tab === 'data' ? ' is-active' : ''}`} onClick={() => { setTab('data'); stopTool(); }}>
              <SlidersHorizontal size={14} /> {text.data}
            </button>
          </div>
        </div>
        <div className="dtc-toolbar__group">
          <span className={`dtc-status${dirty ? ' is-dirty' : ''}`}>{dirty ? text.unsaved : (notice || '')}</span>
          <button type="button" className="dtc-btn" onClick={() => downloadDtcFile(cartridge)} title={`${cartridge.name}.dtc`}>
            <Download size={15} /> {text.download}
          </button>
          <button
            type="button"
            className="dtc-btn dtc-btn--primary"
            onClick={save}
            disabled={!user?.id || saving || (canSaveInPlace && !dirty)}
            title={user?.id ? 'Ctrl+S' : text.loginToSave}
          >
            <Save size={15} /> {canSaveInPlace ? text.save : text.saveAsNew}
          </button>
        </div>
      </div>

      {record && !record.isOwner && <div className="dtc-banner">{text.readOnly}</div>}
      {error && (
        <div className="dtc-banner dtc-banner--error">
          {error}
          <button type="button" className="dtc-icon-btn" onClick={() => setError('')} aria-label="Close"><X size={14} /></button>
        </div>
      )}

      {tab === 'data' ? (
        <div className="dtc-data">
          <DtcDataTree data={cartridge.data} onChange={handleDataChange} text={text} />
        </div>
      ) : (
        <div className="dtc-workspace">
          <aside className="dtc-side">
            {layers.map((layer) => {
              const key = collectionFor(layer);
              const info = layer.collections.find((c) => c.key === key);
              const count = info?.count || 0;
              const full = layer.maxItems && count >= layer.maxItems;
              const live = getLayer(aircraftId, layer.id).collections(cartridge.data).find((c) => c.key === key);
              const active = tool?.layerId === layer.id;
              return (
                <section key={layer.id} className={`dtc-layer${active ? ' is-active' : ''}`}>
                  <header className="dtc-layer__head">
                    <span className="dtc-layer__swatch" style={{ background: layerColor(layer.id, layer.kind) }} />
                    <span className="dtc-layer__label">{layer.label}</span>
                    <span className="dtc-layer__count">{count}{layer.maxItems ? `/${layer.maxItems}` : ''}</span>
                    <button
                      type="button"
                      className="dtc-icon-btn"
                      disabled={Boolean(full)}
                      title={full ? text.full : text.add}
                      onClick={() => (active ? stopTool() : startTool(layer))}
                    >
                      {active ? <X size={14} /> : <Plus size={14} />}
                    </button>
                  </header>
                  <ul className="dtc-layer__items">
                    {(live?.items || []).map((item, index) => {
                      if (!item) return null;
                      const ref = { layer: layer.id, collection: key, index };
                      const isSel = refKey(ref) === refKey(selected);
                      const l = getLayer(aircraftId, layer.id);
                      const label = l.itemLabel ? l.itemLabel(item, index) : String(index + 1);
                      return (
                        <li key={index}>
                          <button
                            type="button"
                            className={`dtc-layer__item${isSel ? ' is-selected' : ''}`}
                            onClick={() => {
                              stopTool();
                              setSelected(ref);
                              const f = features.features.find((x) => refKey({ layer: x.properties.layer, collection: x.properties.collection, index: x.properties.index }) === refKey(ref));
                              if (f) setFocus({ coordinates: f.geometry.type === 'Point' ? f.geometry.coordinates : f.geometry.type === 'Polygon' ? f.geometry.coordinates[0][0] : f.geometry.coordinates[0], at: Date.now() });
                            }}
                          >
                            {label}
                            {item.note ? <span className="dtc-layer__note">{item.note}</span> : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </aside>

          <div className="dtc-map-wrap">
            <DtcMap
              features={features}
              decorations={deco}
              draft={draft}
              selectedKey={refKey(selected)}
              drawing={Boolean(tool)}
              focus={focus}
              onSelect={(ref) => { if (!tool) setSelected(ref ? { layer: ref.layer, collection: ref.collection, index: ref.index } : null); }}
              onMapClick={handleMapClick}
              onDoubleClick={() => { if (tool?.mode === 'line') finishLine(); }}
              onDragEnd={handleDragEnd}
              onPointerMove={tool?.pending?.length ? setCursor : undefined}
            />
            {tool && (
              <div className="dtc-map-hint">
                <strong>{toolLayer?.label}</strong>
                <span>{tool.mode === 'point' ? text.addHintPoint : tool.mode === 'rect' ? text.addHintRect : text.addHintLine}</span>
                <button type="button" className="dtc-btn dtc-btn--small" onClick={tool.mode === 'line' ? finishLine : stopTool}>{text.finish}</button>
              </div>
            )}
            <div className="dtc-map-terrain">{terrain}</div>
          </div>

          <aside className="dtc-props">
            {selectedInfo ? (
              <Properties
                key={refKey(selected)}
                aircraftId={aircraftId}
                cartridge={cartridge}
                selected={selected}
                info={selectedInfo}
                lang={lang}
                text={text}
                onFields={updateFields}
                onRemove={removeSelected}
                onRemoveVertex={removeVertexAt}
                onMove={moveTo}
                onContinue={continueLine}
              />
            ) : (
              <p className="dtc-hint">{text.selectHint}</p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

// -------------------------------------------------------------------- properties

function FieldInput({ field, value, item, lang, onFields }) {
  const scale = field.scale || 1;
  // Display rounded (NM conversions); the stored value only changes when the user edits it.
  const shown = field.type === 'number' && Number.isFinite(Number(value)) ? Math.round((Number(value) / scale) * 1000) / 1000 : value;
  const [draft, setDraft] = useState(shown ?? '');
  useEffect(() => setDraft(shown ?? ''), [shown]);
  const set = (v) => onFields(field.apply ? field.apply(v, item) : { [field.key]: v });

  if (field.type === 'bool') {
    return <input type="checkbox" checked={Boolean(value)} onChange={(e) => set(e.target.checked)} />;
  }
  if (field.type === 'select') {
    return (
      <select className="dtc-input" value={value ?? ''} onChange={(e) => {
        const opt = field.options.find((o) => String(o.value) === e.target.value);
        set(opt ? opt.value : e.target.value);
      }}
      >
        {!field.options.some((o) => String(o.value) === String(value)) && <option value={value ?? ''}>{String(value ?? '')}</option>}
        {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  const commit = () => {
    if (field.type === 'number') {
      const n = Number(draft);
      if (String(draft).trim() === '' || !Number.isFinite(n)) {
        setDraft(shown ?? '');
        return;
      }
      if (n === shown) return;
      set(Math.round(n * scale * 1e6) / 1e6);
      return;
    }
    const s = field.max ? String(draft).slice(0, field.max) : String(draft);
    if (s !== value) set(s);
  };
  return (
    <input
      className="dtc-input"
      type={field.type === 'number' ? 'number' : 'text'}
      step="any"
      maxLength={field.max || undefined}
      value={draft}
      readOnly={field.readOnly}
      aria-label={field.label[lang]}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
}

function CoordInputs({ x, y, terrain, onMove }) {
  const pos = Number.isFinite(x) && Number.isFinite(y) ? dcsToLatLon(x, y, terrain) : null;
  const [lat, setLat] = useState(fmt(pos?.lat));
  const [lon, setLon] = useState(fmt(pos?.lon));
  useEffect(() => {
    setLat(fmt(pos?.lat));
    setLon(fmt(pos?.lon));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x, y]);
  const commit = () => {
    const a = Number(lat);
    const b = Number(lon);
    if (pos && (Math.abs(a - pos.lat) > 5e-6 || Math.abs(b - pos.lon) > 5e-6)) onMove(a, b);
  };
  const props = { className: 'dtc-input dtc-coord', type: 'number', step: 'any', onBlur: commit, onKeyDown: (e) => { if (e.key === 'Enter') e.currentTarget.blur(); } };
  return (
    <div className="dtc-coords">
      <input {...props} value={lat} onChange={(e) => setLat(e.target.value)} aria-label="Lat" title="Lat" />
      <input {...props} value={lon} onChange={(e) => setLon(e.target.value)} aria-label="Lon" title="Lon" />
    </div>
  );
}

function Properties({ aircraftId, cartridge, selected, info, lang, text, onFields, onRemove, onRemoveVertex, onMove, onContinue }) {
  const { layer, item } = info;
  const terrain = getTerrain(cartridge);
  const fields = layerFields(aircraftId, layer.id, selected.collection);
  const known = new Set(fields.map((f) => f.key));
  const others = Object.entries(item).filter(([k, v]) => !known.has(k) && !HIDDEN_FIELDS.has(k) && v !== null && typeof v !== 'object');
  const vertices = layer.vertices ? layer.vertices(item) || [] : null;
  const maxVertices = layer.maxVerticesFor ? layer.maxVerticesFor(item) : layer.maxVertices;
  const label = layer.itemLabel ? layer.itemLabel(item, selected.index) : String(selected.index + 1);

  return (
    <div className="dtc-props__body">
      <p className="dtc-props__kicker">{text.selected}</p>
      <h3 className="dtc-props__title">
        <span className="dtc-layer__swatch" style={{ background: layerColor(layer.id, layer.kind) }} />
        {label}
      </h3>
      <p className="dtc-hint">{layer.label}</p>

      {!vertices && (
        <div className="dtc-field">
          <span className="dtc-field__label">Lat / Lon</span>
          <CoordInputs x={item.x} y={item.y} terrain={terrain} onMove={(a, b) => onMove(selected, a, b)} />
        </div>
      )}

      {fields.filter((f) => f.key in item || f.apply).map((field) => (
        <label key={field.key} className={`dtc-field${field.type === 'bool' ? ' dtc-field--inline' : ''}`}>
          <span className="dtc-field__label">{field.label[lang]}{field.unit ? ` (${field.unit})` : ''}</span>
          <FieldInput field={field} value={item[field.key]} item={item} lang={lang} onFields={onFields} />
        </label>
      ))}

      {vertices && (
        <div className="dtc-vertices">
          <div className="dtc-vertices__head">
            <span className="dtc-field__label">{vertices.length}{maxVertices ? `/${maxVertices}` : ''} pt</span>
            {layer.createVertex && (!maxVertices || vertices.length < maxVertices) && (
              <button type="button" className="dtc-btn dtc-btn--small" onClick={onContinue}><Plus size={13} /> {text.addVertex}</button>
            )}
          </div>
          {vertices.map((v, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={i} className="dtc-vertex">
              <span className="dtc-vertex__n">{i + 1}</span>
              <CoordInputs x={v.x} y={v.y} terrain={terrain} onMove={(a, b) => onMove({ ...selected, vertex: i }, a, b)} />
              {!layer.rectangle && (
                <button type="button" className="dtc-icon-btn" title={text.removeVertex} onClick={() => onRemoveVertex(i)}><X size={13} /></button>
              )}
            </div>
          ))}
        </div>
      )}

      {others.length > 0 && (
        <details className="dtc-others">
          <summary>{text.otherFields} ({others.length})</summary>
          {others.map(([key, value]) => {
            const type = typeof value === 'boolean' ? 'bool' : typeof value === 'number' ? 'number' : 'text';
            return (
              <label key={key} className={`dtc-field${type === 'bool' ? ' dtc-field--inline' : ''}`}>
                <span className="dtc-field__label dtc-field__label--mono">{key}</span>
                <FieldInput field={{ key, type, label: [key, key] }} value={value} item={item} lang={lang} onFields={onFields} />
              </label>
            );
          })}
        </details>
      )}

      <button type="button" className="dtc-btn dtc-btn--danger" onClick={onRemove}>
        <Trash2 size={14} /> {text.removeItem}
      </button>
    </div>
  );
}
