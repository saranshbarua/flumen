import { NativeBridge } from './nativeBridge';

export type SoundCue =
  | 'start'
  | 'play'
  | 'pause'
  | 'complete'
  | 'wake'
  | 'skip-next'
  | 'streak'
  | 'check'
  | 'checkpoint'
  | 'error';

export interface SoundConfig {
  soundEnabled: boolean;
  soundVolume: number;
}

export const FOCUS_START_VOLUME_MULTIPLIER = 0.85;
export const BREAK_START_VOLUME_MULTIPLIER = 0.75;

export const SOUND_CUE_MULTIPLIERS: Record<SoundCue, number> = {
  start: FOCUS_START_VOLUME_MULTIPLIER,
  play: 0.7,
  pause: 0.55,
  complete: 1.0,
  wake: 0.9,
  'skip-next': 0.55,
  streak: 1.0,
  check: 0.65,
  checkpoint: 0.7,
  error: 0.7,
};

let popoverVisible = true;

export const setPopoverVisible = (visible: boolean): void => {
  popoverVisible = visible;
};

export const isPopoverVisible = (): boolean => popoverVisible;

export const clampVolume = (value: number): number => {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
};

export const computeCueVolume = (
  userVolume: number,
  cue: SoundCue,
  multiplierOverride?: number
): number => {
  const multiplier = multiplierOverride ?? SOUND_CUE_MULTIPLIERS[cue];
  const raw = clampVolume(userVolume) * clampVolume(multiplier);
  return Math.round(raw * 1000) / 1000;
};

/**
 * Plays a bundled Zen cue via the native Swift SoundPlayer when sound is enabled.
 * Returns true if the cue was dispatched to native playback.
 */
export const playSound = (
  cue: SoundCue,
  config: SoundConfig,
  multiplierOverride?: number
): boolean => {
  if (!config.soundEnabled) return false;
  const volume = computeCueVolume(config.soundVolume, cue, multiplierOverride);
  if (volume <= 0) return false;
  NativeBridge.playSound(cue, volume);
  return true;
};
