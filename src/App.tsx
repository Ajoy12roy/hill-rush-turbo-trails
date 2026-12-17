import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapPreview, VehiclePreview } from './components/Previews';
import { audio } from './game/audio';
import { ACHIEVEMENTS, MAPS, MISSIONS, UPGRADE_COSTS, UPGRADE_KEYS, VEHICLES, mapById, vehicleById } from './game/data';
import { Engine } from './game/engine';
import { num, t, type StringKey } from './game/i18n';
import { defaultSave, loadSave, storeSave, upgradesFor, wipeSave, type SaveData } from './game/storage';
import type { HudState, Lang, MissionDef, ModeId, RunResult } from './game/types';

type Screen = 'menu' | 'garage' | 'maps' | 'modes' | 'missions' | 'achievements' | 'stats' | 'settings' | 'help' | 'playing';

const MODE_META: { id: ModeId; icon: string; title: StringKey; desc: StringKey }[] = [
  { id: 'endless', icon: '♾️', title: 'modeEndless', desc: 'modeEndlessDesc' },
  { id: 'missions', icon: '🎯', title: 'modeMissions', desc: 'modeMissionsDesc' },
  { id: 'timetrial', icon: '⏱️', title: 'modeTime', desc: 'modeTimeDesc' },
  { id: 'daily', icon: '📅', title: 'modeDaily', desc: 'modeDailyDesc' },
  { id: 'ghost', icon: '👻', title: 'modeGhost', desc: 'modeGhostDesc' },
  { id: 'championship', icon: '🏆', title: 'modeChamp', desc: 'modeChampDesc' },
  { id: 'delivery', icon: '📦', title: 'modeDelivery', desc: 'modeDeliveryDesc' },
  { id: 'zen', icon: '☮️', title: 'modeZen', desc: 'modeZenDesc' },
];

/** Championship Cup: 5 stages across 5 maps with rising targets. */
const CHAMP_STAGES = [
  { mapId: 'hills', target: 600 },
  { mapId: 'village', target: 650 },
  { mapId: 'desert', target: 700 },
  { mapId: 'snow', target: 700 },
  { mapId: 'beach', target: 750 },
];

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dateSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Animated count-up number for the run summary. */
function CountUp({ value, lang }: { value: number; lang: Lang }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 900);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{num(lang, shown)}</>;
}

