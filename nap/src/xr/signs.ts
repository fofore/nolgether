// 혼합현실에서 바구니 곁에 서는 표지판. 색과 모양은 알까기의 표지판과 같다.
// 오른쪽: 점수, 다음 동물, 다시 하기, 나가기 (끝나면 결과). 위: 처음 하는 사람에게 하는 말.
// 친구와 겨룰 때는 왼쪽에 남은 시간과 등수, 위에 3·2·1과 마지막 10초, 끝나면 오른쪽에 등수표.
// 바구니를 돌리거나 기울여도 표지판은 바로 서서 사람 쪽을 본다. 크기는 바구니보다 덜 변한다: 줄여도 글이 읽히고 단추가 눌린다.
// "다음"과 "가장 큰 동물"은 그림이 아니라 진짜 인형이다: 자리만 비워 두고 mixed.ts가 앉힌다.
import * as THREE from 'three';
import { tr } from '../../../shared/lang.js';
import { NEW } from '../best.ts';
import { points, type Row } from '../duel/rank.ts';

const FONT = "'Pretendard Variable', Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const PANEL = '#161A1C';
const EDGE = '#465054';
const FIELD = '#2B3336';
const INK = '#F2F5F4';
const SUB = '#B4BDBB';
const MINT = '#7FDDB6';
const MINT_INK = '#0B1F18';
/** 1미터를 몇 픽셀로 그리는지 */
const PX = 2400;

export type SignId = 'again' | 'quit';
export interface SignText {
  score: number;
  /** 끝났을 때 가장 큰 동물의 이름. 한창 하는 중이면 '' */
  biggest: string;
  again: string;
  quit: string;
  tip: string;
  /** 최고 점수나 새 기록 */
  best: string;
  duel: DuelText | null;
}
export interface DuelText {
  time: string;
  /** 마지막 10초 */
  last: boolean;
  /** 남은 시간 아래의 등수. 비어 있으면 판을 안 보인다 */
  rows: readonly Row[];
  /** 바구니 위의 큰 글 */
  big: string;
  /** 다음 동물이 있다 */
  next: boolean;
  card: { title: string; glad: boolean; rows: readonly Row[]; again: string; asked: boolean } | null;
}

type Rect = readonly [id: SignId, x: number, y: number, w: number, h: number];
type G = CanvasRenderingContext2D;

