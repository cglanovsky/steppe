import { CONFIG } from './config.js';
import { pickTile, panCameraByScreen, zoomCameraAt } from './iso.js';

const DRAG_THRESHOLD = 6;
const PAN_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD'
]);

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(target.isContentEditable)
  );
}

function isSameTile(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.col === b.col && a.row === b.row;
}

export class InputController {
  constructor(viewport, camera, options = {}) {
    this.viewport = viewport;
    this.camera = camera;
    this.callbacks = {
      onTileClick: options.onTileClick || null,
      onTileRightClick: options.onTileRightClick || null,
      onTileHover: options.onTileHover || null,
      onCameraChange: options.onCameraChange || null,
      onEscape: options.onEscape || null,
      onKeyAction: options.onKeyAction || null
    };
    this.buttons = options.buttons || {};

    this.activePointers = new Map();
    this.pressedKeys = new Set();
    this.hoveredTile = null;

    this.isPointerDown = false;
    this.downButton = -1;
    this.startPoint = null;
    this.lastPoint = null;
    this.hasDragged = false;
    this.lastPinchDistance = null;
    this.lastPinchMid = null;

    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundPointerLeave = this.handlePointerLeave.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextMenu = this.handleContextMenu.bind(this);
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundWindowBlur = this.handleWindowBlur.bind(this);

    this.boundZoomIn = () => this.zoomIn();
    this.boundZoomOut = () => this.zoomOut();
    this.boundZoomReset = () => this.resetZoom();

    this.attach();
  }

  attach() {
    this.viewport.addEventListener('pointerdown', this.boundPointerDown);
    this.viewport.addEventListener('pointermove', this.boundPointerMove);
    this.viewport.addEventListener('pointerup', this.boundPointerUp);
    this.viewport.addEventListener('pointercancel', this.boundPointerUp);
    this.viewport.addEventListener('pointerleave', this.boundPointerLeave);
    this.viewport.addEventListener('wheel', this.boundWheel, { passive: false });
    this.viewport.addEventListener('contextmenu', this.boundContextMenu);

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundWindowBlur);

