// Original, deterministic pixel landscape. All geometry lives in logical pixels.
// Rendering the terrain once keeps the cost of a frame independent of the forest.
(() => {
  'use strict';
  const canvas = document.getElementById('study');
  const ctrl = document.getElementById('motion');
  if (!canvas || !ctrl) return;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return;
  const { round, abs, max, min, sin, cos, floor, pow, sqrt } = Math;
  const cap = (v) => min(1, max(0, v));
  function mix(a, b, f) {
    if (f <= 0) return a;
    if (f >= 1) return b;
    const r = a >> 16,
      g = (a >> 8) & 255,
      d = a & 255;
    return (
      (round(r + ((b >> 16) - r) * f) << 16) |
      (round(g + (((b >> 8) & 255) - g) * f) << 8) |
      round(d + ((b & 255) - d) * f)
    );
  }
  function ramp(stops, p) {
    for (let i = 1; i < stops.length; i++) {
      const [t, b] = stops[i],
        [u, a] = stops[i - 1];
      if (p <= t) return mix(a, b, (p - u) / (t - u));
    }
    return stops[stops.length - 1][1];
  }
  const dither = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function paint(w, h, mobile, day) {
    let seed = 52761;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const rand = (lo, hi) => lo + floor(random() * (hi - lo + 1));
    const pick = (a) => a[rand(0, a.length - 1)];
    const art = new Uint32Array(w * h);
    const lights = [],
      sparkles = [],
      motes = [];
    function dot(x, y, c, f = 1) {
      x = round(x);
      y = round(y);
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const i = y * w + x;
      art[i] = f >= 1 ? c : mix(art[i], c, f);
    }
    function rect(x, y, width, height, c, f = 1) {
      const left = max(0, round(x)),
        right = min(w, round(x + width));
      const end = min(h, round(y + height));
      if (left >= right) return;
      for (let j = max(0, round(y)); j < end; j++) {
        const start = j * w + left,
          stop = j * w + right;
        if (f >= 1) art.fill(c, start, stop);
        else for (let i = start; i < stop; i++) art[i] = mix(art[i], c, f);
      }
    }
    function line(x0, y0, x1, y1, c, f = 1) {
      const steps = max(1, round(max(abs(x1 - x0), abs(y1 - y0))));
      for (let i = 0; i <= steps; i++) dot(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, c, f);
    }
    function path(points, c, f = 1) {
      for (let i = 2; i < points.length; i += 2)
        line(points[i - 2], points[i - 1], points[i], points[i + 1], c, f);
    }
    function polygon(points, c, f = 1) {
      let low = h,
        high = 0;
      for (let i = 1; i < points.length; i += 2) {
        low = min(low, points[i]);
        high = max(high, points[i]);
      }
      for (let y = max(0, round(low)); y < min(h, round(high)); y++) {
        const ix = [];
        for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
          const x1 = points[j],
            y1 = points[j + 1],
            x2 = points[i],
            y2 = points[i + 1];
          if (y1 > y !== y2 > y) ix.push(x1 + ((x2 - x1) * (y - y1)) / (y2 - y1));
        }
        ix.sort((a, b) => a - b);
        for (let i = 0; i < ix.length - 1; i += 2) rect(ix[i], y, ix[i + 1] - ix[i] + 1, 1, c, f);
      }
    }
    function glow(x, y, rx, ry, c, strength = 0.5) {
      const left = max(0, floor(x - rx)),
        right = min(w, x + rx),
        end = min(h, y + ry);
      for (let j = max(0, floor(y - ry)); j < end; j++) {
        const dy = 1 - ((j - y) / ry) ** 2;
        for (let i = left; i < right; i++) {
          const u = dy - ((i - x) / rx) ** 2;
          if (u > 0) art[j * w + i] = mix(art[j * w + i], c, strength * u * u);
        }
      }
    }
    function ridge(width, points, amplitude, roughness = 0.57) {
      const ys = new Float32Array(width);
      function split(l, r, a, b, v) {
        if (l >= width || r < 0) return;
        if (r - l < 2) {
          ys[l] = a;
          if (r < width) ys[r] = b;
          return;
        }
        const m = (l + r) >> 1;
        const d = (a + b) * 0.5 + (random() - 0.5) * v;
        split(l, m, a, d, v * roughness);
        split(m, r, d, b, v * roughness);
      }
      for (let i = 2; i < points.length; i += 2)
        split(round(points[i - 2]), round(points[i]), points[i - 1], points[i + 1], amplitude);
      return ys;
    }
    const desk = h - (mobile ? 89 : max(81, min(110, round(h * 0.224))));
    const water = desk - (mobile ? 59 : 55);
    const monitor = round(mobile ? w * 0.545 : w * 0.5 + min(186, w * 0.246));
    const sunset = monitor - (mobile ? 145 : 158);
    const seaY = water - (mobile ? 46 : 44);
    const tower = monitor - (mobile ? 104 : 111);
    const R = mobile ? 16 : 19;
    const glowWidth = mobile ? 164 : 234;
    const twilight = day
      ? [
          [0, 0x799dda],
          [0.36, 0xabb9f5],
          [0.59, 0xe1b9ef],
          [0.75, 0xffb6ba],
          [0.89, 0xffd9a8],
          [1, 0xffecbf],
        ]
      : [
          [0, 0x0d1028],
          [0.24, 0x252354],
          [0.47, 0x543675],
          [0.61, 0xab5089],
          [0.74, 0xf97e93],
          [0.88, 0xffbe80],
          [1, 0xffd995],
        ];
    const skyScale = mobile ? min(265, water) : min(305, water);
    for (let y = 0; y <= water; y++) {
      const pos = 1 - (water - y) / skyScale;
      const base = ramp(twilight, pos);
      for (let x = 0; x < w; x++) {
        const falloff = min(1, abs(x - sunset) / glowWidth);
        const alpha = cap((pos - 0.25) * 1.65) * falloff * falloff;
        const c = mix(base, day ? 0xcec6ff : 0x20204e, alpha * 0.65);
        art[y * w + x] = mix(
          c,
          day ? 0xf8e2ff : 0x9580ff,
          (dither[(y & 3) * 4 + (x & 3)] + random() * 3) * 0.00094
        );
      }
    }
    glow(sunset, seaY, glowWidth, 114, day ? 0xffddac : 0xff796b, 0.48);
    glow(sunset, seaY, 115, 67, 0xffbc66, 0.61);
    glow(sunset, seaY, 64, 48, 0xffdf90, 0.77);
    glow(sunset, seaY, 36, 32, 0xfff6a2, 0.8);
    for (let j = -R; j <= R; j++) {
      const a = floor(sqrt(R * R - j * j));
      rect(sunset - a, seaY + j, a * 2 + 1, 1, mix(0xfffee0, 0xffda73, ((j + R) * 0.37) / R));
    }
    // Tiny points, crosses and an occasional pair of double stars.
    function glint(x, y, c, r = 2, brightness = 1) {
      dot(x, y, c, brightness);
      for (let t = 1; t <= r; t++) {
        const a = brightness * (1 - t / (r + 1));
        dot(x, y - t, c, a);
        dot(x, y + t, c, a);
        if (t < r || r === 1) {
          dot(x - t, y, c, a);
          dot(x + t, y, c, a);
        }
      }
    }
    for (let i = 0; i < (w * water) / 660; i++) {
      const x = rand(0, w - 1),
        y = rand(0, water - 65);
      const alpha = (day ? 0.32 : 1) * min(1, (water - y - 62) / 84) * (0.21 + random() * 0.78);
      const color = pick([0xb4baf8, 0xffd7a9, 0xc1dfff, 0xffffff, 0xe1dfff]);
      if (i % 23 === 0) glint(x, y, color, rand(1, 2), alpha);
      else dot(x, y, color, alpha);
      if (i % 7 === 0 && y < water - 120) sparkles.push([x, y, random() * 6, alpha]);
    }
    for (const [x, y] of [
      [0.461, 0.247],
      [0.922, 0.156],
      [0.623, 0.362],
      [0.073, 0.237],
      [0.714, 0.198],
      [0.518, 0.398],
    ]) {
      glint(round(w * x), round(water * y), 0xffeebf, 3, day ? 0.54 : 0.99);
    }
    function meteor(x, y, size) {
      for (let j = 0; j < size; j++) {
        const t = j / size;
        dot(x + j, y - round(j * 0.39), 0xffceb9, pow(1 - t, 2) * 0.86);
        dot(x + j, y - round(j * 0.39) + 1, 0xe083ce, pow(1 - t, 2) * 0.28);
      }
      glint(x, y, 0xffedb2, 1, 0.97);
    }
    if (!day) meteor(round(w * (mobile ? 0.765 : 0.458)), round(mobile ? h * 0.51 : water * 0.226), 34);
    // Build each bank of clouds out of torn horizontal ribbons and stepped contours.
    function cloud(cx, cy, span, height, top, base, edge, opacity = 1) {
      const left = round(cx - span * 0.5);
      const peaks = [0, 0];
      for (let j = 0; j < 7; j++) {
        peaks.push(round(((j + 1) * span) / 8), height * (0.28 + random() * 0.67) * sin((j + 1) * 0.393));
      }
      peaks.push(span, 0);
      const humps = ridge(span, peaks, height * 0.42, 0.64);
      const bottom = ridge(span, [0, 0, span * 0.43, height * 0.14, span, 0], height * 0.23, 0.61);
      for (let i = 1; i < span; i++) {
        const x = left + i;
        const a = round(cy - humps[i] + sin(i * 0.023) * 1.8),
          b = round(cy + bottom[i]);
        const h1 = b - a;
        if (h1 <= 0) continue;
        const lo = round(h1 * 0.65 + sin(i * 0.068));
        rect(x, a, 1, h1, top, opacity);
        rect(x, a + lo, 1, max(1, h1 - lo), base, opacity * 0.93);
        if (i > 3 && i < span - 4 && sin(i * 0.118 + cy) > -0.78) dot(x, b, edge, opacity * 0.9);
        if (h1 >= 7 && sin(i * 0.205) > 0.1) dot(x, b - 2, edge, opacity * 0.64);
      }
      for (let i = 0; i < span * 0.095; i++) {
        const x = rand(left - 8, left + span),
          y = cy + rand(-2, round(height * 0.27) + 2);
        rect(x, y, rand(2, 18), 1, i % 3 ? edge : base, opacity * (0.22 + random() * 0.65));
      }
    }
    const cloudPal = day
      ? [
          [0xb197dc, 0xdca8ee, 0xffd0d5],
          [0xe69ed3, 0xf79bba, 0xffdb9c],
          [0xf28c99, 0xffb486, 0xffe4af],
        ]
      : [
          [0x3f306b, 0x673779, 0xc36a9d],
          [0x70367b, 0xac4880, 0xf68c92],
          [0xe6697c, 0xff977b, 0xffe1a4],
        ];
    for (const [dx, dy, span, height, k, opacity] of [
      [241, -111, 248, 39, 0, 0.89],
      [142, -93, 191, 26, 0, 0.96],
      [193, -82, 187, 26, 1, 0.89],
      [-281, -119, 318, 51, 0, 0.95],
      [-147, -88, 172, 30, 0, 0.83],
      [-117, -76, 110, 16, 1, 0.92],
      [-45, -102, 102, 12, 1, 0.62],
      [10, -110, 41, 6, 1, 0.54],
      [73, -123, 143, 18, 0, 0.86],
      [106, -72, 128, 14, 1, 0.94],
      [58, -60, 64, 6, 2, 0.96],
      [-56, -51, 81, 5, 2, 0.88],
      [-143, -46, 135, 11, 2, 0.91],
      [156, -42, 209, 12, 2, 0.94],
    ])
      cloud(sunset + dx, water + dy, span, height, ...cloudPal[k], opacity);
    for (let k = 0; k < 86; k++) {
      const y = rand(water - 98, water - 21),
        dx = rand(-186, 190);
      if (abs(dx) < 31 && y < seaY + 6) continue;
      rect(sunset + dx, y, rand(2, 24), 1, pick([0xffdf9e, 0xff8e94, 0xfeb7c0]), random() * 0.67 + 0.26);
    }
    for (const [dx, dy, length] of [
      [-30, 6, 33],
      [-17, 9, 43],
      [4, 3, 24],
      [-26, 13, 46],
    ]) {
      rect(sunset + dx, seaY + dy, length, 1, 0xffb572, 0.83);
    }

    // Broken ridgelines catch the last light. Each range has its own distance haze.
    const palettes = day
      ? [
          [0xd382ac, 0xf4a394, 0xffca8c],
          [0xa96aa4, 0xcd8198, 0xf6ad9c],
          [0x79549a, 0xb4739a, 0xd9898c],
          [0x58498d, 0x825a9d, 0xc47e9c],
          [0x423e79, 0x5d4d8b, 0xbb7098],
          [0x302f63, 0x484478, 0xb16e8c],
        ]
      : [
          [0xbe628f, 0xef8586, 0xffbc86],
          [0x784080, 0xb95a87, 0xfa9383],
          [0x583671, 0x8f4783, 0xe47789],
          [0x3b3066, 0x61407b, 0xc15685],
          [0x282657, 0x43356b, 0x944a77],
          [0x1b1b46, 0x2c2958, 0x784268],
        ];
    function range(points, n, treeSize = 0) {
      const [shade, mid, sun] = palettes[n];
      const pts = [0, 62 - n * 10];
      for (let i = 0; i < points.length; i += 2)
        if (sunset + points[i] > 0 && sunset + points[i] < w) pts.push(sunset + points[i], points[i + 1]);
      pts.push(w, 72 - n * 11);
      const alt = ridge(w, pts, n > 2 ? 6 : 11, 0.62);
      for (let x = 0; x < w; x++) {
        const peak = water - round(alt[x]),
          dist = abs(x - sunset);
        const towards = x < sunset ? 1 : -1;
        const glow = cap(1 - dist / (190 - n * 20));
        const c = mix(shade, mid, 0.13 + glow * 0.8);
        const fill = mix(c, sun, glow * glow * 0.7);
        rect(x, peak, 1, water - peak + 1, fill);
        if (n <= 2) {
          const ledge = max(0, alt[x] - alt[x + towards * 4] || 0);
          const crest = round(ledge * 1.2 + random());
          rect(x, peak, 1, crest, sun, 0.37);
          if (crest > 1 && random() > 0.45)
            line(x, peak + crest, x + towards * 3, peak + crest + 3, sun, 0.25);
        }
        if (treeSize && x % 2 === 0) {
          const s = rand(2, treeSize);
          const color = mix(fill, shade, random() * 0.45);
          rect(x, peak - s + 1, 1, s + 1, color);
          if (s >= 5) rect(x - 1, peak - round(s * 0.53), 3, round(s * 0.65), color);
          if (s >= 9) rect(x - 2, peak - round(s * 0.4), 5, round(s * 0.59), color);
        }
      }
      return alt;
    }
    range(
      [
        -282, 64, -209, 30, -160, 56, -143, 47, -110, 72, -85, 52, -68, 55, -24, 24, 5, 20, 38, 41, 55, 35,
        92, 56, 110, 46, 174, 87, 207, 69,
      ],
      0
    );
    range(
      [-235, 68, -144, 22, -97, 39, -70, 29, -48, 39, -19, 16, 3, 11, 52, 26, 95, 62, 134, 44, 185, 52],
      1
    );
    range(
      [
        -278, 53, -212, 67, -170, 43, -129, 52, -100, 35, -56, 22, -44, 15, -14, 11, 32, 22, 65, 16, 103, 35,
        191, 65,
      ],
      2,
      4
    );
    range([-193, 27, -129, 38, -70, 16, -45, 11, 1, 9, 43, 7, 92, 24, 170, 33], 3, 5);
    const village = range(
      [-268, 36, -119, 30, -76, 10, -55, 6, -18, 4, 18, 5, 57, 13, 129, 30, 200, 38],
      4,
      7
    );
    for (let x = sunset - 95; x < sunset + 93;) {
      x += rand(2, 7);
      if (x < 0 || x >= w) continue;
      const y = water - round(random() * (village[x] + 2)) - 2;
      const color = pick([0xff9983, 0xffc47a, 0xffdcac, 0xff9492]);
      if (rand(0, 2) === 1) {
        rect(x - 1, y - 1, 4, 3, palettes[5][1]);
        rect(x, y - 2, 2, 1, palettes[5][0]);
        dot(x + 2, y, color, 0.85);
      }
      dot(x, y, color);
      glow(x, y, 4, 3, 0xff976c, 0.29);
    }
    // Needles form little fans around the trunk. Lit branches face the lake.
    function spruce(x, ground, height, base, light, dark, lean = 0) {
      const top = ground - height,
        side = x < sunset ? 1 : -1;
      const center = (t) => round(x + lean * (1 - t));
      const thick = max(1, round(height / 41));
      line(center(0), top, center(1), ground, base);
      for (let i = 0; i < thick; i++) line(center(0), top + height * 0.18, center(1) + i, ground, dark);
      if (height > 56) line(x, ground, x + side, ground - height * 0.45, light, 0.47);
      const spread = 0.116 + random() * 0.067;
      for (let dir = -1; dir <= 1; dir += 2) {
        for (let t = rand(2, 5); t < height * 0.96; t += max(1, rand(1, round(height * 0.036)))) {
          const u = t / height;
          const span = max(1, round((0.52 + random() * 0.59) * height * spread * pow(u, 0.78)));
          const y = top + t,
            cy = center(u);
          const slope = 0.39 + random() * 0.68 - u * 0.39;
          const warm = dir === side && random() > 0.42;
          const col = random() > 0.65 ? dark : base;
          for (let i = 0; i < span; i++) {
            const k = i / span;
            const sx = cy + i * dir;
            const sy = round(y + i * slope + sin(k * 3.14) * span * 0.127 + rand(0, 1));
            const depth = round((span - i) * 0.33 * random() + random() * 2);
            rect(sx, sy, 1, depth + 1, col);
            if (i % 2 === 0 && span > 4) line(sx, sy, sx + dir * rand(1, 3), sy + rand(1, 4), col);
            if (warm && random() > 0.31) dot(sx, sy - 1, light, k * 0.67 + 0.31);
            if (k > 0.63 && random() > 0.79) dot(sx + dir, sy - 1, warm ? light : base, 0.88);
          }
        }
      }
      dot(center(0), top, light, 0.72);
    }

    // The academic quarter. A clock, stone cornices and lit seminar rooms stay
    // readable even when a narrow screen brings the desk into the foreground.
    const dark = 0x110e28,
      ink = 0x1e1431;
    const masonry = day ? 0x824874 : 0x603462,
      shade = day ? 0x4b3768 : 0x39234f;
    const copper = day ? 0xd76e65 : 0xb35965,
      edge = 0xff986c;
    function roundel(x, y, r, c, f = 1) {
      for (let dy = -r; dy <= r; dy++) {
        const dx = floor(sqrt(r * r - dy * dy));
        rect(x - dx, y + dy, dx * 2 + 1, 1, c, f);
      }
    }
    function school(x, y, width, rows, pitch, near) {
      const color = near ? shade : masonry;
      const step = near ? 8 : 6;
      const floorHeight = near ? 12 : 9;
      const height = rows * floorHeight;
      const roof = near ? 0x2b2045 : 0x643359;
      rect(x, y, width, height + 14, color);
      rect(x + 2, y, 2, height + 14, copper, 0.74);
      rect(x + width - 8, y, 8, height + 16, roof, 0.81);
      polygon([x - 3, y, x + 5, y - pitch, x + width - 7, y - pitch, x + width + 3, y], roof);
      line(x - 3, y, x + 5, y - pitch, edge, 0.9);
      rect(x + 4, y - pitch, width - 9, 1, copper);
      rect(x - 2, y, width + 4, 2, ink, 0.67);
      rect(x - 2, y + 2, width + 3, 1, copper, 0.66);
      if (near && width > 26) {
        rect(x + width - 15, y - pitch - 3, 5, pitch + 1, roof);
        rect(x + width - 16, y - pitch - 4, 7, 1, shade);
        rect(x + width - 15, y - pitch - 3, 1, pitch, copper);
      }
      for (let level = 0; level < rows; level++) {
        const top = y + level * floorHeight + 4;
        for (let j = 5; j < width - step + 1; j += step) {
          const a = x + j,
            b = top;
          const lit = random() > 0.44;
          const c = lit ? pick([0xff8070, 0xfea66d, 0xffdd88, 0xe57770]) : roof;
          rect(a - 1, b - 1, step - 2, floorHeight - 4, ink, 0.71);
          rect(a, b, step - 4, floorHeight - 6, c, near ? 0.98 : 0.74);
          if (near) {
            rect(a + 1, b, 1, 6, shade, 0.8);
            rect(a, b + 2, 4, 1, roof, 0.54);
          }
          if (lit && random() > 0.64) glow(a + 1, b + 2, 6, 6, 0xff7655, 0.32);
        }
        rect(x, top + floorHeight - 6, width, 1, near ? copper : edge, 0.4);
      }
    }
    for (let x = -9; x < w;) {
      const width = rand(16, 38);
      school(x, water + rand(-7, 10), width, 3, rand(1, 6), false);
      x += width + rand(-4, 3);
    }
    for (let x = 0; x < w; x += rand(2, 6)) {
      spruce(x, water + 22, rand(13, 30), 0x3d2b5c, 0xaf567d, shade);
    }
    for (let x = -26; x < w;) {
      const width = rand(37, 80);
      school(x, water + rand(3, 23), width, 4, rand(4, 11), true);
      x += width + rand(-4, 5);
    }
    function clockTower(x, y) {
      const dx = mobile ? 10 : 12;
      rect(x - dx, y - 18, dx * 2 + 1, 104, shade);
      rect(x - dx + 3, y - 15, dx * 2 - 7, 99, masonry);
      rect(x - dx, y - 15, 1, 99, edge);
      rect(x - dx + 2, y - 15, 1, 99, copper);
      rect(x + dx - 5, y - 15, 5, 99, 0x332146);
      for (let i = -dx; i <= dx; i += dx * 2) {
        rect(x + i - 1, y - 22, 3, 13, shade);
        rect(x + i - 1, y - 24, 2, 3, ink);
        dot(x + i, y - 25, edge);
      }
      polygon(
        [x - dx - 2, y - 17, x - 5, y - 29, x - 2, y - 39, x + 2, y - 39, x + 6, y - 29, x + dx + 2, y - 17],
        shade
      );
      polygon([x - dx - 2, y - 17, x - 5, y - 29, x - 1, y - 41, x - 2, y - 17], copper);
      line(x - 1, y - 38, x - dx - 2, y - 17, edge, 0.69);
      rect(x - 3, y - 40, 7, 2, shade);
      rect(x, y - 50, 1, 11, shade);
      dot(x, y - 51, 0xffe887);
      rect(x - 1, y - 45, 3, 3, copper);
      for (let j = 0; j < 3; j++) {
        rect(x - 7 + j * 6, y - 23, 3, 5, dark);
        rect(x - 7 + j * 6, y - 22, 2, 4, 0xf99c6e, 0.82);
        dot(x - 6 + j * 6, y - 23, 0xf39865);
      }
      for (const dy of [-17, -13, 11, 16, 46]) {
        rect(x - dx - 2, y + dy, dx * 2 + 5, 3, shade);
        rect(x - dx - 2, y + dy, dx * 2 + 4, 1, copper);
        rect(x - dx - 2, y + dy, dx - 2, 1, edge);
      }
      roundel(x, y, 10, shade);
      roundel(x, y, 9, 0xee9060);
      roundel(x, y, 8, 0x49213e);
      roundel(x, y, 7, 0xffc66c);
      roundel(x, y, 6, 0xffeda5);
      for (let j = 0; j < 12; j++) dot(x + 6 * cos(j * 0.524), y + 6 * sin(j * 0.524), 0xab554b);
      line(x, y, x - 4, y - 2, 0x4f2132);
      line(x, y, x + 2, y - 5, 0x4f2132);
      roundel(x, y, 1, 0x63353b);
      glow(x, y, 18, 18, 0xff9654, 0.17);
      for (const u of [-6, 0, 6]) {
        rect(x + u - 2, y + 23, 4, 17, shade);
        rect(x + u - 1, y + 22, 2, 1, ink);
        rect(x + u - 1, y + 25, 2, 13, 0xfca66e, u ? 0.84 : 0.45);
        rect(x + u - 1, y + 29, 2, 1, shade);
      }
      school(x - 57, y + 53, 44, 4, 9, true);
      school(x + 11, y + 47, 46, 4, 8, true);
      school(x - 17, y + 46, 35, 4, 12, true);
      polygon([x - 18, y + 46, x, y + 32, x + 18, y + 46], ink);
      polygon([x - 16, y + 46, x, y + 35, x + 16, y + 46], masonry);
      line(x - 18, y + 46, x, y + 32, edge);
      rect(x - 18, y + 46, 37, 1, copper);
      roundel(x, y + 41, 3, shade);
      roundel(x, y + 41, 2, 0xffb37a);
    }
    for (let x = tower - 111; x < tower - 51; x += 9)
      spruce(x, water + 49, rand(22, 57), shade, 0x995371, 0x35204e);
    clockTower(tower, water - 58);
    for (let x = 0; x < w; x += rand(3, 11)) {
      const ht = rand(17, 43);
      spruce(x, desk + 2, ht, 0x201938, 0x744177, 0x161633, rand(-2, 1));
    }
    for (const [off, ht] of [
      [-92, 78],
      [-67, 52],
      [-49, 64],
      [-40, 42],
      [-26, 38],
      [3, 24],
      [28, 63],
      [51, 46],
    ]) {
      const x = tower + off;
      if (mobile && off < -40) continue;
      spruce(x, desk, ht, 0x18142f, 0x61406a, 0x10102a);
    }
    for (const [x, y, s] of [
      [-41, -57, 4],
      [-33, -54, 3],
      [-25, -63, 2],
      [10, -80, 3],
      [18, -86, 2],
    ]) {
      path(
        [
          sunset + x - s,
          water + y - 1,
          sunset + x - 1,
          water + y,
          sunset + x,
          water + y + 1,
          sunset + x + 1,
          water + y - 1,
          sunset + x + s,
          water + y - 2,
        ],
        shade
      );
    }

    // A glimpse of the tall studio window. Purple glass on one edge, a fine
    // orange reflection on the other. Frame the campus without framing the text.
    const jamb = monitor + 104;
    const lintel = mobile ? desk - 214 : max(59, desk - 230);
    const unobstructed = mobile ? lintel : 0;
    for (const x of [monitor - 80, jamb]) {
      rect(x - 4, unobstructed, 10, desk - unobstructed, 0x100d26);
      rect(x - 3, unobstructed, 2, desk - unobstructed, 0x432651);
      rect(x - 5, unobstructed, 1, desk - unobstructed, 0x995675, 0.53);
      rect(x + 4, unobstructed, 2, desk - unobstructed, 0x2d2045);
      rect(x + 6, unobstructed, 1, desk - unobstructed, 0x7a3d6e);
      rect(x - 1, unobstructed, 4, desk - unobstructed, 0x1d1533);
      rect(x - 6, desk - 16, 14, 13, 0x120f27);
      rect(x - 5, desk - 15, 1, 9, 0x7b4561);
      rect(x - 5, desk - 17, 12, 1, 0x815071);
    }
    rect(0, desk - 9, w, 10, 0x271733);
    rect(0, desk - 9, w, 1, 0xda7856);
    rect(0, desk - 8, w, 2, 0x653455);
    rect(0, desk - 6, w, 4, 0x17132b);
    rect(0, lintel, w, 7, dark);
    rect(0, lintel, w, 1, 0x281d3f);
    rect(0, lintel + 5, w, 1, 0x683455);
    rect(0, lintel + 7, w, 1, 0x9e5678, 0.58);
    // A shelf in the right-hand alcove with book spines picked out by the lamp.
    const shelves = jamb + 45;
    rect(shelves, unobstructed, w - shelves, desk - unobstructed, dark);
    for (let row = 0; row < 6; row++) {
      const y = desk - 13 - row * 51;
      if (y < unobstructed + 41) break;
      rect(shelves - 5, y, w - shelves + 5, 7, ink);
      rect(shelves - 5, y, w - shelves + 5, 1, copper, 0.76);
      for (let x = shelves + 3; x < w;) {
        const ht = rand(28, 43),
          size = rand(5, 12);
        const spine = pick([0x4b2840, 0x542b42, 0x282348, 0x703047, 0x353266]);
        rect(x, y - ht, size, ht, spine);
        rect(x, y - ht, 1, ht, 0xce7153, 0.61);
        rect(x + 1, y - ht + 3, size - 2, 1, 0xe78954, 0.38);
        rect(x + 2, y - ht + 5, size - 3, rand(5, 14), 0x221738, 0.52);
        rect(x + 1, y - 4, size - 2, 1, 0xff9966, 0.58);
        x += size + rand(0, 2);
      }
    }
    // Cool, very dark glass behind the wordmark. Keep the ridges visible below.
    for (let y = 0; y < desk; y++) {
      const v = mobile ? cap((water - y - 103) / 100) : 1 - cap((y - water + 16) / 94) * 0.68;
      for (let x = 0; x < w; x++) {
        const t = mobile
          ? cap((water - y - 120) / 100)
          : cap((sunset - 8 - x) / max(109, min(159, w * 0.201)));
        const l = t * t * (3 - 2 * t);
        const high = cap(y / (water * 0.65));
        const c = day ? mix(0xffebef, 0xf1dcfc, high) : mix(0x0d1129, 0x261d46, high);
        let fade = l * v * (day ? 0.91 : 0.885) * (0.75 + high * 0.28);
        if (!day && y < water - 111 && (art[y * w + x] & 255) > 181 && ((art[y * w + x] >> 8) & 255) > 158)
          fade *= 0.24;
        if (!mobile && y <= lintel + 9) fade = max(fade, 0.8 * cap((sunset + 25 - x) / 114));
        if (day && y > water && !mobile) fade *= 1 - cap((y - water) / 41) * 0.78;
        const top = mobile ? cap(1 - y / 78) * 0.82 : cap(1 - (y - 19) / 42) * 0.91;
        art[y * w + x] = mix(mix(art[y * w + x], c, fade), day ? 0xffeafa : 0x0d1027, top);
      }
    }
    function garland(x0, y0, x1, y1, sag) {
      const count = round(abs(x1 - x0) / 15);
      const step = (t) => round(y0 + (y1 - y0) * t + sag * 4 * t * (1 - t));
      for (let x = x0; x <= x1; x++) dot(x, step((x - x0) / (x1 - x0)), dark);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const x = round(x0 + (x1 - x0) * t),
          y = step(t);
        rect(x, y, 1, 3, 0x321835);
        rect(x - 1, y + 2, 3, 1, 0x53213a);
        rect(x, y + 3, 1, 3, 0xffc053);
        rect(x - 1, y + 4, 3, 1, 0xffc064);
        glow(x, y + 4, 9, 10, 0xff7622, 0.41);
        dot(x, y + 4, 0xffffcf);
        lights.push([x, y + 4, 1]);
      }
    }
    garland(monitor - 80, lintel + 4, jamb + 3, lintel + 5, 22);
    garland(jamb + 3, lintel + 5, shelves + 58, lintel - 17, 19);
    if (!mobile) garland(tower - 97, lintel + 3, monitor - 80, lintel + 4, 11);

    // Writing desk, made from four planks, with the warm pool of light from
    // the reading lamp and a cooler reflection under the display.
    const X = monitor,
      Y = desk;
    const box = (x, y, a, b, c, f) => rect(X + x, Y + y, a, b, c, f);
    const edgeLine = (x, y, xx, yy, c, f) => line(X + x, Y + y, X + xx, Y + yy, c, f);
    const pin = (x, y, c, f) => dot(X + x, Y + y, c, f);
    const face = (pts, c, f) =>
      polygon(
        pts.map((v, i) => v + (i % 2 ? Y : X)),
        c,
        f
      );
    const aura = (x, y, a, b, c, f) => glow(X + x, Y + y, a, b, c, f);
    const plate = (x, y, r, c, f) => roundel(X + x, Y + y, r, c, f);
    const ember = 0xfda457,
      peach = 0xffdb91;
    rect(0, desk, w, h - desk, 0x211736);
    for (let y = desk; y < h; y++) {
      const t = (y - desk) / (h - desk);
      const color = ramp(
        [
          [0, 0x4e2640],
          [0.43, 0x512943],
          [0.83, 0x281736],
          [1, dark],
        ],
        t
      );
      rect(0, y, w, 1, color);
    }
    aura(99, 8, 179, 82, 0xff713a, 0.78);
    aura(121, 11, 92, 47, 0xffb04d, 0.74);
    aura(-63, 8, 123, 38, 0xb4535e, 0.58);
    aura(-20, 25, 114, 37, 0x8170f8, 0.42);
    for (let i = 0; i < w * 1.3; i++) {
      const x = rand(0, w),
        y = rand(desk, h);
      rect(x, y, rand(2, 40), 1, pick([0x270f2a, 0xff9e4f, 0x881d37, 0xffb776, 0x16112b]), random() * 0.23);
    }
    for (const j of [1, 13, 30, 51, 76]) {
      box(-X, j, w, 1, dark, 0.61);
      box(-X, j + 1, w, 1, 0xffa85c, 0.24);
      const x = rand(-196, 185);
      edgeLine(x, j, x * 1.04, j + 14, dark, 0.51);
    }
    box(-X, h - Y - 9, w, 10, dark);
    box(-X, h - Y - 9, w, 1, 0x53304c);
    // Balanced arm reading lamp, with brass pivots, enamel shade and visible bulb.
    function lampShaft(ax, ay, bx, by) {
      for (let i = -3; i <= 3; i++) {
        edgeLine(
          ax + i,
          ay,
          bx + i,
          by,
          [dark, 0xff9453, 0xa95442, 0x5c2b3a, 0x27172e, 0x4a2636, dark][i + 3]
        );
      }
    }
    function joint(x, y, r) {
      plate(x, y, r + 1, dark);
      plate(x - 1, y, r, 0x8e4340);
      plate(x, y, r - 1, 0x361c32);
      plate(x - 1, y, 2, 0xeba259);
      pin(x - 1, y, peach);
    }
    box(99, 22, 79, 3, 0x2a1328, 0.8);
    face([107, 20, 115, 13, 154, 13, 165, 20, 165, 24, 107, 24], dark);
    face([110, 19, 116, 14, 153, 14, 162, 19], 0x73333a);
    box(109, 19, 53, 1, ember);
    box(114, 20, 44, 2, 0x6c2f36);
    box(118, 14, 16, 1, peach);
    box(119, 10, 5, 4, dark);
    box(120, 10, 4, 1, 0xffce67);
    box(130, 2, 13, 16, dark);
    box(131, 3, 3, 12, 0xc4623b);
    lampShaft(134, 4, 159, -96);
    lampShaft(141, 3, 166, -94);
    lampShaft(163, -94, 101, -171);
    lampShaft(159, -89, 98, -164);
    joint(136, 2, 6);
    joint(161, -94, 7);
    joint(100, -168, 5);
    // The electric cord slackens under the lower beam.
    path(
      [X + 142, Y + 8, X + 154, Y - 23, X + 162, Y - 60, X + 162, Y - 89, X + 124, Y - 123, X + 104, Y - 165],
      dark
    );
    face([85, -158, 96, -174, 106, -166, 96, -150], ink);
    edgeLine(88, -158, 99, -171, copper);
    face([59, -155, 77, -165, 93, -162, 105, -149, 112, -125, 110, -119, 56, -143], dark);
    face([57, -154, 76, -162, 89, -161, 101, -151, 109, -128], 0x673045);
    face([57, -154, 75, -162, 87, -161, 77, -158, 69, -149], 0xcc6345);
    face([71, -149, 80, -158, 89, -158, 96, -152, 98, -142], 0x964042);
    edgeLine(59, -155, 77, -163, ember);
    edgeLine(58, -153, 75, -161, 0xffab65);
    edgeLine(76, -162, 93, -159, 0xb4514b);
    face([54, -154, 65, -153, 104, -136, 113, -124, 109, -120, 66, -136, 52, -147], dark);
    face([54, -152, 65, -151, 106, -131, 110, -124, 72, -137, 54, -147], 0xc45732);
    face([56, -149, 70, -146, 107, -126, 80, -134, 65, -140, 55, -146], 0xffbf4f);
    plate(78, -138, 6, 0xffd05f);
    plate(77, -138, 5, 0xfff9b4);
    edgeLine(54, -149, 108, -124, 0xffec86);
    face([54, -145, 108, -122, 145, 20, -54, 20], 0xff8535, 0.096);
    aura(79, -136, 70, 64, 0xff682b, 0.32);
    aura(78, -138, 42, 34, 0xff9731, 0.47);
    aura(78, -138, 18, 15, 0xffe66f, 0.61);
    // Stem and weighted monitor foot, bevels catch both light sources.
    box(-40, 22, 95, 6, dark, 0.7);
    face([-17, -25, 17, -25, 20, 15, 32, 20, -33, 20, -20, 15], dark);
    face([-14, -17, 13, -17, 15, 14, -17, 14], 0x49344f);
    box(-11, -17, 5, 31, 0x29233e);
    box(13, -14, 2, 27, 0xdb7653);
    face([-19, 13, 20, 13, 34, 21, -35, 21], 0x6e4d65);
    face([-12, 13, 19, 13, 31, 20, 0, 20], 0xb76954);
    box(-35, 20, 70, 5, dark);
    box(-34, 20, 67, 1, 0xe28855);
    // Stepped (never anti-aliased) case corners.
    const shell = (x, y, a, b, n, c) => {
      box(x + n, y, a - n * 2, b, c);
      box(x, y + n, a, b - 2 * n, c);
      for (let i = 1; i < n; i++) box(x + i, y + n - i, a - 2 * i, b - 2 * (n - i), c);
    };
    shell(-93, -127, 187, 119, 4, dark);
    shell(-92, -126, 185, 116, 3, 0x412843);
    shell(-92, -126, 184, 115, 3, 0x8a5571);
    shell(-91, -125, 182, 115, 3, 0x251933);
    box(-89, -126, 78, 1, 0xb67ba2);
    box(14, -126, 76, 1, 0xffad60);
    box(91, -123, 2, 104, 0xbc6749);
    box(92, -119, 1, 35, 0xffaa56);
    box(-92, -122, 1, 103, 0xb06171);
    box(-91, -52, 1, 35, 0x573654);
    box(-90, -18, 181, 5, 0x35223c);
    box(-89, -13, 178, 1, 0x58324a);
    for (let i = 0; i < 5; i++) box(60 + i * 4, -16, 2, 2, 0x1b1125);
    box(83, -16, 2, 1, 0xffc457);
    box(-5, -16, 10, 1, 0xb56d6b);
    // A tiny pixel font is used only inside the computer, not for body copy.
    const glyphs = {
      O: [14, 17, 17, 17, 17, 17, 14],
      C: [14, 17, 16, 16, 16, 17, 14],
      S: [15, 16, 16, 14, 1, 1, 30],
      P: [30, 17, 17, 30, 16, 16, 16],
      l: [12, 4, 4, 4, 4, 4, 14],
      u: [0, 0, 17, 17, 17, 19, 13],
      s: [0, 0, 15, 16, 14, 1, 30],
      A: [14, 17, 17, 31, 17, 17, 17],
      B: [30, 17, 17, 30, 17, 17, 30],
      D: [30, 17, 17, 17, 17, 17, 30],
      '+': [0, 4, 4, 31, 4, 4, 0],
      0: [14, 17, 19, 21, 25, 17, 14],
      1: [4, 12, 4, 4, 4, 4, 14],
      2: [14, 17, 1, 2, 4, 8, 31],
      3: [30, 1, 1, 14, 1, 1, 30],
      4: [2, 6, 10, 18, 31, 2, 2],
      5: [31, 16, 16, 30, 1, 1, 30],
      6: [14, 16, 16, 30, 17, 17, 14],
      7: [31, 1, 2, 4, 8, 8, 8],
      8: [14, 17, 17, 14, 17, 17, 14],
      9: [14, 17, 17, 15, 1, 1, 14],
      '%': [25, 25, 2, 4, 8, 19, 19],
      '/': [1, 1, 2, 4, 8, 16, 16],
    };
    function type(x, y, word, c, scale = 1) {
      for (const ch of word) {
        const rows = glyphs[ch];
        if (rows)
          rows.forEach((row, j) => {
            for (let i = 0; i < 5; i++)
              if (row & (16 >> i)) box(x + i * scale, y + j * scale, scale, scale, c);
          });
        x += 6 * scale;
      }
    }
    const bars = [0xffbf62, 0xb599ff, 0x70d8c4, 0xf88ca3];
    function screen(choices) {
      const votes = [0, 0, 0, 0];
      for (const answer of choices) votes[answer]++;
      const top = max(...votes);
      box(-87, -121, 175, 101, 0x101129);
      box(-86, -120, 173, 99, 0x242141);
      box(-86, -120, 173, 15, 0x393059);
      box(-86, -105, 173, 1, 0x635080);
      // Book and star. The same mark is used in the site header.
      box(-81, -115, 5, 6, 0xc2aeff);
      box(-76, -114, 1, 6, 0x8971cb);
      box(-75, -115, 5, 6, 0xe2d3ff);
      box(-71, -119, 1, 5, 0xffdb85);
      box(-73, -117, 5, 1, 0xffdb85);
      type(-65, -116, 'OCS', 0xfff3e1);
      type(-43, -116, 'Plus', 0xffc36c);
      for (let i = 0; i < 3; i++) box(67 + 6 * i, -113, 3, 3, [0x8979ac, 0xbc91d1, 0xf6ac7e][i]);
      box(-80, -99, 53, 72, 0x322b50);
      box(-79, -98, 51, 1, 0x52416b);
      // Four independently coloured, numbered candidates.
      for (let i = 0; i < 4; i++) {
        const y = -95 + i * 17;
        box(-76, y, 45, 13, 0x443760);
        box(-75, y, 43, 1, 0x68537e);
        box(-72, y + 3, 9, 7, bars[i]);
        box(-73, y + 4, 11, 5, bars[i]);
        box(-70, y + 5, 1, 3, ink);
        box(-66, y + 5, 1, 3, ink);
        box(-68, y + 1, 1, 2, bars[i]);
        box(-59, y + 5, 10, 1, 0xc0abd8);
        box(-59, y + 8, 6, 1, 0x8e74ae);
        type(-42, y + 3, 'ABCD'[choices[i]], bars[choices[i]]);
      }
      box(-22, -99, 103, 72, 0x181933);
      box(-21, -98, 101, 1, 0x564579);
      type(-15, -91, String(top * 25) + '%', 0xffd484, 2);
      type(57, -89, top + '/4', 0xd5c7ff);
      box(-14, -73, 87, 1, 0x413862);
      for (let i = 0; i < 4; i++) {
        const y = -68 + 10 * i;
        type(-14, y, 'ABCD'[i], votes[i] ? bars[i] : 0x796994);
        box(-3, y + 1, 75, 5, 0x38335a);
        const len = round((75 * votes[i]) / 4);
        box(-3, y + 1, len, 5, bars[i]);
        if (votes[i]) box(-3, y + 1, len, 1, 0xffebc5, 0.51);
      }
      aura(-52, -74, 87, 74, 0x7971ff, 0.07);
      aura(83, -115, 72, 108, 0xff7934, 0.18);
      face([35, -120, 56, -120, 3, -21, -18, -21], 0xffecfd, 0.023);
      face([59, -120, 66, -120, 13, -21, 6, -21], 0xffecfd, 0.028);
    }
    screen(answers || [0, 0, 1, 0]);

    // Textbooks on the left, their page blocks are cut by the desk light.
    function book(x, y, width, height, color, open) {
      const pages = height - 4;
      box(x, y, width, height, dark);
      box(x + 1, y + 1, width - 2, height - 2, color);
      if (open) {
        box(x + 4, y + 2, width - 6, pages, 0xd4876a);
        for (let j = 0; j < pages; j++) {
          box(x + 6 + rand(0, 11), y + 2 + j, rand(5, width - 20), 1, j % 2 ? 0x8a4351 : 0xffb871, 0.85);
        }
        box(x + width - 11, y + 3, 4, height + 2, 0x81334a);
        box(x + width - 10, y + 3, 2, height + 2, 0xe05952);
      } else {
        box(x + 3, y + 2, 2, height - 4, 0xeba757);
        box(x + 7, y + 2, 1, height - 4, 0xff9355);
        box(x + width - 7, y + 2, 2, height - 4, 0xf5a352);
        box(x + 18, y + 4, width - 34, 2, peach, 0.62);
      }
      face([x, y, x + 6, y - 4, x + width - 5, y - 4, x + width, y], mix(color, 0xa05452, 0.42));
      box(x + 1, y, width - 2, 1, 0xf58c55);
      box(x + width - 6, y, 5, 1, peach);
    }
    const pile = mobile ? -175 : -184;
    box(pile - 10, 17, 90, 4, dark, 0.55);
    book(pile, 5, 69, 13, 0x603153, true);
    book(pile - 4, -6, 70, 11, 0x3d3c76, false);
    book(pile + 2, -17, 63, 11, 0x9b4143, true);
    book(pile + 8, -25, 54, 8, 0x974039, false);
    // Small succulent growing towards the window.
    function herb(x, y) {
      for (let i = 0; i < 21; i++) {
        const d = rand(-20, 20),
          a = rand(10, 32);
        const col = pick([0x255164, 0x21505a, 0x514971, 0x1d314c]);
        const m = x + round(d * 0.55),
          n = y - round(a * 0.77);
        face([x, y, m - 4, n + 5, x + d, y - a, m + 3, n, x + 3, y], col);
        edgeLine(x, y, x + d, y - a, 0xaac991, 0.46);
        edgeLine(m + 2, n, x + d, y - a, 0xc0bf77, 0.59);
        pin(x + d, y - a, 0xffb964);
      }
      face([x - 13, y, x + 14, y, x + 10, y + 21, x - 9, y + 21], ink);
      face([x - 12, y, x + 12, y, x + 9, y + 19, x - 8, y + 19], 0xb65244);
      face([x - 12, y, x - 2, y, x, y + 19, x - 8, y + 19], 0x743143);
      box(x - 14, y - 2, 29, 5, 0x712c37);
      box(x - 13, y - 2, 27, 3, 0xcc6b44);
      box(x - 12, y - 2, 25, 1, peach);
      edgeLine(x + 9, y + 3, x + 7, y + 17, ember);
      box(x - 8, y + 19, 18, 1, 0xe87e46);
    }
    herb(mobile ? -149 : -211, mobile ? -47 : -11);
    // Ceramic mug, with a small pixel star printed on the glaze.
    const mugX = -94;
    box(mugX - 23, 30, 47, 4, dark, 0.61);
    shell(mugX - 22, 6, 14, 21, 4, ink);
    shell(mugX - 21, 7, 13, 19, 4, 0xa85655);
    shell(mugX - 18, 10, 8, 12, 2, 0x48223d);
    shell(mugX - 14, 2, 29, 30, 4, ink);
    shell(mugX - 13, 3, 27, 27, 3, 0xbd6861);
    box(mugX - 11, 5, 6, 22, 0x884259);
    box(mugX - 12, 8, 1, 17, 0xf49b6b);
    box(mugX + 6, 5, 6, 22, 0xe68d65);
    box(mugX + 10, 8, 1, 16, peach);
    box(mugX - 12, 2, 25, 3, 0xffbd83);
    box(mugX - 11, 2, 23, 2, 0x512642);
    box(mugX - 6, 2, 12, 1, 0x9c4844);
    for (let i = 0; i < 4; i++) {
      box(mugX + 1 - i, 11 + i, 1 + i * 2, 7 - i * 2, 0xffd989);
    }
    box(mugX + 1, 9, 1, 12, 0xffe285);
    // Mechanical keyboard, slightly foreshortened, and a coiled mouse cable.
    const ky = 32;
    face([-56, ky, 50, ky, 64, ky + 22, 64, ky + 26, -66, ky + 26, -66, ky + 22], dark);
    face([-55, ky + 1, 49, ky + 1, 62, ky + 22, -64, ky + 22], 0x5f4968);
    box(-65, ky + 23, 129, 2, 0x2e2045);
    box(-61, ky + 23, 29, 1, 0x76548d);
    box(17, ky + 23, 45, 1, 0xca7857);
    for (let j = 0; j < 4; j++) {
      const width = 101 + j * 6;
      for (let k = 0; k < 15; k++) {
        if (j === 3 && k >= 5 && k <= 9) continue;
        const px = -53 - j * 3 + round((k * width) / 15),
          py = ky + 2 + 5 * j;
        const len = (j === 3 && k === 4 ? round((width * 6) / 15) : floor(width / 15)) - 1;
        const color =
          (j === 0 && k === 0) || (j === 2 && k === 14)
            ? 0xef8150
            : mix(0x8b72aa, 0xec9365, (k / 14) ** 3 * 0.9);
        box(px, py, len, 5, 0x211531);
        box(px, py, len, 3, color);
        box(px, py, len, 1, mix(color, 0xffebad, 0.48));
        if (len < 10) pin(px + 2, py + 1, 0x553950);
      }
    }
    path([X + 84, Y + 38, X + 86, Y + 28, X + 81, Y + 20, X + 54, Y + 15, X + 49, Y + 6, X + 56, Y - 9], ink);
    shell(77, 34, 22, 19, 6, dark);
    shell(77, 33, 20, 17, 6, 0x743f53);
    shell(79, 33, 17, 14, 5, 0xda7652);
    box(85, 33, 1, 7, 0x552942);
    box(86, 34, 2, 4, peach);
    box(94, 38, 1, 5, peach);
    // Open exercise book, a sewn fold and a pencil across the right page.
    function notes(x, y) {
      const sheet = (pts, c) =>
        face(
          pts.map((v, i) => v + (i % 2 ? y : x)),
          c
        );
      sheet([0, 0, 41, 1, 81, -2, 104, 25, 100, 31, 48, 35, -11, 30], dark);
      sheet([0, 1, 40, 1, 80, -2, 103, 25, 97, 29, 50, 33, -10, 27], 0x884259);
      sheet([1, 0, 37, 1, 48, 30, -10, 26], 0xd18475);
      sheet([37, 1, 78, -2, 99, 24, 48, 30], 0xf5aa72);
      sheet([3, 0, 34, -1, 39, 2, 48, 28, 38, 25, -7, 24], 0xf3a776);
      sheet([39, 2, 51, -1, 79, -3, 95, 22, 55, 25, 48, 28], 0xffcb82);
      for (let i = 0; i < 6; i++) {
        const a = rand(17, 29);
        edgeLine(x + 6 - i, y + 3 + i * 3, x + 6 - i + a, y + 3 + i * 3, i === 0 ? ink : 0xa25756, 0.83);
        edgeLine(x + 48 + i, y + 4 + i * 3, x + 48 + i + rand(12, 26), y + 2 + i * 3, 0xc2674d);
      }
      edgeLine(x + 39, y + 2, x + 48, y + 28, 0x814154, 0.62);
      edgeLine(x + 48, y + 27, x + 50, y + 35, 0xb12d31);
      edgeLine(x + 52, y + 23, x + 83, y + 7, 0x8b403f);
      edgeLine(x + 52, y + 22, x + 83, y + 6, 0x4a2b42);
      edgeLine(x + 55, y + 20, x + 83, y + 5, 0x844558);
      edgeLine(x + 60, y + 17, x + 79, y + 7, 0xff8f49);
      edgeLine(x + 76, y + 8, x + 81, y + 5, peach);
    }
    notes(-181, 36);
    if (!mobile) {
      book(125, 51, 69, 15, 0x613356, true);
      book(129, 39, 70, 12, 0x613043, false);
      book(134, 30, 54, 9, 0x824741, true);
    }
    // Sparse notes and soft reflections at the edge of the pool of light.
    for (let i = 0; i < 46; i++) {
      const x = rand(max(3, X - 207), min(w - 3, X + 132)),
        y = rand(desk - 175, desk);
      if (abs(x - X) < 94 && y >= desk - 126) continue;
      motes.push([x, y, random() * 6]);
    }
    if (!mobile) {
      for (let y = desk - 86; y < h; y++) {
        const vertical = cap((y - desk + 85) / 72) * (day ? 0.65 : 1);
        for (let x = 0; x < X - 112; x++) {
          const a = cap((X - 158 - x) / 178);
          const f = vertical * (a * a * (3 - 2 * a));
          const c = day ? mix(0xf9dfeb, 0x19152d, cap((y - desk + 40) / 58)) : 0x0f112b;
          const j = y * w + x;
          art[j] = mix(art[j], c, f * 0.91);
        }
      }
    }
    for (let j = 0; j < 31; j++) rect(0, h - j - 1, w, 1, 0x0d0f22, (1 - j / 31) ** 1.42);

    const base = document.createElement('canvas');
    base.width = w;
    base.height = h;
    const back = base.getContext('2d', { alpha: false });
    const data = back.createImageData(w, h);
    function transfer(left, top, width, height) {
      for (let y = top; y < top + height; y++) {
        for (let i = y * w + left; i < y * w + left + width; i++) {
          const c = art[i],
            j = i * 4;
          data.data[j] = c >> 16;
          data.data[j + 1] = (c >> 8) & 255;
          data.data[j + 2] = c & 255;
          data.data[j + 3] = 255;
        }
      }
      back.putImageData(data, 0, 0, left, top, width, height);
    }
    transfer(0, 0, w, h);
    function vote(choices) {
      screen(choices);
      transfer(X - 86, Y - 120, 173, 99);
    }
    return { base, lights, sparkles, motes, vote, mug: [X + mugX, Y + 1], day };
  }

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let stopped = reduce.matches,
    visible = true,
    lastSize = '',
    frameId,
    scene;
  let time = 0,
    previous,
    resizeId;
  function frame(t) {
    if (!scene) return;
    const { base, sparkles, motes, mug, lights, day } = scene;
    context.globalAlpha = 1;
    context.drawImage(base, 0, 0);
    function shine(x, y, color, opacity, w = 1, h = 1) {
      context.fillStyle = color;
      context.globalAlpha = cap(opacity);
      context.fillRect(round(x), round(y), w, h);
    }
    for (const [x, y, p, a] of sparkles) {
      const level = (0.5 + 0.5 * sin(p + t * 1.82)) ** 4 * a;
      shine(x, y, '#fffdd4', level);
      if (level > 0.53) {
        shine(x - 1, y, '#ffe9db', level * 0.48, 3);
        shine(x, y - 2, '#ffe9db', level * 0.55, 1, 5);
      }
    }
    // The last cup of tea. The wisps cool and disperse as they rise.
    for (let i = 0; i < 15; i++) {
      const u = (t * 0.135 + i / 15) % 1;
      const x = mug[0] + sin(10 * u - t * 1.45) * u * 5;
      const y = mug[1] - 2 - u * 26;
      const a = (1 - u) * 0.34;
      shine(x, y, '#ffcebd', a, 2, 2);
      shine(x + 4, y - 1, '#f1c1ec', a * 0.46, 2, 1);
    }
    for (const [x, y, k] of lights) {
      const a = 0.42 + 0.32 * sin(t * 2.6 + x * 0.7) + 0.17 * cos(t * 4 + y);
      shine(x, y, '#fffbae', a);
      shine(x - k, y - k, '#ffe382', a * 0.22, k * 2, k * 2);
    }
    for (const [x, y, p] of motes) {
      const dx = x + sin(p + t * 0.39) * 6,
        dy = y + sin(p * 3 + t * 0.42) * 4;
      const a = 0.24 + 0.31 * sin(p + t * 1.66);
      shine(dx, dy, '#ffdd93', a);
    }
    context.globalAlpha = 1;
  }
  function animate() {
    if (stopped || !visible || document.hidden || !scene) return;
    const now = performance.now();
    if (previous) time += min(250, now - previous) * 0.001;
    previous = now;
    frame(time);
    frameId = setTimeout(animate, 100);
  }
  function sync() {
    clearTimeout(frameId);
    previous = 0;
    const english = document.documentElement.lang === 'en';
    ctrl.setAttribute('aria-pressed', String(stopped));
    const caption = stopped
      ? english
        ? 'Play scenery'
        : '播放场景动画'
      : english
        ? 'Pause scenery'
        : '暂停场景动画';
    ctrl.title = caption;
    ctrl.setAttribute('aria-label', caption);
    animate();
  }
  function render() {
    const cw = canvas.clientWidth,
      ch = canvas.clientHeight;
    if (!cw || !ch) return;
    const mobile = matchMedia('(max-width: 740px)').matches;
    const day = document.documentElement.dataset.theme === 'light';
    const w = mobile ? max(350, min(482, round(cw * 0.89))) : min(1520, max(720, round((cw / ch) * 352)));
    const h = max(320, round((w * ch) / cw));
    const key = [w, h, day, mobile].join('.');
    if (lastSize === key) return;
    lastSize = key;
    canvas.width = w;
    canvas.height = h;
    scene = paint(w, h, mobile, day);
    frame(time);
    sync();
  }
  let answers;
  window.addEventListener('ocs-vote', ({ detail }) => {
    if (
      !Array.isArray(detail) ||
      detail.length !== 4 ||
      !detail.every((n) => Number.isInteger(n) && n >= 0 && n < 4)
    )
      return;
    answers = detail.slice();
    if (scene) {
      scene.vote(answers);
      frame(time);
    }
  });
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeId);
    resizeId = requestAnimationFrame(render);
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  reduce.addEventListener('change', () => {
    stopped = reduce.matches;
    sync();
  });
  ctrl.addEventListener('click', () => {
    stopped = !stopped;
    sync();
  });
  window.addEventListener('ocs-theme', render);
  render();
})();
