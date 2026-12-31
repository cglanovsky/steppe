import { CONFIG } from './config.js';
import { assets } from './assets.js';
import { inBounds, getNeighbors, getDistance } from './iso.js';

const TERRAIN_WATER = 0;
const TERRAIN_PLAIN = 1;
const TERRAIN_HILL = 2;
const TERRAIN_MOUNTAIN = 3;

const TERRAIN_NAMES = ['water', 'plain', 'hill', 'mountain'];
const OVERLAY_KEYS = ['dep_1', 'dep_2', 'dep_3', 'dep_4'];
const COMMUNITY_KEYS = ['', 'homestead', 'village', 'town', 'city', 'metropolis'];
const DIRS_4 = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
];

export function normalizeSeed(seed) {
  if (Number.isFinite(seed)) {
    return (Math.floor(seed) >>> 0) || 1;
  }
  if (typeof seed === 'string' && seed.trim().length > 0) {
    let hash = 2166136261 >>> 0;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash || 1;
  }
  return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
}

export function createSeededRng(seed) {
  let state = normalizeSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getFodderStage(value) {
  for (const stage of CONFIG.FODDER.STAGES) {
    if (value >= stage.min && value <= stage.max) {
      return stage.id;
    }
  }
  return value <= 0 ? 4 : 0;
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function idxOf(col, row, width) {
  return row * width + col;
}

function pickTerrainVar(type) {
  return assets.ready ? assets.pickTerrainVariant(type) : 0;
}

function pickOverlayVar(key) {
  return assets.ready ? assets.pickOverlayVariant(key) : 0;
}

function makeEdgeDepthFn(length, rng) {
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const f1 = 2 + Math.floor(rng() * 3);
  const f2 = 5 + Math.floor(rng() * 5);
  return (pos) => {
    const t = (pos / Math.max(1, length - 1)) * Math.PI * 2;
    const wave = 1.6 + Math.sin(t * f1 + p1) * 1.1 + Math.sin(t * f2 + p2) * 0.65;
    return Math.max(1, Math.min(4, Math.round(wave)));
  };
}

function applyWaterBorderAndCoast(grid, isMajorWater, width, height, rng, featherCoast) {
  const north = featherCoast ? makeEdgeDepthFn(width, rng) : () => 1;
  const south = featherCoast ? makeEdgeDepthFn(width, rng) : () => 1;
  const west = featherCoast ? makeEdgeDepthFn(height, rng) : () => 1;
  const east = featherCoast ? makeEdgeDepthFn(height, rng) : () => 1;

  for (let row = 0; row < height; row++) {
    const wDepth = west(row);
    const eDepth = east(row);
    for (let col = 0; col < width; col++) {
      const nDepth = north(col);
      const sDepth = south(col);
      const isEdge = col === 0 || row === 0 || col === width - 1 || row === height - 1;
      const isCoastWater = col < wDepth || col >= width - eDepth || row < nDepth || row >= height - sDepth;
      if (isEdge || isCoastWater) {
        const i = idxOf(col, row, width);
        grid[i] = TERRAIN_WATER;
        isMajorWater[i] = 1;
      }
    }
  }
}

function stampOrganicBlob(grid, isMajorWater, width, height, cx, cy, baseRadius, rng, options) {
  const { edgeMargin, markMajor, stretchRange } = options;
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  const a1 = 0.08 + rng() * 0.14;
  const a2 = 0.05 + rng() * 0.1;
  const a3 = 0.03 + rng() * 0.06;
  const stretch = stretchRange[0] + rng() * (stretchRange[1] - stretchRange[0]);
  const rot = rng() * Math.PI;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);

  const bound = Math.ceil(baseRadius * 1.35 * stretch) + 1;
  const minCol = Math.max(edgeMargin, cx - bound);
  const maxCol = Math.min(width - 1 - edgeMargin, cx + bound);
  const minRow = Math.max(edgeMargin, cy - bound);
  const maxRow = Math.min(height - 1 - edgeMargin, cy + bound);

  let carved = 0;
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const dx = col - cx;
      const dy = row - cy;
      const rx = (dx * cosR - dy * sinR) / stretch;
      const ry = dx * sinR + dy * cosR;
      const dist = Math.hypot(rx, ry);
      const angle = Math.atan2(ry, rx);
      const wobble = 1
        + a1 * Math.cos(2 * angle + p1)
        + a2 * Math.cos(3 * angle + p2)
        + a3 * Math.cos(5 * angle + p3);
      const localRadius = baseRadius * Math.max(0.68, Math.min(1.22, wobble));

      if (dist <= localRadius) {
        const i = idxOf(col, row, width);
        if (grid[i] !== TERRAIN_WATER) {
          grid[i] = TERRAIN_WATER;
          carved += 1;
        }
        if (markMajor) {
          isMajorWater[i] = 1;
        }
      }
    }
  }

  return carved;
}

