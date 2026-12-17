// Game data: 12 vehicles, 10 maps, 32 missions, 18 achievements.
// mass is REAL kilograms and aero is a downforce coefficient — together
// they decide jump height: light vehicles fly, heavy/aero vehicles stay planted.
// Everything visual is drawn in code (Canvas vector art) — no image files,
// no copied assets. Balance numbers live here so tuning is a one-file job.
import type { AchievementDef, MapDef, MissionDef, VehicleDef } from './types';

export const VEHICLES: VehicleDef[] = [
  {
    id: 'jeep', nameEn: 'Starter Jeep', nameBn: 'স্টার্টার জিপ',
    descEn: 'Balanced and friendly. Perfect first ride.', descBn: 'ভারসাম্যপূর্ণ ও সহজ। প্রথম গাড়ি হিসেবে সেরা।',
    price: 0, engine: 1.0, grip: 1.0, stability: 1.0, fuel: 1.0, mass: 1100, aero: 0.25,
    wheelBase: 2.1, wheelR: 0.42, bodyH: 0.85,
    colors: ['#e63946', '#2b7cd3', '#2fbf71', '#f5a623', '#8e44ad', '#ecf0f1'],
  },
  {
    id: 'buggy', nameEn: 'Dirt Buggy', nameBn: 'ডার্ট বাগি',
    descEn: 'Light, bouncy and loves big air.', descBn: 'হালকা, লাফাতে ওস্তাদ, বড় এয়ার পছন্দ করে।',
    price: 1500, engine: 1.12, grip: 0.94, stability: 0.82, fuel: 0.92, mass: 450, aero: 0.15, rearWheelScale: 1.12, frontWheelScale: 0.88,
    wheelBase: 2.25, wheelR: 0.46, bodyH: 0.72,
    colors: ['#f5a623', '#e63946', '#16a085', '#2b7cd3', '#f1c40f', '#2d3436'],
  },
  {
    id: 'monster', nameEn: 'Monster Truck', nameBn: 'মনস্টার ট্রাক',
    descEn: 'Huge wheels crush every hill.', descBn: 'বিশাল চাকা দিয়ে সব পাহাড় জয় করে।',
    price: 6000, engine: 1.28, grip: 1.22, stability: 1.25, fuel: 1.05, mass: 4500, aero: 0.2,
    wheelBase: 2.7, wheelR: 0.78, bodyH: 1.15,
    colors: ['#6c2bd9', '#e63946', '#0f9d58', '#f57c00', '#1565c0', '#212121'],
  },
  {
    id: 'bike', nameEn: 'Dirt Bike', nameBn: 'ডার্ট বাইক',
    descEn: 'Twitchy two-wheeler. Flip machine!', descBn: 'চঞ্চল দুই চাকা। ফ্লিপের রাজা!',
    price: 3500, engine: 1.18, grip: 0.9, stability: 0.55, fuel: 0.85, mass: 120, aero: 0.05,
    wheelBase: 1.75, wheelR: 0.4, bodyH: 0.95,
    colors: ['#ff5722', '#2196f3', '#4caf50', '#ffeb3b', '#e91e63', '#37474f'],
  },
  {
    id: 'tractor', nameEn: 'Farm Tractor', nameBn: 'খামারের ট্রাক্টর',
    descEn: 'Slow, but unstoppable torque and grip.', descBn: 'ধীর, কিন্তু থামানো যায় না — দারুণ গ্রিপ।',
    price: 4500, engine: 1.05, grip: 1.45, stability: 1.4, fuel: 1.35, mass: 3200, aero: 0.1, frontWheelScale: 0.58,
    wheelBase: 2.35, wheelR: 0.62, bodyH: 1.25,
    colors: ['#2e9e4f', '#e63946', '#f5a623', '#2b7cd3', '#795548', '#607d8b'],
  },
  {
    id: 'police', nameEn: 'Police Interceptor', nameBn: 'পুলিশ ইন্টারসেপ্টর',
    descEn: 'Fast, low and glued to the road.', descBn: 'দ্রুত, নিচু, রাস্তায় আঠার মতো লেগে থাকে।',
    price: 9000, engine: 1.42, grip: 1.12, stability: 0.95, fuel: 1.0, mass: 1500, aero: 0.8,
    wheelBase: 2.45, wheelR: 0.4, bodyH: 0.62,
    colors: ['#1c2b4a', '#ecf0f1', '#2b7cd3', '#2d3436', '#c0392b', '#16a085'],
  },
  {
    id: 'supercar', nameEn: 'Supercar GT', nameBn: 'সুপারকার GT',
    descEn: 'Insane speed. Handle with care!', descBn: 'পাগলা গতি। সাবধানে চালাও!',
    price: 16000, engine: 1.75, grip: 1.05, stability: 0.7, fuel: 0.9, mass: 1300, aero: 1.4,
    wheelBase: 2.6, wheelR: 0.42, bodyH: 0.5,
    colors: ['#f1c40f', '#e63946', '#9b59b6', '#00bcd4', '#ecf0f1', '#212121'],
  },
  {
    id: 'rocket', nameEn: 'Rocket Truck', nameBn: 'রকেট ট্রাক',
    descEn: 'Built-in nitro rocket. Hold on tight!', descBn: 'ভেতরে নাইট্রো রকেট। শক্ত করে ধরো!',
    price: 28000, engine: 1.55, grip: 1.1, stability: 0.9, fuel: 1.1, mass: 5200, aero: 0.35,
    wheelBase: 2.8, wheelR: 0.55, bodyH: 1.0,
    colors: ['#ff7043', '#42a5f5', '#66bb6a', '#ab47bc', '#ffee58', '#ef5350'],
  },
  {
    id: 'rickshaw', nameEn: 'CNG Auto-Rickshaw', nameBn: 'সিএনজি অটো-রিকশা',
    descEn: 'Dhaka legend! Feather-light, bounces over everything.', descBn: 'ঢাকার কিংবদন্তি! পালকের মতো হালকা, সবকিছুর ওপর দিয়ে লাফায়।',
    price: 2200, engine: 1.02, grip: 0.92, stability: 0.68, fuel: 0.95, mass: 350, aero: 0.1,
    wheelBase: 1.95, wheelR: 0.34, bodyH: 0.95, frontWheelScale: 0.82,
    colors: ['#0f9d58', '#f5a623', '#2b7cd3', '#e63946', '#16a085', '#f1c40f'],
  },
  {
    id: 'pickup', nameEn: 'Pickup Truck', nameBn: 'পিকআপ ট্রাক',
    descEn: 'Workhorse with a big bed and honest torque.', descBn: 'বড় বেড আর সৎ টর্কওয়ালা কাজের গাড়ি।',
    price: 7500, engine: 1.3, grip: 1.14, stability: 1.08, fuel: 1.12, mass: 2100, aero: 0.3,
    wheelBase: 2.75, wheelR: 0.47, bodyH: 0.82,
    colors: ['#2b7cd3', '#e63946', '#ecf0f1', '#2d3436', '#f57c00', '#0f9d58'],
  },
  {
    id: 'firetruck', nameEn: 'Fire Truck', nameBn: 'ফায়ার ট্রাক',
    descEn: '8 tonnes of water, ladder and sirens. Barely leaves the ground.', descBn: '৮ টন পানি, মই আর সাইরেন। মাটি ছাড়েই না প্রায়।',
    price: 20000, engine: 1.38, grip: 1.18, stability: 1.35, fuel: 1.25, mass: 8000, aero: 0.15,
    wheelBase: 3.3, wheelR: 0.55, bodyH: 1.15,
    colors: ['#d32f2f', '#e63946', '#f57c00', '#c62828', '#ad1457', '#37474f'],
  },
  {
    id: 'formula', nameEn: 'Formula Racer', nameBn: 'ফর্মুলা রেসার',
    descEn: 'Wings press it to the road. Fastest thing on hills.', descBn: 'ডানা রাস্তায় চেপে ধরে। পাহাড়ের দ্রুততম গাড়ি।',
    price: 40000, engine: 1.85, grip: 1.28, stability: 0.85, fuel: 0.88, mass: 740, aero: 2.2,
    wheelBase: 2.9, wheelR: 0.42, bodyH: 0.42, rearWheelScale: 1.14, frontWheelScale: 0.86,
    colors: ['#e63946', '#2b7cd3', '#f1c40f', '#00bcd4', '#9b59b6', '#212121'],
  },
];