    if (this.buttons.zoomIn) {
      this.buttons.zoomIn.addEventListener('click', this.boundZoomIn);
    }
    if (this.buttons.zoomOut) {
      this.buttons.zoomOut.addEventListener('click', this.boundZoomOut);
    }
    if (this.buttons.zoomReset) {
      this.buttons.zoomReset.addEventListener('click', this.boundZoomReset);
    }
  }

  destroy() {
    this.viewport.removeEventListener('pointerdown', this.boundPointerDown);
    this.viewport.removeEventListener('pointermove', this.boundPointerMove);
    this.viewport.removeEventListener('pointerup', this.boundPointerUp);
    this.viewport.removeEventListener('pointercancel', this.boundPointerUp);
    this.viewport.removeEventListener('pointerleave', this.boundPointerLeave);
    this.viewport.removeEventListener('wheel', this.boundWheel);
    this.viewport.removeEventListener('contextmenu', this.boundContextMenu);

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundWindowBlur);

    if (this.buttons.zoomIn) {
      this.buttons.zoomIn.removeEventListener('click', this.boundZoomIn);
    }
    if (this.buttons.zoomOut) {
      this.buttons.zoomOut.removeEventListener('click', this.boundZoomOut);
    }
    if (this.buttons.zoomReset) {
      this.buttons.zoomReset.removeEventListener('click', this.boundZoomReset);
    }

    this.activePointers.clear();
    this.pressedKeys.clear();
    this.viewport.classList.remove('is-panning');
  }

  getLocalPoint(event) {
    const rect = this.viewport.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };
  }

  notifyCameraChange() {
    if (this.callbacks.onCameraChange) {
      this.callbacks.onCameraChange(this.camera);
    }
  }

  updateHover(localPoint, clientEvent) {
    const nextTile = pickTile(localPoint.x, localPoint.y, this.camera);
    const changed = !isSameTile(this.hoveredTile, nextTile);
    this.hoveredTile = nextTile;

    if (this.callbacks.onTileHover) {
      const clientPos = clientEvent ? { x: clientEvent.clientX, y: clientEvent.clientY } : null;
      this.callbacks.onTileHover(nextTile, clientPos, changed);
    }
  }

  handlePointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1) {
      return;
    }

    const pt = this.getLocalPoint(event);
    this.activePointers.set(event.pointerId, pt);

    try {
      this.viewport.setPointerCapture(event.pointerId);
    } catch {
      /* ignore capture errors */
    }

    if (this.activePointers.size === 1) {
      this.isPointerDown = true;
      this.downButton = event.button;
      this.startPoint = pt;
      this.lastPoint = pt;
      this.hasDragged = false;
      this.lastPinchDistance = null;
      this.lastPinchMid = null;
    } else if (this.activePointers.size === 2) {
      this.hasDragged = true;
      this.viewport.classList.add('is-panning');
      const pinch = this.getPinchState();
      this.lastPinchDistance = pinch.distance;
      this.lastPinchMid = pinch.mid;
    }
  }

  handlePointerMove(event) {
    const pt = this.getLocalPoint(event);

    if (this.activePointers.has(event.pointerId)) {
      this.activePointers.set(event.pointerId, pt);
    }

    if (this.activePointers.size >= 2) {
      const pinch = this.getPinchState();
      if (this.lastPinchDistance > 0 && pinch.distance > 0) {
        const scale = pinch.distance / this.lastPinchDistance;
        zoomCameraAt(this.camera, this.camera.zoom * scale, pinch.mid.x, pinch.mid.y);
      }
      if (this.lastPinchMid) {
        panCameraByScreen(
          this.camera,
          pinch.mid.x - this.lastPinchMid.x,
          pinch.mid.y - this.lastPinchMid.y
        );
      }
      this.lastPinchDistance = pinch.distance;
      this.lastPinchMid = pinch.mid;
      this.notifyCameraChange();
      return;
    }

    if (this.isPointerDown && this.activePointers.size === 1) {
      const totalDist = Math.hypot(pt.x - this.startPoint.x, pt.y - this.startPoint.y);
      if (!this.hasDragged && totalDist >= DRAG_THRESHOLD) {
        this.hasDragged = true;
        this.viewport.classList.add('is-panning');
      }

      if (this.hasDragged) {
        const dx = pt.x - this.lastPoint.x;
        const dy = pt.y - this.lastPoint.y;
        this.lastPoint = pt;
        panCameraByScreen(this.camera, dx, dy);
        this.notifyCameraChange();
        return;
      }
    }

    if (event.pointerType !== 'touch') {
      this.updateHover(pt, event);
    }
  }

  handlePointerUp(event) {
    const pt = this.getLocalPoint(event);
    const wasPrimaryClick =
      this.isPointerDown &&
      this.activePointers.size === 1 &&
      !this.hasDragged &&
      (event.pointerType !== 'mouse' || this.downButton === 0);

    try {
      if (this.viewport.hasPointerCapture(event.pointerId)) {
        this.viewport.releasePointerCapture(event.pointerId);
      }
    } catch {
      /* ignore release errors */
    }

    this.activePointers.delete(event.pointerId);

    if (this.activePointers.size === 1) {
      const [remainingPt] = this.activePointers.values();
      this.lastPoint = remainingPt;
      this.lastPinchDistance = null;
      this.lastPinchMid = null;
      return;
    }

    if (this.activePointers.size === 0) {
      this.isPointerDown = false;
      this.downButton = -1;
      this.startPoint = null;
      this.lastPoint = null;
      this.lastPinchDistance = null;
      this.lastPinchMid = null;
      this.viewport.classList.remove('is-panning');

      if (wasPrimaryClick && event.type === 'pointerup') {
        const tile = pickTile(pt.x, pt.y, this.camera);
        if (this.callbacks.onTileClick) {
          this.callbacks.onTileClick(tile, event);
        }
      }
    }
  }

  handlePointerLeave() {
    if (this.isPointerDown) return;
    if (this.hoveredTile !== null) {
      this.hoveredTile = null;
      if (this.callbacks.onTileHover) {
        this.callbacks.onTileHover(null, null, true);
      }
    }
  }

  handleWheel(event) {
    event.preventDefault();
    const pt = this.getLocalPoint(event);
    const direction = event.deltaY < 0 ? 1 : -1;
    const step = Math.abs(event.deltaY) < 40 ? 0.06 : CONFIG.CAMERA.ZOOM_STEP;
    const multiplier = direction > 0 ? 1 + step : 1 / (1 + step);
    zoomCameraAt(this.camera, this.camera.zoom * multiplier, pt.x, pt.y);
    this.notifyCameraChange();
    this.updateHover(pt, event);
  }

  handleContextMenu(event) {
    event.preventDefault();
    const pt = this.getLocalPoint(event);
    const tile = pickTile(pt.x, pt.y, this.camera);
    if (this.callbacks.onTileRightClick) {
      this.callbacks.onTileRightClick(tile, event);
    }
  }

  handleKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTypingTarget(event.target)) return;

    if (PAN_KEYS.has(event.code)) {
      this.pressedKeys.add(event.code);
      event.preventDefault();
      return;
    }

    if (event.code === 'Escape') {
      if (this.callbacks.onEscape) this.callbacks.onEscape(event);
      return;
    }

    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.zoomIn();
      return;
    }

    if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      this.zoomOut();
      return;
    }

    if (event.key === '0') {
      event.preventDefault();
      this.resetZoom();
      return;
    }

    if (this.callbacks.onKeyAction) {
      this.callbacks.onKeyAction(event.code, event);
    }
  }

  handleKeyUp(event) {
    this.pressedKeys.delete(event.code);
  }

  handleWindowBlur() {
    this.pressedKeys.clear();
  }

  getPinchState() {
    const pts = Array.from(this.activePointers.values());
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    return {
      distance: Math.hypot(dx, dy),
      mid: {
        x: (pts[0].x + pts[1].x) * 0.5,
        y: (pts[0].y + pts[1].y) * 0.5
      }
    };
  }

  zoomIn(screenX = this.camera.viewportWidth * 0.5, screenY = this.camera.viewportHeight * 0.5) {
    const nextZoom = this.camera.zoom * (1 + CONFIG.CAMERA.ZOOM_STEP);
    zoomCameraAt(this.camera, nextZoom, screenX, screenY);
    this.notifyCameraChange();
  }

  zoomOut(screenX = this.camera.viewportWidth * 0.5, screenY = this.camera.viewportHeight * 0.5) {
    const nextZoom = this.camera.zoom / (1 + CONFIG.CAMERA.ZOOM_STEP);
    zoomCameraAt(this.camera, nextZoom, screenX, screenY);
    this.notifyCameraChange();
  }

  resetZoom() {
    zoomCameraAt(
      this.camera,
      CONFIG.CAMERA.DEFAULT_ZOOM,
      this.camera.viewportWidth * 0.5,
      this.camera.viewportHeight * 0.5
    );
    this.notifyCameraChange();
  }

  update(dt) {
    if (this.pressedKeys.size === 0) return false;

    let dirX = 0;
    let dirY = 0;
    if (this.pressedKeys.has('ArrowLeft') || this.pressedKeys.has('KeyA')) dirX -= 1;
    if (this.pressedKeys.has('ArrowRight') || this.pressedKeys.has('KeyD')) dirX += 1;
    if (this.pressedKeys.has('ArrowUp') || this.pressedKeys.has('KeyW')) dirY -= 1;
    if (this.pressedKeys.has('ArrowDown') || this.pressedKeys.has('KeyS')) dirY += 1;

    if (dirX === 0 && dirY === 0) return false;

    const length = Math.hypot(dirX, dirY);
    const step = CONFIG.CAMERA.KEYBOARD_PAN_SPEED * Math.min(dt, 0.1);
    panCameraByScreen(this.camera, -(dirX / length) * step, -(dirY / length) * step);
    this.notifyCameraChange();
    return true;
  }
}
