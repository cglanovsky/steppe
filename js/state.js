import { CONFIG } from './config.js';
import { assets } from './assets.js';
import { inBounds, getDistance } from './iso.js';
import { getFodderStageFromValue } from './renderer.js';

const MAP_W = CONFIG.MAP.WIDTH;
const MAP_H = CONFIG.MAP.HEIGHT;
const TOTAL_TILES = MAP_W * MAP_H;
const FOG = CONFIG.VISIBILITY.FOG_STATES;
const OVERLAY_KEYS = ['dep_1', 'dep_2', 'dep_3', 'dep_4'];
const COMMUNITY_TYPES = ['', 'homestead', 'village', 'town', 'city', 'metropolis'];

const TERRAIN_ENCODE = ['water', 'plain', 'pasture', 'hill', 'mountain'];
const OVERLAY_ENCODE = [null, 'fenced', 'walled', 'community'];

export function tileKey(col, row) {
  return row * MAP_W + col;
}

export function keyToCoords(key) {
  return {
    col: key % MAP_W,
    row: Math.floor(key / MAP_W)
  };
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function formatShepherdCode(counter) {
  const n = Math.max(0, Math.min(CONFIG.SHEPHERD.MAX_CODES - 1, Math.floor(counter)));
  return n.toString(36).toUpperCase().padStart(2, '0');
}

function randomFlip(rng = Math.random) {
  return rng() < 0.5;
}

function pickTerrainVariantSafe(type, rng = Math.random) {
  if (!assets.ready) return 0;
  const count = assets.getTerrainCount(type);
  if (count <= 1) return 0;
  const key = type === 'pasture' && !assets.terrain.pasture ? 'plain' : type;
  const list = assets.terrain[key] || [];
  const realIndices = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && !list[i].isPlaceholder) realIndices.push(i);
  }
  if (realIndices.length > 0) {
    return realIndices[Math.floor(rng() * realIndices.length)];
  }
  return Math.floor(rng() * count);
}

function pickOverlayVariantSafe(overlayKey, rng = Math.random) {
  if (!assets.ready) return 0;
  const count = assets.getOverlayCount(overlayKey);
  if (count <= 1) return 0;
  const list = assets.overlays[overlayKey] || [];
  const realIndices = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && !list[i].isPlaceholder) realIndices.push(i);
  }
  if (realIndices.length > 0) {
    return realIndices[Math.floor(rng() * realIndices.length)];
  }
  return Math.floor(rng() * count);
}

function pickUnitVariantSafe(unitType, rng = Math.random) {
  if (!assets.ready) return 0;
  const count = assets.getUnitCount(unitType);
  if (count <= 1) return 0;
  const list = assets.units[unitType] || [];
  const realIndices = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && !list[i].isPlaceholder) realIndices.push(i);
  }
  if (realIndices.length > 0) {
    return realIndices[Math.floor(rng() * realIndices.length)];
  }
  return Math.floor(rng() * count);
}

export function createTileData(col, row, terrain, fodder = CONFIG.FODDER.MAX, rng = Math.random) {
  const isBorder = col === 0 || row === 0 || col === MAP_W - 1 || row === MAP_H - 1;
  const finalTerrain = isBorder ? 'water' : terrain;
  const isGrazeable = finalTerrain === 'plain' || finalTerrain === 'pasture';
  const finalFodder = isGrazeable ? clamp(Math.round(fodder), 0, CONFIG.FODDER.MAX) : 0;

  return {
    col,
    row,
    terrain: finalTerrain,
    variant: pickTerrainVariantSafe(finalTerrain, rng),
    flip: randomFlip(rng),
    fodder: finalFodder,
    fodderStage: isGrazeable ? getFodderStageFromValue(finalFodder) : 0,
    overlayVariants: isGrazeable
      ? OVERLAY_KEYS.map((k) => pickOverlayVariantSafe(k, rng))
      : [0, 0, 0, 0],
    overlayFlips: isGrazeable
      ? OVERLAY_KEYS.map(() => randomFlip(rng))
      : [false, false, false, false],
    overlay: null,
    featureVariant: 0,
    featureFlip: false,
    fortHits: 0,
    unitIds: [],
    community: null
  };
}

function encodeSnapshot(snap) {
  if (!snap) return null;
  const tIdx = TERRAIN_ENCODE.indexOf(snap.terrain);
  const oIdx = OVERLAY_ENCODE.indexOf(snap.overlay || null);
  return [
    tIdx >= 0 ? tIdx : 1,
    snap.variant || 0,
    snap.flip ? 1 : 0,
    snap.fodderStage || 0,
    snap.overlayVariant || 0,
    snap.overlayFlip ? 1 : 0,
    oIdx >= 0 ? oIdx : 0,
    snap.featureVariant || 0,
    snap.featureFlip ? 1 : 0,
    snap.fortHits || 0,
    snap.communityTier || 0,
    snap.clusterId ?? null,
    snap.clusterName ?? null
  ];
}

