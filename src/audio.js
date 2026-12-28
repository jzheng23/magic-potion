/**
 * The game's small sound palette.
 *
 * Source: IENBA, "Pour Water Into Glass" (Freesound sound 703252), released
 * under CC0 1.0. The self-hosted clip is only the first take: 0-1.02 s,
 * trimmed, with a short fade-in and a 120 ms fade-out, lowered 2 dB, and saved
 * as a small MP3. Every pour uses this same recording.
 *
 * The completion chime and the soft vanish breath are original sounds shaped
 * locally with Web Audio; they use no samples and make no network requests.
 *
 * Audio starts on a user gesture: the AudioContext is created up front so the
 * short local sample can be decoded before the first pour, then resumed when
 * the player taps or clicks.
 */
const SAMPLE_URL = new URL('../assets/audio/pour-water.mp3', import.meta.url).href;
const COMPLETION_NOTES = Object.freeze([
  { frequency: 523.25, delay: 0, duration: 0.86, gain: 0.115 },
  { frequency: 659.25, delay: 0.085, duration: 0.91, gain: 0.1 },
  { frequency: 783.99, delay: 0.17, duration: 0.96, gain: 0.09 },
  { frequency: 1046.5, delay: 0.255, duration: 1.02, gain: 0.055 },
]);
const VANISH_TONE = Object.freeze({
  startFrequency: 659.25,
  endFrequency: 329.63,
  delay: 0.055,
  duration: 0.4,
  gain: 0.072,
});
const VANISH_BREATH_SECONDS = 0.38;

export class SoundKit {
  constructor(sourceUrl = SAMPLE_URL) {
    this.AudioContextClass =
      typeof window !== 'undefined'
        ? window.AudioContext || window.webkitAudioContext
        : null;
    this.sourceUrl = sourceUrl;
    this.context = null;
    this.master = null;
    this.buffer = null;
    this.audio = null;
    this.currentSource = null;
    this.effectVoices = new Set();
    this.loading = null;
    this.enabled = true;

    if (this.AudioContextClass) {
      try {
        this.context = new this.AudioContextClass();
        this.master = this.context.createGain();
        this.master.gain.value = 1;
        this.master.connect(this.context.destination);
        this.loading = this.loadSample();
      } catch {
        this.context = null;
        this.master = null;
        this.AudioContextClass = null;
      }
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      if (this.currentSource) {
        try {
          this.currentSource.stop();
        } catch {
          // Already finished.
        }
        this.currentSource = null;
      }
      this.stopEffects();
      if (this.audio) {
        this.audio.pause();
        this.audio.currentTime = 0;
      }
    }
  }

  /** Stop any chime or vanish sound that is still ringing. */
  stopEffects() {
    const voices = [...this.effectVoices];
    this.effectVoices.clear();
    for (const voice of voices) {
      try {
        voice.stop();
      } catch {
        // The voice had already finished.
      }
    }
  }

  trackEffect(voice) {
    this.effectVoices.add(voice);
    voice.onended = () => {
      this.effectVoices.delete(voice);
    };
  }

  resumeContext() {
    if (!this.context) return null;
    if (this.context.state === 'suspended') {
      this.context.resume().catch(() => {});
    }
    return this.context;
  }

  async loadSample() {
    try {
      const response = await fetch(this.sourceUrl);
      if (!response.ok) {
        throw new Error(`Pour recording request failed: ${response.status}`);
      }
      const bytes = await response.arrayBuffer();
      this.buffer = await this.context.decodeAudioData(bytes);
    } catch {
      this.buffer = null;
    }
  }

  /**
   * Play the single pour recording, optionally after a short delay so it lines
   * up with the tilted bottle. A new pour stops any previous one first.
   */
  playPour(delaySeconds = 0) {
    if (!this.enabled) return false;
    const delay = Number.isFinite(delaySeconds) ? Math.max(0, delaySeconds) : 0;

    if (this.context && this.buffer) {
      try {
        const context = this.resumeContext();

        if (this.currentSource) {
          try {
            this.currentSource.stop();
          } catch {
            // The previous source already finished.
          }
          this.currentSource = null;
        }

        const source = context.createBufferSource();
        source.buffer = this.buffer;
        source.connect(this.master);
        source.onended = () => {
          if (this.currentSource === source) this.currentSource = null;
        };
        this.currentSource = source;
        source.start(context.currentTime + delay);
        return true;
      } catch {
        // Fall through to the simple audio element.
      }
    }

    return this.playFallback();
  }

