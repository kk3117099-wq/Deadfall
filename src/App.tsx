import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { ZombieGameEngine } from './game/engine';
import {
  BestStats,
  HudSnapshot,
  WEAPON_ORDER,
  WEAPON_SPECS,
} from './game/types';

const STORAGE_KEY = 'deadfall_best_v1';

function loadBestStats(): BestStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bestScore: 0, bestWave: 1, bestKills: 0 };
    const parsed = JSON.parse(raw) as Partial<BestStats>;
    return {
      bestScore: Number(parsed.bestScore) || 0,
      bestWave: Math.max(1, Number(parsed.bestWave) || 1),
      bestKills: Number(parsed.bestKills) || 0,
    };
  } catch {
    return { bestScore: 0, bestWave: 1, bestKills: 0 };
  }
}

function saveBestStats(stats: BestStats): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  pointerLocked: false,
  health: 100,
  maxHealth: 100,
  wave: 1,
  zombiesRemaining: 0,
  waveCountdown: 0,
  waveBanner: null,
  score: 0,
  combo: 0,
  comboTimerRatio: 0,
  kills: 0,
  headshots: 0,
  shotsFired: 0,
  shotsHit: 0,
  weaponId: 'pistol',
  ammoInMag: WEAPON_SPECS.pistol.magSize,
  magSize: WEAPON_SPECS.pistol.magSize,
  reserveAmmo: WEAPON_SPECS.pistol.startReserve,
  infiniteReserve: true,
  weaponStates: {
    pistol: { mag: WEAPON_SPECS.pistol.magSize, reserve: WEAPON_SPECS.pistol.startReserve },
    smg: { mag: WEAPON_SPECS.smg.magSize, reserve: WEAPON_SPECS.smg.startReserve },
    shotgun: { mag: WEAPON_SPECS.shotgun.magSize, reserve: WEAPON_SPECS.shotgun.startReserve },
  },
  reloading: false,
  reloadProgress: 0,
  isAds: false,
  isSprinting: false,
  crosshairSpread: 9,
  hitmarkerSeq: 0,
  hitmarkerKind: 'normal',
  damageSeq: 0,
  damageAngleDeg: null,
  pickupNotice: null,
  pickupSeq: 0,
  killFeed: [],
  muted: false,
  sensitivity: 1.0,
  webglError: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ZombieGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [best, setBest] = useState<BestStats>(() => loadBestStats());
  const [isNewRecord, setIsNewRecord] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const engine = new ZombieGameEngine(container, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Persist new best score / wave on gameover
  useEffect(() => {
    if (hud.phase !== 'gameover') return;
    setBest((prev) => {
      const next: BestStats = {
        bestScore: Math.max(prev.bestScore, hud.score),
        bestWave: Math.max(prev.bestWave, hud.wave),
        bestKills: Math.max(prev.bestKills, hud.kills),
      };
      const beat = hud.score > prev.bestScore && hud.score > 0;
      setIsNewRecord(beat);
      if (
        next.bestScore !== prev.bestScore ||
        next.bestWave !== prev.bestWave ||
        next.bestKills !== prev.bestKills
      ) {
        saveBestStats(next);
      }
      return next;
    });
  }, [hud.phase, hud.score, hud.wave, hud.kills]);

  const handleStart = () => {
    setIsNewRecord(false);
    engineRef.current?.startGame();
  };

  const healthRatio = Math.max(0, Math.min(1, hud.health / hud.maxHealth));
  const healthBarColor =
    hud.health <= 25
      ? 'bg-red-500'
      : hud.health <= 50
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  const accuracy =
    hud.shotsFired > 0 ? Math.round((hud.shotsHit / hud.shotsFired) * 100) : 0;
  const comboMult = Math.min(4, 1 + Math.floor(Math.max(0, hud.combo - 1) / 3) * 0.5);
  const spec = WEAPON_SPECS[hud.weaponId];
  const spread = hud.crosshairSpread;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0d1218] text-slate-100">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 z-0" />

      {/* WebGL unavailable fallback */}
      {hud.webglError && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0d1218] p-8 text-center">
          <div className="max-w-md space-y-3 border border-white/15 bg-[#141b24] p-8">
            <h1 className="font-display text-3xl font-bold tracking-wide text-slate-100">
              Graphics Unavailable
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">{hud.webglError}</p>
          </div>
        </div>
      )}

      {/* Damage screen-edge vignette */}
      {hud.phase === 'playing' && hud.damageSeq > 0 && (
        <div
          key={hud.damageSeq}
          className="pointer-events-none absolute inset-0 z-10 animate-damage-flash"
          style={{
            background:
              'radial-gradient(circle at center, rgba(0,0,0,0) 42%, rgba(210,36,28,0.62) 100%)',
          }}
        />
      )}

      {/* Low health persistent subtle rim */}
      {hud.phase === 'playing' && hud.health <= 30 && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background:
              'radial-gradient(circle at center, rgba(0,0,0,0) 55%, rgba(165,24,20,0.34) 100%)',
          }}
        />
      )}

      {/* Active Gameplay HUD */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-7">
          {/* Top Row */}
          <div className="flex items-start justify-between gap-4">
            {/* Wave & remaining */}
            <div className="flex items-baseline gap-4 bg-[rgba(11,15,21,0.72)] border border-white/10 px-4 py-2.5">
              <div>
                <div className="text-[11px] font-medium text-slate-400 tracking-wide">
                  Wave
                </div>
                <div className="font-display text-3xl font-bold leading-none tabular-nums text-white">
                  {hud.wave}
                </div>
              </div>
              <div className="h-7 w-px bg-white/15 self-center" aria-hidden="true" />
              <div>
                <div className="text-[11px] font-medium text-slate-400 tracking-wide">
                  {hud.waveCountdown > 0 ? 'Next wave in' : 'Infected'}
                </div>
                <div className="font-display text-3xl font-bold leading-none tabular-nums text-amber-400">
                  {hud.waveCountdown > 0
                    ? `${Math.ceil(hud.waveCountdown)}s`
                    : hud.zombiesRemaining}
                </div>
              </div>
            </div>

            {/* Score, combo, audio & pause */}
            <div className="flex items-start gap-2.5">
              <div className="flex flex-col items-end bg-[rgba(11,15,21,0.72)] border border-white/10 px-4 py-2">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-[11px] font-medium text-slate-400 tracking-wide">
                    Score
                  </span>
                  <span className="font-display text-3xl font-bold leading-none tabular-nums text-white">
                    {hud.score.toLocaleString()}
                  </span>
                </div>
                {hud.combo >= 2 && (
                  <div className="mt-1.5 flex items-center gap-2 w-full justify-end">
                    <span className="text-xs font-semibold tabular-nums text-amber-300">
                      {comboMult.toFixed(1)}× · {hud.combo} streak
                    </span>
                    <div className="h-1 w-14 bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-[transform] duration-75 origin-left"
                        style={{ transform: `scaleX(${hud.comboTimerRatio})` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                onClick={() => engineRef.current?.toggleMute()}
                className="pointer-events-auto flex h-11 w-11 items-center justify-center border border-white/10 bg-[rgba(11,15,21,0.72)] text-slate-200 hover:bg-[rgba(22,30,42,0.9)] transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                aria-label="Pause game"
                onClick={() => engineRef.current?.pauseGame()}
                className="pointer-events-auto flex h-11 w-11 items-center justify-center border border-white/10 bg-[rgba(11,15,21,0.72)] text-slate-200 hover:bg-[rgba(22,30,42,0.9)] transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Kill feed (quiet right flank below score) */}
          {hud.killFeed.length > 0 && (
            <div className="pointer-events-none absolute right-7 top-24 flex flex-col items-end gap-1">
              {hud.killFeed.map((ev) => (
                <div
                  key={ev.id}
                  className={`animate-kill-feed text-xs font-medium tabular-nums tracking-wide ${
                    ev.headshot
                      ? 'text-amber-300'
                      : ev.explosion
                        ? 'text-orange-300'
                        : 'text-slate-200'
                  }`}
                >
                  {ev.label} <span className="text-slate-400">·</span> +{ev.points}
                </div>
              ))}
            </div>
          )}

          {/* Pointer lock gentle hint when unlocked */}
          {!hud.pointerLocked && (
            <div className="pointer-events-none fixed left-1/2 top-6 -translate-x-1/2 text-xs text-slate-300 bg-[rgba(11,15,21,0.72)] border border-white/10 px-3.5 py-1.5 whitespace-nowrap">
              Click to aim freely · Or drag mouse / arrow keys to turn
            </div>
          )}

          {/* Wave Banner */}
          {hud.waveBanner && (
            <div
              key={hud.waveBanner}
              className="pointer-events-none fixed left-1/2 top-24 animate-banner-rise font-display text-4xl sm:text-5xl font-bold tracking-wider text-white whitespace-nowrap"
              style={{ textShadow: '0 2px 16px rgba(0,0,0,0.8)' }}
            >
              {hud.waveBanner}
            </div>
          )}

          {/* Pickup feedback */}
          {hud.pickupNotice && (
            <div
              key={hud.pickupSeq}
              className="pointer-events-none fixed left-1/2 bottom-32 -translate-x-1/2 animate-kill-feed text-sm font-semibold text-emerald-300 tracking-wide"
              style={{ textShadow: '0 2px 8px rgba(0,0,0,0.85)' }}
            >
              {hud.pickupNotice}
            </div>
          )}

          {/* Center Crosshair & Hitmarker */}
          <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            {hud.reloading ? (
              <svg width="36" height="36" viewBox="0 0 36 36" className="-rotate-90">
                <circle
                  cx="18"
                  cy="18"
                  r="13"
                  fill="none"
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth="2.5"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="13"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2.5"
                  strokeDasharray={2 * Math.PI * 13}
                  strokeDashoffset={2 * Math.PI * 13 * (1 - hud.reloadProgress)}
                />
              </svg>
            ) : (
              <svg width="72" height="72" viewBox="0 0 72 72" className="overflow-visible">
                {/* Center dot */}
                <circle
                  cx="36"
                  cy="36"
                  r={hud.isAds ? 1.5 : 1.8}
                  fill={hud.isAds ? '#fbbf24' : 'rgba(248,250,252,0.92)'}
                />
                {/* Top, bottom, left, right dynamic ticks */}
                <line
                  x1="36"
                  y1={36 - spread - 8}
                  x2="36"
                  y2={36 - spread}
                  stroke="rgba(248,250,252,0.9)"
                  strokeWidth="2"
                />
                <line
                  x1="36"
                  y1={36 + spread}
                  x2="36"
                  y2={36 + spread + 8}
                  stroke="rgba(248,250,252,0.9)"
                  strokeWidth="2"
                />
                <line
                  x1={36 - spread - 8}
                  y1="36"
                  x2={36 - spread}
                  y2="36"
                  stroke="rgba(248,250,252,0.9)"
                  strokeWidth="2"
                />
                <line
                  x1={36 + spread}
                  y1="36"
                  x2={36 + spread + 8}
                  y2="36"
                  stroke="rgba(248,250,252,0.9)"
                  strokeWidth="2"
                />
              </svg>
            )}

            {/* Instant Hitmarker */}
            {hud.hitmarkerSeq > 0 && (
              <svg
                key={hud.hitmarkerSeq}
                width="34"
                height="34"
                viewBox="0 0 34 34"
                className="pointer-events-none absolute left-1/2 top-1/2 animate-hitmarker"
              >
                <g
                  stroke={
                    hud.hitmarkerKind === 'headshot'
                      ? '#f59e0b'
                      : hud.hitmarkerKind === 'kill'
                        ? '#ef4444'
                        : '#ffffff'
                  }
                  strokeWidth={hud.hitmarkerKind === 'normal' ? 2.2 : 2.8}
                  strokeLinecap="square"
                >
                  <line x1="6" y1="6" x2="12" y2="12" />
                  <line x1="28" y1="6" x2="22" y2="12" />
                  <line x1="6" y1="28" x2="12" y2="22" />
                  <line x1="28" y1="28" x2="22" y2="22" />
                </g>
              </svg>
            )}
          </div>

          {/* Bottom Row */}
          <div className="flex items-end justify-between gap-4">
            {/* Health bar */}
            <div className="w-56 sm:w-64 bg-[rgba(11,15,21,0.72)] border border-white/10 px-4 py-3">
              <div className="flex items-baseline justify-between mb-1.5">
                <span className="text-[11px] font-medium text-slate-400 tracking-wide">
                  Health
                </span>
                <span
                  className={`font-display text-2xl font-bold leading-none tabular-nums ${
                    hud.health <= 25 ? 'text-red-400' : 'text-white'
                  }`}
                >
                  {hud.health}
                </span>
              </div>
              <div className="h-2 w-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full transition-[transform,background-color] duration-150 origin-left ${healthBarColor}`}
                  style={{ transform: `scaleX(${healthRatio})` }}
                />
              </div>
            </div>

            {/* Weapon & Ammo cluster */}
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-baseline gap-3 bg-[rgba(11,15,21,0.72)] border border-white/10 px-4 py-2.5">
                <div className="text-right mr-1">
                  <div className="text-xs font-semibold text-slate-200 whitespace-nowrap">
                    {spec.name}
                  </div>
                  <div className="text-[11px] text-slate-400 whitespace-nowrap">
                    {hud.reloading ? 'Reloading…' : 'Press R to reload'}
                  </div>
                </div>
                <div className="h-8 w-px bg-white/15 self-center" aria-hidden="true" />
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`font-display text-4xl font-bold leading-none tabular-nums ${
                      hud.ammoInMag === 0 ? 'text-red-400' : 'text-white'
                    }`}
                  >
                    {hud.ammoInMag}
                  </span>
                  <span className="font-display text-xl font-medium leading-none tabular-nums text-slate-400">
                    / {hud.infiniteReserve ? '∞' : hud.reserveAmmo}
                  </span>
                </div>
              </div>

              {/* Clickable weapon slots */}
              <div className="pointer-events-auto flex items-center gap-1.5">
                {WEAPON_ORDER.map((id) => {
                  const w = WEAPON_SPECS[id];
                  const active = hud.weaponId === id;
                  const ws = hud.weaponStates[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => engineRef.current?.selectWeapon(id)}
                      className={`px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-2 focus-visible:outline-amber-400 ${
                        active
                          ? 'border-amber-400/80 bg-[rgba(245,158,11,0.2)] text-white'
                          : 'border-white/10 bg-[rgba(11,15,21,0.68)] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {w.keyHint} {w.shortName}
                      <span className="ml-1.5 text-[11px] opacity-75">
                        {ws.mag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Title Screen over live orbiting 3D quarantine courtyard */}
      {hud.phase === 'title' && !hud.webglError && (
        <div
          className="absolute inset-0 z-30 flex flex-col justify-between p-8 sm:p-12"
          style={{
            background:
              'radial-gradient(circle at 38% 50%, rgba(11,15,21,0.28) 0%, rgba(11,15,21,0.74) 100%)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="font-display text-lg font-semibold tracking-wider text-slate-300">
              Deadfall
            </span>
            <button
              type="button"
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              onClick={() => engineRef.current?.toggleMute()}
              className="flex h-10 w-10 items-center justify-center border border-white/15 bg-[rgba(11,15,21,0.65)] text-slate-200 hover:bg-[rgba(22,30,42,0.85)] transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          <div className="max-w-xl space-y-6">
            <div className="space-y-2">
              <h1
                className="font-display font-bold tracking-tight text-white leading-[0.94]"
                style={{
                  fontSize: 'clamp(4rem, 10vw, 7rem)',
                  textShadow: '0 6px 28px rgba(0,0,0,0.65)',
                }}
              >
                Deadfall
              </h1>
              <p className="text-base sm:text-lg text-slate-200 max-w-md leading-relaxed">
                Hold the quarantine yard through escalating waves. Aim for headshots and use fuel barrels to clear the horde.
              </p>
            </div>

            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex items-center gap-2.5 bg-[#d94d34] hover:bg-[#e85a40] active:translate-y-px text-white font-semibold px-8 py-3.5 text-base tracking-wide transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                Play
              </button>

              {best.bestScore > 0 && (
                <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-300 tabular-nums whitespace-nowrap">
                  <span>Best Wave {best.bestWave}</span>
                  <span aria-hidden="true">·</span>
                  <span>{best.bestScore.toLocaleString()} pts</span>
                </div>
              )}
            </div>
          </div>

          {/* Quiet single-line controls summary */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
            <span>WASD Move</span>
            <span aria-hidden="true">·</span>
            <span>Shift Sprint</span>
            <span aria-hidden="true">·</span>
            <span>Space Jump</span>
            <span aria-hidden="true">·</span>
            <span>Mouse Aim</span>
            <span aria-hidden="true">·</span>
            <span>Left Click Shoot</span>
            <span aria-hidden="true">·</span>
            <span>Right Click Aim Down Sights</span>
            <span aria-hidden="true">·</span>
            <span>R Reload</span>
            <span aria-hidden="true">·</span>
            <span>1–3 Weapons</span>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {hud.phase === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[rgba(8,12,18,0.72)] p-6">
          <div className="w-full max-w-sm border border-white/15 bg-[#121821] p-7 space-y-6">
            <h2 className="font-display text-4xl font-bold tracking-tight text-white">
              Paused
            </h2>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <label htmlFor="sens-slider">Mouse Sensitivity</label>
                  <span className="tabular-nums">{hud.sensitivity.toFixed(2)}×</span>
                </div>
                <input
                  id="sens-slider"
                  type="range"
                  min="0.4"
                  max="2.2"
                  step="0.05"
                  value={hud.sensitivity}
                  onChange={(e) => engineRef.current?.setSensitivity(parseFloat(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                className="w-full flex items-center justify-between border border-white/10 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-sm text-slate-200 transition-colors cursor-pointer"
              >
                <span>Audio</span>
                <span className="text-slate-300">{hud.muted ? 'Muted' : 'On'}</span>
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.resumeGame()}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#d94d34] hover:bg-[#e85a40] text-white font-semibold py-3 text-sm transition-colors cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="w-full inline-flex items-center justify-center gap-2 border border-white/15 hover:bg-white/10 text-slate-200 font-medium py-2.5 text-sm transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Restart
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[rgba(8,12,18,0.78)] p-6">
          <div className="w-full max-w-md border border-white/15 bg-[#121821] p-8 space-y-6">
            <div className="space-y-1">
              <div className="text-xs font-medium text-amber-400">
                {isNewRecord ? 'New High Score' : 'Overrun'}
              </div>
              <h2 className="font-display text-5xl font-bold tracking-tight text-white leading-none">
                Wave {hud.wave}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-white/10 py-5">
              <div>
                <div className="text-xs text-slate-400">Score</div>
                <div className="font-display text-3xl font-bold tabular-nums text-white">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Best Score</div>
                <div className="font-display text-3xl font-bold tabular-nums text-amber-300">
                  {best.bestScore.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Kills</div>
                <div className="font-display text-2xl font-bold tabular-nums text-slate-100">
                  {hud.kills}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Headshots</div>
                <div className="font-display text-2xl font-bold tabular-nums text-slate-100">
                  {hud.headshots}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Accuracy</div>
                <div className="font-display text-2xl font-bold tabular-nums text-slate-100">
                  {accuracy}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Best Wave</div>
                <div className="font-display text-2xl font-bold tabular-nums text-slate-100">
                  {best.bestWave}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStart}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#d94d34] hover:bg-[#e85a40] text-white font-semibold py-3.5 text-base transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
