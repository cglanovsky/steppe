import { CONFIG } from './config.js';
import { assets } from './assets.js';
import { createCamera, resizeCamera, centerCameraOnTile, inBounds } from './iso.js';
import { Renderer, getFodderStageFromValue } from './renderer.js';
import { InputController } from './input.js';

const MAP_W = CONFIG.MAP.WIDTH;
const MAP_H = CONFIG.MAP.HEIGHT;
const SHOWCASE_CENTER = { col: 80, row: 79 };
const OVERLAY_KEYS = ['dep_1', 'dep_2', 'dep_3', 'dep_4'];
const COMMUNITY_TYPES = ['', 'homestead', 'village', 'town', 'city', 'metropolis'];
const STAGE_TEST_VALUES = [100, 70, 48, 18, 0];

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
  hoveredTile: null,
  selectedTile: null,
  showGrid: false,
  showUnits: true,
  brushMode: 'inspect',
  needsRender: true,
  lastFrameTime: 0,
  rafId: null,
  unitIdCounter: 1
};

function tileIndex(col, row) {
  return row * MAP_W + col;
}

function randomFlip() {
  return Math.random() < 0.5;
}

function rollOverlayVariants() {
  return OVERLAY_KEYS.map((key) => assets.pickOverlayVariant(key));
}

function rollOverlayFlips() {
  return OVERLAY_KEYS.map(() => randomFlip());
}

function createTile(col, row, terrain, fodder = CONFIG.FODDER.MAX) {
  const isWaterBorder = col === 0 || row === 0 || col === MAP_W - 1 || row === MAP_H - 1;
  const finalTerrain = isWaterBorder ? 'water' : terrain;
  const finalFodder = finalTerrain === 'plain' || finalTerrain === 'pasture' ? fodder : 0;

  return {
    col,
    row,
    terrain: finalTerrain,
    variant: assets.pickTerrainVariant(finalTerrain),
    flip: randomFlip(),
    fodder: finalFodder,
    fodderStage: finalFodder > 0 || finalTerrain === 'plain' || finalTerrain === 'pasture'
      ? getFodderStageFromValue(finalFodder)
      : 0,
    overlayVariants: rollOverlayVariants(),
    overlayFlips: rollOverlayFlips(),
    overlay: null,
    featureVariant: 0,
    featureFlip: false,
    fortHits: 0,
    communityTier: 0,
    clusterId: null,
    clusterName: null,
    tributaryTurns: 0,
    units: []
  };
}

function makeUnit(type, ownerId, col, row, extras = {}) {
  const stats = CONFIG.UNITS.STATS[type] || { maxHp: 100 };
  return {
    id: appState.unitIdCounter++,
    type,
    ownerId,
    col,
    row,
    variant: assets.pickUnitVariant(type),
    flip: false,
    hp: extras.hp ?? stats.maxHp,
    maxHp: stats.maxHp,
    mp: CONFIG.MOVEMENT.MAX_MP,
    designation: extras.designation ?? null,
    wealth: extras.wealth ?? 0
  };
}

function addUnit(state, type, ownerId, col, row, extras = {}) {
  const tile = state.getTile(col, row);
  if (!tile) return null;
  const unit = makeUnit(type, ownerId, col, row, extras);
  tile.units.push(unit);
  state.units.push(unit);
  return unit;
}

function setTileFeature(tile, overlay, options = {}) {
  tile.terrain = 'plain';
  tile.variant = assets.pickTerrainVariant('plain');
  tile.fodder = CONFIG.FODDER.MAX;
  tile.fodderStage = 0;
  tile.overlay = overlay;
  tile.featureFlip = randomFlip();

  if (overlay === 'fenced' || overlay === 'walled') {
    tile.featureVariant = assets.pickTerrainVariant(overlay);
    tile.fortHits = options.fortHits ?? CONFIG.MOVEMENT.FORT_HITS[overlay];
    tile.communityTier = 0;
    tile.clusterId = null;
    tile.clusterName = null;
    tile.tributaryTurns = 0;
  } else if (overlay === 'community') {
    const tier = options.tier ?? 1;
    const typeKey = COMMUNITY_TYPES[tier] || 'homestead';
    tile.featureVariant = assets.pickTerrainVariant(typeKey);
    tile.fortHits = 0;
    tile.communityTier = tier;
    tile.clusterId = options.clusterId ?? null;
    tile.clusterName = options.clusterName ?? null;
    tile.tributaryTurns = options.tributaryTurns ?? 0;
  }
}