function decodeSnapshot(arr) {
  if (!arr) return null;
  return {
    fogState: FOG.TRANSPARENT,
    terrain: TERRAIN_ENCODE[arr[0]] || 'plain',
    variant: arr[1] || 0,
    flip: Boolean(arr[2]),
    fodderStage: arr[3] || 0,
    overlayVariant: arr[4] || 0,
    overlayFlip: Boolean(arr[5]),
    overlay: OVERLAY_ENCODE[arr[6]] || null,
    featureVariant: arr[7] || 0,
    featureFlip: Boolean(arr[8]),
    fortHits: arr[9] || 0,
    communityTier: arr[10] || 0,
    clusterId: arr[11] ?? null,
    clusterName: arr[12] ?? null
  };
}

function encodeFogArray(uint8) {
  let str = '';
  for (let i = 0; i < uint8.length; i++) {
    str += String(uint8[i]);
  }
  return str;
}

function decodeFogArray(str) {
  const arr = new Uint8Array(TOTAL_TILES);
  if (typeof str === 'string') {
    const len = Math.min(str.length, TOTAL_TILES);
    for (let i = 0; i < len; i++) {
      arr[i] = str.charCodeAt(i) - 48;
    }
  }
  return arr;
}

export class GameState {
  constructor(options = {}) {
    this.width = MAP_W;
    this.height = MAP_H;
    this.seed = options.seed ?? Date.now();
    this.turn = 1;
    this.fogEnabled = options.fogEnabled ?? true;
    this.sandboxMode = false;
    this.victory = null;
    this.nextUnitId = 1;
    this.nextClusterId = 1;

    this.usedConlangNames = new Set();
    this.clusters = {};
    this.units = [];
    this.unitMap = new Map();

    this.clans = CONFIG.CLANS.LIST.map((cfg) => ({
      id: cfg.id,
      name: cfg.name,
      isAI: cfg.isAI,
      color: cfg.color,
      personality: cfg.personality,
      shepherdCodeCounter: 0,
      honor: 0,
      brutality: 0,
      unitIds: [],
      cachedLivestockCount: 0,
      herdHoldTurns: 0,
      eliminated: false
    }));

    this.tiles = new Array(TOTAL_TILES);
    for (let row = 0; row < MAP_H; row++) {
      for (let col = 0; col < MAP_W; col++) {
        this.tiles[tileKey(col, row)] = createTileData(col, row, 'plain', CONFIG.FODDER.MAX);
      }
    }

    // Per-clan fog state and sparse last-seen snapshots (prevents fog leaks)
    this.fogStates = {};
    this.snapshots = {};
    this.activeFogKeys = {};
    for (const clan of this.clans) {
      this.fogStates[clan.id] = new Uint8Array(TOTAL_TILES);
      this.snapshots[clan.id] = Object.create(null);
      this.activeFogKeys[clan.id] = new Set();
    }
  }

  getTile(col, row) {
    if (!inBounds(col, row)) return null;
    return this.tiles[tileKey(col, row)];
  }

  getTileByKey(key) {
    if (key < 0 || key >= TOTAL_TILES) return null;
    return this.tiles[key];
  }

  getClan(clanId) {
    if (typeof clanId !== 'number') return null;
    return this.clans.find((c) => c.id === clanId) || null;
  }

  getUnit(unitId) {
    return this.unitMap.get(unitId) || null;
  }

  getUnitsAt(col, row) {
    const tile = this.getTile(col, row);
    if (!tile || tile.unitIds.length === 0) return [];
    const result = [];
    for (let i = 0; i < tile.unitIds.length; i++) {
      const unit = this.unitMap.get(tile.unitIds[i]);
      if (unit) result.push(unit);
    }
    return result;
  }

  getClanUnits(clanId, filterType = null) {
    const clan = this.getClan(clanId);
    if (!clan) return [];
    const result = [];
    for (let i = 0; i < clan.unitIds.length; i++) {
      const u = this.unitMap.get(clan.unitIds[i]);
      if (u && (!filterType || u.type === filterType)) {
        result.push(u);
      }
    }
    return result;
  }

  getClanWealth(clanId) {
    let total = 0;
    const carts = this.getClanUnits(clanId, 'utilityCart');
    for (let i = 0; i < carts.length; i++) {
      total += carts[i].wealth || 0;
    }
    return total;
  }

  getClanLivestockCount(clanId) {
    const clan = this.getClan(clanId);
    return clan ? clan.cachedLivestockCount : 0;
  }

