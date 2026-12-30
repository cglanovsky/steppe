import { CONFIG } from './config.js';
import { assets } from './assets.js';
import { forEachVisibleTile, gridToWorld, gridToScreen } from './iso.js';

const MAP_W = CONFIG.MAP.WIDTH;
const TILE_W = CONFIG.MAP.TILE_WIDTH;
const TILE_H = CONFIG.MAP.TILE_HEIGHT;
const HALF_W = CONFIG.MAP.TILE_HALF_W;
const HALF_H = CONFIG.MAP.TILE_HALF_H;
const UNIT_AX = CONFIG.MAP.UNIT_ANCHOR_X;
const UNIT_AY = CONFIG.MAP.UNIT_ANCHOR_Y;
const FOG = CONFIG.VISIBILITY.FOG_STATES;

const PRIORITY_MAP = new Map();
CONFIG.UNITS.DISPLAY_PRIORITY.forEach((type, idx) => {
  PRIORITY_MAP.set(type, idx);
});

const DEFAULT_CLAN_COLORS = new Map();
CONFIG.CLANS.LIST.forEach((clan) => {
  DEFAULT_CLAN_COLORS.set(clan.id, clan.color);
});

const COMMUNITY_TYPES = ['', 'homestead', 'village', 'town', 'city', 'metropolis'];
const TIER_CLASS_NAMES = ['', 'tier-homestead', 'tier-village', 'tier-town', 'tier-city', 'tier-metropolis'];

export function getFodderStageFromValue(fodder) {
  const value = Math.max(0, Math.min(CONFIG.FODDER.MAX, Math.round(fodder ?? CONFIG.FODDER.MAX)));
  for (const stage of CONFIG.FODDER.STAGES) {
    if (value >= stage.min && value <= stage.max) {
      return stage.id;
    }
  }
  return 0;
}

function tileKey(col, row) {
  return row * MAP_W + col;
}