function carveInlandSeas(grid, isMajorWater, width, height, rng, requestedCount) {
  const wg = CONFIG.WORLD_GEN;
  const count = Number.isInteger(requestedCount)
    ? requestedCount
    : randInt(rng, wg.INLAND_SEA_COUNT_MIN, wg.INLAND_SEA_COUNT_MAX);
  const placed = [];

  for (let s = 0; s < count; s++) {
    const radius = randInt(rng, wg.INLAND_SEA_RADIUS_MIN, wg.INLAND_SEA_RADIUS_MAX);
    const margin = radius + 16;
    let chosen = null;

    for (let tries = 0; tries < 200; tries++) {
      const cx = randInt(rng, margin, width - 1 - margin);
      const cy = randInt(rng, margin, height - 1 - margin);
      const farEnough = placed.every(
        (p) => Math.hypot(cx - p.cx, cy - p.cy) >= radius + p.radius + 14
      );
      if (farEnough) {
        chosen = { cx, cy, radius };
        break;
      }
    }

    if (chosen) {
      stampOrganicBlob(grid, isMajorWater, width, height, chosen.cx, chosen.cy, chosen.radius, rng, {
        edgeMargin: 10,
        markMajor: true,
        stretchRange: [1.0, 1.32]
      });
      placed.push(chosen);
    }
  }

  return placed.length;
}

function carvePonds(grid, isMajorWater, width, height, rng, requestedCount) {
  const wg = CONFIG.WORLD_GEN;
  const target = Number.isInteger(requestedCount)
    ? requestedCount
    : randInt(rng, wg.POND_COUNT_MIN, wg.POND_COUNT_MAX);
  const waterDist = computeWaterDistance(grid, width, height, isMajorWater);
  let placed = 0;

  for (let tries = 0; tries < target * 25 && placed < target; tries++) {
    const radius = randInt(rng, wg.POND_RADIUS_MIN, wg.POND_RADIUS_MAX);
    const margin = radius + 6;
    const cx = randInt(rng, margin, width - 1 - margin);
    const cy = randInt(rng, margin, height - 1 - margin);
    const i = idxOf(cx, cy, width);

    if (grid[i] === TERRAIN_WATER || waterDist[i] < radius + 4) {
      continue;
    }

    const carved = stampOrganicBlob(grid, isMajorWater, width, height, cx, cy, radius === 1 ? 1.15 : radius, rng, {
      edgeMargin: 5,
      markMajor: false,
      stretchRange: [1.0, 1.25]
    });

    if (carved > 0) {
      placed += 1;
    }
  }

  return placed;
}

function computeWaterDistance(grid, width, height, mask) {
  const total = width * height;
  const dist = new Uint16Array(total);
  dist.fill(0xffff);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let i = 0; i < total; i++) {
    const isSource = mask ? mask[i] === 1 : grid[i] === TERRAIN_WATER;
    if (isSource) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }

  while (head < tail) {
    const curr = queue[head++];
    const col = curr % width;
    const row = (curr - col) / width;
    const nextDist = dist[curr] + 1;

    for (const [dc, dr] of DIRS_4) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nc >= width || nr < 0 || nr >= height) continue;
      const ni = idxOf(nc, nr, width);
      if (dist[ni] > nextDist) {
        dist[ni] = nextDist;
        queue[tail++] = ni;
      }
    }
  }

  return dist;
}

