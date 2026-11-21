import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';

const STORAGE_KEY = 'erudi.answer-sound';
/** Where the old on/off switch kept "off": still read, so nobody hears sounds they turned off. */
const LEGACY_OFF_KEY = 'erudi.sounds-off';

/** Builds the audio context lazily; tests swap it for a fake. `null` where Web Audio is missing. */
export const AUDIO_CONTEXT_FACTORY = new InjectionToken<() => AudioContext | null>(
  'AUDIO_CONTEXT_FACTORY',
  {
    providedIn: 'root',
    factory: () => () => (typeof AudioContext === 'undefined' ? null : new AudioContext()),
  },
);

/** The sound sets a learner can pick in Settings, the first being the default. */
export const ANSWER_SOUNDS = ['chime', 'marimba', 'arcade', 'bubble', 'off'] as const;
export type AnswerSound = (typeof ANSWER_SOUNDS)[number];
export type AnswerResult = 'knew' | 'again';

interface Note {
  frequency: number;
  /** Slides to this frequency over the note, for the bubbles. */
  glideTo?: number;
  /** Seconds after the answer. */
  start: number;
  length: number;
}

interface SoundSet {
  wave: OscillatorType;
  /** Square waves sound much louder than sine waves at the same gain. */
  volume: number;
  knew: Note[];
  again: Note[];
}

// Each set: a bright, rising figure for a known card and a low, falling one for a card to
// review again, so the two never sound alike whichever set is picked.
const SOUND_SETS: Record<Exclude<AnswerSound, 'off'>, SoundSet> = {
  chime: {
    wave: 'sine',
    volume: 0.12,
    knew: [
      { frequency: 660, start: 0, length: 0.16 },
      { frequency: 880, start: 0.09, length: 0.16 },
    ],
    again: [{ frequency: 220, start: 0, length: 0.16 }],
  },
  marimba: {
    wave: 'triangle',
    volume: 0.18,
    knew: [
      { frequency: 523, start: 0, length: 0.18 },
      { frequency: 659, start: 0.08, length: 0.18 },
      { frequency: 784, start: 0.16, length: 0.26 },
    ],
    again: [
      { frequency: 330, start: 0, length: 0.18 },
      { frequency: 262, start: 0.1, length: 0.26 },
    ],
  },
  arcade: {
    wave: 'square',
    volume: 0.045,
    knew: [
      { frequency: 988, start: 0, length: 0.08 },
      { frequency: 1319, start: 0.08, length: 0.2 },
    ],
    again: [
      { frequency: 196, start: 0, length: 0.1 },
      { frequency: 147, start: 0.1, length: 0.22 },
    ],
  },
  bubble: {
    wave: 'sine',
    volume: 0.14,
    knew: [
      { frequency: 400, glideTo: 1100, start: 0, length: 0.1 },
      { frequency: 500, glideTo: 1400, start: 0.1, length: 0.12 },
    ],
    again: [{ frequency: 520, glideTo: 180, start: 0, length: 0.24 }],
  },
};

/**
 * The study screen's answer sounds, synthesized in the browser (no audio file, nothing from
 * another origin). The chime by default; the set picked in Settings is a per-device
 * preference, like the intro.
 */
@Injectable({ providedIn: 'root' })
export class SoundEffects {
  private readonly createContext = inject(AUDIO_CONTEXT_FACTORY);
  private context: AudioContext | null | undefined;

  private readonly soundState = signal(readSound());
  readonly sound = this.soundState.asReadonly();
  readonly enabled = computed(() => this.sound() !== 'off');

  setSound(sound: AnswerSound): void {
    this.soundState.set(sound);
    try {
      localStorage.setItem(STORAGE_KEY, sound);
      localStorage.removeItem(LEGACY_OFF_KEY);
    } catch {
      // Not remembered on this device: only this visit follows the choice.
    }
  }

  /** Plays the picked set's sound for an answer; `sound` plays another set, for a preview. */
  play(result: AnswerResult, sound: AnswerSound = this.sound()): void {
    if (sound === 'off') {
      return;
    }

    try {
      // Created on the first answer, a click: browsers only start audio after a user gesture.
      this.context ??= this.createContext();
      const context = this.context;
      if (context === null) {
        return;
      }

      const set = SOUND_SETS[sound];
      for (const note of set[result]) {
        const at = context.currentTime + note.start;
        const end = at + note.length;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = set.wave;
        oscillator.frequency.setValueAtTime(note.frequency, at);
        if (note.glideTo !== undefined) {
          oscillator.frequency.exponentialRampToValueAtTime(note.glideTo, end);
        }
        // A quick fade in and out, so the note does not click.
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(set.volume, at + 0.015);
        gain.gain.linearRampToValueAtTime(0, end);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(at);
        oscillator.stop(end);
      }
    } catch {
      // A sound is a bonus: studying goes on without it.
    }
  }
}

function readSound(): AnswerSound {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isAnswerSound(saved)) {
      return saved;
    }
    return localStorage.getItem(LEGACY_OFF_KEY) === 'true' ? 'off' : ANSWER_SOUNDS[0];
  } catch {
    return ANSWER_SOUNDS[0];
  }
}

export function isAnswerSound(value: unknown): value is AnswerSound {
  return ANSWER_SOUNDS.some((sound) => sound === value);
}