  /**
   * A soft, rising four-note chime for a bottle that has become complete:
   * C5, E5, G5 and a quieter C6. Each note decays like a small glass bell.
   */
  playCompletionChime() {
    if (!this.enabled) return false;
    const context = this.resumeContext();
    if (!context || !this.master) return false;

    try {
      const now = context.currentTime + 0.015;
      for (const note of COMPLETION_NOTES) {
        const start = now + note.delay;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(note.frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(note.gain, start + 0.022);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
        oscillator.connect(gain);
        gain.connect(this.master);
        oscillator.start(start);
        oscillator.stop(start + note.duration + 0.05);
        this.trackEffect(oscillator);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * A quiet downward breath for the bottle fading away: a softened sine fall
   * beneath a short band-passed air sweep. Deliberately different from the
   * rising completion chime.
   */
  playVanish() {
    if (!this.enabled) return false;
    const context = this.resumeContext();
    if (!context || !this.master) return false;

    try {
      const now = context.currentTime + 0.015;

      const toneStart = now + VANISH_TONE.delay;
      const toneEnd = toneStart + VANISH_TONE.duration;
      const oscillator = context.createOscillator();
      const toneGain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(
        VANISH_TONE.startFrequency,
        toneStart,
      );
      oscillator.frequency.exponentialRampToValueAtTime(
        VANISH_TONE.endFrequency,
        toneEnd,
      );
      toneGain.gain.setValueAtTime(0.0001, toneStart);
      toneGain.gain.exponentialRampToValueAtTime(
        VANISH_TONE.gain,
        toneStart + 0.035,
      );
      toneGain.gain.exponentialRampToValueAtTime(0.0001, toneEnd);
      oscillator.connect(toneGain);
      toneGain.connect(this.master);
      oscillator.start(toneStart);
      oscillator.stop(toneEnd + 0.05);
      this.trackEffect(oscillator);

      const sampleRate = context.sampleRate;
      const frameCount = Math.max(
        1,
        Math.floor(sampleRate * VANISH_BREATH_SECONDS),
      );
      const noiseBuffer = context.createBuffer(1, frameCount, sampleRate);
      const samples = noiseBuffer.getChannelData(0);
      for (let frame = 0; frame < frameCount; frame += 1) {
        const progress = frame / frameCount;
        samples[frame] = (Math.random() * 2 - 1) * (1 - progress * 0.7);
      }

      const breath = context.createBufferSource();
      breath.buffer = noiseBuffer;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(0.85, now);
      filter.frequency.setValueAtTime(1150, now);
      filter.frequency.exponentialRampToValueAtTime(
        390,
        now + VANISH_BREATH_SECONDS,
      );
      const breathGain = context.createGain();
      breathGain.gain.setValueAtTime(0.0001, now);
      breathGain.gain.exponentialRampToValueAtTime(0.075, now + 0.055);
      breathGain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + VANISH_BREATH_SECONDS,
      );
      breath.connect(filter);
      filter.connect(breathGain);
      breathGain.connect(this.master);
      breath.start(now);
      breath.stop(now + VANISH_BREATH_SECONDS + 0.03);
      this.trackEffect(breath);

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Used if Web Audio or the preloaded buffer is unavailable. Calling play()
   * here still happens inside the player's own click/tap event.
   */
  playFallback() {
    if (typeof Audio === 'undefined') return false;
    try {
      if (!this.audio) {
        this.audio = new Audio(this.sourceUrl);
        this.audio.preload = 'auto';
      }
      this.audio.currentTime = 0;
      const result = this.audio.play();
      if (result && typeof result.catch === 'function') result.catch(() => {});
      return true;
    } catch {
      return false;
    }
  }
}
