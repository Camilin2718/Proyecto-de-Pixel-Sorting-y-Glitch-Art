export const COLOR_PALETTES = {
  yellow: {
    label: 'Amarillo',
    stops: [
      [18, 12, 0],
      [230, 175, 0],
      [255, 244, 150],
    ],
    swatch: 'linear-gradient(135deg, #2b1d00 0%, #ffd60a 65%, #fff5a8 100%)',
  },
  pink: {
    label: 'Rosado',
    stops: [
      [28, 4, 24],
      [255, 62, 150],
      [255, 200, 230],
    ],
    swatch: 'linear-gradient(135deg, #2b0622 0%, #ff3e96 65%, #ffc8e6 100%)',
  },
  cyber: {
    label: 'Cyber',
    stops: [
      [12, 16, 44],
      [255, 46, 147],
      [0, 240, 181],
    ],
    swatch: 'linear-gradient(135deg, #0c102c 0%, #ff2e93 50%, #00f0b5 100%)',
  },
  sunset: {
    label: 'Atardecer',
    stops: [
      [27, 11, 46],
      [255, 84, 84],
      [255, 204, 41],
    ],
    swatch: 'linear-gradient(135deg, #1b0b2e 0%, #ff5454 55%, #ffcc29 100%)',
  },
  emerald: {
    label: 'Matrix',
    stops: [
      [3, 18, 9],
      [0, 210, 106],
      [180, 255, 210],
    ],
    swatch: 'linear-gradient(135deg, #031209 0%, #00d26a 65%, #b4ffd2 100%)',
  },
  cobalt: {
    label: 'Cobalto',
    stops: [
      [5, 13, 38],
      [48, 130, 255],
      [195, 228, 255],
    ],
    swatch: 'linear-gradient(135deg, #050d26 0%, #3082ff 65%, #c3e4ff 100%)',
  },
  crimson: {
    label: 'Rojo',
    stops: [
      [24, 3, 8],
      [245, 28, 64],
      [255, 175, 185],
    ],
    swatch: 'linear-gradient(135deg, #180308 0%, #f51c40 65%, #ffafb9 100%)',
  },
  custom: {
    label: 'Libre',
    stops: 'custom',
    swatch: 'conic-gradient(from 0deg, #ff3e96, #ffd60a, #00f0b5, #3082ff, #ff3e96)',
  },
};

let layerCounter = 1;

export function createLayer(type, overrides = {}) {
  const id = `layer-${Date.now()}-${layerCounter++}`;
  const defaults = {
    pixelSort: {
      name: 'Pixel Sorting',
      params: {
        sortDir: 'vertical',
        sortMode: 'brightness',
        threshLow: 65,
        threshHigh: 225,
        sortReverse: false,
      },
    },
    colorPalette: {
      name: 'Paleta de Color',
      params: {
        colorPalette: 'yellow',
        customColor: '#ffd60a',
      },
    },
    bwThreshold: {
      name: 'Umbral B&N',
      params: {
        bwThreshold: 128,
      },
    },
    glitch: {
      name: 'Glitch Art',
      params: {
        rgbSplit: 12,
        sliceIntensity: 25,
        blockGlitch: 15,
        scanlines: 20,
        posterize: 0,
        noise: 10,
      },
    },
  };

  const base = defaults[type] || defaults.glitch;
  return {
    id,
    type,
    name: overrides.name || base.name,
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    opacity: overrides.opacity ?? 100,
    power: overrides.power ?? 100,
    params: {
      ...base.params,
      ...(overrides.params || {}),
    },
  };
}

export const PRESETS = {
  clean: {
    label: 'Original',
    buildLayers: () => [],
  },
  melting: {
    label: 'Melting Light',
    buildLayers: () => [
      createLayer('glitch', {
        name: 'Glitch Sutil',
        power: 50,
        params: { rgbSplit: 8, sliceIntensity: 10, blockGlitch: 0, scanlines: 15, posterize: 0, noise: 8 },
      }),
      createLayer('pixelSort', {
        name: 'Pixel Sorting',
        power: 100,
        params: { sortDir: 'vertical', sortMode: 'brightness', threshLow: 65, threshHigh: 225, sortReverse: false },
      }),
    ],
  },
  cyberpunk: {
    label: 'Cyberpunk',
    buildLayers: () => [
      createLayer('glitch', {
        name: 'Glitch Cyber',
        power: 100,
        params: { rgbSplit: 18, sliceIntensity: 45, blockGlitch: 30, scanlines: 35, posterize: 0, noise: 12 },
      }),
      createLayer('colorPalette', {
        name: 'Color Cyber',
        opacity: 80,
        power: 100,
        params: { colorPalette: 'cyber', customColor: '#00f0b5' },
      }),
      createLayer('pixelSort', {
        name: 'Sort Saturación',
        opacity: 75,
        power: 100,
        params: { sortDir: 'horizontal', sortMode: 'saturation', threshLow: 90, threshHigh: 240, sortReverse: false },
      }),
    ],
  },
  vhs: {
    label: 'VHS Decay',
    buildLayers: () => [
      createLayer('glitch', {
        name: 'Ruido VHS',
        power: 100,
        params: { rgbSplit: 12, sliceIntensity: 60, blockGlitch: 20, scanlines: 55, posterize: 0, noise: 35 },
      }),
      createLayer('pixelSort', {
        name: 'Sort Horizontal',
        opacity: 60,
        power: 100,
        params: { sortDir: 'horizontal', sortMode: 'brightness', threshLow: 110, threshHigh: 210, sortReverse: true },
      }),
    ],
  },
  acid: {
    label: 'Neon Acid',
    buildLayers: () => [
      createLayer('glitch', {
        name: 'Glitch Ácido',
        power: 100,
        params: { rgbSplit: 26, sliceIntensity: 30, blockGlitch: 25, scanlines: 15, posterize: 6, noise: 10 },
      }),
      createLayer('colorPalette', {
        name: 'Rosado Neón',
        opacity: 75,
        power: 100,
        params: { colorPalette: 'pink', customColor: '#ff3e96' },
      }),
      createLayer('pixelSort', {
        name: 'Sort Tono',
        power: 100,
        params: { sortDir: 'vertical', sortMode: 'hue', threshLow: 40, threshHigh: 230, sortReverse: false },
      }),
    ],
  },
  bnGlitch: {
    label: 'B&N Glitch',
    buildLayers: () => [
      createLayer('bwThreshold', {
        name: 'Umbral B&N',
        opacity: 100,
        power: 100,
        params: { bwThreshold: 128 },
      }),
      createLayer('glitch', {
        name: 'Glitch Blanco/Negro',
        power: 75,
        params: { rgbSplit: 0, sliceIntensity: 40, blockGlitch: 25, scanlines: 0, posterize: 0, noise: 15 },
      }),
      createLayer('pixelSort', {
        name: 'Sort Vertical',
        power: 100,
        params: { sortDir: 'vertical', sortMode: 'brightness', threshLow: 40, threshHigh: 230, sortReverse: true },
      }),
    ],
  },
};
