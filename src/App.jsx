import { useCallback, useEffect, useRef, useState } from 'react';
import { COLOR_PALETTES, PRESETS, createLayer } from './constants/presets';
import { PixelProcessor } from './utils/pixelProcessor';

const LAYER_TYPE_LABELS = {
  pixelSort: 'SORT',
  colorPalette: 'COLOR',
  bwThreshold: 'B&N',
  glitch: 'GLITCH',
};

function formatTime(sec) {
  if (!Number.isFinite(sec)) return '00:00';
  const m = Math.floor(sec / 60).toString().padStart(2, '0');
  const s = Math.floor(sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export default function App() {
  const [scale, setScale] = useState(65);
  const [layers, setLayers] = useState(() => PRESETS.melting.buildLayers());
  const [selectedLayerId, setSelectedLayerId] = useState(null);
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
  const layersRef = useRef(layers);
  const scaleRef = useRef(scale);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const videoUrlRef = useRef(null);

  layersRef.current = layers;
  scaleRef.current = scale;

  // Ensure valid selected layer when list changes
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || layers[0] || null;

  if (!processorRef.current || typeof processorRef.current.applyColorLut !== 'function') {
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

    const factor = scaleRef.current / 100;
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
      processorRef.current.process(imgData, layersRef.current);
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

  // Re-render current frame whenever layers or scale change
  useEffect(() => {
    if (videoLoaded) {
      renderFrame();
    }
  }, [layers, scale, videoLoaded, renderFrame]);

  useEffect(() => {
    if (!isRecording) return undefined;
    const id = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    };
  }, []);

  // ---------- Layer Actions (Krita-style) ----------
  const handleAddLayer = (type) => {
    setActivePreset(null);
    const newLayer = createLayer(type);
    setLayers((prev) => [newLayer, ...prev]);
    setSelectedLayerId(newLayer.id);
  };

  const toggleLayerVisibility = (id) => {
    setActivePreset(null);
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l))
    );
  };

  const toggleLayerLock = (id) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l))
    );
  };

  const moveLayer = (id, dir) => {
    setActivePreset(null);
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      if (idx === -1 || prev[idx].locked) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const deleteLayer = (id) => {
    setActivePreset(null);
    setLayers((prev) => {
      const target = prev.find((l) => l.id === id);
      if (!target || target.locked) return prev;
      return prev.filter((l) => l.id !== id);
    });
  };

  const updateSelectedLayerField = (field, value) => {
    if (!selectedLayer || selectedLayer.locked) return;
    setActivePreset(null);
    setLayers((prev) =>
      prev.map((l) => (l.id === selectedLayer.id ? { ...l, [field]: value } : l))
    );
  };

  const updateSelectedLayerParam = (key, value) => {
    if (!selectedLayer || selectedLayer.locked) return;
    setActivePreset(null);
    setLayers((prev) =>
      prev.map((l) =>
        l.id === selectedLayer.id
          ? { ...l, params: { ...l.params, [key]: value } }
          : l
      )
    );
  };

  const handleSelectPreset = (key) => {
    const preset = PRESETS[key];
    if (!preset) return;
    setActivePreset(key);
    const nextLayers = preset.buildLayers();
    setLayers(nextLayers);
    setSelectedLayerId(nextLayers[0]?.id || null);
  };

  const handleScaleChange = (nextScale) => {
    setScale(nextScale);
    scaleRef.current = nextScale;
    setTimeout(() => {
      syncCanvasSize();
      if (videoRef.current?.paused) renderFrame();
    }, 0);
  };

  // ---------- Video Transport & Export ----------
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
          <span className="badge">CAPAS STUDIO</span>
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

            {!videoLoaded && (
              <div className="empty-state">
                <div className="empty-icon">🎞️</div>
                <h2>Arrastra tu video aquí</h2>
                <p>
                  O haz clic en <strong>Cargar Video</strong> arriba. Combina capas de efectos como en
                  Krita en tiempo real.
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

            {errorMsg && (
              <div className="rec-indicator" style={{ top: 'auto', bottom: 14 }}>
                ⚠️ {errorMsg}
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
          {/* Presets */}
          <div className="panel-section">
            <div className="section-header">
              <h3>Presets de Capas</h3>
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

          {/* Krita-Style Layers Stack */}
          <div className="panel-section">
            <div className="section-header">
              <h3>Capas ({layers.length})</h3>
              <span className="hint">Arriba = final</span>
            </div>

            <div className="add-layer-bar">
              <button type="button" className="add-btn" onClick={() => handleAddLayer('pixelSort')}>
                + Sort
              </button>
              <button type="button" className="add-btn" onClick={() => handleAddLayer('colorPalette')}>
                + Color
              </button>
              <button type="button" className="add-btn" onClick={() => handleAddLayer('bwThreshold')}>
                + B&N
              </button>
              <button type="button" className="add-btn" onClick={() => handleAddLayer('glitch')}>
                + Glitch
              </button>
            </div>

            {layers.length === 0 ? (
              <p className="hint" style={{ textAlign: 'center', padding: '10px 0' }}>
                Sin capas activas (video original). Añade una capa arriba.
              </p>
            ) : (
              <div className="layers-list">
                {layers.map((layer, index) => {
                  const isSelected = selectedLayer?.id === layer.id;
                  return (
                    <div
                      key={layer.id}
                      className={`layer-row ${isSelected ? 'selected' : ''} ${
                        !layer.visible ? 'muted-layer' : ''
                      }`}
                      onClick={() => setSelectedLayerId(layer.id)}
                    >
                      <button
                        type="button"
                        className={`layer-icon-btn ${layer.visible ? 'on' : ''}`}
                        title={layer.visible ? 'Ocultar capa' : 'Mostrar capa'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleLayerVisibility(layer.id);
                        }}
                      >
                        {layer.visible ? '👁' : '🚫'}
                      </button>

                      <button
                        type="button"
                        className={`layer-icon-btn ${layer.locked ? 'locked' : ''}`}
                        title={layer.locked ? 'Desbloquear capa' : 'Bloquear capa'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleLayerLock(layer.id);
                        }}
                      >
                        {layer.locked ? '🔒' : '🔓'}
                      </button>

                      <div className="layer-info">
                        <span className="layer-name">{layer.name}</span>
                        <span className="layer-meta">
                          {LAYER_TYPE_LABELS[layer.type]} · Op {layer.opacity}% · Pot {layer.power}%
                        </span>
                      </div>

                      <div className="layer-actions">
                        <button
                          type="button"
                          className="layer-icon-btn"
                          disabled={layer.locked || index === 0}
                          title="Subir capa"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveLayer(layer.id, -1);
                          }}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="layer-icon-btn"
                          disabled={layer.locked || index === layers.length - 1}
                          title="Bajar capa"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveLayer(layer.id, 1);
                          }}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="layer-icon-btn danger"
                          disabled={layer.locked}
                          title="Eliminar capa"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteLayer(layer.id);
                          }}
                        >
                          🗑
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Layer Inspector */}
          {selectedLayer && (
            <div className={`panel-section ${selectedLayer.locked ? 'locked-panel' : ''}`}>
              <div className="section-header">
                <h3>{selectedLayer.name}</h3>
                {selectedLayer.locked && <span className="lock-pill">🔒 Bloqueada</span>}
              </div>

              <div className="control-row">
                <label>
                  Transparencia / Opacidad <span>{selectedLayer.opacity}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  disabled={selectedLayer.locked}
                  value={selectedLayer.opacity}
                  onChange={(e) => updateSelectedLayerField('opacity', Number(e.target.value))}
                />
              </div>

              <div className="control-row">
                <label>
                  Potencia del Efecto <span>{selectedLayer.power}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  disabled={selectedLayer.locked}
                  value={selectedLayer.power}
                  onChange={(e) => updateSelectedLayerField('power', Number(e.target.value))}
                />
              </div>

              {/* Type-specific controls */}
              {selectedLayer.type === 'pixelSort' && (
                <>
                  <div className="control-row two-col">
                    <div>
                      <label>Dirección</label>
                      <select
                        disabled={selectedLayer.locked}
                        value={selectedLayer.params.sortDir}
                        onChange={(e) => updateSelectedLayerParam('sortDir', e.target.value)}
                      >
                        <option value="vertical">Vertical ↓</option>
                        <option value="horizontal">Horizontal →</option>
                      </select>
                    </div>
                    <div>
                      <label>Ordenar por</label>
                      <select
                        disabled={selectedLayer.locked}
                        value={selectedLayer.params.sortMode}
                        onChange={(e) => updateSelectedLayerParam('sortMode', e.target.value)}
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
                      Umbral Mínimo <span>{selectedLayer.params.threshLow}</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="255"
                      disabled={selectedLayer.locked}
                      value={selectedLayer.params.threshLow}
                      onChange={(e) => updateSelectedLayerParam('threshLow', Number(e.target.value))}
                    />
                  </div>

                  <div className="control-row">
                    <label>
                      Umbral Máximo <span>{selectedLayer.params.threshHigh}</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="255"
                      disabled={selectedLayer.locked}
                      value={selectedLayer.params.threshHigh}
                      onChange={(e) => updateSelectedLayerParam('threshHigh', Number(e.target.value))}
                    />
                  </div>

                  <div className="control-row checkbox-row">
                    <label htmlFor="layerSortReverse">Invertir orden</label>
                    <input
                      id="layerSortReverse"
                      type="checkbox"
                      disabled={selectedLayer.locked}
                      checked={selectedLayer.params.sortReverse}
                      onChange={(e) => updateSelectedLayerParam('sortReverse', e.target.checked)}
                    />
                  </div>
                </>
              )}

              {selectedLayer.type === 'colorPalette' && (
                <>
                  <div className="palettes-grid">
                    {Object.entries(COLOR_PALETTES).map(([key, palette]) => (
                      <button
                        key={key}
                        type="button"
                        disabled={selectedLayer.locked}
                        className={`palette-btn ${
                          selectedLayer.params.colorPalette === key ? 'active' : ''
                        }`}
                        onClick={() => updateSelectedLayerParam('colorPalette', key)}
                      >
                        <span className="palette-swatch" style={{ background: palette.swatch }} />
                        <span>{palette.label}</span>
                      </button>
                    ))}
                  </div>

                  {selectedLayer.params.colorPalette === 'custom' && (
                    <div className="control-row custom-color-row">
                      <label htmlFor="customColorPicker">Color personalizado</label>
                      <input
                        id="customColorPicker"
                        type="color"
                        className="color-picker"
                        disabled={selectedLayer.locked}
                        value={selectedLayer.params.customColor}
                        onChange={(e) => updateSelectedLayerParam('customColor', e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}

              {selectedLayer.type === 'bwThreshold' && (
                <div className="control-row">
                  <label>
                    Umbral B&N (Sin grises) <span>{selectedLayer.params.bwThreshold}</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="255"
                    disabled={selectedLayer.locked}
                    value={selectedLayer.params.bwThreshold}
                    onChange={(e) => updateSelectedLayerParam('bwThreshold', Number(e.target.value))}
                  />
                </div>
              )}

              {selectedLayer.type === 'glitch' && (
                <>
                  <div className="control-row">
                    <label>
                      RGB Split (Aberración) <span>{selectedLayer.params.rgbSplit} px</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="50"
                      disabled={selectedLayer.locked}
                      value={selectedLayer.params.rgbSplit}
                      onChange={(e) => updateSelectedLayerParam('rgbSplit', Number(e.target.value))}
                    />
                  </div>

                  <div className="control-row">
                    <label>
                      Desplazamiento de Líneas <span>{selectedLayer.params.sliceIntensity}%</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      disabled={selectedLayer.locked}
                      value={selectedLayer.params.sliceIntensity}
                      onChange={(e) =>
                        updateSelectedLayerParam('sliceIntensity', Number(e.target.value))
                      }
                    />
                  </div>

                  <div className="control-row">
                    <label>
                      Bloques Glitch <span>{selectedLayer.params.blockGlitch}%</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      disabled={selectedLayer.locked}
                      value={selectedLayer.params.blockGlitch}
                      onChange={(e) => updateSelectedLayerParam('blockGlitch', Number(e.target.value))}
                    />
                  </div>

                  <div className="control-row">
                    <label>
                      Scanlines CRT <span>{selectedLayer.params.scanlines}%</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      disabled={selectedLayer.locked}
                      value={selectedLayer.params.scanlines}
                      onChange={(e) => updateSelectedLayerParam('scanlines', Number(e.target.value))}
                    />
                  </div>

                  <div className="control-row">
                    <label>
                      Posterización (Color){' '}
                      <span>
                        {selectedLayer.params.posterize === 0
                          ? 'Off'
                          : `${selectedLayer.params.posterize} niv.`}
                      </span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="16"
                      disabled={selectedLayer.locked}
                      value={selectedLayer.params.posterize}
                      onChange={(e) => updateSelectedLayerParam('posterize', Number(e.target.value))}
                    />
                  </div>

                  <div className="control-row">
                    <label>
                      Ruido / Grano <span>{selectedLayer.params.noise}%</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      disabled={selectedLayer.locked}
                      value={selectedLayer.params.noise}
                      onChange={(e) => updateSelectedLayerParam('noise', Number(e.target.value))}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {/* Performance */}
          <div className="panel-section">
            <div className="section-header">
              <h3>Rendimiento</h3>
            </div>
            <div className="control-row">
              <label>
                Escala de Proceso <span>{scale}%</span>
              </label>
              <input
                type="range"
                min="25"
                max="100"
                step="5"
                value={scale}
                onChange={(e) => handleScaleChange(Number(e.target.value))}
              />
            </div>
            <p className="hint">Bajar la escala acelera múltiples capas en videos HD/4K.</p>
          </div>
        </aside>
      </main>
    </div>
  );
}
