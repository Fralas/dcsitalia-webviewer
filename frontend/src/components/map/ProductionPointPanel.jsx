import { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { t } from '../../utils/locale';
import './ProductionPointPanel.css';

function pad2(value) {
  return String(Math.max(0, Math.floor(Number(value)) || 0)).padStart(2, '0');
}

function formatProductionPointNumber(rawId) {
  const id = String(rawId || '').trim();
  const match = id.match(/^PP[_\s-]*0*(\d+)$/i);
  return match ? match[1].padStart(2, '0') : null;
}

function formatProductionPointName(pp) {
  const raw = pp?.zone_name || pp?.id;
  const num = formatProductionPointNumber(raw);
  return num ? `PP ${num}` : String(raw || 'PP');
}

/** blue | red | contested | neutral: same rule as the map marker (BLUE only once built). */
function getTone(pp) {
  const owner = String(pp?.owner || 'NEUTRAL').toUpperCase();
  if (owner === 'CONTESTED') return 'contested';
  if (owner === 'RED') return 'red';
  if (owner === 'BLUE' && pp?.built) return 'blue';
  return 'neutral';
}

function getStatus(pp) {
  if (pp?.upgrading) return { key: 'upgrading', label: t('map.productionPoint.statusUpgrading') };
  if (!pp?.built) return { key: 'to-build', label: t('map.productionPoint.statusToBuild') };
  return { key: 'built', label: t('map.productionPoint.statusBuilt') };
}

function clampQuantity(quantity, maxStock) {
  const max = Math.max(1, Math.floor(Number(maxStock)) || 1);
  return Math.max(1, Math.min(max, Math.floor(Number(quantity)) || 1));
}

function share(count, max) {
  const safeMax = Number(max) || 0;
  return safeMax > 0 ? Math.max(0, Math.min(1, (Number(count) || 0) / safeMax)) : 0;
}

function PanelHeader({ pp, productionPoints, onSelectPp, onClose }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const selectRef = useRef(null);
  const tone = getTone(pp);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (!selectRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleSelect = (ppId) => {
    setMenuOpen(false);
    if (ppId !== pp?.id) onSelectPp?.(ppId);
  };

  return (
    <header className="pp-panel__head">
      <div className="pp-panel__identity" ref={selectRef}>
        <span className={`pp-panel__eyebrow pp-panel__eyebrow--${tone}`}>{t('map.productionPoint.eyebrow')}</span>
        <button
          type="button"
          className={`pp-panel__name${menuOpen ? ' is-open' : ''}`}
          aria-label={t('map.productionPoint.select')}
          aria-haspopup="listbox"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span>{formatProductionPointName(pp)}</span>
          <ChevronDown size={16} strokeWidth={2.6} className="pp-panel__name-chevron" aria-hidden="true" />
        </button>

        {menuOpen && (
          <ul className="pp-panel__menu" role="listbox" aria-label={t('map.productionPoint.select')}>
            {(productionPoints || []).map((entry) => {
              const selected = entry.id === pp?.id;
              return (
                <li key={entry.id} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    className={`pp-panel__menu-option${selected ? ' is-selected' : ''}`}
                    onClick={() => handleSelect(entry.id)}
                  >
                    <span className={`pp-panel__dot pp-panel__dot--${getTone(entry)}`} aria-hidden="true" />
                    <span className="pp-panel__menu-option-label">{formatProductionPointName(entry)}</span>
                    <span className="pp-panel__menu-option-meta">LV {entry?.level ?? 0}/{entry?.max_level ?? 0}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <button type="button" className="pp-panel__close" onClick={onClose} aria-label={t('map.productionPoint.close')}>
        <X size={16} />
      </button>
    </header>
  );
}

function LevelPips({ level, max, upgrading }) {
  const safeMax = Math.max(1, Math.min(8, Math.floor(Number(max)) || 1));
  const safeLevel = Math.max(0, Math.min(safeMax, Math.floor(Number(level)) || 0));
  return (
    <span className="pp-panel__pips" aria-hidden="true">
      {Array.from({ length: safeMax }, (_, index) => {
        let state = '';
        if (index < safeLevel) state = ' is-on';
        else if (upgrading && index === safeLevel) state = ' is-next';
        return <span key={index} className={`pp-panel__pip${state}`} />;
      })}
    </span>
  );
}

function PanelStats({ pp }) {
  const tone = getTone(pp);
  const status = getStatus(pp);
  return (
    <>
      <div className="pp-panel__meta">
        <span className={`pp-panel__owner pp-panel__owner--${tone}`}>{pp?.owner || '-'}</span>
        <span className="pp-panel__meta-sep" aria-hidden="true" />
        <span className={`pp-panel__status pp-panel__status--${status.key}`}>{status.label}</span>
      </div>
      <div className={`pp-panel__stats pp-panel__stats--${tone}`}>
        <div className="pp-panel__stat">
          <span className="pp-panel__stat-label">{t('map.productionPoint.level')}</span>
          <div className="pp-panel__stat-row">
            <LevelPips level={pp?.level} max={pp?.max_level} upgrading={Boolean(pp?.upgrading)} />
            <strong>{pp?.level ?? 0}/{pp?.max_level ?? 0}</strong>
          </div>
        </div>
        <div className="pp-panel__stat">
          <span className="pp-panel__stat-label">{t('map.productionPoint.stock')}</span>
          <div className="pp-panel__stat-row">
            <span className="pp-panel__bar" aria-hidden="true">
              <span style={{ width: `${Math.round(share(pp?.stock, pp?.max_stock) * 100)}%` }} />
            </span>
            <strong>{pad2(pp?.stock)}/{pad2(pp?.max_stock)}</strong>
          </div>
        </div>
      </div>
    </>
  );
}

function RequestedCrates({ pp }) {
  const categories = Object.entries(pp?.required_categories || {});
  if (categories.length === 0) return null;
  return (
    <section className="pp-panel__requested">
      <span className="pp-panel__stat-label">{t('map.productionPoint.requested')}</span>
      <ul>
        {categories.map(([category, need]) => {
          const have = Number(pp?.build_counts?.[category] || 0);
          const required = Number(need) || 0;
          const done = required > 0 && have >= required;
          return (
            <li key={category} className={done ? 'is-done' : ''}>
              <span className="pp-panel__requested-name">{category}</span>
              <span className="pp-panel__bar" aria-hidden="true">
                <span style={{ width: `${Math.round(share(have, required) * 100)}%` }} />
              </span>
              <strong>{have}/{required}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ProductionPointQuantity({ value, max, disabled, onChange }) {
  const safeMax = Math.max(1, Math.floor(Number(max)) || 1);
  const safeValue = clampQuantity(value, safeMax);
  return (
    <div className="pp-panel__qty">
      <div className="pp-panel__qty-head">
        <span className="pp-panel__stat-label">{t('map.productionPoint.quantity')}</span>
        <strong>{pad2(safeValue)}/{pad2(safeMax)}</strong>
      </div>
      <input
        type="range"
        className="pp-panel__qty-track"
        min={1}
        max={safeMax}
        step={1}
        value={safeValue}
        disabled={disabled}
        style={{ '--pp-qty-fill': `${safeMax > 1 ? ((safeValue - 1) / (safeMax - 1)) * 100 : 100}%` }}
        onChange={(event) => onChange?.(Number(event.target.value))}
        aria-label={t('map.productionPoint.quantityAria')}
      />
    </div>
  );
}

export default function ProductionPointPanel({
  pp,
  productionPoints = [],
  onSelectPp,
  onClose,
  onUpgrade,
  onGetStock,
  retrieveQuantity = 1,
  maxRetrieveQuantity = 1,
  onRetrieveQuantityChange,
  canUpgrade = false,
  canRetrieve = false,
  upgradingSending = false,
  retrieveModeActive = false,
  isAuthenticated = false,
}) {
  if (!pp) return null;

  const isUpgrading = Boolean(pp.upgrading);
  const isBuilt = Boolean(pp.built);
  const atMaxLevel = isBuilt && Number(pp.level) >= Number(pp.max_level);
  const showQty = canRetrieve || Number(pp?.stock) > 0;

  let upgradeLabel = t('map.productionPoint.upgrade');
  if (isUpgrading) upgradeLabel = t('map.productionPoint.statusUpgrading');
  else if (upgradingSending) upgradeLabel = t('map.productionPoint.upgradeSending');
  else if (atMaxLevel) upgradeLabel = t('map.productionPoint.upgradeMax');

  return (
    <section className="pp-panel" aria-label={t('map.productionPoint.eyebrow')}>
      <PanelHeader pp={pp} productionPoints={productionPoints} onSelectPp={onSelectPp} onClose={onClose} />
      <div className="pp-panel__body">
        <PanelStats pp={pp} />

        {!isBuilt && <RequestedCrates pp={pp} />}

        <div className="pp-panel__actions">
          <button
            type="button"
            className="pp-panel__btn pp-panel__btn--primary"
            disabled={isUpgrading || !isAuthenticated || !canUpgrade || upgradingSending}
            onClick={onUpgrade}
          >
            {upgradeLabel}
          </button>
          <button
            type="button"
            className="pp-panel__btn"
            disabled={!isAuthenticated || !canRetrieve || retrieveModeActive}
            onClick={onGetStock}
          >
            {retrieveModeActive ? t('map.productionPoint.getStockPlacing') : t('map.productionPoint.getStock')}
          </button>
        </div>

        {showQty && (
          <ProductionPointQuantity
            value={retrieveQuantity}
            max={maxRetrieveQuantity}
            disabled={!isAuthenticated}
            onChange={onRetrieveQuantityChange}
          />
        )}

        {!isAuthenticated && <p className="pp-panel__note">{t('map.productionPoint.login')}</p>}
      </div>
    </section>
  );
}