function round(g: G, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}
function board(g: G, w: number, h: number, r: number, fill = PANEL): void {
  round(g, 2, 2, w - 4, h - 4, r, EDGE);
  round(g, 6, 6, w - 12, h - 12, r - 4, fill);
}
/** 칸에 넘치면 글자를 줄여 언제나 한 줄 */
function word(g: G, s: string, x: number, y: number, size: number, color: string, most: number, align: CanvasTextAlign = 'center', bold = 700): void {
  g.font = `${bold} ${size * 0.94}px ${FONT}`;
  const w = g.measureText(s).width;
  if (w > most) g.font = `${bold} ${(size * 0.94 * most) / w}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y + size * 0.04);
}

/** 넘치는 이름은 끝을 줄인다 */
function short(g: G, s: string, most: number): string {
  if (g.measureText(s).width <= most) return s;
  let n = s.length;
  while (n > 1 && g.measureText(`${s.slice(0, n)}…`).width > most) n--;
  return `${s.slice(0, n)}…`;
}
/** 등수, 색, 이름, 점수를 한 줄에. y = 줄의 가운데 */
function line(g: G, r: Row, w: number, y: number, size: number): void {
  if (r.me) round(g, 18, y - size * 0.78, w - 36, size * 1.56, size * 0.4, FIELD);
  const color = r.me ? MINT : INK;
  word(g, String(r.place), 34 + size * 0.5, y, size, r.me ? MINT : SUB, size * 1.2, 'center', 800);
  g.beginPath();
  g.arc(34 + size * 1.5, y, size * 0.24, 0, Math.PI * 2);
  g.fillStyle = r.color;
  g.fill();
  const score = points(r.score);
  word(g, score, w - 38, y, size, color, w * 0.4, 'right', 700);
  const wide = g.measureText(score).width;
  g.font = `600 ${size * 0.94}px ${FONT}`;
  const x = 34 + size * 2.05;
  const most = w - 38 - wide - size * 0.5 - x;
  word(g, short(g, r.name, most), x, y, size, color, most, 'left', 600);
}

class Panel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly w: number;
  readonly h: number;
  readonly rects: readonly Rect[];
  private readonly map: THREE.CanvasTexture;
  private readonly g: G;
  private last = '';
  private readonly here = new THREE.Matrix4();
  private readonly back = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly n = new THREE.Vector3();

  constructor(w: number, h: number, rects: readonly Rect[]) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * PX);
    c.height = Math.round(h * PX);
    this.g = c.getContext('2d')!;
    this.w = w;
    this.h = h;
    this.rects = rects;
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.map, transparent: true, toneMapped: false }));
    this.mesh.renderOrder = 5;
  }

  at(x: number, y: number, z: number, lean: number, turn = 0): this {
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(lean, turn, 0, 'YXZ');
    // 튀어나오는 동안의 크기는 빼고
    this.here.compose(this.mesh.position, this.mesh.quaternion, this.v.set(1, 1, 1));
    this.back.copy(this.here).invert();
    return this;
  }

  /** 판 위의 자리(왼쪽 위가 0, 미터)에서 out만큼 앞으로 나온 곳 */
  spot(x: number, y: number, out: number, to: THREE.Vector3): THREE.Vector3 {
    return to.set(x - this.w / 2, this.h / 2 - y, out).applyMatrix4(this.here);
  }

  draw(key: string, paint: (g: G, w: number, h: number, rect: (id: SignId) => readonly [number, number, number, number]) => void): void {
    if (key === this.last) return;
    this.last = key;
    const { g, w, h } = this;
    g.clearRect(0, 0, w * PX, h * PX);
    paint(g, w * PX, h * PX, (id) => {
      const r = this.rects.find((x) => x[0] === id)!;
      return [r[1] * PX, r[2] * PX, r[3] * PX, r[4] * PX];
    });
    this.map.needsUpdate = true;
  }
  forget(): void {
    this.last = '';
  }

  private find(x: number, y: number, slack: number): SignId | '' {
    let best: SignId | '' = '';
    let least = slack;
    for (const [id, rx, ry, rw, rh] of this.rects) {
      const [dx, dy] = [Math.max(0, Math.abs(x + this.w / 2 - rx - rw / 2) - rw / 2), Math.max(0, Math.abs(this.h / 2 - y - ry - rh / 2) - rh / 2)];
      const d = Math.hypot(dx, dy);
      if (d < least) [best, least] = [id, d];
    }
    return best;
  }
  touch(p: THREE.Vector3, near: number): SignId | '' {
    const v = this.v.copy(p).applyMatrix4(this.back);
    return Math.abs(v.z) < near ? this.find(v.x, v.y, near * 0.5) : '';
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, slack: number): SignId | '' {
    const v = this.v.copy(o).applyMatrix4(this.back);
    const n = this.n.copy(d).transformDirection(this.back);
    if (v.z <= 0 || n.z > -0.05) return '';
    const k = -v.z / n.z;
    return this.find(v.x + n.x * k, v.y + n.y * k, slack);
  }
}

/** 판 위에 비워 둔 인형 자리: 가운데(왼쪽 위에서, 미터)와 인형의 반지름(바구니 칸) */
const NEXT = { x: 0.108, y: 0.055, r: 0.68 };
const BEST = { x: 0.105, y: 0.052, r: 0.98 };
/** 등수판과 등수표의 한 줄 */
const ROW = 0.0275;
/** 등수판에서 시간이 차지하는 높이 */
const CLOCK = 0.052;
const NONE: readonly Rect[] = [];

export class Signs {
  readonly group = new THREE.Group();
  private readonly side = new Panel(0.15, 0.196, [
    ['again', 0.01, 0.094, 0.13, 0.042],
    ['quit', 0.01, 0.144, 0.13, 0.042],
  ]);
  private readonly card = new Panel(0.21, 0.312, [
    ['again', 0.014, 0.202, 0.182, 0.046],
    ['quit', 0.014, 0.255, 0.182, 0.043],
  ]);
  private readonly tip = new Panel(tr(0.34, 0.36), 0.042, NONE);
  private readonly all: Panel[];
  private pop = 0;
  /** 지금 손이 닿는 판 */
  private live: Panel = this.side;
  private doll: typeof NEXT | null = NEXT;
  /** 겨루기의 것은 처음 겨룰 때, 등수표는 사람 수에 맞춰 만든다 */
  private mate: Panel | null = null;
  private big: Panel | null = null;
  private readonly ranks: Panel[] = [];
  private readonly sheets: Panel[] = [];
  private room = { right: 0.19, left: 0.19, front: 0.085, top: 0.54 };

  constructor() {
    this.all = [this.side, this.card, this.tip];
    this.group.add(...this.all.map((p) => p.mesh));
    this.card.mesh.visible = false;
    this.lay();
    // 글꼴은 글자 묶음마다 따로 받아진다: 새 묶음이 올 때마다 다시 그린다
    document.fonts?.addEventListener('loadingdone', this.redo);
    const ko = '점수 다음 다시 하기 정말 다시? 나가기 나갈까요? 모두 깼어요 가장 큰 동물은 동물을 꼬집어 옮기고 놓아요 방아쇠로 최고 점수 새 기록 남은 시간 시작! 한 판 더 친구를 기다리는 중 함께 등이에요 대기실로 0123456789,:!';
    const en = "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?:,.'·…";
    document.fonts?.load("700 40px 'Pretendard Variable'", tr(ko, en)).then(this.redo, () => {});
  }
  private readonly redo = (): void => this.all.forEach((p) => p.forget());

  /** 바구니가 차지하는 만큼 비켜 선다 (표지판의 미터): 가운데에서 오른쪽과 왼쪽으로, 앞으로, 들고 있는 동물의 머리까지 위로 */
  fit(right: number, left: number, front: number, top: number): void {
    this.room = { right, left, front, top };
    this.lay();
  }
  private lay(): void {
    const { right, left, front, top } = this.room;
    const z = front - 0.055;
    this.side.at(right + 0.093, 0.165, z, -0.32, -0.36);
    this.card.at(right + 0.122, 0.205, z, -0.28, -0.4);
    this.tip.at(0, top + 0.03, -0.03, 0.05);
    this.mate?.at(right + 0.093, 0.14, z, -0.32, -0.36);
    this.big?.at(0, top + 0.105, -0.03, 0.05);
    for (const p of this.ranks) p?.at(-left - 0.128, 0.05 + p.h / 2, z, -0.3, 0.38);
    for (const p of this.sheets) p?.at(right + 0.142, 0.05 + p.h / 2, z, -0.28, -0.4);
  }
  private add(p: Panel): Panel {
    this.all.push(p);
    this.group.add(p.mesh);
    p.mesh.visible = false;
    return p;
  }

  /** 인형을 앉힐 자리 (표지판의 미터)와 크기. 앉힐 데가 없으면 0 */
  seat(out: THREE.Vector3): number {
    const s = this.doll;
    if (!s) return 0;
    this.live.spot(s.x, s.y, 0.004, out);
    return s.r * (s === BEST ? this.pop : 1);
  }

  touch(p: THREE.Vector3, near: number): SignId | '' {
    return this.live.touch(p, near);
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, slack: number): SignId | '' {
    return this.live.ray(o, d, slack);
  }
  centre(id: SignId, out: THREE.Vector3): THREE.Vector3 {
    const p = this.live;
    const [, x, y, w, h] = p.rects.find((r) => r[0] === id)!;
    return p.spot(x + w / 2, y + h / 2, 0, out);
  }

  update(dt: number, s: SignText, hot: string): void {
    const over = s.biggest !== '';
    this.pop = over || s.duel?.card ? Math.min(1, this.pop + dt * 3.2) : 0;
    for (const p of this.all) p.mesh.visible = false;
    if (s.duel) this.contest(s, s.duel, hot);
    else this.alone(s, over, hot);
    if (s.tip) {
      this.tip.mesh.visible = true;
      this.tip.draw(s.tip, (g, w, h) => {
        board(g, w, h, h / 2 - 2);
        word(g, s.tip, w / 2, h / 2, 50, INK, w - 70);
      });
    }
  }

  /** 보이면서 톡 튀어나오는 판 */
  private open(p: Panel): void {
    const k = this.pop;
    this.live = p;
    p.mesh.visible = true;
    p.mesh.scale.setScalar(k < 1 ? Math.max(0.01, 1 + 1.9 * (k - 1) ** 3 + 0.9 * (k - 1) ** 2) : 1);
  }

  private button(g: G, [x, y, w, h]: readonly [number, number, number, number], text: string, on: boolean, main: boolean): void {
    round(g, x, y, w, h, 32, main ? (on ? '#C4F5E1' : MINT) : on ? '#46535A' : FIELD);
    word(g, text, x + w / 2, y + h / 2, 50, main ? MINT_INK : on ? INK : SUB, w - 36);
  }

  /** 친구와 겨루는 동안 */
  private contest(s: SignText, d: DuelText, hot: string): void {
    this.doll = null;
    if (d.big) {
      if (!this.big) {
        this.big = this.add(new Panel(0.19, 0.092, NONE));
        this.lay();
      }
      this.big.mesh.visible = true;
      this.big.draw(d.big, (g, w, h) => {
        const wide = d.big.length > 2 ? w : h * 1.5;
        round(g, (w - wide) / 2 + 2, 2, wide - 4, h - 4, h / 2 - 2, MINT);
        word(g, d.big, w / 2, h / 2, d.big.length > 2 ? 104 : 150, MINT_INK, wide - 60, 'center', 800);
      });
    }
    const { card } = d;
    if (card) {
      const n = card.rows.length;
      const more = card.again ? 0.055 : 0;
      const at = n * 2 + (more ? 1 : 0);
      const down = 0.062 + n * ROW + 0.012;
      if (!this.sheets[at]) {
        const quit = ['quit', 0.014, down + more, 0.222, 0.043] as const;
        this.sheets[at] = this.add(new Panel(0.25, down + more + 0.057, more ? [['again', 0.014, down, 0.222, 0.046], quit] : [quit]));
        this.lay();
      }
      const p = this.sheets[at]!;
      this.open(p);
      p.draw(JSON.stringify([card, s.quit, hot]), (g, w, h, spot) => {
        board(g, w, h, 56);
        word(g, card.title, w / 2, 0.034 * PX, 62, card.glad ? MINT : INK, w - 60, 'center', 800);
        card.rows.forEach((r, i) => line(g, r, w, (0.062 + (i + 0.5) * ROW) * PX, 42));
        if (more) {
          if (card.asked) word(g, card.again, w / 2, spot('again')[1] + spot('again')[3] / 2, 44, SUB, w - 60, 'center', 600);
          else this.button(g, spot('again'), card.again, hot === 'again', true);
        }
        this.button(g, spot('quit'), s.quit, hot === 'quit', false);
      });
      return;
    }
    if (!this.mate) {
      this.mate = this.add(new Panel(0.15, 0.146, [['quit', 0.01, 0.094, 0.13, 0.042]]));
      this.lay();
    }
    const { mate } = this;
    mate.mesh.visible = true;
    this.live = mate;
    const score = points(s.score);
    if (d.next) this.doll = NEXT;
    mate.draw(`${score}|${s.quit}|${d.next}|${hot}`, (g, w, h, at) => {
      board(g, w, h, 40);
      this.tally(g, score, d.next);
      this.choice(g, at('quit'), s.quit, hot === 'quit', SUB);
    });
    const n = d.rows.length;
    if (!n) return;
    if (!this.ranks[n]) {
      this.ranks[n] = this.add(new Panel(0.22, CLOCK + n * ROW + 0.012, NONE));
      this.lay();
    }
    const p = this.ranks[n]!;
    p.mesh.visible = true;
    p.draw(JSON.stringify([d.time, d.last, d.rows]), (g, w, h) => {
      board(g, w, h, 40);
      const mid = (CLOCK / 2 + 0.003) * PX;
      if (d.last) round(g, w - 214, mid - 44, 184, 88, 44, MINT);
      word(g, tr('남은 시간', 'Time left'), 38, mid, 36, SUB, 200, 'left', 500);
      word(g, d.time, w - (d.last ? 122 : 38), mid, 68, d.last ? MINT_INK : INK, 170, d.last ? 'center' : 'right', 800);
      d.rows.forEach((r, i) => line(g, r, w, (CLOCK + (i + 0.5) * ROW) * PX, 42));
    });
  }

  /** 점수와 다음 동물의 자리 */
  private tally(g: G, score: string, next: boolean): void {
    word(g, tr('점수', 'Score'), 34, 50, 34, SUB, 120, 'left', 500);
    word(g, score, 34, 124, 72, INK, next ? 144 : 292, 'left', 800);
    if (!next) return;
    // 다음 인형이 앉는 동그란 자리
    const [cx, cy] = [NEXT.x * PX, NEXT.y * PX];
    g.beginPath();
    g.arc(cx, cy + 6, 72, 0, Math.PI * 2);
    g.fillStyle = FIELD;
    g.fill();
    word(g, tr('다음', 'Next'), cx, 34, 34, SUB, 100, 'center', 500);
  }
  private choice(g: G, [x, y, w, h]: readonly [number, number, number, number], text: string, on: boolean, color: string): void {
    round(g, x, y, w, h, 26, on ? MINT : FIELD);
    word(g, text, x + w / 2, y + h / 2, 46, on ? MINT_INK : color, w - 36);
  }

  /** 혼자 하는 동안 */
  private alone(s: SignText, over: boolean, hot: string): void {
    const score = points(s.score);
    this.doll = over ? BEST : NEXT;
    if (!over) {
      this.live = this.side;
      this.side.mesh.visible = true;
      this.side.draw(`${score}|${s.again}|${s.quit}|${hot}`, (g, w, h, at) => {
        board(g, w, h, 40);
        this.tally(g, score, true);
        this.choice(g, at('again'), s.again, hot === 'again', INK);
        this.choice(g, at('quit'), s.quit, hot === 'quit', SUB);
      });
    } else {
      this.open(this.card);
      this.card.draw(`${score}|${s.biggest}|${s.best}|${s.quit}|${hot}`, (g, w, h, at) => {
        board(g, w, h, 56);
        g.beginPath();
        g.arc(BEST.x * PX, BEST.y * PX + 6, 100, 0, Math.PI * 2);
        g.fillStyle = FIELD;
        g.fill();
        word(g, tr('모두 깼어요', 'They all woke up'), w / 2, 262, 40, SUB, w - 60, 'center', 600);
        word(g, score, w / 2, 326, 88, MINT, w - 60, 'center', 800);
        word(g, tr(`가장 큰 동물은 ${s.biggest}`, `Biggest: ${s.biggest}`), w / 2, 404, 38, SUB, w - 60, 'center', 500);
        word(g, s.best, w / 2, 452, 38, s.best === NEW ? MINT : SUB, w - 60, 'center', s.best === NEW ? 700 : 500);
        this.button(g, at('again'), tr('다시 하기', 'Play again'), hot === 'again', true);
        this.button(g, at('quit'), s.quit, hot === 'quit', false);
      });
    }
  }
}
