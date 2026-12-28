/**
 * One bundled pour recording, played through Web Audio.
 *
 * Source: IENBA, "Pour Water Into Glass" (Freesound sound 703252), released
 * under CC0 1.0. The self-hosted clip is only the first take: 0-1.02 s,
 * trimmed, with a short fade-in and a 120 ms fade-out, lowered 2 dB, and saved
 * as a small MP3. Every pour uses this same sound.
 *
 * Audio starts on a user gesture: the AudioContext is created up front so the
 * short local sample can be decoded before the first pour, then resumed when
 * the player taps or clicks.
 */
const SAMPLE_URL = new URL('../assets/audio/pour-water.mp3', import.meta.url).href;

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
      if (this.audio) {
        this.audio.pause();
        this.audio.currentTime = 0;
      }
    }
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
        const context = this.context;
        if (context.state === 'suspended') context.resume().catch(() => {});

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
