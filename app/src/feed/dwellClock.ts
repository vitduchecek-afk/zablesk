// Stopky aktivního zdržení (5.1): běží jen pro kartu viditelnou z ≥ 60 %, když je aplikace v popředí
// a uživatel zrovna nečte otevřený zdroj.
export class DwellClock {
  private active: string | null = null;
  private appActive = true;
  private paused = false;
  private hidden = false;
  private startedAt: number | null = null;
  private acc = new Map<string, number>();

  private now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  private running(): boolean {
    return this.active !== null && this.appActive && !this.paused && !this.hidden;
  }

  private stop(): void {
    if (this.startedAt !== null && this.active !== null) {
      this.acc.set(this.active, (this.acc.get(this.active) ?? 0) + (this.now() - this.startedAt));
    }
    this.startedAt = null;
  }

  private sync(): void {
    if (this.running() && this.startedAt === null) this.startedAt = this.now();
  }

  setActive(key: string | null): void {
    if (key === this.active) return;
    this.stop();
    this.active = key;
    this.sync();
  }

  setAppActive(v: boolean): void {
    this.stop();
    this.appActive = v;
    this.sync();
  }

  setPaused(v: boolean): void {
    this.stop();
    this.paused = v;
    this.sync();
  }

  /** Feed je překrytý jinou obrazovkou (Můj mozek, Nastavení). */
  setHidden(v: boolean): void {
    this.stop();
    this.hidden = v;
    this.sync();
  }

  /** Dosavadní zdržení (včetně právě běžícího úseku). */
  peek(key: string): number {
    const live = key === this.active && this.startedAt !== null ? this.now() - this.startedAt : 0;
    return (this.acc.get(key) ?? 0) + live;
  }

  /** Vrátí zdržení a vynuluje ho. */
  take(key: string): number {
    const v = this.peek(key);
    this.acc.delete(key);
    if (key === this.active && this.startedAt !== null) this.startedAt = this.now();
    return v;
  }
}
