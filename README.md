# Hill Rush: Turbo Trails

### ▶ [Play live in your browser](https://ajoy12roy.github.io/hill-rush-turbo-trails/)

**12 vehicles · 10 worlds · 8 modes · endless hills.** A smooth, physics-based hill-climbing driving game that runs in any modern browser — PC and mobile — built with React, TypeScript and HTML5 Canvas. Every vehicle, landscape and sound is generated in code: no image files, no audio files, no backend.

![Hill Rush: Turbo Trails gameplay](docs/preview.jpg)

## Overview

Drive as far as you can over procedurally generated hills with thick, layered terrain, a bold road surface and grass-lined verges. Feather the gas and brake to climb, hop, flip and land on your wheels; roll into fuel stations to refill; unlock new vehicles and worlds; upgrade your ride; and chase missions, a championship cup, deliveries and your own ghost. Vehicle weight is real: a 120 kg dirt bike flies, an 8-tonne fire truck barely leaves the ground, and winged racers are pressed onto the road by downforce. The full interface is available in **English and বাংলা**.

## Features

- **Real rigid-body physics** — custom heightfield simulation at a fixed 120 Hz timestep with render interpolation: two-wheel spring–damper suspension with visible arms and coil struts, tyre squash at the contact patch, contact shadows, grip per surface, air control (gas/brake pitch the vehicle mid-flight), flip and airtime bonuses, driver-head crash detection.
- **Weight-based jump physics** — every vehicle has a real mass in kilograms and a downforce coefficient. Crest launch speed is capped by `9.2 − 2.4·log10(mass/120) − aero`, aerodynamic downforce grows with speed², and a soft speed cap keeps downhill runs controllable. Heavy vehicles hop and settle; light vehicles fly.
- **Thick, layered terrain** — solid landmass with topsoil/subsoil/rock strata, a bold textured road band (dirt tracks, wet asphalt with lane markings, packed snow, sand ripples, lava cracks, moon regolith), dense swaying grass with flowers on green maps, fences, signposts, detailed trees and per-map surface detail.
- **Fuel stations** — physical stations with canopy, pumps, price board and a marked refill zone every ~350 m (spacing grows to ~650 m). Drive in to refill over ~1.5 s with a hose and gauge animation; the HUD always shows metres to the next station. Rare emergency fuel cans remain between stations.
- **12 vehicles** with distinct silhouettes, mass and handling — Starter Jeep, Dirt Buggy, CNG Auto-Rickshaw, Dirt Bike, Farm Tractor, Pickup Truck, Monster Truck, Police Interceptor (flashing light bar), Supercar GT, Fire Truck (flashing beacons), Rocket Truck and Formula Racer — each with paint choices and 4 upgrade tracks (Engine, Tires, Suspension, Fuel Tank) × 5 levels.
- **10 maps** with layered parallax scenery, weather and unique physics: Green Hills, Bangla Village (monsoon rain), Desert Dunes, Snow Peak (slippery), Beach Coast (sunset), Rainforest (mist and waterfalls), Neon City Night (wet asphalt, skyline, streetlights), Volcano Night (ash and lava glow), the Moon (low gravity, Earth in the sky) and Mars.
- **8 game modes** — Endless, Missions (32 goals with coin rewards), Time Trial (checkpoint gates add time), Daily Challenge (date-seeded track), Ghost Race (race the translucent ghost of your best run per map), Championship Cup (5 stages across 5 maps, points table and trophy), Delivery Rush (pick up and deliver packages against the clock) and Zen Drive (unlimited fuel, no game over).
- **Stunt ramps** on rural maps for intentional, weight-scaled jumps.
- **Pickups & economy** — coin arcs, rare gems, nitro boost, coin magnet and a crash shield; persistent coin balance and animated run summary.
- **Meta progression** — 18 achievements with toast popups, stats page, best distance per map, local top-10 leaderboard, first-run tutorial.
- **Synthesized audio** — WebAudio engine sound pitched to RPM, coin/fuel-station/delivery/flip/crash effects and a gentle music loop. No audio files.
- **বাংলা / English** full UI toggle (including Bengali numerals), persisted settings, sound/music/quality options, fullscreen, PWA manifest.
- **Touch + keyboard controls**, responsive layout for desktop and mobile landscape, big on-screen pedals.
- **Save game** in `localStorage` (coins, unlocks, upgrades, paint, records, missions, achievements, ghosts, championship progress, settings). Saves from earlier versions load and migrate automatically.