function ensureSingleLandmass(grid, width, height) {
  const total = width * height;
  const compId = new Int32Array(total);
  const sizes = [0];
  const queue = new Int32Array(total);
  let currentId = 0;
  let totalLand = 0;

  for (let i = 0; i < total; i++) {
    if (grid[i] === TERRAIN_WATER) continue;
    totalLand += 1;
    if (compId[i] !== 0) continue;

    currentId += 1;
    let size = 0;
    let head = 0;
    let tail = 0;
    compId[i] = currentId;
    queue[tail++] = i;

    while (head < tail) {
      const curr = queue[head++];
      size += 1;
      const col = curr % width;
      const row = (curr - col) / width;

      for (const [dc, dr] of DIRS_4) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nc >= width || nr < 0 || nr >= height) continue;
        const ni = idxOf(nc, nr, width);
        if (grid[ni] !== TERRAIN_WATER && compId[ni] === 0) {
          compId[ni] = currentId;
          queue[tail++] = ni;
        }
      }
    }

    sizes.push(size);
  }

  if (currentId <= 1) {
    return currentId === 1;
  }

  let largestId = 1;
  for (let id = 2; id < sizes.length; id++) {
    if (sizes[id] > sizes[largestId]) {
      largestId = id;
    }
  }

  if (sizes[largestId] < totalLand * 0.9) {
    return false;
  }

  for (let i = 0; i < total; i++) {
    if (compId[i] !== 0 && compId[i] !== largestId) {
      grid[i] = TERRAIN_WATER;
    }
  }

  return true;
}

function generateMountainsAndHills(grid, width, height, rng, attempt) {
  const total = width * height;
  let landCount = 0;
  for (let i = 0; i < total; i++) {
    if (grid[i] !== TERRAIN_WATER) landCount += 1;
  }

  const wg = CONFIG.WORLD_GEN;
  const targetMountains = Math.round(landCount * wg.MOUNTAIN_SHARE);
  const targetHills = Math.round(landCount * wg.FOOTHILL_SHARE);
  const thickChance = Math.min(0.75, 0.35 + attempt * 0.08);
  let mountainCount = 0;

  for (let guard = 0; guard < 180 && mountainCount < targetMountains; guard++) {
    let sc = 0;
    let sr = 0;
    let found = false;

    for (let t = 0; t < 40; t++) {
      const c = randInt(rng, 7, width - 8);
      const r = randInt(rng, 7, height - 8);
      if (grid[idxOf(c, r, width)] === TERRAIN_PLAIN) {
        sc = c;
        sr = r;
        found = true;
        break;
      }
    }
    if (!found) continue;

    let angle = rng() * Math.PI * 2;
    let colF = sc;
    let rowF = sr;
    const steps = randInt(rng, 9, 22);

    for (let step = 0; step < steps && mountainCount < targetMountains; step++) {
      const c = Math.round(colF);
      const r = Math.round(rowF);
      if (c < 5 || c >= width - 5 || r < 5 || r >= height - 5) break;

      const i = idxOf(c, r, width);
      if (grid[i] === TERRAIN_WATER) break;

      if (grid[i] === TERRAIN_PLAIN) {
        grid[i] = TERRAIN_MOUNTAIN;
        mountainCount += 1;
      }

      if (rng() < thickChance && mountainCount < targetMountains) {
        const perp = angle + (rng() < 0.5 ? Math.PI * 0.5 : -Math.PI * 0.5);
        const tc = c + Math.round(Math.cos(perp));
        const tr = r + Math.round(Math.sin(perp));
        if (tc >= 5 && tc < width - 5 && tr >= 5 && tr < height - 5) {
          const ti = idxOf(tc, tr, width);
          if (grid[ti] === TERRAIN_PLAIN) {
            grid[ti] = TERRAIN_MOUNTAIN;
            mountainCount += 1;
          }
        }
      }

      angle += (rng() - 0.5) * 0.85;
      colF += Math.cos(angle);
      rowF += Math.sin(angle);
    }
  }

  const hillIndices = [];
  for (let row = 1; row < height - 1; row++) {
    for (let col = 1; col < width - 1; col++) {
      if (grid[idxOf(col, row, width)] !== TERRAIN_MOUNTAIN) continue;
      for (const n of getNeighbors(col, row, true)) {
        const ni = idxOf(n.col, n.row, width);
        if (grid[ni] === TERRAIN_PLAIN) {
          grid[ni] = TERRAIN_HILL;
          hillIndices.push(ni);
        }
      }
    }
  }

  let hillCount = hillIndices.length;
  const maxNonPlain = Math.floor(landCount * (1 - wg.PLAIN_RATIO_MIN - 0.008));

  for (let tries = 0; tries < targetHills * 12 && hillCount < targetHills && mountainCount + hillCount < maxNonPlain && hillIndices.length > 0; tries++) {
    const baseIdx = hillIndices[Math.floor(rng() * hillIndices.length)];
    const bc = baseIdx % width;
    const br = (baseIdx - bc) / width;
    const dir = DIRS_4[Math.floor(rng() * 4)];
    const nc = bc + dir[0];
    const nr = br + dir[1];
    if (nc < 3 || nc >= width - 3 || nr < 3 || nr >= height - 3) continue;
    const ni = idxOf(nc, nr, width);
    if (grid[ni] === TERRAIN_PLAIN) {
      grid[ni] = TERRAIN_HILL;
      hillIndices.push(ni);
      hillCount += 1;
    }
  }
}

