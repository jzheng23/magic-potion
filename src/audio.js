/**
 * A tiny, original Web Audio sound kit. Every sound is synthesized locally, so
 * there are no audio files, samples, or network requests.
 *
 * Browsers only allow audio after a user gesture, so the AudioContext is
 * created lazily on the first pour and resumed there if needed.
 */
const MASTER_LEVEL = 0.95;

export class SoundKit {
  constructor(random = Math.random) {
    this.AudioContextClass =
      typeof window !== 'undefined'
        ? window.AudioContext || window.webkitAudioContext
        : null;
    this.random = typeof random === 'function' ? random : Math.random;
    this.context = null;
    this.master = null;
    this.noiseBuffer = null;
  }

  /**
   * Play a soft, water-like pour. Returns false when Web Audio is unavailable.
   */
  playPour(count = 1, delaySeconds = 0) {
    if (!this.AudioContextClass) return false;

    try {
      const context = this.ensureContext();
      if (context.state === 'suspended') {
        context.resume().catch(() => {});
      }
      const delay = Number.isFinite(delaySeconds)
        ? Math.max(0, delaySeconds)
        : 0;
      this.schedulePour(context, count, delay);
      return true;
    } catch {
      return false;
    }
  }

  ensureContext() {
    if (!this.context) {
      this.context = new this.AudioContextClass();
      this.master = this.context.createGain();
      this.master.gain.value = MASTER_LEVEL;
      this.master.connect(this.context.destination);
    }
    return this.context;
  }

  getNoiseBuffer(context) {
    if (
      this.noiseBuffer &&
      this.noiseBuffer.sampleRate === context.sampleRate
    ) {
      return this.noiseBuffer;
    }

    const length = Math.floor(context.sampleRate * 0.7);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let smoothed = 0;
    for (let index = 0; index < length; index += 1) {
      const white = this.random() * 2 - 1;
      smoothed = (smoothed + 0.08 * white) / 1.08;
      data[index] = smoothed * 3.2;
    }

    this.noiseBuffer = buffer;
    return buffer;
  }

  schedulePour(context, count, delaySeconds = 0) {
    const now = context.currentTime + 0.012 + delaySeconds;
    const drops = Math.max(1, Math.min(3, Number.isFinite(count) ? count : 1));
    const duration = 0.4 + drops * 0.045;

    // A filtered, slowly darkening bed of noise gives the pour its watery hush.
    const noise = context.createBufferSource();
    noise.buffer = this.getNoiseBuffer(context);

    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.85;
    filter.frequency.setValueAtTime(720, now);
    filter.frequency.exponentialRampToValueAtTime(360, now + duration);

    const streamGain = context.createGain();
    streamGain.gain.setValueAtTime(0.0001, now);
    streamGain.gain.linearRampToValueAtTime(0.3, now + 0.055);
    streamGain.gain.setValueAtTime(0.2, now + duration * 0.62);
    streamGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(streamGain);
    streamGain.connect(this.master);
    noise.start(now);
    noise.stop(now + duration + 0.04);

    // A few softly falling sine "glugs" give the liquid some body.
    const glugCount = 2 + Math.min(2, drops);
    const baseFrequencies = [340, 286, 372, 310];
    for (let index = 0; index < glugCount; index += 1) {
      const start =
        now +
        0.035 +
        index * ((duration * 0.66) / glugCount) +
        this.random() * 0.018;
      const end = start + 0.085 + this.random() * 0.02;
      const base = baseFrequencies[index % baseFrequencies.length];

      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(base, start);
      oscillator.frequency.exponentialRampToValueAtTime(base * 0.62, end);

      const glugGain = context.createGain();
      glugGain.gain.setValueAtTime(0.0001, start);
      glugGain.gain.linearRampToValueAtTime(0.12, start + 0.014);
      glugGain.gain.exponentialRampToValueAtTime(0.0001, end);

      oscillator.connect(glugGain);
      glugGain.connect(this.master);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    }
  }
}
