// Runs inside the browser page (injected by build-kit.mjs): turns low-resolution logo artwork into
// vector outlines. The artwork is enlarged with smoothing, and the outline is taken where the
// smoothed image crosses 50% coverage (marching squares), which gives clean sub-pixel edges.
window.kit = {
  async load(src) {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  },

  canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  },

  pixels(img) {
    const c = this.canvas(img.naturalWidth ?? img.width, img.naturalHeight ?? img.height);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, c.width, c.height);
  },

  /** Coverage (0..1 per pixel, w*h) -> grey canvas, white = inside the shape. */
  maskCanvas(cover, w, h) {
    const c = this.canvas(w, h);
    const ctx = c.getContext('2d');
    const image = ctx.createImageData(w, h);
    for (let i = 0; i < cover.length; i++) {
      const v = Math.round(Math.max(0, Math.min(1, cover[i])) * 255);
      image.data.set([v, v, v, 255], i * 4);
    }
    ctx.putImageData(image, 0, 0);
    return c;
  },

  /** Enlarge a mask canvas `scale` times with a small blur; returns the coverage field. */
  field(mask, scale, blur, pad = 6) {
    const W = Math.round(mask.width * scale) + pad * 2;
    const H = Math.round(mask.height * scale) + pad * 2;
    const c = this.canvas(W, H);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (blur) ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(mask, pad, pad, W - pad * 2, H - pad * 2);
    const data = ctx.getImageData(0, 0, W, H).data;
    const f = new Float32Array(W * H);
    for (let i = 0; i < f.length; i++) f[i] = data[i * 4] / 255;
    // The frame must be outside, so every outline closes.
    for (let x = 0; x < W; x++) { f[x] = 0; f[(H - 1) * W + x] = 0; }
    for (let y = 0; y < H; y++) { f[y * W] = 0; f[y * W + W - 1] = 0; }
    return { f, W, H, pad, scale };
  },

  /** Marching squares at `iso`. Returns closed loops of [x, y] in field coordinates. */
  contours({ f, W, H }, iso = 0.5) {
    const next = new Map(); // edge key -> the (up to two) edge keys it is joined to
    const link = (a, b) => {
      (next.get(a) ?? next.set(a, []).get(a)).push(b);
      (next.get(b) ?? next.set(b, []).get(b)).push(a);
    };
    for (let y = 0; y < H - 1; y++) {
      for (let x = 0; x < W - 1; x++) {
        const i = y * W + x;
        const tl = f[i] >= iso, tr = f[i + 1] >= iso, bl = f[i + W] >= iso, br = f[i + W + 1] >= iso;
        const code = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
        if (code === 0 || code === 15) continue;
        const T = 2 * i, B = 2 * (i + W), L = 2 * i + 1, R = 2 * (i + 1) + 1;
        const centerIn = (f[i] + f[i + 1] + f[i + W] + f[i + W + 1]) / 4 >= iso;
        switch (code) {
          case 1: case 14: link(L, B); break;
          case 2: case 13: link(B, R); break;
          case 3: case 12: link(L, R); break;
          case 4: case 11: link(T, R); break;
          case 6: case 9: link(T, B); break;
          case 7: case 8: link(T, L); break;
          case 5: if (centerIn) { link(T, L); link(B, R); } else { link(T, R); link(L, B); } break;
          case 10: if (centerIn) { link(T, R); link(L, B); } else { link(T, L); link(B, R); } break;
        }
      }
    }
    const point = (key) => {
      const i = key >> 1;
      const x = i % W, y = (i - x) / W;
      if (key & 1) { const a = f[i], b = f[i + W]; return [x, y + (iso - a) / (b - a)]; }
      const a = f[i], b = f[i + 1];
      return [x + (iso - a) / (b - a), y];
    };
    const seen = new Set();
    const loops = [];
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      const loop = [];
      let prev = -1, key = start;
      while (!seen.has(key)) {
        seen.add(key);
        loop.push(point(key));
        const [a, b] = next.get(key);
        const to = a !== prev ? a : b;
        prev = key;
        key = to;
        if (key === undefined) break;
      }
      if (loop.length > 2) loops.push(loop);
    }
    return loops;
  },

  area(loop) {
    let a = 0;
    for (let i = 0; i < loop.length; i++) {
      const [x1, y1] = loop[i], [x2, y2] = loop[(i + 1) % loop.length];
      a += x1 * y2 - x2 * y1;
    }
    return Math.abs(a) / 2;
  },

  /** Douglas–Peucker on a closed loop. */
  simplify(loop, tol) {
    const n = loop.length;
    if (n < 8) return loop;
    let far = 0, best = -1;
    for (let i = 1; i < n; i++) {
      const d = (loop[i][0] - loop[0][0]) ** 2 + (loop[i][1] - loop[0][1]) ** 2;
      if (d > best) { best = d; far = i; }
    }
    const keep = new Uint8Array(n + 1);
    const pts = [...loop, loop[0]];
    keep[0] = keep[far] = keep[n] = 1;
    const stack = [[0, far], [far, n]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = pts[a], [bx, by] = pts[b];
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      let worst = 0, at = -1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
        if (d > worst) { worst = d; at = i; }
      }
      if (worst > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
    }
    return loop.filter((_, i) => keep[i]);
  },

  /**
   * Mask canvas -> { d, box }: an SVG path in output units, where one mask pixel = `unit` units.
   * `fieldScale` is the working enlargement, `blur` is in working pixels.
   */
  outline(mask, { unit, fieldScale = 4, blur = 2, tol = 0.12, minArea = 6, dx = 0, dy = 0, iso = 0.5 }) {
    const field = this.field(mask, fieldScale, blur);
    const k = unit / fieldScale;
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    let d = '';
    for (const raw of this.contours(field, iso)) {
      if (this.area(raw) < minArea * fieldScale * fieldScale) continue;
      const loop = this.simplify(raw, tol);
      let part = '';
      loop.forEach(([x, y], i) => {
        const px = (x - field.pad) * k + dx, py = (y - field.pad) * k + dy;
        box[0] = Math.min(box[0], px); box[1] = Math.min(box[1], py);
        box[2] = Math.max(box[2], px); box[3] = Math.max(box[3], py);
        part += `${i ? 'L' : 'M'}${+px.toFixed(1)} ${+py.toFixed(1)}`;
      });
      d += `${part}Z`;
    }
    return { d, box };
  },
};
