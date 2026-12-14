import ammoCrateImg from '../assets/img/crates/ammo_crate.webp';
import buildCrateImg from '../assets/img/crates/build_crate.webp';
import fuelCrateImg from '../assets/img/crates/fuel_crate.png';
import trunksCrateImg from '../assets/img/crates/trunks_crate.webp';
import hmmwvImg from '../assets/img/wiki/veh/HMMWV.png';
import l118Img from '../assets/img/wiki/veh/L118.png';
import manpadImg from '../assets/img/wiki/veh/MANPAD.png';
import scoutImg from '../assets/img/wiki/veh/SCOUT.png';
import towImg from '../assets/img/wiki/veh/TOW.png';

const SPAWN_IMAGES = {
  MANPAD: manpadImg,
  SCOUT: scoutImg,
  ASSAULTER: scoutImg,
  AMMO: ammoCrateImg,
  FUEL: fuelCrateImg,
  BUILD: buildCrateImg,
  TRUNKS: trunksCrateImg,
  HMMWV: hmmwvImg,
  TOW: towImg,
  L118: l118Img,
};

export function getHidcSpawnImageUrl(keyword) {
  const key = String(keyword || '').trim().toUpperCase();
  return SPAWN_IMAGES[key] || null;
}
