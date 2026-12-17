// Animated canvas previews for the garage and map cards.
// They reuse the exact same code-drawn vehicle art as gameplay.
import { useEffect, useRef } from 'react';
import { drawVehicle } from '../game/draw';
import { Terrain } from '../game/terrain';
import type { MapDef, VehicleDef } from '../game/types';

/** Garage turntable: vehicle idling with suspension bounce + spinning wheels. */
export function VehiclePreview({ vehicle, color, big = false }: { vehicle: VehicleDef; color: string; big?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    const start = performance.now();
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const t = (now - start) / 1000;
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      // Thick ground slab + bold road band the wheels rest on (v2 look).
      const scale0 = big ? 62 : 44;
      const groundY = H * 0.82;
      const surfaceY = groundY + vehicle.wheelR * scale0;
      const slab = ctx.createLinearGradient(0, surfaceY, 0, H);
      slab.addColorStop(0, '#3f7d4a');
      slab.addColorStop(0.35, '#5d4630');
      slab.addColorStop(1, '#33271c');
      ctx.fillStyle = slab;
      ctx.beginPath();
      ctx.moveTo(0, H);
      ctx.lineTo(0, surfaceY + 6);
      ctx.quadraticCurveTo(W / 2, surfaceY - 8, W, surfaceY + 6);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8a6844';
      ctx.lineWidth = 13;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(W * 0.04, surfaceY + 5);
      ctx.quadraticCurveTo(W / 2, surfaceY - 3, W * 0.96, surfaceY + 5);
      ctx.stroke();
      ctx.strokeStyle = '#c9a06b';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(W * 0.04, surfaceY - 1);
      ctx.quadraticCurveTo(W / 2, surfaceY - 9, W * 0.96, surfaceY - 1);
      ctx.stroke();
      // Grass blades along the slab edge
      ctx.strokeStyle = '#3fae5a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let gx = 8; gx < W - 8; gx += 9) {
        const gy = surfaceY - 2 + Math.sin(gx * 0.05) * 2;
        const sway = Math.sin(t * 2.4 + gx * 0.4) * 2.4;
        ctx.moveTo(gx, gy + 3);
        ctx.quadraticCurveTo(gx + sway, gy - 6, gx + sway * 1.6, gy - 11);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(W / 2, surfaceY + 7, W * 0.32, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      const scale = big ? 62 : 44;
      const bounce = Math.sin(t * 3.2) * 3.2;
      ctx.save();
      ctx.translate(W / 2, groundY + bounce);
      ctx.rotate(Math.sin(t * 3.2 + 0.6) * 0.012);
      ctx.scale(scale, scale);
      drawVehicle(ctx, vehicle, color, {
        wheelAngle: t * 1.4,
        suspFront: 0.45 + Math.sin(t * 3.2) * 0.22,
        suspRear: 0.45 + Math.sin(t * 3.2 + 0.9) * 0.22,
        lean: Math.sin(t * 1.8) * 0.05,
        nitro: vehicle.id === 'rocket' && Math.sin(t * 0.9) > 0.55,
        time: t,
      });
      ctx.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [vehicle, color, big]);

  return (
    <canvas
      ref={ref}
      width={big ? 460 : 300}
      height={big ? 250 : 170}
      className={big ? 'vehicle-preview big' : 'vehicle-preview'}
      aria-label={vehicle.nameEn}
    />
  );
}

/** Mini landscape thumbnail for a map card, from its real terrain function. */
export function MapPreview({ map }: { map: MapDef }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    const pal = map.palette;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(0.6, pal.skyMid);
    sky.addColorStop(1, pal.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // sun / moon
    ctx.fillStyle = pal.sun;
    ctx.beginPath();
    ctx.arc(W * 0.8, H * 0.26, 17, 0, Math.PI * 2);
    ctx.fill();
    // far ridge
    ctx.fillStyle = pal.far;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) {
      ctx.lineTo(x, H * 0.58 - Math.abs(Math.sin(x * 0.02 + map.seed)) * H * 0.2);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    // real terrain silhouette
    const terrain = new Terrain(map.seed, map.roughness);
    const grad = ctx.createLinearGradient(0, H * 0.4, 0, H);
    grad.addColorStop(0, pal.ground);
    grad.addColorStop(1, pal.groundDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      const wx = 60 + (x / W) * 130;
      const y = H * 0.72 - terrain.height(wx) * 3.1;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    // Strata band under the surface
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const wx = 60 + (x / W) * 130;
      const y = H * 0.72 - terrain.height(wx) * 3.1 + 16;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.lineTo(0, H);
    ctx.closePath(); ctx.fill();
    // Bold road band on the surface
    ctx.strokeStyle = map.id === 'city' ? '#313a52' : pal.groundDark;
    ctx.lineWidth = 9;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const wx = 60 + (x / W) * 130;
      const y = H * 0.72 - terrain.height(wx) * 3.1 + 4;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = pal.groundLine;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const wx = 60 + (x / W) * 130;
      const y = H * 0.72 - terrain.height(wx) * 3.1;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    if (['hills', 'village', 'rainforest'].includes(map.id)) {
      ctx.strokeStyle = '#3fae5a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let x = 4; x < W; x += 7) {
        const wx = 60 + (x / W) * 130;
        const y = H * 0.72 - terrain.height(wx) * 3.1;
        ctx.moveTo(x, y + 2);
        ctx.quadraticCurveTo(x + 2, y - 5, x + 4, y - 9);
      }
      ctx.stroke();
    }
    if (map.id === 'city') {
      ctx.fillStyle = 'rgba(255,220,140,0.9)';
      for (let i = 0; i < 26; i++) {
        const bx = (i * 53) % W;
        const by = 18 + ((i * 37) % 60);
        ctx.fillRect(bx, by, 4, 5);
      }
    }
  }, [map]);

  return <canvas ref={ref} width={340} height={170} className="map-preview" aria-label={map.nameEn} />;
}
