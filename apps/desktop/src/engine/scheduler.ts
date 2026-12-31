import type { SyncState } from "@notefox/core";

export interface SchedulerOptions {
  sync: () => Promise<SyncState>;
  isSignedIn: () => boolean;
  setTimer?: (task: () => void, delay: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

const AFTER_CHANGE = 2500;
const EVERY = 5 * 60 * 1000;
const RETRY = [15_000, 30_000, 60_000, 2 * 60_000, EVERY];

/** Decides when to synchronise: a moment after a change, every few minutes, and again after an error without insisting */
export class SyncScheduler {
  private timer: unknown = null;
  private dueAt = Infinity;
  private failures = 0;
  private stopped = false;

  constructor(private readonly options: SchedulerOptions, private readonly now: () => number = Date.now) {}

  /** The user has changed something */
  changed(): void {
    // Not earlier than the pause after an error: every key pressed offline would be another attempt
    if (this.failures === 0) this.schedule(AFTER_CHANGE);
  }

  /** The network is back, the window is in front again, the user has asked for it */
  async runNow(): Promise<void> {
    if (this.stopped || !this.options.isSignedIn()) return;
    this.cancel();
    const { status } = await this.options.sync();
    if (this.stopped || !this.options.isSignedIn()) return;
    if (status === "synced") this.failures = 0;
    else if (status === "needs-login" || status === "too-large" || status === "idle") return;
    else this.failures++;
    this.schedule(this.failures === 0 ? EVERY : RETRY[Math.min(this.failures, RETRY.length) - 1]);
  }

  stop(): void {
    this.stopped = true;
    this.cancel();
  }

  private cancel(): void {
    if (this.timer !== null) (this.options.clearTimer ?? ((timer) => clearTimeout(timer as never)))(this.timer);
    this.timer = null;
    this.dueAt = Infinity;
  }

  private schedule(delay: number): void {
    if (this.stopped || !this.options.isSignedIn()) return;
    const due = this.now() + delay;
    // A change while writing moves the synchronisation forward, never after the regular one
    if (this.timer !== null && this.dueAt < due && this.dueAt - this.now() > AFTER_CHANGE) return;
    this.cancel();
    this.dueAt = due;
    this.timer = (this.options.setTimer ?? setTimeout)(() => void this.runNow(), delay);
  }
}
