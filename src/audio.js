/**
 * A tiny, original Web Audio sound kit. Every sound is synthesized locally, so
 * there are no audio files, samples, or network requests.
 *
 * Browsers only allow audio after a user gesture, so the AudioContext is
 * created lazily on the first pour and resumed there if needed.
 */
const MASTER_LEVEL = 0.34;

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
    this.gurgleBuffer = null;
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

    const length = Math.ceil(context.sampleRate * 1.5);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let low = 0;
    let mid = 0;
    let high = 0;
    for (let index = 0; index < length; index += 1) {
      const white = this.random() * 2 - 1;
      // A pink-ish noise bed: bright enough to sound like moving water.
      low = 0.99765 * low + white * 0.099046;
      mid = 0.963 * mid + white * 0.2965164;
      high = 0.57 * high + white * 1.0526913;
      data[index] = (low + mid + high + white * 0.1848) * 0.55;
    }

    this.noiseBuffer = buffer;
    return buffer;
  }

  getGurgleBuffer(context) {
    if (
      this.gurgleBuffer &&
      this.gurgleBuffer.sampleRate === context.sampleRate
    ) {
      return this.gurgleBuffer;
    }

    // Smooth random steps at about 26 Hz give the stream an irregular,
    // bubbling pulse instead of a static white-noise hiss.
    const length = Math.ceil(context.sampleRate * 1.4);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    const blockSize = Math.max(1, Math.round(context.sampleRate / 26));
    let lastBlock = -1;
    let from = 0.35;
    let to = 0.85;
    for (let index = 0; index < length; index += 1) {
      const block = Math.floor(index / blockSize);
      if (block !== lastBlock) {
        lastBlock = block;
        from = to;
        to = 0.25 + this.random() * 0.75;
      }
      const phase = (index % blockSize) / blockSize;
      const smooth = phase * phase * (3 - 2 * phase);
      data[index] = from + (to - from) * smooth;
    }

    this.gurgleBuffer = buffer;
    return buffer;
  }

  schedulePour(context, count, delaySeconds = 0) {
    const now = context.currentTime + 0.012 + delaySeconds;
    const drops = Math.max(1, Math.min(3, Number.isFinite(count) ? count : 1));
    const duration = 0.33 + drops * 0.025;

    // 1. A pink-noise stream, band-shaped for water and gently peaking like
    //    liquid landing in a glass bottle. A random sub-audio signal pushes
    //    its gain up and down so the flow gurgles instead of hissing flatly.
    const noise = context.createBufferSource();
    noise.buffer = this.getNoiseBuffer(context);
    noise.loop = true;

    const highpass = context.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 240;
    highpass.Q.value = 0.7;

    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 5200;
    lowpass.Q.value = 0.6;

    const presence = context.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 1350;
    presence.Q.value = 0.9;
    presence.gain.value = 4;

    const textureGain = context.createGain();
    textureGain.gain.value = 0.2;

    const gurgle = context.createBufferSource();
    gurgle.buffer = this.getGurgleBuffer(context);
    gurgle.loop = true;
    const gurgleDepth = context.createGain();
    gurgleDepth.gain.value = 0.19;
    gurgle.connect(gurgleDepth);
    gurgleDepth.connect(textureGain.gain);

    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.linearRampToValueAtTime(1, now + 0.03);
    envelope.gain.setValueAtTime(1, now + duration * 0.68);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(presence);
    presence.connect(textureGain);
    textureGain.connect(envelope);
    envelope.connect(this.master);
    noise.start(now, this.random() * 0.9);
    noise.stop(now + duration + 0.03);
    gurgle.start(now, this.random() * 0.5);
    gurgle.stop(now + duration + 0.03);

    // 2. A tiny splash as the stream first lands in the destination bottle.
    const splash = context.createBufferSource();
    splash.buffer = this.getNoiseBuffer(context);
    const splashFilter = context.createBiquadFilter();
    splashFilter.type = 'bandpass';
    splashFilter.frequency.value = 2400;
    splashFilter.Q.value = 0.7;
    const splashGain = context.createGain();
    splashGain.gain.setValueAtTime(0.0001, now);
    splashGain.gain.linearRampToValueAtTime(0.06, now + 0.008);
    splashGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    splash.connect(splashFilter);
    splashFilter.connect(splashGain);
    splashGain.connect(this.master);
    splash.start(now, this.random() * 0.9);
    splash.stop(now + 0.09);

    // 3. A cloud of short, rising bubbles. Real pouring water is full of
    //    small bubble resonances; scattering 23-33 of them through the noise
    //    is what gives this its watery, rippling texture.
    const bubbleBus = context.createGain();
    bubbleBus.gain.value = 1;
    bubbleBus.connect(this.master);
    const bubbleCount = 18 + drops * 5;
    for (let index = 0; index < bubbleCount; index += 1) {
      const progress = (index + 0.15 + this.random() * 0.7) / bubbleCount;
      const start = now + 0.012 + progress * duration * 0.85;
      const frequency = 620 + this.random() * 1450;
      const glide = 1.18 + this.random() * 0.5;
      const length = 0.026 + this.random() * 0.034;
      const level = 0.008 + this.random() * 0.014;
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(
        frequency * glide,
        start + length,
      );

      const bubbleGain = context.createGain();
      bubbleGain.gain.setValueAtTime(0.0001, start);
      bubbleGain.gain.linearRampToValueAtTime(level, start + 0.003);
      bubbleGain.gain.exponentialRampToValueAtTime(0.0001, start + length);

      oscillator.connect(bubbleGain);
      bubbleGain.connect(bubbleBus);
      oscillator.start(start);
      oscillator.stop(start + length + 0.02);
    }
  }
}
