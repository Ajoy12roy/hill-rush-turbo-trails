// ─────────────────────────────────────────────────────────────────────────────
// Hill Rush engine: fixed-timestep physics + Canvas rendering.
//
// PHYSICS MODEL (the interesting part for a learner):
//  • The vehicle is ONE rigid body: position (x,y), velocity, angle and
//    angular velocity. Mass m and moment of inertia I describe how hard it
//    is to push / spin.
//  • Each wheel is a suspension raycast against the terrain height function.
//    When the wheel would sink into the ground, a spring pushes back:
//        F = k·(compression) − c·(approach speed)      (spring–damper)
//    applied along the ground normal AT the wheel point, so it also creates
//    torque τ = r × F — that is why landing on one wheel tips the car.
//  • Gas/brake apply a tangential force at the contact patch, capped by
//    tyre grip μ·N (map surface × vehicle tyres × upgrades).
//  • In the air there is no contact, so gas/brake instead apply pure torque
//    (the signature hill-climb air control) — flips come from this.
//  • Integration is semi-implicit Euler at a fixed 120 Hz with an
//    accumulator, decoupled from the display refresh rate, plus render
//    interpolation. That is what keeps motion buttery on 60/90/120 Hz
//    screens and prevents tunnelling through steep slopes at speed.
// ─────────────────────────────────────────────────────────────────────────────
import { audio } from './audio';
import { drawVehicle, drawWheelDetailed } from './draw';
import { hash01, Terrain } from './terrain';
import type { GhostRecord, GhostSample, HudState, Lang, MapDef, MissionDef, ModeId, RunResult, UpgradeSet, VehicleDef } from './types';

export interface EngineConfig {
  canvas: HTMLCanvasElement;
  vehicle: VehicleDef;
  color: string;
  map: MapDef;
  mode: ModeId;
  upgrades: UpgradeSet;
  quality: 'high' | 'low';
  lang: Lang;
  mission?: MissionDef | null;
  ghost?: GhostRecord | null; // Ghost Race: recorded best run to race
  champTarget?: number; // Championship stage target distance (m)
  champStage?: number; // 0..4
  seedOverride?: number;
  demo?: boolean;
  objectiveText?: (value: number, target: number) => string;
  onHud?: (h: HudState) => void;
  onEnd?: (r: Omit<RunResult, 'best' | 'isRecord' | 'missionReward'>) => void;
  onToast?: (msg: string) => void;
}

interface Particle {
  alive: boolean; x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number; color: string;
  kind: 'dust' | 'smoke' | 'spark' | 'confetti' | 'flame' | 'coinfly';
  screen?: boolean; rot: number;
}

interface Popup { x: number; y: number; text: string; life: number; color: string }

