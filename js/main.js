import { CONFIG } from './config.js';
import { assets } from './assets.js';
import {
  createCamera,
  resizeCamera,
  centerCameraOnTile,
  inBounds,
  screenToWorld,
  worldToGridFloat
} from './iso.js';
import { Renderer, getFodderStageFromValue } from './renderer.js';
import { InputController } from './input.js';
import { generateWorld, applyWorldToState } from './mapGenerator.js';
import { GameState, tileKey } from './state.js';

const MAP_W = CONFIG.MAP.WIDTH;
const MAP_H = CONFIG.MAP.HEIGHT;
const FOG = CONFIG.VISIBILITY.FOG_STATES;
const SHOWCASE_CENTER = { col: 80, row: 79 };
const OVERLAY_KEYS = ['dep_1', 'dep_2', 'dep_3', 'dep_4'];
const COMMUNITY_TYPES = ['', 'homestead', 'village', 'town', 'city', 'metropolis'];
const STAGE_TEST_VALUES = [100, 70, 48, 18, 0];
const DIRS_8 = [
  [0, -1], [1, 0], [0, 1], [-1, 0],
  [1, -1], [1, 1], [-1, 1], [-1, -1]
];

const dom = {
  viewport: document.getElementById('viewport'),
  gameCanvas: document.getElementById('gameCanvas'),
  unitLayer: document.getElementById('unitLayer'),
  labelLayer: document.getElementById('labelLayer'),
  statTurn: document.getElementById('statTurn'),
  statWealth: document.getElementById('statWealth'),
  statHerd: document.getElementById('statHerd'),
  statCursor: document.getElementById('statCursor'),
  btnZoomOut: document.getElementById('btnZoomOut'),
  btnZoomReset: document.getElementById('btnZoomReset'),
  btnZoomIn: document.getElementById('btnZoomIn'),
  btnSaveLoad: document.getElementById('btnSaveLoad'),
  btnEndTurn: document.getElementById('btnEndTurn'),
  debugPanel: document.getElementById('debugPanel'),
  minimapWrap: document.getElementById('minimapWrap'),
  minimapCanvas: document.getElementById('minimapCanvas'),
  selectionPanel: document.getElementById('selectionPanel'),
  toastContainer: document.getElementById('toastContainer'),
  loadingOverlay: document.getElementById('loadingOverlay'),
  loadingStatus: document.getElementById('loadingStatus'),
  loadingBar: document.getElementById('loadingBar')
};

const appState = {
  state: null,
  camera: null,
  renderer: null,
  input: null,
  mode: 'procedural',
  mapSeed: '',
  clanSpawns: [],
  settlements: [],
  homeFocus: { col: 80, row: 80 },
  hoveredTile: null,
  selectedTile: null,
  showGrid: false,
  showUnits: true,
  previewFog: false,
  brushMode: 'inspect',
  needsRender: true,
  lastFrameTime: 0,
  rafId: null,
  minimapBase: null,
  minimapCtx: null,
  minimapDragging: false,
  ui: {
    modeBadge: null,
    statsEl: null,
    seedInput: null,
    fodderLabel: null,
    fodderSlider: null,
    clanButtonsWrap: null,
    toggleModeBtn: null,
    gridBtn: null,
    fogBtn: null
  }
};

function randomFlip() {
  return Math.random() < 0.5;
}

function pickTerrainVariantSafe(type) {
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
    return realIndices[Math.floor(Math.random() * realIndices.length)];
  }
  return Math.floor(Math.random() * count);
}

function pickOverlayVariantSafe(overlayKey) {
  if (!assets.ready) return 0;
  const count = assets.getOverlayCount(overlayKey);
  if (count <= 1) return 0;
  const list = assets.overlays[overlayKey] || [];
  const realIndices = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && !list[i].isPlaceholder) realIndices.push(i);
  }
  if (realIndices.length > 0) {
    return realIndices[Math.floor(Math.random() * realIndices.length)];
  }
  return Math.floor(Math.random() * count);
}