function traceDiamond(ctx, cx, cy, inset = 0) {
  const hw = HALF_W - inset;
  const hh = HALF_H - inset * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

function getClanColor(state, clanId) {
  if (clanId === null || clanId === undefined) return CONFIG.CLANS.UNCLAIMED_COLOR;
  if (clanId === 'community') return '#5e4b3c';
  if (state && Array.isArray(state.clans)) {
    const found = state.clans.find((c) => c.id === clanId);
    if (found && found.color) return found.color;
  }
  return DEFAULT_CLAN_COLORS.get(clanId) || CONFIG.CLANS.UNCLAIMED_COLOR;
}

function getHealthColor(ratio) {
  if (ratio > 0.6) return '#4db86b';
  if (ratio > 0.3) return '#d8a53d';
  return '#d14c4c';
}

function getTopUnit(units) {
  let best = units[0];
  let bestRank = PRIORITY_MAP.get(best.type) ?? 99;
  for (let i = 1; i < units.length; i++) {
    const rank = PRIORITY_MAP.get(units[i].type) ?? 99;
    if (rank < bestRank) {
      best = units[i];
      bestRank = rank;
    }
  }
  return best;
}

function getBadgeInfo(state, unit) {
  if (unit.type === 'livestock') {
    const claimed = Boolean(unit.designation) && unit.ownerId !== null && unit.ownerId !== undefined;
    if (!claimed) {
      return { color: CONFIG.CLANS.UNCLAIMED_COLOR, text: '' };
    }
    return { color: getClanColor(state, unit.ownerId), text: String(unit.designation) };
  }
  if (unit.type === 'shepherd') {
    return {
      color: getClanColor(state, unit.ownerId),
      text: unit.designation ? String(unit.designation) : ''
    };
  }
  if (unit.type === 'communityDefender') {
    return { color: '#5e4b3c', text: '' };
  }
  return { color: getClanColor(state, unit.ownerId), text: '' };
}

function resolveTileView(state, col, row, options) {
  const liveTile = typeof state.getTile === 'function'
    ? state.getTile(col, row)
    : state.tiles?.[tileKey(col, row)];
  if (!liveTile) return null;

  const useFog = Boolean(state.fogEnabled) && !options.revealAll;
  if (!useFog) {
    return { fogState: FOG.ACTIVE, tile: liveTile, isStale: false };
  }

  const viewerId = options.viewerClanId ?? CONFIG.CLANS.PLAYER_ID;
  const snapshot = typeof state.getSnapshot === 'function'
    ? state.getSnapshot(viewerId, col, row)
    : null;

  if (!snapshot || snapshot.fogState === FOG.OPAQUE) {
    return { fogState: FOG.OPAQUE, tile: null, isStale: false };
  }
  if (snapshot.fogState === FOG.TRANSPARENT) {
    return { fogState: FOG.TRANSPARENT, tile: snapshot, isStale: true };
  }
  return { fogState: FOG.ACTIVE, tile: liveTile, isStale: false };
}

function createHudNode() {
  const root = document.createElement('div');
  root.style.position = 'absolute';
  root.style.left = '0';
  root.style.top = '0';
  root.style.width = '128px';
  root.style.height = '64px';
  root.style.transformOrigin = '64px 32px';
  root.style.pointerEvents = 'none';

  const hpTrack = document.createElement('div');
  hpTrack.style.position = 'absolute';
  hpTrack.style.left = '50%';
  hpTrack.style.top = '-28px';
  hpTrack.style.width = '40px';
  hpTrack.style.height = '5px';
  hpTrack.style.transform = 'translateX(-50%)';
  hpTrack.style.background = 'rgba(0,0,0,0.75)';
  hpTrack.style.border = '1px solid rgba(0,0,0,0.9)';
  hpTrack.style.borderRadius = '2px';
  hpTrack.style.overflow = 'hidden';

  const hpFill = document.createElement('div');
  hpFill.style.height = '100%';
  hpFill.style.width = '100%';
  hpTrack.appendChild(hpFill);

  const badge = document.createElement('div');
  badge.style.position = 'absolute';
  badge.style.left = '22px';
  badge.style.bottom = '10px';
  badge.style.minWidth = '20px';
  badge.style.height = '16px';
  badge.style.padding = '0 3px';
  badge.style.display = 'flex';
  badge.style.alignItems = 'center';
  badge.style.justifyContent = 'center';
  badge.style.fontFamily = '"JetBrains Mono", ui-monospace, monospace';
  badge.style.fontSize = '10px';
  badge.style.fontWeight = '700';
  badge.style.lineHeight = '1';
  badge.style.color = '#ffffff';
  badge.style.border = '1px solid rgba(0,0,0,0.85)';
  badge.style.borderRadius = '3px';
  badge.style.boxShadow = '0 1px 2px rgba(0,0,0,0.7)';

  const stack = document.createElement('div');
  stack.style.position = 'absolute';
  stack.style.right = '20px';
  stack.style.top = '18px';
  stack.style.padding = '0 4px';
  stack.style.fontFamily = '"JetBrains Mono", ui-monospace, monospace';
  stack.style.fontSize = '12px';
  stack.style.fontWeight = '700';
  stack.style.color = '#fff8e8';
  stack.style.background = 'rgba(12,16,20,0.78)';
  stack.style.border = '1px solid rgba(255,255,255,0.28)';
  stack.style.borderRadius = '3px';
  stack.style.textShadow = '0 1px 2px rgba(0,0,0,0.95)';
  stack.style.lineHeight = '16px';

  root.appendChild(hpTrack);
  root.appendChild(badge);
  root.appendChild(stack);

  return { root, hpTrack, hpFill, badge, stack };
}

function createTributeNode() {
  const el = document.createElement('div');
  el.style.position = 'absolute';
  el.style.left = '0';
  el.style.top = '0';
  el.style.width = '18px';
  el.style.height = '18px';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.borderRadius = '50%';
  el.style.background = '#c9a15a';
  el.style.border = '1.5px solid #2b1f0d';
  el.style.color = '#1e1608';
  el.style.fontFamily = '"JetBrains Mono", ui-monospace, monospace';
  el.style.fontSize = '10px';
  el.style.fontWeight = '700';
  el.style.boxShadow = '0 1px 3px rgba(0,0,0,0.75)';
  el.style.pointerEvents = 'none';
  el.textContent = 'T';
  return el;
}

export class Renderer {
  constructor(canvas, unitLayer, labelLayer) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.unitLayer = unitLayer;
    this.labelLayer = labelLayer;
    this.dpr = 1;
    this.spritePool = new Map();
    this.hudPool = new Map();
    this.labelPool = new Map();
    this.tributePool = new Map();
  }

  resize(width, height) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  clearPools() {
    for (const el of this.spritePool.values()) el.remove();
    for (const item of this.hudPool.values()) item.root.remove();
    for (const el of this.labelPool.values()) el.remove();
    for (const el of this.tributePool.values()) el.remove();
    this.spritePool.clear();
    this.hudPool.clear();
    this.labelPool.clear();
    this.tributePool.clear();
  }

  drawTerrainAsset(ctx, type, variant, flip, wx, wy) {
    const asset = assets.getTerrainAsset(type, variant);
    if (!asset) return;
    const source = flip ? asset.flipped : asset.image;
    const drawX = wx - asset.width * 0.5;
    const drawY = wy + HALF_H - asset.height;
    ctx.drawImage(source, drawX, drawY, asset.width, asset.height);
  }

  drawDepletionOverlay(ctx, tile, wx, wy) {
    const isPlain = tile.terrain === 'plain' || tile.terrain === 'pasture';
    if (!isPlain || tile.overlay) return;

    const stage = typeof tile.fodderStage === 'number'
      ? tile.fodderStage
      : getFodderStageFromValue(tile.fodder);
    const stageSpec = CONFIG.FODDER.STAGES[stage];
    if (!stageSpec || !stageSpec.overlay) return;

    const idx = stage - 1;
    const variant = Array.isArray(tile.overlayVariants)
      ? tile.overlayVariants[idx]
      : (tile.overlayVariant ?? 0);
    const flip = Array.isArray(tile.overlayFlips)
      ? Boolean(tile.overlayFlips[idx])
      : Boolean(tile.overlayFlip);

    const overlayAsset = assets.getOverlayAsset(stageSpec.overlay, variant);
    if (!overlayAsset) return;
    const source = flip ? overlayAsset.flipped : overlayAsset.image;
    ctx.drawImage(source, wx - HALF_W, wy - HALF_H, TILE_W, TILE_H);
  }

  drawOverlayFeature(ctx, tile, wx, wy) {
    const ov = tile.overlay;
    if (!ov || ov === 'none') return;

    if (ov === 'fenced' || ov === 'walled') {
      this.drawTerrainAsset(ctx, ov, tile.featureVariant ?? 0, Boolean(tile.featureFlip), wx, wy);
      const maxHits = CONFIG.MOVEMENT.FORT_HITS[ov];
      const hitsLeft = tile.fortHits ?? maxHits;
      if (hitsLeft < maxHits) {
        ctx.save();
        ctx.strokeStyle = 'rgba(28, 16, 8, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(wx - 22, wy - 8);
        ctx.lineTo(wx - 4, wy + 10);
        ctx.moveTo(wx + 12, wy - 10);
        ctx.lineTo(wx + 24, wy + 6);
        ctx.stroke();

        ctx.fillStyle = 'rgba(20, 14, 10, 0.85)';
        ctx.fillRect(wx - 16, wy - 20, 32, 13);
        ctx.fillStyle = '#f5c26b';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${hitsLeft}/${maxHits}`, wx, wy - 13);
        ctx.restore();
      }
      return;
    }

    if (ov === 'community') {
      const tier = tile.communityTier || (tile.community && tile.community.tier) || 1;
      const typeKey = COMMUNITY_TYPES[tier] || 'homestead';
      this.drawTerrainAsset(ctx, typeKey, tile.featureVariant ?? 0, Boolean(tile.featureFlip), wx, wy);
    }
  }

  drawTileHighlights(ctx, col, row, wx, wy, key, options) {
    if (options.shepherdRadiusTiles && options.shepherdRadiusTiles.has(key)) {
      traceDiamond(ctx, wx, wy, 4);
      ctx.fillStyle = 'rgba(221, 183, 112, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(221, 183, 112, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (options.reachableTiles && options.reachableTiles.has(key)) {
      traceDiamond(ctx, wx, wy, 3);
      ctx.fillStyle = 'rgba(31, 154, 176, 0.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(104, 217, 237, 0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (options.attackableTiles && options.attackableTiles.has(key)) {
      traceDiamond(ctx, wx, wy, 3);
      ctx.fillStyle = 'rgba(209, 76, 76, 0.34)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 130, 130, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (options.hoveredTile && options.hoveredTile.col === col && options.hoveredTile.row === row) {
      traceDiamond(ctx, wx, wy, 2);
      ctx.strokeStyle = 'rgba(255, 240, 196, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (options.selectedTile && options.selectedTile.col === col && options.selectedTile.row === row) {
      traceDiamond(ctx, wx, wy, 2);
      ctx.strokeStyle = '#ffd573';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  render(state, camera, options = {}) {
    const ctx = this.ctx;
    const width = camera.viewportWidth;
    const height = camera.viewportHeight;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#0d151c';
    ctx.fillRect(0, 0, width, height);

    if (!state) return;

    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    ctx.imageSmoothingEnabled = true;

    const unitQueue = [];
    const labelQueue = [];
    const tributeQueue = [];
    const seenClusters = new Set();

    const showGrid = Boolean(options.showGrid);

    forEachVisibleTile(camera, (col, row, sum) => {
      const world = gridToWorld(col, row);
      const wx = world.x;
      const wy = world.y;
      const key = tileKey(col, row);

      const view = resolveTileView(state, col, row, options);
      if (!view) return;

      if (view.fogState === FOG.OPAQUE) {
        traceDiamond(ctx, wx, wy);
        ctx.fillStyle = '#0c1218';
        ctx.fill();
        if (showGrid) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        return;
      }

      const tile = view.tile;
      const baseType = tile.terrain || 'plain';

      if (baseType === 'water' || baseType === 'hill' || baseType === 'mountain') {
        this.drawTerrainAsset(ctx, baseType, tile.variant ?? 0, Boolean(tile.flip), wx, wy);
      } else {
        this.drawTerrainAsset(ctx, baseType, tile.variant ?? 0, Boolean(tile.flip), wx, wy);
        this.drawDepletionOverlay(ctx, tile, wx, wy);
        this.drawOverlayFeature(ctx, tile, wx, wy);
      }

      if (showGrid) {
        traceDiamond(ctx, wx, wy);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (view.fogState === FOG.TRANSPARENT) {
        traceDiamond(ctx, wx, wy);
        ctx.fillStyle = 'rgba(12, 18, 26, 0.52)';
        ctx.fill();
      }

      this.drawTileHighlights(ctx, col, row, wx, wy, key, options);

      const commName = tile.clusterName || (tile.community && tile.community.clusterName) || null;
      const commTier = tile.communityTier || (tile.community && tile.community.tier) || 0;
      if (tile.overlay === 'community' && commName && commTier >= CONFIG.COMMUNITIES.CONLANG_NAME_MIN_TIER) {
        const clusterId = tile.clusterId ?? (tile.community && tile.community.clusterId) ?? `${commName}`;
        if (!seenClusters.has(clusterId)) {
          seenClusters.add(clusterId);
          labelQueue.push({
            key: `cluster_${clusterId}`,
            col,
            row,
            sum,
            name: commName,
            tier: commTier,
            isStale: view.isStale
          });
        }
      }

      if (view.fogState === FOG.ACTIVE && tile.overlay === 'community') {
        const tribTurns = tile.tributaryTurns ?? (tile.community && tile.community.tributaryTurns) ?? 0;
        if (tribTurns > 0) {
          tributeQueue.push({
            key,
            col,
            row,
            sum,
            turns: tribTurns
          });
        }
      }

      if (view.fogState === FOG.ACTIVE) {
        const units = typeof state.getUnitsAt === 'function'
          ? state.getUnitsAt(col, row)
          : (tile.units || []);
        if (units && units.length > 0) {
          unitQueue.push({ key, col, row, sum, units });
        }
      }
    });

    ctx.restore();

    this.syncUnitLayer(state, camera, unitQueue);
    this.syncTributeLayer(camera, tributeQueue);
    this.syncLabelLayer(camera, labelQueue);
  }

  syncUnitLayer(state, camera, unitQueue) {
    const activeKeys = new Set();
    const zoom = camera.zoom;

    for (const entry of unitQueue) {
      const { key, col, row, sum, units } = entry;
      activeKeys.add(key);

      const screen = gridToScreen(col, row, camera);
      const topUnit = getTopUnit(units);
      const src = assets.getUnitSrc(topUnit.type, topUnit.variant ?? 0);

      let img = this.spritePool.get(key);
      if (!img) {
        img = document.createElement('img');
        img.className = 'unit-sprite';
        img.alt = '';
        img.draggable = false;
        this.unitLayer.appendChild(img);
        this.spritePool.set(key, img);
      }

      if (img.dataset.src !== src) {
        img.src = src;
        img.dataset.src = src;
      }

      const flipX = topUnit.flip ? -1 : 1;
      img.style.transform = `translate(${(screen.x - UNIT_AX).toFixed(1)}px, ${(screen.y - UNIT_AY).toFixed(1)}px) scale(${(zoom * flipX).toFixed(4)}, ${zoom.toFixed(4)})`;
      img.style.zIndex = String(sum + 10);

      let hud = this.hudPool.get(key);
      if (!hud) {
        hud = createHudNode();
        this.labelLayer.appendChild(hud.root);
        this.hudPool.set(key, hud);
      }

      const maxHp = Math.max(1, topUnit.maxHp || 1);
      const hpRatio = Math.max(0, Math.min(1, (topUnit.hp ?? maxHp) / maxHp));
      hud.hpFill.style.width = `${Math.round(hpRatio * 100)}%`;
      hud.hpFill.style.background = getHealthColor(hpRatio);

      const badgeInfo = getBadgeInfo(state, topUnit);
      hud.badge.style.background = badgeInfo.color;
      hud.badge.textContent = badgeInfo.text;

      if (units.length > 1) {
        hud.stack.style.display = 'block';
        hud.stack.textContent = String(units.length);
      } else {
        hud.stack.style.display = 'none';
      }

      hud.root.style.transform = `translate(${(screen.x - HALF_W).toFixed(1)}px, ${(screen.y - HALF_H).toFixed(1)}px) scale(${zoom.toFixed(4)})`;
      hud.root.style.zIndex = String(sum + 500);
    }

    for (const [key, img] of this.spritePool.entries()) {
      if (!activeKeys.has(key)) {
        img.remove();
        this.spritePool.delete(key);
      }
    }

    for (const [key, hud] of this.hudPool.entries()) {
      if (!activeKeys.has(key)) {
        hud.root.remove();
        this.hudPool.delete(key);
      }
    }
  }

  syncTributeLayer(camera, tributeQueue) {
    const activeKeys = new Set();
    const maxTurns = Math.max(1, CONFIG.COMMUNITIES.TRIBUTARY_TURNS);

    for (const entry of tributeQueue) {
      const { key, col, row, sum, turns } = entry;
      activeKeys.add(key);

      let el = this.tributePool.get(key);
      if (!el) {
        el = createTributeNode();
        this.labelLayer.appendChild(el);
        this.tributePool.set(key, el);
      }

      const screen = gridToScreen(col, row, camera);
      const alpha = Math.max(0.28, Math.min(1, turns / maxTurns));
      el.style.opacity = alpha.toFixed(2);
      el.style.transform = `translate(${(screen.x + 18 * camera.zoom).toFixed(1)}px, ${(screen.y - 34 * camera.zoom).toFixed(1)}px) scale(${Math.max(0.65, camera.zoom).toFixed(3)})`;
      el.style.zIndex = String(sum + 900);
    }

    for (const [key, el] of this.tributePool.entries()) {
      if (!activeKeys.has(key)) {
        el.remove();
        this.tributePool.delete(key);
      }
    }
  }

  syncLabelLayer(camera, labelQueue) {
    const activeKeys = new Set();

    for (const entry of labelQueue) {
      const { key, col, row, sum, name, tier, isStale } = entry;
      activeKeys.add(key);

      let el = this.labelPool.get(key);
      if (!el) {
        el = document.createElement('div');
        this.labelLayer.appendChild(el);
        this.labelPool.set(key, el);
      }

      const tierClass = TIER_CLASS_NAMES[tier] || 'tier-town';
      el.className = `settlement-label ${tierClass}${isStale ? ' is-stale' : ''}`;
      if (el.textContent !== name) {
        el.textContent = name;
      }

      const screen = gridToScreen(col, row, camera);
      const yOffset = 34 * camera.zoom;
      el.style.transform = `translate(${screen.x.toFixed(1)}px, ${(screen.y - yOffset).toFixed(1)}px) translate(-50%, -100%)`;
      el.style.zIndex = String(sum + 1200);
    }

    for (const [key, el] of this.labelPool.entries()) {
      if (!activeKeys.has(key)) {
        el.remove();
        this.labelPool.delete(key);
      }
    }
  }
}
