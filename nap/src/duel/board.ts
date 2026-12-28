// 겨루는 동안 전화와 PC 화면의 글: 남은 시간, 등수, 바구니가 넘친 다음 친구들을 보는 쪽지. 모이는 화면과 결과는 shared/room의 것.
import { tr } from '../../../shared/lang.js';
import type { Duel } from './duel.ts';
import { clockText } from './clock.ts';
import { brief, points, type Row } from './rank.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** 친구들이 아직 하는 중일 때의 한 줄 */
export const others = (n: number): string => (n > 0 ? tr(`친구 ${n}명이 하는 중`, `${n} ${n > 1 ? 'friends' : 'friend'} playing`) : tr('곧 끝나요', 'Ending soon'));
/** 한 판 더: 몇 명이 눌렀는지 */
export function askAgain(d: Duel): { label: string; asked: boolean } {
  const seats = d.link.table?.seats.filter((s) => s.here) ?? [];
  const yes = seats.filter((s) => s.again).length;
  const asked = d.seat?.again === true;
  return { label: `${asked ? tr('친구를 기다리는 중', 'Waiting for friends') : tr('한 판 더', 'Play again')}${yes ? ` ${yes}/${seats.length}` : ''}`, asked };
}

function line(r: Row): HTMLLIElement {
  const li = document.createElement('li');
  li.classList.toggle('me', r.me);
  const [place, dot, name, score] = ['b', 'i', 'span', 'em'].map((t) => document.createElement(t)) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  place.textContent = String(r.place);
  dot.style.background = r.color;
  name.textContent = r.name;
  score.textContent = points(r.score);
  li.append(place, dot, name, score);
  return li;
}

export class Board {
  private seen = '';

  /** 매 장면 불러도 된다: 바뀐 것만 고친다. most = 등수를 몇 줄까지, watch = 쪽지를 띄울 때 */
  update(d: Duel, most: number, watch: boolean): void {
    const { time, link } = d;
    const text = clockText(time.left);
    const note = link.lost ? tr('다시 연결하는 중', 'Reconnecting') : '';
    const rows = watch ? d.rows : brief(d.rows, most);
    const now = JSON.stringify([text, time.last, note, watch && d.others, rows]);
    if (now === this.seen) return;
    this.seen = now;
    const clock = $('time');
    clock.classList.toggle('last', time.last);
    if (clock.textContent !== text) {
      clock.textContent = text;
      if (time.last) {
        clock.style.animation = 'none';
        void clock.offsetWidth; // 1초마다 톡
        clock.style.animation = '';
      }
    }
    $('link').textContent = note;
    if (watch) $('others').textContent = note || `${others(d.others)} · ${text}`;
    $(watch ? 'all' : 'ranks').replaceChildren(...rows.map(line));
  }
  forget(): void {
    this.seen = '';
  }
}
