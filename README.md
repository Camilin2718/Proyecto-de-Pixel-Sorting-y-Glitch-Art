# GLITCH // SORT — Estudio Visual de Video

Aplicación web en **React + Vite + pnpm** para aplicar **Pixel Sorting** y **Glitch Art** en tiempo real sobre tus propios videos directamente desde el navegador, sin subir archivos a ningún servidor.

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

## Instalación y Uso

```bash
pnpm install
pnpm dev
```

Para generar el build de producción:

```bash
pnpm build
```

## Tecnologías

- React 19 + Vite
- HTML5 Canvas 2D + Typed Arrays (`Uint32Array`, `Uint8ClampedArray`)
- Ordenamiento *Counting Sort* $O(n)$ por segmento para mantener fluidez en tiempo real
