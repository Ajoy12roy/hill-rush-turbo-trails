// Shared types for Hill Rush: Turbo Trails.
// Keeping every shape in one file makes the data files (vehicles, maps,
// missions) easy to extend: add an entry, the UI picks it up automatically.

export type Lang = 'en' | 'bn';
export type ModeId = 'endless' | 'missions' | 'timetrial' | 'daily' | 'zen' | 'ghost' | 'championship' | 'delivery';

export interface VehicleDef {
  id: string;
  nameEn: string;
  nameBn: string;
  descEn: string;
  descBn: string;
  price: number; // coins; 0 = starter
  // Physics flavour. These feed directly into the simulation in engine.ts.
  engine: number; // drive force multiplier
  grip: number; // tyre traction multiplier
  stability: number; // resistance to tipping (inertia + air control)
  fuel: number; // fuel capacity multiplier (seconds of driving)
  mass: number; // real kilograms — drives inertia, jump height, suspension sag
  aero: number; // downforce coefficient: speed² presses the vehicle onto the road
  rearWheelScale?: number; // drawn+physics rear tyre radius multiplier (default 1)
  frontWheelScale?: number; // drawn+physics front tyre radius multiplier (default 1)
  wheelBase: number; // metres between axles
  wheelR: number; // wheel radius in metres
  bodyH: number; // chassis height above axles (visual + head position)
  colors: string[]; // paint choices
}

export interface MapDef {
  id: string;
  nameEn: string;
  nameBn: string;
  descEn: string;
  descBn: string;
  price: number; // coins
  unlockDistance: number; // OR reach this best distance (m) on any map
  seed: number;
  gravity: number; // m/s^2 (Moon/Mars are lower)
  grip: number; // surface traction multiplier (snow/sand are slippery)
  roughness: number; // terrain amplitude multiplier
  weather: 'none' | 'rain' | 'snow' | 'ash' | 'dust' | 'stars' | 'mist';
  decor: 'trees' | 'village' | 'cactus' | 'pines' | 'palms' | 'rocks' | 'craters' | 'marsrocks' | 'rainforest' | 'city';
  palette: {
    skyTop: string;
    skyMid: string;
    skyBot: string;
    sun: string;
    far: string;
    mid: string;
    ground: string;
    groundDark: string;
    groundLine: string;
    accent: string;
  };
}

export type MissionKind = 'distance' | 'coins' | 'flips' | 'airtime' | 'clean' | 'earn' | 'refuel' | 'delivery' | 'ghostwin' | 'championship';

export interface MissionDef {
  id: string;
  kind: MissionKind;
  target: number;
  mapId?: string; // undefined = any map
  reward: number; // coins
  titleEn: string;
  titleBn: string;
}

export interface AchievementDef {
  id: string;
  icon: string;
  titleEn: string;
  titleBn: string;
  descEn: string;
  descBn: string;
  reward: number;
}

export interface UpgradeSet {
  engine: number; // 0..5
  tires: number;
  suspension: number;
  fuel: number;
}

export interface RunResult {
  distance: number;
  coins: number; // coins + gems value collected in run
  flips: number;
  airtime: number;
  bestAir?: number;
  best: number;
  isRecord: boolean;
  reason: 'crash' | 'fuel' | 'time' | 'quit' | 'mission';
  missionDone: boolean;
  missionReward: number;
  vehicleId: string;
  mapId: string;
  mode: ModeId;
  refuels?: number; // fuel-station refills this run
  deliveries?: number; // completed deliveries (Delivery Rush)
  ghostWin?: boolean; // beat the stored ghost (Ghost Race)
  ghostSamples?: GhostSample[]; // recorded run for future ghost racing
  champPoints?: number; // points earned this championship stage
}

export interface GhostSample { t: number; x: number; y: number; a: number }
export interface GhostRecord { distance: number; vehicleId: string; samples: GhostSample[] }

export interface HudState {
  distance: number;
  speedKmh: number;
  fuel01: number;
  coins: number;
  timeLeft: number | null;
  flips: number;
  objective: string | null;
  objective01: number;
  lowFuel: boolean;
  nitro01: number;
  shield: boolean;
  nextStationM: number | null; // metres to the next fuel station
  refilling: boolean;
  carrying: boolean; // Delivery Rush package on board
}

export interface BestRun {
  distance: number;
  vehicleId: string;
  mapId: string;
  mode: ModeId;
  date: string;
}