export const MAPS: MapDef[] = [
  {
    id: 'hills', nameEn: 'Green Hills', nameBn: 'সবুজ পাহাড়',
    descEn: 'Sunny rolling hills. The classic ride.', descBn: 'রোদেলা ঢেউ-খেলানো পাহাড়। ক্লাসিক রাইড।',
    price: 0, unlockDistance: 0, seed: 1337, gravity: 9.8, grip: 1.0, roughness: 1.0,
    weather: 'none', decor: 'trees',
    palette: { skyTop: '#2b7cd3', skyMid: '#7ec8f7', skyBot: '#dff5ff', sun: '#ffd94d', far: '#8fc7a8', mid: '#5da873', ground: '#58b368', groundDark: '#2e7d46', groundLine: '#1e5c33', accent: '#ffd94d' },
  },
  {
    id: 'village', nameEn: 'Bangla Village', nameBn: 'বাংলার গ্রাম',
    descEn: 'Monsoon green, rain showers, village homes.', descBn: 'বর্ষার সবুজ, বৃষ্টি আর গ্রামের বাড়ি।',
    price: 1200, unlockDistance: 600, seed: 4242, gravity: 9.8, grip: 0.92, roughness: 0.9,
    weather: 'rain', decor: 'village',
    palette: { skyTop: '#33566e', skyMid: '#5d8aa8', skyBot: '#cfe8dd', sun: '#f7e7b4', far: '#5e8f7b', mid: '#3f7d5a', ground: '#3fae5a', groundDark: '#1f6b3a', groundLine: '#14522b', accent: '#ffcf5c' },
  },
  {
    id: 'desert', nameEn: 'Desert Dunes', nameBn: 'মরুভূমির বালিয়াড়ি',
    descEn: 'Soft sand, big dunes, loose grip.', descBn: 'নরম বালি, বড় বালিয়াড়ি, পিছলা গ্রিপ।',
    price: 3000, unlockDistance: 1000, seed: 777, gravity: 9.8, grip: 0.8, roughness: 1.15,
    weather: 'dust', decor: 'cactus',
    palette: { skyTop: '#e8843c', skyMid: '#f7b267', skyBot: '#ffe8c9', sun: '#fff3b0', far: '#d99a5b', mid: '#c9853f', ground: '#edb96a', groundDark: '#b97e35', groundLine: '#96631f', accent: '#2a9d8f' },
  },
  {
    id: 'snow', nameEn: 'Snow Peak', nameBn: 'তুষার চূড়া',
    descEn: 'Icy and slippery. Feather the pedals!', descBn: 'বরফে পিছলা। প্যাডেলে হালকা চাপ দাও!',
    price: 5000, unlockDistance: 1400, seed: 90210, gravity: 9.8, grip: 0.62, roughness: 1.05,
    weather: 'snow', decor: 'pines',
    palette: { skyTop: '#5b7fa6', skyMid: '#a8c6e0', skyBot: '#eef7ff', sun: '#ffffff', far: '#b9d2e8', mid: '#8fb4d4', ground: '#f4faff', groundDark: '#bcd9ef', groundLine: '#7fa8c9', accent: '#e63946' },
  },
  {
    id: 'beach', nameEn: 'Beach Coast', nameBn: 'সমুদ্র সৈকত',
    descEn: 'Golden sunset along the coast.', descBn: 'উপকূলে সোনালি সূর্যাস্ত।',
    price: 7000, unlockDistance: 1800, seed: 555, gravity: 9.8, grip: 0.88, roughness: 0.85,
    weather: 'none', decor: 'palms',
    palette: { skyTop: '#6a4c93', skyMid: '#e56b6f', skyBot: '#ffd6a5', sun: '#ffdf6b', far: '#8a6ba8', mid: '#c97b63', ground: '#f2d492', groundDark: '#d9ae5f', groundLine: '#b98a3e', accent: '#118ab2' },
  },
  {
    id: 'volcano', nameEn: 'Volcano Night', nameBn: 'আগ্নেয়গিরির রাত',
    descEn: 'Ash in the air, lava glow below.', descBn: 'বাতাসে ছাই, নিচে লাভার আলো।',
    price: 10000, unlockDistance: 2200, seed: 666, gravity: 9.8, grip: 0.95, roughness: 1.25,
    weather: 'ash', decor: 'rocks',
    palette: { skyTop: '#140a1e', skyMid: '#3a1530', skyBot: '#7a2a1e', sun: '#ff9a3c', far: '#3d2438', mid: '#2a1a2e', ground: '#4a3040', groundDark: '#241722', groundLine: '#ff6b35', accent: '#ffb347' },
  },
  {
    id: 'moon', nameEn: 'The Moon', nameBn: 'চাঁদ',
    descEn: 'Low gravity. Giant leaps and flips!', descBn: 'কম মাধ্যাকর্ষণ। বিশাল লাফ আর ফ্লিপ!',
    price: 15000, unlockDistance: 2800, seed: 1969, gravity: 4.2, grip: 0.85, roughness: 1.0,
    weather: 'stars', decor: 'craters',
    palette: { skyTop: '#030612', skyMid: '#0a1230', skyBot: '#1b2a52', sun: '#e8f2ff', far: '#3a4666', mid: '#59678c', ground: '#aab4c8', groundDark: '#6b7690', groundLine: '#e8eef8', accent: '#7ec8f7' },
  },
  {
    id: 'mars', nameEn: 'Mars', nameBn: 'মঙ্গল গ্রহ',
    descEn: 'Red dust, thin air, floaty jumps.', descBn: 'লাল ধুলো, পাতলা বাতাস, ভাসমান লাফ।',
    price: 22000, unlockDistance: 3500, seed: 2026, gravity: 6.0, grip: 0.82, roughness: 1.2,
    weather: 'dust', decor: 'marsrocks',
    palette: { skyTop: '#5a2418', skyMid: '#a34a28', skyBot: '#e08a52', sun: '#ffd9a0', far: '#8a3d24', mid: '#6e2f1c', ground: '#c45a33', groundDark: '#7e3519', groundLine: '#ffb37e', accent: '#ffe0b2' },
  },
  {
    id: 'rainforest', nameEn: 'Rainforest', nameBn: 'বৃষ্টিবন',
    descEn: 'Dense jungle, mist and waterfalls.', descBn: 'ঘন জঙ্গল, কুয়াশা আর ঝরনা।',
    price: 9000, unlockDistance: 2000, seed: 31415, gravity: 9.8, grip: 0.9, roughness: 1.02,
    weather: 'mist', decor: 'rainforest',
    palette: { skyTop: '#14506e', skyMid: '#3d8fa8', skyBot: '#cdeeda', sun: '#fff7c4', far: '#2c7a55', mid: '#1e5c3e', ground: '#2f9e5f', groundDark: '#14532d', groundLine: '#0c3a1f', accent: '#ffd94d' },
  },
  {
    id: 'city', nameEn: 'Neon City Night', nameBn: 'নিয়ন শহরের রাত',
    descEn: 'Wet asphalt, streetlights and neon glow.', descBn: 'ভেজা অ্যাসফল্ট, স্ট্রিটলাইট আর নিয়নের আলো।',
    price: 13000, unlockDistance: 2500, seed: 8080, gravity: 9.8, grip: 1.06, roughness: 0.55,
    weather: 'stars', decor: 'city',
    palette: { skyTop: '#070b24', skyMid: '#1b2450', skyBot: '#3d2b63', sun: '#e8f2ff', far: '#232a52', mid: '#171e3d', ground: '#2c3350', groundDark: '#141830', groundLine: '#00e5ff', accent: '#ff2e88' },
  },
];