  recomputeLivestockCount(clanId) {
    const clan = this.getClan(clanId);
    if (!clan) return 0;
    let count = 0;
    for (let i = 0; i < clan.unitIds.length; i++) {
      const u = this.unitMap.get(clan.unitIds[i]);
      if (u && u.type === 'livestock') count += 1;
    }
    clan.cachedLivestockCount = count;
    return count;
  }

  setTileTerrain(col, row, terrain, fodder = CONFIG.FODDER.MAX, rng = Math.random) {
    const tile = this.getTile(col, row);
    if (!tile) return null;

    const isBorder = col === 0 || row === 0 || col === MAP_W - 1 || row === MAP_H - 1;
    const finalTerrain = isBorder ? 'water' : terrain;
    const isGrazeable = finalTerrain === 'plain' || finalTerrain === 'pasture';

    tile.terrain = finalTerrain;
    tile.variant = pickTerrainVariantSafe(finalTerrain, rng);
    tile.flip = randomFlip(rng);

    if (isGrazeable) {
      tile.fodder = clamp(Math.round(fodder), 0, CONFIG.FODDER.MAX);
      tile.fodderStage = getFodderStageFromValue(tile.fodder);
      tile.overlayVariants = OVERLAY_KEYS.map((k) => pickOverlayVariantSafe(k, rng));
      tile.overlayFlips = OVERLAY_KEYS.map(() => randomFlip(rng));
    } else {
      tile.fodder = 0;
      tile.fodderStage = 0;
      tile.overlay = null;
      tile.fortHits = 0;
      tile.community = null;
    }

    this.refreshActiveSnapshotsForTile(col, row);
    return tile;
  }

  setTileFodder(col, row, value) {
    const tile = this.getTile(col, row);
    if (!tile) return null;
    if (tile.terrain !== 'plain' && tile.terrain !== 'pasture') return tile;

    tile.fodder = clamp(Math.round(value), 0, CONFIG.FODDER.MAX);
    tile.fodderStage = getFodderStageFromValue(tile.fodder);
    this.refreshActiveSnapshotsForTile(col, row);
    return tile;
  }

  setTileOverlay(col, row, overlay, options = {}, rng = Math.random) {
    const tile = this.getTile(col, row);
    if (!tile) return null;

    if (!overlay || overlay === 'none') {
      tile.overlay = null;
      tile.featureVariant = 0;
      tile.featureFlip = false;
      tile.fortHits = 0;
      tile.community = null;
      this.refreshActiveSnapshotsForTile(col, row);
      return tile;
    }

    if (overlay === 'fenced' || overlay === 'walled') {
      tile.overlay = overlay;
      tile.featureVariant = options.featureVariant ?? pickTerrainVariantSafe(overlay, rng);
      tile.featureFlip = options.featureFlip ?? randomFlip(rng);
      tile.fortHits = options.fortHits ?? CONFIG.MOVEMENT.FORT_HITS[overlay];
      tile.community = null;
    } else if (overlay === 'community') {
      const tier = clamp(options.tier ?? 1, 1, 5);
      const typeKey = COMMUNITY_TYPES[tier] || 'homestead';
      tile.overlay = 'community';
      tile.featureVariant = options.featureVariant ?? pickTerrainVariantSafe(typeKey, rng);
      tile.featureFlip = options.featureFlip ?? randomFlip(rng);
      tile.fortHits = 0;
      tile.community = {
        clusterId: options.clusterId ?? null,
        clusterName: options.clusterName ?? null,
        tier,
        wealth: options.wealth ?? CONFIG.COMMUNITIES.MAX_WEALTH_BY_TIER[tier],
        defenders: options.defenders ?? CONFIG.COMMUNITIES.MAX_DEFENDERS_BY_TIER[tier],
        lastRaidedTurn: options.lastRaidedTurn ?? -1,
        tributaryClanId: options.tributaryClanId ?? null,
        tributaryTurns: options.tributaryTurns ?? 0
      };
    }

    this.refreshActiveSnapshotsForTile(col, row);
    return tile;
  }

  createCluster(memberKeys = []) {
    const id = this.nextClusterId++;
    const uniqueKeys = Array.from(new Set(memberKeys));
    let highestTier = 1;

    const cluster = {
      id,
      memberKeys: uniqueKeys,
      highestTier: 1,
      name: null,
      pattern: null
    };
    this.clusters[id] = cluster;

    for (let i = 0; i < uniqueKeys.length; i++) {
      const tile = this.getTileByKey(uniqueKeys[i]);
      if (tile && tile.community) {
        tile.community.clusterId = id;
        if (tile.community.tier > highestTier) highestTier = tile.community.tier;
      }
    }
    cluster.highestTier = highestTier;
    return cluster;
  }

