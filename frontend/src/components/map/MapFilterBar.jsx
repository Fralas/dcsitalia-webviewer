import { Binoculars, Blend, Forklift, Plane, Radar, Satellite, Ship, Truck } from 'lucide-react';
import './MapFilterBar.css';

const FILTER_ITEMS = [
  { key: 'showAto', icon: Blend, label: 'ATO', title: 'ATO' },
  // Also drives CSAR and production points (LOGISTICS_FILTER_GROUP in FrontlineMap.jsx).
  { key: 'showLogistics', icon: Forklift, label: 'Logistics, CSAR and Production Points', title: 'Logistics · CSAR · Production Points' },
  { key: 'showShips', icon: Ship, label: 'Ships', title: 'Ships' },
  { key: 'showAircraft', icon: Plane, label: 'Aircraft', title: 'Aircraft' },
  // RED ground units spotted by DCORE DFOW + RED convoys, always (useGroundContactsLayer).
  { key: 'showGroundContacts', icon: Binoculars, label: 'RED ground units and convoys', title: 'RED ground: DFOW spotted units · convoys' },
  // BLUE ground units (useBlueGroundLayer), commandable with the Tactical Commander unlock.
  { key: 'showBlueGround', icon: Truck, label: 'BLUE ground units', title: 'BLUE ground units' },
  // SAM sites located by ELINT: ground tracks and MEZ rings (HidcMapElintLabels).
  { key: 'showSams', icon: Radar, label: 'SAM', title: 'SAM (ELINT)' },
];

export default function MapFilterBar({
  filters,
  basemapMode,
  basemapModeSatellite,
  onToggleFilter,
  onToggleBasemap,
  search = null,
}) {
  return (
    <div className="map-filter-bar-wrap">
      {/* Search bar above the filters (MapSearchBar), always visible. */}
      {search}
      <nav className="map-filter-bar" aria-label="Map layer filters">
        {FILTER_ITEMS.map(({ key, icon: Icon, label, title }) => {
          const isActive = Boolean(filters?.[key]);
          return (
            <button
              key={key}
              type="button"
              className={`map-filter-bar__item${isActive ? ' is-active' : ''}`}
              aria-label={`Toggle ${label}`}
              aria-pressed={isActive}
              title={title}
              onClick={() => onToggleFilter(key)}
            >
              <Icon className="map-filter-bar__icon" aria-hidden="true" />
            </button>
          );
        })}
        <span className="map-filter-bar__divider" aria-hidden="true" />
        <button
          type="button"
          className={`map-filter-bar__item${basemapMode === basemapModeSatellite ? ' is-active' : ''}`}
          aria-label="Toggle satellite basemap"
          aria-pressed={basemapMode === basemapModeSatellite}
          title="Satellite"
          onClick={onToggleBasemap}
        >
          <Satellite className="map-filter-bar__icon" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