function isClearSpawnSite(grid, width, height, col, row) {
  if (grid[idxOf(col, row, width)] !== TERRAIN_PLAIN) return false;
  let plainNeighbors = 0;
  let checked = 0;

  for (let dr = -4; dr <= 4; dr++) {
    for (let dc = -4; dc <= 4; dc++) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nc >= width || nr < 0 || nr >= height) return false;
      const t = grid[idxOf(nc, nr, width)];
      if (t === TERRAIN_WATER || t === TERRAIN_MOUNTAIN) return false;
      checked += 1;
      if (t === TERRAIN_PLAIN) plainNeighbors += 1;
    }
  }

  return plainNeighbors / checked >= 0.85;
}

function placeClanSpawns(grid, majorWaterDist, width, height, rng) {
  const clans = CONFIG.CLANS.LIST;
  const minSep = CONFIG.WORLD_GEN.MIN_CLAN_SEPARATION;
  const waterThresholds = [10, 7, 5];

  for (const minWaterDist of waterThresholds) {
    const candidates = [];
    for (let row = 18; row < height - 18; row += 2) {
      for (let col = 18; col < width - 18; col += 2) {
        const i = idxOf(col, row, width);
        if (majorWaterDist[i] < minWaterDist) continue;
        if (isClearSpawnSite(grid, width, height, col, row)) {
          candidates.push({ col, row });
        }
      }
    }

    if (candidates.length < clans.length) continue;

    let bestPick = null;
    let bestMinDist = -1;

    for (let sample = 0; sample < 250; sample++) {
      const chosen = [];
      let valid = true;

      for (let c = 0; c < clans.length; c++) {
        let spot = null;
        for (let tries = 0; tries < 60; tries++) {
          const cand = candidates[Math.floor(rng() * candidates.length)];
          const ok = chosen.every(
            (p) => getDistance(cand.col, cand.row, p.col, p.row, 'euclidean') >= minSep
          );
          if (ok) {
            spot = cand;
            break;
          }
        }
        if (!spot) {
          valid = false;
          break;
        }
        chosen.push(spot);
      }

      if (!valid) continue;

      let pairMin = Infinity;
      for (let a = 0; a < chosen.length; a++) {
        for (let b = a + 1; b < chosen.length; b++) {
          const d = getDistance(chosen[a].col, chosen[a].row, chosen[b].col, chosen[b].row, 'euclidean');
          if (d < pairMin) pairMin = d;
        }
      }

      if (pairMin > bestMinDist) {
        bestMinDist = pairMin;
        bestPick = chosen;
      }
    }

    if (bestPick) {
      return bestPick.map((pos, idx) => ({
        clanId: clans[idx].id,
        col: pos.col,
        row: pos.row
      }));
    }
  }

  return null;
}