  setClusterName(clusterId, name, pattern = null) {
    const cluster = this.clusters[clusterId];
    if (!cluster || !name) return false;
    cluster.name = name;
    cluster.pattern = pattern;
    this.usedConlangNames.add(name);

    for (let i = 0; i < cluster.memberKeys.length; i++) {
      const tile = this.getTileByKey(cluster.memberKeys[i]);
      if (tile && tile.community) {
        tile.community.clusterName = name;
        this.refreshActiveSnapshotsForTile(tile.col, tile.row);
      }
    }
    return true;
  }

  allocateShepherdCode(clanId) {
    const clan = this.getClan(clanId);
    if (!clan) return null;
    if (clan.shepherdCodeCounter >= CONFIG.SHEPHERD.MAX_CODES) {
      return null;
    }
    const code = formatShepherdCode(clan.shepherdCodeCounter);
    clan.shepherdCodeCounter += 1;
    return code;
  }

  addUnit(type, ownerId, col, row, extras = {}, rng = Math.random) {
    const tile = this.getTile(col, row);
    if (!tile) return null;

    const stats = CONFIG.UNITS.STATS[type] || { maxHp: 80, attack: 0, defense: 0 };
    const isMobile = type !== 'unpackedTent' && type !== 'communityDefender';
    const maxMp = isMobile ? CONFIG.MOVEMENT.MAX_MP : 0;

    const unit = {
      id: this.nextUnitId++,
      type,
      ownerId,
      col,
      row,
      variant: extras.variant ?? pickUnitVariantSafe(type, rng),
      flip: extras.flip ?? false,
      hp: extras.hp ?? stats.maxHp,
      maxHp: extras.maxHp ?? stats.maxHp,
      mp: extras.mp ?? maxMp,
      maxMp,
      actionSpent: Boolean(extras.actionSpent),
      los: extras.los ?? (CONFIG.VISIBILITY.LOS[type] ?? 2)
    };

    if (type === 'shepherd') {
      unit.designation = extras.designation ?? this.allocateShepherdCode(ownerId);
      unit.effectRadius = extras.effectRadius ?? CONFIG.SHEPHERD.EFFECT_RADIUS;
      unit.tetheredIds = [];
    } else if (type === 'livestock') {
      unit.shepherdId = null;
      unit.designation = null;
      unit.ownerId = null;
      unit.offspringCooldown = extras.offspringCooldown ?? 0;
      unit.age = extras.age ?? 0;
    } else if (type === 'packedTent' || type === 'unpackedTent') {
      unit.toggleTurnsLeft = extras.toggleTurnsLeft ?? 0;
      unit.toggleTarget = extras.toggleTarget ?? null;
      unit.productionType = extras.productionType ?? null;
      unit.productionTurnsLeft = extras.productionTurnsLeft ?? 0;
      unit.productionPaused = Boolean(extras.productionPaused);
      unit.productionPaid = extras.productionPaid ?? 0;
    } else if (type === 'utilityCart') {
      unit.wealth = extras.wealth ?? 0;
      unit.maxCapacity = extras.maxCapacity ?? CONFIG.PRODUCTION.UTILITY_CART_CAPACITY;
      unit.buildingCart = Boolean(extras.buildingCart);
      unit.buildTurnsLeft = extras.buildTurnsLeft ?? 0;
      unit.buildCostPaid = extras.buildCostPaid ?? 0;
      if (unit.buildingCart) {
        unit.mp = 0;
        unit.maxMp = 0;
      }
    } else if (type === 'communityDefender') {
      unit.communityKey = extras.communityKey ?? tileKey(col, row);
    }

    this.units.push(unit);
    this.unitMap.set(unit.id, unit);
    tile.unitIds.push(unit.id);

    const ownerClan = this.getClan(unit.ownerId);
    if (ownerClan) {
      ownerClan.unitIds.push(unit.id);
    }

    if (type === 'livestock' && extras.shepherdId !== undefined && extras.shepherdId !== null) {
      this.rebindLivestock(unit.id, extras.shepherdId);
    } else if (type === 'livestock' && ownerClan) {
      ownerClan.cachedLivestockCount += 1;
    }

    return unit;
  }

  removeUnit(unitId) {
    const unit = this.unitMap.get(unitId);
    if (!unit) return false;

    // Orphan tethered livestock if a shepherd falls
    if (unit.type === 'shepherd' && Array.isArray(unit.tetheredIds)) {
      const orphaned = [...unit.tetheredIds];
      for (let i = 0; i < orphaned.length; i++) {
        this.rebindLivestock(orphaned[i], null);
      }
    }

    // Detach from shepherd if removing livestock
    if (unit.type === 'livestock' && unit.shepherdId !== null) {
      this.rebindLivestock(unit.id, null);
    }

    const tile = this.getTile(unit.col, unit.row);
    if (tile) {
      const idx = tile.unitIds.indexOf(unit.id);
      if (idx >= 0) tile.unitIds.splice(idx, 1);
    }

    const clan = this.getClan(unit.ownerId);
    if (clan) {
      const cIdx = clan.unitIds.indexOf(unit.id);
      if (cIdx >= 0) clan.unitIds.splice(cIdx, 1);
      if (unit.type === 'livestock') {
        this.recomputeLivestockCount(clan.id);
      }
    }

    this.unitMap.delete(unit.id);
    const uIdx = this.units.indexOf(unit);
    if (uIdx >= 0) this.units.splice(uIdx, 1);
    return true;
  }