function createPhase1TestState() {
  appState.unitIdCounter = 1;
  const tiles = new Array(MAP_W * MAP_H);

  const state = {
    width: MAP_W,
    height: MAP_H,
    turn: 1,
    fogEnabled: false,
    clans: CONFIG.CLANS.LIST.map((clan) => ({ ...clan })),
    tiles,
    units: [],
    getTile(col, row) {
      if (!inBounds(col, row)) return null;
      return this.tiles[tileIndex(col, row)];
    },
    getUnitsAt(col, row) {
      if (!appState.showUnits) return [];
      const tile = this.getTile(col, row);
      return tile ? tile.units : [];
    },
    getSnapshot() {
      return null;
    }
  };

  for (let row = 0; row < MAP_H; row++) {
    for (let col = 0; col < MAP_W; col++) {
      let terrain = 'plain';
      let fodder = CONFIG.FODDER.MAX;
      const roll = Math.random();

      if (roll < 0.015) {
        terrain = 'water';
      } else if (roll < 0.035) {
        terrain = 'mountain';
      } else if (roll < 0.095) {
        terrain = 'hill';
      } else {
        const fodderRoll = Math.random();
        if (fodderRoll < 0.06) fodder = 70;
        else if (fodderRoll < 0.1) fodder = 48;
        else if (fodderRoll < 0.13) fodder = 18;
        else if (fodderRoll < 0.145) fodder = 0;
      }

      tiles[tileIndex(col, row)] = createTile(col, row, terrain, fodder);
    }
  }

  for (let row = 72; row <= 84; row++) {
    for (let col = 72; col <= 86; col++) {
      tiles[tileIndex(col, row)] = createTile(col, row, 'plain', 100);
    }
  }

  const hillCoords = [
    [73, 73], [74, 73], [75, 72], [76, 73], [73, 74],
    [75, 74], [76, 74], [73, 75], [74, 75], [75, 75]
  ];
  for (const [c, r] of hillCoords) {
    tiles[tileIndex(c, r)] = createTile(c, r, 'hill', 0);
  }
  tiles[tileIndex(74, 74)] = createTile(74, 74, 'mountain', 0);
  tiles[tileIndex(75, 73)] = createTile(75, 73, 'mountain', 0);

  const pondCoords = [
    [74, 78], [75, 78], [76, 78], [75, 79], [76, 79], [74, 79]
  ];
  for (const [c, r] of pondCoords) {
    tiles[tileIndex(c, r)] = createTile(c, r, 'water', 0);
  }

  STAGE_TEST_VALUES.forEach((fodderVal, idx) => {
    tiles[tileIndex(79 + idx, 78)] = createTile(79 + idx, 78, 'plain', fodderVal);
  });

  setTileFeature(state.getTile(80, 79), 'fenced', { fortHits: 2 });
  setTileFeature(state.getTile(81, 79), 'fenced', { fortHits: 1 });
  setTileFeature(state.getTile(82, 79), 'walled', { fortHits: 3 });
  setTileFeature(state.getTile(83, 79), 'walled', { fortHits: 2 });

  setTileFeature(state.getTile(79, 75), 'community', { tier: 1 });
  setTileFeature(state.getTile(80, 75), 'community', { tier: 2 });
  setTileFeature(state.getTile(81, 75), 'community', {
    tier: 3,
    clusterId: 1,
    clusterName: 'Friþ-aküw',
    tributaryTurns: 8
  });
  setTileFeature(state.getTile(82, 75), 'community', {
    tier: 4,
    clusterId: 2,
    clusterName: 'Glat-ijül'
  });
  setTileFeature(state.getTile(83, 75), 'community', {
    tier: 5,
    clusterId: 3,
    clusterName: 'Ştir-þan'
  });

  addUnit(state, 'unpackedTent', 0, 78, 81);
  addUnit(state, 'packedTent', 0, 79, 81);
  addUnit(state, 'utilityCart', 0, 80, 81, { wealth: CONFIG.STARTING_ROSTER.startingWealth });
  addUnit(state, 'mountedWarrior', 0, 81, 81, { hp: 100 });
  addUnit(state, 'mountedWarrior', 0, 81, 81, { hp: 72 });
  addUnit(state, 'shepherd', 0, 82, 81, { designation: '00' });
  addUnit(state, 'livestock', 0, 83, 81, { designation: '00', hp: 40 });
  addUnit(state, 'livestock', 0, 83, 81, { designation: '00', hp: 32 });
  addUnit(state, 'livestock', null, 84, 81, { designation: null });
  addUnit(state, 'shepherd', 1, 82, 83, { designation: '0A' });
  addUnit(state, 'communityDefender', 'community', 81, 76);

  return state;
}