function fillSettlementBucket(pool, targetCount, existing, clanSpawns, spacingOrder, isCoastal, rng, allowStartingTowns) {
  const placed = [];

  for (const minSpacing of spacingOrder) {
    for (const pos of pool) {
      if (placed.length >= targetCount) break;

      const tooCloseToClan = clanSpawns.some(
        (sp) => getDistance(pos.col, pos.row, sp.col, sp.row, 'chebyshev') < 10
      );
      if (tooCloseToClan) continue;

      const collidesExisting = existing.some(
        (s) => getDistance(pos.col, pos.row, s.col, s.row, 'chebyshev') < minSpacing
      );
      if (collidesExisting) continue;

      const collidesNew = placed.some(
        (s) => getDistance(pos.col, pos.row, s.col, s.row, 'chebyshev') < minSpacing
      );
      if (collidesNew) continue;

      const tierRoll = rng();
      let tier = 1;
      if (allowStartingTowns && tierRoll < 0.05) tier = 3;
      else if (tierRoll < 0.28) tier = 2;

      const maxWealth = CONFIG.COMMUNITIES.MAX_WEALTH_BY_TIER[tier] || 80;
      const maxDefenders = CONFIG.COMMUNITIES.MAX_DEFENDERS_BY_TIER[tier] || 1;
      const wealth = Math.round(maxWealth * (0.6 + rng() * 0.3));
      const assetKey = COMMUNITY_KEYS[tier] || 'homestead';

      placed.push({
        col: pos.col,
        row: pos.row,
        tier,
        isCoastal,
        wealth,
        maxWealth,
        defenders: maxDefenders,
        maxDefenders,
        featureVariant: pickTerrainVar(assetKey),
        featureFlip: rng() < 0.5
      });
    }
    if (placed.length >= targetCount) break;
  }

  return placed;
}

function placeSettlements(grid, majorWaterDist, clanSpawns, width, height, rng, allowStartingTowns) {
  const wg = CONFIG.WORLD_GEN;
  const coastalTarget = randInt(rng, wg.COASTAL_SETTLEMENTS_MIN, wg.COASTAL_SETTLEMENTS_MAX);
  const interiorTarget = randInt(rng, wg.INTERIOR_SETTLEMENTS_MIN, wg.INTERIOR_SETTLEMENTS_MAX);

  const coastalPool = [];
  const interiorPool = [];

  for (let row = 1; row < height - 1; row++) {
    for (let col = 1; col < width - 1; col++) {
      const i = idxOf(col, row, width);
      if (grid[i] !== TERRAIN_PLAIN) continue;
      const d = majorWaterDist[i];
      if (d >= 1 && d <= 3) {
        coastalPool.push({ col, row });
      } else if (d >= 6) {
        interiorPool.push({ col, row });
      }
    }
  }

  shuffle(coastalPool, rng);
  shuffle(interiorPool, rng);

  const coastal = fillSettlementBucket(
    coastalPool,
    coastalTarget,
    [],
    clanSpawns,
    [5, 4, 3],
    true,
    rng,
    allowStartingTowns
  );

  const interior = fillSettlementBucket(
    interiorPool,
    interiorTarget,
    coastal,
    clanSpawns,
    [10, 7, 5],
    false,
    rng,
    allowStartingTowns
  );

  return [...coastal, ...interior];
}