  rebindLivestock(livestockId, newShepherdId) {
    const livestock = this.unitMap.get(livestockId);
    if (!livestock || livestock.type !== 'livestock') return false;

    const oldOwnerId = livestock.ownerId;
    const oldShepherd = livestock.shepherdId !== null ? this.unitMap.get(livestock.shepherdId) : null;

    if (oldShepherd && Array.isArray(oldShepherd.tetheredIds)) {
      const tIdx = oldShepherd.tetheredIds.indexOf(livestock.id);
      if (tIdx >= 0) oldShepherd.tetheredIds.splice(tIdx, 1);
    }

    if (oldOwnerId !== null && oldOwnerId !== undefined) {
      const oldClan = this.getClan(oldOwnerId);
      if (oldClan) {
        const cIdx = oldClan.unitIds.indexOf(livestock.id);
        if (cIdx >= 0) oldClan.unitIds.splice(cIdx, 1);
      }
    }

    if (newShepherdId === null || newShepherdId === undefined) {
      livestock.shepherdId = null;
      livestock.ownerId = null;
      livestock.designation = null;
      if (typeof oldOwnerId === 'number') this.recomputeLivestockCount(oldOwnerId);
      return true;
    }

    const newShepherd = this.unitMap.get(newShepherdId);
    if (!newShepherd || newShepherd.type !== 'shepherd') {
      livestock.shepherdId = null;
      livestock.ownerId = null;
      livestock.designation = null;
      if (typeof oldOwnerId === 'number') this.recomputeLivestockCount(oldOwnerId);
      return false;
    }

    livestock.shepherdId = newShepherd.id;
    livestock.ownerId = newShepherd.ownerId;
    livestock.designation = newShepherd.designation;

    if (!newShepherd.tetheredIds.includes(livestock.id)) {
      newShepherd.tetheredIds.push(livestock.id);
    }

    const newClan = this.getClan(newShepherd.ownerId);
    if (newClan && !newClan.unitIds.includes(livestock.id)) {
      newClan.unitIds.push(livestock.id);
    }

    if (typeof oldOwnerId === 'number') this.recomputeLivestockCount(oldOwnerId);
    if (typeof newShepherd.ownerId === 'number') this.recomputeLivestockCount(newShepherd.ownerId);
    return true;
  }

  transferUnitOwner(unitId, newOwnerId) {
    const unit = this.unitMap.get(unitId);
    if (!unit) return false;
    if (unit.type === 'livestock') {
      // Livestock ownership changes via shepherd tethering
      return this.rebindLivestock(unitId, null);
    }

    const oldClan = this.getClan(unit.ownerId);
    if (oldClan) {
      const idx = oldClan.unitIds.indexOf(unit.id);
      if (idx >= 0) oldClan.unitIds.splice(idx, 1);
    }

    unit.ownerId = newOwnerId;
    const newClan = this.getClan(newOwnerId);
    if (newClan && !newClan.unitIds.includes(unit.id)) {
      newClan.unitIds.push(unit.id);
    }

    if (unit.type === 'shepherd') {
      const newCode = this.allocateShepherdCode(newOwnerId);
      unit.designation = newCode;
      for (const lId of unit.tetheredIds) {
        this.rebindLivestock(lId, unit.id);
      }
    }
    return true;
  }

  getMovementOutcome(unit, targetTile) {
    if (!unit || !targetTile) return { allowed: false, nextMp: 0, reason: 'invalid' };
    if (unit.type === 'unpackedTent' || unit.type === 'communityDefender') {
      return { allowed: false, nextMp: unit.mp, reason: 'stationary' };
    }
    if (unit.type === 'utilityCart' && unit.buildingCart) {
      return { allowed: false, nextMp: 0, reason: 'building' };
    }
    if (unit.mp <= 0) {
      return { allowed: false, nextMp: 0, reason: 'no_mp' };
    }
    if (targetTile.terrain === 'water') {
      return { allowed: false, nextMp: unit.mp, reason: 'water' };
    }
    if (targetTile.overlay === 'fenced' || targetTile.overlay === 'walled') {
      return { allowed: false, nextMp: unit.mp, reason: 'fortified' };
    }

    if (targetTile.terrain === 'hill') {
      // Entering a hill with any MP > 0 succeeds and uses up to 3 MP
      return { allowed: true, nextMp: Math.max(0, unit.mp - CONFIG.MOVEMENT.COSTS.hill) };
    }
    if (targetTile.terrain === 'mountain') {
      // Entering a mountain with any MP > 0 succeeds and drains remaining MP to 0
      return { allowed: true, nextMp: 0 };
    }

    const cost = CONFIG.MOVEMENT.COSTS[targetTile.terrain] ?? 1;
    if (unit.mp < cost) {
      return { allowed: false, nextMp: unit.mp, reason: 'insufficient_mp' };
    }
    return { allowed: true, nextMp: unit.mp - cost };
  }

