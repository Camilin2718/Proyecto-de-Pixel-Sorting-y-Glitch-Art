# GLITCH // SORT — Estudio Visual de Video

Aplicación web local para aplicar **Pixel Sorting** y **Glitch Art** en tiempo real sobre tus propios videos directamente desde el navegador, sin subir archivos a ningún servidor.

## Características

- **Carga local de video:** Arrastra y suelta cualquier archivo de video (`mp4`, `webm`, `mov`, etc.) o selecciónalo desde tu equipo.
- **Pixel Sorting en tiempo real:**
  - Dirección vertical u horizontal.
  - Ordenamiento por brillo, tono (*hue*), saturación, canal rojo o canal azul.
  - Control de umbrales mínimo/máximo, mezcla (*opacidad*) e inversión de orden.
- **Efectos de Glitch Art:**
  - Aberración cromática (*RGB Split*).
  - Desplazamiento de líneas (*Slice Shift*) y bloques (*Block Glitch*).
  - *Scanlines* estilo CRT, posterización de color y ruido/grano.
- **Presets rápidos:** Original, Melting Light, Cyberpunk, VHS Decay, Neon Acid y Mono Sort.
- **Exportación:**
  - Captura de cuadro actual en **PNG**.
  - Grabación del resultado en tiempo real en formato **WebM**.

## Uso

1. Clona o descarga este repositorio.
2. Abre `index.html` en tu navegador (Chrome o Edge recomendados).
3. Carga un video y ajusta los parámetros en vivo.

## Tecnologías

- HTML5 Canvas 2D + Typed Arrays (`Uint32Array`, `Uint8ClampedArray`)
- JavaScript Vanilla (ordenamiento *Counting Sort* $O(n)$ por segmento para mantener fluidez)
- CSS3
