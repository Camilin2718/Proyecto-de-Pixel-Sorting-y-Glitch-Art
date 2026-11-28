import { COLOR_PALETTES } from '../constants/presets.js';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Reusable buffer engine for Krita-style layered Pixel Sorting (O(n) counting sort),
 * Duotone/Color Palette LUT grading, 1-bit B&N Threshold, and Glitch Art effects.
 */
export class PixelProcessor {
  constructor() {
    this.width = 0;
    this.height = 0;
    this.spanPixels = new Uint32Array(0);
    this.spanKeys = new Uint8Array(0);
    this.sortedSpan = new Uint32Array(0);
    this.origBuffer = new Uint8ClampedArray(0);
    this.workBuffer = new Uint8ClampedArray(0);
    this.layerInputBuffer = new Uint8ClampedArray(0);
    this.counts = new Int32Array(256);
    this.colorLut = new Uint8Array(256 * 3);
    this.lastPaletteKey = '';
  }

  resize(width, height) {
    if (this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;

    const maxDim = Math.max(width, height);
    this.spanPixels = new Uint32Array(maxDim);
    this.spanKeys = new Uint8Array(maxDim);
    this.sortedSpan = new Uint32Array(maxDim);

    const byteLen = width * height * 4;
    this.origBuffer = new Uint8ClampedArray(byteLen);
    this.workBuffer = new Uint8ClampedArray(byteLen);
    this.layerInputBuffer = new Uint8ClampedArray(byteLen);
  }

  buildColorLut(paletteId, customHex, bwThreshold = 128) {
    let cacheKey = paletteId;
    if (paletteId === 'custom') cacheKey = `custom:${customHex}`;
    else if (paletteId === 'bw') cacheKey = `bw:${bwThreshold}`;

    if (this.lastPaletteKey === cacheKey) return;
    this.lastPaletteKey = cacheKey;

    if (paletteId === 'bw') {
      for (let i = 0; i < 256; i++) {
        const val = i >= bwThreshold ? 255 : 0;
        const outIdx = i * 3;
        this.colorLut[outIdx] = val;
        this.colorLut[outIdx + 1] = val;
        this.colorLut[outIdx + 2] = val;
      }
      return;
    }

    const palette = COLOR_PALETTES[paletteId];
    if (!palette || !palette.stops) return;

    let stops;
    if (palette.stops === 'custom') {
      const [r, g, b] = hexToRgb(customHex || '#ffd60a');
      stops = [
        [Math.round(r * 0.08), Math.round(g * 0.08), Math.round(b * 0.08)],
        [r, g, b],
        [
          Math.min(255, Math.round(r + (255 - r) * 0.65)),
          Math.min(255, Math.round(g + (255 - g) * 0.65)),
          Math.min(255, Math.round(b + (255 - b) * 0.65)),
        ],
      ];
    } else {
      stops = palette.stops;
    }

    const segments = stops.length - 1;
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      const scaled = t * segments;
      const idx = Math.min(segments - 1, Math.floor(scaled));
      const localT = scaled - idx;
      const c0 = stops[idx];
      const c1 = stops[idx + 1];

      const outIdx = i * 3;
      this.colorLut[outIdx] = Math.round(c0[0] + (c1[0] - c0[0]) * localT);
      this.colorLut[outIdx + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * localT);
      this.colorLut[outIdx + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * localT);
    }
  }

  applyColorLut(data, paletteId, customColor, bwThreshold, power) {
    if (power <= 0) return;

    this.buildColorLut(paletteId, customColor, bwThreshold);
    const mix = power / 100;
    const invMix = 1 - mix;
    const lut = this.colorLut;
    const len = data.length;

    for (let i = 0; i < len; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = (77 * r + 150 * g + 29 * b) >> 8;
      const lutIdx = lum * 3;

      if (mix >= 0.999) {
        data[i] = lut[lutIdx];
        data[i + 1] = lut[lutIdx + 1];
        data[i + 2] = lut[lutIdx + 2];
      } else {
        data[i] = r * invMix + lut[lutIdx] * mix;
        data[i + 1] = g * invMix + lut[lutIdx + 1] * mix;
        data[i + 2] = b * invMix + lut[lutIdx + 2] * mix;
      }
    }
  }

  getPixelKey(r, g, b, mode) {
    switch (mode) {
      case 'brightness':
        return (77 * r + 150 * g + 29 * b) >> 8;
      case 'red':
        return r;
      case 'blue':
        return b;
      case 'saturation': {
        const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
        const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
        return max === 0 ? 0 : Math.round(((max - min) / max) * 255);
      }
      case 'hue': {
        const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
        const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
        const d = max - min;
        if (d === 0) return 0;
        let h = 0;
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        return Math.round((h / 6) * 255);
      }
      default:
        return (77 * r + 150 * g + 29 * b) >> 8;
    }
  }