function hexToRgb(hex) {
  const clean = String(hex || '#6b9c4a').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((ch) => ch + ch).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function parseSeedInput(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (/^-?\d+$/.test(trimmed)) {
    return Math.abs(parseInt(trimmed, 10)) >>> 0;
  }
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function isPlainLike(tile) {
  return Boolean(tile && (tile.terrain === 'plain' || tile.terrain === 'pasture') && !tile.overlay);
}

function isTileLiveVisible(col, row) {
  if (!appState.state) return false;
  if (!appState.state.fogEnabled) return true;
  return appState.state.getFogState(CONFIG.CLANS.PLAYER_ID, col, row) === FOG.ACTIVE;
}

function findOpenPlainTile(state, startCol, startRow, blocked = new Set()) {
  const startKey = tileKey(startCol, startRow);
  const startTile = state.getTile(startCol, startRow);
  if (isPlainLike(startTile) && !blocked.has(startKey)) {
    return { col: startCol, row: startRow };
  }

  const visited = new Set([startKey]);
  const queue = [{ col: startCol, row: startRow }];
  let head = 0;

  while (head < queue.length && head < 500) {
    const cur = queue[head++];
    for (const [dc, dr] of DIRS_8) {
      const nc = cur.col + dc;
      const nr = cur.row + dr;
      if (!inBounds(nc, nr)) continue;
      const key = tileKey(nc, nr);
      if (visited.has(key)) continue;
      visited.add(key);

      const tile = state.getTile(nc, nr);
      if (isPlainLike(tile) && !blocked.has(key)) {
        return { col: nc, row: nr };
      }
      if (tile && tile.terrain !== 'water') {
        queue.push({ col: nc, row: nr });
      }
    }
  }

  return { col: startCol, row: startRow };
}

function spawnStartingClan(state, clanId, anchorCol, anchorRow) {
  const roster = CONFIG.STARTING_ROSTER;
  const used = new Set();

  const takeSpot = (c, r) => {
    const spot = findOpenPlainTile(state, c, r, used);
    used.add(tileKey(spot.col, spot.row));
    return spot;
  };

  for (let i = 0; i < (roster.tentsUnpacked || 1); i++) {
    const pos = takeSpot(anchorCol + i, anchorRow);
    state.addUnit('unpackedTent', clanId, pos.col, pos.row);
  }

  for (let i = 0; i < (roster.tentsPacked || 0); i++) {
    const pos = takeSpot(anchorCol - 1 - i, anchorRow);
    state.addUnit('packedTent', clanId, pos.col, pos.row);
  }

  for (let i = 0; i < (roster.utilityCart || 0); i++) {
    const pos = takeSpot(anchorCol, anchorRow + 1);
    state.addUnit('utilityCart', clanId, pos.col, pos.row, {
      wealth: i === 0 ? roster.startingWealth : 0
    });
  }

  for (let i = 0; i < (roster.mountedWarrior || 0); i++) {
    const colOffset = (i % 2) === 0 ? -1 : 1;
    const rowOffset = Math.floor(i / 2) - 1;
    const pos = takeSpot(anchorCol + colOffset, anchorRow + rowOffset);
    state.addUnit('mountedWarrior', clanId, pos.col, pos.row);
  }

  const shepherds = [];
  const shepherdCount = roster.shepherd || 0;
  for (let i = 0; i < shepherdCount; i++) {
    const colOffset = i === 0 ? -2 : 2;
    const rowOffset = 2;
    const pos = takeSpot(anchorCol + colOffset, anchorRow + rowOffset);
    const shepherd = state.addUnit('shepherd', clanId, pos.col, pos.row);
    if (shepherd) shepherds.push(shepherd);
  }

  const totalLivestock = roster.livestock || 0;
  const perShepherd = roster.livestockPerShepherd || 4;
  const offsets = [[1, 0], [-1, 0], [0, 1], [1, 1]];

  for (let i = 0; i < totalLivestock; i++) {
    const groupIdx = shepherds.length > 0
      ? Math.min(shepherds.length - 1, Math.floor(i / perShepherd))
      : -1;
    const host = groupIdx >= 0
      ? shepherds[groupIdx]
      : { id: null, col: anchorCol, row: anchorRow + 2 };
    const [dc, dr] = offsets[i % offsets.length];
    const pos = findOpenPlainTile(state, host.col + dc, host.row + dr);

    state.addUnit('livestock', null, pos.col, pos.row, {
      shepherdId: host.id
    });
  }
}

function sanitizeTilesForGameState(state) {
  for (let i = 0; i < state.tiles.length; i++) {
    const tile = state.tiles[i];
    const col = i % MAP_W;
    const row = Math.floor(i / MAP_W);
    tile.col = col;
    tile.row = row;

    // Remove flat legacy fields that applyWorldToState copies from mapGenerator.js
    delete tile.communityTier;
    delete tile.clusterId;
    delete tile.clusterName;
    delete tile.tributaryTurns;

    if (!Array.isArray(tile.unitIds)) tile.unitIds = [];
    tile.community = null;

    if (tile.overlay === 'community') {
      tile.overlay = null;
      tile.featureVariant = 0;
      tile.featureFlip = false;
      tile.fortHits = 0;
    }

    const isBorder = col === 0 || row === 0 || col === MAP_W - 1 || row === MAP_H - 1;
    if (isBorder) {
      tile.terrain = 'water';
      tile.overlay = null;
      tile.fortHits = 0;
    }

    const terrainCount = assets.ready ? assets.getTerrainCount(tile.terrain) : 1;
    if (!Number.isInteger(tile.variant) || tile.variant < 0 || (terrainCount > 0 && tile.variant >= terrainCount)) {
      tile.variant = pickTerrainVariantSafe(tile.terrain);
    }

    if (tile.terrain === 'plain' || tile.terrain === 'pasture') {
      const val = Number.isFinite(tile.fodder) ? tile.fodder : CONFIG.FODDER.MAX;
      tile.fodder = Math.max(0, Math.min(CONFIG.FODDER.MAX, Math.round(val)));
      tile.fodderStage = getFodderStageFromValue(tile.fodder);
      if (!Array.isArray(tile.overlayVariants) || tile.overlayVariants.length < OVERLAY_KEYS.length) {
        tile.overlayVariants = OVERLAY_KEYS.map((key) => pickOverlayVariantSafe(key));
      }
      if (!Array.isArray(tile.overlayFlips) || tile.overlayFlips.length < OVERLAY_KEYS.length) {
        tile.overlayFlips = OVERLAY_KEYS.map(() => randomFlip());
      }
    } else {
      tile.fodder = 0;
      tile.fodderStage = 0;
      tile.overlayVariants = [0, 0, 0, 0];
      tile.overlayFlips = [false, false, false, false];
    }
  }
}

function createProceduralState(rawSeed = '') {
  const parsedSeed = parseSeedInput(rawSeed);
  const world = generateWorld(parsedSeed !== null ? { seed: parsedSeed } : undefined);
  if (!world) {
    throw new Error('World generator failed to produce a valid map.');
  }

  const state = new GameState({
    seed: world.seed ?? parsedSeed ?? Date.now(),
    fogEnabled: appState.previewFog
  });

  const applied = applyWorldToState(state, world) || {};
  sanitizeTilesForGameState(state);

  const clanSpawns = applied.clanSpawns || world.clanSpawns || [];
  const settlements = applied.settlements || world.settlements || [];
  const stats = applied.stats || world.stats || null;
  if (stats) {
    console.info('Steppe Nomad world stats:', stats);
  }

  for (const s of settlements) {
    const tier = s.tier || 1;
    const defenderCount = Math.max(
      0,
      Math.floor(Number(s.defenders ?? CONFIG.COMMUNITIES.MAX_DEFENDERS_BY_TIER[tier]) || 0)
    );
    const featureVariant = Number.isInteger(s.featureVariant) && s.featureVariant >= 0
      ? s.featureVariant
      : undefined;
    const featureFlip = typeof s.featureFlip === 'boolean'
      ? s.featureFlip
      : undefined;

    state.setTileOverlay(s.col, s.row, 'community', {
      tier,
      wealth: s.wealth,
      defenders: defenderCount,
      featureVariant,
      featureFlip
    });

    const commKey = tileKey(s.col, s.row);
    for (let i = 0; i < defenderCount; i++) {
      state.addUnit('communityDefender', 'community', s.col, s.row, {
        communityKey: commKey
      });
    }
  }

  for (const spawn of clanSpawns) {
    const clanId = spawn.clanId ?? spawn.id ?? 0;
    spawnStartingClan(state, clanId, spawn.col, spawn.row);
  }

  state.recomputeAllVisibility();

  const playerSpawn = clanSpawns.find((sp) => (sp.clanId ?? sp.id) === CONFIG.CLANS.PLAYER_ID);
  appState.mode = 'procedural';
  appState.mapSeed = state.seed;
  appState.clanSpawns = clanSpawns;
  appState.settlements = settlements;
  appState.homeFocus = playerSpawn
    ? { col: playerSpawn.col, row: playerSpawn.row }
    : SHOWCASE_CENTER;

  return state;
}

function createPhase1TestState() {
  const state = new GameState({
    seed: 'showcase',
    fogEnabled: appState.previewFog
  });

  for (let row = 0; row < MAP_H; row++) {
    for (let col = 0; col < MAP_W; col++) {
      let terrain = 'plain';
      let fodder = CONFIG.FODDER.MAX;
      const roll = Math.random();

      if (roll < 0.015) terrain = 'water';
      else if (roll < 0.035) terrain = 'mountain';
      else if (roll < 0.095) terrain = 'hill';
      else {
        const fodderRoll = Math.random();
        if (fodderRoll < 0.06) fodder = 70;
        else if (fodderRoll < 0.1) fodder = 48;
        else if (fodderRoll < 0.13) fodder = 18;
        else if (fodderRoll < 0.145) fodder = 0;
      }

      state.setTileTerrain(col, row, terrain, fodder);
    }
  }

  for (let row = 72; row <= 84; row++) {
    for (let col = 72; col <= 86; col++) {
      state.setTileTerrain(col, row, 'plain', CONFIG.FODDER.MAX);
    }
  }

  const hillCoords = [
    [73, 73], [74, 73], [75, 72], [76, 73], [73, 74],
    [75, 74], [76, 74], [73, 75], [74, 75], [75, 75]
  ];
  for (const [c, r] of hillCoords) {
    state.setTileTerrain(c, r, 'hill', 0);
  }
  state.setTileTerrain(74, 74, 'mountain', 0);
  state.setTileTerrain(75, 73, 'mountain', 0);

  const pondCoords = [
    [74, 78], [75, 78], [76, 78], [75, 79], [76, 79], [74, 79]
  ];
  for (const [c, r] of pondCoords) {
    state.setTileTerrain(c, r, 'water', 0);
  }

  STAGE_TEST_VALUES.forEach((fodderVal, idx) => {
    state.setTileTerrain(79 + idx, 78, 'plain', fodderVal);
  });

  state.setTileOverlay(80, 79, 'fenced', { fortHits: 2 });
  state.setTileOverlay(81, 79, 'fenced', { fortHits: 1 });
  state.setTileOverlay(82, 79, 'walled', { fortHits: 3 });
  state.setTileOverlay(83, 79, 'walled', { fortHits: 2 });

  state.setTileOverlay(79, 75, 'community', { tier: 1 });
  state.setTileOverlay(80, 75, 'community', { tier: 2 });

  state.setTileOverlay(81, 75, 'community', {
    tier: 3,
    tributaryClanId: CONFIG.CLANS.PLAYER_ID,
    tributaryTurns: 8
  });
  const c1 = state.createCluster([tileKey(81, 75)]);
  state.setClusterName(c1.id, 'Friþ-aküw', 'CCVC-VCVC');

  state.setTileOverlay(82, 75, 'community', { tier: 4 });
  const c2 = state.createCluster([tileKey(82, 75)]);
  state.setClusterName(c2.id, 'Glat-ijül', 'CCVC-VCVC');

  state.setTileOverlay(83, 75, 'community', { tier: 5 });
  const c3 = state.createCluster([tileKey(83, 75)]);
  state.setClusterName(c3.id, 'Ştir-þan', 'CCVC-CVC');

  state.addUnit('unpackedTent', 0, 78, 81);
  state.addUnit('packedTent', 0, 79, 81);
  state.addUnit('utilityCart', 0, 80, 81, { wealth: CONFIG.STARTING_ROSTER.startingWealth });
  state.addUnit('mountedWarrior', 0, 81, 81, { hp: 100 });
  state.addUnit('mountedWarrior', 0, 81, 81, { hp: 72 });
  const playerShepherd = state.addUnit('shepherd', 0, 82, 81);
  state.addUnit('livestock', null, 83, 81, { shepherdId: playerShepherd.id, hp: 40 });
  state.addUnit('livestock', null, 83, 81, { shepherdId: playerShepherd.id, hp: 32 });
  state.addUnit('livestock', null, 84, 81);
  state.addUnit('shepherd', 1, 82, 83, { designation: '0A' });
  state.addUnit('communityDefender', 'community', 81, 76, {
    communityKey: tileKey(81, 75)
  });

  state.recomputeAllVisibility();

  appState.mode = 'showcase';
  appState.mapSeed = 'showcase';
  appState.clanSpawns = [{ clanId: 0, col: 80, row: 81 }];
  appState.settlements = [
    { col: 79, row: 75, tier: 1 },
    { col: 80, row: 75, tier: 2 },
    { col: 81, row: 75, tier: 3 },
    { col: 82, row: 75, tier: 4 },
    { col: 83, row: 75, tier: 5 }
  ];
  appState.homeFocus = SHOWCASE_CENTER;

  return state;
}

function getTerrainColor(terrain, fodderStage, overlay) {
  if (overlay === 'community') return hexToRgb('#e2b857');
  if (overlay === 'fenced') return hexToRgb('#9c7844');
  if (overlay === 'walled') return hexToRgb('#b2aea8');

  if (terrain === 'plain' || terrain === 'pasture') {
    const stageColors = ['#6b9c4a', '#7c9d4e', '#928f4d', '#8c7244', '#6b4a2a'];
    return hexToRgb(stageColors[fodderStage] || stageColors[0]);
  }
  return hexToRgb(CONFIG.PLACEHOLDER_COLORS[terrain] || '#6b9c4a');
}

function getMinimapColor(tile) {
  return getTerrainColor(tile.terrain, tile.fodderStage, tile.overlay);
}

function getFogMinimapColor(state, idx) {
  const playerId = CONFIG.CLANS.PLAYER_ID;
  const fogState = state.fogStates[playerId][idx];
  if (fogState === FOG.OPAQUE) return [12, 16, 22];
  if (fogState === FOG.ACTIVE) return getMinimapColor(state.tiles[idx]);

  const snap = state.snapshots[playerId][idx];
  if (!snap) return [12, 16, 22];
  const [r, g, b] = getTerrainColor(snap.terrain, snap.fodderStage, snap.overlay);
  return [Math.round(r * 0.45), Math.round(g * 0.45), Math.round(b * 0.45)];
}

function initMinimap() {
  if (!dom.minimapCanvas) return;
  dom.minimapCanvas.width = MAP_W;
  dom.minimapCanvas.height = MAP_H;
  dom.minimapCanvas.style.cursor = 'crosshair';
  appState.minimapCtx = dom.minimapCanvas.getContext('2d');

  appState.minimapBase = document.createElement('canvas');
  appState.minimapBase.width = MAP_W;
  appState.minimapBase.height = MAP_H;

  const jumpFromEvent = (e) => {
    if (!appState.camera) return;
    const rect = dom.minimapCanvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * MAP_W;
    const my = ((e.clientY - rect.top) / Math.max(1, rect.height)) * MAP_H;
    const col = Math.max(0, Math.min(MAP_W - 1, Math.round(mx)));
    const row = Math.max(0, Math.min(MAP_H - 1, Math.round(my)));
    centerCameraOnTile(appState.camera, col, row);
    markDirty();
  };

  dom.minimapCanvas.addEventListener('pointerdown', (e) => {
    appState.minimapDragging = true;
    try {
      dom.minimapCanvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    jumpFromEvent(e);
  });

  dom.minimapCanvas.addEventListener('pointermove', (e) => {
    if (!appState.minimapDragging) return;
    jumpFromEvent(e);
  });

  const endDrag = () => {
    appState.minimapDragging = false;
  };
  dom.minimapCanvas.addEventListener('pointerup', endDrag);
  dom.minimapCanvas.addEventListener('pointercancel', endDrag);

  if (dom.minimapWrap) {
    dom.minimapWrap.hidden = false;
  }
}

function rebuildMinimapBase() {
  if (!appState.minimapBase || !appState.state) return;
  const ctx = appState.minimapBase.getContext('2d');
  const imgData = ctx.createImageData(MAP_W, MAP_H);
  const data = imgData.data;
  const useFog = appState.state.fogEnabled;

  for (let i = 0; i < appState.state.tiles.length; i++) {
    const [r, g, b] = useFog
      ? getFogMinimapColor(appState.state, i)
      : getMinimapColor(appState.state.tiles[i]);
    const p = i * 4;
    data[p] = r;
    data[p + 1] = g;
    data[p + 2] = b;
    data[p + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
}

function updateMinimapPixel(tile) {
  if (!appState.minimapBase || !appState.state || !tile) return;
  const ctx = appState.minimapBase.getContext('2d');
  const [r, g, b] = appState.state.fogEnabled
    ? getFogMinimapColor(appState.state, tileKey(tile.col, tile.row))
    : getMinimapColor(tile);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(tile.col, tile.row, 1, 1);
}

function renderMinimap() {
  if (!appState.minimapCtx || !appState.minimapBase || !appState.camera || !appState.state) return;
  const ctx = appState.minimapCtx;
  const state = appState.state;
  const playerId = CONFIG.CLANS.PLAYER_ID;
  ctx.drawImage(appState.minimapBase, 0, 0);

  for (const s of appState.settlements) {
    let tier = s.tier;
    if (state.fogEnabled) {
      const idx = tileKey(s.col, s.row);
      const fs = state.fogStates[playerId][idx];
      if (fs === FOG.OPAQUE) continue;
      if (fs === FOG.TRANSPARENT) {
        const snap = state.snapshots[playerId][idx];
        if (!snap || snap.overlay !== 'community') continue;
        tier = snap.communityTier || 1;
      }
    }
    ctx.fillStyle = tier >= 3 ? '#ffd97a' : '#e0a94d';
    ctx.fillRect(s.col - 1, s.row - 1, 2, 2);
  }

  for (const spawn of appState.clanSpawns) {
    const clanId = spawn.clanId ?? spawn.id ?? 0;
    if (state.fogEnabled && state.fogStates[playerId][tileKey(spawn.col, spawn.row)] !== FOG.ACTIVE) {
      continue;
    }
    const clan = state.getClan(clanId);
    ctx.fillStyle = '#0f1318';
    ctx.fillRect(spawn.col - 2, spawn.row - 2, 5, 5);
    ctx.fillStyle = clan ? clan.color : '#ffffff';
    ctx.fillRect(spawn.col - 1, spawn.row - 1, 3, 3);
  }

  const vw = appState.camera.viewportWidth;
  const vh = appState.camera.viewportHeight;
  const corners = [
    screenToWorld(0, 0, appState.camera),
    screenToWorld(vw, 0, appState.camera),
    screenToWorld(vw, vh, appState.camera),
    screenToWorld(0, vh, appState.camera)
  ].map((w) => worldToGridFloat(w.x, w.y));

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(corners[0].col, corners[0].row);
  for (let i = 1; i < corners.length; i++) {
    ctx.lineTo(corners[i].col, corners[i].row);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function updateDebugReadouts() {
  if (!appState.state) return;

  if (appState.ui.modeBadge) {
    appState.ui.modeBadge.textContent = appState.mode === 'procedural'
      ? `World • Seed: ${appState.mapSeed}`
      : 'Phase 1 Showcase';
  }

  if (appState.ui.toggleModeBtn) {
    appState.ui.toggleModeBtn.textContent = appState.mode === 'procedural'
      ? 'Switch to Phase 1 Showcase'
      : 'Switch to Procedural Map';
  }

  if (appState.ui.fogBtn) {
    appState.ui.fogBtn.textContent = `Fog Preview: ${appState.previewFog ? 'On' : 'Off'}`;
  }

  if (appState.ui.statsEl) {
    let plains = 0;
    let hills = 0;
    let mountains = 0;
    let water = 0;
    let communities = 0;
    const totalInterior = (MAP_W - 2) * (MAP_H - 2);

    for (const tile of appState.state.tiles) {
      if (tile.overlay === 'community' && tile.community) communities += 1;
      const isBorder = tile.col === 0 || tile.row === 0 || tile.col === MAP_W - 1 || tile.row === MAP_H - 1;
      if (isBorder) continue;
      if (tile.terrain === 'plain' || tile.terrain === 'pasture') plains += 1;
      else if (tile.terrain === 'hill') hills += 1;
      else if (tile.terrain === 'mountain') mountains += 1;
      else if (tile.terrain === 'water') water += 1;
    }

    const pct = (n) => `${((n / totalInterior) * 100).toFixed(1)}%`;
    appState.ui.statsEl.textContent =
      `Interior: ${pct(plains)} plain • ${pct(hills)} hill • ${pct(mountains)} mtn • ${pct(water)} water • ${communities} settlements`;
  }

  if (appState.ui.clanButtonsWrap) {
    appState.ui.clanButtonsWrap.replaceChildren();
    for (const spawn of appState.clanSpawns) {
      const clanId = spawn.clanId ?? spawn.id ?? 0;
      const clan = appState.state.getClan(clanId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `Jump: ${clan ? clan.name : `Clan ${clanId}`}`;
      btn.addEventListener('click', () => {
        centerCameraOnTile(appState.camera, spawn.col, spawn.row);
        markDirty();
      });
      appState.ui.clanButtonsWrap.appendChild(btn);
    }
  }
}

function syncFodderSlider() {
  if (!appState.ui.fodderSlider || !appState.ui.fodderLabel) return;
  const pos = appState.selectedTile;
  const tile = pos && appState.state ? appState.state.getTile(pos.col, pos.row) : null;

  if (tile && isTileLiveVisible(tile.col, tile.row) && isPlainLike(tile)) {
    const stageSpec = CONFIG.FODDER.STAGES[tile.fodderStage] || CONFIG.FODDER.STAGES[0];
    appState.ui.fodderSlider.disabled = false;
    appState.ui.fodderSlider.value = String(tile.fodder);
    appState.ui.fodderLabel.textContent = stageSpec.overlay
      ? `Fodder: ${tile.fodder}% (${stageSpec.name} • ${stageSpec.overlay})`
      : `Fodder: ${tile.fodder}% (${stageSpec.name})`;
  } else {
    appState.ui.fodderSlider.disabled = true;
    appState.ui.fodderLabel.textContent = 'Fodder Slider (select a visible empty plain)';
  }
}

function rerollAllVariants() {
  if (!appState.state) return;
  const state = appState.state;
  for (const tile of state.tiles) {
    tile.variant = pickTerrainVariantSafe(tile.terrain);
    tile.flip = randomFlip();

    if (tile.terrain === 'plain' || tile.terrain === 'pasture') {
      tile.overlayVariants = OVERLAY_KEYS.map((key) => pickOverlayVariantSafe(key));
      tile.overlayFlips = OVERLAY_KEYS.map(() => randomFlip());
    }

    if (tile.overlay === 'fenced' || tile.overlay === 'walled') {
      tile.featureVariant = pickTerrainVariantSafe(tile.overlay);
      tile.featureFlip = randomFlip();
    } else if (tile.overlay === 'community' && tile.community) {
      const typeKey = COMMUNITY_TYPES[tile.community.tier] || 'homestead';
      tile.featureVariant = pickTerrainVariantSafe(typeKey);
      tile.featureFlip = randomFlip();
    }

    state.refreshActiveSnapshotsForTile(tile.col, tile.row);
  }
  rebuildMinimapBase();
  updateSelectionPanel();
  markDirty();
  showToast('Re-rolled all terrain and overlay variants & flips.', 'success');
}

function loadWorldMode(mode, rawSeed = '') {
  try {
    appState.selectedTile = null;
    appState.hoveredTile = null;
    appState.state = mode === 'showcase'
      ? createPhase1TestState()
      : createProceduralState(rawSeed);
    rebuildMinimapBase();
    centerCameraOnTile(appState.camera, appState.homeFocus.col, appState.homeFocus.row);
    updateDebugReadouts();
    updateSelectionPanel();
    updateHud();
    markDirty();
    showToast(
      mode === 'showcase'
        ? 'Loaded Phase 1 showcase.'
        : `Generated procedural world (seed: ${appState.mapSeed}).`,
      'success'
    );
  } catch (err) {
    console.error('World load failed:', err);
    showToast(`World generation error: ${err.message}`, 'warn');
  }
}

function showToast(message, kind = '') {
  const el = document.createElement('div');
  el.className = `toast${kind ? ` toast-${kind}` : ''}`;
  el.textContent = message;
  dom.toastContainer.appendChild(el);

  while (dom.toastContainer.children.length > 4) {
    dom.toastContainer.firstChild.remove();
  }

  window.setTimeout(() => {
    el.remove();
  }, 3400);
}

function markDirty() {
  appState.needsRender = true;
}

function updateHud() {
  if (!appState.state) return;
  dom.statTurn.textContent = String(appState.state.turn);
  dom.statWealth.textContent = String(appState.state.getClanWealth(CONFIG.CLANS.PLAYER_ID));
  dom.statHerd.textContent = String(appState.state.getClanLivestockCount(CONFIG.CLANS.PLAYER_ID));
  dom.btnZoomReset.textContent = `${Math.round(appState.camera.zoom * 100)}%`;
}

function updateCursorReadout(tilePos) {
  dom.statCursor.textContent = tilePos
    ? `Tile ${tilePos.col},${tilePos.row}`
    : 'Tile --,--';
}

function updateSelectionPanel() {
  syncFodderSlider();
  const pos = appState.selectedTile;
  if (!pos || !appState.state) {
    dom.selectionPanel.hidden = true;
    dom.selectionPanel.replaceChildren();
    return;
  }

  const state = appState.state;
  const tile = state.getTile(pos.col, pos.row);
  if (!tile) {
    dom.selectionPanel.hidden = true;
    return;
  }

  const frag = document.createDocumentFragment();
  const header = document.createElement('div');
  header.className = 'panel-header';

  const title = document.createElement('div');
  title.className = 'panel-title';

  const meta = document.createElement('div');
  meta.className = 'panel-meta';
  meta.textContent = `${tile.col},${tile.row}`;

  const info = document.createElement('div');
  info.className = 'panel-meta';

  if (state.fogEnabled) {
    const fogState = state.getFogState(CONFIG.CLANS.PLAYER_ID, pos.col, pos.row);
    if (fogState === FOG.OPAQUE) {
      title.textContent = 'Unexplored';
      info.textContent = 'Shrouded in fog of war.';
      header.appendChild(title);
      header.appendChild(meta);
      frag.appendChild(header);
      frag.appendChild(info);
      dom.selectionPanel.replaceChildren(frag);
      dom.selectionPanel.hidden = false;
      return;
    }
    if (fogState === FOG.TRANSPARENT) {
      const snap = state.getSnapshot(CONFIG.CLANS.PLAYER_ID, pos.col, pos.row);
      if (snap?.overlay === 'community') {
        const tierName = CONFIG.COMMUNITIES.TIERS[snap.communityTier] || 'Community';
        title.textContent = snap.clusterName ? `${snap.clusterName} (${tierName})` : tierName;
      } else if (snap?.overlay) {
        title.textContent = snap.overlay === 'fenced' ? 'Fenced Farmland' : 'Walled Farmland';
      } else {
        const tName = snap?.terrain || 'plain';
        title.textContent = tName.charAt(0).toUpperCase() + tName.slice(1);
      }

      const parts = ['Last seen'];
      if ((snap?.terrain === 'plain' || snap?.terrain === 'pasture') && !snap?.overlay) {
        const stageSpec = CONFIG.FODDER.STAGES[snap.fodderStage] || CONFIG.FODDER.STAGES[0];
        parts.push(`fodder: ${stageSpec.name}`);
      } else if (snap?.overlay === 'fenced' || snap?.overlay === 'walled') {
        const maxHits = CONFIG.MOVEMENT.FORT_HITS[snap.overlay];
        parts.push(`hits left: ${snap.fortHits}/${maxHits}`);
      }
      info.textContent = parts.join(' • ');
      header.appendChild(title);
      header.appendChild(meta);
      frag.appendChild(header);
      frag.appendChild(info);
      dom.selectionPanel.replaceChildren(frag);
      dom.selectionPanel.hidden = false;
      return;
    }
  }

  if (tile.overlay === 'community' && tile.community) {
    const tierName = CONFIG.COMMUNITIES.TIERS[tile.community.tier] || 'Community';
    title.textContent = tile.community.clusterName
      ? `${tile.community.clusterName} (${tierName})`
      : tierName;
  } else if (tile.overlay) {
    title.textContent = tile.overlay === 'fenced' ? 'Fenced Farmland' : 'Walled Farmland';
  } else {
    title.textContent = tile.terrain.charAt(0).toUpperCase() + tile.terrain.slice(1);
  }

  header.appendChild(title);
  header.appendChild(meta);
  frag.appendChild(header);

  const parts = [
    `variant #${tile.variant}`,
    `flip: ${tile.flip ? 'yes' : 'no'}`
  ];

  if (isPlainLike(tile)) {
    const stageSpec = CONFIG.FODDER.STAGES[tile.fodderStage] || CONFIG.FODDER.STAGES[0];
    parts.push(`fodder: ${tile.fodder}% (${stageSpec.name})`);
    if (stageSpec.overlay) {
      const ovIdx = tile.fodderStage - 1;
      parts.push(`${stageSpec.overlay} #${tile.overlayVariants[ovIdx]} flip:${tile.overlayFlips[ovIdx] ? 'yes' : 'no'}`);
    }
  } else if (tile.overlay === 'fenced' || tile.overlay === 'walled') {
    const maxHits = CONFIG.MOVEMENT.FORT_HITS[tile.overlay];
    parts.push(`hits left: ${tile.fortHits}/${maxHits}`);
  } else if (tile.overlay === 'community' && tile.community) {
    parts.push(`wealth: ${tile.community.wealth}`);
    parts.push(`defenders: ${tile.community.defenders}`);
    if (tile.community.tributaryTurns > 0) {
      parts.push(`tributary: ${tile.community.tributaryTurns}t`);
    }
  }

  info.textContent = parts.join(' • ');
  frag.appendChild(info);

  const units = state.getUnitsAt(tile.col, tile.row);
  if (units.length > 0) {
    const list = document.createElement('div');
    list.className = 'stack-list';

    for (const unit of units) {
      const row = document.createElement('div');
      row.className = 'stack-item';

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '8px';

      const badge = document.createElement('span');
      badge.className = 'badge-chip';
      const clan = state.getClan(unit.ownerId);
      badge.style.background = unit.ownerId === 'community'
        ? '#5e4b3c'
        : (clan ? clan.color : CONFIG.CLANS.UNCLAIMED_COLOR);
      badge.textContent = unit.designation || '';

      const label = document.createElement('span');
      label.textContent = CONFIG.UNITS.LABELS[unit.type] || unit.type;

      left.appendChild(badge);
      left.appendChild(label);

      const right = document.createElement('span');
      right.className = 'panel-meta';
      right.textContent = unit.type === 'utilityCart'
        ? `HP ${unit.hp}/${unit.maxHp} • W ${unit.wealth}`
        : `HP ${unit.hp}/${unit.maxHp}`;

      row.appendChild(left);
      row.appendChild(right);
      list.appendChild(row);
    }

    frag.appendChild(list);
  }

  dom.selectionPanel.replaceChildren(frag);
  dom.selectionPanel.hidden = false;
}

function buildDebugPanel(assetSummary) {
  if (!CONFIG.DEBUG.ENABLED) {
    dom.debugPanel.hidden = true;
    return null;
  }

  dom.debugPanel.replaceChildren();

  const heading = document.createElement('h3');
  heading.textContent = 'Phase 2 World Tools';
  dom.debugPanel.appendChild(heading);

  const modeBadge = document.createElement('div');
  modeBadge.className = 'panel-meta';
  modeBadge.style.marginBottom = '4px';
  dom.debugPanel.appendChild(modeBadge);
  appState.ui.modeBadge = modeBadge;

  const statsEl = document.createElement('div');
  statsEl.className = 'panel-meta';
  statsEl.style.marginBottom = '8px';
  dom.debugPanel.appendChild(statsEl);
  appState.ui.statsEl = statsEl;

  const summary = document.createElement('div');
  summary.className = 'panel-meta';
  summary.style.marginBottom = '10px';
  summary.textContent = `Assets: ${assetSummary.loaded}/${assetSummary.total} loaded (${assetSummary.placeholders} placeholder)`;
  dom.debugPanel.appendChild(summary);

  const seedInput = document.createElement('input');
  seedInput.type = 'text';
  seedInput.placeholder = 'Optional seed (blank = random)';
  seedInput.style.width = '100%';
  seedInput.style.boxSizing = 'border-box';
  seedInput.style.padding = '5px 7px';
  seedInput.style.marginBottom = '6px';
  seedInput.style.background = '#20262c';
  seedInput.style.color = '#f0ebe0';
  seedInput.style.border = '1px solid rgba(214, 198, 165, 0.25)';
  seedInput.style.borderRadius = '4px';
  dom.debugPanel.appendChild(seedInput);
  appState.ui.seedInput = seedInput;

  const btnGroup = document.createElement('div');
  btnGroup.style.display = 'flex';
  btnGroup.style.flexDirection = 'column';
  btnGroup.style.gap = '6px';
  btnGroup.style.marginBottom = '10px';

  const btnNewMap = document.createElement('button');
  btnNewMap.type = 'button';
  btnNewMap.textContent = 'Generate New World';
  btnNewMap.addEventListener('click', () => loadWorldMode('procedural', seedInput.value));

  const btnToggleMode = document.createElement('button');
  btnToggleMode.type = 'button';
  btnToggleMode.addEventListener('click', () => {
    if (appState.mode === 'procedural') {
      loadWorldMode('showcase');
    } else {
      loadWorldMode('procedural', seedInput.value);
    }
  });
  appState.ui.toggleModeBtn = btnToggleMode;

  btnGroup.appendChild(btnNewMap);
  btnGroup.appendChild(btnToggleMode);
  dom.debugPanel.appendChild(btnGroup);

  const clanButtonsWrap = document.createElement('div');
  clanButtonsWrap.style.display = 'flex';
  clanButtonsWrap.style.flexDirection = 'column';
  clanButtonsWrap.style.gap = '5px';
  clanButtonsWrap.style.marginBottom = '10px';
  dom.debugPanel.appendChild(clanButtonsWrap);
  appState.ui.clanButtonsWrap = clanButtonsWrap;

  const fodderLabel = document.createElement('label');
  fodderLabel.textContent = 'Fodder Slider (select a visible empty plain)';
  fodderLabel.style.display = 'block';
  fodderLabel.style.marginBottom = '10px';
  const fodderSlider = document.createElement('input');
  fodderSlider.type = 'range';
  fodderSlider.min = '0';
  fodderSlider.max = String(CONFIG.FODDER.MAX);
  fodderSlider.step = '1';
  fodderSlider.value = String(CONFIG.FODDER.MAX);
  fodderSlider.disabled = true;
  fodderSlider.style.width = '100%';
  fodderSlider.style.marginTop = '4px';
  fodderSlider.addEventListener('input', () => {
    const pos = appState.selectedTile;
    const tile = pos && appState.state ? appState.state.getTile(pos.col, pos.row) : null;
    if (!tile || !isTileLiveVisible(tile.col, tile.row) || !isPlainLike(tile)) return;
    appState.state.setTileFodder(tile.col, tile.row, Number(fodderSlider.value));
    updateMinimapPixel(tile);
    updateSelectionPanel();
    markDirty();
  });
  fodderLabel.appendChild(fodderSlider);
  dom.debugPanel.appendChild(fodderLabel);
  appState.ui.fodderLabel = fodderLabel;
  appState.ui.fodderSlider = fodderSlider;

  const brushLabel = document.createElement('label');
  brushLabel.textContent = 'Click Mode (test overlays on plains)';
  brushLabel.style.display = 'block';
  brushLabel.style.marginBottom = '10px';
  const brushSelect = document.createElement('select');
  brushSelect.style.width = '100%';
  brushSelect.style.marginTop = '4px';
  brushSelect.style.padding = '5px 6px';
  brushSelect.style.background = '#20262c';
  brushSelect.style.color = '#f0ebe0';
  brushSelect.style.border = '1px solid rgba(214, 198, 165, 0.25)';
  brushSelect.style.borderRadius = '4px';

  const modeOptions = [
    ['inspect', 'Inspect Tile'],
    ['stage_0', 'Paint Plain: Rich (100%)'],
    ['stage_1', 'Paint Plain: dep_1 (70%)'],
    ['stage_2', 'Paint Plain: dep_2 (48%)'],
    ['stage_3', 'Paint Plain: dep_3 (18%)'],
    ['stage_4', 'Paint Plain: dep_4 (0%)']
  ];
  for (const [value, label] of modeOptions) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    brushSelect.appendChild(opt);
  }
  brushSelect.addEventListener('change', () => {
    appState.brushMode = brushSelect.value;
  });
  brushLabel.appendChild(brushSelect);
  dom.debugPanel.appendChild(brushLabel);

  const viewGroup = document.createElement('div');
  viewGroup.style.display = 'flex';
  viewGroup.style.flexDirection = 'column';
  viewGroup.style.gap = '6px';

  const btnGrid = document.createElement('button');
  btnGrid.type = 'button';
  btnGrid.textContent = 'Grid Lines: Off (G)';
  btnGrid.addEventListener('click', () => {
    appState.showGrid = !appState.showGrid;
    btnGrid.textContent = `Grid Lines: ${appState.showGrid ? 'On' : 'Off'} (G)`;
    markDirty();
  });
  appState.ui.gridBtn = btnGrid;

  const btnFog = document.createElement('button');
  btnFog.type = 'button';
  btnFog.textContent = 'Fog Preview: Off';
  btnFog.addEventListener('click', () => {
    appState.previewFog = !appState.previewFog;
    if (appState.state) {
      appState.state.fogEnabled = appState.previewFog;
      if (appState.previewFog) appState.state.recomputeAllVisibility();
    }
    btnFog.textContent = `Fog Preview: ${appState.previewFog ? 'On' : 'Off'}`;
    rebuildMinimapBase();
    updateSelectionPanel();
    markDirty();
  });
  appState.ui.fogBtn = btnFog;

  const btnUnits = document.createElement('button');
  btnUnits.type = 'button';
  btnUnits.textContent = 'Units Visible: On';
  btnUnits.addEventListener('click', () => {
    appState.showUnits = !appState.showUnits;
    btnUnits.textContent = `Units Visible: ${appState.showUnits ? 'On' : 'Off'}`;
    markDirty();
  });

  const btnReroll = document.createElement('button');
  btnReroll.type = 'button';
  btnReroll.textContent = 'Re-roll Variants & Flips';
  btnReroll.addEventListener('click', rerollAllVariants);

  const btnCenter = document.createElement('button');
  btnCenter.type = 'button';
  btnCenter.textContent = 'Center on Camp (Home)';
  btnCenter.addEventListener('click', () => {
    centerCameraOnTile(appState.camera, appState.homeFocus.col, appState.homeFocus.row);
    markDirty();
  });

  viewGroup.appendChild(btnGrid);
  viewGroup.appendChild(btnFog);
  viewGroup.appendChild(btnUnits);
  viewGroup.appendChild(btnReroll);
  viewGroup.appendChild(btnCenter);
  dom.debugPanel.appendChild(viewGroup);

  const hint = document.createElement('div');
  hint.className = 'panel-meta';
  hint.style.marginTop = '10px';
  hint.textContent = 'Drag minimap to jump • WASD/Arrows pan • Scroll/pinch zoom • Esc clears.';
  dom.debugPanel.appendChild(hint);

  dom.debugPanel.hidden = false;
  return btnGrid;
}

function handleTileClick(tilePos) {
  if (!tilePos || !appState.state) {
    appState.selectedTile = null;
    updateSelectionPanel();
    markDirty();
    return;
  }

  const tile = appState.state.getTile(tilePos.col, tilePos.row);
  if (!tile) return;

  if (appState.brushMode.startsWith('stage_')) {
    if (isTileLiveVisible(tile.col, tile.row) && isPlainLike(tile)) {
      const stageIdx = Number(appState.brushMode.split('_')[1]);
      const fodderVal = STAGE_TEST_VALUES[stageIdx] ?? 100;
      if (stageIdx > 0) {
        const ovKey = OVERLAY_KEYS[stageIdx - 1];
        tile.overlayVariants[stageIdx - 1] = pickOverlayVariantSafe(ovKey);
        tile.overlayFlips[stageIdx - 1] = randomFlip();
      }
      appState.state.setTileFodder(tile.col, tile.row, fodderVal);
      updateMinimapPixel(tile);
      appState.selectedTile = tilePos;
      updateSelectionPanel();
      markDirty();
      return;
    }
    showToast('Select a visible empty plain tile to paint depletion overlays.', 'warn');
  }

  appState.selectedTile = tilePos;
  updateSelectionPanel();
  markDirty();
}

function handleResize() {
  const rect = dom.viewport.getBoundingClientRect();
  appState.renderer.resize(rect.width, rect.height);
  resizeCamera(appState.camera, rect.width, rect.height);
  markDirty();
}

function frameLoop(now) {
  const dt = appState.lastFrameTime ? (now - appState.lastFrameTime) / 1000 : 0;
  appState.lastFrameTime = now;

  if (appState.input && appState.input.update(dt)) {
    markDirty();
  }

  if (appState.needsRender && appState.state && appState.camera && appState.renderer) {
    appState.needsRender = false;
    const renderState = appState.showUnits
      ? appState.state
      : Object.assign(Object.create(appState.state), { getUnitsAt: () => [] });

    appState.renderer.render(renderState, appState.camera, {
      hoveredTile: appState.hoveredTile,
      selectedTile: appState.selectedTile,
      showGrid: appState.showGrid,
      revealAll: !appState.state.fogEnabled,
      viewerClanId: CONFIG.CLANS.PLAYER_ID
    });
    renderMinimap();
    updateHud();
  }

  appState.rafId = window.requestAnimationFrame(frameLoop);
}

async function init() {
  try {
    dom.loadingStatus.textContent = 'Loading terrain, overlay & unit assets...';
    const summary = await assets.loadAll((done, total) => {
      const pct = total > 0 ? Math.round((done / total) * 100) : 100;
      dom.loadingBar.style.width = `${pct}%`;
      dom.loadingStatus.textContent = `Loading assets (${done}/${total})...`;
    });

    dom.loadingStatus.textContent = 'Generating 160x160 steppe world...';
    const rect = dom.viewport.getBoundingClientRect();
    appState.camera = createCamera(rect.width, rect.height, CONFIG.CAMERA.DEFAULT_ZOOM);
    appState.renderer = new Renderer(dom.gameCanvas, dom.unitLayer, dom.labelLayer);
    appState.renderer.resize(rect.width, rect.height);

    initMinimap();
    const gridBtn = buildDebugPanel(summary);
    appState.state = createProceduralState('');
    rebuildMinimapBase();
    centerCameraOnTile(appState.camera, appState.homeFocus.col, appState.homeFocus.row);
    updateDebugReadouts();

    appState.input = new InputController(dom.viewport, appState.camera, {
      buttons: {
        zoomIn: dom.btnZoomIn,
        zoomOut: dom.btnZoomOut,
        zoomReset: dom.btnZoomReset
      },
      onTileClick: handleTileClick,
      onTileHover: (tilePos, _clientPos, changed) => {
        if (changed) {
          appState.hoveredTile = tilePos;
          updateCursorReadout(tilePos);
          markDirty();
        }
      },
      onCameraChange: () => {
        markDirty();
      },
      onEscape: () => {
        appState.selectedTile = null;
        updateSelectionPanel();
        markDirty();
      },
      onKeyAction: (code) => {
        if (code === 'KeyG' && gridBtn) {
          gridBtn.click();
        } else if (code === 'Home') {
          centerCameraOnTile(appState.camera, appState.homeFocus.col, appState.homeFocus.row);
          markDirty();
        }
      }
    });

    dom.btnSaveLoad.addEventListener('click', () => {
      showToast('Save / Load unlocks in Phase 4.', 'warn');
    });

    dom.btnEndTurn.addEventListener('click', () => {
      showToast('Turn cycle unlocks in Phase 5-7.', 'warn');
    });

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(handleResize);
      ro.observe(dom.viewport);
    } else {
      window.addEventListener('resize', handleResize);
    }

    updateHud();
    markDirty();
    appState.rafId = window.requestAnimationFrame(frameLoop);

    dom.loadingBar.style.width = '100%';
    dom.loadingOverlay.classList.add('is-hidden');

    if (summary.placeholders > 0) {
      showToast(`${summary.placeholders} missing asset(s) using placeholders. Check browser console for filenames.`, 'warn');
    } else {
      showToast(`Generated world (seed: ${appState.mapSeed}).`, 'success');
    }
  } catch (err) {
    console.error('Steppe Nomad startup failed:', err);
    dom.loadingStatus.textContent = `Startup error: ${err.message}`;
  }
}

init();
