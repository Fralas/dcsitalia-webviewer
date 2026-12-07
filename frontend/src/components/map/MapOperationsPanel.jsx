import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronsLeft, Factory, Forklift, Helicopter, MapPin, Plane, RotateCcw } from 'lucide-react';
import {
  getAirportLabel,
  getCoords,
  haversineNm,
} from '../../utils/mapGeo';
import { getStatusLabel, t } from '../../utils/locale';
import { acceptHidcMission, abandonHidcMission } from '../../services/api';
import {
  HIDC_MISSION_FILTERS,
  HidcActiveMission,
  HidcMissionResult,
  HidcMissionRow,
  isBuildMission,
  isPointMission,
  missionFilterLabel,
  missionMatchesFilter,
} from './HidcMissionRows';
import HidcAirliftPanel from './HidcAirliftPanel';
import HidcCargoPanel from './HidcCargoPanel';
import './MapOperationsPanel.css';

const PLANE_MISSION_TASKS = ['CAS', 'DEAD', 'SEAD', 'STRIKE', 'CAP'];
const HELI_MISSION_TASKS = ['CAS', 'DEAD', 'SEAD', 'STRIKE', 'CSAR'];
const LOGISTIC_AIRCRAFT = ['CH-47F', 'UH-1H', 'Mi-8', 'C-130J'];
const ROTARY_LOGISTIC_AIRCRAFT = new Set(['CH-47F', 'UH-1H', 'Mi-8']);
const TABS = [
  { id: 'mission', labelKey: 'map.rightPanel.ops.tabs.mission', icon: MapPin },
  { id: 'logistic', labelKey: 'map.rightPanel.ops.tabs.logistic', icon: Forklift },
  { id: 'production', labelKey: 'map.rightPanel.ops.tabs.production', icon: Factory },
];

const TAKEOFF_ICON_PATHS = [
  'M2 22h20',
  'M6.36 17.4 4 17l-2-4 1.1-.55a2 2 0 0 1 1.8 0l.17.1a2 2 0 0 0 1.8 0L8 12 5 6l.9-.45a2 2 0 0 1 2.09.2l4.02 3a2 2 0 0 0 2.1.2l4.19-2.06a2.41 2.41 0 0 1 1.73-.17L21 7a1.4 1.4 0 0 1 .87 1.99l-.38.76c-.23.46-.6.84-1.07 1.08L7.58 17.2a2 2 0 0 1-1.22.18Z',
];

const LANDING_ICON_PATHS = [
  'M2 22h20',
  'M3.77 10.77 2 9l2-4.5 1.1.55c.55.28.9.84.9 1.45s.35 1.17.9 1.45L8 8.5l3-6 1.05.53a2 2 0 0 1 1.09 1.5l.72 5.4a2 2 0 0 0 1.09 1.52l4.42 2.2c.42.22.78.55 1.01.96l.6 1.03c.49.88-.06 1.98-1.06 2.1l-1.18.15c-.47.06-.95-.02-1.37-.24L4.29 11.15a2 2 0 0 1-.52-.38Z',
];

function isLogiHubAirport(airport) {
  return airport?.herculesBase === true;
}

function getOrderCargoKind(item) {
  const category = String(item?.category || '').toUpperCase();
  const kind = String(item?.kind || '').toLowerCase();
  const id = String(item?.itemId || item?.id || '');
  if (category === 'CASSA' || kind === 'crate') return 'crate';
  if (category === 'SCONTAINER' || /^scontainer/i.test(id)) return 'containerSmall';
  return 'container';
}

function orderMatchesAircraft(order, aircraft) {
  if (!ROTARY_LOGISTIC_AIRCRAFT.has(aircraft)) return true;
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) return false;
  return items.every((item) => getOrderCargoKind(item) === 'crate');
}

function summarizeOrderCargo(order) {
  const counts = { crate: 0, container: 0, containerSmall: 0 };
  (Array.isArray(order?.items) ? order.items : []).forEach((item) => {
    const kind = getOrderCargoKind(item);
    counts[kind] += Math.max(1, Math.floor(Number(item.quantity) || 0));
  });
  const parts = [];
  if (counts.crate) parts.push(`${counts.crate} ${t('lidc.map.airportWizard.crate')}`);
  if (counts.container) parts.push(`${counts.container} ${t('lidc.map.airportWizard.container')}`);
  if (counts.containerSmall) parts.push(`${counts.containerSmall} ${t('lidc.map.airportWizard.smallContainer')}`);
  return parts.join(', ');
}

function getZoneNumber(zone) {
  const source = String(zone?.id || zone?.name || '');
  const match = source.match(/\d+/);
  return match ? match[0] : source || '?';
}

function getZoneTasks(zone, combatMissionByZone) {
  const mission = combatMissionByZone?.get?.(zone?.id);
  return [...new Set([...(zone?.tasks || []), ...(mission?.tasks || [])].filter(Boolean))];
}

function normalizePlaceName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function formatNm(value) {
  return t('map.rightPanel.ops.nm', { value: Number(value).toFixed(1) });
}

function formatRowDistance(distanceNm) {
  if (distanceNm == null || !Number.isFinite(distanceNm)) return '';
  return formatNm(distanceNm);
}

