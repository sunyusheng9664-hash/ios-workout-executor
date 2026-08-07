import { describe, expect, it } from 'vitest';
import { SessionMachine } from '../src/domain/sessionMachine';

describe('SessionMachine', () => {
  it('clamps the initial position to the available step range', () => {
    expect(new SessionMachine(-4, 3).currentIndex).toBe(0);
    expect(new SessionMachine(9, 3).currentIndex).toBe(2);
  });

  it('moves forward until the last step', () => {
    const machine = new SessionMachine(0, 2);

    expect(machine.next()).toBe('moved');
    expect(machine.currentIndex).toBe(1);
  });

  it('stops at the last step and requests completion', () => {
    const machine = new SessionMachine(1, 2);

    expect(machine.next()).toBe('complete');
    expect(machine.currentIndex).toBe(1);
  });

  it('never moves below the first step', () => {
    const machine = new SessionMachine(0, 2);

    machine.previous();
    expect(machine.currentIndex).toBe(0);
  });
});