function rerollAllVariants() {
  if (!appState.state) return;
  for (const tile of appState.state.tiles) {
    tile.variant = assets.pickTerrainVariant(tile.terrain);
    tile.flip = randomFlip();
    tile.overlayVariants = rollOverlayVariants();
    tile.overlayFlips = rollOverlayFlips();

    if (tile.overlay === 'fenced' || tile.overlay === 'walled') {
      tile.featureVariant = assets.pickTerrainVariant(tile.overlay);
      tile.featureFlip = randomFlip();
    } else if (tile.overlay === 'community') {
      const typeKey = COMMUNITY_TYPES[tile.communityTier] || 'homestead';
      tile.featureVariant = assets.pickTerrainVariant(typeKey);
      tile.featureFlip = randomFlip();
    }
  }
  updateSelectionPanel();
  markDirty();
  showToast('Re-rolled all terrain and overlay variants & flips.', 'success');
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

  let wealth = 0;
  let herd = 0;
  for (const unit of appState.state.units) {
    if (unit.ownerId === CONFIG.CLANS.PLAYER_ID) {
      if (unit.type === 'utilityCart') wealth += unit.wealth || 0;
      if (unit.type === 'livestock') herd += 1;
    }
  }

  dom.statWealth.textContent = String(wealth);
  dom.statHerd.textContent = String(herd);
  dom.btnZoomReset.textContent = `${Math.round(appState.camera.zoom * 100)}%`;
}

function updateCursorReadout(tilePos) {
  dom.statCursor.textContent = tilePos
    ? `Tile ${tilePos.col},${tilePos.row}`
    : 'Tile --,--';
}

