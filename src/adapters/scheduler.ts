/** 앱 실행 중 주기 수집. 같은 run 함수를 추후 서버 작업(cron)으로 옮길 수 있게 타이머만 담당한다. */
export class Scheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  nextAt: number | null = null;
  constructor(private run: () => Promise<void>, private minMinutes = 5) {}

  start(minutes: number) {
    if (minutes < this.minMinutes) throw new Error(`수집 주기는 최소 ${this.minMinutes}분`);
    this.stop();
    const tick = async () => {
      if (!this.running) {
        this.running = true;
        try { await this.run(); } finally { this.running = false; }
      }
      this.schedule(minutes, tick);
    };
    this.schedule(minutes, tick);
  }
  private schedule(minutes: number, tick: () => Promise<void>) {
    this.nextAt = Date.now() + minutes * 60000;
    this.timer = setTimeout(tick, minutes * 60000);
  }
  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.nextAt = null;
  }
  get active() { return this.timer !== null; }
}