function buildTileObjects(grid, settlements, width, height, rng) {
  const total = width * height;
  const tiles = new Array(total);
  const richStage = getFodderStage(CONFIG.FODDER.MAX);

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const i = idxOf(col, row, width);
      const terrain = TERRAIN_NAMES[grid[i]];
      const isPlain = terrain === 'plain';

      tiles[i] = {
        col,
        row,
        terrain,
        variant: pickTerrainVar(terrain),
        flip: rng() < 0.5,
        fodder: isPlain ? CONFIG.FODDER.MAX : 0,
        fodderStage: isPlain ? richStage : 0,
        overlayVariants: OVERLAY_KEYS.map((key) => pickOverlayVar(key)),
        overlayFlips: OVERLAY_KEYS.map(() => rng() < 0.5),
        overlay: null,
        featureVariant: 0,
        featureFlip: false,
        fortHits: 0,
        communityTier: 0,
        clusterId: null,
        clusterName: null,
        tributaryTurns: 0
      };
    }
  }

  for (const s of settlements) {
    const tile = tiles[idxOf(s.col, s.row, width)];
    tile.terrain = 'plain';
    tile.fodder = CONFIG.FODDER.MAX;
    tile.fodderStage = richStage;
    tile.overlay = 'community';
    tile.featureVariant = s.featureVariant;
    tile.featureFlip = s.featureFlip;
    tile.fortHits = 0;
    tile.communityTier = s.tier;
    tile.clusterId = null;
    tile.clusterName = null;
    tile.tributaryTurns = 0;
  }

  return tiles;
}

export function validateWorld(tiles, width, height, clanSpawns = []) {
  const wg = CONFIG.WORLD_GEN;
  const total = width * height;
  let borderWaterOk = true;
  let borderWaterCount = 0;
  let waterCount = 0;
  let plainCount = 0;
  let hillCount = 0;
  let mountainCount = 0;
  let abruptMountains = 0;

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const t = tiles[idxOf(col, row, width)];
      const isEdge = col === 0 || row === 0 || col === width - 1 || row === height - 1;
      if (isEdge) {
        if (t.terrain === 'water') borderWaterCount += 1;
        else borderWaterOk = false;
      }

      if (t.terrain === 'water') {
        waterCount += 1;
      } else if (t.terrain === 'plain' || t.terrain === 'pasture') {
        plainCount += 1;
      } else if (t.terrain === 'hill') {
        hillCount += 1;
      } else if (t.terrain === 'mountain') {
        mountainCount += 1;
        for (const n of getNeighbors(col, row, true)) {
          if (tiles[idxOf(n.col, n.row, width)].terrain === 'plain') {
            abruptMountains += 1;
            break;
          }
        }
      }
    }
  }

  const landCount = total - waterCount;
  const plainRatio = landCount > 0 ? plainCount / landCount : 0;

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let components = 0;

  for (let i = 0; i < total; i++) {
    if (tiles[i].terrain === 'water' || visited[i] === 1) continue;
    components += 1;
    let head = 0;
    let tail = 0;
    visited[i] = 1;
    queue[tail++] = i;

    while (head < tail) {
      const curr = queue[head++];
      const col = curr % width;
      const row = (curr - col) / width;
      for (const [dc, dr] of DIRS_4) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nc >= width || nr < 0 || nr >= height) continue;
        const ni = idxOf(nc, nr, width);
        if (tiles[ni].terrain !== 'water' && visited[ni] === 0) {
          visited[ni] = 1;
          queue[tail++] = ni;
        }
      }
    }
  }

  let minClanSeparation = Infinity;
  let spawnsValid = clanSpawns.length === CONFIG.CLANS.LIST.length;

  for (let a = 0; a < clanSpawns.length; a++) {
    const sp = clanSpawns[a];
    if (!inBounds(sp.col, sp.row) || tiles[idxOf(sp.col, sp.row, width)].terrain !== 'plain') {
      spawnsValid = false;
    }
    for (let b = a + 1; b < clanSpawns.length; b++) {
      const d = getDistance(sp.col, sp.row, clanSpawns[b].col, clanSpawns[b].row, 'euclidean');
      if (d < minClanSeparation) minClanSeparation = d;
    }
  }

  const plainRatioOk = plainRatio >= wg.PLAIN_RATIO_MIN && plainRatio <= wg.PLAIN_RATIO_MAX;
  const connectedOk = components === 1;
  const foothillBufferOk = abruptMountains === 0;
  const spawnSepOk = spawnsValid && (clanSpawns.length < 2 || minClanSeparation >= wg.MIN_CLAN_SEPARATION);

  return {
    valid: borderWaterOk && plainRatioOk && connectedOk && foothillBufferOk && spawnSepOk,
    borderWaterOk,
    borderWaterCount,
    plainRatioOk,
    connectedOk,
    connectedComponents: components,
    foothillBufferOk,
    abruptMountains,
    spawnSepOk,
    minClanSeparation: Number.isFinite(minClanSeparation) ? Math.round(minClanSeparation * 10) / 10 : 0,
    landCount,
    waterCount,
    plainCount,
    plainRatio,
    hillCount,
    mountainCount
  };
}

