/**
 * A gentle break reminder. It schedules one quiet nudge after a chosen number
 * of minutes; no countdown is shown and nothing is tracked across sessions.
 */
export const BREAK_MS_PER_MINUTE = 60_000;

export function minutesToMs(minutes) {
  return minutes * BREAK_MS_PER_MINUTE;
}

export class BreakReminder {
  constructor({
    onDue = () => {},
    setTimer = (callback, delay) => setTimeout(callback, delay),
    clearTimer = (timer) => clearTimeout(timer),
  } = {}) {
    this.onDue = onDue;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.minutes = 0;
    this.active = false;
    this.timer = null;
  }

  get scheduled() {
    return this.timer !== null;
  }

  configure(minutes) {
    this.minutes = Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
    this.restart();
  }

  setActive(active) {
    this.active = Boolean(active);
    if (this.active) this.restart();
    else this.cancel();
  }

  cancel() {
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
  }

  restart() {
    this.cancel();
    if (!this.active || this.minutes <= 0) return;
    this.timer = this.setTimer(() => {
      this.timer = null;
      if (!this.active) return;
      this.active = false;
      this.onDue();
    }, minutesToMs(this.minutes));
  }
}
