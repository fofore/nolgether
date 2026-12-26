// 단계 깨기에서 몇 단계까지 깼는지, 튜토리얼을 보았는지 이 기기에 적어 둔다. 저장이 막힌 브라우저에서는 창을 닫을 때까지만 기억한다.
import { STAGES } from '../stages.js';

const KEY = 'puzzle.stages';
const kept = { done: 0, taught: false };
const fit = (n: unknown): number => (Number.isInteger(n) ? Math.max(0, Math.min(STAGES.length, n as number)) : 0);

function read(): typeof kept {
  try {
    const was = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { done?: unknown; taught?: unknown } | null;
    kept.done = Math.max(kept.done, fit(was?.done));
    kept.taught ||= was?.taught === true;
  } catch {
    // 저장이 막혔거나 못 읽을 글이다
  }
  return kept;
}
function write(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // 비공개 창
  }
}

/** 몇 단계까지 깼나 (0 = 아직) */
export const done = (): number => read().done;
/** no단계를 깼다. 앞에서 깬 것을 다시 깨도 줄지 않는다 */
export function finish(no: number): void {
  kept.done = Math.max(done(), fit(no));
  write();
}
/** 튜토리얼을 끝냈거나 건너뛰었나. 한 단계라도 깬 사람은 본 것으로 친다 */
export const taught = (): boolean => read().taught || kept.done > 0;
export function teach(): void {
  read().taught = true;
  write();
}
