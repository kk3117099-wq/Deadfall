export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type WeaponId = 'pistol' | 'smg' | 'shotgun';

export type ZombieKind = 'walker' | 'runner' | 'brute';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  keyHint: string;
  damage: number;
  headshotMultiplier: number;
  pellets: number;
  spreadRad: number;
  adsSpreadRad: number;
  fireRate: number; // shots per second
  automatic: boolean;
  magSize: number;
  startReserve: number;
  maxReserve: number;
  infiniteReserve: boolean;
  reloadTime: number; // seconds
  range: number;
  knockback: number;
  recoilPitch: number;
  recoilYaw: number;
  kickZ: number;
  adsFov: number;
  moveSpeedMultiplier: number;
  switchTime: number;
}

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'smg', 'shotgun'];

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    name: 'M9 Tactical',
    shortName: 'Pistol',
    keyHint: '1',
    damage: 34,
    headshotMultiplier: 2.8,
    pellets: 1,
    spreadRad: 0.012,
    adsSpreadRad: 0.003,
    fireRate: 5.5,
    automatic: false,
    magSize: 15,
    startReserve: 999,
    maxReserve: 999,
    infiniteReserve: true,
    reloadTime: 1.15,
    range: 95,
    knockback: 2.2,
    recoilPitch: 0.024,
    recoilYaw: 0.007,
    kickZ: 0.075,
    adsFov: 56,
    moveSpeedMultiplier: 1.0,
    switchTime: 0.24,
  },
  smg: {
    id: 'smg',
    name: 'MP5 Compact',
    shortName: 'SMG',
    keyHint: '2',
    damage: 21,
    headshotMultiplier: 2.3,
    pellets: 1,
    spreadRad: 0.028,
    adsSpreadRad: 0.01,
    fireRate: 11.5,
    automatic: true,
    magSize: 32,
    startReserve: 160,
    maxReserve: 256,
    infiniteReserve: false,
    reloadTime: 1.55,
    range: 75,
    knockback: 1.15,
    recoilPitch: 0.014,
    recoilYaw: 0.009,
    kickZ: 0.05,
    adsFov: 54,
    moveSpeedMultiplier: 0.96,
    switchTime: 0.28,
  },
  shotgun: {
    id: 'shotgun',
    name: 'M870 Breacher',
    shortName: 'Shotgun',
    keyHint: '3',
    damage: 22,
    headshotMultiplier: 1.85,
    pellets: 7,
    spreadRad: 0.072,
    adsSpreadRad: 0.046,
    fireRate: 1.25,
    automatic: false,
    magSize: 6,
    startReserve: 30,
    maxReserve: 48,
    infiniteReserve: false,
    reloadTime: 1.95,
    range: 42,
    knockback: 5.8,
    recoilPitch: 0.068,
    recoilYaw: 0.018,
    kickZ: 0.14,
    adsFov: 58,
    moveSpeedMultiplier: 0.92,
    switchTime: 0.34,
  },
};

export interface KillEvent {
  id: number;
  label: string;
  points: number;
  headshot: boolean;
  explosion: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  pointerLocked: boolean;
  health: number;
  maxHealth: number;
  wave: number;
  zombiesRemaining: number;
  waveCountdown: number; // >0 between waves
  waveBanner: string | null;
  score: number;
  combo: number;
  comboTimerRatio: number; // 0..1
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  weaponId: WeaponId;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  infiniteReserve: boolean;
  weaponStates: Record<WeaponId, { mag: number; reserve: number }>;
  reloading: boolean;
  reloadProgress: number; // 0..1
  isAds: boolean;
  isSprinting: boolean;
  crosshairSpread: number; // px offset
  hitmarkerSeq: number;
  hitmarkerKind: 'normal' | 'headshot' | 'kill';
  damageSeq: number;
  damageAngleDeg: number | null; // relative to player forward
  pickupNotice: string | null;
  pickupSeq: number;
  killFeed: KillEvent[];
  muted: boolean;
  sensitivity: number;
  webglError: string | null;
}

export interface BestStats {
  bestScore: number;
  bestWave: number;
  bestKills: number;
}
