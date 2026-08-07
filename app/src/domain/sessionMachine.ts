export class SessionMachine {
  currentIndex: number;
  private readonly stepCount: number;

  constructor(initialIndex: number, stepCount: number) {
    this.stepCount = Math.max(0, Math.trunc(stepCount));
    const boundedInitialIndex = Number.isFinite(initialIndex) ? Math.trunc(initialIndex) : 0;
    this.currentIndex = Math.min(Math.max(0, boundedInitialIndex), Math.max(0, this.stepCount - 1));
  }

  next(): 'moved' | 'complete' {
    if (this.currentIndex >= this.stepCount - 1) return 'complete';

    this.currentIndex += 1;
    return 'moved';
  }

  previous(): 'moved' | 'start' {
    if (this.currentIndex === 0) return 'start';

    this.currentIndex -= 1;
    return 'moved';
  }
}
