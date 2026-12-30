import { CONFIG } from './config.js';
import { ASSET_MANIFEST } from './assetManifest.js';

const TILE_W = CONFIG.MAP.TILE_WIDTH;
const TILE_H = CONFIG.MAP.TILE_HEIGHT;
const UNIT_SIZE = CONFIG.MAP.UNIT_CANVAS_SIZE;
const UNIT_CX = CONFIG.MAP.UNIT_ANCHOR_X;
const UNIT_CY = CONFIG.MAP.UNIT_ANCHOR_Y;

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawDiamondPath(ctx, w = TILE_W, h = TILE_H) {
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w, h / 2);
  ctx.lineTo(w / 2, h);
  ctx.lineTo(0, h / 2);
  ctx.closePath();
}

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function createFlippedCanvas(source, width, height) {
  const c = createCanvas(width, height);
  const ctx = c.getContext('2d');
  ctx.translate(width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(source, 0, 0, width, height);
  return c;
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawBuilding(ctx, x, y, w, h, roofColor, wallColor = '#d8cbb4') {
  ctx.fillStyle = wallColor;
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = roofColor;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 2, y - h);
  ctx.lineTo(x, y - h - Math.max(5, Math.round(w * 0.45)));
  ctx.lineTo(x + w / 2 + 2, y - h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function createTerrainPlaceholder(type) {
  const c = createCanvas(TILE_W, TILE_H);
  const ctx = c.getContext('2d');
  const baseColor = CONFIG.PLACEHOLDER_COLORS[type] || '#6b9c4a';

  ctx.save();
  drawDiamondPath(ctx);
  ctx.clip();

  if (type === 'water') {
    const grad = ctx.createLinearGradient(0, 0, 0, TILE_H);
    grad.addColorStop(0, '#3675a8');
    grad.addColorStop(1, '#1f496e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, TILE_W, TILE_H);
    ctx.strokeStyle = 'rgba(200, 232, 255, 0.32)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const y = 14 + i * 11;
      const x = 28 + (i % 2) * 18;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 12, y - 3, x + 24, y);
      ctx.stroke();
    }
  } else if (type === 'plain' || type === 'pasture') {
    const grad = ctx.createLinearGradient(0, 0, 0, TILE_H);
    grad.addColorStop(0, type === 'pasture' ? '#85c458' : '#73ab4e');
    grad.addColorStop(1, baseColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, TILE_W, TILE_H);
    const rng = seededRandom(type === 'pasture' ? 202 : 101);
    ctx.strokeStyle = 'rgba(42, 74, 24, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 18; i++) {
      const gx = 16 + rng() * 96;
      const gy = 10 + rng() * 44;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2, gy - 4);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 2, gy - 3);
      ctx.stroke();
    }
  } else if (type === 'hill') {
    ctx.fillStyle = '#8b9952';
    ctx.fillRect(0, 0, TILE_W, TILE_H);
    ctx.fillStyle = '#b59d65';
    ctx.beginPath();
    ctx.ellipse(52, 34, 28, 16, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#9c8653';
    ctx.beginPath();
    ctx.ellipse(78, 38, 25, 14, 0, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(65, 50, 26, 0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(52, 34, 28, 16, 0, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(78, 38, 25, 14, 0, Math.PI, 0);
    ctx.stroke();
  } else if (type === 'mountain') {
    ctx.fillStyle = '#7e7d6b';
    ctx.fillRect(0, 0, TILE_W, TILE_H);
    ctx.fillStyle = '#686460';
    ctx.beginPath();
    ctx.moveTo(18, 44);
    ctx.lineTo(48, 16);
    ctx.lineTo(74, 46);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#847f79';
    ctx.beginPath();
    ctx.moveTo(40, 48);
    ctx.lineTo(72, 6);
    ctx.lineTo(106, 48);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5c5854';
    ctx.beginPath();
    ctx.moveTo(72, 6);
    ctx.lineTo(106, 48);
    ctx.lineTo(74, 48);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#eef2f5';
    ctx.beginPath();
    ctx.moveTo(72, 6);
    ctx.lineTo(61, 20);
    ctx.lineTo(69, 17);
    ctx.lineTo(75, 22);
    ctx.lineTo(83, 20);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'fenced' || type === 'walled') {
    ctx.fillStyle = '#7a6b42';
    ctx.fillRect(0, 0, TILE_W, TILE_H);
    ctx.strokeStyle = '#524426';
    ctx.lineWidth = 2;
    for (let i = -30; i < 130; i += 9) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 64, 64);
      ctx.stroke();
    }
    ctx.strokeStyle = type === 'fenced' ? '#c99f62' : '#d2cec6';
    ctx.lineWidth = type === 'fenced' ? 3 : 5;
    drawDiamondPath(ctx, TILE_W, TILE_H);
    ctx.stroke();
    if (type === 'fenced') {
      ctx.fillStyle = '#80572a';
      const posts = [[64, 5], [96, 19], [120, 32], [96, 45], [64, 59], [32, 45], [8, 32], [32, 19]];
      for (const [px, py] of posts) {
        ctx.fillRect(px - 2, py - 4, 4, 8);
      }
    }
  } else {
    ctx.fillStyle = '#7c8f4b';
    ctx.fillRect(0, 0, TILE_W, TILE_H);
    ctx.fillStyle = 'rgba(196, 172, 128, 0.72)';
    ctx.beginPath();
    ctx.ellipse(64, 34, 36, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    if (type === 'homestead') {
      drawBuilding(ctx, 64, 38, 16, 11, '#a6653c');
    } else if (type === 'village') {
      drawBuilding(ctx, 48, 36, 14, 10, '#a6653c');
      drawBuilding(ctx, 78, 35, 14, 10, '#8f5232');
      drawBuilding(ctx, 64, 44, 16, 11, '#b56d3d');
    } else if (type === 'town') {
      ctx.strokeStyle = '#997244';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(64, 34, 42, 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      drawBuilding(ctx, 46, 36, 15, 12, '#9e5034');
      drawBuilding(ctx, 80, 36, 15, 12, '#9e5034');
      drawBuilding(ctx, 64, 44, 18, 14, '#c46a35');
      drawBuilding(ctx, 64, 29, 12, 11, '#85402a');
    } else if (type === 'city') {
      ctx.strokeStyle = '#cfcbc2';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(64, 34, 45, 21, 0, 0, Math.PI * 2);
      ctx.stroke();
      drawBuilding(ctx, 42, 37, 16, 14, '#8f3f2c');
      drawBuilding(ctx, 86, 37, 16, 14, '#8f3f2c');
      drawBuilding(ctx, 56, 44, 16, 15, '#b55635');
      drawBuilding(ctx, 74, 44, 16, 15, '#a84c30');
      drawBuilding(ctx, 64, 30, 14, 16, '#7a3123');
    } else if (type === 'metropolis') {
      ctx.strokeStyle = '#e0d9c8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(64, 34, 49, 23, 0, 0, Math.PI * 2);
      ctx.stroke();
      drawBuilding(ctx, 36, 36, 14, 16, '#7d2f28');
      drawBuilding(ctx, 92, 36, 14, 16, '#7d2f28');
      drawBuilding(ctx, 50, 44, 16, 17, '#a64130');
      drawBuilding(ctx, 78, 44, 16, 17, '#a64130');
      drawBuilding(ctx, 64, 33, 18, 22, '#d4a64a', '#e8dec8');
    }
  }

  ctx.restore();

  drawDiamondPath(ctx);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.lineWidth = 1;
  ctx.stroke();

  return c;
}

function createOverlayPlaceholder(overlayKey) {
  const c = createCanvas(TILE_W, TILE_H);
  const ctx = c.getContext('2d');
  const stageNum = Number(overlayKey.split('_')[1]) || 1;
  const rng = seededRandom(stageNum * 7919);

  ctx.save();
  drawDiamondPath(ctx);
  ctx.clip();

  if (stageNum === 1) {
    ctx.fillStyle = 'rgba(138, 122, 66, 0.28)';
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.ellipse(22 + rng() * 84, 14 + rng() * 36, 6 + rng() * 7, 3 + rng() * 4, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stageNum === 2) {
    ctx.fillStyle = 'rgba(130, 102, 54, 0.45)';
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.ellipse(16 + rng() * 96, 10 + rng() * 44, 8 + rng() * 9, 4 + rng() * 5, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stageNum === 3) {
    ctx.fillStyle = 'rgba(122, 88, 46, 0.72)';
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      ctx.ellipse(12 + rng() * 104, 8 + rng() * 48, 10 + rng() * 12, 5 + rng() * 6, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = 'rgba(107, 74, 42, 0.94)';
    ctx.fillRect(0, 0, TILE_W, TILE_H);
    ctx.fillStyle = 'rgba(84, 57, 31, 0.45)';
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.ellipse(12 + rng() * 104, 8 + rng() * 48, 7 + rng() * 9, 3 + rng() * 4, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  return c;
}

function createUnitPlaceholder(unitType) {
  const c = createCanvas(UNIT_SIZE, UNIT_SIZE);
  const ctx = c.getContext('2d');

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(UNIT_CX, UNIT_CY + 14, 24, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(15, 18, 22, 0.8)';
  ctx.lineWidth = 2;

  if (unitType === 'mountedWarrior' || unitType === 'shepherd') {
    ctx.fillStyle = '#754c2e';
    ctx.beginPath();
    ctx.ellipse(UNIT_CX, UNIT_CY + 4, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#754c2e';
    ctx.beginPath();
    ctx.moveTo(UNIT_CX + 12, UNIT_CY);
    ctx.lineTo(UNIT_CX + 20, UNIT_CY - 14);
    ctx.lineTo(UNIT_CX + 26, UNIT_CY - 10);
    ctx.lineTo(UNIT_CX + 17, UNIT_CY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#c4bba8';
    ctx.fillRect(UNIT_CX - 6, UNIT_CY - 16, 12, 16);
    ctx.strokeRect(UNIT_CX - 6, UNIT_CY - 16, 12, 16);

    ctx.fillStyle = '#e6cfb2';
    ctx.beginPath();
    ctx.arc(UNIT_CX, UNIT_CY - 22, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (unitType === 'mountedWarrior') {
      ctx.strokeStyle = '#d9dce0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(UNIT_CX - 10, UNIT_CY + 4);
      ctx.lineTo(UNIT_CX + 14, UNIT_CY - 38);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#bfa06b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(UNIT_CX - 10, UNIT_CY + 6);
      ctx.lineTo(UNIT_CX - 14, UNIT_CY - 28);
      ctx.arc(UNIT_CX - 19, UNIT_CY - 28, 5, 0, Math.PI, true);
      ctx.stroke();
    }
  } else if (unitType === 'livestock') {
    const offsets = [[-11, 2], [9, 6], [0, -5]];
    for (const [ox, oy] of offsets) {
      ctx.fillStyle = '#ede7da';
      ctx.beginPath();
      ctx.ellipse(UNIT_CX + ox, UNIT_CY + oy, 9, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#4f4840';
      ctx.beginPath();
      ctx.arc(UNIT_CX + ox + 8, UNIT_CY + oy - 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (unitType === 'utilityCart') {
    ctx.fillStyle = '#8a6239';
    ctx.fillRect(UNIT_CX - 18, UNIT_CY - 6, 36, 14);
    ctx.strokeRect(UNIT_CX - 18, UNIT_CY - 6, 36, 14);
    ctx.fillStyle = '#d9cfb8';
    ctx.beginPath();
    ctx.ellipse(UNIT_CX, UNIT_CY - 6, 17, 13, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4d3620';
    for (const wx of [-12, 12]) {
      ctx.beginPath();
      ctx.arc(UNIT_CX + wx, UNIT_CY + 10, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (unitType === 'packedTent') {
    ctx.fillStyle = '#755331';
    ctx.fillRect(UNIT_CX - 18, UNIT_CY, 36, 9);
    ctx.strokeRect(UNIT_CX - 18, UNIT_CY, 36, 9);
    ctx.fillStyle = '#e6ddcc';
    ctx.fillRect(UNIT_CX - 14, UNIT_CY - 14, 28, 14);
    ctx.strokeRect(UNIT_CX - 14, UNIT_CY - 14, 28, 14);
    ctx.strokeStyle = '#994c38';
    ctx.beginPath();
    ctx.moveTo(UNIT_CX - 14, UNIT_CY - 7);
    ctx.lineTo(UNIT_CX + 14, UNIT_CY - 7);
    ctx.stroke();
    ctx.fillStyle = '#4d3620';
    for (const wx of [-11, 11]) {
      ctx.beginPath();
      ctx.arc(UNIT_CX + wx, UNIT_CY + 11, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (unitType === 'unpackedTent') {
    ctx.fillStyle = '#ebe3d3';
    ctx.fillRect(UNIT_CX - 22, UNIT_CY - 8, 44, 20);
    ctx.strokeRect(UNIT_CX - 22, UNIT_CY - 8, 44, 20);
    ctx.fillStyle = '#dfd3bd';
    ctx.beginPath();
    ctx.ellipse(UNIT_CX, UNIT_CY - 8, 23, 18, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#634329';
    ctx.fillRect(UNIT_CX - 6, UNIT_CY - 2, 12, 14);
    ctx.fillStyle = '#a83c32';
    ctx.fillRect(UNIT_CX - 22, UNIT_CY - 10, 44, 4);
    ctx.fillStyle = '#4a3525';
    ctx.beginPath();
    ctx.ellipse(UNIT_CX, UNIT_CY - 24, 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#8b939c';
    ctx.fillRect(UNIT_CX - 8, UNIT_CY - 12, 16, 20);
    ctx.strokeRect(UNIT_CX - 8, UNIT_CY - 12, 16, 20);
    ctx.fillStyle = '#e6cfb2';
    ctx.beginPath();
    ctx.arc(UNIT_CX, UNIT_CY - 18, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#a66b3c';
    ctx.beginPath();
    ctx.ellipse(UNIT_CX + 10, UNIT_CY - 2, 7, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  return c;
}

function makeTileEntry(source, filename, isPlaceholder) {
  const width = source.naturalWidth || source.width || TILE_W;
  const height = source.naturalHeight || source.height || TILE_H;
  return {
    image: source,
    flipped: createFlippedCanvas(source, width, height),
    width,
    height,
    filename,
    isPlaceholder
  };
}

function makeUnitEntry(src, filename, isPlaceholder) {
  return {
    src,
    filename,
    isPlaceholder
  };
}

function resolveVariant(list, variantIndex, fallback) {
  if (!list || list.length === 0) return fallback;
  const idx = Number.isInteger(variantIndex) && variantIndex >= 0 && variantIndex < list.length
    ? variantIndex
    : 0;
  const chosen = list[idx];
  if (chosen && !chosen.isPlaceholder) return chosen;
  const firstReal = list.find((item) => item && !item.isPlaceholder);
  return firstReal || chosen || fallback;
}

function pickVariantIndex(list) {
  if (!list || list.length === 0) return 0;
  const realIndices = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && !list[i].isPlaceholder) {
      realIndices.push(i);
    }
  }
  if (realIndices.length > 0) {
    return realIndices[Math.floor(Math.random() * realIndices.length)];
  }
  return Math.floor(Math.random() * list.length);
}

export const assets = {
  terrain: {},
  overlays: {},
  units: {},
  fallbackTerrain: null,
  fallbackUnit: null,
  missingFiles: [],
  stats: { total: 0, loaded: 0, placeholders: 0 },
  ready: false,

  async loadAll(onProgress = null) {
    this.terrain = {};
    this.overlays = {};
    this.units = {};
    this.missingFiles = [];
    this.stats = { total: 0, loaded: 0, placeholders: 0 };
    this.ready = false;

    this.fallbackTerrain = makeTileEntry(createTerrainPlaceholder('plain'), 'fallback_plain', true);
    this.fallbackUnit = makeUnitEntry(
      createUnitPlaceholder('mountedWarrior').toDataURL('image/png'),
      'fallback_unit',
      true
    );

    const base = ASSET_MANIFEST.BASE_PATH;
    const tasks = [];

    for (const [key, files] of Object.entries(ASSET_MANIFEST.TERRAIN)) {
      this.terrain[key] = [];
      if (!files.length) {
        this.terrain[key].push(makeTileEntry(createTerrainPlaceholder(key), `${key}_placeholder`, true));
        continue;
      }
      files.forEach((filename, index) => {
        const src = `${base}${filename}`;
        tasks.push({ group: 'terrain', key, index, filename, src });
      });
    }

    for (const [key, files] of Object.entries(ASSET_MANIFEST.OVERLAYS)) {
      this.overlays[key] = [];
      if (!files.length) {
        this.overlays[key].push(makeTileEntry(createOverlayPlaceholder(key), `${key}_placeholder`, true));
        continue;
      }
      files.forEach((filename, index) => {
        const src = `${base}${filename}`;
        tasks.push({ group: 'overlays', key, index, filename, src });
      });
    }

    for (const [key, files] of Object.entries(ASSET_MANIFEST.UNITS)) {
      this.units[key] = [];
      if (!files.length) {
        const url = createUnitPlaceholder(key).toDataURL('image/png');
        this.units[key].push(makeUnitEntry(url, `${key}_placeholder`, true));
        continue;
      }
      files.forEach((filename, index) => {
        const src = `${base}${filename}`;
        tasks.push({ group: 'units', key, index, filename, src });
      });
    }

    this.stats.total = tasks.length;
    let completed = 0;

    await Promise.all(
      tasks.map(async (task) => {
        const img = await loadImage(task.src);
        completed += 1;

        if (img) {
          this.stats.loaded += 1;
          if (task.group === 'units') {
            this.units[task.key][task.index] = makeUnitEntry(task.src, task.filename, false);
          } else {
            this[task.group][task.key][task.index] = makeTileEntry(img, task.filename, false);
          }
        } else {
          this.stats.placeholders += 1;
          this.missingFiles.push(task.filename);
          if (task.group === 'terrain') {
            this.terrain[task.key][task.index] = makeTileEntry(
              createTerrainPlaceholder(task.key),
              task.filename,
              true
            );
          } else if (task.group === 'overlays') {
            this.overlays[task.key][task.index] = makeTileEntry(
              createOverlayPlaceholder(task.key),
              task.filename,
              true
            );
          } else {
            const url = createUnitPlaceholder(task.key).toDataURL('image/png');
            this.units[task.key][task.index] = makeUnitEntry(url, task.filename, true);
          }
        }

        if (typeof onProgress === 'function') {
          onProgress(completed, tasks.length, task.filename);
        }
      })
    );

    if (this.missingFiles.length > 0) {
      console.warn('Steppe Nomad missing assets (using placeholders):', this.missingFiles);
    }

    this.ready = true;
    return this.getSummary();
  },

  getTerrainCount(type) {
    const key = type === 'pasture' && !this.terrain.pasture ? 'plain' : type;
    return (this.terrain[key] || []).length || 1;
  },

  pickTerrainVariant(type) {
    const key = type === 'pasture' && !this.terrain.pasture ? 'plain' : type;
    return pickVariantIndex(this.terrain[key]);
  },

  getTerrainAsset(type, variantIndex = 0) {
    const key = type === 'pasture' && !this.terrain.pasture ? 'plain' : type;
    return resolveVariant(this.terrain[key], variantIndex, this.fallbackTerrain);
  },

  getOverlayCount(overlayKey) {
    return (this.overlays[overlayKey] || []).length;
  },

  pickOverlayVariant(overlayKey) {
    return pickVariantIndex(this.overlays[overlayKey]);
  },

  getOverlayAsset(overlayKey, variantIndex = 0) {
    return resolveVariant(this.overlays[overlayKey], variantIndex, null);
  },

  getUnitCount(unitType) {
    return (this.units[unitType] || []).length || 1;
  },

  pickUnitVariant(unitType) {
    return pickVariantIndex(this.units[unitType]);
  },

  getUnitAsset(unitType, variantIndex = 0) {
    return resolveVariant(this.units[unitType], variantIndex, this.fallbackUnit);
  },

  getUnitSrc(unitType, variantIndex = 0) {
    return this.getUnitAsset(unitType, variantIndex).src;
  },

  getSummary() {
    return {
      total: this.stats.total,
      loaded: this.stats.loaded,
      placeholders: this.stats.placeholders,
      missingFiles: [...this.missingFiles]
    };
  }
};
