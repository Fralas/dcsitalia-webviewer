import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

/**
 * Generic editor for every parameter of a cartridge (radios, CMDS, alerts, pages the map does not show).
 * Values keep their JSON type: booleans are checkboxes, numbers number inputs, strings text inputs.
 * Structure (adding / removing table rows) is left to the dedicated tools and to DCS.
 */

const isObject = (v) => v !== null && typeof v === 'object';
const pathLabel = (path) => path.reduce((acc, key) => (typeof key === 'number' ? `${acc}[${key}]` : (acc ? `${acc}.${key}` : String(key))), '');

function ScalarInput({ value, path, onChange, readOnly }) {
  const [draft, setDraft] = useState(value === null || value === undefined ? '' : String(value));
  useEffect(() => {
    setDraft(value === null || value === undefined ? '' : String(value));
  }, [value]);

  if (value === null) return <span className="dtc-tree__null">null</span>;
  if (typeof value === 'boolean') {
    return (
      <input
        type="checkbox"
        checked={value}
        disabled={readOnly}
        onChange={(e) => onChange(path, e.target.checked)}
      />
    );
  }
  const commit = () => {
    if (typeof value === 'number') {
      const n = Number(draft);
      if (draft.trim() === '' || !Number.isFinite(n)) {
        setDraft(String(value));
        return;
      }
      if (n !== value) onChange(path, n);
      return;
    }
    if (draft !== value) onChange(path, draft);
  };
  return (
    <input
      className="dtc-input dtc-tree__input"
      type={typeof value === 'number' ? 'number' : 'text'}
      step="any"
      value={draft}
      disabled={readOnly}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setDraft(String(value));
      }}
    />
  );
}

function Node({ name, value, path, depth, onChange, readOnly }) {
  const [open, setOpen] = useState(depth === 0);
  if (!isObject(value)) {
    return (
      <div className="dtc-tree__row" style={{ paddingLeft: depth * 14 }}>
        <span className="dtc-tree__key" title={pathLabel(path)}>{name}</span>
        <ScalarInput value={value} path={path} onChange={onChange} readOnly={readOnly} />
      </div>
    );
  }
  const entries = Array.isArray(value) ? value.map((v, i) => [i, v]) : Object.entries(value);
  return (
    <div>
      <button
        type="button"
        className="dtc-tree__row dtc-tree__branch"
        style={{ paddingLeft: depth * 14 }}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <span className="dtc-tree__key">{name}</span>
        <span className="dtc-tree__count">{Array.isArray(value) ? `[${value.length}]` : `{${entries.length}}`}</span>
      </button>
      {open && entries.map(([key, child]) => (
        <Node
          key={key}
          name={typeof key === 'number' ? `[${key}]` : key}
          value={child}
          path={[...path, key]}
          depth={depth + 1}
          onChange={onChange}
          readOnly={readOnly}
        />
      ))}
    </div>
  );
}

function collectLeaves(value, path, out, query, limit) {
  if (out.length >= limit) return;
  if (!isObject(value)) {
    if (pathLabel(path).toLowerCase().includes(query)) out.push({ path, value });
    return;
  }
  const entries = Array.isArray(value) ? value.map((v, i) => [i, v]) : Object.entries(value);
  entries.forEach(([key, child]) => collectLeaves(child, [...path, key], out, query, limit));
}

export default function DtcDataTree({ data, onChange, readOnly = false, text }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (q.length < 2) return null;
    const out = [];
    collectLeaves(data, [], out, q, 300);
    return out;
  }, [data, q]);

  return (
    <div className="dtc-tree">
      <div className="dtc-tree__search">
        <input
          className="dtc-input"
          type="search"
          placeholder={text.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="dtc-hint">{text.uploadFlagNote}</p>
      </div>
      <div className="dtc-tree__body">
        {matches
          ? matches.map(({ path, value }) => (
            <div key={pathLabel(path)} className="dtc-tree__row">
              <span className="dtc-tree__key dtc-tree__key--path" title={pathLabel(path)}>{pathLabel(path)}</span>
              <ScalarInput value={value} path={path} onChange={onChange} readOnly={readOnly} />
            </div>
          ))
          : Object.entries(data || {}).map(([key, value]) => (
            <Node key={key} name={key} value={value} path={[key]} depth={0} onChange={onChange} readOnly={readOnly} />
          ))}
      </div>
    </div>
  );
}
