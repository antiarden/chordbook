// Freehand HTML5 canvas drawing pad for quick handwritten guitar tabs & riff sketches.

export class TabSketchPad {
  constructor(canvas, { guide = true, color = '#f2c94c', size = 3, eraser = false, initialDataUrl = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.guide = guide;
    this.color = color;
    this.size = size;
    this.eraser = eraser;
    this.drawing = false;
    this.lastX = 0;
    this.lastY = 0;
    this.undoStack = [];
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.resize(initialDataUrl);
    this.bindEvents();
  }

  resize(initialDataUrl = null) {
    const cssW = Math.max(280, this.canvas.parentElement?.clientWidth || 320);
    const cssH = 190;
    this.cssW = cssW;
    this.cssH = cssH;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.clearRect(0, 0, cssW, cssH);

    if (initialDataUrl) {
      const img = new Image();
      img.onload = () => {
        this.ctx.drawImage(img, 0, 0, cssW, cssH);
      };
      img.src = initialDataUrl;
    }
  }

  getPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  pushUndo() {
    try {
      const snap = this.canvas.toDataURL('image/png');
      this.undoStack.push(snap);
      if (this.undoStack.length > 20) this.undoStack.shift();
    } catch {
      // ignore
    }
  }

  undo() {
    if (!this.undoStack.length) return;
    const prev = this.undoStack.pop();
    const img = new Image();
    img.onload = () => {
      this.ctx.globalCompositeOperation = 'source-over';
      this.ctx.clearRect(0, 0, this.cssW, this.cssH);
      this.ctx.drawImage(img, 0, 0, this.cssW, this.cssH);
    };
    img.src = prev;
  }

  clear() {
    this.pushUndo();
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.clearRect(0, 0, this.cssW, this.cssH);
  }

  bindEvents() {
    this._onDown = (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      this.canvas.setPointerCapture?.(e.pointerId);
      this.pushUndo();
      const pt = this.getPoint(e);
      this.drawing = true;
      this.lastX = pt.x;
      this.lastY = pt.y;
      // Draw a dot for single taps
      this.ctx.save();
      this.ctx.globalCompositeOperation = this.eraser ? 'destination-out' : 'source-over';
      this.ctx.fillStyle = this.color;
      this.ctx.beginPath();
      this.ctx.arc(pt.x, pt.y, (this.eraser ? this.size * 3.5 : this.size) / 2, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    };

    this._onMove = (e) => {
      if (!this.drawing) return;
      e.preventDefault();
      const pt = this.getPoint(e);
      this.ctx.save();
      this.ctx.globalCompositeOperation = this.eraser ? 'destination-out' : 'source-over';
      this.ctx.strokeStyle = this.color;
      this.ctx.lineWidth = this.eraser ? this.size * 4 : this.size;
      this.ctx.beginPath();
      this.ctx.moveTo(this.lastX, this.lastY);
      this.ctx.lineTo(pt.x, pt.y);
      this.ctx.stroke();
      this.ctx.restore();
      this.lastX = pt.x;
      this.lastY = pt.y;
    };

    this._onUp = () => {
      this.drawing = false;
    };

    this.canvas.addEventListener('pointerdown', this._onDown);
    this.canvas.addEventListener('pointermove', this._onMove);
    this.canvas.addEventListener('pointerup', this._onUp);
    this.canvas.addEventListener('pointercancel', this._onUp);
    this.canvas.addEventListener('pointerleave', this._onUp);
  }

  toDataUrl() {
    return this.canvas.toDataURL('image/png');
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this._onDown);
    this.canvas.removeEventListener('pointermove', this._onMove);
    this.canvas.removeEventListener('pointerup', this._onUp);
    this.canvas.removeEventListener('pointercancel', this._onUp);
    this.canvas.removeEventListener('pointerleave', this._onUp);
  }
}