export function generateWorld(options = {}) {
  const width = CONFIG.MAP.WIDTH;
  const height = CONFIG.MAP.HEIGHT;
  const baseSeed = normalizeSeed(options.seed);
  const maxAttempts = options.maxAttempts ?? 12;
  const featherCoast = options.featherCoast !== false;
  const allowStartingTowns = options.allowStartingTowns === true;

  let lastResult = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const attemptSeed = (baseSeed + Math.imul(attempt, 2654435761)) >>> 0;
    const rng = createSeededRng(attemptSeed);
    const total = width * height;
    const grid = new Uint8Array(total);
    grid.fill(TERRAIN_PLAIN);
    const isMajorWater = new Uint8Array(total);

    applyWaterBorderAndCoast(grid, isMajorWater, width, height, rng, featherCoast);
    const inlandSeaCount = carveInlandSeas(grid, isMajorWater, width, height, rng, options.inlandSeaCount);
    const pondCount = carvePonds(grid, isMajorWater, width, height, rng, options.pondCount);

    if (!ensureSingleLandmass(grid, width, height)) {
      continue;
    }

    generateMountainsAndHills(grid, width, height, rng, attempt);

    const majorWaterDist = computeWaterDistance(grid, width, height, isMajorWater);
    const clanSpawns = placeClanSpawns(grid, majorWaterDist, width, height, rng);
    if (!clanSpawns) {
      continue;
    }

    const settlements = placeSettlements(
      grid,
      majorWaterDist,
      clanSpawns,
      width,
      height,
      rng,
      allowStartingTowns
    );
    const tiles = buildTileObjects(grid, settlements, width, height, rng);
    const validation = validateWorld(tiles, width, height, clanSpawns);

    let coastalSettlements = 0;
    for (const s of settlements) {
      if (s.isCoastal) coastalSettlements += 1;
    }

    lastResult = {
      seed: baseSeed,
      attemptSeed,
      width,
      height,
      tiles,
      settlements,
      clanSpawns,
      stats: {
        ...validation,
        inlandSeaCount,
        pondCount,
        coastalSettlements,
        interiorSettlements: settlements.length - coastalSettlements,
        attempts: attempt + 1
      }
    };

    if (validation.valid) {
      return lastResult;
    }
  }

  return lastResult;
}

export function applyWorldToState(state, world) {
  for (let i = 0; i < world.tiles.length; i++) {
    const src = world.tiles[i];
    const target = state.getTile(src.col, src.row);
    if (!target) continue;

    target.terrain = src.terrain;
    target.variant = src.variant;
    target.flip = src.flip;
    target.fodder = src.fodder;
    target.fodderStage = src.fodderStage;
    target.overlayVariants = [...src.overlayVariants];
    target.overlayFlips = [...src.overlayFlips];
    target.overlay = src.overlay;
    target.featureVariant = src.featureVariant;
    target.featureFlip = src.featureFlip;
    target.fortHits = src.fortHits;
    target.communityTier = src.communityTier;
    target.clusterId = src.clusterId;
    target.clusterName = src.clusterName;
    target.tributaryTurns = src.tributaryTurns;
  }

  if ('seed' in state) {
    state.seed = world.seed;
  }

  return {
    clanSpawns: world.clanSpawns,
    settlements: world.settlements,
    stats: world.stats
  };
}
