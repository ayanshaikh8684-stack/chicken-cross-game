import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Coins,
  Gift,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ChickenLogo } from './components/ChickenLogo';
import { GameAudio } from './game/audio';
import {
  DAILY_BONUS_AMOUNT,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  FREE_REFILL_AMOUNT,
  STAKE_OPTIONS,
  formatCoins,
  formatMult,
} from './game/config';
import { ChickenCrossEngine } from './game/engine';
import {
  formatCountdown,
  getLocalDateKey,
  getMsUntilNextLocalMidnight,
  isDailyBonusAvailable,
  loadSavedState,
  saveState,
} from './game/storage';
import { DifficultyId, EngineSnapshot, SavedState } from './game/types';

export default function App() {
  const [saved, setSaved] = useState<SavedState>(() => loadSavedState());
  const savedRef = useRef<SavedState>(saved);
  savedRef.current = saved;

  const [snapshot, setSnapshot] = useState<EngineSnapshot>(() => ({
    phase: 'idle',
    currentLane: 0,
    totalLanes: DIFFICULTIES[saved.difficulty].lanes,
    activeStake: saved.stake,
    multiplier: 1.0,
    roundCoins: 0,
    isHopping: false,
    nearDanger: false,
    lastResult: null,
  }));

  const [showHelp, setShowHelp] = useState(false);
  const [showDaily, setShowDaily] = useState(false);
  const [dailyNotice, setDailyNotice] = useState<string | null>(null);
  const [countdownMs, setCountdownMs] = useState(() => getMsUntilNextLocalMidnight());
  const [stakeToast, setStakeToast] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ChickenCrossEngine | null>(null);
  const audioRef = useRef<GameAudio | null>(null);
  const ladderRef = useRef<HTMLDivElement | null>(null);

  if (!audioRef.current) {
    audioRef.current = new GameAudio(saved.muted);
  }

  const updateSaved = useCallback((updater: (prev: SavedState) => SavedState) => {
    setSaved((prev) => {
      const next = updater(prev);
      savedRef.current = next;
      saveState(next);
      return next;
    });
  }, []);

  // Persist audio mute state
  useEffect(() => {
    audioRef.current?.setMuted(saved.muted);
  }, [saved.muted]);

  // Countdown tick for daily bonus
  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdownMs(getMsUntilNextLocalMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-fade brief stake/toast messages
  useEffect(() => {
    if (!stakeToast) return;
    const t = window.setTimeout(() => setStakeToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [stakeToast]);

  useEffect(() => {
    if (!dailyNotice) return;
    const t = window.setTimeout(() => setDailyNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [dailyNotice]);

  // Mount game engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !audioRef.current) return;

    const engine = new ChickenCrossEngine(
      canvas,
      audioRef.current,
      savedRef.current.difficulty,
      savedRef.current.stake,
      {
        onSnapshot: (snap) => {
          setSnapshot(snap);
        },
        onStakeCommit: (stake) => {
          const cur = savedRef.current;
          if (cur.balance <= 0) {
            setStakeToast('No points left. Grab the free refill.');
            return null;
          }
          const actual = Math.min(stake, cur.balance);
          if (actual < stake) {
            setStakeToast(`Staked remaining ${actual} pts`);
          }
          updateSaved((prev) => ({
            ...prev,
            balance: Math.max(0, prev.balance - actual),
          }));
          return actual;
        },
        onRoundBank: (amount, mult) => {
          let isNewBest = false;
          updateSaved((prev) => {
            if (mult > prev.bestMultiplier) isNewBest = true;
            return {
              ...prev,
              balance: prev.balance + amount,
              wins: prev.wins + 1,
              bestMultiplier: Math.max(prev.bestMultiplier, mult),
              totalEarned: prev.totalEarned + amount,
            };
          });
          return isNewBest;
        },
        onRoundLoss: () => {
          updateSaved((prev) => ({
            ...prev,
            losses: prev.losses + 1,
          }));
        },
      }
    );

    engineRef.current = engine;

    const ro = new ResizeObserver(() => engine.resize());
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', handleResize);
      engine.destroy();
      engineRef.current = null;
    };
  }, [updateSaved]);

  // Keep current lane centered in multiplier ladder
  useEffect(() => {
    const strip = ladderRef.current;
    if (!strip) return;
    const active = strip.querySelector<HTMLElement>('[data-active="true"]');
    if (active) {
      const targetLeft = active.offsetLeft - strip.clientWidth / 2 + active.clientWidth / 2;
      strip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }, [snapshot.currentLane, saved.difficulty]);

  const diffConfig = DIFFICULTIES[saved.difficulty];
  const dailyAvailable = isDailyBonusAvailable(saved.dailyBonusLastClaimDate);
  const canCashOut = snapshot.phase === 'playing' && snapshot.currentLane >= 1 && !snapshot.isHopping;
  const canStep =
    (snapshot.phase === 'idle' && saved.balance > 0) ||
    (snapshot.phase === 'playing' && !snapshot.isHopping && snapshot.currentLane <= diffConfig.lanes);
  const isEndOverlay =
    snapshot.phase === 'cashed_out' || snapshot.phase === 'won' || snapshot.phase === 'hit';

  const nextLaneIndex = snapshot.currentLane + 1;
  const nextMult =
    nextLaneIndex > diffConfig.lanes
      ? Number(((diffConfig.multipliers[diffConfig.lanes] ?? 1) + diffConfig.finishBonusMult).toFixed(2))
      : diffConfig.multipliers[nextLaneIndex] ?? 1.0;

  const handleStep = useCallback(() => {
    if (showHelp || showDaily) return;
    if (snapshot.phase === 'idle' && savedRef.current.balance <= 0) {
      setStakeToast('Balance is 0. Tap Free Refill for +200 points.');
      return;
    }
    engineRef.current?.step();
  }, [showHelp, showDaily, snapshot.phase]);

  const handleCashOut = useCallback(() => {
    if (showHelp || showDaily) return;
    engineRef.current?.cashOut();
  }, [showHelp, showDaily]);

  const handlePlayAgain = useCallback(() => {
    audioRef.current?.playClick();
    // Auto-select affordable stake if balance dropped below current stake
    const bal = savedRef.current.balance;
    let nextStake = savedRef.current.stake;
    if (bal > 0 && nextStake > bal) {
      const affordable = [...STAKE_OPTIONS].reverse().find((s) => s <= bal);
      nextStake = affordable ?? bal;
      updateSaved((prev) => ({ ...prev, stake: affordable ?? prev.stake }));
    }
    engineRef.current?.setSelectedStake(nextStake);
    engineRef.current?.resetRound('idle');
  }, [updateSaved]);

  const handleDifficultyChange = (id: DifficultyId) => {
    if (snapshot.phase === 'playing' || snapshot.phase === 'paused') return;
    audioRef.current?.playClick();
    updateSaved((prev) => ({ ...prev, difficulty: id }));
    engineRef.current?.setDifficulty(id);
  };

  const handleStakeChange = (stake: number) => {
    if (snapshot.phase === 'playing' || snapshot.phase === 'paused') return;
    audioRef.current?.playClick();
    updateSaved((prev) => ({ ...prev, stake }));
    engineRef.current?.setSelectedStake(stake);
  };

  const handleToggleMute = () => {
    updateSaved((prev) => {
      const next = !prev.muted;
      audioRef.current?.setMuted(next);
      return { ...prev, muted: next };
    });
  };

  const handleTogglePause = () => {
    if (snapshot.phase !== 'playing' && snapshot.phase !== 'paused') return;
    audioRef.current?.playClick();
    engineRef.current?.togglePause();
  };

  const handleClaimDaily = () => {
    if (!isDailyBonusAvailable(savedRef.current.dailyBonusLastClaimDate)) return;
    audioRef.current?.playCashOut();
    const today = getLocalDateKey();
    updateSaved((prev) => ({
      ...prev,
      balance: prev.balance + DAILY_BONUS_AMOUNT,
      dailyBonusLastClaimDate: today,
    }));
    setDailyNotice(`+${DAILY_BONUS_AMOUNT} points added!`);
  };

  const handleFreeRefill = () => {
    if (savedRef.current.balance > 0 || snapshot.phase === 'playing') return;
    audioRef.current?.playCashOut();
    updateSaved((prev) => ({
      ...prev,
      balance: prev.balance + FREE_REFILL_AMOUNT,
    }));
    engineRef.current?.resetRound('idle');
    setStakeToast(`Free refill: +${FREE_REFILL_AMOUNT} points!`);
  };

  // Keyboard accessibility
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Escape') {
        if (showHelp) {
          setShowHelp(false);
          return;
        }
        if (showDaily) {
          setShowDaily(false);
          return;
        }
        if (snapshot.phase === 'playing' || snapshot.phase === 'paused') {
          engineRef.current?.togglePause();
        }
        return;
      }

      if (showHelp || showDaily) return;

      if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        if (isEndOverlay) {
          handlePlayAgain();
        } else {
          handleStep();
        }
      } else if (e.key === 'c' || e.key === 'C' || (e.key === 'Enter' && canCashOut)) {
        e.preventDefault();
        handleCashOut();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        handleTogglePause();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        handleToggleMute();
      } else if ((e.key === 'r' || e.key === 'R') && (isEndOverlay || snapshot.phase === 'paused')) {
        e.preventDefault();
        handlePlayAgain();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const stakeOptionsToRender = STAKE_OPTIONS;
  const effectiveStake =
    snapshot.phase === 'playing'
      ? snapshot.activeStake
      : saved.balance > 0
      ? Math.min(saved.stake, saved.balance)
      : saved.stake;

  return (
    <div className="meadow-backdrop h-[100dvh] w-full flex flex-col items-center justify-center overflow-hidden">
      {/* Centered portrait-first game frame */}
      <div className="relative w-full max-w-[480px] h-full sm:h-[min(100dvh,920px)] sm:my-auto flex flex-col bg-[#162619] sm:rounded-2xl sm:overflow-hidden sm:shadow-[0_24px_64px_rgba(0,0,0,0.55)] sm:border sm:border-white/10">
        {/* TOP HUD HEADER */}
        <header className="shrink-0 px-3 pt-2.5 pb-1.5 bg-[#122015] border-b border-white/10">
          <div className="flex items-center justify-between gap-2">
            {/* Brand */}
            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <ChickenLogo className="w-8 h-8 shrink-0" />
              <div className="leading-tight">
                <h1 className="font-display font-extrabold text-[17px] tracking-tight text-[#fff8e7] whitespace-nowrap">
                  Chicken Cross
                </h1>
              </div>
            </div>

            {/* Balance + Utility Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1d3121] border border-[#f59e0b]/40"
                aria-label={`Banked balance: ${saved.balance} points`}
              >
                <Coins className="w-4 h-4 text-[#facc15] shrink-0" />
                <span className="font-mono-num font-bold text-sm text-[#fef08a] leading-none">
                  {formatCoins(saved.balance)}
                </span>
              </div>

              {/* Daily Bonus Button */}
              <button
                type="button"
                onClick={() => {
                  audioRef.current?.playClick();
                  setShowDaily(true);
                }}
                aria-label={dailyAvailable ? 'Claim daily bonus' : 'Daily bonus countdown'}
                className={`relative w-10 h-10 flex items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-[#facc15] ${
                  dailyAvailable
                    ? 'bg-[#3b2e12] border-[#facc15]/60 text-[#fde047] hover:bg-[#4c3b16]'
                    : 'bg-[#1d3121] border-white/10 text-[#b7c7b9] hover:text-white hover:bg-[#253e2a]'
                }`}
              >
                <Gift className={`w-4 h-4 ${dailyAvailable ? 'animate-coin-bob' : ''}`} />
                {dailyAvailable && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#facc15] border-2 border-[#122015]" />
                )}
              </button>

              {/* Pause Button */}
              {(snapshot.phase === 'playing' || snapshot.phase === 'paused') && (
                <button
                  type="button"
                  onClick={handleTogglePause}
                  aria-label={snapshot.phase === 'paused' ? 'Resume game' : 'Pause game'}
                  className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#1d3121] border border-white/10 text-[#d7e3d8] hover:text-white hover:bg-[#253e2a] transition-colors focus-visible:outline-2 focus-visible:outline-[#facc15]"
                >
                  {snapshot.phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
              )}

              {/* Mute Button */}
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={saved.muted ? 'Unmute sounds' : 'Mute sounds'}
                className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#1d3121] border border-white/10 text-[#d7e3d8] hover:text-white hover:bg-[#253e2a] transition-colors focus-visible:outline-2 focus-visible:outline-[#facc15]"
              >
                {saved.muted ? <VolumeX className="w-4 h-4 text-[#f87171]" /> : <Volume2 className="w-4 h-4" />}
              </button>

              {/* How to Play */}
              <button
                type="button"
                onClick={() => {
                  audioRef.current?.playClick();
                  setShowHelp(true);
                }}
                aria-label="How to play"
                className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#1d3121] border border-white/10 text-[#d7e3d8] hover:text-white hover:bg-[#253e2a] transition-colors focus-visible:outline-2 focus-visible:outline-[#facc15]"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Points-only disclaimer & compact stats line */}
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#a9bfa9]">
            <span className="truncate">
              Points only · No real money or gambling
            </span>
            <div className="flex items-center gap-2 shrink-0 font-mono-num text-[#d8e6d9]">
              <span>Lane {snapshot.currentLane}/{snapshot.totalLanes}</span>
              <span aria-hidden="true" className="text-[#5a755d]">·</span>
              <span>Best {formatMult(saved.bestMultiplier)}</span>
              <span aria-hidden="true" className="text-[#5a755d]">·</span>
              <span>{saved.wins}W/{saved.losses}L</span>
            </div>
          </div>
        </header>

        {/* MULTIPLIER LADDER STRIP */}
        <div
          ref={ladderRef}
          className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-[#0f1a11] border-b border-white/10 overflow-x-auto no-scrollbar"
          aria-label="Multiplier ladder"
        >
          {diffConfig.multipliers.slice(1).map((m, idx) => {
            const laneNum = idx + 1;
            const passed = laneNum < snapshot.currentLane || snapshot.phase === 'won';
            const active = laneNum === snapshot.currentLane && snapshot.phase !== 'idle';
            const upcoming = laneNum === snapshot.currentLane + 1 && (snapshot.phase === 'idle' || snapshot.phase === 'playing');
            return (
              <div
                key={laneNum}
                data-active={active || (snapshot.phase === 'idle' && laneNum === 1)}
                className={`shrink-0 px-2 py-1 rounded text-[11px] font-mono-num font-bold leading-none whitespace-nowrap border transition-colors ${
                  active
                    ? 'bg-[#d97706] border-[#fde68a] text-[#fffbeb]'
                    : passed
                    ? 'bg-[#166534]/80 border-[#4ade80]/50 text-[#dcfce7]'
                    : upcoming
                    ? 'bg-[#263c29] border-[#facc15]/50 text-[#fef08a]'
                    : 'bg-[#18271b] border-white/10 text-[#9db49f]'
                }`}
              >
                {passed ? `✓ ${formatMult(m)}` : formatMult(m)}
              </div>
            );
          })}
          <div
            className="shrink-0 px-2 py-1 rounded text-[11px] font-mono-num font-bold leading-none whitespace-nowrap bg-[#3d2e0d] border border-[#facc15]/50 text-[#fde047]"
          >
            +{diffConfig.finishBonusMult}x
          </div>
        </div>

        {/* LIVE ROAD CANVAS STAGE */}
        <div
          className="relative flex-1 min-h-0 w-full cursor-pointer touch-manipulation overflow-hidden"
          onClick={() => {
            if (!isEndOverlay && snapshot.phase !== 'paused') {
              handleStep();
            }
          }}
          role="application"
          aria-label="Chicken Cross road game. Tap road or press Space to step forward one lane."
        >
          <canvas
            ref={canvasRef}
            className="block w-full h-full"
          />

          {/* Compact Round Coins floating chip when actively playing */}
          {snapshot.phase === 'playing' && (
            <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-[#101c13]/88 border border-[#facc15]/55 flex items-center gap-2 shadow-lg">
              <span className="text-[11px] font-semibold text-[#d2e2d3]">Round</span>
              <span className="font-mono-num font-extrabold text-sm text-[#fde047]">
                {formatCoins(snapshot.roundCoins)} pts
              </span>
              <span className="text-xs font-mono-num font-bold text-[#86efac]">
                {formatMult(snapshot.multiplier)}
              </span>
            </div>
          )}

          {/* Idle subtle prompt over road */}
          {snapshot.phase === 'idle' && saved.balance > 0 && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-[#101c13]/80 border border-white/15 text-xs font-semibold text-[#f3efe4] whitespace-nowrap">
              Tap road, Space, or STEP to cross
            </div>
          )}

          {/* Brief Toast Notice */}
          {stakeToast && (
            <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-[#1c1917]/92 border border-[#facc15]/50 text-xs font-semibold text-[#fef08a] whitespace-nowrap shadow-lg">
              {stakeToast}
            </div>
          )}

          {/* Pause Overlay */}
          {snapshot.phase === 'paused' && (
            <div
              className="absolute inset-0 bg-[#0a140c]/72 flex items-center justify-center p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="animate-overlay-pop w-full max-w-[300px] rounded-2xl bg-[#162619] border border-white/15 p-5 text-center shadow-2xl">
                <h2 className="font-display font-extrabold text-2xl text-[#fff8e7]">Paused</h2>
                <p className="mt-1 text-xs text-[#b5cab7]">
                  Lane {snapshot.currentLane} of {snapshot.totalLanes} · {formatMult(snapshot.multiplier)}
                </p>
                <div className="mt-5 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="btn-tactile w-full min-h-[48px] rounded-xl bg-[#22c55e] text-[#052e16] font-display font-extrabold text-base flex items-center justify-center gap-2 hover:bg-[#34d36e]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={handlePlayAgain}
                    className="btn-tactile w-full min-h-[46px] rounded-xl bg-[#243928] border border-white/15 text-[#edf4ed] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#2d4632]"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Restart Round
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Cash Out / Victory / Hit Summary Overlay */}
          {isEndOverlay && snapshot.lastResult && (
            <div
              className="absolute inset-0 bg-[#0a140c]/58 flex items-center justify-center p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="animate-overlay-pop w-full max-w-[320px] rounded-2xl bg-[#162619]/96 border border-white/15 p-5 text-center shadow-2xl">
                {snapshot.lastResult.phase === 'won' && (
                  <>
                    <div className="mx-auto w-12 h-12 rounded-full bg-[#45340b] border border-[#facc15]/60 flex items-center justify-center text-[#fde047] mb-2">
                      <Trophy className="w-6 h-6" />
                    </div>
                    <h2 className="font-display font-extrabold text-2xl text-[#fef08a]">
                      Road Cleared!
                    </h2>
                    <p className="mt-0.5 text-xs text-[#c7dec8]">
                      Full crossing bonus awarded
                    </p>
                  </>
                )}

                {snapshot.lastResult.phase === 'cashed_out' && (
                  <>
                    <div className="mx-auto w-12 h-12 rounded-full bg-[#163f22] border border-[#4ade80]/60 flex items-center justify-center text-[#86efac] mb-2">
                      <Coins className="w-6 h-6" />
                    </div>
                    <h2 className="font-display font-extrabold text-2xl text-[#dcfce7]">
                      Cashed Out!
                    </h2>
                    <p className="mt-0.5 text-xs text-[#c7dec8]">
                      Banked safely at lane {snapshot.lastResult.laneReached}
                    </p>
                  </>
                )}

                {snapshot.lastResult.phase === 'hit' && (
                  <>
                    <div className="mx-auto w-12 h-12 rounded-full bg-[#471616] border border-[#f87171]/60 flex items-center justify-center text-[#fca5a5] mb-2">
                      <X className="w-6 h-6" />
                    </div>
                    <h2 className="font-display font-extrabold text-2xl text-[#fecaca]">
                      Cluck! Hit a Car
                    </h2>
                    <p className="mt-0.5 text-xs text-[#d6b7b7]">
                      Round stake lost — banked balance stays safe
                    </p>
                  </>
                )}

                {/* Result Breakdown */}
                <div className="mt-4 rounded-xl bg-[#0f1b12] border border-white/10 p-3.5 space-y-2 text-sm">
                  <div className="flex items-center justify-between text-[#b5cab7]">
                    <span>Points stake</span>
                    <span className="font-mono-num font-bold text-[#f4f1e8]">
                      {formatCoins(snapshot.lastResult.stake)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#b5cab7]">
                    <span>Lanes crossed</span>
                    <span className="font-mono-num font-bold text-[#f4f1e8]">
                      {snapshot.lastResult.laneReached} / {snapshot.lastResult.totalLanes}
                    </span>
                  </div>
                  {snapshot.lastResult.phase !== 'hit' ? (
                    <>
                      <div className="flex items-center justify-between text-[#b5cab7]">
                        <span>Multiplier</span>
                        <span className="font-mono-num font-bold text-[#fde047]">
                          {formatMult(snapshot.lastResult.multiplier)}
                          {snapshot.lastResult.isNewBest ? ' · Best!' : ''}
                        </span>
                      </div>
                      {snapshot.lastResult.bonusCoins > 0 && (
                        <div className="flex items-center justify-between text-[#b5cab7]">
                          <span>Finish bonus</span>
                          <span className="font-mono-num font-bold text-[#86efac]">
                            +{formatCoins(snapshot.lastResult.bonusCoins)}
                          </span>
                        </div>
                      )}
                      <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                        <span className="font-semibold text-[#edf4ed]">Banked points</span>
                        <span className="font-mono-num font-extrabold text-lg text-[#fde047]">
                          +{formatCoins(snapshot.lastResult.totalCoins)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                      <span className="font-semibold text-[#edf4ed]">Round lost</span>
                      <span className="font-mono-num font-extrabold text-lg text-[#f87171]">
                        -{formatCoins(snapshot.lastResult.stake)}
                      </span>
                    </div>
                  )}
                </div>

                {saved.balance === 0 ? (
                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleFreeRefill}
                      className="btn-tactile w-full min-h-[50px] rounded-xl bg-[#facc15] text-[#1c1917] font-display font-extrabold text-base hover:bg-[#fde047]"
                    >
                      Free Refill (+{FREE_REFILL_AMOUNT} pts)
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handlePlayAgain}
                    className="btn-tactile mt-4 w-full min-h-[50px] rounded-xl bg-[#22c55e] text-[#052e16] font-display font-extrabold text-base flex items-center justify-center gap-2 hover:bg-[#34d36e]"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Play Again
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* BOTTOM CONTROL DECK (Large mobile thumb targets) */}
        <footer className="shrink-0 bg-[#122015] border-t border-white/10 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2.5">
          {/* Difficulty & Stake selectors (editable between rounds) */}
          <div className="flex items-center justify-between gap-2">
            {/* Difficulty segmented selector */}
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d170f] border border-white/10 flex-1 min-w-0"
              role="group"
              aria-label="Difficulty"
            >
              {DIFFICULTY_ORDER.map((id) => {
                const d = DIFFICULTIES[id];
                const selected = saved.difficulty === id;
                const locked = snapshot.phase === 'playing' || snapshot.phase === 'paused';
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={locked}
                    onClick={() => handleDifficultyChange(id)}
                    className={`flex-1 py-1.5 px-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#facc15] ${
                      selected
                        ? 'bg-[#2a432e] text-[#fff8e7] shadow-sm'
                        : 'text-[#8ea590] hover:text-[#dce8dd]'
                    } ${locked && !selected ? 'opacity-45 cursor-not-allowed' : ''}`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stake presets */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#a9bfa9] whitespace-nowrap shrink-0">
              Points stake
            </span>
            <div
              className="flex items-center gap-1.5 flex-1 justify-end"
              role="group"
              aria-label="Points stake"
            >
              {stakeOptionsToRender.map((amt) => {
                const selected = saved.stake === amt;
                const locked = snapshot.phase === 'playing' || snapshot.phase === 'paused';
                const unaffordable = saved.balance < amt && snapshot.phase === 'idle';
                return (
                  <button
                    key={amt}
                    type="button"
                    disabled={locked}
                    onClick={() => handleStakeChange(amt)}
                    className={`min-w-[46px] py-1.5 px-2.5 rounded-lg font-mono-num text-xs font-bold border transition-colors focus-visible:outline-2 focus-visible:outline-[#facc15] ${
                      selected
                        ? 'bg-[#3d2e0d] border-[#facc15] text-[#fef08a]'
                        : unaffordable
                        ? 'bg-[#111d14] border-white/5 text-[#5b715e]'
                        : 'bg-[#1a2c1e] border-white/10 text-[#d3e2d5] hover:bg-[#243b28]'
                    } ${locked ? 'cursor-not-allowed opacity-70' : ''}`}
                  >
                    {amt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Action Buttons: CASH OUT & STEP (or Free Refill at zero) */}
          {saved.balance === 0 && snapshot.phase === 'idle' ? (
            <button
              type="button"
              onClick={handleFreeRefill}
              className="btn-tactile w-full min-h-[56px] rounded-xl bg-[#facc15] border-b-4 border-[#a16207] text-[#1c1917] font-display font-extrabold text-lg flex items-center justify-center gap-2 hover:bg-[#fde047] focus-visible:outline-2 focus-visible:outline-white"
            >
              <Coins className="w-5 h-5" />
              Free Refill (+{FREE_REFILL_AMOUNT} points)
            </button>
          ) : (
            <div className="grid grid-cols-5 gap-2.5">
              {/* Prominent CASH OUT */}
              <button
                type="button"
                disabled={!canCashOut}
                onClick={handleCashOut}
                className={`btn-tactile col-span-2 min-h-[58px] rounded-xl font-display font-extrabold flex flex-col items-center justify-center leading-tight border-b-4 focus-visible:outline-2 focus-visible:outline-white ${
                  canCashOut
                    ? 'bg-[#f59e0b] border-[#b45309] text-[#1c1917] hover:bg-[#fbbf24]'
                    : 'bg-[#1d2e20] border-[#111d14] text-[#6d8670] cursor-not-allowed'
                }`}
              >
                <span className="text-sm tracking-wide">CASH OUT</span>
                <span className="font-mono-num text-xs font-bold opacity-90">
                  {canCashOut ? `+${formatCoins(snapshot.roundCoins)}` : '—'}
                </span>
              </button>

              {/* Huge Primary STEP */}
              <button
                type="button"
                disabled={!canStep}
                onClick={isEndOverlay ? handlePlayAgain : handleStep}
                className={`btn-tactile col-span-3 min-h-[58px] rounded-xl font-display font-extrabold flex flex-col items-center justify-center leading-tight border-b-4 focus-visible:outline-2 focus-visible:outline-white ${
                  canStep || isEndOverlay
                    ? 'bg-[#22c55e] border-[#15803d] text-[#052e16] hover:bg-[#34d36e]'
                    : 'bg-[#1d2e20] border-[#111d14] text-[#6d8670] cursor-not-allowed'
                }`}
              >
                <span className="text-lg tracking-wide flex items-center gap-1">
                  <ArrowUp className="w-5 h-5 stroke-[2.75]" />
                  {isEndOverlay ? 'PLAY AGAIN' : snapshot.phase === 'idle' ? 'START STEP' : 'STEP'}
                </span>
                <span className="font-mono-num text-[11px] font-bold opacity-85">
                  {isEndOverlay
                    ? `Stake ${effectiveStake}`
                    : nextLaneIndex > diffConfig.lanes
                    ? `Finish ${formatMult(nextMult)}`
                    : `Next ${formatMult(nextMult)} · ${formatCoins(effectiveStake * nextMult)}`}
                </span>
              </button>
            </div>
          )}
        </footer>

        {/* DAILY BONUS MODAL */}
        {showDaily && (
          <div
            className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
            onClick={() => setShowDaily(false)}
          >
            <div
              className="animate-overlay-pop w-full max-w-[330px] rounded-2xl bg-[#162619] border border-white/15 p-5 text-center shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display font-extrabold text-xl text-[#fff8e7]">Daily Bonus</h2>
                <button
                  type="button"
                  onClick={() => setShowDaily(false)}
                  aria-label="Close daily bonus"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#b7c7b9] hover:text-white hover:bg-[#233a27]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mx-auto w-14 h-14 rounded-full bg-[#3d2e0d] border border-[#facc15]/60 flex items-center justify-center text-[#fde047] my-2">
                <Gift className="w-7 h-7" />
              </div>

              {dailyAvailable ? (
                <>
                  <p className="font-mono-num font-extrabold text-3xl text-[#fde047] mt-2">
                    +{DAILY_BONUS_AMOUNT} pts
                  </p>
                  <p className="text-xs text-[#b5cab7] mt-1">
                    Available once per calendar day. Points only — no real money.
                  </p>
                  <button
                    type="button"
                    onClick={handleClaimDaily}
                    className="btn-tactile mt-4 w-full min-h-[48px] rounded-xl bg-[#facc15] text-[#1c1917] font-display font-extrabold text-base hover:bg-[#fde047]"
                  >
                    Claim Daily Bonus
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-bold text-[#86efac] mt-2">
                    {dailyNotice || 'Already claimed today'}
                  </p>
                  <p className="text-xs text-[#a9bfa9] mt-2">Next bonus available in</p>
                  <p className="font-mono-num font-extrabold text-2xl text-[#fff8e7] mt-1">
                    {formatCountdown(countdownMs)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowDaily(false)}
                    className="btn-tactile mt-4 w-full min-h-[44px] rounded-xl bg-[#243928] text-[#edf4ed] font-bold text-sm hover:bg-[#2d4632]"
                  >
                    Done
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* HOW TO PLAY MODAL */}
        {showHelp && (
          <div
            className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
            onClick={() => setShowHelp(false)}
          >
            <div
              className="animate-overlay-pop w-full max-w-[360px] rounded-2xl bg-[#162619] border border-white/15 p-5 shadow-2xl max-h-[88dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display font-extrabold text-xl text-[#fff8e7]">How to Play</h2>
                <button
                  type="button"
                  onClick={() => setShowHelp(false)}
                  aria-label="Close instructions"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#b7c7b9] hover:text-white hover:bg-[#233a27]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-sm text-[#d4e3d6] leading-relaxed">
                <p>
                  Guide the chicken across busy traffic lanes one hop at a time. Each safe lane increases your round multiplier and grows your round points.
                </p>
                <div className="rounded-xl bg-[#0f1b12] border border-white/10 p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#9cb59f]">Step forward</span>
                    <span className="font-mono-num text-[#fef08a]">STEP / Tap road / Space / ↑</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#9cb59f]">Bank round points</span>
                    <span className="font-mono-num text-[#fef08a]">CASH OUT / C</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#9cb59f]">Pause / Sound</span>
                    <span className="font-mono-num text-[#fef08a]">P or Esc / M</span>
                  </div>
                </div>
                <p className="text-xs text-[#b5cab7]">
                  Cash out anytime after lane 1 to lock your points into your banked balance. If a car hits the chicken, you only lose the current round stake — never your banked points. Reach the far grass for a big finish bonus!
                </p>
                <p className="text-xs text-[#b5cab7]">
                  Progress, best multiplier, wins/losses, and daily bonus status are saved offline on this device. At 0 points, a free refill (+{FREE_REFILL_AMOUNT}) is always available.
                </p>
                <div className="rounded-xl bg-[#272010] border border-[#f59e0b]/40 p-3 text-xs text-[#fde68a]">
                  <strong>Play for fun only.</strong> Chicken Cross uses virtual points only — no real money, gambling, betting, deposits, or prizes of any kind.
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="btn-tactile mt-4 w-full min-h-[46px] rounded-xl bg-[#22c55e] text-[#052e16] font-display font-extrabold text-sm hover:bg-[#34d36e]"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
