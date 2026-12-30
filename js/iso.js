import { CONFIG } from './config.js';

const MAP_W = CONFIG.MAP.WIDTH;
const MAP_H = CONFIG.MAP.HEIGHT;
const TILE_W = CONFIG.MAP.TILE_WIDTH;
const TILE_H = CONFIG.MAP.TILE_HEIGHT;
const HALF_W = CONFIG.MAP.TILE_HALF_W;
const HALF_H = CONFIG.MAP.TILE_HALF_H;

const WORLD_MIN_X = -MAP_H * HALF_W;
const WORLD_MAX_X = MAP_W * HALF_W;
const WORLD_MIN_Y = -HALF_H;
const WORLD_MAX_Y = (MAP_W + MAP_H - 1) * HALF_H;

const WORLD_BOUNDS = {
  minX: WORLD_MIN_X,
  maxX: WORLD_MAX_X,
  minY: WORLD_MIN_Y,
  maxY: WORLD_MAX_Y,
  width: WORLD_MAX_X - WORLD_MIN_X,
  height: WORLD_MAX_Y - WORLD_MIN_Y,
  centerX: (WORLD_MIN_X + WORLD_MAX_X) * 0.5,
  centerY: (WORLD_MIN_Y + WORLD_MAX_Y) * 0.5
};

const DIRS_4 = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
];

const DIRS_8 = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1]
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function inBounds(col, row) {
  return col >= 0 && col < MAP_W && row >= 0 && row < MAP_H;
}

export function getWorldBounds() {
  return { ...WORLD_BOUNDS };
}

export function gridToWorld(col, row) {
  return {
    x: (col - row) * HALF_W,
    y: (col + row) * HALF_H
  };
}

export function gridToTileTopLeft(col, row) {
  return {
    x: (col - row) * HALF_W - HALF_W,
    y: (col + row) * HALF_H - HALF_H
  };
}

export function worldToGridFloat(wx, wy) {
  const gx = wx / HALF_W;
  const gy = wy / HALF_H;
  return {
    col: (gx + gy) * 0.5,
    row: (gy - gx) * 0.5
  };
}

export function worldToGrid(wx, wy) {
  const { col, row } = worldToGridFloat(wx, wy);
  return {
    col: Math.round(col),
    row: Math.round(row)
  };
}

export function worldToScreen(wx, wy, camera) {
  return {
    x: (wx - camera.x) * camera.zoom + camera.viewportWidth * 0.5,
    y: (wy - camera.y) * camera.zoom + camera.viewportHeight * 0.5
  };
}

export function screenToWorld(sx, sy, camera) {
  return {
    x: (sx - camera.viewportWidth * 0.5) / camera.zoom + camera.x,
    y: (sy - camera.viewportHeight * 0.5) / camera.zoom + camera.y
  };
}

export function gridToScreen(col, row, camera) {
  const world = gridToWorld(col, row);
  return worldToScreen(world.x, world.y, camera);
}

export function screenToGrid(sx, sy, camera) {
  const world = screenToWorld(sx, sy, camera);
  return worldToGrid(world.x, world.y);
}

export function pickTile(sx, sy, camera) {
  const tile = screenToGrid(sx, sy, camera);
  return inBounds(tile.col, tile.row) ? tile : null;
}

export function createCamera(viewportWidth = 1280, viewportHeight = 720, zoom = CONFIG.CAMERA.DEFAULT_ZOOM) {
  const camera = {
    x: WORLD_BOUNDS.centerX,
    y: WORLD_BOUNDS.centerY,
    zoom: clamp(zoom, CONFIG.CAMERA.MIN_ZOOM, CONFIG.CAMERA.MAX_ZOOM),
    viewportWidth: Math.max(1, viewportWidth),
    viewportHeight: Math.max(1, viewportHeight)
  };
  return clampCamera(camera);
}

export function clampCamera(camera) {
  camera.zoom = clamp(camera.zoom, CONFIG.CAMERA.MIN_ZOOM, CONFIG.CAMERA.MAX_ZOOM);

  const pad = CONFIG.CAMERA.EDGE_PADDING;
  const viewHalfW = (camera.viewportWidth * 0.5) / camera.zoom;
  const viewHalfH = (camera.viewportHeight * 0.5) / camera.zoom;

  const spanX = WORLD_BOUNDS.width * 0.5 + pad;
  const spanY = WORLD_BOUNDS.height * 0.5 + pad;

  if (viewHalfW >= spanX) {
    camera.x = WORLD_BOUNDS.centerX;
  } else {
    const minX = WORLD_BOUNDS.minX - pad + viewHalfW;
    const maxX = WORLD_BOUNDS.maxX + pad - viewHalfW;
    camera.x = clamp(camera.x, minX, maxX);
  }

  if (viewHalfH >= spanY) {
    camera.y = WORLD_BOUNDS.centerY;
  } else {
    const minY = WORLD_BOUNDS.minY - pad + viewHalfH;
    const maxY = WORLD_BOUNDS.maxY + pad - viewHalfH;
    camera.y = clamp(camera.y, minY, maxY);
  }

  return camera;
}