// 32 missions. kind + target + optional map; rewards paid once on completion.
export const MISSIONS: MissionDef[] = [
  { id: 'm01', kind: 'distance', target: 300, reward: 200, titleEn: 'Reach 300 m', titleBn: '৩০০ মিটার পৌঁছাও' },
  { id: 'm02', kind: 'coins', target: 40, reward: 250, titleEn: 'Collect 40 coins in one run', titleBn: 'এক রানে ৪০টি কয়েন তোলো' },
  { id: 'm03', kind: 'flips', target: 1, reward: 300, titleEn: 'Do your first flip', titleBn: 'প্রথম ফ্লিপ করো' },
  { id: 'm04', kind: 'distance', target: 600, mapId: 'hills', reward: 400, titleEn: 'Reach 600 m on Green Hills', titleBn: 'সবুজ পাহাড়ে ৬০০ মিটার যাও' },
  { id: 'm05', kind: 'airtime', target: 6, reward: 400, titleEn: '6 s total airtime in one run', titleBn: 'এক রানে মোট ৬ সেকেন্ড এয়ারটাইম' },
  { id: 'm06', kind: 'distance', target: 500, mapId: 'village', reward: 600, titleEn: 'Reach 500 m in Bangla Village', titleBn: 'বাংলার গ্রামে ৫০০ মিটার যাও' },
  { id: 'm07', kind: 'coins', target: 100, reward: 700, titleEn: 'Collect 100 coins in one run', titleBn: 'এক রানে ১০০টি কয়েন তোলো' },
  { id: 'm08', kind: 'flips', target: 3, reward: 800, titleEn: '3 flips in one run', titleBn: 'এক রানে ৩টি ফ্লিপ' },
  { id: 'm09', kind: 'distance', target: 1000, reward: 1000, titleEn: 'Reach 1,000 m anywhere', titleBn: 'যেকোনো ম্যাপে ১,০০০ মিটার যাও' },
  { id: 'm10', kind: 'earn', target: 500, reward: 600, titleEn: 'Earn 500 coins in one run', titleBn: 'এক রানে ৫০০ কয়েন আয় করো' },
  { id: 'm11', kind: 'distance', target: 700, mapId: 'desert', reward: 1000, titleEn: 'Reach 700 m in Desert Dunes', titleBn: 'মরুভূমিতে ৭০০ মিটার যাও' },
  { id: 'm12', kind: 'airtime', target: 12, reward: 1000, titleEn: '12 s total airtime in one run', titleBn: 'এক রানে মোট ১২ সেকেন্ড এয়ারটাইম' },
  { id: 'm13', kind: 'distance', target: 700, mapId: 'snow', reward: 1300, titleEn: 'Reach 700 m on Snow Peak', titleBn: 'তুষার চূড়ায় ৭০০ মিটার যাও' },
  { id: 'm14', kind: 'clean', target: 800, reward: 1200, titleEn: 'Drive 800 m without crashing', titleBn: 'ক্র্যাশ ছাড়া ৮০০ মিটার চালাও' },
  { id: 'm15', kind: 'flips', target: 5, reward: 1500, titleEn: '5 flips in one run', titleBn: 'এক রানে ৫টি ফ্লিপ' },
  { id: 'm16', kind: 'distance', target: 1500, reward: 1800, titleEn: 'Reach 1,500 m anywhere', titleBn: 'যেকোনো ম্যাপে ১,৫০০ মিটার যাও' },
  { id: 'm17', kind: 'distance', target: 900, mapId: 'beach', reward: 1800, titleEn: 'Reach 900 m on Beach Coast', titleBn: 'সমুদ্র সৈকতে ৯০০ মিটার যাও' },
  { id: 'm18', kind: 'coins', target: 200, reward: 2000, titleEn: 'Collect 200 coins in one run', titleBn: 'এক রানে ২০০টি কয়েন তোলো' },
  { id: 'm19', kind: 'distance', target: 1000, mapId: 'volcano', reward: 2500, titleEn: 'Reach 1,000 m on Volcano Night', titleBn: 'আগ্নেয়গিরির রাতে ১,০০০ মিটার যাও' },
  { id: 'm20', kind: 'earn', target: 1500, reward: 2200, titleEn: 'Earn 1,500 coins in one run', titleBn: 'এক রানে ১,৫০০ কয়েন আয় করো' },
  { id: 'm21', kind: 'flips', target: 8, mapId: 'moon', reward: 3000, titleEn: '8 flips on the Moon', titleBn: 'চাঁদে ৮টি ফ্লিপ' },
  { id: 'm22', kind: 'distance', target: 2000, reward: 3500, titleEn: 'Reach 2,000 m anywhere', titleBn: 'যেকোনো ম্যাপে ২,০০০ মিটার যাও' },
  { id: 'm23', kind: 'distance', target: 1200, mapId: 'mars', reward: 4000, titleEn: 'Reach 1,200 m on Mars', titleBn: 'মঙ্গল গ্রহে ১,২০০ মিটার যাও' },
  { id: 'm24', kind: 'distance', target: 3000, reward: 6000, titleEn: 'Reach 3,000 m — legend run!', titleBn: '৩,০০০ মিটার — কিংবদন্তি রান!' },
  { id: 'm25', kind: 'refuel', target: 2, reward: 500, titleEn: 'Refill at 2 fuel stations in one run', titleBn: 'এক রানে ২টি জ্বালানি স্টেশনে রিফিল করো' },
  { id: 'm26', kind: 'delivery', target: 3, reward: 900, titleEn: 'Complete 3 deliveries in Delivery Rush', titleBn: 'ডেলিভারি রাশে ৩টি ডেলিভারি শেষ করো' },
  { id: 'm27', kind: 'ghostwin', target: 1, reward: 1000, titleEn: 'Beat your own ghost in Ghost Race', titleBn: 'ঘোস্ট রেসে নিজের ঘোস্টকে হারাও' },
  { id: 'm28', kind: 'championship', target: 80, reward: 1200, titleEn: 'Score 80+ points in a Championship stage', titleBn: 'চ্যাম্পিয়নশিপ স্টেজে ৮০+ পয়েন্ট পাও' },
  { id: 'm29', kind: 'distance', target: 800, mapId: 'rainforest', reward: 1600, titleEn: 'Reach 800 m in the Rainforest', titleBn: 'বৃষ্টিবনে ৮০০ মিটার যাও' },
  { id: 'm30', kind: 'distance', target: 1000, mapId: 'city', reward: 2000, titleEn: 'Reach 1,000 m in Neon City Night', titleBn: 'নিয়ন শহরে ১,০০০ মিটার যাও' },
  { id: 'm31', kind: 'refuel', target: 4, reward: 1800, titleEn: 'Refill at 4 fuel stations in one run', titleBn: 'এক রানে ৪টি স্টেশনে রিফিল করো' },
  { id: 'm32', kind: 'delivery', target: 6, reward: 2500, titleEn: 'Complete 6 deliveries in one Delivery Rush', titleBn: 'এক ডেলিভারি রাশে ৬টি ডেলিভারি শেষ করো' },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-run', icon: '🏁', titleEn: 'First Drive', titleBn: 'প্রথম ড্রাইভ', descEn: 'Finish your first run', descBn: 'প্রথম রান শেষ করো', reward: 100 },
  { id: 'first-flip', icon: '🤸', titleEn: 'First Flip', titleBn: 'প্রথম ফ্লিপ', descEn: 'Land a full flip', descBn: 'একটি পূর্ণ ফ্লিপ ল্যান্ড করো', reward: 200 },
  { id: 'dist-500', icon: '🛣️', titleEn: 'Getting Rolling', titleBn: 'চলতে শুরু', descEn: 'Reach 500 m in one run', descBn: 'এক রানে ৫০০ মিটার যাও', reward: 250 },
  { id: 'dist-1000', icon: '🏔️', titleEn: 'Hill Conqueror', titleBn: 'পাহাড় জয়ী', descEn: 'Reach 1,000 m in one run', descBn: 'এক রানে ১,০০০ মিটার যাও', reward: 500 },
  { id: 'dist-2000', icon: '🚀', titleEn: 'Trail Legend', titleBn: 'ট্রেইল কিংবদন্তি', descEn: 'Reach 2,000 m in one run', descBn: 'এক রানে ২,০০০ মিটার যাও', reward: 1200 },
  { id: 'flips-10', icon: '🌀', titleEn: 'Flip Artist', titleBn: 'ফ্লিপ শিল্পী', descEn: '10 flips total', descBn: 'মোট ১০টি ফ্লিপ', reward: 600 },
  { id: 'flips-50', icon: '🎪', titleEn: 'Circus Star', titleBn: 'সার্কাস তারকা', descEn: '50 flips total', descBn: 'মোট ৫০টি ফ্লিপ', reward: 2000 },
  { id: 'coins-1000', icon: '🪙', titleEn: 'Coin Collector', titleBn: 'কয়েন সংগ্রাহক', descEn: 'Earn 1,000 coins total', descBn: 'মোট ১,০০০ কয়েন আয় করো', reward: 400 },
  { id: 'coins-10000', icon: '💰', titleEn: 'Coin Tycoon', titleBn: 'কয়েন সম্রাট', descEn: 'Earn 10,000 coins total', descBn: 'মোট ১০,০০০ কয়েন আয় করো', reward: 2500 },
  { id: 'vehicles-4', icon: '🚙', titleEn: 'Garage Growing', titleBn: 'গ্যারেজ বড় হচ্ছে', descEn: 'Own 4 vehicles', descBn: '৪টি গাড়ির মালিক হও', reward: 800 },
  { id: 'vehicles-all', icon: '🏆', titleEn: 'Full Garage', titleBn: 'পূর্ণ গ্যারেজ', descEn: 'Unlock all 12 vehicles', descBn: 'সব ১২টি গাড়ি আনলক করো', reward: 5000 },
  { id: 'maps-all', icon: '🗺️', titleEn: 'World Explorer', titleBn: 'বিশ্ব অভিযাত্রী', descEn: 'Unlock all 10 maps', descBn: 'সব ১০টি ম্যাপ আনলক করো', reward: 5000 },
  { id: 'missions-10', icon: '🎯', titleEn: 'Mission Pro', titleBn: 'মিশন প্রো', descEn: 'Complete 10 missions', descBn: '১০টি মিশন শেষ করো', reward: 1500 },
  { id: 'air-5', icon: '🦅', titleEn: 'Long Flight', titleBn: 'লম্বা উড়ান', descEn: 'Stay airborne 5 s in one jump', descBn: 'এক লাফে ৫ সেকেন্ড আকাশে থাকো', reward: 700 },
  { id: 'refuel-5', icon: '⛽', titleEn: 'Station Regular', titleBn: 'স্টেশনের নিয়মিত', descEn: 'Refill at fuel stations 5 times', descBn: 'জ্বালানি স্টেশনে ৫ বার রিফিল করো', reward: 600 },
  { id: 'delivery-10', icon: '📦', titleEn: 'Delivery Hero', titleBn: 'ডেলিভারি হিরো', descEn: 'Complete 10 deliveries total', descBn: 'মোট ১০টি ডেলিভারি শেষ করো', reward: 1200 },
  { id: 'ghost-win', icon: '👻', titleEn: 'Ghost Buster', titleBn: 'ঘোস্ট বাস্টার', descEn: 'Beat your own ghost', descBn: 'নিজের ঘোস্টকে হারাও', reward: 1000 },
  { id: 'champ-trophy', icon: '🏆', titleEn: 'Champion', titleBn: 'চ্যাম্পিয়ন', descEn: 'Win the Championship Cup', descBn: 'চ্যাম্পিয়নশিপ কাপ জেতো', reward: 4000 },
];

// Upgrade pricing: level 1..5 for each of the 4 upgrade tracks.
export const UPGRADE_COSTS = [400, 900, 1800, 3400, 6000];
export const UPGRADE_KEYS = ['engine', 'tires', 'suspension', 'fuel'] as const;

export const vehicleById = (id: string): VehicleDef => VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
export const mapById = (id: string): MapDef => MAPS.find((m) => m.id === id) ?? MAPS[0];
