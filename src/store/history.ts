/** 스냅샷 기반 Undo/Redo. push(변경 전 상태) → undo(현재) 가 직전 상태를 돌려준다. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(private limit = 50) {}
  push(before: T) {
    this.past.push(structuredClone(before));
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }
  undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(structuredClone(current));
    return prev;
  }
  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(structuredClone(current));
    return next;
  }
  clear() { this.past = []; this.future = []; }
  get size() { return this.past.length; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}