## Vehicles

| Vehicle | Price (coins) | Mass | Character |
| --- | ---: | ---: | --- |
| Starter Jeep | Free | 1,100 kg | Balanced and friendly |
| Dirt Buggy | 1,500 | 450 kg | Light, bouncy, loves big air |
| CNG Auto-Rickshaw | 2,200 | 350 kg | Dhaka legend, feather-light |
| Dirt Bike | 3,500 | 120 kg | Twitchy two-wheeler, flip machine |
| Farm Tractor | 4,500 | 3,200 kg | Slow, unstoppable torque and grip |
| Monster Truck | 6,000 | 4,500 kg | Huge wheels crush every hill |
| Pickup Truck | 7,500 | 2,100 kg | Workhorse with honest torque |
| Police Interceptor | 9,000 | 1,500 kg | Fast, low, glued to the road |
| Supercar GT | 16,000 | 1,300 kg | Insane speed, strong downforce |
| Fire Truck | 20,000 | 8,000 kg | Water, ladder and sirens |
| Rocket Truck | 28,000 | 5,200 kg | Built-in nitro rocket |
| Formula Racer | 40,000 | 740 kg | Wings press it to the road |

## Maps

| Map | Unlock | Gravity | Grip | Notes |
| --- | --- | ---: | ---: | --- |
| Green Hills | Free | 9.8 | 100% | Sunny rolling hills, grass and fences |
| Bangla Village | 1,200 coins or 600 m best | 9.8 | 92% | Monsoon rain, village homes |
| Desert Dunes | 3,000 coins or 1,000 m best | 9.8 | 80% | Soft sand, tumbleweed |
| Snow Peak | 5,000 coins or 1,400 m best | 9.8 | 62% | Icy and slippery |
| Beach Coast | 7,000 coins or 1,800 m best | 9.8 | 88% | Golden sunset, palms |
| Rainforest | 9,000 coins or 2,000 m best | 9.8 | 90% | Mist, vines, waterfalls |
| Volcano Night | 10,000 coins or 2,200 m best | 9.8 | 95% | Ash, lava glow |
| Neon City Night | 13,000 coins or 2,500 m best | 9.8 | 106% | Wet asphalt, neon skyline |
| The Moon | 15,000 coins or 2,800 m best | 4.2 | 85% | Giant leaps and flips |
| Mars | 22,000 coins or 3,500 m best | 6.0 | 82% | Red dust, floaty jumps |

## Modes

| Mode | How it works |
| --- | --- |
| Endless | Classic distance run with fuel stations |
| Missions | 32 goals (distance, coins, flips, refills, deliveries, ghost wins, cup points…) |
| Time Trial | Checkpoint gates add +15 s |
| Daily Challenge | Same seeded track for everyone today |
| Ghost Race | Race your recorded best run on the map |
| Championship Cup | 5 stages, points per stage, trophy at 250+ total |
| Delivery Rush | Pick up → deliver before the timer ends, repeat |
| Zen Drive | Unlimited fuel, crash respawn, just cruise |

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| Gas (air: tilt back) | Green GAS pedal | `→` or `D` |
| Brake / reverse (air: tilt forward) | Red BRAKE pedal | `←` or `A` |
| Restart | Pause menu | `R` |
| Pause | ⏸ button | `P` or `Esc` |
| Mute | 🔊 button | `M` |
| Fullscreen | ⛶ button | `F` |

## Tech Stack

- **React 18 + TypeScript** — UI screens (menu, garage, maps, modes, missions, achievements, stats, settings) and HUD.
- **HTML5 Canvas 2D** — all rendering: layered terrain strata, road band, grass, parallax landscapes, weather, particles and code-drawn vector vehicles.
- **Custom physics engine** — no physics library. Terrain is a seeded sum-of-sines height function `h(x) = Σ Aᵢ·sin(2πx/λᵢ + φᵢ)` with an analytic slope, so wheels sample the exact curve. Suspension is a spring–damper (`F = k·compression − c·approachSpeed`) applied at each wheel with torque `τ = r × F`; drive force is capped by tyre grip `μN`; downforce `∝ aero · speed²`; gravity and grip vary per map.
- **WebAudio** — fully synthesized engine, effects and music.
- **Vite** — dev server and production build.

