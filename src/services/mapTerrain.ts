import * as THREE from 'three';
import type { BasemapType } from '../types/airspace';

let cachedVfrCycle: string | null = null;
const FALLBACK_VFR_CYCLE = '20261224';

async function getVfrMapCycle(): Promise<string> {
  if (cachedVfrCycle) return cachedVfrCycle;
  try {
    const res = await fetch('/vfrmap/js/map.js?8', {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const text = await res.text();
      const match = text.match(/var\s+f='(\d{8})'/);
      if (match?.[1]) {
        cachedVfrCycle = match[1];
        return cachedVfrCycle;
      }
    }
  } catch {
    // Fall back to known cycle
  }
  cachedVfrCycle = FALLBACK_VFR_CYCLE;
  return cachedVfrCycle;
}

function lonLatToTile(lon: number, lat: number, zoom: number) {
  const n = 2 ** zoom;
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

function tileToLonLat(x: number, y: number, zoom: number) {
  const n = 2 ** zoom;
  const lon = (x / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  const lat = (latRad * 180) / Math.PI;
  return { lon, lat };
}

export interface GroundMapResult {
  texture: THREE.CanvasTexture;
  bounds: {
    minLon: number;
    maxLon: number;
    minLat: number;
    maxLat: number;
  };
  elevationGrid: Float32Array | null;
  gridSize: number;
}

function drawFallbackGrid(ctx: CanvasRenderingContext2D, size: number) {
  ctx.fillStyle = '#090f1a';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  const step = size / 16;
  for (let i = 0; i <= 16; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function buildTileUrl(
  basemap: BasemapType,
  zoom: number,
  tx: number,
  ty: number,
  vfrCycle: string
): string {
  if (basemap === 'vfrmap') {
    const tmsY = (1 << zoom) - 1 - ty;
    return `/vfrmap/${vfrCycle}/tiles/vfrc/${zoom}/${tmsY}/${tx}.jpg`;
  }
  if (basemap === 'osm') {
    return `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`;
  }
  return `https://basemaps.cartocdn.com/dark_all/${zoom}/${tx}/${ty}.png`;
}

export async function loadGroundMapAndTerrain(
  centerLat: number,
  centerLon: number,
  loadTiles: boolean,
  basemap: BasemapType,
  loadTerrain: boolean
): Promise<GroundMapResult> {
  const zoom = 9;
  const gridTiles = 3;
  const tileSize = 256;
  const canvasSize = gridTiles * tileSize;

  const centerTile = lonLatToTile(centerLon, centerLat, zoom);
  const startTx = Math.floor(centerTile.x) - 1;
  const startTy = Math.floor(centerTile.y) - 1;

  const nw = tileToLonLat(startTx, startTy, zoom);
  const se = tileToLonLat(startTx + gridTiles, startTy + gridTiles, zoom);

  const canvas = document.createElement('canvas');
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const ctx = canvas.getContext('2d')!;
  drawFallbackGrid(ctx, canvasSize);

  if (loadTiles) {
    const vfrCycle = basemap === 'vfrmap' ? await getVfrMapCycle() : FALLBACK_VFR_CYCLE;
    const tilePromises: Promise<void>[] = [];
    for (let dx = 0; dx < gridTiles; dx++) {
      for (let dy = 0; dy < gridTiles; dy++) {
        const tx = startTx + dx;
        const ty = startTy + dy;
        const url = buildTileUrl(basemap, zoom, tx, ty, vfrCycle);
        tilePromises.push(
          loadImage(url).then((img) => {
            if (img) {
              ctx.drawImage(img, dx * tileSize, dy * tileSize, tileSize, tileSize);
            }
          })
        );
      }
    }
    await Promise.all(tilePromises);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  let elevationGrid: Float32Array | null = null;
  const gridSize = 48;

  if (loadTerrain) {
    try {
      const terrCanvas = document.createElement('canvas');
      terrCanvas.width = canvasSize;
      terrCanvas.height = canvasSize;
      const tCtx = terrCanvas.getContext('2d')!;
      let anyLoaded = false;

      const terrPromises: Promise<void>[] = [];
      for (let dx = 0; dx < gridTiles; dx++) {
        for (let dy = 0; dy < gridTiles; dy++) {
          const tx = startTx + dx;
          const ty = startTy + dy;
          const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${tx}/${ty}.png`;
          terrPromises.push(
            loadImage(url).then((img) => {
              if (img) {
                anyLoaded = true;
                tCtx.drawImage(img, dx * tileSize, dy * tileSize, tileSize, tileSize);
              }
            })
          );
        }
      }
      await Promise.all(terrPromises);

      if (anyLoaded) {
        const imgData = tCtx.getImageData(0, 0, canvasSize, canvasSize).data;
        elevationGrid = new Float32Array(gridSize * gridSize);
        for (let gy = 0; gy < gridSize; gy++) {
          for (let gx = 0; gx < gridSize; gx++) {
            const px = Math.min(
              canvasSize - 1,
              Math.floor((gx / (gridSize - 1)) * (canvasSize - 1))
            );
            const py = Math.min(
              canvasSize - 1,
              Math.floor((gy / (gridSize - 1)) * (canvasSize - 1))
            );
            const idx = (py * canvasSize + px) * 4;
            const r = imgData[idx];
            const g = imgData[idx + 1];
            const b = imgData[idx + 2];
            const meters = r * 256 + g + b / 256 - 32768;
            const feet = Math.max(0, meters * 3.28084);
            elevationGrid[gy * gridSize + gx] = feet;
          }
        }
      }
    } catch {
      elevationGrid = null;
    }
  }

  return {
    texture,
    bounds: {
      minLon: nw.lon,
      maxLon: se.lon,
      minLat: se.lat,
      maxLat: nw.lat,
    },
    elevationGrid,
    gridSize,
  };
}