function updateSelectionPanel() {
  const pos = appState.selectedTile;
  if (!pos || !appState.state) {
    dom.selectionPanel.hidden = true;
    dom.selectionPanel.replaceChildren();
    return;
  }

  const tile = appState.state.getTile(pos.col, pos.row);
  if (!tile) {
    dom.selectionPanel.hidden = true;
    return;
  }

  const frag = document.createDocumentFragment();

  const header = document.createElement('div');
  header.className = 'panel-header';

  const title = document.createElement('div');
  title.className = 'panel-title';
  if (tile.overlay === 'community') {
    const tierName = CONFIG.COMMUNITIES.TIERS[tile.communityTier] || 'Community';
    title.textContent = tile.clusterName ? `${tile.clusterName} (${tierName})` : tierName;
  } else if (tile.overlay) {
    title.textContent = tile.overlay === 'fenced' ? 'Fenced Farmland' : 'Walled Farmland';
  } else {
    title.textContent = tile.terrain.charAt(0).toUpperCase() + tile.terrain.slice(1);
  }

  const meta = document.createElement('div');
  meta.className = 'panel-meta';
  meta.textContent = `${tile.col},${tile.row}`;

  header.appendChild(title);
  header.appendChild(meta);
  frag.appendChild(header);

  const info = document.createElement('div');
  info.className = 'panel-meta';
  const parts = [
    `variant #${tile.variant}`,
    `flip: ${tile.flip ? 'yes' : 'no'}`
  ];

  if ((tile.terrain === 'plain' || tile.terrain === 'pasture') && !tile.overlay) {
    const stageSpec = CONFIG.FODDER.STAGES[tile.fodderStage] || CONFIG.FODDER.STAGES[0];
    parts.push(`fodder: ${tile.fodder}% (${stageSpec.name})`);
    if (stageSpec.overlay) {
      const ovIdx = tile.fodderStage - 1;
      parts.push(`${stageSpec.overlay} #${tile.overlayVariants[ovIdx]} flip:${tile.overlayFlips[ovIdx] ? 'yes' : 'no'}`);
    }
  } else if (tile.overlay === 'fenced' || tile.overlay === 'walled') {
    const maxHits = CONFIG.MOVEMENT.FORT_HITS[tile.overlay];
    parts.push(`hits left: ${tile.fortHits}/${maxHits}`);
  } else if (tile.overlay === 'community' && tile.tributaryTurns > 0) {
    parts.push(`tributary: ${tile.tributaryTurns}t`);
  }

  info.textContent = parts.join(' • ');
  frag.appendChild(info);

  if (tile.units.length > 0) {
    const list = document.createElement('div');
    list.className = 'stack-list';

    for (const unit of tile.units) {
      const row = document.createElement('div');
      row.className = 'stack-item';

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '8px';

      const badge = document.createElement('span');
      badge.className = 'badge-chip';
      const clan = appState.state.clans.find((c) => c.id === unit.ownerId);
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
    return;
  }

  dom.debugPanel.replaceChildren();

  const heading = document.createElement('h3');
  heading.textContent = 'Phase 1 Test Tools';
  dom.debugPanel.appendChild(heading);

  const summary = document.createElement('div');
  summary.className = 'panel-meta';
  summary.style.marginBottom = '10px';
  summary.textContent = `Assets: ${assetSummary.loaded}/${assetSummary.total} loaded (${assetSummary.placeholders} placeholder)`;
  dom.debugPanel.appendChild(summary);

  const brushLabel = document.createElement('label');
  brushLabel.textContent = 'Click Mode (test overlays on plains)';
  const brushSelect = document.createElement('select');
  brushSelect.style.padding = '5px 6px';
  brushSelect.style.background = '#20262c';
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

  const btnGroup = document.createElement('div');
  btnGroup.style.display = 'flex';
  btnGroup.style.flexDirection = 'column';
  btnGroup.style.gap = '6px';

  const btnGrid = document.createElement('button');
  btnGrid.type = 'button';
  btnGrid.textContent = 'Grid Lines: Off (G)';
  btnGrid.addEventListener('click', () => {
    appState.showGrid = !appState.showGrid;
    btnGrid.textContent = `Grid Lines: ${appState.showGrid ? 'On' : 'Off'} (G)`;
    markDirty();
  });

  const btnUnits = document.createElement('button');
  btnUnits.type = 'button';
  btnUnits.textContent = 'Showcase Units: On';
  btnUnits.addEventListener('click', () => {
    appState.showUnits = !appState.showUnits;
    btnUnits.textContent = `Showcase Units: ${appState.showUnits ? 'On' : 'Off'}`;
    markDirty();
  });

  const btnReroll = document.createElement('button');
  btnReroll.type = 'button';
  btnReroll.textContent = 'Re-roll Variants & Flips';
  btnReroll.addEventListener('click', rerollAllVariants);

  const btnCenter = document.createElement('button');
  btnCenter.type = 'button';
  btnCenter.textContent = 'Center on Showcase';
  btnCenter.addEventListener('click', () => {
    centerCameraOnTile(appState.camera, SHOWCASE_CENTER.col, SHOWCASE_CENTER.row);
    markDirty();
  });

  btnGroup.appendChild(btnGrid);
  btnGroup.appendChild(btnUnits);
  btnGroup.appendChild(btnReroll);
  btnGroup.appendChild(btnCenter);
  dom.debugPanel.appendChild(btnGroup);

  const hint = document.createElement('div');
  hint.className = 'panel-meta';
  hint.style.marginTop = '10px';
  hint.textContent = 'Drag or WASD/Arrows to pan • Scroll/pinch to zoom • Esc clears selection.';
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
    if ((tile.terrain === 'plain' || tile.terrain === 'pasture') && !tile.overlay) {
      const stageIdx = Number(appState.brushMode.split('_')[1]);
      const fodderVal = STAGE_TEST_VALUES[stageIdx] ?? 100;
      tile.fodder = fodderVal;
      tile.fodderStage = getFodderStageFromValue(fodderVal);
      if (stageIdx > 0) {
        const ovKey = OVERLAY_KEYS[stageIdx - 1];
        tile.overlayVariants[stageIdx - 1] = assets.pickOverlayVariant(ovKey);
        tile.overlayFlips[stageIdx - 1] = randomFlip();
      }
      appState.selectedTile = tilePos;
      updateSelectionPanel();
      markDirty();
      return;
    }
    showToast('Switch to an empty plain tile to paint depletion overlays.', 'warn');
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
    appState.renderer.render(appState.state, appState.camera, {
      hoveredTile: appState.hoveredTile,
      selectedTile: appState.selectedTile,
      showGrid: appState.showGrid,
      revealAll: true,
      viewerClanId: CONFIG.CLANS.PLAYER_ID
    });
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

    dom.loadingStatus.textContent = 'Building 160x160 test map...';
    appState.state = createPhase1TestState();

    const rect = dom.viewport.getBoundingClientRect();
    appState.camera = createCamera(rect.width, rect.height, CONFIG.CAMERA.DEFAULT_ZOOM);
    centerCameraOnTile(appState.camera, SHOWCASE_CENTER.col, SHOWCASE_CENTER.row);

    appState.renderer = new Renderer(dom.gameCanvas, dom.unitLayer, dom.labelLayer);
    appState.renderer.resize(rect.width, rect.height);

    const gridBtn = buildDebugPanel(summary);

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
          centerCameraOnTile(appState.camera, SHOWCASE_CENTER.col, SHOWCASE_CENTER.row);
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
      showToast('All assets loaded.', 'success');
    }
  } catch (err) {
    console.error('Steppe Nomad startup failed:', err);
    dom.loadingStatus.textContent = `Startup error: ${err.message}`;
  }
}

init();
