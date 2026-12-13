/**
 * 저장 대기열: 마지막 변경만 저장하되, 실패하면 변경을 버리지 않는다.
 * 저장 중 새 변경이 들어오면 새 변경을 남긴다(이전 본은 저장할 필요 없음).
 */
export class SaveQueue<T> {
  private pending: T | null = null;
  private running: Promise<void> | null = null;
  constructor(private readonly save: (d: T) => Promise<void>) {}
  schedule(d: T) { this.pending = d; }
  hasPending() { return this.pending !== null; }
  async flush(): Promise<void> {
    if (this.running) await this.running.catch(() => undefined);
    const d = this.pending;
    if (d === null) return;
    this.pending = null;
    this.running = this.save(d);
    try { await this.running; }
    catch (e) { if (this.pending === null) this.pending = d; throw e; }
    finally { this.running = null; }
  }
}
