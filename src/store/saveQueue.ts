/**
 * 저장 대기열(직렬). 변경마다 버전을 올리고, 저장에 성공한 버전을 따로 기록한다.
 * - 저장은 한 번에 하나만 진행한다. 진행 중에 들어온 변경은 다음 저장에서 최신 값으로 저장한다.
 * - flush() 는 '호출한 시점의 버전'이 저장될 때까지 기다린다(동시 호출이 여러 개여도 먼저 끝나지 않음).
 * - 저장이 실패해도 최신 값은 남아 있어 다음 flush 에서 다시 저장한다.
 * - hasPending() 은 대기 중 변경뿐 아니라 진행 중 저장도 '아직 저장 안 됨'으로 본다.
 */
export class SaveQueue<T> {
  private latest: T | null = null;
  private version = 0;
  private savedVersion = 0;
  private inflight: Promise<void> | null = null;
  constructor(private readonly save: (d: T) => Promise<void>) {}

  schedule(d: T) { this.latest = d; this.version++; }
  hasPending() { return this.savedVersion < this.version; }
  isSaving() { return this.inflight !== null; }

  async flush(): Promise<void> {
    const target = this.version;
    while (this.savedVersion < target) {
      if (this.inflight) {
        // 다른 호출이 저장 중: 끝날 때까지 기다린 뒤 목표 버전이 저장됐는지 다시 본다(실패면 아래에서 직접 재시도)
        await this.inflight.catch(() => undefined);
        continue;
      }
      const v = this.version;
      const d = this.latest as T;
      const run = this.save(d).then(() => { if (v > this.savedVersion) this.savedVersion = v; });
      this.inflight = run;
      try { await run; } finally { if (this.inflight === run) this.inflight = null; }
    }
  }
}
