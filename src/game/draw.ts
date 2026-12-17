// Vector vehicle art, drawn entirely in code on Canvas.
// Local coordinate system: metres, +x = front of vehicle, +y = DOWN
// (screen-style), origin at the centre of the axle line. The caller sets
// the transform (position / rotation / zoom); this file only draws shapes.
// Wheel spin, suspension squash and driver lean are passed in so the art
// always matches the physics state — no fake sliding sprites.
import type { VehicleDef } from './types';

export interface DrawOpts {
  wheelAngle: number; // radians, from ground speed / wheel radius
  suspFront: number; // 0..1 compression
  suspRear: number;
  lean: number; // driver lean, radians
  nitro: boolean;
  time: number; // seconds, for flashing lights etc.
  hideWheels?: boolean; // engine draws wheels at exact physics contact points
  night?: boolean; // headlight beam on night maps
  carrying?: boolean; // delivery package strapped on the back
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

let hideWheelsFlag = false;

function wheel(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, chunky = false, squash = 0): void {
  if (hideWheelsFlag) return;
  ctx.save();
  ctx.translate(x, y);
  // Tyre squash: under load the contact patch flattens and bulges sideways.
  if (squash > 0.01) ctx.scale(1 + squash * 0.4, 1 - squash);
  // tyre with radial shading (lit from above)
  const tg = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.2, 0, 0, r);
  tg.addColorStop(0, '#3a3a46');
  tg.addColorStop(0.65, '#1d1d24');
  tg.addColorStop(1, '#101016');
  ctx.fillStyle = tg;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  // sidewall ring
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = r * 0.045;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2); ctx.stroke();
  // tread blocks
  ctx.fillStyle = '#2c2c36';
  const blocks = chunky ? 10 : 12;
  for (let i = 0; i < blocks; i++) {
    const a = angle + (i / blocks) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillRect(r * 0.78, -r * 0.11, r * 0.24, r * 0.22);
    ctx.restore();
  }
  // brake disc behind the rim
  ctx.fillStyle = '#9aa7b4';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.beginPath(); ctx.arc(r * 0.3, -r * 0.18, r * 0.13, 0, Math.PI * 2); ctx.fill();
  // rim + spokes
  const rg = ctx.createRadialGradient(-r * 0.18, -r * 0.2, r * 0.05, 0, 0, r * 0.55);
  rg.addColorStop(0, '#f4f8fb');
  rg.addColorStop(0.7, '#c3cedb');
  rg.addColorStop(1, '#8b98a5');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8b98a5';
  ctx.lineWidth = r * 0.13;
  for (let i = 0; i < 5; i++) {
    const a = angle + (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
    ctx.stroke();
  }
  ctx.fillStyle = '#54626f';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Draw one wheel at an exact world contact point (engine use). */
export function drawWheelDetailed(
  ctx: CanvasRenderingContext2D, x: number, y: number, r: number,
  angle: number, chunky: boolean, squash: number,
): void {
  const prev = hideWheelsFlag;
  hideWheelsFlag = false;
  wheel(ctx, x, y, r, angle, chunky, squash);
  hideWheelsFlag = prev;
}

function driver(ctx: CanvasRenderingContext2D, x: number, y: number, lean: number, helmet: string, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean);
  ctx.scale(scale, scale);
  // torso
  ctx.fillStyle = '#26436b';
  rr(ctx, -0.16, -0.42, 0.34, 0.46, 0.12); ctx.fill();
  // arm to steering wheel
  ctx.strokeStyle = '#26436b';
  ctx.lineWidth = 0.11;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0.08, -0.3); ctx.lineTo(0.38, -0.12); ctx.stroke();
  // head + helmet
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath(); ctx.arc(0.02, -0.62, 0.19, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = helmet;
  ctx.beginPath(); ctx.arc(0.02, -0.66, 0.21, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillRect(-0.19, -0.68, 0.42, 0.07);
  // eye
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(0.12, -0.6, 0.028, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawVehicle(
  ctx: CanvasRenderingContext2D,
  v: VehicleDef,
  color: string,
  o: DrawOpts,
): void {
  const wb = v.wheelBase;
  const fx = wb / 2;
  const rx = -wb / 2;
  const dark = shade(color, 0.72);
  const light = shade(color, 1.22);
  // Wheels are drawn EXACTLY at the physics axle points (fy = ry = 0) so the
  // tyre bottom always meets the road. Suspension movement is shown by the
  // caller shifting the BODY, never by floating the wheels off the ground.
  const fy = 0;
  const ry = 0;
  const rRear = v.wheelR * (v.rearWheelScale ?? 1);
  const rFront = v.wheelR * (v.frontWheelScale ?? 1);
  hideWheelsFlag = !!o.hideWheels;

  // Rocket flame behind everything
  if (o.nitro) {
    const flick = 0.85 + Math.sin(o.time * 47) * 0.25;
    const gx = rx - 0.55;
    const grad = ctx.createLinearGradient(gx, -0.45, gx - 1.7 * flick, -0.45);
    grad.addColorStop(0, 'rgba(255,240,180,0.95)');
    grad.addColorStop(0.35, 'rgba(255,150,50,0.9)');
    grad.addColorStop(1, 'rgba(255,60,30,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(gx, -0.68);
    ctx.lineTo(gx - 1.7 * flick, -0.45);
    ctx.lineTo(gx, -0.22);
    ctx.closePath(); ctx.fill();
  }

  // Headlight beam on night maps (drawn under the body, over the road).
  if (o.night) {
    const bx = fx + 0.55;
    const bg = ctx.createLinearGradient(bx, -0.45, bx + 5.2, -0.1);
    bg.addColorStop(0, 'rgba(255,240,180,0.42)');
    bg.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(bx, -0.58);
    ctx.lineTo(bx + 5.2, -0.95);
    ctx.lineTo(bx + 5.2, 0.55);
    ctx.lineTo(bx, -0.3);
    ctx.closePath(); ctx.fill();
  }
  // Delivery package strapped behind the cab.
  if (o.carrying) {
    ctx.save();
    ctx.translate(rx + 0.28, -1.06);
    ctx.rotate(Math.sin(o.time * 7) * 0.03);
    ctx.fillStyle = '#c98d4b';
    rr(ctx, -0.34, -0.34, 0.68, 0.68, 0.05); ctx.fill();
    ctx.fillStyle = '#a96f33';
    ctx.fillRect(-0.34, -0.06, 0.68, 0.12);
    ctx.fillRect(-0.06, -0.34, 0.12, 0.68);
    ctx.strokeStyle = 'rgba(90,55,20,0.8)';
    ctx.lineWidth = 0.035;
    rr(ctx, -0.34, -0.34, 0.68, 0.68, 0.05); ctx.stroke();
    ctx.restore();
  }

  switch (v.id) {
    case 'bike': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle);
      wheel(ctx, fx, fy, rFront, o.wheelAngle);
      ctx.strokeStyle = dark;
      ctx.lineWidth = 0.09; ctx.lineCap = 'round';
      ctx.beginPath(); // frame
      ctx.moveTo(rx, ry); ctx.lineTo(-0.15, -0.52); ctx.lineTo(0.42, -0.5); ctx.lineTo(fx, fy);
      ctx.moveTo(-0.15, -0.52); ctx.lineTo(0.05, -0.05); ctx.lineTo(rx, ry);
      ctx.stroke();
      ctx.fillStyle = color; // tank + fenders
      rr(ctx, -0.05, -0.68, 0.62, 0.24, 0.1); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 0.1;
      ctx.beginPath(); ctx.arc(fx, fy, rFront + 0.07, Math.PI * 1.15, Math.PI * 1.75); ctx.stroke();
      ctx.beginPath(); ctx.arc(rx, ry, rRear + 0.07, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
      // rider: legs + leaning torso + helmet
      ctx.strokeStyle = '#2d3436'; ctx.lineWidth = 0.13;
      ctx.beginPath(); ctx.moveTo(-0.28, -0.78); ctx.lineTo(0.02, -0.42); ctx.lineTo(0.14, -0.08); ctx.stroke();
      ctx.save();
      ctx.translate(-0.3, -0.8);
      ctx.rotate(0.5 + o.lean);
      ctx.fillStyle = color;
      rr(ctx, -0.15, -0.55, 0.32, 0.58, 0.13); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 0.11;
      ctx.beginPath(); ctx.moveTo(0.1, -0.42); ctx.lineTo(0.55, -0.05); ctx.stroke();
      ctx.fillStyle = '#f2c49b';
      ctx.beginPath(); ctx.arc(0.08, -0.74, 0.19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#22242c';
      ctx.beginPath(); ctx.arc(0.08, -0.78, 0.21, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
      ctx.fillStyle = light;
      ctx.fillRect(0.1, -0.8, 0.24, 0.09); // visor
      ctx.restore();
      return;
    }
    case 'tractor': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle, true);
      wheel(ctx, fx, fy, rFront, o.wheelAngle);
      ctx.fillStyle = color;
      rr(ctx, -0.75, -0.95, 1.95, 0.62, 0.14); ctx.fill(); // hood/body
      ctx.fillStyle = dark;
      rr(ctx, 0.72, -0.88, 0.42, 0.5, 0.08); ctx.fill(); // grille
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(1.12, -0.72, 0.09, 0, Math.PI * 2); ctx.fill(); // headlight
      // cab
      ctx.fillStyle = color;
      rr(ctx, -1.05, -1.78, 0.95, 0.95, 0.12); ctx.fill();
      ctx.fillStyle = '#bfe8ff';
      rr(ctx, -0.94, -1.68, 0.74, 0.62, 0.08); ctx.fill();
      driver(ctx, -0.55, -0.98, o.lean, '#f5a623', 0.92);
      // exhaust stack
      ctx.fillStyle = '#3a3f47';
      ctx.fillRect(0.42, -1.55, 0.11, 0.72);
      ctx.fillRect(0.38, -1.6, 0.19, 0.09);
      // rear fender
      ctx.strokeStyle = dark; ctx.lineWidth = 0.12;
      ctx.beginPath(); ctx.arc(rx, ry, rRear + 0.1, Math.PI * 1.02, Math.PI * 1.95); ctx.stroke();
      return;
    }
    case 'monster': {
      // suspension struts
      ctx.strokeStyle = '#3a3f47'; ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(rx, ry); ctx.lineTo(rx + 0.25, -0.85);
      ctx.moveTo(fx, fy); ctx.lineTo(fx - 0.25, -0.85);
      ctx.stroke();
      wheel(ctx, rx, ry, rRear, o.wheelAngle, true);
      wheel(ctx, fx, fy, rFront, o.wheelAngle, true);
      ctx.fillStyle = color;
      rr(ctx, -1.5, -1.32, 3.0, 0.62, 0.18); ctx.fill(); // pickup body high up
      ctx.fillStyle = dark;
      rr(ctx, -1.5, -0.82, 3.0, 0.14, 0.06); ctx.fill();
      ctx.fillStyle = color; // cab
      ctx.beginPath();
      ctx.moveTo(-0.55, -1.32); ctx.lineTo(-0.28, -1.86); ctx.lineTo(0.62, -1.86); ctx.lineTo(0.95, -1.32);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#bfe8ff';
      ctx.beginPath();
      ctx.moveTo(-0.38, -1.4); ctx.lineTo(-0.18, -1.76); ctx.lineTo(0.52, -1.76); ctx.lineTo(0.78, -1.4);
      ctx.closePath(); ctx.fill();
      driver(ctx, 0.08, -1.34, o.lean, '#22242c', 0.9);
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(1.46, -1.08, 0.1, 0, Math.PI * 2); ctx.fill();
      // flame decal
      ctx.fillStyle = 'rgba(255,170,40,0.9)';
      ctx.beginPath();
      ctx.moveTo(-1.45, -0.95); ctx.quadraticCurveTo(-0.7, -1.3, -0.15, -0.98);
      ctx.quadraticCurveTo(-0.75, -0.92, -1.45, -0.95);
      ctx.fill();
      return;
    }
    case 'supercar': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle);
      wheel(ctx, fx, fy, rFront, o.wheelAngle);
      const grad = ctx.createLinearGradient(0, -0.95, 0, 0);
      grad.addColorStop(0, light); grad.addColorStop(1, dark);
      ctx.fillStyle = grad;
      ctx.beginPath(); // low wedge
      ctx.moveTo(-1.45, -0.12);
      ctx.quadraticCurveTo(-1.5, -0.55, -0.95, -0.62);
      ctx.quadraticCurveTo(-0.35, -0.98, 0.35, -0.92);
      ctx.quadraticCurveTo(1.15, -0.72, 1.55, -0.34);
      ctx.quadraticCurveTo(1.62, -0.12, 1.45, -0.1);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#16222e'; // canopy
      ctx.beginPath();
      ctx.moveTo(-0.55, -0.66);
      ctx.quadraticCurveTo(-0.1, -0.94, 0.42, -0.88);
      ctx.quadraticCurveTo(0.78, -0.76, 0.85, -0.64);
      ctx.closePath(); ctx.fill();
      driver(ctx, 0.05, -0.6, o.lean, color, 0.78);
      // spoiler
      ctx.fillStyle = '#22242c';
      ctx.fillRect(-1.62, -0.92, 0.62, 0.08);
      ctx.fillRect(-1.3, -0.9, 0.09, 0.34);
      ctx.fillStyle = '#e8f6ff';
      ctx.beginPath(); ctx.ellipse(1.42, -0.34, 0.16, 0.07, -0.25, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(20,20,28,0.85)'; // side intake
      rr(ctx, -0.75, -0.5, 0.55, 0.24, 0.1); ctx.fill();
      return;
    }
    case 'police': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle);
      wheel(ctx, fx, fy, rFront, o.wheelAngle);
      ctx.fillStyle = color;
      rr(ctx, -1.5, -0.62, 3.05, 0.52, 0.16); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-0.85, -0.62); ctx.lineTo(-0.5, -1.12); ctx.lineTo(0.55, -1.12); ctx.lineTo(0.95, -0.62);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#bfe8ff';
      ctx.beginPath();
      ctx.moveTo(-0.68, -0.68); ctx.lineTo(-0.42, -1.03); ctx.lineTo(0.02, -1.03); ctx.lineTo(0.02, -0.68);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0.12, -0.68); ctx.lineTo(0.12, -1.03); ctx.lineTo(0.48, -1.03); ctx.lineTo(0.78, -0.68);
      ctx.closePath(); ctx.fill();
      driver(ctx, -0.25, -0.66, o.lean, '#1c2b4a', 0.88);
      // door stripe + badge
      ctx.fillStyle = '#f5c518';
      ctx.fillRect(-1.5, -0.42, 3.05, 0.13);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-0.15, -0.35, 0.13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1c2b4a';
      ctx.font = 'bold 0.2px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', -0.15, -0.28);
      // flashing light bar
      const phase = Math.floor(o.time * 6) % 2 === 0;
      ctx.fillStyle = phase ? '#ff2d2d' : '#7a1010';
      rr(ctx, -0.42, -1.3, 0.42, 0.16, 0.05); ctx.fill();
      ctx.fillStyle = phase ? '#103a7a' : '#2d7bff';
      rr(ctx, 0.02, -1.3, 0.42, 0.16, 0.05); ctx.fill();
      if (phase) {
        ctx.fillStyle = 'rgba(255,45,45,0.18)';
        ctx.beginPath(); ctx.arc(-0.2, -1.22, 0.75, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(45,123,255,0.18)';
        ctx.beginPath(); ctx.arc(0.24, -1.22, 0.75, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(1.5, -0.42, 0.09, 0, Math.PI * 2); ctx.fill();
      return;
    }
    case 'rocket': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle, true);
      wheel(ctx, fx, fy, rFront, o.wheelAngle, true);
      ctx.fillStyle = color;
      rr(ctx, -0.9, -0.98, 2.5, 0.78, 0.16); ctx.fill(); // truck body
      ctx.fillStyle = dark;
      rr(ctx, -0.9, -0.34, 2.5, 0.16, 0.06); ctx.fill();
      ctx.fillStyle = color; // cab
      ctx.beginPath();
      ctx.moveTo(0.55, -0.98); ctx.lineTo(0.8, -1.5); ctx.lineTo(1.45, -1.5); ctx.lineTo(1.62, -0.98);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#bfe8ff';
      rr(ctx, 0.88, -1.42, 0.52, 0.4, 0.06); ctx.fill();
      driver(ctx, 1.05, -1.0, o.lean, '#ff7043', 0.9);
      // rocket tube on the back
      const rg = ctx.createLinearGradient(0, -1.15, 0, -0.55);
      rg.addColorStop(0, '#f2f5f8'); rg.addColorStop(0.5, '#c3ccd6'); rg.addColorStop(1, '#8b98a5');
      ctx.fillStyle = rg;
      rr(ctx, -1.85, -0.78, 1.15, 0.46, 0.2); ctx.fill();
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.moveTo(-0.7, -0.78); ctx.lineTo(-0.38, -0.55); ctx.lineTo(-0.7, -0.32);
      ctx.closePath(); ctx.fill(); // nose cone
      ctx.fillStyle = '#37474f';
      ctx.beginPath(); ctx.ellipse(-1.85, -0.55, 0.09, 0.23, 0, 0, Math.PI * 2); ctx.fill(); // nozzle
      ctx.fillStyle = '#e63946'; // fins
      ctx.beginPath();
      ctx.moveTo(-1.8, -0.78); ctx.lineTo(-2.02, -1.08); ctx.lineTo(-1.55, -0.8);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-1.8, -0.32); ctx.lineTo(-2.02, -0.02); ctx.lineTo(-1.55, -0.3);
      ctx.closePath(); ctx.fill();
      return;
    }
    case 'buggy': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle, true);
      wheel(ctx, fx, fy, rFront, o.wheelAngle);
      ctx.fillStyle = color;
      rr(ctx, -1.35, -0.58, 2.7, 0.42, 0.16); ctx.fill();
      ctx.fillStyle = dark;
      rr(ctx, 0.75, -0.78, 0.75, 0.3, 0.12); ctx.fill(); // nose
      // roll cage
      ctx.strokeStyle = '#2d3436'; ctx.lineWidth = 0.09; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-0.85, -0.55); ctx.lineTo(-0.55, -1.28); ctx.lineTo(0.42, -1.28); ctx.lineTo(0.72, -0.55);
      ctx.moveTo(-0.55, -1.28); ctx.lineTo(-0.1, -0.55);
      ctx.stroke();
      driver(ctx, -0.08, -0.55, o.lean, color, 0.95);
      ctx.fillStyle = '#22242c'; // rear wing
      ctx.fillRect(-1.62, -1.02, 0.55, 0.08);
      ctx.fillRect(-1.3, -1.0, 0.08, 0.45);
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(1.48, -0.62, 0.09, 0, Math.PI * 2); ctx.fill();
      return;
    }
    case 'rickshaw': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle);
      wheel(ctx, fx, fy, rFront, o.wheelAngle);
      const grad = ctx.createLinearGradient(0, -1.5, 0, 0);
      grad.addColorStop(0, light); grad.addColorStop(1, dark);
      ctx.fillStyle = grad;
      // rounded cabin shell with open sides
      ctx.beginPath();
      ctx.moveTo(-1.15, -0.18);
      ctx.quadraticCurveTo(-1.3, -1.35, -0.55, -1.5);
      ctx.quadraticCurveTo(0.35, -1.62, 0.72, -1.28);
      ctx.quadraticCurveTo(0.95, -0.8, 0.9, -0.35);
      ctx.lineTo(1.28, -0.28); // front cowl over the small wheel
      ctx.quadraticCurveTo(1.42, -0.62, 1.18, -0.85);
      ctx.quadraticCurveTo(0.95, -1.0, 0.78, -0.92);
      ctx.lineTo(0.62, -0.3);
      ctx.lineTo(-0.95, -0.3);
      ctx.closePath(); ctx.fill();
      // canvas canopy top + trim stripe
      ctx.fillStyle = '#173d2a';
      ctx.beginPath();
      ctx.moveTo(-1.18, -1.18);
      ctx.quadraticCurveTo(-0.5, -1.58, 0.4, -1.56);
      ctx.quadraticCurveTo(0.72, -1.5, 0.8, -1.22);
      ctx.quadraticCurveTo(0.1, -1.34, -1.05, -1.3);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.fillRect(-1.12, -0.52, 2.0, 0.09);
      // windshield + headlight
      ctx.fillStyle = 'rgba(170,225,255,0.75)';
      ctx.beginPath();
      ctx.moveTo(0.52, -1.24); ctx.lineTo(0.78, -0.94); ctx.lineTo(0.6, -0.94); ctx.lineTo(0.38, -1.2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(1.24, -0.62, 0.09, 0, Math.PI * 2); ctx.fill();
      // passenger bench + driver with handlebar
      ctx.fillStyle = '#6b4423';
      rr(ctx, -1.02, -0.78, 0.62, 0.34, 0.07); ctx.fill();
      driver(ctx, 0.05, -0.42, o.lean, '#0f9d58', 0.95);
      ctx.strokeStyle = '#2d3436'; ctx.lineWidth = 0.07; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0.62, -0.95); ctx.lineTo(0.95, -0.55); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.48, -1.0); ctx.lineTo(0.72, -0.92); ctx.stroke();
      // mudguards
      ctx.strokeStyle = dark; ctx.lineWidth = 0.09;
      ctx.beginPath(); ctx.arc(rx, ry, rRear + 0.08, Math.PI * 1.05, Math.PI * 1.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(fx, fy, rFront + 0.07, Math.PI * 1.1, Math.PI * 1.85); ctx.stroke();
      return;
    }
    case 'pickup': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle, true);
      wheel(ctx, fx, fy, rFront, o.wheelAngle, true);
      const grad = ctx.createLinearGradient(0, -1.35, 0, 0);
      grad.addColorStop(0, light); grad.addColorStop(0.55, color); grad.addColorStop(1, dark);
      ctx.fillStyle = grad;
      rr(ctx, -1.72, -0.82, 3.44, 0.62, 0.13); ctx.fill(); // body + bed walls
      ctx.fillStyle = dark;
      rr(ctx, -1.72, -0.34, 3.44, 0.15, 0.06); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; // open bed interior
      rr(ctx, -1.62, -0.88, 1.25, 0.16, 0.05); ctx.fill();
      // crates in the bed
      ctx.fillStyle = '#c98d4b';
      rr(ctx, -1.5, -1.12, 0.44, 0.36, 0.04); ctx.fill();
      rr(ctx, -1.02, -1.06, 0.38, 0.3, 0.04); ctx.fill();
      ctx.strokeStyle = 'rgba(90,55,20,0.7)'; ctx.lineWidth = 0.03;
      rr(ctx, -1.5, -1.12, 0.44, 0.36, 0.04); ctx.stroke();
      // cab
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-0.25, -0.82); ctx.lineTo(0.02, -1.38); ctx.lineTo(0.85, -1.38);
      ctx.lineTo(1.25, -0.82); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a8dcff';
      ctx.beginPath();
      ctx.moveTo(-0.08, -0.9); ctx.lineTo(0.12, -1.28); ctx.lineTo(0.5, -1.28); ctx.lineTo(0.5, -0.9);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0.6, -0.9); ctx.lineTo(0.6, -1.28); ctx.lineTo(0.82, -1.28); ctx.lineTo(1.08, -0.9);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; // window reflection
      ctx.beginPath();
      ctx.moveTo(0.66, -1.28); ctx.lineTo(0.8, -1.28); ctx.lineTo(0.68, -0.9); ctx.lineTo(0.6, -0.9);
      ctx.closePath(); ctx.fill();
      driver(ctx, 0.28, -0.84, o.lean, color, 0.92);
      // panel lines, door handle, lights, bumper
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.03;
      ctx.beginPath(); ctx.moveTo(-0.28, -0.82); ctx.lineTo(-0.28, -0.24); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.95, -0.82); ctx.lineTo(0.95, -0.24); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      rr(ctx, 0.62, -0.68, 0.22, 0.05, 0.02); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      rr(ctx, 1.58, -0.66, 0.16, 0.2, 0.05); ctx.fill();
      ctx.fillStyle = '#39424e';
      rr(ctx, 1.62, -0.3, 0.22, 0.16, 0.05); ctx.fill();
      rr(ctx, -1.86, -0.3, 0.2, 0.16, 0.05); ctx.fill();
      // wheel-arch trims
      ctx.strokeStyle = 'rgba(15,18,24,0.85)'; ctx.lineWidth = 0.1;
      ctx.beginPath(); ctx.arc(rx, ry, rRear + 0.09, Math.PI * 1.02, Math.PI * 1.98); ctx.stroke();
      ctx.beginPath(); ctx.arc(fx, fy, rFront + 0.09, Math.PI * 1.02, Math.PI * 1.98); ctx.stroke();
      return;
    }
    case 'firetruck': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle, true);
      wheel(ctx, fx, fy, rFront, o.wheelAngle, true);
      const grad = ctx.createLinearGradient(0, -1.7, 0, 0);
      grad.addColorStop(0, light); grad.addColorStop(0.5, color); grad.addColorStop(1, dark);
      ctx.fillStyle = grad;
      rr(ctx, -2.05, -1.28, 2.5, 1.02, 0.1); ctx.fill(); // water tank body
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(-2.05, -0.78, 2.5, 0.2); // white stripe
      ctx.fillStyle = '#f5c518';
      ctx.fillRect(-2.05, -0.56, 2.5, 0.08);
      // roller shutter lines
      ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 0.028;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(-1.95, -1.16 + i * 0.11); ctx.lineTo(-0.85, -1.16 + i * 0.11);
        ctx.stroke();
      }
      // hose reel
      ctx.fillStyle = '#f2d492';
      ctx.beginPath(); ctx.arc(-0.42, -0.72, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#b98a3e'; ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.arc(-0.42, -0.72, 0.21, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(-0.42, -0.72, 0.12, 0, Math.PI * 2); ctx.stroke();
      // ladder on top
      ctx.strokeStyle = '#d7dee6'; ctx.lineWidth = 0.055; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2.0, -1.48); ctx.lineTo(0.35, -1.48);
      ctx.moveTo(-2.0, -1.34); ctx.lineTo(0.35, -1.34);
      ctx.stroke();
      ctx.lineWidth = 0.04;
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.moveTo(-1.92 + i * 0.27, -1.48); ctx.lineTo(-1.92 + i * 0.27, -1.34);
        ctx.stroke();
      }
      // cab
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0.45, -0.26); ctx.lineTo(0.45, -1.42); ctx.lineTo(1.35, -1.42);
      ctx.quadraticCurveTo(1.85, -1.3, 1.95, -0.85);
      ctx.lineTo(1.98, -0.26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a8dcff';
      rr(ctx, 0.58, -1.32, 0.62, 0.52, 0.06); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(1.3, -1.32); ctx.lineTo(1.62, -1.28);
      ctx.quadraticCurveTo(1.84, -1.12, 1.86, -0.84);
      ctx.lineTo(1.3, -0.84); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.moveTo(0.72, -1.32); ctx.lineTo(0.88, -1.32); ctx.lineTo(0.72, -0.8); ctx.lineTo(0.6, -0.8);
      ctx.closePath(); ctx.fill();
      driver(ctx, 0.92, -0.82, o.lean, '#d32f2f', 0.95);
      // flashing beacons
      const phase = Math.floor(o.time * 7) % 2 === 0;
      ctx.fillStyle = phase ? '#ff2d2d' : '#7a1010';
      rr(ctx, 0.62, -1.58, 0.34, 0.15, 0.05); ctx.fill();
      ctx.fillStyle = phase ? '#7a1010' : '#ff2d2d';
      rr(ctx, 1.06, -1.58, 0.34, 0.15, 0.05); ctx.fill();
      ctx.fillStyle = phase ? 'rgba(255,45,45,0.2)' : 'rgba(255,45,45,0.08)';
      ctx.beginPath(); ctx.arc(1.0, -1.5, 0.95, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      rr(ctx, 1.86, -0.62, 0.14, 0.22, 0.05); ctx.fill();
      ctx.fillStyle = '#39424e';
      rr(ctx, 1.9, -0.3, 0.2, 0.16, 0.05); ctx.fill();
      return;
    }
    case 'formula': {
      wheel(ctx, rx, ry, rRear, o.wheelAngle);
      wheel(ctx, fx, fy, rFront, o.wheelAngle);
      const grad = ctx.createLinearGradient(0, -0.85, 0, 0);
      grad.addColorStop(0, light); grad.addColorStop(0.55, color); grad.addColorStop(1, dark);
      // floor + diffuser
      ctx.fillStyle = '#14161c';
      rr(ctx, -1.75, -0.14, 3.5, 0.1, 0.04); ctx.fill();
      // long nose cone
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0.25, -0.62);
      ctx.quadraticCurveTo(1.15, -0.52, 1.78, -0.3);
      ctx.quadraticCurveTo(1.92, -0.24, 1.8, -0.16);
      ctx.lineTo(0.3, -0.16);
      ctx.closePath(); ctx.fill();
      // monocoque + engine cover fin
      ctx.beginPath();
      ctx.moveTo(-1.55, -0.16);
      ctx.quadraticCurveTo(-1.6, -0.66, -1.05, -0.74);
      ctx.quadraticCurveTo(-0.35, -0.86, 0.3, -0.66);
      ctx.lineTo(0.32, -0.16);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(-1.5, -0.7); ctx.lineTo(-0.55, -0.98); ctx.lineTo(-0.62, -0.66);
      ctx.closePath(); ctx.fill();
      // sidepods with intake
      ctx.fillStyle = grad;
      rr(ctx, -0.95, -0.52, 1.05, 0.36, 0.14); ctx.fill();
      ctx.fillStyle = 'rgba(10,12,18,0.9)';
      rr(ctx, -0.28, -0.5, 0.34, 0.26, 0.1); ctx.fill();
      // halo + helmet
      ctx.strokeStyle = '#14161c'; ctx.lineWidth = 0.075; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-0.42, -0.62);
      ctx.quadraticCurveTo(-0.1, -1.02, 0.34, -0.78);
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.12, -0.88); ctx.lineTo(0.16, -0.6); ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(-0.08, -0.76, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#10141c';
      rr(ctx, -0.02, -0.84, 0.2, 0.1, 0.04); ctx.fill(); // visor
      ctx.fillStyle = '#fff';
      ctx.fillRect(-0.26, -0.94, 0.36, 0.07); // helmet stripe
      // front wing (the downforce maker!) + endplates
      ctx.fillStyle = '#14161c';
      rr(ctx, 1.35, -0.2, 0.72, 0.07, 0.03); ctx.fill();
      rr(ctx, 1.42, -0.3, 0.6, 0.06, 0.03); ctx.fill();
      ctx.fillStyle = color;
      rr(ctx, 1.98, -0.36, 0.07, 0.24, 0.03); ctx.fill();
      // rear wing on pylons
      ctx.fillStyle = '#14161c';
      ctx.fillRect(-1.62, -0.92, 0.09, 0.5);
      rr(ctx, -1.95, -1.06, 0.72, 0.09, 0.04); ctx.fill();
      rr(ctx, -1.88, -0.92, 0.58, 0.07, 0.03); ctx.fill();
      ctx.fillStyle = color;
      rr(ctx, -1.98, -1.14, 0.08, 0.34, 0.03); ctx.fill();
      // livery stripe + number roundel
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath(); ctx.arc(-0.62, -0.38, 0.17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#14161c';
      ctx.font = 'bold 0.24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('1', -0.62, -0.3);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.moveTo(0.35, -0.58); ctx.lineTo(1.7, -0.3); ctx.lineTo(1.72, -0.24); ctx.lineTo(0.4, -0.48);
      ctx.closePath(); ctx.fill();
      return;
    }
    default: {
      // Starter Jeep
      wheel(ctx, rx, ry, rRear, o.wheelAngle, true);
      wheel(ctx, fx, fy, rFront, o.wheelAngle, true);
      const grad = ctx.createLinearGradient(0, -1.3, 0, 0);
      grad.addColorStop(0, light); grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      rr(ctx, -1.42, -0.78, 2.84, 0.6, 0.14); ctx.fill(); // body tub
      ctx.fillStyle = dark;
      rr(ctx, -1.42, -0.3, 2.84, 0.14, 0.06); ctx.fill();
      // cabin frame + windshield
      ctx.strokeStyle = dark; ctx.lineWidth = 0.1; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-0.95, -0.78); ctx.lineTo(-0.8, -1.42); ctx.lineTo(0.35, -1.42); ctx.lineTo(0.62, -0.78);
      ctx.stroke();
      ctx.fillStyle = 'rgba(160,220,255,0.55)';
      ctx.beginPath();
      ctx.moveTo(0.3, -1.36); ctx.lineTo(0.56, -0.82); ctx.lineTo(0.18, -0.82); ctx.lineTo(0.02, -1.36);
      ctx.closePath(); ctx.fill();
      driver(ctx, -0.28, -0.8, o.lean, color, 0.98);
      // spare wheel + details
      ctx.fillStyle = '#191920';
      ctx.beginPath(); ctx.arc(-1.5, -0.72, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d7dee6';
      ctx.beginPath(); ctx.arc(-1.5, -0.72, 0.14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(1.4, -0.58, 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      rr(ctx, -0.15, -0.62, 0.5, 0.2, 0.05); ctx.fill(); // door plate
      return;
    }
  }
}