  moveUnit(unitId, toCol, toRow, forcedNextMp = null) {
    const unit = this.unitMap.get(unitId);
    const toTile = this.getTile(toCol, toRow);
    if (!unit || !toTile) return false;

    const fromTile = this.getTile(unit.col, unit.row);
    const oldScreenX = unit.col - unit.row;
    const newScreenX = toCol - toRow;

    if (fromTile) {
      const idx = fromTile.unitIds.indexOf(unit.id);
      if (idx >= 0) fromTile.unitIds.splice(idx, 1);
    }

    unit.col = toCol;
    unit.row = toRow;
    if (!toTile.unitIds.includes(unit.id)) {
      toTile.unitIds.push(unit.id);
    }

    if (newScreenX < oldScreenX) unit.flip = true;
    else if (newScreenX > oldScreenX) unit.flip = false;

    if (forcedNextMp !== null) {
      unit.mp = Math.max(0, forcedNextMp);
    }

    return true;
  }

  resetClanMovement(clanId) {
    const units = this.getClanUnits(clanId);
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const locked =
        u.type === 'unpackedTent' ||
        u.type === 'communityDefender' ||
        (u.type === 'utilityCart' && u.buildingCart);
      u.maxMp = locked ? 0 : CONFIG.MOVEMENT.MAX_MP;
      u.mp = u.maxMp;
      u.actionSpent = false;
    }
  }

  adjustClanReputation(clanId, honorDelta = 0, brutalityDelta = 0) {
    const clan = this.getClan(clanId);
    if (!clan) return null;
    clan.honor = clamp(clan.honor + honorDelta, CONFIG.REPUTATION.MIN, CONFIG.REPUTATION.MAX);
    clan.brutality = clamp(clan.brutality + brutalityDelta, CONFIG.REPUTATION.MIN, CONFIG.REPUTATION.MAX);
    return { honor: clan.honor, brutality: clan.brutality };
  }

  getUnitLos(unit) {
    if (!unit) return 0;
    const base = unit.los ?? CONFIG.VISIBILITY.LOS[unit.type] ?? 2;
    const tile = this.getTile(unit.col, unit.row);
    if (!tile) return base;
    if (tile.terrain === 'mountain') return base + CONFIG.VISIBILITY.MOUNTAIN_LOS_BONUS;
    if (tile.terrain === 'hill') return base + CONFIG.VISIBILITY.HILL_LOS_BONUS;
    return base;
  }

  captureSnapshot(clanId, col, row) {
    const tile = this.getTile(col, row);
    const snapMap = this.snapshots[clanId];
    if (!tile || !snapMap) return;

    const stage = tile.fodderStage || 0;
    snapMap[tileKey(col, row)] = {
      fogState: FOG.TRANSPARENT,
      terrain: tile.terrain,
      variant: tile.variant,
      flip: tile.flip,
      fodderStage: stage,
      overlayVariant: stage > 0 ? (tile.overlayVariants[stage - 1] ?? 0) : 0,
      overlayFlip: stage > 0 ? Boolean(tile.overlayFlips[stage - 1]) : false,
      overlay: tile.overlay,
      featureVariant: tile.featureVariant,
      featureFlip: tile.featureFlip,
      fortHits: tile.fortHits,
      communityTier: tile.community ? tile.community.tier : 0,
      clusterId: tile.community ? tile.community.clusterId : null,
      clusterName: tile.community ? tile.community.clusterName : null
    };
  }

  refreshActiveSnapshotsForTile(col, row) {
    const key = tileKey(col, row);
    for (let i = 0; i < this.clans.length; i++) {
      const cid = this.clans[i].id;
      const fogArr = this.fogStates[cid];
      if (fogArr && fogArr[key] === FOG.ACTIVE) {
        this.captureSnapshot(cid, col, row);
      }
    }
  }

  getFogState(clanId, col, row) {
    const fogArr = this.fogStates[clanId];
    if (!fogArr || !inBounds(col, row)) return FOG.OPAQUE;
    return fogArr[tileKey(col, row)];
  }

  getSnapshot(clanId, col, row) {
    if (!inBounds(col, row)) return null;
    const key = tileKey(col, row);
    const fogArr = this.fogStates[clanId];
    if (!fogArr) return null;

    const fogState = fogArr[key];
    if (fogState === FOG.OPAQUE) {
      return { fogState: FOG.OPAQUE };
    }
    if (fogState === FOG.ACTIVE) {
      return { fogState: FOG.ACTIVE };
    }

    const snap = this.snapshots[clanId]?.[key];
    if (!snap) return { fogState: FOG.OPAQUE };
    return { ...snap, fogState: FOG.TRANSPARENT };
  }

  recomputeVisibility(clanId) {
    const fogArr = this.fogStates[clanId];
    const oldActive = this.activeFogKeys[clanId];
    if (!fogArr || !oldActive) return;

    // Demote previously visible tiles to frozen Transparent Fog
    for (const key of oldActive) {
      fogArr[key] = FOG.TRANSPARENT;
    }

    const newActive = new Set();
    const units = this.getClanUnits(clanId);

    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      const radius = this.getUnitLos(unit);
      const minC = Math.max(0, unit.col - radius);
      const maxC = Math.min(MAP_W - 1, unit.col + radius);
      const minR = Math.max(0, unit.row - radius);
      const maxR = Math.min(MAP_H - 1, unit.row + radius);

      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          if (getDistance(unit.col, unit.row, c, r, 'chebyshev') <= radius) {
            const key = tileKey(c, r);
            if (!newActive.has(key)) {
              newActive.add(key);
              fogArr[key] = FOG.ACTIVE;
              this.captureSnapshot(clanId, c, r);
            }
          }
        }
      }
    }

    this.activeFogKeys[clanId] = newActive;
  }

  recomputeAllVisibility() {
    for (let i = 0; i < this.clans.length; i++) {
      this.recomputeVisibility(this.clans[i].id);
    }
  }

  serialize() {
    const compactTiles = new Array(TOTAL_TILES);
    for (let i = 0; i < TOTAL_TILES; i++) {
      const t = this.tiles[i];
      const tIdx = TERRAIN_ENCODE.indexOf(t.terrain);
      const oIdx = OVERLAY_ENCODE.indexOf(t.overlay || null);
      const isGrazeable = t.terrain === 'plain' || t.terrain === 'pasture';

      const entry = [
        tIdx >= 0 ? tIdx : 1,
        t.variant,
        t.flip ? 1 : 0,
        t.fodder
      ];

      if (isGrazeable || oIdx > 0) {
        const ovVars = t.overlayVariants;
        const ovFlips =
          (t.overlayFlips[0] ? 1 : 0) |
          (t.overlayFlips[1] ? 2 : 0) |
          (t.overlayFlips[2] ? 4 : 0) |
          (t.overlayFlips[3] ? 8 : 0);
        entry.push(ovVars[0], ovVars[1], ovVars[2], ovVars[3], ovFlips);
      }

      if (oIdx > 0) {
        entry.push(oIdx, t.featureVariant, t.featureFlip ? 1 : 0, t.fortHits);
        if (t.community) {
          entry.push([
            t.community.clusterId,
            t.community.clusterName,
            t.community.tier,
            t.community.wealth,
            t.community.defenders,
            t.community.lastRaidedTurn,
            t.community.tributaryClanId,
            t.community.tributaryTurns
          ]);
        }
      }

      compactTiles[i] = entry;
    }

    const serializedFog = {};
    const serializedSnapshots = {};
    for (const clan of this.clans) {
      serializedFog[clan.id] = encodeFogArray(this.fogStates[clan.id]);
      const encodedSnaps = {};
      const snapMap = this.snapshots[clan.id];
      for (const k of Object.keys(snapMap)) {
        encodedSnaps[k] = encodeSnapshot(snapMap[k]);
      }
      serializedSnapshots[clan.id] = encodedSnaps;
    }

    return {
      version: CONFIG.STORAGE.SAVE_VERSION,
      savedAt: Date.now(),
      seed: this.seed,
      turn: this.turn,
      fogEnabled: this.fogEnabled,
      sandboxMode: this.sandboxMode,
      victory: this.victory,
      nextUnitId: this.nextUnitId,
      nextClusterId: this.nextClusterId,
      usedConlangNames: Array.from(this.usedConlangNames),
      clusters: this.clusters,
      clans: this.clans.map((c) => ({
        id: c.id,
        name: c.name,
        isAI: c.isAI,
        color: c.color,
        personality: c.personality,
        shepherdCodeCounter: c.shepherdCodeCounter,
        honor: c.honor,
        brutality: c.brutality,
        herdHoldTurns: c.herdHoldTurns,
        eliminated: c.eliminated
      })),
      units: this.units.map((u) => ({
        ...u,
        tetheredIds: Array.isArray(u.tetheredIds) ? [...u.tetheredIds] : undefined
      })),
      tiles: compactTiles,
      fogStates: serializedFog,
      snapshots: serializedSnapshots
    };
  }

  static fromJSON(data) {
    if (!data || data.version !== CONFIG.STORAGE.SAVE_VERSION) {
      throw new Error('Incompatible or corrupted save data.');
    }

    const state = new GameState({ seed: data.seed, fogEnabled: data.fogEnabled });
    state.turn = data.turn ?? 1;
    state.sandboxMode = Boolean(data.sandboxMode);
    state.victory = data.victory ?? null;
    state.nextUnitId = data.nextUnitId ?? 1;
    state.nextClusterId = data.nextClusterId ?? 1;
    state.usedConlangNames = new Set(Array.isArray(data.usedConlangNames) ? data.usedConlangNames : []);
    state.clusters = data.clusters || {};

    state.clans = (data.clans || CONFIG.CLANS.LIST).map((c) => ({
      id: c.id,
      name: c.name,
      isAI: c.isAI,
      color: c.color,
      personality: c.personality,
      shepherdCodeCounter: c.shepherdCodeCounter ?? 0,
      honor: c.honor ?? 0,
      brutality: c.brutality ?? 0,
      unitIds: [],
      cachedLivestockCount: 0,
      herdHoldTurns: c.herdHoldTurns ?? 0,
      eliminated: Boolean(c.eliminated)
    }));

    for (let i = 0; i < TOTAL_TILES; i++) {
      const { col, row } = keyToCoords(i);
      const entry = data.tiles[i];
      const terrain = TERRAIN_ENCODE[entry[0]] || 'plain';
      const isGrazeable = terrain === 'plain' || terrain === 'pasture';
      const fodder = entry[3] ?? 0;

      const hasOvPack = entry.length >= 9;
      const ovMask = hasOvPack ? (entry[8] || 0) : 0;
      const oIdx = entry.length >= 10 ? (entry[9] || 0) : 0;
      const overlay = OVERLAY_ENCODE[oIdx] || null;
      const commArr = entry.length >= 14 ? entry[13] : null;

      state.tiles[i] = {
        col,
        row,
        terrain,
        variant: entry[1] || 0,
        flip: Boolean(entry[2]),
        fodder,
        fodderStage: isGrazeable ? getFodderStageFromValue(fodder) : 0,
        overlayVariants: hasOvPack
          ? [entry[4] || 0, entry[5] || 0, entry[6] || 0, entry[7] || 0]
          : [0, 0, 0, 0],
        overlayFlips: hasOvPack
          ? [Boolean(ovMask & 1), Boolean(ovMask & 2), Boolean(ovMask & 4), Boolean(ovMask & 8)]
          : [false, false, false, false],
        overlay,
        featureVariant: oIdx > 0 ? (entry[10] || 0) : 0,
        featureFlip: oIdx > 0 ? Boolean(entry[11]) : false,
        fortHits: oIdx > 0 ? (entry[12] || 0) : 0,
        unitIds: [],
        community: commArr
          ? {
              clusterId: commArr[0],
              clusterName: commArr[1],
              tier: commArr[2],
              wealth: commArr[3],
              defenders: commArr[4],
              lastRaidedTurn: commArr[5],
              tributaryClanId: commArr[6],
              tributaryTurns: commArr[7]
            }
          : null
      };
    }

    state.units = [];
    state.unitMap = new Map();
    for (const rawUnit of data.units || []) {
      const unit = {
        ...rawUnit,
        tetheredIds: Array.isArray(rawUnit.tetheredIds) ? [...rawUnit.tetheredIds] : undefined
      };
      state.units.push(unit);
      state.unitMap.set(unit.id, unit);

      const tile = state.getTile(unit.col, unit.row);
      if (tile && !tile.unitIds.includes(unit.id)) {
        tile.unitIds.push(unit.id);
      }

      const clan = state.getClan(unit.ownerId);
      if (clan && !clan.unitIds.includes(unit.id)) {
        clan.unitIds.push(unit.id);
      }
    }

    for (const clan of state.clans) {
      state.recomputeLivestockCount(clan.id);

      const fogArr = decodeFogArray(data.fogStates?.[clan.id]);
      state.fogStates[clan.id] = fogArr;

      const activeSet = new Set();
      for (let i = 0; i < TOTAL_TILES; i++) {
        if (fogArr[i] === FOG.ACTIVE) activeSet.add(i);
      }
      state.activeFogKeys[clan.id] = activeSet;

      const rawSnaps = data.snapshots?.[clan.id] || {};
      const snapMap = Object.create(null);
      for (const k of Object.keys(rawSnaps)) {
        const decoded = decodeSnapshot(rawSnaps[k]);
        if (decoded) snapMap[k] = decoded;
      }
      state.snapshots[clan.id] = snapMap;
    }

    return state;
  }
}