## Project Structure

```text
hill-rush-turbo-trails/
├── docs/
│   └── preview.jpg          # README preview image
├── public/
│   ├── icon.svg             # app icon (code-drawn)
│   └── manifest.webmanifest # PWA manifest
├── src/
│   ├── App.tsx              # screens, HUD, pedals, game flow
│   ├── main.tsx             # entry point
│   ├── styles.css           # glass UI, animations, responsive layout
│   ├── components/
│   │   └── Previews.tsx     # animated garage + map card previews
│   └── game/
│       ├── engine.ts        # physics loop, stations, modes, rendering
│       ├── terrain.ts       # procedural height function + slope/normal
│       ├── draw.ts          # vector vehicle art (all 12 vehicles)
│       ├── data.ts          # vehicles, maps, missions, achievements
│       ├── audio.ts         # synthesized WebAudio sound
│       ├── i18n.ts          # বাংলা / English strings
│       ├── storage.ts       # localStorage save game + migration
│       └── types.ts         # shared TypeScript types
├── GAME-GUIDE-BN.md         # detailed Bangla guide to how it works
├── index.html
├── package.json
└── vite.config.ts
```

## Run Locally

Requirements: [Node.js](https://nodejs.org) 18+ (includes npm).

```bash
npm install
npm run dev
```

Then open the printed URL (usually `http://localhost:5173`) in your browser.

**In VS Code / Antigravity IDE:** extract the project, choose **File → Open Folder**, open the integrated terminal, and run the two commands above.

**On your phone (same Wi-Fi):** the dev server already listens on your network. Run `npm run dev`, note your PC's local IP address (e.g. `192.168.1.10`), and open `http://192.168.1.10:5173` on the phone. Rotate the phone sideways for the best view. If it does not load, allow Node.js through your firewall when Windows asks.

**Production build:**

```bash
npm run build     # outputs dist/
npm run preview   # serve the production build locally
```

The `dist/` folder is a static site — it can be hosted on GitHub Pages, Netlify, Vercel or any static host.

## Upload to GitHub

```bash
git init
git add .
git commit -m "Hill Rush: Turbo Trails v2"
git branch -M main
git remote add origin https://github.com/<your-username>/hill-rush-turbo-trails.git
git push -u origin main
```

Create the empty repository on GitHub first (without a README, so the push is clean), then run the commands above from the project folder. `node_modules/` and `dist/` are already covered by `.gitignore`.

## How the Physics Works (short version)

1. The vehicle is one rigid body: position, velocity, angle, angular velocity, mass (real kilograms) and moment of inertia.
2. Each wheel raycasts the terrain height function. If the tyre would sink in, a spring pushes it out along the ground normal — `F = k·compression − c·approachSpeed` — and because the force acts at the wheel, it also produces torque. Landing on one wheel tips the car; that is real, not scripted. The drawn tyre bottom is placed exactly on the road surface with load squash, so wheels never float.
3. Gas and brake apply a tangential force at the contact patch, capped by grip. In the air there is no contact, so the same pedals apply pure torque — the classic air-control flip mechanic. Heavy vehicles rotate slower.
4. Jump height is weight-based: crest launch speed is capped by `9.2 − 2.4·log10(mass/120) − aero` m/s, downforce (`aero · speed²`) presses fast cars down, and drag deceleration scales with 1/mass. A dirt bike flies; a fire truck hops.
5. Physics runs at a fixed 120 Hz with an accumulator and render interpolation, decoupled from the display refresh rate, so motion stays smooth on 60/90/120 Hz screens and the vehicle cannot tunnel through steep slopes.
6. Terrain amplitude grows with distance, fuel-station spacing widens, and each map changes gravity and grip — difficulty without hand-designed levels.

A detailed Bangla explanation of the languages, formulas and file structure is in [GAME-GUIDE-BN.md](GAME-GUIDE-BN.md).

## Roadmap

- [ ] More vehicles (hovercraft, steam train, ambulance)
- [ ] Night variants for existing maps
- [ ] Online leaderboard
- [ ] Level editor / custom seed sharing

## License

MIT — see [LICENSE](LICENSE). All artwork and audio are generated in code and are part of this project.
