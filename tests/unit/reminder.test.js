import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BreakReminder,
  BREAK_MS_PER_MINUTE,
  minutesToMs,
} from '../../src/reminder.js';

function fakeTimers() {
  let nextId = 1;
  const timers = new Map();
  return {
    timers,
    setTimer(callback, delay) {
      const id = nextId;
      nextId += 1;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    fire(id = [...timers.keys()][0]) {
      const timer = timers.get(id);
      assert.ok(timer, 'expected a scheduled timer');
      timers.delete(id);
      timer.callback();
    },
  };
}

test('break minutes convert to milliseconds', () => {
  assert.equal(BREAK_MS_PER_MINUTE, 60_000);
  assert.equal(minutesToMs(10), 600_000);
});

test('a reminder only ticks while active and configured', () => {
  const clock = fakeTimers();
  let due = 0;
  const reminder = new BreakReminder({
    onDue: () => {
      due += 1;
    },
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });

  reminder.configure(5);
  assert.equal(clock.timers.size, 0);
  assert.equal(reminder.scheduled, false);

  reminder.setActive(true);
  assert.equal(clock.timers.size, 1);
  assert.equal(reminder.scheduled, true);
  assert.equal([...clock.timers.values()][0].delay, 5 * 60_000);

  reminder.setActive(false);
  assert.equal(clock.timers.size, 0);
  assert.equal(reminder.scheduled, false);
});

test('a due reminder nudges once, then waits to be resumed', () => {
  const clock = fakeTimers();
  let due = 0;
  const reminder = new BreakReminder({
    onDue: () => {
      due += 1;
    },
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });

  reminder.configure(10);
  reminder.setActive(true);
  clock.fire();
  assert.equal(due, 1);
  assert.equal(reminder.scheduled, false);
  assert.equal(reminder.active, false);

  reminder.setActive(true);
  assert.equal(clock.timers.size, 1);
  clock.fire();
  assert.equal(due, 2);
});

test('reconfiguring resets the timer, and Off cancels it', () => {
  const clock = fakeTimers();
  const reminder = new BreakReminder({
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });
  reminder.setActive(true);
  reminder.configure(5);
  assert.equal([...clock.timers.values()][0].delay, 300_000);
  reminder.configure(20);
  assert.equal(clock.timers.size, 1);
  assert.equal([...clock.timers.values()][0].delay, 1_200_000);
  reminder.configure(0);
  assert.equal(clock.timers.size, 0);
  assert.equal(reminder.scheduled, false);
});