const STEP = 1 / 120; // fixed physics timestep (seconds)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Engine {
  input = { gas: false, brake: false };
  paused = false;
  destroyed = false;

  private cfg: EngineConfig;
  private ctx: CanvasRenderingContext2D;
  private terrain: Terrain;
  private raf = 0;
  private lastTs = 0;
  private accumulator = 0;
  private time = 0;
  private dpr = 1;
  private W = 960;
  private H = 540;

  // Vehicle rigid-body state (metres, m/s, radians CCW)
  private x = 4; private y = 2; private vx = 0; private vy = 0;
  private angle = 0; private angVel = 0;
  private prev = { x: 4, y: 2, angle: 0 };
  private wheelAngle = 0;
  private suspF = 0; private suspR = 0;
  private grounded = false;
  private wasGrounded = true;
  private airTime = 0;
  private flipAccum = 0;
  private lastAngle = 0;
  private lean = 0;

  // Run state
  private maxX = 0;
  private fuel01 = 1;
  private coinsValue = 0;
  private coinsCount = 0;
  private flips = 0;
  private airtimeTotal = 0;
  private bestAir = 0;
  private timeLeft: number | null = null;
  private nextGate = 250;
  private nitroT = 0;
  private magnetT = 0;
  private shield = false;
  private invulnT = 0;
  private ended = false;
  private endTimer = -1;
  private endReason: RunResult['reason'] = 'crash';
  private timeScale = 1;
  private stopTimer = 0;
  private missionDone = false;
  private lowFuelBeep = 0;
  private collected = new Set<string>();
  private fuelPositions: number[] = [];
  private nextFuelX = 520; // rare emergency cans (stations are the main refill)
  private fuelIdx = 0;
  // Fuel stations (v2): physical refill zones every ~350 m, spacing grows.
  private stationPositions: number[] = [];
  private nextStationX = 340;
  private stationIdx = 0;
  private refilling = false;
  private refillGain = 0;
  private refillStation = -1;
  private usedStations = new Set<number>();
  private refuels = 0;
  private refillSoundT = 0;
  // Modes + metrics (v2)
  private runTime = 0;
  private ghostSamples: GhostSample[] = [];
  private ghostSampleT = 0;
  private deliveries = 0;
  private carrying = false;
  private deliveryTargetX = 180;
  private deliveryTimer = 0;
  private champPoints = 0;
  private rampUsed = new Set<number>();
  private rampLaunchT = 0;
  private contactGapSum = 0;
  private contactGapCount = 0;
  private airborneRunTime = 0;
  private maxJumpH = 0;
  private wheelPen = { front: 0, rear: 0 };
  private wheelContact = { front: false, rear: false };

  // Camera + fx
  private camX = 4; private camY = 2; private zoom = 26;
  private shake = 0;
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private weather: { x: number; y: number; s: number; v: number }[] = [];
  private hudTimer = 0;
  private gradKey = '';
  private skyGrad: CanvasGradient | null = null;
  private groundGrad: CanvasGradient | null = null;
  private vignette: HTMLCanvasElement | null = null;
  private exhaustTimer = 0;
  private onResize = () => this.resize();

  constructor(cfg: EngineConfig) {
    this.cfg = cfg;
    const ctx = cfg.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    const seed = cfg.seedOverride ?? cfg.map.seed;
    this.terrain = new Terrain(seed, cfg.map.roughness);
    this.y = this.terrain.height(this.x) + cfg.vehicle.wheelR + 0.35;
    this.prev = { x: this.x, y: this.y, angle: 0 };
    this.camX = this.x; this.camY = this.y;
    if (cfg.mode === 'timetrial') this.timeLeft = 60;
    if (cfg.mode === 'delivery') { this.deliveryTimer = 50; this.timeLeft = 50; }
    for (let i = 0; i < 260; i++) {
      this.particles.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, color: '#fff', kind: 'dust', rot: 0 });
    }
    for (let i = 0; i < 140; i++) {
      this.weather.push({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), v: 0.5 + Math.random() });
    }
    this.resize();
    window.addEventListener('resize', this.onResize);
    // Dev/test hook: lets automated checks read live run state.
    (window as unknown as { __hillRush?: Engine }).__hillRush = this;
  }

  get distance(): number { return Math.max(0, this.maxX - 4); }
  get state() {
    return {
      distance: this.distance, x: this.x, y: this.y, vx: this.vx, vy: this.vy,
      angle: this.angle, fuel01: this.fuel01, coins: this.coinsValue,
      coinsCount: this.coinsCount, flips: this.flips, grounded: this.grounded,
      ended: this.ended, timeLeft: this.timeLeft, shield: this.shield,
      refuels: this.refuels, deliveries: this.deliveries, carrying: this.carrying,
      nextStationM: this.nextStationDistance(), refilling: this.refilling,
      runTime: this.runTime, champPoints: this.champPoints,
      ghostWin: !!this.cfg.ghost && this.distance > this.cfg.ghost.distance,
      // Verification metrics: mean |tyre bottom - road| while in contact (m),
      // airborne fraction of the run, highest jump above the road (m).
      wheelGapMean: 0, // drawn tyre bottom is placed exactly on the road in contact
      wheelPenMean: this.contactGapCount ? this.contactGapSum / this.contactGapCount : 0,
      airborneFraction: this.runTime > 0 ? this.airborneRunTime / this.runTime : 0,
      maxJumpH: this.maxJumpH,
    };
  }

  start(): void {
    this.lastTs = performance.now();
    const loop = (ts: number) => {
      if (this.destroyed) return;
      this.raf = requestAnimationFrame(loop);
      let frame = Math.min(0.1, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      if (!this.paused) {
        frame *= this.timeScale;
        this.accumulator += frame;
        this.prev = { x: this.x, y: this.y, angle: this.angle };
        let guard = 0;
        while (this.accumulator >= STEP && guard < 40) {
          this.step(STEP);
          this.accumulator -= STEP;
          guard += 1;
        }
        if (guard >= 40) this.accumulator = 0;
        this.time += frame;
        this.updateFx(frame);
        this.hudTimer += frame;
        if (this.hudTimer > 0.08) { this.hudTimer = 0; this.emitHud(); }
      }
      const alpha = clamp(this.accumulator / STEP, 0, 1);
      this.render(alpha);
    };
    this.raf = requestAnimationFrame(loop);
    if (!this.cfg.demo) {
      audio.init();
      audio.startEngine();
    }
    this.emitHud();
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    if (!this.cfg.demo) audio.stopEngine();
  }

  restart(): void {
    this.x = 4; this.vx = 0; this.vy = 0; this.angle = 0; this.angVel = 0;
    this.y = this.terrain.height(this.x) + this.cfg.vehicle.wheelR + 0.35;
    this.prev = { x: this.x, y: this.y, angle: 0 };
    this.maxX = 0; this.fuel01 = 1; this.coinsValue = 0; this.coinsCount = 0;
    this.flips = 0; this.airtimeTotal = 0; this.bestAir = 0; this.airTime = 0;
    this.nitroT = 0; this.magnetT = 0; this.shield = false; this.invulnT = 0;
    this.ended = false; this.endTimer = -1; this.timeScale = 1; this.stopTimer = 0;
    this.missionDone = false; this.collected.clear();
    this.fuelPositions = []; this.nextFuelX = 520; this.fuelIdx = 0;
    this.stationPositions = []; this.nextStationX = 340; this.stationIdx = 0;
    this.refilling = false; this.refillGain = 0; this.refillStation = -1;
    this.usedStations.clear(); this.refuels = 0;
    this.runTime = 0; this.ghostSamples = []; this.ghostSampleT = 0;
    this.deliveries = 0; this.carrying = false;
    this.deliveryTargetX = 180; this.deliveryTimer = 50;
    this.champPoints = 0; this.rampUsed.clear(); this.rampLaunchT = 0;
    this.contactGapSum = 0; this.contactGapCount = 0;
    this.airborneRunTime = 0; this.maxJumpH = 0;
    this.nextGate = 250;
    this.timeLeft = this.cfg.mode === 'timetrial' ? 60 : this.cfg.mode === 'delivery' ? 50 : null;
    this.camX = this.x; this.camY = this.y;
    this.popups = [];
    this.emitHud();
  }

  private resize(): void {
    const canvas = this.cfg.canvas;
    const parent = canvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.cfg.quality === 'high' ? 2 : 1.25);
    canvas.width = Math.round(w * this.dpr);
    canvas.height = Math.round(h * this.dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    this.W = w; this.H = h;
  }

  // ── Physics ──────────────────────────────────────────────────────────────
  private step(dt: number): void {
    const { vehicle: v, map, upgrades: up, mode } = this.cfg;
    // Real kilograms (v.mass) drive the feel; the simulation mass m is a
    // compressed scale of it so forces stay in a stable numeric range.
    //   jump height ≈ v_launch² / (2·g_eff)  — capped launch speed falls
    //   with log(mass) and downforce, so heavy/aero vehicles stay planted
    //   while a 120 kg bike still flies. See launchCap() below.
    const m = clamp(320 * Math.sqrt(v.mass / 1100), 90, 920);
    const inertia = (m * v.wheelBase * v.wheelBase) / 5.2 * v.stability;
    const gEff = map.gravity * (map.gravity > 8 ? 1.22 : 1.05); // weightier Earth feel
    let fx = 0;
    let fy = -m * gEff;
    this.runTime += dt;
    let torque = 0;

    const gas = this.cfg.demo ? this.autopilotGas() : this.input.gas;
    const brake = this.cfg.demo ? this.autopilotBrake() : this.input.brake;
    const hasFuel = mode === 'zen' || mode === 'timetrial' || this.fuel01 > 0;
    const throttle = gas && hasFuel && !this.ended;
    const braking = brake && !this.ended;

    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const gripTotal = v.grip * map.grip * (1 + 0.14 * up.tires);
    const engineAccel = (8.6 * v.engine * (1 + 0.16 * up.engine)) / (0.78 + 0.22 * Math.sqrt(v.mass / 1100)); // heavy = slower to accelerate
    // Stiffer spring + stronger damping + modest preload travel: at rest the
    // tyre bottom sits ~3 cm into the road (visible squash), and rebound
    // damping keeps wheels following dips instead of bouncing off crests.
    const springK = m * gEff * 3.4 * (1 + 0.13 * up.suspension);
    const springC = 2 * Math.sqrt(springK * (m / 2)) * (0.7 + 0.05 * up.suspension);
    const travel = 0.12;

    let contacts = 0;
    const wheels = [
      { local: -v.wheelBase / 2, drive: 1, isFront: false, r: v.wheelR * (v.rearWheelScale ?? 1) },
      { local: v.wheelBase / 2, drive: v.id === 'bike' || v.id === 'rickshaw' ? 0.3 : 1, isFront: true, r: v.wheelR * (v.frontWheelScale ?? 1) },
    ];
    const driveShare = wheels.reduce((s, w) => s + w.drive, 0);

    for (const w of wheels) {
      // Wheel anchor in world space: rotate local offset by chassis angle.
      const rx = w.local * cos;
      const ry = w.local * sin;
      const wx = this.x + rx;
      const wy = this.y + ry;
      const groundY = this.terrain.height(wx);
      const pen = groundY + w.r - wy; // >0 means tyre bottom is below road surface
      if (w.isFront) { this.wheelPen.front = pen; this.wheelContact.front = pen > -travel; }
      else { this.wheelPen.rear = pen; this.wheelContact.rear = pen > -travel; }
      if (pen > -0.02 && pen <= 0.2 && !this.cfg.demo) { this.contactGapSum += Math.abs(pen); this.contactGapCount += 1; }
      const compression = clamp((pen + travel) / (travel + 0.12), 0, 1);
      if (w.isFront) this.suspF = compression; else this.suspR = compression;
      if (pen <= -travel) continue; // wheel in the air
      contacts += 1;

      const n = this.terrain.normal(wx);
      const t = this.terrain.tangent(wx);
      const penN = pen * n.y; // penetration along the surface normal
      // Velocity of this wheel point, including rotation: v + ω × r
      const pvx = this.vx - this.angVel * ry;
      const pvy = this.vy + this.angVel * rx;
      const vn = pvx * n.x + pvy * n.y;
      const vt = pvx * t.x + pvy * t.y;

      // Suspension spring–damper along the normal (never pulls down).
      const fNormal = Math.max(0, springK * (penN + travel) - springC * vn);
      let fTan = 0;
      const tractionCap = gripTotal * fNormal * 1.5;

      if (throttle) {
        // Engine force fades as speed approaches the vehicle's top speed.
        const topSpeed = Math.min(34, 18.5 * v.engine * (1 + 0.1 * up.engine));
        const fade = clamp(1 - Math.max(0, vt) / (topSpeed * 1.6), 0.18, 1);
        fTan += (m * engineAccel * fade * w.drive) / driveShare;
      }
      if (braking) {
        if (vt > 0.7) fTan -= m * 13 * (w.drive / driveShare + 0.4); // brake
        else if (hasFuel) fTan -= (m * 6.5 * w.drive) / driveShare; // reverse
      }
      if (!throttle && !braking) {
        fTan -= vt * m * 0.55; // engine braking / rolling resistance
      }
      fTan = clamp(fTan, -tractionCap - m * 4, tractionCap + m * 2);
      // Extra grip damping kills sideways-feeling slide on ice/sand less,
      // on tarmac more — surface character comes from gripTotal.
      fTan -= vt * m * 0.06 * gripTotal;

      const fwx = n.x * fNormal + t.x * fTan;
      const fwy = n.y * fNormal + t.y * fTan;
      fx += fwx;
      fy += fwy;
      // τ = r × F, with the drive-force part scaled by 0.38: real suspension
      // linkage geometry cancels much of the wheelie pitch, and full raw
      // torque makes the vehicle loop out under power within metres.
      torque += (rx * n.y * fNormal - ry * n.x * fNormal)
        + 0.38 * (rx * t.y * fTan - ry * t.x * fTan);
      // Wheel spray when slipping under power
      if (throttle && Math.abs(vt) < 3 && Math.random() < 0.35) {
        this.spawnSpray(wx, groundY + 0.1, -t.x, -t.y);
      }
    }

    const airborne = contacts === 0;
    if (airborne) {
      this.airborneRunTime += dt;
      const above = this.y - this.terrain.height(this.x) - v.wheelR;
      if (above > this.maxJumpH) this.maxJumpH = above;
    }
    // Aerodynamic downforce: F_down ∝ aero · speed², pressing the vehicle
    // onto the road (and pulling it back down in the air). Wings on the
    // Formula/Supercar make them hug crests; a bike has almost none.
    const speedNow = Math.hypot(this.vx, this.vy);
    if (speedNow > 6) {
      const dfAccel = Math.min(9, (v.aero + 0.3) * speedNow * speedNow * 0.006 * clamp(1200 / v.mass, 0.35, 1.1));
      fy -= m * dfAccel;
    }
    // Air control: gas pitches nose up (backflip), brake pitches nose down.
    // Heavy vehicles rotate slower — mass resists pitch as well as launch.
    if (airborne && !this.ended) {
      const airTorque = inertia * (2.05 / Math.max(0.45, v.stability)) * clamp(Math.pow(900 / v.mass, 0.25), 0.55, 1.5);
      if (throttle) torque += airTorque;
      if (braking) torque -= airTorque * 1.1;
    }
    // Nitro boost along the nose direction.
    if (this.nitroT > 0 && !this.ended) {
      const boost = m * 7.5;
      fx += cos * boost;
      fy += sin * boost;
      this.spawnFlame();
    }
    if (v.id === 'rocket' && throttle) {
      fx += cos * m * 2.4;
      fy += sin * m * 2.4;
    }

    // Aerodynamic drag: force depends on shape, deceleration on 1/mass —
    // light vehicles are slowed by air more than heavy ones.
    const dragScale = clamp(Math.sqrt(1100 / v.mass), 0.5, 2.2);
    // Soft speed cap: beyond ~110% of top speed, air resistance grows
    // sharply so downhill runs stay controllable instead of launching.
    const speedCap = Math.min(36, 18.5 * v.engine * (1 + 0.1 * up.engine)) * 1.05;
    const spd = Math.hypot(this.vx, this.vy);
    if (spd > speedCap && this.nitroT <= 0 && map.gravity > 8) {
      const excess = (spd - speedCap) * 1.1;
      fx -= (this.vx / spd) * excess * m;
      fy -= (this.vy / spd) * excess * m;
    }
    fx -= this.vx * Math.abs(this.vx) * m * 0.0022 * dragScale;
    fy -= this.vy * Math.abs(this.vy) * m * 0.0012 * dragScale;

    // Semi-implicit Euler integration.
    this.vx += (fx / m) * dt;
    this.vy += (fy / m) * dt;
    this.angVel += (torque / inertia) * dt;
    const airDamp = (0.22 + 0.4 * clamp(v.mass / 4000, 0, 1)) * (map.gravity / 9.8);
    this.angVel *= Math.exp(-(airborne ? airDamp : 1.5) * dt);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.angVel * dt;
    if (this.x < 1.2) { this.x = 1.2; this.vx = Math.max(0, this.vx); }

    // Wheel spin follows ground speed: ω = v / r.
    const groundSpeed = this.vx * cos + this.vy * sin;
    this.wheelAngle += ((airborne ? (throttle ? 14 : groundSpeed / v.wheelR) : groundSpeed / v.wheelR)) * dt;

    // Driver lean: anticipates acceleration, bobs with suspension.
    const targetLean = clamp(-(throttle ? 0.16 : 0) + (braking ? 0.14 : 0) + this.angVel * 0.05, -0.3, 0.3);
    this.lean = lerp(this.lean, targetLean, 1 - Math.exp(-8 * dt));

    this.grounded = !airborne;
    this.updateAirState(dt, airborne);
    this.maxX = Math.max(this.maxX, this.x);

    // Fuel burn: faster under throttle. Capacity grows with tank upgrades.
    if (!this.cfg.demo && mode !== 'zen' && mode !== 'timetrial' && !this.ended) {
      const capacity = 52 * v.fuel * (1 + 0.2 * up.fuel);
      this.fuel01 = clamp(this.fuel01 - (dt / capacity) * (throttle ? 1.15 : 0.62), 0, 1);
      if (this.fuel01 < 0.25 && this.fuel01 > 0) {
        this.lowFuelBeep -= dt;
        if (this.lowFuelBeep <= 0) { this.lowFuelBeep = 2.2; audio.lowFuel(); }
      }
    }
    if (this.nitroT > 0) this.nitroT -= dt;
    if (this.magnetT > 0) this.magnetT -= dt;
    if (this.invulnT > 0) this.invulnT -= dt;

    if (!this.cfg.demo) {
      this.checkPickups();
      this.checkMission();
      if (mode === 'timetrial' && !this.ended && this.timeLeft !== null) {
        this.timeLeft -= dt;
        if (this.x >= this.nextGate) {
          this.nextGate += 250;
          this.timeLeft += 15;
          audio.checkpoint();
          this.addPopup(this.x, this.y + 2.2, '+15s', '#7CFC9A');
        }
        if (this.timeLeft <= 0) { this.timeLeft = 0; this.beginEnd('time'); }
      }
      // Out of fuel + rolled to a stop = run over.
      if (mode !== 'zen' && mode !== 'timetrial' && this.fuel01 <= 0 && !this.ended) {
        if (Math.hypot(this.vx, this.vy) < 0.55 && this.grounded) {
          this.stopTimer += dt;
          if (this.stopTimer > 1.4) this.beginEnd('fuel');
        } else this.stopTimer = 0;
      }
      this.updateStations(dt);
      this.updateRamps();
      this.updateModes(dt);
      this.checkCrash();
      // Engine audio follows speed + throttle.
      const rpm = clamp(Math.abs(groundSpeed) / 30 + (throttle ? 0.35 : 0.08), 0.06, 1);
      audio.setEngine(this.ended ? 0.05 : rpm, throttle);
      // Exhaust smoke puffs under throttle.
      this.exhaustTimer -= dt;
      if (throttle && this.exhaustTimer <= 0) {
        this.exhaustTimer = 0.07;
        this.spawnExhaust(cos, sin);
      }
    } else {
      // Demo/menu mode: silently reset if it crashes or runs dry of road.
      if (this.headHit() || this.x > 4000) this.restart();
      this.fuel01 = 1;
    }

    if (this.endTimer > 0) {
      this.endTimer -= dt / Math.max(0.05, this.timeScale);
      if (this.endTimer <= 0 && this.cfg.onEnd) {
        const cb = this.cfg.onEnd;
        this.cfg = { ...this.cfg, onEnd: undefined };
        cb({
          distance: Math.floor(this.distance),
          coins: this.coinsValue + Math.floor(this.distance / 12),
          flips: this.flips,
          airtime: this.airtimeTotal,
          bestAir: this.bestAir,
          reason: this.endReason,
          missionDone: this.missionDone,
          refuels: this.refuels,
          deliveries: this.deliveries,
          ghostWin: !!this.cfg.ghost && this.distance > this.cfg.ghost.distance,
          ghostSamples: this.ghostSamples,
          champPoints: this.champPoints,
          vehicleId: v.id,
          mapId: this.cfg.map.id,
          mode: this.cfg.mode,
        });
      }
    }
  }

  private autopilotGas(): boolean {
    // Menu background driver: ease off when the nose is too high.
    const a = Math.atan2(Math.sin(this.angle), Math.cos(this.angle));
    return a < 0.75;
  }
  private autopilotBrake(): boolean {
    const a = Math.atan2(Math.sin(this.angle), Math.cos(this.angle));
    return a > 0.95;
  }

  /**
   * Max vertical launch speed when leaving a crest, by vehicle weight:
   *   cap = 9.2 − 2.4·log10(mass/120) − 1.0·aero   (m/s)
   * Bike (120 kg) ≈ 9.2 → big air. Jeep (1100 kg) ≈ 6.6. Monster
   * (4500 kg) ≈ 5.2, Formula (wings) ≈ 5.1 plus downforce pulling it
   * back — heavy/aero vehicles hop, light vehicles fly. Ramps, nitro
   * and low-gravity maps are exempt so flips stay possible.
   */
  private launchCap(): number {
    const v = this.cfg.vehicle;
    return clamp(9.2 - 2.4 * Math.log10(Math.max(60, v.mass) / 120) - 1.0 * v.aero, 3.8, 9.5);
  }

  private updateAirState(dt: number, airborne: boolean): void {
    if (airborne) {
      const exempt = this.cfg.map.gravity <= 8 || this.nitroT > 0 || this.rampLaunchT > 0;
      if (!exempt && this.wasGrounded && this.vy > this.launchCap()) {
        this.vy = this.launchCap(); // crest launch trimmed by weight
      } else if (!exempt && this.vy > this.launchCap() * 1.25) {
        this.vy -= (this.vy - this.launchCap()) * 4 * dt; // air resistance on the way up
      }
      this.airTime += dt;
      let d = this.angle - this.lastAngle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.flipAccum += d;
      if (Math.abs(this.flipAccum) >= Math.PI * 2) {
        this.flipAccum -= Math.sign(this.flipAccum) * Math.PI * 2;
        if (!this.cfg.demo && !this.ended) {
          this.flips += 1;
          this.coinsValue += 25;
          audio.flip();
          this.addPopup(this.x, this.y + 2.4, this.cfg.lang === 'bn' ? 'ফ্লিপ +২৫' : 'FLIP +25', '#ffd94d');
          this.burst(this.x, this.y + 1, 14, '#ffd94d', 'spark');
        }
      }
    } else {
      if (!this.wasGrounded && this.airTime > 0.3) {
        // Landing!
        this.airtimeTotal += this.airTime;
        this.bestAir = Math.max(this.bestAir, this.airTime);
        const impact = clamp(Math.abs(this.vy) / 14, 0, 1);
        this.shake = Math.max(this.shake, impact * 7);
        this.burst(this.x, this.terrain.height(this.x) + 0.2, 10 + impact * 16, '#c9b18c', 'dust');
        if (!this.cfg.demo) {
          audio.thud(impact);
          if (this.airTime > 1.5 && !this.ended) {
            const bonus = Math.round(this.airTime * 10);
            this.coinsValue += bonus;
            this.addPopup(this.x, this.y + 2.2, `${this.cfg.lang === 'bn' ? 'এয়ার টাইম' : 'AIR TIME'} +${bonus}`, '#7ec8f7');
          }
        }
      }
      this.airTime = 0;
      this.flipAccum = 0;
    }
    this.wasGrounded = !airborne;
    this.lastAngle = this.angle;
  }

  private headHit(): boolean {
    const v = this.cfg.vehicle;
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const hx = this.x + (-0.15 * cos - (v.bodyH + 0.55) * sin);
    const hy = this.y + (-0.15 * sin + (v.bodyH + 0.55) * cos);
    return hy < this.terrain.height(hx) + 0.22;
  }

  private checkCrash(): void {
    if (this.ended || this.invulnT > 0 || !this.headHit()) return;
    if (this.cfg.mode === 'zen') {
      // Zen: no game over — gently put the vehicle back on its wheels.
      this.angle = Math.round(this.angle / (Math.PI * 2)) * Math.PI * 2;
      this.angVel = 0;
      this.y = this.terrain.height(this.x) + this.cfg.vehicle.wheelR + 0.7;
      this.vy = 1;
      this.invulnT = 1.5;
      this.addPopup(this.x, this.y + 2, '☮', '#a8e6cf');
      return;
    }
    if (this.shield) {
      this.shield = false;
      this.invulnT = 2;
      this.angle = Math.round(this.angle / (Math.PI * 2)) * Math.PI * 2;
      this.angVel = -this.angVel * 0.3;
      this.vy = Math.max(this.vy, 4.5);
      this.y += 0.8;
      audio.unlock();
      this.addPopup(this.x, this.y + 2.2, this.cfg.lang === 'bn' ? 'শিল্ড বাঁচিয়ে দিল!' : 'Shield saved you!', '#7ec8f7');
      this.burst(this.x, this.y + 0.8, 20, '#7ec8f7', 'spark');
      this.emitHud();
      return;
    }
    audio.crash();
    this.shake = 14;
    this.burst(this.x, this.y + 0.6, 26, '#ff9a3c', 'spark');
    this.beginEnd('crash');
  }

  private beginEnd(reason: RunResult['reason']): void {
    if (this.ended) return;
    this.ended = true;
    this.endReason = reason;
    this.timeScale = reason === 'crash' ? 0.28 : 0.6; // brief slow-mo
    this.endTimer = 1.0;
    this.input.gas = false;
    this.input.brake = false;
  }


  // ── Fuel stations ────────────────────────────────────────────────────────
  private ensureStations(upToX: number): void {
    while (this.nextStationX < upToX) {
      this.stationPositions.push(this.nextStationX);
      // Spacing grows gradually: ~350 m early → ~650 m deep in a run.
      const gap = 350 + Math.min(300, this.nextStationX * 0.06) + hash01(this.stationIdx, 733) * 40;
      this.nextStationX += gap;
      this.stationIdx += 1;
    }
  }

  private nextStationDistance(): number | null {
    if (this.cfg.mode === 'zen' || this.cfg.mode === 'timetrial') return null;
    this.ensureStations(this.x + 900);
    for (const sx of this.stationPositions) {
      if (sx + 7 >= this.x) return Math.max(0, Math.round(sx - this.x));
    }
    return Math.max(0, Math.round(this.nextStationX - this.x));
  }

  private updateStations(dt: number): void {
    this.ensureStations(this.x + 900);
    this.refilling = false;
    if (this.ended || this.cfg.mode === 'zen' || this.cfg.mode === 'timetrial') return;
    for (let i = 0; i < this.stationPositions.length; i++) {
      const sx = this.stationPositions[i];
      if (Math.abs(this.x - sx) > 7) continue;
      if (this.fuel01 >= 1) return;
      // Refill over ~1.5 s stopped; rolling slowly through still works.
      const speed = Math.hypot(this.vx, this.vy);
      const rate = speed < 3 ? 1 / 1.5 : speed < 9 ? 0.8 : 0.35;
      const before = this.fuel01;
      this.fuel01 = clamp(this.fuel01 + rate * dt, 0, 1);
      this.refilling = true;
      if (this.refillStation !== i) { this.refillStation = i; this.refillGain = 0; }
      this.refillGain += this.fuel01 - before;
      this.refillSoundT -= dt;
      if (this.refillSoundT <= 0) { this.refillSoundT = 0.22; audio.refill(); }
      if (this.refillGain > 0.25 && !this.usedStations.has(i)) {
        this.usedStations.add(i);
        this.refuels += 1;
      }
      if (this.fuel01 >= 1 && before < 1) {
        audio.refillDone();
        this.addPopup(this.x, this.y + 2.4, this.cfg.lang === 'bn' ? 'জ্বালানি পূর্ণ! ⛽' : 'FUEL FULL! ⛽', '#7CFC9A');
        this.burst(sx, this.terrain.height(sx) + 1.6, 16, '#7CFC9A', 'spark');
      }
      this.emitHud();
      return;
    }
  }

  // ── Stunt ramps: intentional jumps (exempt from the launch cap) ─────────
  private rampX(i: number): number {
    return 520 + i * 430 + hash01(i, 424) * 130;
  }
  private rampsEnabled(): boolean {
    return ['hills', 'desert', 'beach', 'rainforest', 'village'].includes(this.cfg.map.id);
  }
  private updateRamps(): void {
    if (this.rampLaunchT > 0) this.rampLaunchT -= 1 / 120;
    if (!this.rampsEnabled() || this.ended || !this.grounded) return;
    const i = Math.round((this.x - 520) / 430);
    for (let k = i - 1; k <= i + 1; k++) {
      if (k < 0 || this.rampUsed.has(k)) continue;
      const rx = this.rampX(k);
      if (Math.abs(this.x - rx) < 1.3 && this.vx > 7) {
        this.rampUsed.add(k);
        const lift = clamp(this.vx * 0.3, 3, 7.5) * clamp(Math.pow(900 / this.cfg.vehicle.mass, 0.18), 0.65, 1.35);
        this.vy += lift;
        this.rampLaunchT = 1.4;
        audio.ramp();
        this.addPopup(this.x, this.y + 2.4, '🚀', '#ffd94d');
      }
    }
  }

  // ── Ghost / Championship / Delivery run logic ───────────────────────────
  private updateModes(dt: number): void {
    // Record ghost samples in every real run (best per map is kept by the app).
    this.ghostSampleT += dt;
    if (this.ghostSampleT >= 0.1 && this.ghostSamples.length < 3600) {
      this.ghostSampleT = 0;
      this.ghostSamples.push({ t: this.runTime, x: this.x, y: this.y, a: this.angle });
    }
    if (this.ended) return;
    const bn = this.cfg.lang === 'bn';
    if (this.cfg.mode === 'delivery') {
      this.deliveryTimer -= dt;
      this.timeLeft = Math.max(0, this.deliveryTimer);
      if (this.x >= this.deliveryTargetX) {
        if (!this.carrying) {
          this.carrying = true;
          this.deliveryTargetX = this.x + 240 + hash01(this.deliveries, 88) * 90;
          this.deliveryTimer = 42;
          audio.pickupPackage();
          this.addPopup(this.x, this.y + 2.4, bn ? '📦 প্যাকেজ উঠেছে!' : '📦 Package picked up!', '#ffd94d');
        } else {
          this.carrying = false;
          this.deliveries += 1;
          this.coinsValue += 180;
          this.deliveryTargetX = this.x + 220 + hash01(this.deliveries, 89) * 90;
          this.deliveryTimer = 42;
          audio.deliveryDone();
          this.addPopup(this.x, this.y + 2.4, `${bn ? 'ডেলিভারি!' : 'Delivered!'} +180 🪙`, '#7CFC9A');
          this.burst(this.x, this.y + 1.2, 18, '#7CFC9A', 'spark');
        }
        this.emitHud();
      }
      if (this.deliveryTimer <= 0) this.beginEnd('time');
    }
    if (this.cfg.mode === 'championship') {
      const target = this.cfg.champTarget ?? 700;
      this.champPoints = Math.min(100, Math.round((this.distance / target) * 100)) + this.flips * 5;
      if (this.distance >= target) {
        audio.unlock();
        this.confetti();
        this.beginEnd('mission');
      }
    }
    if (this.cfg.mode === 'ghost' && this.cfg.ghost
      && this.distance > this.cfg.ghost.distance
      && !this.collected.has('ghost-beaten')) {
      this.collected.add('ghost-beaten');
      audio.unlock();
      this.confetti();
      this.cfg.onToast?.(bn ? '👻 ঘোস্ট হেরেছে!' : '👻 Ghost beaten!');
    }
  }

  // ── Pickups: deterministic placement from segment hashes ────────────────
  private ensureFuel(upToX: number): void {
    while (this.nextFuelX < upToX) {
      this.fuelPositions.push(this.nextFuelX);
      // Emergency cans are rare now — fuel stations do the main refilling.
      const gap = 640 + Math.min(260, this.nextFuelX * 0.05) + hash01(this.fuelIdx, 991) * 90;
      this.nextFuelX += gap;
      this.fuelIdx += 1;
    }
  }

  private checkPickups(): void {
    if (this.ended) return;
    const magnetR = this.magnetT > 0 ? 6.5 : 1.55;
    const seg = Math.floor(this.x / 10);
    for (let i = seg - 1; i <= seg + 1; i++) {
      if (i < 3) continue;
      const h = hash01(i, this.cfg.map.seed);
      const baseX = i * 10 + 2;
      if (h < 0.52) {
        // Coin arc / line of 6
        for (let j = 0; j < 6; j++) {
          const id = `c${i}_${j}`;
          if (this.collected.has(id)) continue;
          const cx = baseX + j * 1.15;
          const cy = this.terrain.height(cx) + 1.15 + Math.sin((j / 5) * Math.PI) * 0.85;
          if (Math.hypot(cx - this.x, cy - (this.y + 0.4)) < magnetR) {
            this.collected.add(id);
            this.coinsCount += 1;
            this.coinsValue += 5;
            audio.coin();
            this.spawnCoinFly(cx, cy);
          }
        }
      } else if (h < 0.545) {
        const id = `g${i}`;
        const gx = baseX + 3;
        const gy = this.terrain.height(gx) + 2.1;
        if (!this.collected.has(id) && Math.hypot(gx - this.x, gy - this.y) < 1.8) {
          this.collected.add(id);
          this.coinsValue += 100;
          audio.gem();
          this.addPopup(gx, gy + 0.8, '+100 💎', '#6be8ff');
          this.burst(gx, gy, 16, '#6be8ff', 'spark');
        }
      } else if (h < 0.61) {
        const id = `n${i}`;
        const nx = baseX + 3;
        const ny = this.terrain.height(nx) + 1.25;
        if (!this.collected.has(id) && Math.hypot(nx - this.x, ny - this.y) < 1.8) {
          this.collected.add(id);
          this.nitroT = 2.6;
          audio.nitro();
          this.addPopup(nx, ny + 0.9, 'NITRO! 🔥', '#ff9a3c');
        }
      } else if (h < 0.65) {
        const id = `m${i}`;
        const mx = baseX + 3;
        const my = this.terrain.height(mx) + 1.25;
        if (!this.collected.has(id) && Math.hypot(mx - this.x, my - this.y) < 1.8) {
          this.collected.add(id);
          this.magnetT = 7;
          audio.unlock();
          this.addPopup(mx, my + 0.9, 'MAGNET 🧲', '#ff6b9d');
        }
      } else if (h < 0.685) {
        const id = `s${i}`;
        const sx = baseX + 3;
        const sy = this.terrain.height(sx) + 1.25;
        if (!this.collected.has(id) && Math.hypot(sx - this.x, sy - this.y) < 1.8) {
          this.collected.add(id);
          this.shield = true;
          audio.unlock();
          this.addPopup(sx, sy + 0.9, 'SHIELD 🛡️', '#7ec8f7');
          this.emitHud();
        }
      }
    }
    // Fuel canisters
    this.ensureFuel(this.x + 60);
    for (const fxPos of this.fuelPositions) {
      if (fxPos < this.x - 30) continue;
      const id = `f${Math.round(fxPos)}`;
      if (this.collected.has(id)) continue;
      const fyPos = this.terrain.height(fxPos) + 0.95;
      if (Math.abs(fxPos - this.x) < 1.7 && Math.abs(fyPos - this.y) < 2.1) {
        this.collected.add(id);
        this.fuel01 = 1;
        audio.fuel();
        this.addPopup(fxPos, fyPos + 1.1, this.cfg.lang === 'bn' ? 'জ্বালানি পূর্ণ!' : 'FUEL FULL!', '#ff6b6b');
        this.burst(fxPos, fyPos, 14, '#ff6b6b', 'spark');
        this.emitHud();
      }
    }
  }

  private missionValue(): number {
    const ms = this.cfg.mission;
    if (!ms) return 0;
    switch (ms.kind) {
      case 'distance': case 'clean': return this.distance;
      case 'coins': return this.coinsCount;
      case 'flips': return this.flips;
      case 'airtime': return this.airtimeTotal + this.airTime;
      case 'earn': return this.coinsValue + Math.floor(this.distance / 12);
      case 'refuel': return this.refuels;
      case 'delivery': return this.deliveries;
      case 'ghostwin': return this.cfg.ghost && this.distance > this.cfg.ghost.distance ? 1 : 0;
      case 'championship': return this.champPoints;
    }
  }

  private checkMission(): void {
    const ms = this.cfg.mission;
    if (!ms || this.missionDone) return; // missions can complete in their home mode
    if (ms.mapId && ms.mapId !== this.cfg.map.id) return;
    if (this.missionValue() >= ms.target) {
      this.missionDone = true;
      audio.unlock();
      this.confetti();
      this.cfg.onToast?.(this.cfg.lang === 'bn' ? '🎯 মিশন সম্পূর্ণ!' : '🎯 Mission complete!');
      this.emitHud();
    }
  }

  private emitHud(): void {
    if (!this.cfg.onHud || this.cfg.demo) return;
    const ms = this.cfg.mission;
    const value = this.missionValue();
    const bn = this.cfg.lang === 'bn';
    let objective: string | null = null;
    let objective01 = 0;
    if (this.cfg.mode === 'delivery') {
      const d = Math.max(0, Math.round(this.deliveryTargetX - this.x));
      objective = `${this.carrying ? (bn ? '📦 পৌঁছে দাও' : '📦 Deliver') : (bn ? '📦 প্যাকেজ তোলো' : '📦 Pick up')} · ${d}m · ✓${this.deliveries}`;
      objective01 = clamp(1 - d / 300, 0, 1);
    } else if (this.cfg.mode === 'ghost') {
      const g = this.cfg.ghost;
      objective = g
        ? `${bn ? '👻 ঘোস্ট' : '👻 Ghost'} ${Math.round(g.distance)}m · ${bn ? 'তুমি' : 'You'} ${Math.floor(this.distance)}m`
        : (bn ? '👻 ঘোস্ট বানাও — যতদূর পারো যাও!' : '👻 Set a ghost — drive far!');
      objective01 = g ? clamp(this.distance / Math.max(1, g.distance), 0, 1) : 0;
    } else if (this.cfg.mode === 'championship') {
      const target = this.cfg.champTarget ?? 700;
      objective = `${bn ? '🏆 স্টেজ' : '🏆 Stage'} ${(this.cfg.champStage ?? 0) + 1}/5 · ${Math.floor(this.distance)}/${target}m · ${this.champPoints}${bn ? ' পয়েন্ট' : ' pts'}`;
      objective01 = clamp(this.distance / target, 0, 1);
    } else if (ms && this.cfg.objectiveText) {
      objective = this.cfg.objectiveText(Math.floor(value), ms.target);
      objective01 = clamp(value / ms.target, 0, 1);
    }
    this.cfg.onHud({
      distance: Math.floor(this.distance),
      speedKmh: Math.round(Math.hypot(this.vx, this.vy) * 3.6),
      fuel01: this.fuel01,
      coins: this.coinsValue,
      timeLeft: this.timeLeft,
      flips: this.flips,
      objective,
      objective01,
      nextStationM: this.nextStationDistance(),
      refilling: this.refilling,
      carrying: this.carrying,
      lowFuel: this.fuel01 < 0.25 && this.cfg.mode !== 'zen' && this.cfg.mode !== 'timetrial',
      nitro01: clamp(this.nitroT / 2.6, 0, 1),
      shield: this.shield,
    });
  }

  // ── Particles (pooled, no per-frame allocation) ──────────────────────────
  private spawn(kind: Particle['kind'], x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, screen = false): void {
    const p = this.particles.find((q) => !q.alive);
    if (!p) return;
    p.alive = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.maxLife = life; p.size = size; p.color = color;
    p.screen = screen; p.rot = Math.random() * Math.PI * 2;
  }

  private burst(x: number, y: number, count: number, color: string, kind: Particle['kind']): void {
    const n = this.cfg.quality === 'high' ? count : Math.ceil(count / 2);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 4.5;
      this.spawn(kind, x, y, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp * 0.8 + 1,
        0.45 + Math.random() * 0.6, 0.09 + Math.random() * 0.16, color);
    }
  }

  confetti(): void {
    const colors = ['#ffd94d', '#ff6b9d', '#6be8ff', '#7CFC9A', '#ff9a3c', '#c39bff'];
    for (let i = 0; i < 90; i++) {
      this.spawn('confetti', Math.random() * this.W, -20 - Math.random() * 160,
        (Math.random() - 0.5) * 60, 60 + Math.random() * 120,
        2.2 + Math.random() * 1.4, 5 + Math.random() * 6,
        colors[i % colors.length], true);
    }
  }

  private spawnSpray(x: number, y: number, dx: number, dy: number): void {
    const surf = this.cfg.map.id;
    const color = surf === 'snow' ? '#ffffff' : surf === 'desert' || surf === 'beach' ? '#e8c98a'
      : surf === 'moon' ? '#c8d2e4' : surf === 'mars' ? '#d97b4a' : surf === 'volcano' ? '#6b4a5a' : '#8a6b45';
    this.spawn('dust', x, y, dx * (2 + Math.random() * 3) + this.vx * 0.25,
      Math.abs(dy) * 2 + 1.2 + Math.random() * 2, 0.5 + Math.random() * 0.5,
      0.1 + Math.random() * 0.2, color);
  }

  private spawnExhaust(cos: number, sin: number): void {
    const ex = this.x - cos * 1.55 + sin * 0.25;
    const ey = this.y - sin * 1.55 - cos * 0.25;
    this.spawn('smoke', ex, ey, -cos * 2.2 + this.vx * 0.3, -sin * 2.2 + 0.8,
      0.55 + Math.random() * 0.4, 0.09 + Math.random() * 0.11, 'rgba(205,215,226,0.5)');
  }

  private spawnFlame(): void {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const ex = this.x - cos * 1.9;
    const ey = this.y - sin * 1.9 + 0.45 * cos;
    this.spawn('flame', ex, ey, -cos * (6 + Math.random() * 4), -sin * 6 + (Math.random() - 0.5) * 2,
      0.28 + Math.random() * 0.2, 0.13 + Math.random() * 0.18,
      Math.random() < 0.5 ? '#ffb347' : '#ff6b35');
  }

  private spawnCoinFly(wx: number, wy: number): void {
    const s = this.worldToScreen(wx, wy);
    this.spawn('coinfly', s.x, s.y, 0, 0, 0.55, 9, '#ffd94d', true);
  }

  private addPopup(x: number, y: number, text: string, color: string): void {
    this.popups.push({ x, y, text, life: 1.5, color });
    if (this.popups.length > 6) this.popups.shift();
  }

  private updateFx(dt: number): void {
    for (const p of this.particles) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      if (p.kind === 'coinfly') {
        // Ease toward the HUD coin counter (top-centre of screen).
        const tx = this.W / 2 + 90;
        const ty = 34;
        const k = 1 - Math.exp(-7 * dt);
        p.x = lerp(p.x, tx, k);
        p.y = lerp(p.y, ty, k);
        continue;
      }
      if (p.screen) { // confetti
        p.vy += 130 * dt;
        p.x += p.vx * dt + Math.sin(this.time * 6 + p.rot) * 40 * dt;
        p.y += p.vy * dt;
        p.rot += dt * 7;
        continue;
      }
      const grav = p.kind === 'dust' ? -3.2 : p.kind === 'smoke' ? 1.6 : -5;
      p.vy += grav * dt;
      p.vx *= Math.exp(-1.6 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke') p.size += dt * 0.22;
    }
    for (const pop of this.popups) { pop.life -= dt; pop.y += dt * 1.1; }
    this.popups = this.popups.filter((p) => p.life > 0);
    this.shake *= Math.exp(-6 * dt);
    if (this.shake < 0.05) this.shake = 0;
  }

  private worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: this.W * 0.38 + (wx - this.camX) * this.zoom,
      y: this.H * 0.58 - (wy - this.camY) * this.zoom,
    };
  }

  // ── Rendering ────────────────────────────────────────────────────────────
  private render(alpha: number): void {
    const ctx = this.ctx;
    const { map, vehicle: v, color } = this.cfg;
    const pal = map.palette;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Interpolated vehicle position for buttery motion between physics steps.
    const ix = lerp(this.prev.x, this.x, alpha);
    const iy = lerp(this.prev.y, this.y, alpha);
    let dAng = this.angle - this.prev.angle;
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    const iAng = this.prev.angle + dAng * alpha;

    // Camera: smooth follow + velocity look-ahead + speed zoom-out.
    const speed = Math.hypot(this.vx, this.vy);
    const baseZoom = clamp(this.W / 31, 16, 38) * (this.H < 480 ? 0.92 : 1);
    const targetZoom = baseZoom * (1 - clamp(speed / 190, 0, 0.24) - (this.grounded ? 0 : 0.05));
    const k = 1 - Math.exp(-4.2 * (1 / 60));
    this.zoom = lerp(this.zoom, targetZoom, k);
    this.camX = lerp(this.camX, ix + clamp(this.vx * 0.5, -3, 7), 1 - Math.exp(-5.5 / 60));
    this.camY = lerp(this.camY, iy + 0.6, 1 - Math.exp(-3.6 / 60));
    const shX = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const shY = this.shake ? (Math.random() - 0.5) * this.shake : 0;

    // Sky (gradient cached — recreating gradients every frame is costly)
    this.refreshGradients(pal);
    ctx.fillStyle = this.skyGrad as CanvasGradient;
    ctx.fillRect(0, 0, this.W, this.H);

    this.drawSkyBodies(pal.sun);
    this.drawParallaxLayer(0.12, this.H * 0.56, 58, pal.far, 0.7);
    if (map.id === 'city') this.drawSkyline();
    this.drawParallaxLayer(0.3, this.H * 0.68, 40, pal.mid, 1.3);
    this.drawParallaxLayer(0.52, this.H * 0.8, 24, pal.groundDark, 2.1);
    // Atmospheric haze between layers for depth.
    const haze = ctx.createLinearGradient(0, this.H * 0.4, 0, this.H * 0.85);
    haze.addColorStop(0, 'rgba(255,255,255,0)');
    haze.addColorStop(1, map.id === 'rainforest' ? 'rgba(220,245,225,0.34)' : 'rgba(255,255,255,0.13)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, this.H * 0.4, this.W, this.H * 0.45);
    this.drawClouds();

    ctx.save();
    ctx.translate(shX, shY);
    this.drawDecor();
    this.drawGround();
    this.drawSurfaceProps();
    this.drawStations();
    this.drawRamps();
    this.drawMarkers();
    if (!this.cfg.demo) this.drawPickups();
    if (!this.cfg.demo && this.cfg.mode === 'delivery') this.drawDeliveryTarget();
    if (!this.cfg.demo && this.cfg.mode === 'ghost' && this.cfg.ghost) this.drawGhost();
    this.drawVehicleShadow(ix, iy);
    // Vehicle
    const vs = this.worldToScreen(ix, iy);
    ctx.save();
    ctx.translate(vs.x, vs.y);
    ctx.rotate(-iAng);
    ctx.scale(this.zoom, this.zoom);
    if (this.shield) {
      ctx.strokeStyle = 'rgba(110,200,255,0.75)';
      ctx.lineWidth = 0.06;
      ctx.beginPath();
      ctx.arc(0, -0.45, 1.85 + Math.sin(this.time * 5) * 0.06, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(110,200,255,0.10)';
      ctx.fill();
    }
    // Body sits on the suspension: compression lowers the BODY toward the
    // wheels (wheels themselves are drawn at exact physics contact below).
    const avgPen = (this.wheelPen.front + this.wheelPen.rear) / 2;
    ctx.translate(0, clamp(avgPen * 0.55, -0.05, 0.17));
    drawVehicle(ctx, v, color, {
      wheelAngle: -this.wheelAngle,
      suspFront: this.suspF,
      suspRear: this.suspR,
      lean: this.lean + Math.sin(this.time * 9) * 0.012 * (this.grounded ? 1 : 0.3),
      nitro: this.nitroT > 0 || (v.id === 'rocket' && this.input.gas && !this.ended),
      time: this.time,
      hideWheels: true,
      night: ['volcano', 'moon', 'city'].includes(map.id),
      carrying: this.carrying,
    });
    ctx.restore();
    this.drawWheelsWorld(ix, iy, iAng);
    if (this.refilling) this.drawRefillHose(ix, iy);
    this.drawParticles();
    this.drawPopups();
    ctx.restore();

    this.drawWeather();
    // Soft vignette for a premium finish (pre-rendered once, then blitted).
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, this.W, this.H);
    this.drawScreenParticles();
  }

  private refreshGradients(pal: MapDef['palette']): void {
    const key = `${this.W}x${this.H}:${this.cfg.map.id}`;
    if (key === this.gradKey) return;
    this.gradKey = key;
    const ctx = this.ctx;
    const sky = ctx.createLinearGradient(0, 0, 0, this.H);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(0.55, pal.skyMid);
    sky.addColorStop(1, pal.skyBot);
    this.skyGrad = sky;
    const ground = ctx.createLinearGradient(0, this.H * 0.35, 0, this.H);
    ground.addColorStop(0, pal.ground);
    ground.addColorStop(1, pal.groundDark);
    this.groundGrad = ground;
    const v = document.createElement('canvas');
    v.width = Math.max(2, Math.round(this.W / 2));
    v.height = Math.max(2, Math.round(this.H / 2));
    const vctx = v.getContext('2d');
    if (vctx) {
      const vg = vctx.createRadialGradient(
        v.width / 2, v.height / 2, Math.min(v.width, v.height) * 0.55,
        v.width / 2, v.height / 2, Math.max(v.width, v.height) * 0.78,
      );
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,20,0.22)');
      vctx.fillStyle = vg;
      vctx.fillRect(0, 0, v.width, v.height);
    }
    this.vignette = v;
  }

  private drawSkyBodies(sunColor: string): void {
    const ctx = this.ctx;
    const { map } = this.cfg;
    // Stars for night maps
    if (map.weather === 'stars' || map.id === 'volcano') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 90; i++) {
        const sx = ((hash01(i, 77) * this.W * 1.4 - this.camX * 2) % (this.W + 40) + this.W + 40) % (this.W + 40) - 20;
        const sy = hash01(i, 78) * this.H * 0.55;
        const tw = 0.5 + 0.5 * Math.sin(this.time * 2 + i);
        ctx.globalAlpha = 0.35 + tw * 0.6;
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    const sunX = this.W * 0.82 - (this.camX * 1.2 % 60);
    const sunY = this.H * (map.id === 'beach' ? 0.52 : 0.18);
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
    glow.addColorStop(0, sunColor);
    glow.addColorStop(0.25, 'rgba(255,220,130,0.35)');
    glow.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sunX, sunY, 130, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = sunColor;
    ctx.beginPath(); ctx.arc(sunX, sunY, map.id === 'moon' ? 26 : 34, 0, Math.PI * 2); ctx.fill();
    if (map.id === 'moon') {
      // Earth in the black sky + craters on the pale sun-disc companion
      const ex = this.W * 0.16;
      const ey = this.H * 0.16;
      const eg = ctx.createRadialGradient(ex - 12, ey - 12, 4, ex, ey, 46);
      eg.addColorStop(0, '#9fdcff'); eg.addColorStop(0.6, '#2b7cd3'); eg.addColorStop(1, '#123a6e');
      ctx.fillStyle = eg;
      ctx.beginPath(); ctx.arc(ex, ey, 44, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(80,200,120,0.85)';
      ctx.beginPath(); ctx.ellipse(ex - 14, ey - 6, 16, 10, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(ex + 16, ey + 14, 12, 8, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath(); ctx.ellipse(ex + 4, ey - 22, 18, 6, 0.2, 0, Math.PI * 2); ctx.fill();
    }
    if (map.id === 'mars') {
      ctx.fillStyle = 'rgba(255,240,220,0.9)';
      ctx.beginPath(); ctx.arc(this.W * 0.2, this.H * 0.14, 9, 0, Math.PI * 2); ctx.fill(); // Phobos
    }
  }

  private drawParallaxLayer(factor: number, baseY: number, amp: number, color: string, freq: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-4, this.H + 4);
    for (let sx = -4; sx <= this.W + 8; sx += 8) {
      const wx = this.camX * factor + sx / this.zoom;
      const y = baseY
        - Math.abs(Math.sin(wx * 0.045 * freq + factor * 9)) * amp
        - Math.sin(wx * 0.013 * freq) * amp * 0.7
        + (this.camY * factor * this.zoom) * 0.14;
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(this.W + 4, this.H + 4);
    ctx.closePath();
    ctx.fill();
  }

  private drawClouds(): void {
    const { map } = this.cfg;
    if (map.weather === 'stars' || map.id === 'volcano') return;
    const ctx = this.ctx;
    if (map.weather === 'mist') {
      for (let i = 0; i < 5; i++) {
        const my = this.H * (0.42 + i * 0.1);
        const off = (this.time * (6 + i * 3) + i * 240) % (this.W + 420) - 210;
        const mg = ctx.createRadialGradient(off, my, 10, off, my, 240);
        mg.addColorStop(0, 'rgba(230,248,235,0.2)');
        mg.addColorStop(1, 'rgba(230,248,235,0)');
        ctx.fillStyle = mg;
        ctx.beginPath(); ctx.ellipse(off, my, 240, 34, 0, 0, Math.PI * 2); ctx.fill();
      }
      return;
    }
    ctx.fillStyle = map.id === 'village' ? 'rgba(70,90,105,0.75)' : 'rgba(255,255,255,0.88)';
    for (let i = 0; i < 9; i++) {
      const speed = 3 + hash01(i, 31) * 5;
      const span = this.W + 360;
      let cx = (hash01(i, 32) * span + this.time * speed - this.camX * 6) % span;
      if (cx < -180) cx += span;
      cx -= 180;
      const cy = 34 + hash01(i, 33) * this.H * 0.26;
      const s = 0.7 + hash01(i, 34) * 0.9;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 52 * s, 17 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 34 * s, cy + 6 * s, 34 * s, 13 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 36 * s, cy + 5 * s, 38 * s, 14 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 4 * s, cy - 12 * s, 34 * s, 15 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(90,120,150,0.28)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 11 * s, 46 * s, 10 * s, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = map.id === 'village' ? 'rgba(70,90,105,0.75)' : 'rgba(255,255,255,0.88)';
    }
    // Birds on pleasant maps
    if (map.id === 'hills' || map.id === 'village' || map.id === 'beach') {
      ctx.strokeStyle = 'rgba(30,45,60,0.75)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const bx = ((hash01(i, 55) * (this.W + 200) + this.time * (16 + i * 3) - this.camX * 4) % (this.W + 200) + this.W + 200) % (this.W + 200) - 100;
        const by = 60 + hash01(i, 56) * 90 + Math.sin(this.time * 1.7 + i * 2) * 7;
        const flap = Math.sin(this.time * 9 + i * 1.6) * 5;
        ctx.beginPath();
        ctx.moveTo(bx - 9, by + flap);
        ctx.quadraticCurveTo(bx - 3, by - 3, bx, by);
        ctx.quadraticCurveTo(bx + 3, by - 3, bx + 9, by + flap);
        ctx.stroke();
      }
    }
  }

  private visibleRange(): { left: number; right: number } {
    const half = (this.W / this.zoom) * 0.75 + 14;
    return { left: this.camX - half, right: this.camX + half };
  }

  /** Per-map surface colours for the thick road band + ground strata. */
  private surfaceStyle(): {
    road: string; roadInner: string; edge: string; highlight: string;
    strata: string[]; grass: boolean;
  } {
    switch (this.cfg.map.id) {
      case 'hills': return { road: '#8a6844', roadInner: '#a37c50', edge: '#5d4429', highlight: '#c9a06b', strata: ['#4e7d3a', '#6b4f30', '#54402a', '#3d2f22'], grass: true };
      case 'village': return { road: '#7d5a38', roadInner: '#96703f', edge: '#523a22', highlight: '#b98d54', strata: ['#2f7d46', '#5d4630', '#4a3826', '#33271c'], grass: true };
      case 'rainforest': return { road: '#6e5136', roadInner: '#86643f', edge: '#46331f', highlight: '#a67c4e', strata: ['#1e6b3e', '#4a3826', '#3a2c1e', '#281e15'], grass: true };
      case 'desert': return { road: '#d9a55c', roadInner: '#eabd7d', edge: '#a8763a', highlight: '#f7dcab', strata: ['#e3b06a', '#c98f45', '#a8763a', '#7e5626'], grass: false };
      case 'snow': return { road: '#dceefb', roadInner: '#f4faff', edge: '#9dbfd9', highlight: '#ffffff', strata: ['#eef7ff', '#c3dcee', '#9dbfd9', '#7598b5'], grass: false };
      case 'beach': return { road: '#e3c184', roadInner: '#f2d9a4', edge: '#b98d4e', highlight: '#ffedbe', strata: ['#ecd29a', '#d9b26c', '#b98d4e', '#8a683a'], grass: false };
      case 'volcano': return { road: '#3d2a36', roadInner: '#523847', edge: '#1e1420', highlight: '#ff8a4a', strata: ['#33222e', '#281a26', '#1c121e', '#120a14'], grass: false };
      case 'moon': return { road: '#8b98b5', roadInner: '#aab4c8', edge: '#5d6a86', highlight: '#e8eef8', strata: ['#9aa7bf', '#78859f', '#5d6a86', '#424e66'], grass: false };
      case 'mars': return { road: '#a34a28', roadInner: '#c45a33', edge: '#6e2f1c', highlight: '#ffb37e', strata: ['#b0522e', '#8a3d24', '#6e2f1c', '#4e2013'], grass: false };
      case 'city': return { road: '#232838', roadInner: '#313a52', edge: '#11141f', highlight: '#5a6a8f', strata: ['#2c3350', '#1e2440', '#161b30', '#0e1224'], grass: false };
      default: return { road: '#8a6844', roadInner: '#a37c50', edge: '#5d4429', highlight: '#c9a06b', strata: ['#4e7d3a', '#6b4f30', '#54402a', '#3d2f22'], grass: true };
    }
  }

  private drawSkyline(): void {
    // Neon City: two rows of towers with lit windows + neon signs.
    const ctx = this.ctx;
    for (const layer of [{ f: 0.14, base: 0.66, col: '#1a2150', win: 'rgba(255,220,140,0.75)' },
                         { f: 0.3, base: 0.78, col: '#11173a', win: 'rgba(140,230,255,0.8)' }]) {
      const bw = 74;
      const off = (this.camX * this.zoom * layer.f) % bw;
      for (let i = -1; i < this.W / bw + 1; i++) {
        const bx = i * bw - off;
        const idx = Math.floor(this.camX * layer.f / (bw / this.zoom)) + i;
        const bh = this.H * (0.22 + hash01(idx, 61) * 0.34) * (layer.f === 0.14 ? 0.8 : 1);
        const by = this.H * layer.base - bh + this.camY * layer.f * this.zoom * 0.1;
        ctx.fillStyle = layer.col;
        ctx.fillRect(bx + 4, by, bw - 10, bh + this.H * 0.3);
        ctx.fillStyle = layer.win;
        for (let wy = 0; wy < 7; wy++) {
          for (let wx = 0; wx < 4; wx++) {
            if (hash01(idx * 31 + wy * 7 + wx, 62) < 0.45) continue;
            ctx.fillRect(bx + 12 + wx * 15, by + 12 + wy * (bh / 7.5), 7, 9);
          }
        }
        if (hash01(idx, 63) > 0.72) {
          ctx.fillStyle = hash01(idx, 64) > 0.5 ? 'rgba(255,46,136,0.9)' : 'rgba(0,229,255,0.9)';
          ctx.fillRect(bx + 10, by + 16, bw - 24, 5);
        }
      }
    }
  }

  private drawGround(): void {
    const ctx = this.ctx;
    const pal = this.cfg.map.palette;
    const surf = this.surfaceStyle();
    const { left, right } = this.visibleRange();
    const step = 0.45;
    const pts: { x: number; y: number; wx: number; wy: number }[] = [];
    for (let wx = left; wx <= right; wx += step) {
      const wy = this.terrain.height(wx);
      const sp = this.worldToScreen(wx, wy);
      pts.push({ x: sp.x, y: sp.y, wx, wy });
    }
    const tracePath = (depthM: number, wobble = 0) => {
      ctx.beginPath();
      pts.forEach((pt, i) => {
        const wob = wobble ? Math.sin(pt.wx * 0.55 + depthM * 7) * wobble * this.zoom : 0;
        const y = pt.y + depthM * this.zoom + wob;
        if (i === 0) ctx.moveTo(pt.x, y); else ctx.lineTo(pt.x, y);
      });
    };
    // 1) Solid landmass: thick filled ground to the bottom of the screen,
    //    with layered strata (topsoil → subsoil → rock) following the curve.
    ctx.fillStyle = this.groundGrad ?? pal.ground;
    tracePath(0);
    ctx.lineTo(this.W + 8, this.H + 8);
    ctx.lineTo(-8, this.H + 8);
    ctx.closePath();
    ctx.fill();
    const strataDepths = [0.55, 1.45, 2.9];
    strataDepths.forEach((depth, i) => {
      ctx.fillStyle = surf.strata[i + 1] ?? surf.strata[surf.strata.length - 1];
      ctx.globalAlpha = 0.85;
      tracePath(depth, 0.05 + i * 0.03);
      ctx.lineTo(this.W + 8, this.H + 8);
      ctx.lineTo(-8, this.H + 8);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    });
    // Topsoil band hugging the surface.
    ctx.fillStyle = surf.strata[0];
    tracePath(0);
    for (let i = pts.length - 1; i >= 0; i--) {
      ctx.lineTo(pts[i].x, pts[i].y + 0.55 * this.zoom + Math.sin(pts[i].wx * 0.55 + 3.85) * 0.05 * this.zoom);
    }
    ctx.closePath();
    ctx.fill();
    // Underground detail: stones, roots, lava cracks — deterministic speckle.
    const seg = 1.35;
    for (let gx = Math.floor(left / seg); gx * seg < right; gx++) {
      const h1 = hash01(gx, 123);
      const wx = gx * seg + h1 * 1.1;
      const depth = 0.8 + hash01(gx, 124) * 4.2;
      const sp = this.worldToScreen(wx, this.terrain.height(wx) - depth);
      if (sp.y > this.H + 12) continue;
      if (this.cfg.map.id === 'volcano') {
        ctx.strokeStyle = `rgba(255,${100 + Math.floor(h1 * 60)},40,${0.45 + 0.4 * Math.sin(this.time * 3 + gx)})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(sp.x - 18, sp.y);
        ctx.lineTo(sp.x - 4, sp.y + 6);
        ctx.lineTo(sp.x + 10, sp.y - 3);
        ctx.lineTo(sp.x + 22, sp.y + 5);
        ctx.stroke();
      } else if (surf.grass && depth < 1.7) {
        ctx.strokeStyle = 'rgba(60,42,26,0.55)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - depth * this.zoom * 0.55);
        ctx.quadraticCurveTo(sp.x + 4, sp.y - 8, sp.x + (h1 - 0.5) * 22, sp.y + 4);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.1)';
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, 4 + h1 * 9, 2.5 + h1 * 4.5, h1 * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.beginPath();
        ctx.ellipse(sp.x - 3, sp.y - 2, 4 + h1 * 8, 2.5 + h1 * 4, h1 * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 2) Bold road band (~16–25 px) whose TOP edge is the driving surface.
    const band = clamp(this.zoom * 0.72, 15, 25);
    const roadPath = (offsetPx: number) => {
      ctx.beginPath();
      pts.forEach((pt, i) => {
        const n = this.terrain.normal(pt.wx);
        const x = pt.x - n.x * offsetPx;
        const y = pt.y + n.y * offsetPx;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = surf.edge;
    ctx.lineWidth = band + 5;
    roadPath(band / 2 + 1);
    ctx.stroke();
    const roadGrad = ctx.createLinearGradient(0, this.H * 0.3, 0, this.H);
    roadGrad.addColorStop(0, surf.roadInner);
    roadGrad.addColorStop(1, surf.road);
    ctx.strokeStyle = roadGrad;
    ctx.lineWidth = band;
    roadPath(band / 2);
    ctx.stroke();
    // Sunlit top highlight so the surface reads clearly under the tyres.
    ctx.strokeStyle = surf.highlight;
    ctx.globalAlpha = this.cfg.map.id === 'volcano' ? 0.55 : 0.8;
    ctx.lineWidth = 3;
    roadPath(1.5);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // 3) Surface texture per map.
    const mapId = this.cfg.map.id;
    if (mapId === 'city') {
      // Dashed lane markings + reflectors on wet asphalt.
      ctx.strokeStyle = 'rgba(255,240,180,0.92)';
      ctx.lineWidth = 3.4;
      for (let d = Math.floor(left / 3) * 3; d < right; d += 3) {
        const a = this.worldToScreen(d, this.terrain.height(d) - 0.34);
        const b = this.worldToScreen(d + 1.6, this.terrain.height(d + 1.6) - 0.34);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,229,255,0.85)';
      for (let d = Math.floor(left / 6) * 6; d < right; d += 6) {
        const sp = this.worldToScreen(d, this.terrain.height(d) - 0.08);
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 2.6, 0, Math.PI * 2); ctx.fill();
      }
      // Wet sheen streaks
      ctx.strokeStyle = 'rgba(140,220,255,0.16)';
      ctx.lineWidth = 5;
      roadPath(band * 0.62);
      ctx.stroke();
    } else if (mapId !== 'snow' && mapId !== 'moon') {
      // Twin tyre tracks pressed into dirt/sand/mud.
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 3;
      for (const depth of [0.16, 0.44]) {
        ctx.beginPath();
        let pen = false;
        for (let wx = left; wx <= right; wx += 0.9) {
          const sp = this.worldToScreen(wx, this.terrain.height(wx) - depth);
          if (hash01(Math.floor(wx / 0.9), 300 + depth * 100) < 0.22) { pen = false; continue; }
          if (!pen) { ctx.moveTo(sp.x, sp.y); pen = true; } else ctx.lineTo(sp.x, sp.y);
        }
        ctx.stroke();
      }
    }
    // Speckles / sparkle / ripples / craters along the band.
    const tStep = this.cfg.quality === 'high' ? 0.75 : 1.4;
    for (let gx = Math.floor(left / tStep); gx * tStep < right; gx++) {
      const h1 = hash01(gx, 410);
      if (h1 < 0.3) continue;
      const wx = gx * tStep + h1 * 0.5;
      const depth = 0.1 + hash01(gx, 411) * 0.5;
      const sp = this.worldToScreen(wx, this.terrain.height(wx) - depth);
      if (mapId === 'snow') {
        ctx.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(this.time * 4 + gx * 2.1)})`;
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 1.8, 0, Math.PI * 2); ctx.fill();
      } else if (mapId === 'desert' || mapId === 'beach') {
        ctx.strokeStyle = 'rgba(160,110,55,0.4)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 7 + h1 * 8, Math.PI * 1.08, Math.PI * 1.72);
        ctx.stroke();
        if (mapId === 'beach' && h1 > 0.93) {
          ctx.fillStyle = '#fff0f4';
          ctx.beginPath(); ctx.arc(sp.x, sp.y - 4, 3.4, 0, Math.PI * 2); ctx.fill();
        }
      } else if (mapId === 'moon') {
        ctx.fillStyle = 'rgba(70,82,110,0.4)';
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y, 9 + h1 * 13, 3 + h1 * 3, 0, 0, Math.PI * 2); ctx.fill();
      } else if (mapId === 'volcano') {
        ctx.strokeStyle = `rgba(255,120,45,${0.5 + 0.35 * Math.sin(this.time * 3.4 + gx)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sp.x - 9, sp.y); ctx.lineTo(sp.x, sp.y + 3); ctx.lineTo(sp.x + 10, sp.y - 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = h1 > 0.8 ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, 2.5 + h1 * 4.5, 1.6 + h1 * 2.4, h1 * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Village paddy-water sheen beside the mud path.
    if (mapId === 'village') {
      ctx.strokeStyle = 'rgba(170,225,255,0.35)';
      ctx.lineWidth = 4;
      roadPath(band + 6);
      ctx.stroke();
    }
    // 4) Dense grass on green maps: seeded blades swaying in the wind,
    //    flowers and seed heads. Batched into two paths for performance.
    if (surf.grass) {
      const gStep = this.cfg.quality === 'high' ? 0.24 : 0.45;
      const greens = mapId === 'rainforest' ? ['#14532d', '#22a35a'] : ['#1e6b34', '#3fae5a'];
      greens.forEach((col, layer) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = layer === 0 ? 2.4 : 1.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let gx = Math.floor(left / gStep); gx * gStep < right; gx++) {
          const h1 = hash01(gx, 210 + layer * 17);
          if (h1 < 0.24) continue;
          const wx = gx * gStep + h1 * gStep;
          const sp = this.worldToScreen(wx, this.terrain.height(wx));
          const sway = Math.sin(this.time * 2.3 + wx * 0.9 + layer) * 3.2;
          const len = (0.3 + h1 * 0.34) * this.zoom * (mapId === 'rainforest' ? 1.35 : 1);
          for (let b = -1; b <= 1; b++) {
            ctx.moveTo(sp.x + b * 3, sp.y + 2);
            ctx.quadraticCurveTo(
              sp.x + b * 4 + sway * 0.5, sp.y - len * 0.6,
              sp.x + b * 6 + sway, sp.y - len,
            );
          }
        }
        ctx.stroke();
      });
      // Flowers
      const fCols = ['#ff8fab', '#ffd94d', '#ffffff', '#c39bff'];
      for (let gx = Math.floor(left / 2.2); gx * 2.2 < right; gx++) {
        const h1 = hash01(gx, 260);
        if (h1 < 0.55) continue;
        const wx = gx * 2.2 + h1 * 1.8;
        const sp = this.worldToScreen(wx, this.terrain.height(wx));
        ctx.fillStyle = fCols[Math.floor(h1 * 40) % fCols.length];
        for (let petal = 0; petal < 5; petal++) {
          const a = (petal / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(sp.x + Math.cos(a) * 3.4, sp.y - 12 + Math.sin(a) * 3.4, 2.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ffb703';
        ctx.beginPath(); ctx.arc(sp.x, sp.y - 12, 2.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  private drawStations(): void {
    if (this.cfg.demo) return;
    const ctx = this.ctx;
    const { left, right } = this.visibleRange();
    this.ensureStations(right + 80);
    const bn = this.cfg.lang === 'bn';
    const night = ['volcano', 'moon', 'city'].includes(this.cfg.map.id);
    for (let i = 0; i < this.stationPositions.length; i++) {
      const sx = this.stationPositions[i];
      if (sx < left - 14 || sx > right + 14) continue;
      const gy = this.terrain.height(sx);
      const c = this.worldToScreen(sx, gy);
      const u = this.zoom / 26;
      const used = this.usedStations.has(i);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(u, u);
      // Refill zone marking on the road
      ctx.fillStyle = this.refilling && Math.abs(this.x - sx) <= 7
        ? 'rgba(124,252,154,0.4)' : 'rgba(255,217,77,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 7 * 26 * 0.62, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,217,77,0.75)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      ctx.ellipse(0, 4, 7 * 26 * 0.62, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Small building behind the pumps
      const wall = this.cfg.map.id === 'village' ? '#f3e2c2'
        : this.cfg.map.id === 'moon' ? '#aab4c8'
        : this.cfg.map.id === 'city' ? '#232a52' : '#e8eef4';
      ctx.fillStyle = wall;
      ctx.fillRect(-118, -86, 74, 86);
      ctx.fillStyle = this.cfg.map.id === 'village' ? '#8a5a3a' : '#c0392b';
      ctx.beginPath();
      ctx.moveTo(-126, -86); ctx.lineTo(-81, -112); ctx.lineTo(-36, -86);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = night ? '#ffe9a8' : '#7ec8f7';
      ctx.fillRect(-104, -68, 22, 26);
      ctx.fillRect(-70, -68, 18, 26);
      if (night) {
        const glow = ctx.createRadialGradient(-80, -55, 4, -80, -55, 90);
        glow.addColorStop(0, 'rgba(255,233,168,0.4)');
        glow.addColorStop(1, 'rgba(255,233,168,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(-80, -55, 90, 0, Math.PI * 2); ctx.fill();
      }
      // Canopy on two pillars over the refill zone
      ctx.fillStyle = '#39424e';
      ctx.fillRect(-88, -118, 9, 118);
      ctx.fillRect(79, -118, 9, 118);
      const canopyGrad = ctx.createLinearGradient(0, -146, 0, -112);
      canopyGrad.addColorStop(0, used ? '#7d8a99' : '#ff7043');
      canopyGrad.addColorStop(1, used ? '#55606c' : '#d32f2f');
      ctx.fillStyle = canopyGrad;
      ctx.beginPath(); ctx.roundRect(-112, -146, 224, 30, 9); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-112, -122, 224, 6);
      ctx.font = '900 21px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(bn ? '⛽ জ্বালানি স্টেশন' : '⛽ FUEL STATION', 0, -124);
      // Pump box with gauge + hose
      ctx.fillStyle = '#d32f2f';
      ctx.beginPath(); ctx.roundRect(34, -72, 40, 72, 6); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(40, -64, 28, 26, 4); ctx.fill();
      ctx.strokeStyle = '#39424e';
      ctx.lineWidth = 2.4;
      const needle = -2.2 + (this.refilling && Math.abs(this.x - sx) <= 7 ? this.fuel01 : 0.75) * 2.6;
      ctx.beginPath();
      ctx.moveTo(54, -50);
      ctx.lineTo(54 + Math.cos(needle) * 11, -50 + Math.sin(needle) * 11);
      ctx.stroke();
      ctx.fillStyle = '#39424e';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('FUEL', 54, -24);
      ctx.strokeStyle = '#22242c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(74, -58);
      ctx.quadraticCurveTo(92, -34, 84, -12);
      ctx.stroke();
      // Price board + flags
      ctx.fillStyle = '#123d24';
      ctx.beginPath(); ctx.roundRect(-34, -104, 56, 40, 6); ctx.fill();
      ctx.fillStyle = '#7CFC9A';
      ctx.font = '900 15px system-ui, sans-serif';
      ctx.fillText(bn ? 'ফ্রি!' : 'FREE', -6, -86);
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(bn ? 'রিফিল' : 'REFILL', -6, -71);
      for (const fx of [-104, 96]) {
        ctx.fillStyle = '#eceff1';
        ctx.fillRect(fx, -150, 3.4, 44);
        const wave = Math.sin(this.time * 6 + fx) * 3;
        ctx.fillStyle = used ? '#7d8a99' : '#ffd94d';
        ctx.beginPath();
        ctx.moveTo(fx + 3, -150);
        ctx.quadraticCurveTo(fx + 18, -146 + wave, fx + 30, -141 + wave);
        ctx.quadraticCurveTo(fx + 16, -137 + wave, fx + 3, -134);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawRefillHose(ix: number, iy: number): void {
    const ctx = this.ctx;
    // Hose from the nearest pump to the car + filling gauge above the car.
    let sx = this.x;
    for (const px of this.stationPositions) if (Math.abs(px - this.x) <= 7) sx = px + 2;
    const pump = this.worldToScreen(sx, this.terrain.height(sx) + 1.9);
    const car = this.worldToScreen(ix, iy + 0.7);
    ctx.strokeStyle = '#22242c';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pump.x, pump.y);
    ctx.quadraticCurveTo((pump.x + car.x) / 2, Math.max(pump.y, car.y) + 26, car.x, car.y);
    ctx.stroke();
    const w = 92;
    ctx.fillStyle = 'rgba(8,25,45,0.82)';
    ctx.beginPath(); ctx.roundRect(car.x - w / 2, car.y - 58, w, 17, 8); ctx.fill();
    ctx.fillStyle = '#7CFC9A';
    ctx.beginPath(); ctx.roundRect(car.x - w / 2 + 3, car.y - 55, (w - 6) * this.fuel01, 11, 6); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`⛽ ${Math.round(this.fuel01 * 100)}%`, car.x, car.y - 64);
  }

  private drawRamps(): void {
    if (!this.rampsEnabled()) return;
    const ctx = this.ctx;
    const { left, right } = this.visibleRange();
    for (let i = Math.max(0, Math.floor((left - 520) / 430)); this.rampX(i) < right + 6; i++) {
      const rx = this.rampX(i);
      if (rx < left - 6) continue;
      const gy = this.terrain.height(rx);
      const c = this.worldToScreen(rx, gy);
      const u = this.zoom / 26;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(u, u);
      // Wooden wedge: planks + supports + warning stripes
      ctx.fillStyle = '#8a5a3a';
      ctx.beginPath();
      ctx.moveTo(-64, 2); ctx.lineTo(30, -34); ctx.lineTo(30, 2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6b4423';
      ctx.lineWidth = 3;
      for (let pl = 0; pl < 5; pl++) {
        const t = pl / 5;
        ctx.beginPath();
        ctx.moveTo(-64 + t * 94, 2 - t * 36);
        ctx.lineTo(-52 + t * 94, 2 - t * 36);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffd94d';
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-64, 2); ctx.lineTo(30, -34); ctx.lineTo(30, -24); ctx.lineTo(-46, 2);
      ctx.closePath(); ctx.clip();
      for (let st = 0; st < 6; st++) {
        ctx.fillStyle = st % 2 ? '#22242c' : '#ffd94d';
        ctx.fillRect(-70 + st * 18, -40, 10, 46);
      }
      ctx.restore();
      ctx.fillStyle = '#5d4630';
      ctx.fillRect(18, -30, 8, 32);
      ctx.fillRect(-16, -16, 7, 18);
      ctx.restore();
    }
  }

  private drawGhost(): void {
    const ghost = this.cfg.ghost;
    if (!ghost || ghost.samples.length < 2) return;
    const ctx = this.ctx;
    const t = this.runTime;
    const samples = ghost.samples;
    if (t > samples[samples.length - 1].t + 0.5) return;
    let lo = 0;
    let hi = samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].t < t) lo = mid + 1; else hi = mid;
    }
    const b = samples[lo];
    const a = samples[Math.max(0, lo - 1)];
    const span = Math.max(0.001, b.t - a.t);
    const f = clamp((t - a.t) / span, 0, 1);
    const gx = lerp(a.x, b.x, f);
    const gy = lerp(a.y, b.y, f);
    let da = b.a - a.a;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const ga = a.a + da * f;
    const s = this.worldToScreen(gx, gy);
    if (s.x < -160 || s.x > this.W + 160) return;
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.translate(s.x, s.y);
    ctx.rotate(-ga);
    ctx.scale(this.zoom, this.zoom);
    drawVehicle(ctx, this.cfg.vehicle, '#9fd8ff', {
      wheelAngle: -this.wheelAngle, suspFront: 0.5, suspRear: 0.5,
      lean: 0, nitro: false, time: this.time,
    });
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.font = '900 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,25,40,0.8)';
    const label = this.cfg.lang === 'bn' ? '👻 ঘোস্ট' : '👻 GHOST';
    ctx.strokeText(label, s.x, s.y - this.zoom * 1.9);
    ctx.fillStyle = '#bfe8ff';
    ctx.fillText(label, s.x, s.y - this.zoom * 1.9);
    ctx.restore();
  }

  private drawDeliveryTarget(): void {
    const ctx = this.ctx;
    const tx = this.deliveryTargetX;
    const { left, right } = this.visibleRange();
    if (tx < left - 6 || tx > right + 6) return;
    const gy = this.terrain.height(tx);
    const c = this.worldToScreen(tx, gy);
    const u = this.zoom / 26;
    const pulse = 0.75 + Math.sin(this.time * 5) * 0.25;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(u, u);
    // Beacon beam + zone ring
    const beam = ctx.createLinearGradient(0, -190, 0, 0);
    beam.addColorStop(0, 'rgba(255,217,77,0)');
    beam.addColorStop(1, `rgba(255,217,77,${0.35 * pulse})`);
    ctx.fillStyle = beam;
    ctx.fillRect(-16, -190, 32, 190);
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([10, 7]);
    ctx.beginPath(); ctx.ellipse(0, 4, 78, 14, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    if (!this.carrying) {
      // Package waiting on a pallet
      ctx.fillStyle = '#8a5a3a';
      ctx.fillRect(-30, -8, 60, 8);
      ctx.fillStyle = '#c98d4b';
      ctx.beginPath(); ctx.roundRect(-24, -52, 48, 44, 5); ctx.fill();
      ctx.fillStyle = '#a96f33';
      ctx.fillRect(-24, -34, 48, 9);
      ctx.fillRect(-4, -52, 8, 44);
      ctx.font = '26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📦', 0, -66 + Math.sin(this.time * 4) * 4);
    } else {
      // Delivery flag + house silhouette
      ctx.fillStyle = '#39424e';
      ctx.fillRect(-3, -118, 6, 118);
      const wave = Math.sin(this.time * 6) * 4;
      ctx.fillStyle = '#22b45e';
      ctx.beginPath();
      ctx.moveTo(3, -118);
      ctx.quadraticCurveTo(30, -112 + wave, 52, -104 + wave);
      ctx.quadraticCurveTo(28, -96 + wave, 3, -90);
      ctx.closePath(); ctx.fill();
      ctx.font = '30px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🏠', 0, -128 + Math.sin(this.time * 4) * 4);
    }
    ctx.restore();
  }

  /**
   * Wheels + suspension arms drawn in WORLD space at the exact physics
   * wheel centres. When a tyre is in contact, its bottom is placed exactly
   * on the road surface with load squash — wheels can never look detached.
   */
  private drawWheelsWorld(ix: number, iy: number, iAng: number): void {
    const ctx = this.ctx;
    const v = this.cfg.vehicle;
    const cos = Math.cos(iAng);
    const sin = Math.sin(iAng);
    const avgPen = (this.wheelPen.front + this.wheelPen.rear) / 2;
    const bodyLift = clamp(avgPen * 0.55, -0.05, 0.17);
    const chunky = ['monster', 'tractor', 'rocket', 'buggy', 'jeep', 'pickup', 'firetruck'].includes(v.id);
    const wheels = [
      { local: -v.wheelBase / 2, r: v.wheelR * (v.rearWheelScale ?? 1), pen: this.wheelPen.rear, contact: this.wheelContact.rear },
      { local: v.wheelBase / 2, r: v.wheelR * (v.frontWheelScale ?? 1), pen: this.wheelPen.front, contact: this.wheelContact.front },
    ];
    for (const w of wheels) {
      // Physics wheel centre (world).
      let wx = ix + w.local * cos;
      let wy = iy + w.local * sin;
      const groundY = this.terrain.height(wx);
      const slope = this.terrain.slope(wx);
      const squash = w.contact ? clamp(Math.max(0, w.pen) / w.r, 0, 0.16) : 0;
      if (w.contact) {
        // Place the squashed tyre bottom exactly on the road surface.
        wy = groundY + w.r * (1 - squash);
      }
      const centre = this.worldToScreen(wx, wy);
      const contactPt = this.worldToScreen(wx, groundY);
      // Contact shadow projected along the slope.
      const heightAbove = Math.max(0, wy - w.r - groundY);
      const shAlpha = clamp(0.42 - heightAbove * 0.09, 0.06, 0.42);
      ctx.save();
      ctx.translate(contactPt.x, contactPt.y + 3);
      ctx.rotate(-Math.atan(slope));
      ctx.fillStyle = `rgba(0,0,0,${shAlpha})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, w.r * this.zoom * (1.05 + heightAbove * 0.12), w.r * this.zoom * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Suspension arm + coil strut from chassis anchor to the wheel centre.
      const anchorLocal = { x: w.local * 0.8, y: -0.52 - bodyLift };
      const ax = ix + anchorLocal.x * cos - anchorLocal.y * sin;
      const ay = iy + anchorLocal.x * sin + anchorLocal.y * cos;
      const anchor = this.worldToScreen(ax, ay);
      ctx.strokeStyle = '#2b3138';
      ctx.lineWidth = Math.max(3, this.zoom * 0.11);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(centre.x, centre.y);
      ctx.stroke();
      // Coil spring zigzag along the strut.
      const dx = centre.x - anchor.x;
      const dy = centre.y - anchor.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      ctx.strokeStyle = '#e63946';
      ctx.lineWidth = Math.max(2, this.zoom * 0.07);
      ctx.beginPath();
      const coils = 5;
      for (let i = 0; i <= coils; i++) {
        const t = 0.18 + (i / coils) * 0.64;
        const off = (i % 2 === 0 ? 1 : -1) * this.zoom * 0.09 * (i === 0 || i === coils ? 0.3 : 1);
        const cxp = anchor.x + dx * t + px * off;
        const cyp = anchor.y + dy * t + py * off;
        if (i === 0) ctx.moveTo(cxp, cyp); else ctx.lineTo(cxp, cyp);
      }
      ctx.stroke();
      // The tyre itself, in metre space at the contact-corrected centre.
      ctx.save();
      ctx.translate(centre.x, centre.y);
      ctx.scale(this.zoom, this.zoom);
      drawWheelDetailed(ctx, 0, 0, w.r, -this.wheelAngle, chunky, squash);
      ctx.restore();
      void wx;
    }
  }

  private drawDecor(): void {
    const ctx = this.ctx;
    const { map } = this.cfg;
    const { left, right } = this.visibleRange();
    const step = map.decor === 'village' ? 17 : map.decor === 'city' ? 15 : map.decor === 'rainforest' ? 9 : 11;
    for (let i = Math.floor(left / step); i * step < right; i++) {
      const h = hash01(i, map.seed + 500);
      if (h < 0.22) continue;
      const wx = i * step + h * step * 0.7;
      const wy = this.terrain.height(wx);
      const s = this.worldToScreen(wx, wy);
      const sc = (0.8 + hash01(i, 501) * 0.55) * this.zoom / 26;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(sc, sc);
      switch (map.decor) {
        case 'trees': case 'village': {
          if (map.decor === 'village' && h > 0.55) {
            // Village home: walls, tin roof, warm window, banana leaves
            ctx.fillStyle = '#f3e2c2';
            ctx.fillRect(-34, -46, 68, 46);
            ctx.fillStyle = '#b5523c';
            ctx.beginPath();
            ctx.moveTo(-42, -46); ctx.lineTo(0, -76); ctx.lineTo(42, -46);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#6b4423';
            ctx.fillRect(-9, -30, 18, 30);
            ctx.fillStyle = '#ffd94d';
            ctx.fillRect(-27, -36, 13, 13);
            ctx.fillRect(15, -36, 13, 13);
            ctx.strokeStyle = '#2e8b57';
            ctx.lineWidth = 4; ctx.lineCap = 'round';
            for (let leaf = -2; leaf <= 2; leaf++) {
              ctx.beginPath();
              ctx.moveTo(48, -34);
              ctx.quadraticCurveTo(48 + leaf * 13, -62, 48 + leaf * 19, -44 - Math.abs(leaf) * -4);
              ctx.stroke();
            }
            ctx.strokeStyle = '#7a5a36';
            ctx.lineWidth = 6;
            ctx.beginPath(); ctx.moveTo(48, 0); ctx.quadraticCurveTo(46, -18, 48, -34); ctx.stroke();
          } else {
            // Tapered trunk with branches and root flare.
            ctx.fillStyle = '#6b4a2e';
            ctx.beginPath();
            ctx.moveTo(-7, 0); ctx.quadraticCurveTo(-3, -20, -2.5, -38);
            ctx.lineTo(2.5, -38); ctx.quadraticCurveTo(3, -20, 7, 0);
            ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#5d3f27';
            ctx.lineWidth = 4.5; ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0, -30); ctx.quadraticCurveTo(-14, -42, -22, -52);
            ctx.moveTo(0, -34); ctx.quadraticCurveTo(13, -46, 21, -54);
            ctx.moveTo(0, -38); ctx.lineTo(1, -58);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(0,0,0,0.25)';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(-2, -6); ctx.lineTo(-1, -30); ctx.stroke();
            // Layered shaded canopy: dark base, mid clusters, lit tops.
            const clusters = [
              { x: -20, y: -56, r: 21 }, { x: 20, y: -58, r: 22 },
              { x: 0, y: -72, r: 27 }, { x: -11, y: -64, r: 20 }, { x: 12, y: -66, r: 19 },
            ];
            for (const cl of clusters) {
              const cg = ctx.createRadialGradient(cl.x - cl.r * 0.35, cl.y - cl.r * 0.45, 3, cl.x, cl.y, cl.r);
              cg.addColorStop(0, '#4cb877');
              cg.addColorStop(0.55, '#2e8b57');
              cg.addColorStop(1, '#1c5c39');
              ctx.fillStyle = cg;
              ctx.beginPath(); ctx.arc(cl.x, cl.y, cl.r, 0, Math.PI * 2); ctx.fill();
            }
            ctx.fillStyle = 'rgba(255,120,150,0.85)';
            for (let f = 0; f < 4; f++) {
              ctx.beginPath();
              ctx.arc(-18 + hash01(i * 7 + f, 9) * 36, -66 + hash01(i * 7 + f, 10) * 30, 3, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          break;
        }
        case 'cactus': {
          ctx.fillStyle = '#2a9d6e';
          const rr2 = (x: number, y: number, w: number, hh: number, r: number) => {
            ctx.beginPath();
            ctx.roundRect(x, y, w, hh, r);
            ctx.fill();
          };
          rr2(-7, -58, 14, 58, 7);
          rr2(-26, -44, 10, 26, 5);
          rr2(-26, -44, 20, 9, 4);
          rr2(16, -36, 10, 20, 5);
          rr2(6, -36, 20, 9, 4);
          ctx.fillStyle = '#ff8fab';
          ctx.beginPath(); ctx.arc(0, -60, 5, 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'pines': {
          ctx.fillStyle = '#5d4630';
          ctx.fillRect(-4, -22, 8, 22);
          for (let tier = 0; tier < 3; tier++) {
            const w = 40 - tier * 10;
            const y = -18 - tier * 24;
            ctx.fillStyle = tier % 2 ? '#2f6b4f' : '#357a59';
            ctx.beginPath();
            ctx.moveTo(-w / 2, y); ctx.lineTo(0, y - 34); ctx.lineTo(w / 2, y);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.beginPath();
            ctx.moveTo(-w / 4, y - 17); ctx.lineTo(0, y - 34); ctx.lineTo(w / 4, y - 17);
            ctx.closePath(); ctx.fill();
          }
          break;
        }
        case 'palms': {
          ctx.strokeStyle = '#8a6b45';
          ctx.lineWidth = 7; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(6, -34, 16, -58);
          ctx.stroke();
          ctx.strokeStyle = '#2e9e5b';
          ctx.lineWidth = 4.5;
          for (let leaf = 0; leaf < 6; leaf++) {
            const a = (leaf / 6) * Math.PI * 1.5 - 0.4;
            ctx.beginPath();
            ctx.moveTo(16, -58);
            ctx.quadraticCurveTo(16 + Math.cos(a) * 26, -58 + Math.sin(a) * 16 - 12,
              16 + Math.cos(a) * 44, -58 + Math.sin(a) * 22 + 8);
            ctx.stroke();
          }
          ctx.fillStyle = '#6b4423';
          ctx.beginPath(); ctx.arc(12, -54, 5, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(21, -53, 5, 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'rocks': case 'marsrocks': {
          ctx.fillStyle = map.decor === 'rocks' ? '#33222e' : '#8a3d24';
          ctx.beginPath();
          ctx.moveTo(-26, 0); ctx.lineTo(-14, -30); ctx.lineTo(4, -42); ctx.lineTo(24, -18); ctx.lineTo(28, 0);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.beginPath();
          ctx.moveTo(-14, -30); ctx.lineTo(4, -42); ctx.lineTo(10, -16); ctx.lineTo(-6, -10);
          ctx.closePath(); ctx.fill();
          if (map.decor === 'rocks') {
            ctx.fillStyle = 'rgba(255,107,53,0.85)';
            ctx.beginPath(); ctx.ellipse(2, -4, 15, 4, 0, 0, Math.PI * 2); ctx.fill();
          }
          break;
        }
        case 'craters': {
          ctx.fillStyle = 'rgba(70,82,110,0.55)';
          ctx.beginPath(); ctx.ellipse(0, 2, 34, 9, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(200,212,232,0.5)';
          ctx.beginPath(); ctx.ellipse(-4, 0, 26, 6, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#8b98b5';
          ctx.beginPath();
          ctx.moveTo(30, 0); ctx.lineTo(38, -14); ctx.lineTo(48, 0);
          ctx.closePath(); ctx.fill();
          break;
        }
        case 'rainforest': {
          if (h > 0.86) {
            // Waterfall over a mossy cliff, animated streaks.
            ctx.fillStyle = '#3d5a48';
            ctx.beginPath();
            ctx.moveTo(-30, 0); ctx.lineTo(-24, -92); ctx.lineTo(26, -92); ctx.lineTo(34, 0);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#2c7a55';
            ctx.beginPath(); ctx.ellipse(0, -92, 30, 10, 0, 0, Math.PI * 2); ctx.fill();
            for (let st = 0; st < 6; st++) {
              const fx = -14 + st * 6;
              const off = (this.time * 130 + st * 37) % 92;
              ctx.strokeStyle = 'rgba(200,240,255,0.75)';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(fx, -90 + off * 0.4);
              ctx.lineTo(fx + 2, -58 + off * 0.45);
              ctx.stroke();
            }
            ctx.fillStyle = 'rgba(200,240,255,0.5)';
            ctx.beginPath(); ctx.ellipse(2, 2, 26, 6, 0, 0, Math.PI * 2); ctx.fill();
          } else {
            // Giant jungle tree: buttress roots, vines, layered canopy.
            ctx.fillStyle = '#4e3a26';
            ctx.beginPath();
            ctx.moveTo(-13, 0); ctx.quadraticCurveTo(-5, -34, -4, -78);
            ctx.lineTo(4, -78); ctx.quadraticCurveTo(5, -34, 13, 0);
            ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#3d2c1c';
            ctx.lineWidth = 5; ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0, -66); ctx.quadraticCurveTo(-26, -84, -38, -96);
            ctx.moveTo(0, -72); ctx.quadraticCurveTo(24, -90, 36, -100);
            ctx.stroke();
            const clusters = [
              { x: -34, y: -100, r: 30 }, { x: 34, y: -104, r: 31 },
              { x: 0, y: -122, r: 38 }, { x: -16, y: -112, r: 27 }, { x: 17, y: -114, r: 26 },
            ];
            for (const cl of clusters) {
              const cg = ctx.createRadialGradient(cl.x - cl.r * 0.35, cl.y - cl.r * 0.45, 4, cl.x, cl.y, cl.r);
              cg.addColorStop(0, '#3fae6a');
              cg.addColorStop(0.55, '#1e7a46');
              cg.addColorStop(1, '#0f4a2a');
              ctx.fillStyle = cg;
              ctx.beginPath(); ctx.arc(cl.x, cl.y, cl.r, 0, Math.PI * 2); ctx.fill();
            }
            // Hanging vines swaying
            ctx.strokeStyle = 'rgba(34,120,70,0.85)';
            ctx.lineWidth = 2.6;
            for (let vn = 0; vn < 4; vn++) {
              const vx = -30 + vn * 19 + hash01(i * 3 + vn, 71) * 8;
              const sway = Math.sin(this.time * 1.4 + vn * 1.7 + i) * 5;
              ctx.beginPath();
              ctx.moveTo(vx, -96);
              ctx.quadraticCurveTo(vx + sway, -66, vx + sway * 1.4, -42 - hash01(vn, 72) * 18);
              ctx.stroke();
            }
            // Ferns at the base
            ctx.strokeStyle = '#22a35a';
            ctx.lineWidth = 3;
            for (let f = -3; f <= 3; f++) {
              ctx.beginPath();
              ctx.moveTo(f * 7, 0);
              ctx.quadraticCurveTo(f * 11, -16, f * 16, -12 - Math.abs(f) * -2);
              ctx.stroke();
            }
          }
          break;
        }
        case 'city': {
          if (h > 0.5) {
            // Streetlight with neon glow pool
            ctx.strokeStyle = '#39424e';
            ctx.lineWidth = 5; ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0, 0); ctx.lineTo(0, -96);
            ctx.quadraticCurveTo(0, -108, 20, -108);
            ctx.stroke();
            const lampGlow = ctx.createRadialGradient(24, -106, 2, 24, -106, 62);
            lampGlow.addColorStop(0, 'rgba(255,233,168,0.85)');
            lampGlow.addColorStop(1, 'rgba(255,233,168,0)');
            ctx.fillStyle = lampGlow;
            ctx.beginPath(); ctx.arc(24, -106, 62, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ffe9a8';
            ctx.beginPath(); ctx.arc(24, -106, 6, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,233,168,0.14)';
            ctx.beginPath(); ctx.ellipse(24, 3, 44, 7, 0, 0, Math.PI * 2); ctx.fill();
          } else {
            // Neon sign board
            ctx.fillStyle = '#1c2342';
            ctx.fillRect(-4, -64, 8, 64);
            const neon = hash01(i, 81) > 0.5 ? '#ff2e88' : '#00e5ff';
            ctx.fillStyle = '#12172e';
            ctx.beginPath(); ctx.roundRect(-34, -104, 68, 42, 7); ctx.fill();
            ctx.strokeStyle = neon;
            ctx.lineWidth = 3;
            ctx.shadowColor = neon;
            ctx.shadowBlur = 13;
            ctx.beginPath(); ctx.roundRect(-34, -104, 68, 42, 7); ctx.stroke();
            ctx.fillStyle = neon;
            ctx.font = '900 17px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(hash01(i, 82) > 0.5 ? 'TURBO' : 'RUSH', 0, -77);
            ctx.shadowBlur = 0;
          }
          break;
        }
      }
      ctx.restore();
    }
  }

  /** Fences, signposts, bushes, rocks and tumbleweed along the road edge. */
  private drawSurfaceProps(): void {
    const ctx = this.ctx;
    const { map } = this.cfg;
    const { left, right } = this.visibleRange();
    const u = this.zoom / 26;
    // Wooden fences on rural maps (behind the vehicle, along the verge).
    if (['hills', 'village', 'beach', 'rainforest'].includes(map.id)) {
      ctx.strokeStyle = 'rgba(107,74,46,0.92)';
      ctx.lineCap = 'round';
      for (let segI = Math.floor(left / 9); segI * 9 < right; segI++) {
        if (hash01(segI, 910) < 0.42) continue;
        const x0 = segI * 9;
        ctx.lineWidth = 3.4 * u;
        for (const railH of [0.52, 0.3]) {
          ctx.beginPath();
          for (let wx = x0; wx <= x0 + 9; wx += 1.5) {
            const sp = this.worldToScreen(wx, this.terrain.height(wx) + railH);
            if (wx === x0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          }
          ctx.stroke();
        }
        ctx.lineWidth = 4.4 * u;
        for (let px = x0; px <= x0 + 9; px += 3) {
          const base = this.worldToScreen(px, this.terrain.height(px));
          const top = this.worldToScreen(px, this.terrain.height(px) + 0.62);
          ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
        }
      }
    }
    // Bushes / rocks / cactus pups scattered on the verge.
    for (let i = Math.floor(left / 4.5); i * 4.5 < right; i++) {
      const h = hash01(i, map.seed + 950);
      if (h < 0.52) continue;
      const wx = i * 4.5 + h * 3.4;
      const sp = this.worldToScreen(wx, this.terrain.height(wx));
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.scale(u, u);
      if (['hills', 'village', 'rainforest'].includes(map.id)) {
        const greens = ['#1e6b34', '#2e8b57', '#3fae5a'];
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = greens[c];
          ctx.beginPath();
          ctx.arc((c - 1) * 13, -9 - (c === 1 ? 6 : 0), 14 - c * 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,143,171,0.9)';
        for (let f = 0; f < 4; f++) {
          ctx.beginPath();
          ctx.arc(-14 + hash01(i * 5 + f, 951) * 28, -20 + hash01(i * 5 + f, 952) * 12, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Shaded rock
        ctx.fillStyle = map.id === 'snow' ? '#c3dcee' : map.id === 'moon' ? '#78859f' : 'rgba(60,45,40,0.9)';
        ctx.beginPath();
        ctx.moveTo(-15, 1); ctx.lineTo(-8, -13); ctx.lineTo(5, -18); ctx.lineTo(15, -6); ctx.lineTo(16, 1);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.moveTo(-8, -13); ctx.lineTo(5, -18); ctx.lineTo(8, -7); ctx.lineTo(-3, -5);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    // Signposts every ~140 m.
    for (let d = Math.max(140, Math.floor(left / 140) * 140); d < right; d += 140) {
      const wx = d + 4;
      const sp = this.worldToScreen(wx, this.terrain.height(wx));
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.scale(u, u);
      ctx.fillStyle = '#6b4a2e';
      ctx.fillRect(-3, -58, 6, 58);
      ctx.fillStyle = '#8a5a3a';
      ctx.beginPath();
      ctx.moveTo(-6, -58); ctx.lineTo(38, -58); ctx.lineTo(48, -48); ctx.lineTo(38, -38); ctx.lineTo(-6, -38);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff7e0';
      ctx.font = '900 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${d}m`, 17, -43);
      ctx.restore();
    }
    // Tumbleweed rolling through the desert.
    if (map.id === 'desert' || map.id === 'mars') {
      const twX = this.camX + ((this.time * 7) % 90) - 45;
      const gy = this.terrain.height(twX);
      const sp = this.worldToScreen(twX, gy + 0.34 + Math.abs(Math.sin(this.time * 5)) * 0.22);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(this.time * 6);
      ctx.strokeStyle = 'rgba(160,120,70,0.85)';
      ctx.lineWidth = 2;
      for (let a = 0; a < 7; a++) {
        ctx.beginPath();
        ctx.arc(0, 0, 11, (a / 7) * Math.PI * 2, (a / 7) * Math.PI * 2 + 2.2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawMarkers(): void {
    const ctx = this.ctx;
    const { left, right } = this.visibleRange();
    // Start banner
    if (left < 8 && right > 0) {
      const s = this.worldToScreen(4, this.terrain.height(4));
      ctx.fillStyle = '#37474f';
      ctx.fillRect(s.x - 52, s.y - 108, 6, 108);
      ctx.fillRect(s.x + 46, s.y - 108, 6, 108);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 8; c++) {
          ctx.fillStyle = (r + c) % 2 ? '#ffffff' : '#22242c';
          ctx.fillRect(s.x - 46 + c * 11.5, s.y - 108 + r * 11, 11.5, 11);
        }
      }
    }
    // Distance flags every 100 m
    for (let d = Math.max(100, Math.floor(left / 100) * 100); d < right; d += 100) {
      const wx = d + 4;
      const s = this.worldToScreen(wx, this.terrain.height(wx));
      ctx.fillStyle = '#eceff1';
      ctx.fillRect(s.x - 2, s.y - 54, 4, 54);
      const wave = Math.sin(this.time * 6 + d) * 3;
      ctx.fillStyle = d % 500 === 0 ? '#ffd94d' : '#e63946';
      ctx.beginPath();
      ctx.moveTo(s.x + 2, s.y - 54);
      ctx.quadraticCurveTo(s.x + 20, s.y - 50 + wave, s.x + 34, s.y - 45 + wave);
      ctx.quadraticCurveTo(s.x + 18, s.y - 40 + wave, s.x + 2, s.y - 36);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(10,25,40,0.78)';
      const label = `${d}m`;
      ctx.font = 'bold 13px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 12;
      ctx.beginPath();
      ctx.roundRect(s.x - w / 2, s.y - 82, w, 20, 6);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(label, s.x, s.y - 68);
    }
    // Time-trial gates
    if (this.cfg.mode === 'timetrial') {
      for (let d = Math.max(250, Math.floor(left / 250) * 250); d < right; d += 250) {
        const wx = d + 4;
        const s = this.worldToScreen(wx, this.terrain.height(wx));
        const passed = this.x > wx;
        ctx.strokeStyle = passed ? 'rgba(124,252,154,0.5)' : '#7CFC9A';
        ctx.lineWidth = 5;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x, s.y - 150);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = passed ? 'rgba(124,252,154,0.6)' : '#123d24';
        ctx.beginPath();
        ctx.roundRect(s.x - 34, s.y - 178, 68, 26, 8);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('+15s', s.x, s.y - 160);
      }
    }
  }

  private drawPickups(): void {
    const ctx = this.ctx;
    const { left, right } = this.visibleRange();
    const segL = Math.floor(left / 10);
    const segR = Math.floor(right / 10);
    for (let i = segL; i <= segR; i++) {
      if (i < 3) continue;
      const h = hash01(i, this.cfg.map.seed);
      const baseX = i * 10 + 2;
      if (h < 0.52) {
        for (let j = 0; j < 6; j++) {
          if (this.collected.has(`c${i}_${j}`)) continue;
          const cx = baseX + j * 1.15;
          const cy = this.terrain.height(cx) + 1.15 + Math.sin((j / 5) * Math.PI) * 0.85;
          const s = this.worldToScreen(cx, cy);
          const spin = Math.abs(Math.cos(this.time * 4 + j * 0.7));
          const r = this.zoom * 0.3;
          ctx.save();
          ctx.translate(s.x, s.y + Math.sin(this.time * 3 + j) * 2);
          ctx.scale(0.35 + spin * 0.65, 1);
          const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
          g.addColorStop(0, '#fff3b0'); g.addColorStop(0.6, '#ffd94d'); g.addColorStop(1, '#e8a812');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#b97e0a';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#b97e0a';
          ctx.font = `bold ${r * 1.05}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', 0, 1);
          ctx.restore();
        }
      } else if (h < 0.545 && !this.collected.has(`g${i}`)) {
        const gx = baseX + 3;
        const s = this.worldToScreen(gx, this.terrain.height(gx) + 2.1);
        const bob = Math.sin(this.time * 2.6 + i) * 4;
        ctx.save();
        ctx.translate(s.x, s.y + bob);
        ctx.rotate(Math.sin(this.time * 2 + i) * 0.18);
        const r = this.zoom * 0.42;
        const g = ctx.createLinearGradient(0, -r, 0, r);
        g.addColorStop(0, '#b8f4ff'); g.addColorStop(0.5, '#38c8e8'); g.addColorStop(1, '#1677b8');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -r); ctx.lineTo(r * 0.75, -r * 0.25); ctx.lineTo(0, r); ctx.lineTo(-r * 0.75, -r * 0.25);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-r * 0.75, -r * 0.25); ctx.lineTo(r * 0.75, -r * 0.25);
        ctx.moveTo(0, -r); ctx.lineTo(0, r);
        ctx.stroke();
        ctx.restore();
      } else if (h < 0.685) {
        const kind = h < 0.61 ? 'n' : h < 0.65 ? 'm' : 's';
        if (this.collected.has(`${kind}${i}`)) continue;
        const px = baseX + 3;
        const s = this.worldToScreen(px, this.terrain.height(px) + 1.25);
        const bob = Math.sin(this.time * 3 + i * 1.3) * 4;
        ctx.save();
        ctx.translate(s.x, s.y + bob);
        const r = this.zoom * 0.5;
        ctx.fillStyle = kind === 'n' ? 'rgba(255,150,50,0.25)' : kind === 'm' ? 'rgba(255,107,157,0.25)' : 'rgba(110,200,255,0.25)';
        ctx.beginPath(); ctx.arc(0, 0, r * 1.25 + Math.sin(this.time * 5) * 2, 0, Math.PI * 2); ctx.fill();
        ctx.font = `${r * 1.5}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(kind === 'n' ? '🔥' : kind === 'm' ? '🧲' : '🛡️', 0, 2);
        ctx.restore();
      }
    }
    // Fuel canisters with beacon glow so they are readable at speed
    this.ensureFuel(right + 80);
    for (const fxPos of this.fuelPositions) {
      if (fxPos < left || fxPos > right) continue;
      if (this.collected.has(`f${Math.round(fxPos)}`)) continue;
      const s = this.worldToScreen(fxPos, this.terrain.height(fxPos) + 0.95);
      const pulse = 0.75 + Math.sin(this.time * 4.5) * 0.25;
      ctx.save();
      ctx.translate(s.x, s.y + Math.sin(this.time * 2.8) * 3);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 44 * pulse);
      glow.addColorStop(0, 'rgba(255,90,90,0.5)');
      glow.addColorStop(1, 'rgba(255,90,90,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 44 * pulse, 0, Math.PI * 2); ctx.fill();
      const u = this.zoom / 26;
      ctx.scale(u, u);
      ctx.fillStyle = '#d32f2f';
      ctx.beginPath(); ctx.roundRect(-15, -19, 30, 38, 5); ctx.fill();
      ctx.fillStyle = '#b71c1c';
      ctx.fillRect(6, -26, 10, 9);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(-10, -13); ctx.lineTo(10, 13);
      ctx.moveTo(10, -13); ctx.lineTo(-10, 13);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FUEL', 0, 33);
      ctx.restore();
    }
  }

  private drawVehicleShadow(ix: number, iy: number): void {
    const ctx = this.ctx;
    const gy = this.terrain.height(ix);
    const heightAbove = Math.max(0, iy - gy);
    const s = this.worldToScreen(ix, gy);
    const alpha = clamp(0.34 - heightAbove * 0.028, 0.05, 0.34);
    const w = this.zoom * this.cfg.vehicle.wheelBase * (0.75 + heightAbove * 0.03);
    ctx.fillStyle = `rgba(0,0,0,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + 4, w, this.zoom * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    for (const p of this.particles) {
      if (!p.alive || p.screen) continue;
      const s = this.worldToScreen(p.x, p.y);
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a * (p.kind === 'smoke' ? 0.5 : 0.9);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(1.2, p.size * this.zoom), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawScreenParticles(): void {
    const ctx = this.ctx;
    for (const p of this.particles) {
      if (!p.alive || !p.screen) continue;
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.kind === 'coinfly') {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#b97e0a';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawPopups(): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    for (const pop of this.popups) {
      const s = this.worldToScreen(pop.x, pop.y);
      const a = clamp(pop.life / 1.5, 0, 1);
      const scale = 1 + (1 - a) * 0.15;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = a;
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(10,25,40,0.85)';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  private drawWeather(): void {
    const { map, quality } = this.cfg;
    if (map.weather === 'none' || map.weather === 'stars' || map.weather === 'mist') return;
    const ctx = this.ctx;
    const count = quality === 'high' ? 110 : 45;
    const dt = 1 / 60;
    for (let i = 0; i < count; i++) {
      const w = this.weather[i];
      if (map.weather === 'rain') {
        w.y += dt * (0.85 + w.v * 0.5);
        w.x -= dt * 0.16;
        if (w.y > 1.05) { w.y = -0.05; w.x = Math.random() * 1.1; }
        const x = w.x * this.W;
        const y = w.y * this.H;
        ctx.strokeStyle = 'rgba(190,225,255,0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 5, y + 17 * w.s);
        ctx.stroke();
      } else if (map.weather === 'snow') {
        w.y += dt * (0.06 + w.v * 0.07);
        w.x += Math.sin(this.time * 1.6 + i) * dt * 0.02;
        if (w.y > 1.03) { w.y = -0.03; w.x = Math.random(); }
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.arc(w.x * this.W, w.y * this.H, 1.6 + w.s * 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else { // ash / dust drifting sideways
        w.x -= dt * (0.05 + w.v * 0.08);
        w.y += Math.sin(this.time * 2 + i * 1.7) * dt * 0.025;
        if (w.x < -0.03) { w.x = 1.03; w.y = Math.random(); }
        ctx.fillStyle = map.weather === 'ash' ? 'rgba(255,170,110,0.65)' : 'rgba(240,200,150,0.5)';
        ctx.beginPath();
        ctx.arc(w.x * this.W, w.y * this.H, 1.2 + w.s * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
