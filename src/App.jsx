import { useCallback, useEffect, useRef, useState } from 'react';
import { COLOR_PALETTES, DEFAULT_PARAMS, PRESETS } from './constants/presets';
import { PixelProcessor } from './utils/pixelProcessor';

function formatTime(sec) {
  if (!Number.isFinite(sec)) return '00:00';
  const m = Math.floor(sec / 60).toString().padStart(2, '0');
  const s = Math.floor(sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export default function App() {
  const [params, setParams] = useState(DEFAULT_PARAMS);
  const [activePreset, setActivePreset] = useState('melting');
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [fps, setFps] = useState('--');
  const [isDragOver, setIsDragOver] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const offCanvasRef = useRef(null);
  const processorRef = useRef(null);
  const paramsRef = useRef(params);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const videoUrlRef = useRef(null);

  paramsRef.current = params;

  if (!processorRef.current || typeof processorRef.current.applyColorPalette !== 'function') {
    processorRef.current = new PixelProcessor();
  }
  if (!offCanvasRef.current && typeof document !== 'undefined') {
    offCanvasRef.current = document.createElement('canvas');
  }

  const syncCanvasSize = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const offCanvas = offCanvasRef.current;
    if (!video || !canvas || !offCanvas || !video.videoWidth || !video.videoHeight) return;

    const factor = paramsRef.current.scale / 100;
    const w = Math.max(160, Math.round(video.videoWidth * factor));
    const h = Math.max(90, Math.round(video.videoHeight * factor));

    canvas.width = w;
    canvas.height = h;
    offCanvas.width = w;
    offCanvas.height = h;
  }, []);

  const renderFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const offCanvas = offCanvasRef.current;
    if (!video || !canvas || !offCanvas || canvas.width === 0 || canvas.height === 0) return;

    const offCtx = offCanvas.getContext('2d', { willReadFrequently: true });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!offCtx || !ctx) return;

    try {
      offCtx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imgData = offCtx.getImageData(0, 0, canvas.width, canvas.height);
      processorRef.current.process(imgData, paramsRef.current);
      ctx.putImageData(imgData, 0, 0);
      setErrorMsg((prev) => (prev ? '' : prev));
    } catch (err) {
      setErrorMsg(err?.message || 'Error al procesar el frame de video');
    }
  }, []);

  // Animation loop
  useEffect(() => {
    if (!videoLoaded) return undefined;

    let rafId = 0;
    let frameCount = 0;
    let lastFpsTime = performance.now();

    const tick = (now) => {
      const video = videoRef.current;
      if (video && !video.paused && !video.ended) {
        renderFrame();
      }

      frameCount++;
      if (now - lastFpsTime >= 500) {
        setFps(Math.round((frameCount * 1000) / (now - lastFpsTime)));
        frameCount = 0;
        lastFpsTime = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [videoLoaded, renderFrame]);

  // Re-render current frame whenever parameters change
  useEffect(() => {
    if (videoLoaded) {
      renderFrame();
    }
  }, [params, videoLoaded, renderFrame]);

  // Recording timer
  useEffect(() => {
    if (!isRecording) return undefined;
    const id = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [isRecording]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    };
  }, []);

  const updateParam = (key, value) => {
    setActivePreset(null);
    setParams((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'colorPalette' && value === 'bw') {
        next.colorIntensity = 100;
      }
      paramsRef.current = next;
      return next;
    });
    if (key === 'scale') {
      setTimeout(() => {
        syncCanvasSize();
        if (videoRef.current?.paused) renderFrame();
      }, 0);
    }
  };

  const handleSelectPreset = (key) => {
    const preset = PRESETS[key];
    if (!preset) return;
    setActivePreset(key);
    setParams((prev) => ({ ...prev, ...preset.params }));
  };

  const loadVideoFile = (file) => {
    if (!file || !file.type.startsWith('video/')) return;
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);

    const url = URL.createObjectURL(file);
    videoUrlRef.current = url;
    const video = videoRef.current;
    video.src = url;
    video.load();
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    setVideoLoaded(true);
    setDuration(video.duration || 0);
    syncCanvasSize();
    video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
  };

  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!videoLoaded || !video) return;
    if (video.paused) {
      video.play().then(() => setIsPlaying(true));
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleSeek = (e) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    const nextTime = (Number(e.target.value) / 100) * duration;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    if (video.paused) renderFrame();
  };

  const handleSnapshot = () => {
    const canvas = canvasRef.current;
    if (!videoLoaded || !canvas) return;
    renderFrame();
    const link = document.createElement('a');
    link.download = `glitch-sort-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const toggleRecording = () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!videoLoaded || !canvas || !video) return;

    recordedChunksRef.current = [];
    const canvasStream = canvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];

    try {
      const vStream = video.captureStream
        ? video.captureStream()
        : video.mozCaptureStream
          ? video.mozCaptureStream()
          : null;
      if (vStream) {
        vStream.getAudioTracks().forEach((t) => tracks.push(t));
      }
    } catch {
      // Fallback to video-only if audio capture is unavailable
    }

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    const recorder = new MediaRecorder(new MediaStream(tracks), {
      mimeType,
      videoBitsPerSecond: 6_000_000,
    });

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunksRef.current.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `glitch-sort-${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
    };

    mediaRecorderRef.current = recorder;
    recorder.start(200);
    setRecSeconds(0);
    setIsRecording(true);

    if (video.paused) {
      video.play().then(() => setIsPlaying(true));
    }
  };

  const seekPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" />
          <h1>
            GLITCH <span className="slash">//</span> SORT
          </h1>
          <span className="badge">REACT + PNPM</span>
        </div>

        <div className="topbar-actions">
          <label className="btn btn-secondary" htmlFor="videoInput">
            <span>📁 Cargar Video</span>
          </label>
          <input
            id="videoInput"
            type="file"
            accept="video/*"
            hidden
            onChange={(e) => e.target.files?.[0] && loadVideoFile(e.target.files[0])}
          />
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!videoLoaded}
            onClick={handleSnapshot}
            title="Guardar frame actual como PNG"
          >
            📷 Capturar PNG
          </button>
          <button
            type="button"
            className={`btn btn-primary ${isRecording ? 'recording' : ''}`}
            disabled={!videoLoaded}
            onClick={toggleRecording}
          >
            {isRecording ? '⏹ Detener y Guardar' : '⏺ Grabar Resultado'}
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="viewport-area">
          <div
            className={`canvas-wrapper ${isDragOver ? 'dragover' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              if (e.dataTransfer.files?.[0]) loadVideoFile(e.dataTransfer.files[0]);
            }}
          >
            <canvas ref={canvasRef} className="output-canvas" />
            <video
              ref={videoRef}
              playsInline
              loop
              crossOrigin="anonymous"
              style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
              onLoadedMetadata={handleLoadedMetadata}
              onLoadedData={renderFrame}
              onSeeked={renderFrame}
              onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
            />

            {errorMsg && (
              <div className="rec-indicator" style={{ top: 'auto', bottom: 14 }}>
                ⚠️ {errorMsg}
              </div>
            )}

            {!videoLoaded && (
              <div className="empty-state">
                <div className="empty-icon">🎞️</div>
                <h2>Arrastra tu video aquí</h2>
                <p>
                  O haz clic en <strong>Cargar Video</strong> arriba. Todo se procesa localmente en
                  tu navegador.
                </p>
                <label className="btn btn-primary" htmlFor="videoInput">
                  Seleccionar archivo de video
                </label>
              </div>
            )}

            {isRecording && (
              <div className="rec-indicator">
                <span className="rec-dot" /> GRABANDO {formatTime(recSeconds)}
              </div>
            )}
          </div>

          <div className="transport-bar">
            <button
              type="button"
              className="icon-btn"
              disabled={!videoLoaded}
              onClick={togglePlayPause}
              title="Reproducir / Pausar"
            >
              {isPlaying ? '⏸' : '▶'}
            </button>
            <input
              type="range"
              className="seek-bar"
              min="0"
              max="100"
              step="0.1"
              value={seekPercent}
              disabled={!videoLoaded}
              onChange={handleSeek}
            />
            <span className="time-display">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
            <button
              type="button"
              className="icon-btn"
              disabled={!videoLoaded}
              onClick={toggleMute}
              title="Silenciar / Activar audio"
            >
              {isMuted ? '🔇' : '🔊'}
            </button>
            <div className="fps-badge">{fps} FPS</div>
          </div>
        </section>

        <aside className="controls-panel">
          <div className="panel-section">
            <div className="section-header">
              <h3>Presets Rápidos</h3>
              <button
                type="button"
                className="link-btn"
                onClick={() => handleSelectPreset('melting')}
              >
                Reiniciar
              </button>
            </div>
            <div className="presets-grid">
              {Object.entries(PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  className={`preset-btn ${activePreset === key ? 'active' : ''}`}
                  onClick={() => handleSelectPreset(key)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel-section">
            <div className="section-header">
              <h3>Paleta de Color</h3>
            </div>
            <div className="palettes-grid">
              {Object.entries(COLOR_PALETTES).map(([key, palette]) => (
                <button
                  key={key}
                  type="button"
                  className={`palette-btn ${params.colorPalette === key ? 'active' : ''}`}
                  onClick={() => updateParam('colorPalette', key)}
                >
                  <span className="palette-swatch" style={{ background: palette.swatch }} />
                  <span>{palette.label}</span>
                </button>
              ))}
            </div>

            {params.colorPalette === 'bw' && (
              <div className="control-row">
                <label>
                  Umbral B&N <span>{params.bwThreshold}</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="255"
                  value={params.bwThreshold}
                  onChange={(e) => updateParam('bwThreshold', Number(e.target.value))}
                />
              </div>
            )}

            {params.colorPalette === 'custom' && (
              <div className="control-row custom-color-row">
                <label htmlFor="customColorPicker">Color personalizado</label>
                <input
                  id="customColorPicker"
                  type="color"
                  className="color-picker"
                  value={params.customColor}
                  onChange={(e) => updateParam('customColor', e.target.value)}
                />
              </div>
            )}

            {params.colorPalette !== 'none' && (
              <div className="control-row">
                <label>
                  Intensidad de Color <span>{params.colorIntensity}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={params.colorIntensity}
                  onChange={(e) => updateParam('colorIntensity', Number(e.target.value))}
                />
              </div>
            )}
          </div>

          <div className="panel-section">
            <div className="section-header">
              <h3>Rendimiento</h3>
            </div>
            <div className="control-row">
              <label>
                Escala de Proceso <span>{params.scale}%</span>
              </label>
              <input
                type="range"
                min="25"
                max="100"
                step="5"
                value={params.scale}
                onChange={(e) => updateParam('scale', Number(e.target.value))}
              />
            </div>
            <p className="hint">Bajar la escala acelera el Pixel Sorting en videos HD/4K.</p>
          </div>

          <div className="panel-section">
            <div className="section-header">
              <h3>Pixel Sorting</h3>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={params.sortEnabled}
                  onChange={(e) => updateParam('sortEnabled', e.target.checked)}
                />
                <span className="slider" />
              </label>
            </div>

            <div className="control-row two-col">
              <div>
                <label>Dirección</label>
                <select
                  value={params.sortDir}
                  onChange={(e) => updateParam('sortDir', e.target.value)}
                >
                  <option value="vertical">Vertical ↓</option>
                  <option value="horizontal">Horizontal →</option>
                </select>
              </div>
              <div>
                <label>Ordenar por</label>
                <select
                  value={params.sortMode}
                  onChange={(e) => updateParam('sortMode', e.target.value)}
                >
                  <option value="brightness">Brillo</option>
                  <option value="hue">Tono (Hue)</option>
                  <option value="saturation">Saturación</option>
                  <option value="red">Canal Rojo</option>
                  <option value="blue">Canal Azul</option>
                </select>
              </div>
            </div>

            <div className="control-row">
              <label>
                Umbral Mínimo <span>{params.threshLow}</span>
              </label>
              <input
                type="range"
                min="0"
                max="255"
                value={params.threshLow}
                onChange={(e) => updateParam('threshLow', Number(e.target.value))}
              />
            </div>

            <div className="control-row">
              <label>
                Umbral Máximo <span>{params.threshHigh}</span>
              </label>
              <input
                type="range"
                min="0"
                max="255"
                value={params.threshHigh}
                onChange={(e) => updateParam('threshHigh', Number(e.target.value))}
              />
            </div>

            <div className="control-row">
              <label>
                Mezcla (Opacidad) <span>{params.sortMix}%</span>
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={params.sortMix}
                onChange={(e) => updateParam('sortMix', Number(e.target.value))}
              />
            </div>

            <div className="control-row checkbox-row">
              <label htmlFor="sortReverse">Invertir orden</label>
              <input
                id="sortReverse"
                type="checkbox"
                checked={params.sortReverse}
                onChange={(e) => updateParam('sortReverse', e.target.checked)}
              />
            </div>
          </div>

          <div className="panel-section">
            <div className="section-header">
              <h3>Glitch Art</h3>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={params.glitchEnabled}
                  onChange={(e) => updateParam('glitchEnabled', e.target.checked)}
                />
                <span className="slider" />
              </label>
            </div>

            <div className="control-row">
              <label>
                RGB Split (Aberración) <span>{params.rgbSplit} px</span>
              </label>
              <input
                type="range"
                min="0"
                max="50"
                value={params.rgbSplit}
                onChange={(e) => updateParam('rgbSplit', Number(e.target.value))}
              />
            </div>

            <div className="control-row">
              <label>
                Desplazamiento de Líneas <span>{params.sliceIntensity}%</span>
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={params.sliceIntensity}
                onChange={(e) => updateParam('sliceIntensity', Number(e.target.value))}
              />
            </div>

            <div className="control-row">
              <label>
                Bloques Glitch <span>{params.blockGlitch}%</span>
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={params.blockGlitch}
                onChange={(e) => updateParam('blockGlitch', Number(e.target.value))}
              />
            </div>

            <div className="control-row">
              <label>
                Scanlines CRT <span>{params.scanlines}%</span>
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={params.scanlines}
                onChange={(e) => updateParam('scanlines', Number(e.target.value))}
              />
            </div>

            <div className="control-row">
              <label>
                Posterización (Color){' '}
                <span>{params.posterize === 0 ? 'Off' : `${params.posterize} niv.`}</span>
              </label>
              <input
                type="range"
                min="0"
                max="16"
                value={params.posterize}
                onChange={(e) => updateParam('posterize', Number(e.target.value))}
              />
            </div>

            <div className="control-row">
              <label>
                Ruido / Grano <span>{params.noise}%</span>
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={params.noise}
                onChange={(e) => updateParam('noise', Number(e.target.value))}
              />
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
