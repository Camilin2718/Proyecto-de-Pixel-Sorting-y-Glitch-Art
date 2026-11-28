(() => {
  // DOM Elements
  const video = document.getElementById('sourceVideo');
  const canvas = document.getElementById('outputCanvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const offCanvas = document.createElement('canvas');
  const offCtx = offCanvas.getContext('2d', { willReadFrequently: true });

  const videoInput = document.getElementById('videoInput');
  const dropZone = document.getElementById('dropZone');
  const emptyState = document.getElementById('emptyState');

  const playPauseBtn = document.getElementById('playPauseBtn');
  const seekBar = document.getElementById('seekBar');
  const timeDisplay = document.getElementById('timeDisplay');
  const muteBtn = document.getElementById('muteBtn');
  const fpsDisplay = document.getElementById('fpsDisplay');

  const snapshotBtn = document.getElementById('snapshotBtn');
  const recordBtn = document.getElementById('recordBtn');
  const recIndicator = document.getElementById('recIndicator');
  const recTimer = document.getElementById('recTimer');
  const resetBtn = document.getElementById('resetBtn');

  // State
  const state = {
    scale: 65,
    sortEnabled: true,
    sortDir: 'vertical',
    sortMode: 'brightness',
    threshLow: 60,
    threshHigh: 220,
    sortMix: 100,
    sortReverse: false,
    glitchEnabled: true,
    rgbSplit: 8,
    sliceIntensity: 25,
    blockGlitch: 15,
    scanlines: 20,
    posterize: 0,
    noise: 10,
  };

  const PRESETS = {
    clean: {
      sortEnabled: false, glitchEnabled: false,
      rgbSplit: 0, sliceIntensity: 0, blockGlitch: 0, scanlines: 0, posterize: 0, noise: 0,
    },
    melting: {
      sortEnabled: true, sortDir: 'vertical', sortMode: 'brightness',
      threshLow: 65, threshHigh: 225, sortMix: 100, sortReverse: false,
      glitchEnabled: true, rgbSplit: 6, sliceIntensity: 5, blockGlitch: 0, scanlines: 10, posterize: 0, noise: 5,
    },
    cyberpunk: {
      sortEnabled: true, sortDir: 'horizontal', sortMode: 'saturation',
      threshLow: 90, threshHigh: 240, sortMix: 75, sortReverse: false,
      glitchEnabled: true, rgbSplit: 18, sliceIntensity: 45, blockGlitch: 30, scanlines: 35, posterize: 0, noise: 12,
    },
    vhs: {
      sortEnabled: true, sortDir: 'horizontal', sortMode: 'brightness',
      threshLow: 110, threshHigh: 210, sortMix: 60, sortReverse: true,
      glitchEnabled: true, rgbSplit: 12, sliceIntensity: 60, blockGlitch: 20, scanlines: 55, posterize: 0, noise: 35,
    },
    acid: {
      sortEnabled: true, sortDir: 'vertical', sortMode: 'hue',
      threshLow: 40, threshHigh: 230, sortMix: 100, sortReverse: false,
      glitchEnabled: true, rgbSplit: 26, sliceIntensity: 30, blockGlitch: 25, scanlines: 15, posterize: 6, noise: 10,
    },
    monosort: {
      sortEnabled: true, sortDir: 'vertical', sortMode: 'brightness',
      threshLow: 30, threshHigh: 235, sortMix: 100, sortReverse: true,
      glitchEnabled: true, rgbSplit: 0, sliceIntensity: 10, blockGlitch: 10, scanlines: 30, posterize: 4, noise: 20,
    },
  };

  // Reusable typed buffers for high-speed processing
  let procW = 0;
  let procH = 0;
  let spanPixels = new Uint32Array(0);
  let spanKeys = new Uint8Array(0);
  let sortedSpan = new Uint32Array(0);
  let origBuffer = new Uint8ClampedArray(0);
  let workBuffer = new Uint8ClampedArray(0);
  const counts = new Int32Array(256);

  // FPS & Loop
  let videoLoaded = false;
  let rafId = null;
  let lastFpsTime = performance.now();
  let frameCount = 0;

  // Recording
  let mediaRecorder = null;
  let recordedChunks = [];
  let isRecording = false;
  let recStartTime = 0;
  let recInterval = null;

  // ---------- Bind UI Controls ----------
  function bindControls() {
    const rangeMap = [
      ['ctrl-scale', 'scale', 'val-scale', (v) => `${v}%`, resizeBuffers],
      ['ctrl-threshLow', 'threshLow', 'val-threshLow', (v) => v],
      ['ctrl-threshHigh', 'threshHigh', 'val-threshHigh', (v) => v],
      ['ctrl-sortMix', 'sortMix', 'val-sortMix', (v) => `${v}%`],
      ['ctrl-rgbSplit', 'rgbSplit', 'val-rgbSplit', (v) => `${v} px`],
      ['ctrl-sliceIntensity', 'sliceIntensity', 'val-sliceIntensity', (v) => `${v}%`],
      ['ctrl-blockGlitch', 'blockGlitch', 'val-blockGlitch', (v) => `${v}%`],
      ['ctrl-scanlines', 'scanlines', 'val-scanlines', (v) => `${v}%`],
      ['ctrl-posterize', 'posterize', 'val-posterize', (v) => (v == 0 ? 'Off' : `${v} niv.`)],
      ['ctrl-noise', 'noise', 'val-noise', (v) => `${v}%`],
    ];

    rangeMap.forEach(([id, key, valId, fmt, onChange]) => {
      const el = document.getElementById(id);
      const valEl = document.getElementById(valId);
      el.addEventListener('input', () => {
        state[key] = Number(el.value);
        valEl.textContent = fmt(state[key]);
        clearActivePreset();
        if (onChange) onChange();
        if (videoLoaded && video.paused) renderFrame();
      });
    });

    const checkMap = [
      ['ctrl-sortEnabled', 'sortEnabled'],
      ['ctrl-sortReverse', 'sortReverse'],
      ['ctrl-glitchEnabled', 'glitchEnabled'],
    ];

    checkMap.forEach(([id, key]) => {
      const el = document.getElementById(id);
      el.addEventListener('change', () => {
        state[key] = el.checked;
        clearActivePreset();
        if (videoLoaded && video.paused) renderFrame();
      });
    });

    document.getElementById('ctrl-sortDir').addEventListener('change', (e) => {
      state.sortDir = e.target.value;
      clearActivePreset();
      if (videoLoaded && video.paused) renderFrame();
    });

    document.getElementById('ctrl-sortMode').addEventListener('change', (e) => {
      state.sortMode = e.target.value;
      clearActivePreset();
      if (videoLoaded && video.paused) renderFrame();
    });

    // Presets
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyPreset(btn.dataset.preset);
        document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    resetBtn.addEventListener('click', () => {
      applyPreset('melting');
      document.querySelectorAll('.preset-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.preset === 'melting');
      });
    });
  }

  function clearActivePreset() {
    document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
  }

  function applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return;
    Object.assign(state, p);
    syncUIFromState();
    if (videoLoaded && video.paused) renderFrame();
  }

  function syncUIFromState() {
    document.getElementById('ctrl-sortEnabled').checked = state.sortEnabled;
    document.getElementById('ctrl-sortDir').value = state.sortDir;
    document.getElementById('ctrl-sortMode').value = state.sortMode;
    document.getElementById('ctrl-threshLow').value = state.threshLow;
    document.getElementById('val-threshLow').textContent = state.threshLow;
    document.getElementById('ctrl-threshHigh').value = state.threshHigh;
    document.getElementById('val-threshHigh').textContent = state.threshHigh;
    document.getElementById('ctrl-sortMix').value = state.sortMix;
    document.getElementById('val-sortMix').textContent = `${state.sortMix}%`;
    document.getElementById('ctrl-sortReverse').checked = state.sortReverse;

    document.getElementById('ctrl-glitchEnabled').checked = state.glitchEnabled;
    document.getElementById('ctrl-rgbSplit').value = state.rgbSplit;
    document.getElementById('val-rgbSplit').textContent = `${state.rgbSplit} px`;
    document.getElementById('ctrl-sliceIntensity').value = state.sliceIntensity;
    document.getElementById('val-sliceIntensity').textContent = `${state.sliceIntensity}%`;
    document.getElementById('ctrl-blockGlitch').value = state.blockGlitch;
    document.getElementById('val-blockGlitch').textContent = `${state.blockGlitch}%`;
    document.getElementById('ctrl-scanlines').value = state.scanlines;
    document.getElementById('val-scanlines').textContent = `${state.scanlines}%`;
    document.getElementById('ctrl-posterize').value = state.posterize;
    document.getElementById('val-posterize').textContent = state.posterize === 0 ? 'Off' : `${state.posterize} niv.`;
    document.getElementById('ctrl-noise').value = state.noise;
    document.getElementById('val-noise').textContent = `${state.noise}%`;
  }

  // ---------- Video Loading ----------
  function loadVideoFile(file) {
    if (!file || !file.type.startsWith('video/')) return;
    const url = URL.createObjectURL(file);
    video.src = url;
    video.load();
  }

  videoInput.addEventListener('change', (e) => {
    if (e.target.files[0]) loadVideoFile(e.target.files[0]);
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files[0]) loadVideoFile(e.dataTransfer.files[0]);
  });

  video.addEventListener('loadedmetadata', () => {
    videoLoaded = true;
    emptyState.classList.add('hidden');
    playPauseBtn.disabled = false;
    seekBar.disabled = false;
    muteBtn.disabled = false;
    snapshotBtn.disabled = false;
    recordBtn.disabled = false;

    resizeBuffers();
    video.play().then(() => {
      playPauseBtn.textContent = '⏸';
    }).catch(() => {
      playPauseBtn.textContent = '▶';
    });
    startLoop();
  });

  function resizeBuffers() {
    if (!video.videoWidth || !video.videoHeight) return;
    const factor = state.scale / 100;
    procW = Math.max(160, Math.round(video.videoWidth * factor));
    procH = Math.max(90, Math.round(video.videoHeight * factor));

    canvas.width = procW;
    canvas.height = procH;
    offCanvas.width = procW;
    offCanvas.height = procH;

    const maxDim = Math.max(procW, procH);
    spanPixels = new Uint32Array(maxDim);
    spanKeys = new Uint8Array(maxDim);
    sortedSpan = new Uint32Array(maxDim);

    const byteLen = procW * procH * 4;
    origBuffer = new Uint8ClampedArray(byteLen);
    workBuffer = new Uint8ClampedArray(byteLen);
  }

  // ---------- Transport Controls ----------
  playPauseBtn.addEventListener('click', () => {
    if (!videoLoaded) return;
    if (video.paused) {
      video.play();
      playPauseBtn.textContent = '⏸';
    } else {
      video.pause();
      playPauseBtn.textContent = '▶';
    }
  });

  muteBtn.addEventListener('click', () => {
    video.muted = !video.muted;
    muteBtn.textContent = video.muted ? '🔇' : '🔊';
  });

  seekBar.addEventListener('input', () => {
    if (!videoLoaded || !video.duration) return;
    video.currentTime = (seekBar.value / 100) * video.duration;
    if (video.paused) renderFrame();
  });

  video.addEventListener('timeupdate', () => {
    if (!video.duration) return;
    seekBar.value = (video.currentTime / video.duration) * 100;
    timeDisplay.textContent = `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
  });

  function formatTime(sec) {
    if (!isFinite(sec)) return '00:00';
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = Math.floor(sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  // ---------- Core Image Processing ----------
  function getPixelKey(r, g, b, mode) {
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

  // O(n) counting sort for a contiguous span [start, end)
  function sortSpan(start, end, reverse) {
    const len = end - start;
    if (len <= 1) return;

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
      const key = spanKeys[i];
      sortedSpan[counts[key]++] = spanPixels[i];
    }

    for (let i = 0; i < len; i++) {
      spanPixels[start + i] = sortedSpan[i];
    }
  }

  function applyPixelSorting(data, w, h) {
    const low = Math.min(state.threshLow, state.threshHigh);
    const high = Math.max(state.threshLow, state.threshHigh);
    const mode = state.sortMode;
    const rev = state.sortReverse;
    const mix = state.sortMix / 100;

    if (mix < 1) {
      origBuffer.set(data);
    }

    const px32 = new Uint32Array(data.buffer);

    if (state.sortDir === 'horizontal') {
      for (let y = 0; y < h; y++) {
        const rowOffset = y * w;
        for (let x = 0; x < w; x++) {
          const idx = (rowOffset + x) * 4;
          spanPixels[x] = px32[rowOffset + x];
          spanKeys[x] = getPixelKey(data[idx], data[idx + 1], data[idx + 2], mode);
        }

        let x = 0;
        while (x < w) {
          while (x < w && (spanKeys[x] < low || spanKeys[x] > high)) x++;
          const start = x;
          while (x < w && spanKeys[x] >= low && spanKeys[x] <= high) x++;
          if (x - start > 1) sortSpan(start, x, rev);
        }

        for (let x = 0; x < w; x++) {
          px32[rowOffset + x] = spanPixels[x];
        }
      }
    } else {
      // Vertical
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) {
          const pIdx = y * w + x;
          const idx = pIdx * 4;
          spanPixels[y] = px32[pIdx];
          spanKeys[y] = getPixelKey(data[idx], data[idx + 1], data[idx + 2], mode);
        }

        let y = 0;
        while (y < h) {
          while (y < h && (spanKeys[y] < low || spanKeys[y] > high)) y++;
          const start = y;
          while (y < h && spanKeys[y] >= low && spanKeys[y] <= high) y++;
          if (y - start > 1) sortSpan(start, y, rev);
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
        data[i] = origBuffer[i] * invMix + data[i] * mix;
        data[i + 1] = origBuffer[i + 1] * invMix + data[i + 1] * mix;
        data[i + 2] = origBuffer[i + 2] * invMix + data[i + 2] * mix;
      }
    }
  }

  function applyGlitchEffects(data, w, h) {
    // 1. Posterize
    if (state.posterize > 1) {
      const step = 255 / (state.posterize - 1);
      const len = data.length;
      for (let i = 0; i < len; i += 4) {
        data[i] = Math.round(data[i] / step) * step;
        data[i + 1] = Math.round(data[i + 1] / step) * step;
        data[i + 2] = Math.round(data[i + 2] / step) * step;
      }
    }

    // 2. RGB Split
    if (state.rgbSplit > 0) {
      const shift = state.rgbSplit;
      workBuffer.set(data);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const dst = (row + x) * 4;
          const rx = Math.min(w - 1, Math.max(0, x - shift));
          const bx = Math.min(w - 1, Math.max(0, x + shift));
          data[dst] = workBuffer[(row + rx) * 4];
          data[dst + 2] = workBuffer[(row + bx) * 4 + 2];
        }
      }
    }

    // 3. Horizontal Slice Shift
    if (state.sliceIntensity > 0) {
      const numSlices = Math.floor((state.sliceIntensity / 100) * 18);
      const maxShift = Math.floor((state.sliceIntensity / 100) * (w * 0.18));
      workBuffer.set(data);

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
            data[dst] = workBuffer[src];
            data[dst + 1] = workBuffer[src + 1];
            data[dst + 2] = workBuffer[src + 2];
          }
        }
      }
    }

    // 4. Block Glitch
    if (state.blockGlitch > 0) {
      const numBlocks = Math.floor((state.blockGlitch / 100) * 14);
      workBuffer.set(data);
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
            data[dIdx] = workBuffer[sIdx];
            data[dIdx + 1] = workBuffer[sIdx + 1];
            data[dIdx + 2] = workBuffer[sIdx + 2];
          }
        }
      }
    }

    // 5. Scanlines & Noise
    if (state.scanlines > 0 || state.noise > 0) {
      const scanFactor = 1 - (state.scanlines / 100) * 0.65;
      const noiseAmp = (state.noise / 100) * 70;

      for (let y = 0; y < h; y++) {
        const isDarkLine = state.scanlines > 0 && (y & 1) === 1;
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

  function renderFrame() {
    if (!videoLoaded || procW === 0 || procH === 0) return;

    offCtx.drawImage(video, 0, 0, procW, procH);
    const imgData = offCtx.getImageData(0, 0, procW, procH);
    const data = imgData.data;

    if (state.sortEnabled) {
      applyPixelSorting(data, procW, procH);
    }

    if (state.glitchEnabled) {
      applyGlitchEffects(data, procW, procH);
    }

    ctx.putImageData(imgData, 0, 0);
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);

    const tick = (now) => {
      if (!video.paused && !video.ended) {
        renderFrame();
      }

      frameCount++;
      if (now - lastFpsTime >= 500) {
        const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
        fpsDisplay.textContent = `${fps} FPS`;
        frameCount = 0;
        lastFpsTime = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  }

  // ---------- Export PNG & Record Video ----------
  snapshotBtn.addEventListener('click', () => {
    if (!videoLoaded) return;
    renderFrame();
    const link = document.createElement('a');
    link.download = `glitch-sort-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  });

  recordBtn.addEventListener('click', () => {
    if (!isRecording) startRecording();
    else stopRecording();
  });

  function startRecording() {
    if (!videoLoaded) return;
    recordedChunks = [];

    const canvasStream = canvas.captureStream(30);
    const combinedTracks = [...canvasStream.getVideoTracks()];

    // Try capturing audio from video element if supported
    try {
      const vStream = video.captureStream ? video.captureStream() : (video.mozCaptureStream ? video.mozCaptureStream() : null);
      if (vStream) {
        vStream.getAudioTracks().forEach((t) => combinedTracks.push(t));
      }
    } catch (_) {
      // Fallback to video-only if audio capture is blocked
    }

    const finalStream = new MediaStream(combinedTracks);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    mediaRecorder = new MediaRecorder(finalStream, { mimeType, videoBitsPerSecond: 6_000_000 });
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `glitch-sort-${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
    };

    mediaRecorder.start(200);
    isRecording = true;
    recordBtn.classList.add('recording');
    recordBtn.textContent = '⏹ Detener y Guardar';
    recIndicator.classList.remove('hidden');
    recStartTime = Date.now();
    recTimer.textContent = '00:00';

    if (video.paused) {
      video.play();
      playPauseBtn.textContent = '⏸';
    }

    recInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - recStartTime) / 1000);
      recTimer.textContent = formatTime(elapsed);
    }, 500);
  }

  function stopRecording() {
    if (!isRecording || !mediaRecorder) return;
    mediaRecorder.stop();
    isRecording = false;
    recordBtn.classList.remove('recording');
    recordBtn.textContent = '⏺ Grabar Resultado';
    recIndicator.classList.add('hidden');
    clearInterval(recInterval);
  }

  // Init
  bindControls();
  applyPreset('melting');
})();
