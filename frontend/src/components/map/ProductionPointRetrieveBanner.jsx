import { t } from '../../utils/locale';
import { ProductionPointQuantity } from './ProductionPointPanel';
import './ProductionPointPanel.css';

export default function ProductionPointRetrieveBanner({
  quantity = 1,
  maxQuantity = 1,
  radiusM = 500,
  submitting = false,
  onQuantityChange,
  onCancel,
}) {
  const safeMax = Math.max(1, Math.floor(Number(maxQuantity)) || 1);
  const count = Math.max(1, Math.min(safeMax, Math.floor(Number(quantity)) || 1));

  return (
    <div className="pp-panel pp-retrieve-banner">
      <div className="pp-panel__body">
        <span className="pp-panel__eyebrow pp-panel__eyebrow--blue">{t('map.productionPoint.getStock')}</span>
        <p className="pp-retrieve-banner__title">
          {t('map.productionPoint.bannerTitle', { count, radius: radiusM })}
        </p>
        <ProductionPointQuantity value={count} max={safeMax} onChange={onQuantityChange} />
        <p className="pp-panel__note">
          {submitting ? t('map.productionPoint.bannerSending') : t('map.productionPoint.bannerHint')}
        </p>
        <button type="button" className="pp-panel__btn" onClick={onCancel}>
          {t('map.productionPoint.cancel')}
        </button>
      </div>
    </div>
  );
}
