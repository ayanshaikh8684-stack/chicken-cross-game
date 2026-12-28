import { DIFFICULTIES, STARTING_BALANCE } from './config';
import { DifficultyId, SavedState } from './types';

const STORAGE_KEY = 'chicken_cross_save_v1';

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMsUntilNextLocalMidnight(now = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next.getTime() - now.getTime());
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function isDailyBonusAvailable(lastClaimDate: string | null): boolean {
  if (!lastClaimDate) return true;
  return lastClaimDate !== getLocalDateKey();
}

export function getDefaultSave(): SavedState {
  return {
    balance: STARTING_BALANCE,
    bestMultiplier: 1.0,
    wins: 0,
    losses: 0,
    difficulty: 'medium',
    stake: 25,
    muted: false,
    dailyBonusLastClaimDate: null,
    totalEarned: 0,
  };
}

export function loadSavedState(): SavedState {
  const defaults = getDefaultSave();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SavedState>;
    const difficulty: DifficultyId =
      parsed.difficulty && parsed.difficulty in DIFFICULTIES ? parsed.difficulty : defaults.difficulty;

    return {
      balance:
        typeof parsed.balance === 'number' && Number.isFinite(parsed.balance) && parsed.balance >= 0
          ? Math.floor(parsed.balance)
          : defaults.balance,
      bestMultiplier:
        typeof parsed.bestMultiplier === 'number' && Number.isFinite(parsed.bestMultiplier) && parsed.bestMultiplier >= 1
          ? parsed.bestMultiplier
          : defaults.bestMultiplier,
      wins:
        typeof parsed.wins === 'number' && Number.isFinite(parsed.wins) && parsed.wins >= 0
          ? Math.floor(parsed.wins)
          : 0,
      losses:
        typeof parsed.losses === 'number' && Number.isFinite(parsed.losses) && parsed.losses >= 0
          ? Math.floor(parsed.losses)
          : 0,
      difficulty,
      stake:
        typeof parsed.stake === 'number' && [10, 25, 50, 100].includes(parsed.stake)
          ? parsed.stake
          : defaults.stake,
      muted: Boolean(parsed.muted),
      dailyBonusLastClaimDate:
        typeof parsed.dailyBonusLastClaimDate === 'string' ? parsed.dailyBonusLastClaimDate : null,
      totalEarned:
        typeof parsed.totalEarned === 'number' && Number.isFinite(parsed.totalEarned) && parsed.totalEarned >= 0
          ? Math.floor(parsed.totalEarned)
          : 0,
    };
  } catch {
    return defaults;
  }
}

export function saveState(state: SavedState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or private mode failures gracefully
  }
}
