import { TestBed } from '@angular/core/testing';
import { ANSWER_SOUNDS, AUDIO_CONTEXT_FACTORY, SoundEffects, isAnswerSound } from './sound-effects';

describe('SoundEffects', () => {
  interface Played {
    wave: string;
    frequency: number;
    glideTo?: number;
  }

  // A minimal Web Audio stand-in recording the notes played.
  function fakeContext() {
    const played: Played[] = [];
    const gains: number[] = [];
    const context = {
      currentTime: 10,
      destination: {},
      createOscillator: vi.fn(() => {
        const note: Played = { wave: '', frequency: 0 };
        const oscillator = {
          set type(wave: string) {
            note.wave = wave;
          },
          frequency: {
            setValueAtTime: vi.fn((value: number) => (note.frequency = value)),
            exponentialRampToValueAtTime: vi.fn((value: number) => (note.glideTo = value)),
          },
          connect: vi.fn((node: unknown) => node),
          start: vi.fn(() => played.push(note)),
          stop: vi.fn(),
        };
        return oscillator;
      }),
      createGain: vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn((value: number) => value > 0 && gains.push(value)),
        },
        connect: vi.fn((node: unknown) => node),
      })),
    };
    return { context, played, gains };
  }

  let factory: ReturnType<typeof vi.fn<() => AudioContext | null>>;
  let fake: ReturnType<typeof fakeContext>;

  function setUp(): SoundEffects {
    fake = fakeContext();
    factory = vi.fn(() => fake.context as unknown as AudioContext);
    TestBed.configureTestingModule({
      providers: [{ provide: AUDIO_CONTEXT_FACTORY, useValue: factory }],
    });
    return TestBed.inject(SoundEffects);
  }

  const frequencies = () => fake.played.map((note) => note.frequency);

  beforeEach(() => localStorage.clear());

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('should use the chime by default and create no audio before the first sound', () => {
    const sounds = setUp();

    expect(sounds.sound()).toBe('chime');
    expect(sounds.enabled()).toBe(true);
    expect(factory).not.toHaveBeenCalled();
  });

  it('should play two rising notes for a known card and one low note otherwise', () => {
    const sounds = setUp();

    sounds.play('knew');
    sounds.play('again');

    expect(frequencies()).toEqual([660, 880, 220]);
    expect(fake.played.every((note) => note.wave === 'sine')).toBe(true);
    // One audio context, reused.
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['marimba', 'triangle', [523, 659, 784], [330, 262]],
    ['arcade', 'square', [988, 1319], [196, 147]],
    ['bubble', 'sine', [400, 500], [520]],
  ] as const)('should play the %s set once picked', (sound, wave, knew, again) => {
    const sounds = setUp();

    sounds.setSound(sound);
    sounds.play('knew');
    expect(frequencies()).toEqual(knew);
    fake.played.length = 0;
    sounds.play('again');

    expect(frequencies()).toEqual(again);
    expect(fake.played.every((note) => note.wave === wave)).toBe(true);
  });

  it('should rise for a known card and fall for a card to review, in every set', () => {
    const sounds = setUp();

    for (const sound of ANSWER_SOUNDS.filter((candidate) => candidate !== 'off')) {
      fake.played.length = 0;
      sounds.play('knew', sound);
      const knew = fake.played.map((note) => note.glideTo ?? note.frequency);
      fake.played.length = 0;
      sounds.play('again', sound);
      const again = fake.played.map((note) => note.glideTo ?? note.frequency);

      expect(Math.max(...knew), sound).toBeGreaterThan(Math.max(...again));
      expect(knew.at(-1)!, sound).toBeGreaterThanOrEqual(knew[0]);
    }
  });

  it('should slide the bubbles from one pitch to another', () => {
    const sounds = setUp();

    sounds.play('again', 'bubble');

    expect(fake.played).toEqual([{ wave: 'sine', frequency: 520, glideTo: 180 }]);
  });

  it('should keep the square waves of the arcade set quieter than the others', () => {
    const sounds = setUp();

    sounds.play('knew', 'arcade');
    const arcade = Math.max(...fake.gains);
    fake.gains.length = 0;
    sounds.play('knew', 'chime');

    expect(arcade).toBeLessThan(Math.max(...fake.gains));
  });

  it('should play another set for a preview without changing the one picked', () => {
    const sounds = setUp();

    sounds.play('knew', 'arcade');

    expect(frequencies()).toEqual([988, 1319]);
    expect(sounds.sound()).toBe('chime');
    expect(localStorage.getItem('erudi.answer-sound')).toBeNull();
  });

  it('should stay silent once turned off, and remember the choice on this device', () => {
    const sounds = setUp();

    sounds.setSound('off');
    sounds.play('knew');

    expect(sounds.enabled()).toBe(false);
    expect(factory).not.toHaveBeenCalled();
    expect(localStorage.getItem('erudi.answer-sound')).toBe('off');
  });

  it('should read the set saved on this device', () => {
    localStorage.setItem('erudi.answer-sound', 'marimba');

    expect(setUp().sound()).toBe('marimba');
  });

  it('should fall back on the chime when the saved value is unknown', () => {
    localStorage.setItem('erudi.answer-sound', 'trumpet');

    expect(setUp().sound()).toBe('chime');
  });

  it('should keep sounds off for those who turned them off with the old switch', () => {
    localStorage.setItem('erudi.sounds-off', 'true');
    const sounds = setUp();
    expect(sounds.sound()).toBe('off');

    sounds.setSound('bubble');

    expect(localStorage.getItem('erudi.answer-sound')).toBe('bubble');
    expect(localStorage.getItem('erudi.sounds-off')).toBeNull();
  });

  it('should do nothing where Web Audio is missing', () => {
    const sounds = setUp();
    factory.mockReturnValue(null);

    expect(() => sounds.play('knew')).not.toThrow();
  });

  it('should keep going when the audio fails or storage is blocked', () => {
    const sounds = setUp();
    factory.mockImplementation(() => {
      throw new DOMException('Not allowed', 'NotAllowedError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(() => sounds.play('knew')).not.toThrow();
    expect(() => sounds.setSound('off')).not.toThrow();
    expect(sounds.sound()).toBe('off');
  });

  it('should fall back on the chime when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(setUp().sound()).toBe('chime');
  });
});

describe('isAnswerSound', () => {
  it('should accept the sets and silence only', () => {
    for (const sound of ANSWER_SOUNDS) {
      expect(isAnswerSound(sound)).toBe(true);
    }
    expect(isAnswerSound('trumpet')).toBe(false);
    expect(isAnswerSound(null)).toBe(false);
  });
});