export function resizeCamera(camera, viewportWidth, viewportHeight) {
  camera.viewportWidth = Math.max(1, viewportWidth);
  camera.viewportHeight = Math.max(1, viewportHeight);
  return clampCamera(camera);
}

export function panCameraByScreen(camera, dxScreen, dyScreen) {
  camera.x -= dxScreen / camera.zoom;
  camera.y -= dyScreen / camera.zoom;
  return clampCamera(camera);
}

export function centerCameraOnTile(camera, col, row) {
  const world = gridToWorld(col, row);
  camera.x = world.x;
  camera.y = world.y;
  return clampCamera(camera);
}

export function zoomCameraAt(camera, nextZoom, screenX = camera.viewportWidth * 0.5, screenY = camera.viewportHeight * 0.5) {
  const targetZoom = clamp(nextZoom, CONFIG.CAMERA.MIN_ZOOM, CONFIG.CAMERA.MAX_ZOOM);
  const anchorWorld = screenToWorld(screenX, screenY, camera);
  camera.zoom = targetZoom;
  camera.x = anchorWorld.x - (screenX - camera.viewportWidth * 0.5) / camera.zoom;
  camera.y = anchorWorld.y - (screenY - camera.viewportHeight * 0.5) / camera.zoom;
  return clampCamera(camera);
}

export function getVisibleBounds(camera, margins = {}) {
  const padLeft = margins.left ?? TILE_W;
  const padRight = margins.right ?? TILE_W;
  const padTop = margins.top ?? 192;
  const padBottom = margins.bottom ?? TILE_H;

  const topLeft = screenToWorld(0, 0, camera);
  const bottomRight = screenToWorld(camera.viewportWidth, camera.viewportHeight, camera);

  const minWX = topLeft.x - padLeft;
  const maxWX = bottomRight.x + padRight;
  const minWY = topLeft.y - padTop;
  const maxWY = bottomRight.y + padBottom;

  const maxSumLimit = MAP_W + MAP_H - 2;
  const minSum = clamp(Math.floor(minWY / HALF_H), 0, maxSumLimit);
  const maxSum = clamp(Math.ceil(maxWY / HALF_H), 0, maxSumLimit);
  const minDiff = Math.floor(minWX / HALF_W);
  const maxDiff = Math.ceil(maxWX / HALF_W);

  const c1 = worldToGridFloat(minWX, minWY);
  const c2 = worldToGridFloat(maxWX, maxWY);
  const c3 = worldToGridFloat(maxWX, minWY);
  const c4 = worldToGridFloat(minWX, maxWY);

  return {
    minSum,
    maxSum,
    minDiff,
    maxDiff,
    minCol: clamp(Math.floor(c1.col), 0, MAP_W - 1),
    maxCol: clamp(Math.ceil(c2.col), 0, MAP_W - 1),
    minRow: clamp(Math.floor(c3.row), 0, MAP_H - 1),
    maxRow: clamp(Math.ceil(c4.row), 0, MAP_H - 1)
  };
}

export function forEachVisibleTile(camera, callback, margins = {}) {
  const { minSum, maxSum, minDiff, maxDiff } = getVisibleBounds(camera, margins);
  const maxColDouble = (MAP_W - 1) * 2;
  const maxRowDouble = (MAP_H - 1) * 2;

  for (let sum = minSum; sum <= maxSum; sum++) {
    let lowDiff = Math.max(minDiff, -sum, sum - maxRowDouble);
    const highDiff = Math.min(maxDiff, sum, maxColDouble - sum);
    if (((lowDiff + sum) & 1) !== 0) {
      lowDiff += 1;
    }
    for (let diff = lowDiff; diff <= highDiff; diff += 2) {
      const col = (sum + diff) >> 1;
      const row = (sum - diff) >> 1;
      callback(col, row, sum);
    }
  }
}

export function getDistance(c1, r1, c2, r2, mode = 'chebyshev') {
  const dc = Math.abs(c1 - c2);
  const dr = Math.abs(r1 - r2);
  if (mode === 'manhattan') return dc + dr;
  if (mode === 'euclidean') return Math.hypot(dc, dr);
  return Math.max(dc, dr);
}

export function getNeighbors(col, row, includeDiagonals = true) {
  const dirs = includeDiagonals ? DIRS_8 : DIRS_4;
  const result = [];
  for (const [dc, dr] of dirs) {
    const nc = col + dc;
    const nr = row + dr;
    if (inBounds(nc, nr)) {
      result.push({ col: nc, row: nr });
    }
  }
  return result;
}
