// A recording stand-in for CanvasRenderingContext2D covering exactly the
// subset of the canvas API render.js uses. It lets Node execute the game's
// own rendering code headlessly and emit a JSON draw list, which
// tools/rasterize.py turns into an image with PIL. Used for render smoke
// tests and draft screenshots when no browser is available; the submitted
// screenshots are still captured in a real browser (see SHOTS.md).

const IDENTITY = [1, 0, 0, 1, 0, 0];
const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

export class RecordingContext {
  constructor(width = 1280, height = 720) {
    this.width = width;
    this.height = height;
    this.ops = [];
    this.matrix = [...IDENTITY];
    this.stack = [];
    this.path = [];
    this.fillStyle = '#000000';
    this.strokeStyle = '#000000';
    this.lineWidth = 1;
    this.lineCap = 'butt';
    this.lineJoin = 'miter';
    this.globalAlpha = 1;
    this.font = '10px sans-serif';
    this.textAlign = 'left';
    this.textBaseline = 'alphabetic';
    this.dash = [];
    this.lineDashOffset = 0;
  }

  save() {
    this.stack.push({
      matrix: [...this.matrix], fillStyle: this.fillStyle, strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth, lineCap: this.lineCap, lineJoin: this.lineJoin,
      globalAlpha: this.globalAlpha, font: this.font, textAlign: this.textAlign,
      textBaseline: this.textBaseline, dash: [...this.dash], lineDashOffset: this.lineDashOffset,
    });
  }

  restore() {
    const s = this.stack.pop();
    if (s) Object.assign(this, s);
  }

  translate(x, y) { this.matrix = multiply(this.matrix, [1, 0, 0, 1, x, y]); }
  scale(x, y) { this.matrix = multiply(this.matrix, [x, 0, 0, y, 0, 0]); }
  rotate(a) {
    const c = Math.cos(a), s = Math.sin(a);
    this.matrix = multiply(this.matrix, [c, s, -s, c, 0, 0]);
  }

  point(x, y) {
    const m = this.matrix;
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  beginPath() { this.path = []; }
  moveTo(x, y) { this.path.push({ pts: [this.point(x, y)], closed: false }); }
  lineTo(x, y) {
    if (!this.path.length) this.moveTo(x, y);
    else this.path[this.path.length - 1].pts.push(this.point(x, y));
  }
  closePath() { if (this.path.length) this.path[this.path.length - 1].closed = true; }
  rect(x, y, w, h) {
    this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath();
  }
  arc(x, y, r, start, end) { this.ellipse(x, y, r, r, 0, start, end); }
  ellipse(x, y, rx, ry, rotation, start, end) {
    let sweep = end - start;
    while (sweep < 0) sweep += Math.PI * 2;
    const steps = Math.max(8, Math.ceil(sweep / (Math.PI * 2) * 36));
    for (let i = 0; i <= steps; i++) {
      const a = start + sweep * (i / steps);
      const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
      const px = x + ex * Math.cos(rotation) - ey * Math.sin(rotation);
      const py = y + ex * Math.sin(rotation) + ey * Math.cos(rotation);
      if (i === 0 && (!this.path.length || this.path[this.path.length - 1].closed)) this.moveTo(px, py);
      else this.lineTo(px, py);
    }
    if (sweep >= Math.PI * 2 - 0.001) this.closePath();
  }

  fill() {
    this.ops.push({
      op: 'fill', paths: this.path.map((p) => ({ pts: p.pts, closed: true })),
      color: this.fillStyle, alpha: this.globalAlpha,
    });
  }

  stroke() {
    const scale = Math.hypot(this.matrix[0], this.matrix[1]) || 1;
    this.ops.push({
      op: 'stroke', paths: this.path.map((p) => ({ pts: p.pts, closed: p.closed })),
      color: this.strokeStyle, alpha: this.globalAlpha,
      width: this.lineWidth * scale, dash: this.dash, dashOffset: this.lineDashOffset,
      lineCap: this.lineCap,
    });
  }

  fillRect(x, y, w, h) {
    const pts = [this.point(x, y), this.point(x + w, y), this.point(x + w, y + h), this.point(x, y + h)];
    this.ops.push({ op: 'fill', paths: [{ pts, closed: true }], color: this.fillStyle, alpha: this.globalAlpha });
  }

  strokeRect(x, y, w, h) {
    const pts = [this.point(x, y), this.point(x + w, y), this.point(x + w, y + h), this.point(x, y + h)];
    const scale = Math.hypot(this.matrix[0], this.matrix[1]) || 1;
    this.ops.push({
      op: 'stroke', paths: [{ pts, closed: true }], color: this.strokeStyle,
      alpha: this.globalAlpha, width: this.lineWidth * scale, dash: this.dash,
      dashOffset: this.lineDashOffset, lineCap: this.lineCap,
    });
  }

  setLineDash(dash) { this.dash = [...dash]; }

  fontSize() {
    const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
    return m ? Number(m[1]) : 10;
  }

  measureText(str) {
    const bold = /700|bold/.test(this.font);
    return { width: str.length * this.fontSize() * (bold ? 0.56 : 0.52) };
  }

  fillText(str, x, y) {
    const [px, py] = this.point(x, y);
    const scale = Math.hypot(this.matrix[0], this.matrix[1]) || 1;
    this.ops.push({
      op: 'text', text: str, x: px, y: py,
      size: this.fontSize() * scale,
      bold: /700|bold/.test(this.font),
      serif: /Georgia|serif/.test(this.font) && !/sans-serif/.test(this.font),
      italic: /italic/.test(this.font),
      color: this.fillStyle, alpha: this.globalAlpha,
      align: this.textAlign, baseline: this.textBaseline,
    });
  }
}