function sortByDistance(rows, getDistance = (row) => row.distanceNm) {
  return [...rows].sort((a, b) => {
    const aDistance = getDistance(a);
    const bDistance = getDistance(b);
    if (aDistance != null && bDistance != null) return aDistance - bDistance;
    if (aDistance != null) return -1;
    if (bDistance != null) return 1;
    return 0;
  });
}

function OpsSelect({
  id,
  openSelectId,
  setOpenSelectId,
  value,
  onChange,
  options = [],
  ariaLabel,
  icon = null,
  wrapClassName = '',
  muted = false,
  onActivate,
  compact = false,
}) {
  const open = openSelectId === id;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [menuStyle, setMenuStyle] = useState(null);

  const selected = options.find((option) => String(option.value) === String(value));
  const label = selected?.label ?? options[0]?.label ?? '';

  const updateMenuPosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.max(rect.width, compact ? 96 : 140);
    const left = Math.min(rect.left, window.innerWidth - width - 8);
    setMenuStyle({
      position: 'fixed',
      top: rect.bottom + 4,
      left: Math.max(8, left),
      width,
      zIndex: 5000,
    });
  };

  useEffect(() => {
    if (!open) {
      setMenuStyle(null);
      return undefined;
    }

    updateMenuPosition();

    const handlePointerDown = (event) => {
      const inTrigger = rootRef.current?.contains(event.target);
      const inMenu = menuRef.current?.contains(event.target);
      if (!inTrigger && !inMenu) setOpenSelectId(null);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpenSelectId(null);
    };
    const handleReposition = () => updateMenuPosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, setOpenSelectId]);

  const handleTriggerClick = () => {
    if (muted) {
      onActivate?.();
      return;
    }
    setOpenSelectId(open ? null : id);
  };

  const handleOptionClick = (nextValue) => {
    onChange?.(nextValue);
    setOpenSelectId(null);
  };

  return (
    <div
      ref={rootRef}
      className={`map-ops-section__select-wrap${compact ? ' map-ops-section__select-wrap--compact' : ''}${muted ? ' is-muted' : ''}${open ? ' is-open' : ''} ${wrapClassName}`.trim()}
      onClick={() => {
        if (muted) onActivate?.();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`map-ops-section__select-trigger${compact ? ' map-ops-section__select-trigger--compact' : ''}${open ? ' is-open' : ''}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        tabIndex={muted ? -1 : 0}
        onClick={(event) => {
          event.stopPropagation();
          handleTriggerClick();
        }}
      >
        {icon}
        <span className="map-ops-section__select-trigger-label">{label}</span>
        <ChevronDown className="map-ops-section__select-chevron" strokeWidth={2.5} aria-hidden="true" />
      </button>

      {open && menuStyle && createPortal(
        <ul
          ref={menuRef}
          className="map-ops-section__select-menu"
          style={menuStyle}
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((option) => {
            const selectedOption = String(option.value) === String(value);
            return (
              <li key={`${id}-${option.value}`} role="option" aria-selected={selectedOption}>
                <button
                  type="button"
                  className={`map-ops-section__select-menu-option${selectedOption ? ' is-selected' : ''}`}
                  onClick={() => handleOptionClick(option.value)}
                >
                  <span className="map-ops-section__select-menu-option-label">{option.label}</span>
                </button>
              </li>
            );
          })}
        </ul>,
        document.body,
      )}
    </div>
  );
}

function TakeoffIcon() {
  return (
    <svg
      className="map-ops-section__select-icon"
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {TAKEOFF_ICON_PATHS.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

function LandingIcon() {
  return (
    <svg
      className="map-ops-section__select-icon"
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {LANDING_ICON_PATHS.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

function parseRadiusDigits(rawValue) {
  const digits = String(rawValue).replace(/\D/g, '').slice(0, 4);
  if (digits === '') return 1;
  return Math.min(9999, Math.max(1, Number(digits)));
}

function formatProductionPointCode(pp) {
  const raw = String(pp?.zone_name || pp?.id || '').trim();
  const match = raw.match(/^PP[_\s-]*0*(\d+)$/i);
  if (match) return `PP_${match[1].padStart(2, '0')}`;
  return raw;
}

function getProductionPointSortKey(pp) {
  const raw = String(pp?.zone_name || pp?.id || '').trim();
  const match = raw.match(/^PP[_\s-]*0*(\d+)$/i);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function findZoneForProductionPoint(pp, zoneList) {
  const ppKeys = [pp?.id, pp?.zone_name]
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  return zoneList.find((zone) => {
    const zoneKeys = [zone?.id, zone?.name, zone?.zone_name]
      .map((value) => String(value || '').trim())
      .filter(Boolean);
    return ppKeys.some((key) => zoneKeys.includes(key));
  }) || null;
}

function resolveProductionPointCoords(pp, zoneList) {
  const coords = getCoords(pp);
  if (coords) return { ...pp, coordinates: coords };
  const linkedZone = findZoneForProductionPoint(pp, zoneList);
  const zoneCoords = getCoords(linkedZone);
  if (zoneCoords) return { ...pp, coordinates: zoneCoords };
  return pp;
}

export default function MapOperationsPanel({
  language = 'en',
  collapsed = false,
  zones = [],
  combatMissionByZone,
  logisticsMissions = [],
  airportLogisticsOrders = [],
  productionPoints = [],
  dcsarPoints = [],
  airports = [],
  logisticAirportFocus = null,
  // { missionId, at }: from the map search bar, show that mission in the "Missione" tab.
  missionFocus = null,
  onSelectZone,
  onSelectLogisticsMission,
  onSelectAirportOrder,
  onSelectProductionPoint,
  onSelectDcsar,
  // HIDC (Syria): missions from /api/hidc/campaign replace the plain zone list in the "Missione" tab.
  hidcCampaign = null,
  onHidcCampaignChange,
  // HIDC "Logistica": AI CH-47 / C-130 missions and crash sites (services/hidcAirLift.js).
  hidcAirlift = null,
  onHidcAirliftChange,
  onFocusPoint,
}) {
  void language;
  void logisticsMissions;
  void onSelectLogisticsMission;

  const [activeTab, setActiveTab] = useState('mission');
  const [aircraftMode, setAircraftMode] = useState('plane');
  const [taskFilter, setTaskFilter] = useState('all');
  const [radiusNm, setRadiusNm] = useState(100);
  const [missionAirportId, setMissionAirportId] = useState('');

  const [logisticDepartureAirportId, setLogisticDepartureAirportId] = useState('');
  const [logisticArrivalAirportId, setLogisticArrivalAirportId] = useState('');
  const [logisticRangeNm, setLogisticRangeNm] = useState(100);
  const [logisticDistanceMode, setLogisticDistanceMode] = useState('range');
  const [logisticAircraft, setLogisticAircraft] = useState(LOGISTIC_AIRCRAFT[0]);

  const [openSelectId, setOpenSelectId] = useState(null);

  const hidcMissions = hidcCampaign?.missions || null;
  const hidcLogistics = Boolean(hidcCampaign);
  const [missionBusyId, setMissionBusyId] = useState('');
  const [missionError, setMissionError] = useState('');
  const missionTasks = hidcMissions
    ? HIDC_MISSION_FILTERS
    : (aircraftMode === 'heli' ? HELI_MISSION_TASKS : PLANE_MISSION_TASKS);

  useEffect(() => {
    if (hidcMissions && taskFilter !== 'all' && !HIDC_MISSION_FILTERS.includes(taskFilter)) setTaskFilter('all');
  }, [hidcMissions, taskFilter]);

  // Build missions (Advanced Base, LOGI HUB) carry an airbase name instead of a zone id.
  const findBuildAirport = (name) => {
    const wanted = normalizePlaceName(name);
    return airports.find((airport) => [airport.name, airport.displayName, airport.csvPrefix, airport.id]
      .some((alias) => normalizePlaceName(alias) === wanted)) || null;
  };
  const selectMissionPlace = (entry) => {
    if (isPointMission(entry.type)) {
      if (entry.lat != null && entry.lon != null) onFocusPoint?.({ key: `point:${entry.zoneId}`, lat: entry.lat, lon: entry.lon });
      return;
    }
    if (!isBuildMission(entry.type)) {
      onSelectZone?.(entry.zoneId);
      return;
    }
    const coords = getCoords(findBuildAirport(entry.zoneId));
    if (coords) onFocusPoint?.({ key: `build:${entry.zoneId}`, lat: coords.lat, lon: coords.lon });
  };

  const runMissionAction = async (busyId, action) => {
    setMissionBusyId(busyId);
    setMissionError('');
    try {
      const next = await action();
      if (next) onHidcCampaignChange?.(next);
    } catch (err) {
      setMissionError(err?.message || t('map.rightPanel.ops.missions.error'));
    } finally {
      setMissionBusyId('');
    }
  };

  const handleAcceptMission = (mission) => runMissionAction(mission.id, () => acceptHidcMission(mission.id));
  const handleAbandonMission = (assignment) => runMissionAction(assignment.id, () => abandonHidcMission(assignment.id));

  const myMissions = hidcMissions?.mine || null;
  const missionBlockedReason = !hidcCampaign?.me
    ? t('map.rightPanel.ops.missions.loginRequired')
    : !hidcCampaign.me.linked
      ? t('map.rightPanel.ops.missions.linkRequired')
      : !myMissions?.canAccept
        ? t('map.rightPanel.ops.missions.oneAtATime', { max: hidcMissions?.rules?.maxActive ?? 2 })
        : '';
  const canAcceptMission = Boolean(hidcCampaign?.me?.linked && myMissions?.canAccept);

  useEffect(() => {
    setOpenSelectId(null);
  }, [activeTab]);

  // Mission picked in the map search bar: "Missione" tab, no type filter, then scroll to its row and flash it.
  const missionListRef = useRef(null);
  const [highlightMissionId, setHighlightMissionId] = useState('');
  useEffect(() => {
    const missionId = missionFocus?.missionId;
    if (!missionId) return undefined;
    setActiveTab('mission');
    setTaskFilter('all');
    setOpenSelectId(null);
    setHighlightMissionId(missionId);
    let frame = 0;
    let tries = 0;
    // The row shows up after the tab / filter change renders: look for it for a few frames.
    const scrollToRow = () => {
      const row = missionListRef.current?.querySelector(`[data-mission-id="${CSS.escape(missionId)}"]`);
      if (row) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      else if (tries++ < 30) frame = requestAnimationFrame(scrollToRow);
    };
    frame = requestAnimationFrame(scrollToRow);
    const timer = window.setTimeout(() => setHighlightMissionId(''), 2600);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [missionFocus]);

  useEffect(() => {
    const airportId = logisticAirportFocus?.airportId;
    if (!airportId) return;
    setActiveTab('logistic');
    setLogisticArrivalAirportId(String(airportId));
    setLogisticDistanceMode('arrival');
    setOpenSelectId(null);
  }, [logisticAirportFocus]);

  useEffect(() => {
    if (aircraftMode === 'heli' && taskFilter === 'CAP') {
      setTaskFilter('all');
    }
    if (aircraftMode === 'plane' && taskFilter === 'CSAR') {
      setTaskFilter('all');
    }
  }, [aircraftMode, taskFilter]);

  const airportOptions = useMemo(() => {
    return [...airports]
      .filter((airport) => getCoords(airport))
      .sort((a, b) => getAirportLabel(a).localeCompare(getAirportLabel(b)));
  }, [airports]);

  const logisticHubOptions = useMemo(() => (
    airportOptions.filter(isLogiHubAirport)
  ), [airportOptions]);

  const aircraftMatchedOrders = useMemo(() => (
    (Array.isArray(airportLogisticsOrders) ? airportLogisticsOrders : [])
      .filter((order) => orderMatchesAircraft(order, logisticAircraft))
  ), [airportLogisticsOrders, logisticAircraft]);

  const logisticArrivalOptions = useMemo(() => {
    const destIds = new Set(
      aircraftMatchedOrders.map((order) => String(order.airport_id)).filter(Boolean),
    );
    return airportOptions.filter((airport) => destIds.has(String(airport.id)));
  }, [airportOptions, aircraftMatchedOrders]);

  const filteredAirportOptions = useMemo(() => {
    const filtered = airportOptions.filter((airport) => (
      aircraftMode === 'heli'
        ? airport.isHeliport === true
        : airport.isHeliport !== true
    ));
    return filtered.length > 0 ? filtered : airportOptions;
  }, [airportOptions, aircraftMode]);

  const missionAirport = useMemo(
    () => airportOptions.find((entry) => entry.id === missionAirportId) || null,
    [airportOptions, missionAirportId],
  );

  const logisticDepartureAirport = useMemo(
    () => airportOptions.find((entry) => entry.id === logisticDepartureAirportId) || null,
    [airportOptions, logisticDepartureAirportId],
  );

  const resolvedProductionPoints = useMemo(() => (
    productionPoints.map((pp) => resolveProductionPointCoords(pp, zones))
  ), [productionPoints, zones]);

  const productionPointOptions = useMemo(() => (
    [...resolvedProductionPoints]
      .filter((pp) => getCoords(pp))
      .sort((a, b) => getProductionPointSortKey(a) - getProductionPointSortKey(b))
  ), [resolvedProductionPoints]);

  useEffect(() => {
    if (missionAirportId && !airportOptions.some((entry) => entry.id === missionAirportId)) {
      setMissionAirportId('');
    }
    if (logisticDepartureAirportId && !logisticHubOptions.some((entry) => entry.id === logisticDepartureAirportId)) {
      setLogisticDepartureAirportId('');
    }
    if (logisticArrivalAirportId) {
      const airportExists = airportOptions.some((entry) => entry.id === logisticArrivalAirportId);
      const hasLoadedOrders = Array.isArray(airportLogisticsOrders) && airportLogisticsOrders.length > 0;
      if (!airportExists) {
        setLogisticArrivalAirportId('');
      } else if (hasLoadedOrders && !logisticArrivalOptions.some((entry) => entry.id === logisticArrivalAirportId)) {
        setLogisticArrivalAirportId('');
      }
    }
  }, [
    airportOptions,
    logisticHubOptions,
    logisticArrivalOptions,
    airportLogisticsOrders,
    missionAirportId,
    logisticDepartureAirportId,
    logisticArrivalAirportId,
  ]);

  const missionRows = useMemo(() => {
    const airportCoords = getCoords(missionAirport);
    const hasDeparture = Boolean(airportCoords && missionAirportId);
    const includeZoneRows = taskFilter !== 'CSAR';
    const includeCsarRows = aircraftMode === 'heli' && (taskFilter === 'all' || taskFilter === 'CSAR');

    const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
    const distanceTo = (coords) => (hasDeparture && coords
      ? haversineNm(airportCoords.lat, airportCoords.lon, coords.lat, coords.lon)
      : null);

    const hidcRows = hidcMissions && includeZoneRows
      ? (hidcMissions.available || [])
        .filter((mission) => !mission.mine)
        .filter((mission) => missionMatchesFilter(mission.type, taskFilter))
        .map((mission) => {
          const distanceNm = distanceTo(isPointMission(mission.type)
            ? (mission.lat != null && mission.lon != null ? { lat: mission.lat, lon: mission.lon } : null)
            : getCoords(isBuildMission(mission.type)
              ? findBuildAirport(mission.zoneId)
              : zoneById.get(mission.zoneId)));
          // The mission picked in the search bar stays listed even outside the radius.
          if (distanceNm != null && distanceNm > radiusNm && mission.id !== missionFocus?.missionId) return null;
          return { kind: 'hidc', mission, distanceNm };
        })
        .filter(Boolean)
      : [];

    const zoneRows = includeZoneRows && !hidcMissions
      ? zones
        .map((zone) => {
          const zoneCoords = getCoords(zone);
          if (!zoneCoords) return null;
          const tasks = getZoneTasks(zone, combatMissionByZone).filter((task) => task !== 'LOGISTICS');
          if (tasks.length === 0) return null;
          if (taskFilter !== 'all' && !tasks.includes(taskFilter)) return null;

          let distanceNm = null;
          if (hasDeparture) {
            distanceNm = haversineNm(
              airportCoords.lat,
              airportCoords.lon,
              zoneCoords.lat,
              zoneCoords.lon,
            );
            if (distanceNm > radiusNm) return null;
          }

          return { kind: 'zone', zone, tasks, distanceNm };
        })
        .filter(Boolean)
      : [];

    const csarRows = includeCsarRows
      ? dcsarPoints
        .map((point) => {
          const pointCoords = getCoords(point);
          if (!pointCoords) return null;

          let distanceNm = null;
          if (hasDeparture) {
            distanceNm = haversineNm(
              airportCoords.lat,
              airportCoords.lon,
              pointCoords.lat,
              pointCoords.lon,
            );
            if (distanceNm > radiusNm) return null;
          }

          return { kind: 'csar', point, distanceNm };
        })
        .filter(Boolean)
      : [];

    return [...hidcRows, ...zoneRows, ...csarRows].sort((a, b) => {
      // Priority missions (CAP, BAI) always on top, before the distance order.
      const priorityA = a.kind === 'hidc' && a.mission.priority ? 1 : 0;
      const priorityB = b.kind === 'hidc' && b.mission.priority ? 1 : 0;
      if (priorityA !== priorityB) return priorityB - priorityA;
      if (a.distanceNm != null && b.distanceNm != null) return a.distanceNm - b.distanceNm;
      if (a.distanceNm != null) return -1;
      if (b.distanceNm != null) return 1;
      if (a.kind === 'hidc' && b.kind === 'hidc') return 0; // backend order: CAP, BAI, SEAD, DEAD, CAS, ...
      if (a.kind === 'hidc' || b.kind === 'hidc') return a.kind === 'hidc' ? -1 : 1;
      if (a.kind === 'zone' && b.kind === 'zone') {
        return getZoneNumber(a.zone).localeCompare(getZoneNumber(b.zone), undefined, { numeric: true });
      }
      if (a.kind === 'csar' && b.kind === 'csar') {
        return String(a.point.id).localeCompare(String(b.point.id), undefined, { numeric: true });
      }
      return a.kind === 'csar' ? 1 : -1;
    });
  }, [
    zones,
    combatMissionByZone,
    dcsarPoints,
    aircraftMode,
    missionAirport,
    missionAirportId,
    radiusNm,
    taskFilter,
    hidcMissions,
    airports,
    missionFocus,
  ]);

  const logisticRows = useMemo(() => {
    const departureCoords = getCoords(logisticDepartureAirport);
    const hasDeparture = Boolean(departureCoords && logisticDepartureAirportId);

    const airportRows = aircraftMatchedOrders
      .map((order) => {
        const destination = airports.find((entry) => String(entry.id) === String(order.airport_id));
        const destinationCoords = getCoords(destination);
        if (!destinationCoords) return null;

        if (logisticDistanceMode === 'arrival') {
          if (logisticArrivalAirportId && String(order.airport_id) !== String(logisticArrivalAirportId)) {
            return null;
          }
        } else if (hasDeparture) {
          const distanceFromDeparture = haversineNm(
            departureCoords.lat,
            departureCoords.lon,
            destinationCoords.lat,
            destinationCoords.lon,
          );
          if (distanceFromDeparture > logisticRangeNm) return null;
        }

        const distanceNm = hasDeparture
          ? haversineNm(
            departureCoords.lat,
            departureCoords.lon,
            destinationCoords.lat,
            destinationCoords.lon,
          )
          : null;

        return {
          kind: 'order',
          order,
          source: logisticDepartureAirport,
          destination,
          distanceNm,
        };
      })
      .filter(Boolean);

    const airdropRows = logisticDistanceMode === 'range'
      ? zones
        .filter((zone) => String(zone?.status || '').toUpperCase() === 'NEUTRAL')
        .map((zone) => {
          const tasks = getZoneTasks(zone, combatMissionByZone);
          if (!tasks.includes('LOGISTICS')) return null;

          const zoneCoords = getCoords(zone);
          if (!zoneCoords) return null;

          let distanceNm = null;
          if (hasDeparture) {
            distanceNm = haversineNm(
              departureCoords.lat,
              departureCoords.lon,
              zoneCoords.lat,
              zoneCoords.lon,
            );
            if (distanceNm > logisticRangeNm) return null;
          }

          return {
            kind: 'airdrop',
            zone,
            mission: combatMissionByZone?.get?.(zone.id) || null,
            distanceNm,
          };
        })
        .filter(Boolean)
      : [];

    return sortByDistance([...airportRows, ...airdropRows]);
  }, [
    aircraftMatchedOrders,
    airports,
    zones,
    combatMissionByZone,
    logisticDepartureAirport,
    logisticDepartureAirportId,
    logisticArrivalAirportId,
    logisticRangeNm,
    logisticDistanceMode,
  ]);

  // No filters: every production point, by number (the full ones also appear above as cargo missions).
  const productionRows = useMemo(() => (
    productionPointOptions.map((pp) => ({ pp }))
  ), [productionPointOptions]);

  // Red badge on each tab: how many missions that category has right now (not affected by the list filters).
  const tabCounts = useMemo(() => ({
    mission: hidcMissions
      ? (hidcMissions.available || []).filter((mission) => !mission.mine).length
      : missionRows.length,
    logistic: hidcLogistics ? (hidcAirlift?.sites || []).length : logisticRows.length,
    production: hidcCampaign?.cargo ? (hidcCampaign.cargo.available || []).length : 0,
  }), [hidcMissions, missionRows, hidcLogistics, hidcAirlift, logisticRows, hidcCampaign]);

  const activeRows = activeTab === 'mission'
    ? missionRows
    : activeTab === 'logistic'
      ? logisticRows
      : productionRows;

  const logisticArrivalMuted = logisticDistanceMode === 'range';
  const logisticRangeMuted = logisticDistanceMode === 'arrival';

  const handleReset = () => {
    if (activeTab === 'mission') {
      setAircraftMode('plane');
      setTaskFilter('all');
      setRadiusNm(100);
      setMissionAirportId('');
      return;
    }

    if (activeTab === 'logistic') {
      setLogisticDepartureAirportId('');
      setLogisticArrivalAirportId('');
      setLogisticRangeNm(100);
      setLogisticDistanceMode('range');
      setLogisticAircraft(LOGISTIC_AIRCRAFT[0]);
    }
  };

  const toggleTaskFilter = (task) => {
    setTaskFilter((current) => (current === task ? 'all' : task));
  };

  const getMissionStatusLabel = (status) => {
    const key = String(status || 'pending').toLowerCase();
    const label = getStatusLabel(key);
    return label === `general.statusLabels.${key}` ? key.toUpperCase() : label.toUpperCase();
  };

  const renderRadiusField = ({
    value,
    onChange,
    muted = false,
    onActivate,
    ariaLabel,
  }) => (
    <div
      className={`map-ops-section__radius-wrap${muted ? ' is-muted' : ''}`}
      onClick={(event) => {
        if (muted) {
          onActivate?.();
          return;
        }
        const input = event.currentTarget.querySelector('input');
        if (input && event.target !== input) input.focus();
      }}
    >
      <input
        type="number"
        min={1}
        max={9999}
        step={1}
        className="map-ops-section__radius"
        value={value}
        readOnly={muted}
        tabIndex={muted ? -1 : 0}
        onFocus={() => onActivate?.()}
        onChange={(event) => {
          onActivate?.();
          onChange(parseRadiusDigits(event.target.value));
        }}
        aria-label={ariaLabel}
      />
      <span className="map-ops-section__radius-suffix">NM</span>
    </div>
  );

  return (
    <section
      className="map-ops-section"
      aria-label={t('map.rightPanel.ops.ariaLabel')}
      aria-hidden={collapsed}
    >
      <div className="map-ops-section__tabs">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`map-ops-section__tab map-ops-section__tab--${tab.id}${activeTab === tab.id ? ' is-active' : ''}${tab.id === 'production' ? ' map-ops-section__tab--wide' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="map-ops-section__tab-icon">
                <Icon strokeWidth={2} />
              </span>
              <span className="map-ops-section__tab-label">{t(tab.labelKey)}</span>
              {tabCounts[tab.id] > 0 && (
                <span className="map-ops-section__tab-badge" aria-label={`${tabCounts[tab.id]}`}>
                  {tabCounts[tab.id] > 99 ? '99+' : tabCounts[tab.id]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* HIDC: missions only, no departure / radius / aircraft filters (type filters stay in the side drawer). */}
      {/* Produzione: no filters (cargo missions + production point list). */}
      {activeTab !== 'production' && !(activeTab === 'mission' && hidcMissions) && !(activeTab === 'logistic' && hidcLogistics) && (
      <div className={`map-ops-section__toolbar${activeTab === 'mission' ? ' map-ops-section__toolbar--mission' : ''}`}>
        {activeTab === 'logistic' && (
            <OpsSelect
              id="logistic-aircraft"
              openSelectId={openSelectId}
              setOpenSelectId={setOpenSelectId}
              compact
              wrapClassName="map-ops-section__select-wrap--brandina"
              value={logisticAircraft}
              onChange={setLogisticAircraft}
              ariaLabel={t('map.rightPanel.ops.aircraft')}
              options={LOGISTIC_AIRCRAFT.map((aircraft) => ({ value: aircraft, label: aircraft }))}
            />
        )}

        {activeTab === 'logistic' ? (
          <div className="map-ops-section__logistic-route map-ops-section__logistic-route--logistic">
            <OpsSelect
              id="logistic-departure"
              openSelectId={openSelectId}
              setOpenSelectId={setOpenSelectId}
              wrapClassName="map-ops-section__select-wrap--departure"
              icon={<TakeoffIcon />}
              value={logisticDepartureAirportId}
              onChange={setLogisticDepartureAirportId}
              ariaLabel={t('map.rightPanel.ops.departure')}
              options={[
                { value: '', label: t('map.rightPanel.ops.departure') },
                ...logisticHubOptions.map((airport) => ({
                  value: airport.id,
                  label: getAirportLabel(airport),
                })),
              ]}
            />

            {renderRadiusField({
              value: logisticRangeNm,
              onChange: setLogisticRangeNm,
              muted: logisticRangeMuted,
              onActivate: () => setLogisticDistanceMode('range'),
              ariaLabel: t('map.rightPanel.ops.radius'),
            })}

            <OpsSelect
              id="logistic-arrival"
              openSelectId={openSelectId}
              setOpenSelectId={setOpenSelectId}
              wrapClassName="map-ops-section__select-wrap--arrival"
              icon={<LandingIcon />}
              muted={logisticArrivalMuted}
              onActivate={() => setLogisticDistanceMode('arrival')}
              value={logisticArrivalAirportId}
              onChange={(nextValue) => {
                setLogisticDistanceMode('arrival');
                setLogisticArrivalAirportId(nextValue);
              }}
              ariaLabel={t('map.rightPanel.ops.arrival')}
              options={[
                { value: '', label: t('map.rightPanel.ops.arrival') },
                ...logisticArrivalOptions.map((airport) => ({
                  value: airport.id,
                  label: getAirportLabel(airport),
                })),
              ]}
            />
          </div>
        ) : activeTab === 'mission' ? (
          <div className="map-ops-section__toolbar-cluster">
            <div
              className={`map-ops-section__aircraft${aircraftMode === 'heli' ? ' is-heli' : ''}`}
              role="radiogroup"
              aria-label={t('map.rightPanel.ops.aircraft')}
            >
              <span
                className={`map-ops-section__aircraft-glider${aircraftMode === 'heli' ? ' is-heli' : ''}`}
                aria-hidden="true"
              />
              <button
                type="button"
                role="radio"
                aria-checked={aircraftMode === 'plane'}
                className={`map-ops-section__aircraft-btn${aircraftMode === 'plane' ? ' is-active' : ''}`}
                onClick={() => setAircraftMode('plane')}
                aria-label={t('map.rightPanel.ops.fixedWing')}
              >
                <Plane strokeWidth={2} />
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={aircraftMode === 'heli'}
                className={`map-ops-section__aircraft-btn${aircraftMode === 'heli' ? ' is-active' : ''}`}
                onClick={() => setAircraftMode('heli')}
                aria-label={t('map.rightPanel.ops.rotaryWing')}
              >
                <Helicopter strokeWidth={2} />
              </button>
            </div>
            <OpsSelect
              id="mission-departure"
              openSelectId={openSelectId}
              setOpenSelectId={setOpenSelectId}
              wrapClassName="map-ops-section__select-wrap--airport"
              icon={<TakeoffIcon />}
              value={missionAirportId}
              onChange={setMissionAirportId}
              ariaLabel={t('map.rightPanel.ops.departure')}
              options={[
                { value: '', label: t('map.rightPanel.ops.departure') },
                ...filteredAirportOptions.map((airport) => ({
                  value: airport.id,
                  label: getAirportLabel(airport),
                })),
              ]}
            />
            {renderRadiusField({
              value: radiusNm,
              onChange: setRadiusNm,
              ariaLabel: t('map.rightPanel.ops.radius'),
            })}
          </div>
        ) : null}

        <button
          type="button"
          className="map-ops-section__reset"
          onClick={handleReset}
          aria-label={t('map.rightPanel.ops.reset')}
        >
          <RotateCcw strokeWidth={2} />
        </button>
      </div>
      )}

      <div className={`map-ops-section__results${activeTab === 'mission' ? ' map-ops-section__results--mission' : ''}`}>
      <div className="map-ops-section__list" ref={missionListRef}>
        {activeTab === 'mission' && hidcMissions && (
          <>
            {missionError && <div className="hidc-mission-error" role="alert">{missionError}</div>}
            {(myMissions?.active || []).map((assignment) => (
              <HidcActiveMission
                key={assignment.id}
                assignment={assignment}
                highlighted={highlightMissionId === assignment.missionId}
                busy={missionBusyId === assignment.id}
                onAbandon={handleAbandonMission}
                onSelectZone={() => selectMissionPlace(assignment)}
              />
            ))}
            {(myMissions?.active || []).length === 0 && <HidcMissionResult entry={myMissions?.recent?.[0]} />}
          </>
        )}
        {activeTab === 'logistic' && hidcLogistics && (
          <HidcAirliftPanel
            airlift={hidcAirlift}
            onAirliftChange={onHidcAirliftChange}
            onFocusPoint={onFocusPoint}
          />
        )}
        {activeTab === 'production' && hidcCampaign?.cargo && (
          <HidcCargoPanel
            campaign={hidcCampaign}
            onCampaignChange={onHidcCampaignChange}
            onFocusPoint={onFocusPoint}
          />
        )}
        {activeTab === 'production' && hidcCampaign?.cargo && activeRows.length > 0 && (
          <div className="hidc-cargo__heading">{t('map.rightPanel.ops.cargo.pointsHeading')}</div>
        )}
        {activeRows.length === 0 ? (
          (activeTab !== 'mission' || !hidcMissions || (myMissions?.active || []).length === 0)
          && !(activeTab === 'logistic' && hidcLogistics) && (
            <div className="map-ops-section__row map-ops-section__row--empty">
              <span>{activeTab === 'mission' && hidcMissions ? t('map.rightPanel.ops.missions.empty') : t('map.rightPanel.ops.noResults')}</span>
            </div>
          )
        ) : (
          activeRows.map((row) => {
            if (activeTab === 'mission') {
              if (row.kind === 'hidc') {
                return (
                  <HidcMissionRow
                    key={row.mission.id}
                    mission={row.mission}
                    highlighted={highlightMissionId === row.mission.id}
                    distance={formatRowDistance(row.distanceNm)}
                    durationMin={hidcMissions?.rules?.durationMin}
                    canAccept={canAcceptMission}
                    blockedReason={missionBlockedReason}
                    busy={missionBusyId === row.mission.id}
                    onAccept={handleAcceptMission}
                    onSelectZone={() => selectMissionPlace(row.mission)}
                  />
                );
              }
              if (row.kind === 'csar') {
                return (
                  <button
                    key={`csar-${row.point.id}`}
                    type="button"
                    className="map-ops-section__row"
                    onClick={() => onSelectDcsar?.(row.point)}
                  >
                    <div className="map-ops-section__row-top">
                      <span className="map-ops-section__row-title">
                        {t('map.rightPanel.feedTypes.dcsar')} {row.point.id}
                      </span>
                      <span className="map-ops-section__row-meta">{formatRowDistance(row.distanceNm)}</span>
                    </div>
                  </button>
                );
              }

              return (
                <button
                  key={row.zone.id}
                  type="button"
                  className="map-ops-section__row"
                  onClick={() => onSelectZone?.(row.zone.id)}
                >
                  <div className="map-ops-section__row-top">
                    {/* Task types in the name, no tags: "SEAD - Zona 125", "SEAD / CAS - Zona 125". */}
                    <span className="map-ops-section__row-title">
                      {row.tasks.length > 0 ? `${row.tasks.join(' / ')} - ` : ''}
                      {t('map.rightPanel.ops.zone', { number: getZoneNumber(row.zone) })}
                    </span>
                    <span className="map-ops-section__row-meta">{formatRowDistance(row.distanceNm)}</span>
                  </div>
                </button>
              );
            }

            if (activeTab === 'logistic') {
              if (row.kind === 'airdrop') {
                return (
                  <button
                    key={`airdrop-${row.zone.id}`}
                    type="button"
                    className="map-ops-section__row"
                    onClick={() => onSelectZone?.(row.zone.id)}
                  >
                    <div className="map-ops-section__row-top">
                      <span className="map-ops-section__row-title">
                        {t('map.rightPanel.ops.zone', { number: getZoneNumber(row.zone) })}
                      </span>
                      <span className="map-ops-section__row-meta">{formatRowDistance(row.distanceNm)}</span>
                    </div>
                    <div className="map-ops-section__row-tags">
                      <span className="map-ops-section__tag">{t('map.rightPanel.ops.airdropUnit')}</span>
                    </div>
                  </button>
                );
              }

              return (
                <button
                  key={row.order.id}
                  type="button"
                  className="map-ops-section__row"
                  onClick={() => onSelectAirportOrder?.(row.order)}
                >
                  <div className="map-ops-section__row-top">
                    <span className="map-ops-section__row-title">
                      {row.source
                        ? `${getAirportLabel(row.source)} → ${getAirportLabel(row.destination)}`
                        : getAirportLabel(row.destination)}
                    </span>
                    <span className="map-ops-section__row-meta">{formatRowDistance(row.distanceNm)}</span>
                  </div>
                  <div className="map-ops-section__row-sub">
                    {[
                      row.order.code,
                      getMissionStatusLabel(row.order.status),
                      summarizeOrderCargo(row.order),
                    ].filter(Boolean).join(' • ')}
                  </div>
                </button>
              );
            }

            return (
              <button
                key={row.pp.id}
                type="button"
                className="map-ops-section__row"
                onClick={() => onSelectProductionPoint?.(row.pp.id)}
              >
                <div className="map-ops-section__row-top">
                  <span className="map-ops-section__row-title">{formatProductionPointCode(row.pp)}</span>
                  {Number(row.pp.max_stock) > 0 && (
                    <span className={`map-ops-section__row-meta${Number(row.pp.stock) >= Number(row.pp.max_stock) ? ' is-full' : ''}`}>
                      {`${Number(row.pp.stock || 0)}/${Number(row.pp.max_stock)}`}
                    </span>
                  )}
                </div>
                <div className="map-ops-section__row-sub">
                  {row.pp.owner || t('map.rightPanel.ops.neutral')} • {t('map.rightPanel.ops.stock', { count: Number(row.pp.stock || 0) })}
                </div>
              </button>
            );
          })
        )}
      </div>
        {activeTab === 'mission' && (
          <div
            className="map-ops-section__task-filters-wrap"
            title={t('map.rightPanel.ops.tabs.mission')}
          >
            <span className="map-ops-section__task-hint" aria-hidden="true">
              <ChevronsLeft strokeWidth={2.5} />
            </span>
            <div className="map-ops-section__mission-split" aria-hidden="true" />
            <div className="map-ops-section__task-filters" role="group" aria-label={t('map.rightPanel.ops.tabs.mission')}>
            {missionTasks.map((task) => (
              <button
                key={task}
                type="button"
                className={`map-ops-section__pill${taskFilter === task ? ' is-active' : ''}`}
                onClick={() => toggleTaskFilter(task)}
              >
                {hidcMissions ? missionFilterLabel(task) : task}
              </button>
            ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
