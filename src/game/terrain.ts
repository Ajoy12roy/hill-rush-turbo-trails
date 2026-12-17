// Procedural terrain: a seeded height function h(x).
//
// The ground is NOT stored as a list of points. It is a maths function —
// a sum of sine waves with different wavelengths — so it is continuous,
// endless, identical on every visit for the same seed, and we can ask for
// the exact height AND slope at any x. That is what makes the physics
// smooth: wheels sample the true curve, never a jagged polyline.
//
//   h(x) = Σ  Aᵢ · sin(2π·x / λᵢ + φᵢ)
//
// Amplitude grows slowly with distance, so the first hills are gentle and
// the far country gets wild — difficulty without level design.

export class Terrain {
  private phases: number[] = [];
  private readonly waves = [
    { amp: 5.2, len: 96 },
    { amp: 3.0, len: 51 },
    { amp: 1.45, len: 27 },
    { amp: 0.4, len: 13.5 },
    { amp: 0.15, len: 7.2 },
  ];

  constructor(
    private seed: number,
    private roughness = 1,
  ) {
    // Deterministic pseudo-random phases from the seed (mulberry32).
    let s = seed >>> 0;
    const rand = () => {
      s |= 0; s = (s + 0x6d2b79f5) | 0;
      let z = Math.imul(s ^ (s >>> 15), 1 | s);
      z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };
    this.phases = this.waves.map(() => rand() * Math.PI * 2);
  }

  /** Difficulty ramp: 0.5 near the start → ~1.25 far away (v2: less wild). */
  private ramp(x: number): number {
    const d = Math.max(0, x);
    return (0.5 + Math.min(0.75, d / 1900)) * this.roughness;
  }

  /** Flat launch pad for the first metres so every run starts fair. */
  private padBlend(x: number): number {
    if (x < 6) return 0;
    if (x > 42) return 1;
    const t = (x - 6) / 36;
    return t * t * (3 - 2 * t); // smoothstep
  }

  height(x: number): number {
    const r = this.ramp(x) * this.padBlend(x);
    let h = 0;
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      h += w.amp * Math.sin((2 * Math.PI * x) / w.len + this.phases[i]);
    }
    return h * r;
  }

  /** Analytic derivative dh/dx — the slope, used for surface normals. */
  slope(x: number): number {
    const r = this.ramp(x) * this.padBlend(x);
    let d = 0;
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      d += w.amp * (2 * Math.PI / w.len) * Math.cos((2 * Math.PI * x) / w.len + this.phases[i]);
    }
    return d * r;
  }

  /** Unit normal pointing out of the ground at x. */
  normal(x: number): { x: number; y: number } {
    const s = this.slope(x);
    const inv = 1 / Math.hypot(s, 1);
    return { x: -s * inv, y: inv };
  }

  /** Unit tangent along the ground, pointing in +x direction. */
  tangent(x: number): { x: number; y: number } {
    const s = this.slope(x);
    const inv = 1 / Math.hypot(1, s);
    return { x: inv, y: s * inv };
  }
}

/** Small deterministic hash → [0,1). Used for decor + pickup placement. */
export function hash01(n: number, seed = 0): number {
  let z = (Math.imul(n | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
  z = Math.imul(z ^ (z >>> 13), 1274126177);
  return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
}