export default function App() {
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [screen, setScreen] = useState<Screen>('menu');
  const [mode, setMode] = useState<ModeId>('endless');
  const [mission, setMission] = useState<MissionDef | null>(null);
  const [runKey, setRunKey] = useState(0);
  const [hud, setHud] = useState<HudState | null>(null);
  const [paused, setPaused] = useState(false);
  const [summary, setSummary] = useState<(RunResult & {
    totalReward: number;
    champStage?: number; champTotal?: number; champComplete?: boolean; champWon?: boolean;
  }) | null>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const [garageId, setGarageId] = useState(save.vehicleId);
  const [showTutorial, setShowTutorial] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pedal, setPedal] = useState({ gas: false, brake: false });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const runStartRef = useRef(0);
  const toastId = useRef(0);

  const lang = save.settings.lang;
  const vehicle = vehicleById(save.vehicleId);
  const map = mapById(save.mapId);
  const color = save.paint[vehicle.id] ?? vehicle.colors[0];
  const bestAny = useMemo(() => Math.max(0, ...Object.values(save.bestPerMap)), [save.bestPerMap]);

  const daily = useMemo(() => {
    const key = todayKey();
    const seed = dateSeed(key);
    const vList = VEHICLES.filter((v) => save.unlockedVehicles.includes(v.id));
    const mList = MAPS.filter((m) => save.unlockedMaps.includes(m.id));
    return {
      key, seed,
      vehicle: vList[seed % vList.length] ?? VEHICLES[0],
      map: mList[(seed >> 4) % mList.length] ?? MAPS[0],
      best: save.dailyBest[key] ?? 0,
    };
  }, [save.unlockedVehicles, save.unlockedMaps, save.dailyBest]);

  const toast = useCallback((msg: string) => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-2), { id, msg }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 3600);
  }, []);

  // Persist + audio settings sync
  useEffect(() => { storeSave(save); }, [save]);
  useEffect(() => {
    audio.soundOn = save.settings.sound;
    audio.musicOn = save.settings.music;
    if (!save.settings.music) audio.stopMusic();
  }, [save.settings.sound, save.settings.music]);

  // First user gesture unlocks WebAudio + starts the music loop.
  useEffect(() => {
    const unlock = () => {
      audio.init();
      if (audio.musicOn) audio.startMusic();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // UI click sounds on every button
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('button')) { audio.init(); audio.click(); }
    };
    window.addEventListener('click', onClick);
    return () => window.removeEventListener('click', onClick);
  }, []);

  const checkAchievements = useCallback((draft: SaveData, extra?: { distance?: number; bestAir?: number }): SaveData => {
    const have = new Set(draft.achievements);
    const conditions: Record<string, boolean> = {
      'first-run': draft.stats.runs >= 1,
      'first-flip': draft.stats.totalFlips >= 1,
      'dist-500': (extra?.distance ?? 0) >= 500 || bestAny >= 500,
      'dist-1000': (extra?.distance ?? 0) >= 1000 || bestAny >= 1000,
      'dist-2000': (extra?.distance ?? 0) >= 2000 || bestAny >= 2000,
      'flips-10': draft.stats.totalFlips >= 10,
      'flips-50': draft.stats.totalFlips >= 50,
      'coins-1000': draft.stats.totalCoins >= 1000,
      'coins-10000': draft.stats.totalCoins >= 10000,
      'vehicles-4': draft.unlockedVehicles.length >= 4,
      'vehicles-all': draft.unlockedVehicles.length >= VEHICLES.length,
      'maps-all': draft.unlockedMaps.length >= MAPS.length,
      'missions-10': draft.missionsDone.length >= 10,
      'air-5': (extra?.bestAir ?? draft.stats.bestAir) >= 5,
      'refuel-5': draft.stats.refuels >= 5,
      'delivery-10': draft.stats.deliveries >= 10,
      'ghost-win': draft.stats.ghostWins >= 1,
      'champ-trophy': draft.championship.trophies >= 1,
    };
    let coins = draft.coins;
    const newly: string[] = [];
    for (const a of ACHIEVEMENTS) {
      if (!have.has(a.id) && conditions[a.id]) {
        have.add(a.id);
        newly.push(a.id);
        coins += a.reward;
        const title = lang === 'bn' ? a.titleBn : a.titleEn;
        window.setTimeout(() => toast(`${a.icon} ${t(lang, 'achievementUnlocked')} ${title} (+${a.reward})`), 350);
      }
    }
    if (newly.length) audio.unlock();
    return { ...draft, coins, achievements: [...have] };
  }, [bestAny, lang, toast]);

  const handleRunEnd = useCallback((r: Omit<RunResult, 'best' | 'isRecord' | 'missionReward'>) => {
    const seconds = Math.max(1, Math.round((Date.now() - runStartRef.current) / 1000));
    setSave((prev) => {
      const prevBest = prev.bestPerMap[r.mapId] ?? 0;
      const isRecord = r.distance > prevBest && r.distance > 0;
      let missionReward = 0;
      let missionsDone = prev.missionsDone;
      if (r.missionDone && mission && !prev.missionsDone.includes(mission.id)) {
        missionReward = mission.reward;
        missionsDone = [...prev.missionsDone, mission.id];
      }
      // Championship bookkeeping: points, stage advance, trophy + prize.
      let championship = prev.championship;
      let champStage: number | undefined;
      let champTotal: number | undefined;
      let champComplete = false;
      let champWon = false;
      let cupPrize = 0;
      if (r.mode === 'championship') {
        champStage = prev.championship.stage;
        const results = [...prev.championship.results, r.champPoints ?? 0];
        champTotal = results.reduce((a, b) => a + b, 0);
        if (champStage >= CHAMP_STAGES.length - 1) {
          champComplete = true;
          champWon = champTotal >= 250;
          cupPrize = champWon ? 3000 : 800;
          championship = {
            stage: CHAMP_STAGES.length, points: champTotal, results,
            trophies: prev.championship.trophies + (champWon ? 1 : 0),
            bestPoints: Math.max(prev.championship.bestPoints, champTotal),
            active: false,
          };
        } else {
          championship = { ...prev.championship, stage: champStage + 1, points: champTotal, results, active: true };
        }
      }
      // Ghost bookkeeping: keep the best recorded run per map.
      let ghosts = prev.ghosts;
      if (r.ghostSamples && r.ghostSamples.length > 5 && r.distance > (prev.ghosts[r.mapId]?.distance ?? 0)) {
        ghosts = { ...prev.ghosts, [r.mapId]: { distance: r.distance, vehicleId: r.vehicleId, samples: r.ghostSamples } };
      }
      const totalReward = r.coins + missionReward + cupPrize;
      const draft: SaveData = {
        ...prev,
        coins: prev.coins + totalReward,
        missionsDone,
        bestPerMap: { ...prev.bestPerMap, [r.mapId]: Math.max(prevBest, r.distance) },
        dailyBest: r.mode === 'daily'
          ? { ...prev.dailyBest, [todayKey()]: Math.max(prev.dailyBest[todayKey()] ?? 0, r.distance) }
          : prev.dailyBest,
        stats: {
          totalDistance: prev.stats.totalDistance + r.distance,
          totalCoins: prev.stats.totalCoins + totalReward,
          totalFlips: prev.stats.totalFlips + r.flips,
          playSeconds: prev.stats.playSeconds + seconds,
          runs: prev.stats.runs + 1,
          bestAir: Math.max(prev.stats.bestAir, r.bestAir ?? 0),
          refuels: prev.stats.refuels + (r.refuels ?? 0),
          deliveries: prev.stats.deliveries + (r.deliveries ?? 0),
          ghostWins: prev.stats.ghostWins + (r.ghostWin ? 1 : 0),
        },
        ghosts,
        championship,
        leaderboard: [...prev.leaderboard, {
          distance: r.distance, vehicleId: r.vehicleId, mapId: r.mapId, mode: r.mode, date: todayKey(),
        }].sort((a, b) => b.distance - a.distance).slice(0, 10),
      };
      const finalSave = checkAchievements(draft, { distance: r.distance, bestAir: r.bestAir });
      setSummary({ ...r, best: Math.max(prevBest, r.distance), isRecord, missionReward, totalReward, champStage, champTotal, champComplete, champWon });
      if (isRecord || missionReward > 0) {
        window.setTimeout(() => engineRef.current?.confetti(), 250);
      }
      return finalSave;
    });
  }, [mission, checkAchievements]);

  // Engine lifecycle: demo autopilot behind menus, real run while playing.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const isPlay = screen === 'playing';
    const runVehicle = isPlay && mode === 'daily' ? daily.vehicle : vehicle;
    const runMap = isPlay && mode === 'daily' ? daily.map : map;
    const engine = new Engine({
      canvas,
      vehicle: runVehicle,
      color: save.paint[runVehicle.id] ?? runVehicle.colors[0],
      map: runMap,
      mode,
      upgrades: upgradesFor(save, runVehicle.id),
      quality: save.settings.quality,
      lang,
      mission,
      ghost: isPlay && mode === 'ghost' ? (save.ghosts[runMap.id] ?? null) : null,
      champTarget: isPlay && mode === 'championship'
        ? CHAMP_STAGES[Math.min(save.championship.stage, CHAMP_STAGES.length - 1)].target : undefined,
      champStage: isPlay && mode === 'championship' ? save.championship.stage : undefined,
      seedOverride: isPlay && mode === 'daily' ? daily.seed : undefined,
      demo: !isPlay,
      objectiveText: (value, target) => {
        if (!mission) return '';
        const title = lang === 'bn' ? mission.titleBn : mission.titleEn;
        return `${title} — ${num(lang, value)}/${num(lang, target)}`;
      },
      onHud: setHud,
      onEnd: handleRunEnd,
      onToast: toast,
    });
    engineRef.current = engine;
    engine.paused = paused || showTutorial;
    engine.start();
    if (isPlay) runStartRef.current = Date.now();
    return () => {
      engine.destroy();
      if (engineRef.current === engine) engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, runKey]);

  useEffect(() => {
    if (engineRef.current) engineRef.current.paused = paused || showTutorial;
  }, [paused, showTutorial]);

  const startRun = (m: ModeId, ms: MissionDef | null = null) => {
    audio.init();
    setMode(m);
    setMission(ms);
    setSummary(null);
    setPaused(false);
    setHud(null);
    if (!save.seenTutorial) setShowTutorial(true);
    setScreen('playing');
    setRunKey((k) => k + 1);
  };

  const startChampionship = (ms: MissionDef | null = null) => {
    // Resume an active cup, or start a fresh one at stage 1.
    const champ = save.championship.active && save.championship.stage < CHAMP_STAGES.length
      ? save.championship
      : { ...save.championship, stage: 0, points: 0, results: [], active: true };
    const stage = CHAMP_STAGES[champ.stage];
    setSave((s) => ({ ...s, championship: champ, mapId: stage.mapId }));
    startRun('championship', ms);
  };

  const startMission = (ms: MissionDef) => {
    if (ms.mapId) setSave((s) => ({ ...s, mapId: ms.mapId as string }));
    // Each mission kind plays in its home mode.
    if (ms.kind === 'ghostwin') startRun('ghost', ms);
    else if (ms.kind === 'delivery') startRun('delivery', ms);
    else if (ms.kind === 'championship') startChampionship(ms);
    else if (ms.kind === 'refuel') startRun('endless', ms);
    else startRun('missions', ms);
  };

  const restartRun = () => {
    setSummary(null);
    setPaused(false);
    engineRef.current?.restart();
    runStartRef.current = Date.now();
  };

  const quitToMenu = () => {
    setSummary(null);
    setPaused(false);
    setPedal({ gas: false, brake: false });
    setScreen('menu');
  };

  // Keyboard controls
  useEffect(() => {
    if (screen !== 'playing') return;
    const down = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (['ArrowRight', 'ArrowLeft', ' '].includes(e.key)) e.preventDefault();
      if (!eng) return;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { eng.input.gas = true; setPedal((p) => ({ ...p, gas: true })); }
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { eng.input.brake = true; setPedal((p) => ({ ...p, brake: true })); }
      if (e.key === 'r' || e.key === 'R') restartRun();
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') setPaused((p) => !p);
      if (e.key === 'm' || e.key === 'M') {
        setSave((s) => ({ ...s, settings: { ...s.settings, sound: !s.settings.sound } }));
      }
      if (e.key === 'f' || e.key === 'F') toggleFullscreen();
    };
    const up = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { eng.input.gas = false; setPedal((p) => ({ ...p, gas: false })); }
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { eng.input.brake = false; setPedal((p) => ({ ...p, brake: false })); }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  };

  const setLang = (l: Lang) => setSave((s) => ({ ...s, settings: { ...s.settings, lang: l } }));

  const unlockVehicle = (id: string) => {
    const v = vehicleById(id);
    if (save.unlockedVehicles.includes(id)) {
      setSave((s) => ({ ...s, vehicleId: id }));
      return;
    }
    if (save.coins < v.price) { toast(t(lang, 'notEnough')); return; }
    audio.unlock();
    setSave((s) => checkAchievements({
      ...s, coins: s.coins - v.price,
      unlockedVehicles: [...s.unlockedVehicles, id], vehicleId: id,
    }));
    toast(`🚗 ${lang === 'bn' ? v.nameBn : v.nameEn} ✓`);
  };

  const unlockMap = (id: string) => {
    const m = mapById(id);
    if (save.unlockedMaps.includes(id)) {
      setSave((s) => ({ ...s, mapId: id }));
      return;
    }
    const freeByDistance = bestAny >= m.unlockDistance && m.unlockDistance > 0;
    if (!freeByDistance && save.coins < m.price) { toast(t(lang, 'notEnough')); return; }
    audio.unlock();
    setSave((s) => checkAchievements({
      ...s,
      coins: freeByDistance ? s.coins : s.coins - m.price,
      unlockedMaps: [...s.unlockedMaps, id], mapId: id,
    }));
    toast(`🗺️ ${lang === 'bn' ? m.nameBn : m.nameEn} ✓`);
  };

  const buyUpgrade = (vehicleId: string, key: (typeof UPGRADE_KEYS)[number]) => {
    const cur = upgradesFor(save, vehicleId);
    const level = cur[key];
    if (level >= 5) return;
    const cost = UPGRADE_COSTS[level];
    if (save.coins < cost) { toast(t(lang, 'notEnough')); return; }
    audio.unlock();
    setSave((s) => ({
      ...s,
      coins: s.coins - cost,
      upgrades: { ...s.upgrades, [vehicleId]: { ...upgradesFor(s, vehicleId), [key]: level + 1 } },
    }));
  };

  const pedalHandlers = (kind: 'gas' | 'brake') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      if (engineRef.current) engineRef.current.input[kind] = true;
      setPedal((p) => ({ ...p, [kind]: true }));
    },
    onPointerUp: () => {
      if (engineRef.current) engineRef.current.input[kind] = false;
      setPedal((p) => ({ ...p, [kind]: false }));
    },
    onPointerCancel: () => {
      if (engineRef.current) engineRef.current.input[kind] = false;
      setPedal((p) => ({ ...p, [kind]: false }));
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const garageVehicle = vehicleById(garageId);
  const garageColor = save.paint[garageVehicle.id] ?? garageVehicle.colors[0];
  const garageUpgrades = upgradesFor(save, garageVehicle.id);
  const statBars: { label: StringKey; value: number }[] = [
    { label: 'statSpeed', value: Math.min(1, garageVehicle.engine / 1.9) },
    { label: 'statGrip', value: Math.min(1, garageVehicle.grip / 1.55) },
    { label: 'statStability', value: Math.min(1, garageVehicle.stability / 1.5) },
    { label: 'statFuel', value: Math.min(1, garageVehicle.fuel / 1.45) },
    { label: 'downforce', value: Math.min(1, garageVehicle.aero / 2.2) },
  ];
  const upgradeLabels: Record<(typeof UPGRADE_KEYS)[number], { icon: string; label: StringKey }> = {
    engine: { icon: '🔥', label: 'engine' },
    tires: { icon: '🛞', label: 'tires' },
    suspension: { icon: '🌀', label: 'suspension' },
    fuel: { icon: '⛽', label: 'fuelTank' },
  };

  return (
    <div className="app">
      <canvas ref={canvasRef} className="game-canvas" />
      <div className="rotate-hint">{t(lang, 'rotateHint')}</div>

      {/* Toasts */}
      <div className="toasts">
        {toasts.map((x) => <div key={x.id} className="toast">{x.msg}</div>)}
      </div>

      {screen !== 'playing' && (
        <div className="menu-shade">
          <header className="topbar">
            <div className="coin-pill" data-testid="coin-balance">🪙 {num(lang, save.coins)}</div>
            <div className="topbar-actions">
              <button className="icon-btn" onClick={() => setLang(lang === 'en' ? 'bn' : 'en')} aria-label="Language">
                {lang === 'en' ? 'বাংলা' : 'EN'}
              </button>
              <button
                className="icon-btn"
                aria-label="Sound"
                onClick={() => setSave((s) => ({ ...s, settings: { ...s.settings, sound: !s.settings.sound } }))}
              >
                {save.settings.sound ? '🔊' : '🔇'}
              </button>
              <button className="icon-btn" onClick={toggleFullscreen} aria-label={t(lang, 'fullscreen')}>⛶</button>
            </div>
          </header>

          {screen === 'menu' && (
            <main className="menu-main">
              <h1 className="logo">
                <span className="logo-hill">HILL RUSH</span>
                <span className="logo-sub">TURBO TRAILS</span>
              </h1>
              <p className="tagline">{t(lang, 'tagline')}</p>
              <div className="selection-chips">
                <button className="chip" onClick={() => { setGarageId(vehicle.id); setScreen('garage'); }}>
                  🚗 {lang === 'bn' ? vehicle.nameBn : vehicle.nameEn}
                </button>
                <button className="chip" onClick={() => setScreen('maps')}>
                  🗺️ {lang === 'bn' ? map.nameBn : map.nameEn}
                  {bestAny > 0 && <> · {t(lang, 'best')} {num(lang, save.bestPerMap[map.id] ?? 0)}m</>}
                </button>
              </div>
              <button className="play-btn" data-testid="play-button" onClick={() => startRun('endless')}>
                {t(lang, 'play')}
              </button>
              <nav className="menu-grid">
                <button onClick={() => { setGarageId(vehicle.id); setScreen('garage'); }}>🚙 {t(lang, 'garage')}</button>
                <button onClick={() => setScreen('maps')}>🗺️ {t(lang, 'maps')}</button>
                <button onClick={() => setScreen('modes')}>🎮 {t(lang, 'modes')}</button>
                <button onClick={() => setScreen('missions')}>🎯 {t(lang, 'missions')}</button>
                <button onClick={() => setScreen('achievements')}>🏆 {t(lang, 'achievements')}</button>
                <button onClick={() => setScreen('stats')}>📊 {t(lang, 'stats')}</button>
                <button onClick={() => setScreen('settings')}>⚙️ {t(lang, 'settings')}</button>
                <button onClick={() => setScreen('help')}>❓ {t(lang, 'howTo')}</button>
              </nav>
              <p className="keys-hint">{t(lang, 'keysHint')}</p>
            </main>
          )}

          {screen !== 'menu' && (
            <main className="panel">
              <div className="panel-head">
                <button className="back-btn" onClick={() => setScreen('menu')}>{t(lang, 'back')}</button>
                <h2>
                  {screen === 'garage' && `🚙 ${t(lang, 'garage')} (${num(lang, VEHICLES.length)})`}
                  {screen === 'maps' && `🗺️ ${t(lang, 'maps')} (${num(lang, MAPS.length)})`}
                  {screen === 'modes' && `🎮 ${t(lang, 'modes')} (${num(lang, MODE_META.length)})`}
                  {screen === 'missions' && `🎯 ${t(lang, 'missions')} (${num(lang, MISSIONS.length)})`}
                  {screen === 'achievements' && `🏆 ${t(lang, 'achievements')}`}
                  {screen === 'stats' && `📊 ${t(lang, 'stats')}`}
                  {screen === 'settings' && `⚙️ ${t(lang, 'settings')}`}
                  {screen === 'help' && `❓ ${t(lang, 'howTo')}`}
                </h2>
                <div className="coin-pill small">🪙 {num(lang, save.coins)}</div>
              </div>
              <div className="panel-body">
                {screen === 'garage' && (
                  <>
                    <div className="garage-hero">
                      <VehiclePreview vehicle={garageVehicle} color={garageColor} big />
                      <div className="garage-info">
                        <h3>{lang === 'bn' ? garageVehicle.nameBn : garageVehicle.nameEn}</h3>
                        <p>{lang === 'bn' ? garageVehicle.descBn : garageVehicle.descEn}</p>
                        <p className="weight-line">⚖️ {t(lang, 'weight')}: <strong>{num(lang, garageVehicle.mass)} kg</strong>
                          {' · '}🪽 {t(lang, 'downforce')}: <strong>{garageVehicle.aero.toFixed(2)}</strong></p>
                        {statBars.map((s) => (
                          <div key={s.label} className="stat-row">
                            <span>{t(lang, s.label)}</span>
                            <div className="stat-bar"><div style={{ width: `${Math.round(s.value * 100)}%` }} /></div>
                          </div>
                        ))}
                        <div className="paint-row">
                          <span>{t(lang, 'paint')}:</span>
                          {garageVehicle.colors.map((c) => (
                            <button
                              key={c}
                              className={`paint-dot ${garageColor === c ? 'active' : ''}`}
                              style={{ background: c }}
                              aria-label={`Paint ${c}`}
                              onClick={() => setSave((s) => ({ ...s, paint: { ...s.paint, [garageVehicle.id]: c } }))}
                            />
                          ))}
                        </div>
                        {save.unlockedVehicles.includes(garageVehicle.id) ? (
                          <button
                            className="primary-btn"
                            disabled={save.vehicleId === garageVehicle.id}
                            onClick={() => unlockVehicle(garageVehicle.id)}
                          >
                            {save.vehicleId === garageVehicle.id ? t(lang, 'selected') : t(lang, 'select')}
                          </button>
                        ) : (
                          <button className="primary-btn gold" onClick={() => unlockVehicle(garageVehicle.id)}>
                            🔓 {t(lang, 'unlock')} · 🪙 {num(lang, garageVehicle.price)}
                          </button>
                        )}
                      </div>
                    </div>
                    <h4 className="section-title">⬆️ {t(lang, 'upgrades')} — {lang === 'bn' ? garageVehicle.nameBn : garageVehicle.nameEn}</h4>
                    <div className="upgrade-grid">
                      {UPGRADE_KEYS.map((key) => {
                        const level = garageUpgrades[key];
                        return (
                          <div key={key} className="upgrade-card">
                            <div className="upgrade-name">{upgradeLabels[key].icon} {t(lang, upgradeLabels[key].label)}</div>
                            <div className="pips">
                              {[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < level ? 'pip on' : 'pip'} />)}
                            </div>
                            {level >= 5 ? (
                              <div className="max-label">{t(lang, 'maxLevel')}</div>
                            ) : (
                              <button
                                className="upgrade-btn"
                                disabled={!save.unlockedVehicles.includes(garageVehicle.id)}
                                onClick={() => buyUpgrade(garageVehicle.id, key)}
                              >
                                🪙 {num(lang, UPGRADE_COSTS[level])}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className="card-grid">
                      {VEHICLES.map((v) => {
                        const owned = save.unlockedVehicles.includes(v.id);
                        return (
                          <button
                            key={v.id}
                            className={`vehicle-card ${garageId === v.id ? 'active' : ''} ${save.vehicleId === v.id ? 'chosen' : ''}`}
                            onClick={() => setGarageId(v.id)}
                          >
                            <VehiclePreview vehicle={v} color={save.paint[v.id] ?? v.colors[0]} />
                            <div className="card-name">{lang === 'bn' ? v.nameBn : v.nameEn}</div>
                            <div className="card-sub">
                              {save.vehicleId === v.id ? `✓ ${t(lang, 'selected')}` : owned ? t(lang, 'select') : `🔒 🪙 ${num(lang, v.price)}`}
                              {' · ⚖️ '}{num(lang, v.mass)} kg
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {screen === 'maps' && (
                  <div className="card-grid maps">
                    {MAPS.map((m) => {
                      const owned = save.unlockedMaps.includes(m.id);
                      const freeByDistance = !owned && m.unlockDistance > 0 && bestAny >= m.unlockDistance;
                      return (
                        <div key={m.id} className={`map-card ${save.mapId === m.id ? 'chosen' : ''}`}>
                          <MapPreview map={m} />
                          <div className="card-name">{lang === 'bn' ? m.nameBn : m.nameEn}</div>
                          <p className="card-desc">{lang === 'bn' ? m.descBn : m.descEn}</p>
                          <div className="map-meta">
                            <span>🌍 {t(lang, 'gravity')} {m.gravity}</span>
                            <span>🛞 {t(lang, 'gripLabel')} {Math.round(m.grip * 100)}%</span>
                            <span>🏆 {num(lang, save.bestPerMap[m.id] ?? 0)}m</span>
                          </div>
                          {owned ? (
                            <button className="primary-btn" disabled={save.mapId === m.id} onClick={() => unlockMap(m.id)}>
                              {save.mapId === m.id ? t(lang, 'selected') : t(lang, 'select')}
                            </button>
                          ) : (
                            <button className="primary-btn gold" onClick={() => unlockMap(m.id)}>
                              🔓 {t(lang, 'unlock')} · {freeByDistance ? 'FREE 🎉' : `🪙 ${num(lang, m.price)}`}
                            </button>
                          )}
                          {!owned && m.unlockDistance > 0 && (
                            <div className="unlock-note">
                              {t(lang, 'orReach')} {num(lang, m.unlockDistance)}{t(lang, 'anywhere')} ({num(lang, bestAny)}m)
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {screen === 'modes' && (
                  <div className="mode-list">
                    {MODE_META.map((mm) => (
                      <div key={mm.id} className="mode-card">
                        <div className="mode-icon">{mm.icon}</div>
                        <div className="mode-text">
                          <h3>{t(lang, mm.title)}</h3>
                          <p>{t(lang, mm.desc)}</p>
                          {mm.id === 'daily' && (
                            <p className="daily-note">
                              📅 {daily.key} · 🚗 {lang === 'bn' ? daily.vehicle.nameBn : daily.vehicle.nameEn}
                              {' '}· 🗺️ {lang === 'bn' ? daily.map.nameBn : daily.map.nameEn}
                              {' '}· {t(lang, 'dailyBest')}: {num(lang, daily.best)}m
                            </p>
                          )}
                          {mm.id === 'missions' && (
                            <p className="daily-note">🎯 {num(lang, save.missionsDone.length)}/{num(lang, MISSIONS.length)} {t(lang, 'completed')}</p>
                          )}
                          {mm.id === 'ghost' && (
                            <p className="daily-note">👻 {save.ghosts[map.id]
                              ? `${t(lang, 'ghostBest')}: ${num(lang, save.ghosts[map.id].distance)}m · ${lang === 'bn' ? map.nameBn : map.nameEn}`
                              : t(lang, 'noGhost')}</p>
                          )}
                          {mm.id === 'championship' && (
                            <p className="daily-note">🏆 {save.championship.active
                              ? `${t(lang, 'cupProgress')}: ${t(lang, 'stage')} ${num(lang, save.championship.stage + 1)}/${num(lang, 5)} · ${num(lang, save.championship.points)} ${t(lang, 'points')}`
                              : `${t(lang, 'trophies')}: ${num(lang, save.championship.trophies)} · ${t(lang, 'best')}: ${num(lang, save.championship.bestPoints)} ${t(lang, 'points')}`}</p>
                          )}
                          {mm.id === 'delivery' && (
                            <p className="daily-note">📦 {t(lang, 'deliveries')}: {num(lang, save.stats.deliveries)}</p>
                          )}
                        </div>
                        <button
                          className="primary-btn"
                          onClick={() => {
                            if (mm.id === 'missions') setScreen('missions');
                            else if (mm.id === 'championship') startChampionship();
                            else startRun(mm.id);
                          }}
                        >
                          {mm.id === 'missions' ? t(lang, 'missions')
                            : mm.id === 'championship'
                              ? (save.championship.active ? t(lang, 'continueCup') : t(lang, 'startCup'))
                              : t(lang, 'startRun')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {screen === 'missions' && (
                  <div className="mission-list">
                    {MISSIONS.map((ms, idx) => {
                      const done = save.missionsDone.includes(ms.id);
                      const mapLocked = ms.mapId ? !save.unlockedMaps.includes(ms.mapId) : false;
                      const mm = ms.mapId ? mapById(ms.mapId) : null;
                      return (
                        <div key={ms.id} className={`mission-card ${done ? 'done' : ''}`}>
                          <div className="mission-num">{done ? '✅' : num(lang, idx + 1)}</div>
                          <div className="mission-text">
                            <h4>{lang === 'bn' ? ms.titleBn : ms.titleEn}</h4>
                            <p>
                              {mm && <>🗺️ {lang === 'bn' ? mm.nameBn : mm.nameEn} · </>}
                              {t(lang, 'reward')}: 🪙 {num(lang, ms.reward)}
                              {done && <> · {t(lang, 'completed')}</>}
                              {mapLocked && <> · 🔒 {t(lang, 'locked')}</>}
                            </p>
                          </div>
                          <button
                            className="primary-btn"
                            disabled={mapLocked}
                            onClick={() => startMission(ms)}
                          >
                            {t(lang, 'startRun')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {screen === 'achievements' && (
                  <div className="card-grid achievements">
                    {ACHIEVEMENTS.map((a) => {
                      const got = save.achievements.includes(a.id);
                      return (
                        <div key={a.id} className={`achievement-card ${got ? 'got' : 'locked-card'}`}>
                          <div className="achievement-icon">{got ? a.icon : '🔒'}</div>
                          <h4>{lang === 'bn' ? a.titleBn : a.titleEn}</h4>
                          <p>{lang === 'bn' ? a.descBn : a.descEn}</p>
                          <div className="card-sub">🪙 {num(lang, a.reward)}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {screen === 'stats' && (
                  <div className="stats-wrap">
                    <div className="stats-grid">
                      <div className="stat-box"><span>{t(lang, 'totalDistance')}</span><strong>{num(lang, save.stats.totalDistance)} m</strong></div>
                      <div className="stat-box"><span>{t(lang, 'totalCoins')}</span><strong>🪙 {num(lang, save.stats.totalCoins)}</strong></div>
                      <div className="stat-box"><span>{t(lang, 'totalFlips')}</span><strong>🤸 {num(lang, save.stats.totalFlips)}</strong></div>
                      <div className="stat-box"><span>{t(lang, 'runs')}</span><strong>{num(lang, save.stats.runs)}</strong></div>
                      <div className="stat-box">
                        <span>{t(lang, 'playTime')}</span>
                        <strong>{num(lang, Math.floor(save.stats.playSeconds / 60))}m {num(lang, save.stats.playSeconds % 60)}s</strong>
                      </div>
                      <div className="stat-box"><span>🦅 {t(lang, 'airtime')}</span><strong>{save.stats.bestAir.toFixed(1)}s</strong></div>
                      <div className="stat-box"><span>⛽ {t(lang, 'refuels')}</span><strong>{num(lang, save.stats.refuels)}</strong></div>
                      <div className="stat-box"><span>📦 {t(lang, 'deliveries')}</span><strong>{num(lang, save.stats.deliveries)}</strong></div>
                      <div className="stat-box"><span>👻 {t(lang, 'ghostBest')}</span><strong>{num(lang, save.stats.ghostWins)} {lang === 'bn' ? 'জয়' : 'wins'}</strong></div>
                      <div className="stat-box"><span>🏆 {t(lang, 'trophies')}</span><strong>{num(lang, save.championship.trophies)}</strong></div>
                    </div>
                    <h4 className="section-title">🗺️ {t(lang, 'bestPerMap')}</h4>
                    <div className="stats-list">
                      {MAPS.map((m) => (
                        <div key={m.id} className="stats-row">
                          <span>{lang === 'bn' ? m.nameBn : m.nameEn}</span>
                          <strong>{num(lang, save.bestPerMap[m.id] ?? 0)} m</strong>
                        </div>
                      ))}
                    </div>
                    <h4 className="section-title">🏆 {t(lang, 'leaderboard')}</h4>
                    {save.leaderboard.length === 0 ? (
                      <p className="empty-note">{t(lang, 'noRuns')}</p>
                    ) : (
                      <div className="stats-list">
                        {save.leaderboard.map((r, i) => (
                          <div key={i} className="stats-row">
                            <span>{num(lang, i + 1)}. {num(lang, r.distance)} m</span>
                            <span>
                              {lang === 'bn' ? vehicleById(r.vehicleId).nameBn : vehicleById(r.vehicleId).nameEn}
                              {' · '}{lang === 'bn' ? mapById(r.mapId).nameBn : mapById(r.mapId).nameEn}
                              {' · '}{r.date}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {screen === 'settings' && (
                  <div className="settings-list">
                    <div className="setting-row">
                      <span>🔊 {t(lang, 'sound')}</span>
                      <button className={`toggle ${save.settings.sound ? 'on' : ''}`} onClick={() => setSave((s) => ({ ...s, settings: { ...s.settings, sound: !s.settings.sound } }))}>
                        {save.settings.sound ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <div className="setting-row">
                      <span>🎵 {t(lang, 'music')}</span>
                      <button
                        className={`toggle ${save.settings.music ? 'on' : ''}`}
                        onClick={() => {
                          const next = !save.settings.music;
                          setSave((s) => ({ ...s, settings: { ...s.settings, music: next } }));
                          if (next) { audio.init(); audio.musicOn = true; audio.startMusic(); }
                        }}
                      >
                        {save.settings.music ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <div className="setting-row">
                      <span>🌐 {t(lang, 'language')}</span>
                      <div className="seg">
                        <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>English</button>
                        <button className={lang === 'bn' ? 'active' : ''} onClick={() => setLang('bn')}>বাংলা</button>
                      </div>
                    </div>
                    <div className="setting-row">
                      <span>✨ {t(lang, 'quality')}</span>
                      <div className="seg">
                        <button className={save.settings.quality === 'high' ? 'active' : ''} onClick={() => setSave((s) => ({ ...s, settings: { ...s.settings, quality: 'high' } }))}>{t(lang, 'high')}</button>
                        <button className={save.settings.quality === 'low' ? 'active' : ''} onClick={() => setSave((s) => ({ ...s, settings: { ...s.settings, quality: 'low' } }))}>{t(lang, 'low')}</button>
                      </div>
                    </div>
                    <div className="setting-row">
                      <span>⛶ {t(lang, 'fullscreen')}</span>
                      <button className="toggle" onClick={toggleFullscreen}>⛶</button>
                    </div>
                    <div className="setting-row danger">
                      <span>🗑️ {t(lang, 'resetSave')}</span>
                      {!confirmReset ? (
                        <button className="toggle danger-btn" onClick={() => setConfirmReset(true)}>{t(lang, 'resetSave')}</button>
                      ) : (
                        <span className="confirm-row">
                          <span>{t(lang, 'resetConfirm')}</span>
                          <button
                            className="toggle danger-btn"
                            onClick={() => { wipeSave(); setSave(defaultSave()); setConfirmReset(false); setScreen('menu'); }}
                          >
                            {t(lang, 'yes')}
                          </button>
                          <button className="toggle" onClick={() => setConfirmReset(false)}>{t(lang, 'cancel')}</button>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {screen === 'help' && (
                  <div className="help-list">
                    <div className="help-card"><span className="help-icon">🟢</span><p>{t(lang, 'tutorialGas')}</p></div>
                    <div className="help-card"><span className="help-icon">🔴</span><p>{t(lang, 'tutorialBrake')}</p></div>
                    <div className="help-card"><span className="help-icon">⛽</span><p>{t(lang, 'tutorialFuel')}</p></div>
                    <div className="help-card"><span className="help-icon">🤸</span><p>{t(lang, 'tutorialFlip')}</p></div>
                    <div className="help-card"><span className="help-icon">⚖️</span><p>{t(lang, 'tutorialWeight')}</p></div>
                    <div className="help-card"><span className="help-icon">⌨️</span><p>{t(lang, 'keysHint')}</p></div>
                    <div className="help-card"><span className="help-icon">💎</span><p>{lang === 'bn' ? 'রত্ন = ১০০ কয়েন, 🔥 নাইট্রো বুস্ট, 🧲 ম্যাগনেট কয়েন টানে, 🛡️ শিল্ড একবার ক্র্যাশ থেকে বাঁচায়।' : 'Gem = 100 coins · 🔥 nitro boost · 🧲 magnet pulls coins · 🛡️ shield survives one crash.'}</p></div>
                  </div>
                )}
              </div>
            </main>
          )}
        </div>
      )}

      {screen === 'playing' && (
        <>
          {/* HUD */}
          <div className="hud">
            <div className="hud-left">
              <div className="hud-distance" data-testid="hud-distance">{num(lang, hud?.distance ?? 0)} m</div>
              <div className="hud-best">{t(lang, 'best')}: {num(lang, save.bestPerMap[mode === 'daily' ? daily.map.id : map.id] ?? 0)} m</div>
              {mode !== 'zen' && mode !== 'timetrial' && (
                <div className={`fuel-wrap ${(hud?.lowFuel) ? 'low' : ''}`}>
                  <span>⛽</span>
                  <div className="fuel-bar">
                    <div
                      className="fuel-fill"
                      style={{ width: `${Math.round((hud?.fuel01 ?? 1) * 100)}%` }}
                    />
                  </div>
                  {hud?.lowFuel && <span className="low-fuel-label">{t(lang, 'lowFuel')}</span>}
                </div>
              )}
              {hud?.nextStationM !== null && hud?.nextStationM !== undefined && (
                <div className={`station-chip ${hud.lowFuel ? 'urgent' : ''}`} data-testid="hud-station">
                  ⛽ {hud.refilling ? t(lang, 'refilling') : `${t(lang, 'nextStation')}: ${num(lang, hud.nextStationM)}m →`}
                </div>
              )}
              {(hud?.nitro01 ?? 0) > 0 && (
                <div className="nitro-wrap">🔥<div className="nitro-bar"><div style={{ width: `${Math.round((hud?.nitro01 ?? 0) * 100)}%` }} /></div></div>
              )}
              {hud?.shield && <div className="shield-chip">🛡️</div>}
            </div>
            <div className="hud-center">
              <div className="hud-coins" data-testid="hud-coins">🪙 {num(lang, hud?.coins ?? 0)}</div>
              {(hud?.flips ?? 0) > 0 && <div className="hud-flips">🤸 ×{num(lang, hud?.flips ?? 0)}</div>}
              {hud?.timeLeft !== null && hud?.timeLeft !== undefined && (
                <div className={`hud-clock ${(hud.timeLeft ?? 99) < 10 ? 'urgent' : ''}`}>
                  ⏱️ {num(lang, Math.ceil(hud.timeLeft))}s
                </div>
              )}
              {hud?.objective && (
                <div className="objective-wrap">
                  <div className="objective-text">🎯 {hud.objective}</div>
                  <div className="objective-bar"><div style={{ width: `${Math.round(hud.objective01 * 100)}%` }} /></div>
                </div>
              )}
            </div>
            <div className="hud-right">
              <button className="icon-btn" data-testid="pause-button" aria-label={t(lang, 'pause')} onClick={() => setPaused(true)}>⏸️</button>
              <button
                className="icon-btn"
                aria-label="Sound"
                onClick={() => setSave((s) => ({ ...s, settings: { ...s.settings, sound: !s.settings.sound } }))}
              >
                {save.settings.sound ? '🔊' : '🔇'}
              </button>
              <button className="icon-btn" aria-label={t(lang, 'fullscreen')} onClick={toggleFullscreen}>⛶</button>
              <div className="hud-speed">{num(lang, hud?.speedKmh ?? 0)} km/h</div>
            </div>
          </div>

          {/* Touch pedals */}
          <button
            className={`pedal brake ${pedal.brake ? 'pressed' : ''}`}
            data-testid="pedal-brake"
            aria-label={t(lang, 'brake')}
            {...pedalHandlers('brake')}
          >
            <span className="pedal-icon">🛑</span>
            <span>{t(lang, 'brake')}</span>
          </button>
          <button
            className={`pedal gas ${pedal.gas ? 'pressed' : ''}`}
            data-testid="pedal-gas"
            aria-label={t(lang, 'gas')}
            {...pedalHandlers('gas')}
          >
            <span className="pedal-icon">🚀</span>
            <span>{t(lang, 'gas')}</span>
          </button>

          {showTutorial && (
            <div className="overlay">
              <div className="dialog tutorial">
                <h2>🏁 {t(lang, 'howTo')}</h2>
                <div className="help-card"><span className="help-icon">🟢</span><p>{t(lang, 'tutorialGas')}</p></div>
                <div className="help-card"><span className="help-icon">🔴</span><p>{t(lang, 'tutorialBrake')}</p></div>
                <div className="help-card"><span className="help-icon">⛽</span><p>{t(lang, 'tutorialFuel')}</p></div>
                <div className="help-card"><span className="help-icon">🤸</span><p>{t(lang, 'tutorialFlip')}</p></div>
                <div className="help-card"><span className="help-icon">⚖️</span><p>{t(lang, 'tutorialWeight')}</p></div>
                <button
                  className="play-btn small"
                  onClick={() => {
                    setShowTutorial(false);
                    setSave((s) => ({ ...s, seenTutorial: true }));
                  }}
                >
                  {t(lang, 'gotIt')}
                </button>
              </div>
            </div>
          )}

          {paused && !summary && (
            <div className="overlay">
              <div className="dialog">
                <h2>⏸️ {t(lang, 'paused')}</h2>
                <button className="primary-btn big" onClick={() => setPaused(false)}>▶ {t(lang, 'resume')}</button>
                <button className="primary-btn big" onClick={restartRun}>🔄 {t(lang, 'restart')}</button>
                <button className="primary-btn big ghost" onClick={quitToMenu}>🏠 {t(lang, 'quit')}</button>
              </div>
            </div>
          )}

          {summary && (
            <div className="overlay">
              <div className="dialog summary" data-testid="run-summary">
                <h2>
                  {summary.reason === 'crash' && t(lang, 'crash')}
                  {summary.reason === 'fuel' && t(lang, 'outOfFuel')}
                  {summary.reason === 'time' && t(lang, 'timeUp')}
                  {summary.reason === 'quit' && t(lang, 'runOver')}
                  {summary.reason === 'mission' && (summary.mode === 'championship'
                    ? `🏆 ${t(lang, 'stage')} ${num(lang, (summary.champStage ?? 0) + 1)} ✓`
                    : t(lang, 'missionComplete'))}
                </h2>
                {summary.isRecord && <div className="record-badge">{t(lang, 'newRecord')}</div>}
                {mission && (
                  <div className={summary.missionDone ? 'mission-result ok' : 'mission-result'}>
                    {summary.missionDone ? t(lang, 'missionComplete') : t(lang, 'missionFailed')}
                    {summary.missionReward > 0 && <> · +🪙 {num(lang, summary.missionReward)}</>}
                  </div>
                )}
                {summary.mode === 'championship' && (
                  <div className={summary.champWon ? 'mission-result ok' : 'mission-result'}>
                    {summary.champComplete
                      ? (summary.champWon ? t(lang, 'cupWon') : `🏆 ${t(lang, 'points')}: ${num(lang, summary.champTotal ?? 0)}`)
                      : `🏆 ${t(lang, 'stage')} ${num(lang, (summary.champStage ?? 0) + 1)}/${num(lang, 5)} · +${num(lang, summary.champPoints ?? 0)} ${t(lang, 'points')} · ${t(lang, 'cupProgress')}: ${num(lang, summary.champTotal ?? 0)}`}
                  </div>
                )}
                {summary.mode === 'ghost' && (
                  <div className={summary.ghostWin ? 'mission-result ok' : 'mission-result'}>
                    {summary.ghostWin ? t(lang, 'ghostBeaten') : `👻 ${t(lang, 'ghostBest')}: ${num(lang, Math.max(summary.distance, save.ghosts[summary.mapId]?.distance ?? 0))}m`}
                  </div>
                )}
                {summary.mode === 'delivery' && (
                  <div className="mission-result ok">📦 {t(lang, 'deliveries')}: {num(lang, summary.deliveries ?? 0)}</div>
                )}
                {(summary.refuels ?? 0) > 0 && (
                  <div className="mission-result ok">⛽ {t(lang, 'refuels')}: {num(lang, summary.refuels ?? 0)}</div>
                )}
                <div className="summary-grid">
                  <div><span>{t(lang, 'distance')}</span><strong><CountUp value={summary.distance} lang={lang} /> m</strong></div>
                  <div><span>{t(lang, 'best')}</span><strong>{num(lang, summary.best)} m</strong></div>
                  <div><span>{t(lang, 'earned')}</span><strong>🪙 <CountUp value={summary.totalReward} lang={lang} /></strong></div>
                  <div><span>{t(lang, 'flips')}</span><strong>🤸 {num(lang, summary.flips)}</strong></div>
                  <div><span>{t(lang, 'airtime')}</span><strong>{summary.airtime.toFixed(1)}s</strong></div>
                  <div><span>{t(lang, 'coins')}</span><strong>🪙 {num(lang, save.coins)}</strong></div>
                </div>
                {summary.mode === 'championship' && !summary.champComplete ? (
                  <button className="play-btn small" data-testid="summary-next-stage" onClick={() => { setSummary(null); startChampionship(); }}>
                    {t(lang, 'nextStage')}
                  </button>
                ) : (
                  <button className="play-btn small" data-testid="summary-restart" onClick={restartRun}>🔄 {t(lang, 'restart')}</button>
                )}
                <button className="primary-btn big ghost" onClick={quitToMenu}>🏠 {t(lang, 'quit')}</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