  sortSpan(start, end, reverse) {
    const len = end - start;
    if (len <= 1) return;

    const { counts, spanKeys, spanPixels, sortedSpan } = this;
    counts.fill(0);
    for (let i = start; i < end; i++) {
      counts[spanKeys[i]]++;
    }

    if (!reverse) {
      let acc = 0;
      for (let k = 0; k < 256; k++) {
        const c = counts[k];
        counts[k] = acc;
        acc += c;
      }
    } else {
      let acc = 0;
      for (let k = 255; k >= 0; k--) {
        const c = counts[k];
        counts[k] = acc;
        acc += c;
      }
    }

    for (let i = start; i < end; i++) {
      sortedSpan[counts[spanKeys[i]]++] = spanPixels[i];
    }

    for (let i = 0; i < len; i++) {
      spanPixels[start + i] = sortedSpan[i];
    }
  }

  applyPixelSorting(data, w, h, params, power) {
    const low = Math.min(params.threshLow, params.threshHigh);
    const high = Math.max(params.threshLow, params.threshHigh);
    const mode = params.sortMode;
    const rev = params.sortReverse;
    const mix = power / 100;

    if (mix < 1) {
      this.origBuffer.set(data);
    }

    const px32 = new Uint32Array(data.buffer);
    const { spanPixels, spanKeys } = this;

    if (params.sortDir === 'horizontal') {
      for (let y = 0; y < h; y++) {
        const rowOffset = y * w;
        for (let x = 0; x < w; x++) {
          const idx = (rowOffset + x) * 4;
          spanPixels[x] = px32[rowOffset + x];
          spanKeys[x] = this.getPixelKey(data[idx], data[idx + 1], data[idx + 2], mode);
        }

        let x = 0;
        while (x < w) {
          while (x < w && (spanKeys[x] < low || spanKeys[x] > high)) x++;
          const start = x;
          while (x < w && spanKeys[x] >= low && spanKeys[x] <= high) x++;
          if (x - start > 1) this.sortSpan(start, x, rev);
        }

        for (let x = 0; x < w; x++) {
          px32[rowOffset + x] = spanPixels[x];
        }
      }
    } else {
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) {
          const pIdx = y * w + x;
          const idx = pIdx * 4;
          spanPixels[y] = px32[pIdx];
          spanKeys[y] = this.getPixelKey(data[idx], data[idx + 1], data[idx + 2], mode);
        }

        let y = 0;
        while (y < h) {
          while (y < h && (spanKeys[y] < low || spanKeys[y] > high)) y++;
          const start = y;
          while (y < h && spanKeys[y] >= low && spanKeys[y] <= high) y++;
          if (y - start > 1) this.sortSpan(start, y, rev);
        }

        for (let y = 0; y < h; y++) {
          px32[y * w + x] = spanPixels[y];
        }
      }
    }

    if (mix < 1) {
      const invMix = 1 - mix;
      const len = data.length;
      for (let i = 0; i < len; i += 4) {
        data[i] = this.origBuffer[i] * invMix + data[i] * mix;
        data[i + 1] = this.origBuffer[i + 1] * invMix + data[i + 1] * mix;
        data[i + 2] = this.origBuffer[i + 2] * invMix + data[i + 2] * mix;
      }
    }
  }

  applyGlitchEffects(data, w, h, params, power) {
    const pScale = power / 100;
    if (pScale <= 0) return;

    if (params.posterize > 1) {
      const step = 255 / (params.posterize - 1);
      const len = data.length;
      for (let i = 0; i < len; i += 4) {
        data[i] = Math.round(data[i] / step) * step;
        data[i + 1] = Math.round(data[i + 1] / step) * step;
        data[i + 2] = Math.round(data[i + 2] / step) * step;
      }
    }

    const rgbShift = Math.round(params.rgbSplit * pScale);
    if (rgbShift > 0) {
      this.workBuffer.set(data);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const dst = (row + x) * 4;
          const rx = Math.min(w - 1, Math.max(0, x - rgbShift));
          const bx = Math.min(w - 1, Math.max(0, x + rgbShift));
          data[dst] = this.workBuffer[(row + rx) * 4];
          data[dst + 2] = this.workBuffer[(row + bx) * 4 + 2];
        }
      }
    }

    const sliceIntensity = params.sliceIntensity * pScale;
    if (sliceIntensity > 0) {
      const numSlices = Math.floor((sliceIntensity / 100) * 18);
      const maxShift = Math.floor((sliceIntensity / 100) * (w * 0.18));
      this.workBuffer.set(data);

      for (let s = 0; s < numSlices; s++) {
        if (Math.random() > 0.65) continue;
        const yStart = Math.floor(Math.random() * h);
        const sliceH = Math.min(h - yStart, 2 + Math.floor(Math.random() * 18));
        const shiftX = Math.floor((Math.random() * 2 - 1) * maxShift);

        for (let y = yStart; y < yStart + sliceH; y++) {
          const row = y * w;
          for (let x = 0; x < w; x++) {
            let srcX = (x - shiftX) % w;
            if (srcX < 0) srcX += w;
            const dst = (row + x) * 4;
            const src = (row + srcX) * 4;
            data[dst] = this.workBuffer[src];
            data[dst + 1] = this.workBuffer[src + 1];
            data[dst + 2] = this.workBuffer[src + 2];
          }
        }
      }
    }

    const blockGlitch = params.blockGlitch * pScale;
    if (blockGlitch > 0) {
      const numBlocks = Math.floor((blockGlitch / 100) * 14);
      this.workBuffer.set(data);
      for (let b = 0; b < numBlocks; b++) {
        if (Math.random() > 0.55) continue;
        const bw = 12 + Math.floor(Math.random() * (w * 0.2));
        const bh = 6 + Math.floor(Math.random() * (h * 0.1));
        const sx = Math.floor(Math.random() * Math.max(1, w - bw));
        const sy = Math.floor(Math.random() * Math.max(1, h - bh));
        const dx = Math.floor(Math.random() * Math.max(1, w - bw));
        const dy = Math.floor(Math.random() * Math.max(1, h - bh));

        for (let y = 0; y < bh; y++) {
          const sRow = (sy + y) * w;
          const dRow = (dy + y) * w;
          for (let x = 0; x < bw; x++) {
            const sIdx = (sRow + sx + x) * 4;
            const dIdx = (dRow + dx + x) * 4;
            data[dIdx] = this.workBuffer[sIdx];
            data[dIdx + 1] = this.workBuffer[sIdx + 1];
            data[dIdx + 2] = this.workBuffer[sIdx + 2];
          }
        }
      }
    }

    const scanlines = params.scanlines * pScale;
    const noise = params.noise * pScale;
    if (scanlines > 0 || noise > 0) {
      const scanFactor = 1 - (scanlines / 100) * 0.65;
      const noiseAmp = (noise / 100) * 70;

      for (let y = 0; y < h; y++) {
        const isDarkLine = scanlines > 0 && (y & 1) === 1;
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = (row + x) * 4;
          let r = data[i];
          let g = data[i + 1];
          let b = data[i + 2];

          if (isDarkLine) {
            r *= scanFactor;
            g *= scanFactor;
            b *= scanFactor;
          }

          if (noiseAmp > 0) {
            const n = (Math.random() - 0.5) * noiseAmp;
            r += n;
            g += n;
            b += n;
          }

          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
        }
      }
    }
  }

  /**
   * Processes layers bottom-to-top (last item in array = base, index 0 = top layer).
   */
  process(imageData, layers) {
    const { data, width, height } = imageData;
    this.resize(width, height);

    if (!Array.isArray(layers) || layers.length === 0) return;

    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if (!layer.visible || layer.opacity <= 0 || layer.power <= 0) continue;

      const needsOpacityBlend = layer.opacity < 100;
      if (needsOpacityBlend) {
        this.layerInputBuffer.set(data);
      }

      switch (layer.type) {
        case 'pixelSort':
          this.applyPixelSorting(data, width, height, layer.params, layer.power);
          break;
        case 'colorPalette':
          this.applyColorLut(
            data,
            layer.params.colorPalette,
            layer.params.customColor,
            128,
            layer.power
          );
          break;
        case 'bwThreshold':
          this.applyColorLut(data, 'bw', '#000000', layer.params.bwThreshold, layer.power);
          break;
        case 'glitch':
          this.applyGlitchEffects(data, width, height, layer.params, layer.power);
          break;
        default:
          break;
      }

      if (needsOpacityBlend) {
        const alpha = layer.opacity / 100;
        const invAlpha = 1 - alpha;
        const len = data.length;
        for (let p = 0; p < len; p += 4) {
          data[p] = this.layerInputBuffer[p] * invAlpha + data[p] * alpha;
          data[p + 1] = this.layerInputBuffer[p + 1] * invAlpha + data[p + 1] * alpha;
          data[p + 2] = this.layerInputBuffer[p + 2] * invAlpha + data[p + 2] * alpha;
        }
      }
    }
  }
}
