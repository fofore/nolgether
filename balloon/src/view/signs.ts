// 혼합현실에서 코트 곁에 서는 작은 표지판들. 손으로 닿거나 가리켜서 꼬집는다.
// 뒤: 누구 차례인지와 점수. 오른쪽: 단추. 끝나면 코트 위: 쪽지.
// 코트를 줄이거나 키우면 끝을 따라가되, 크기는 눈에 보이는 크기가 늘 비슷하게 따로 정한다 (코트와 함께 작아지거나 커지지 않는다). 알까기의 표지판을 옮겨 왔다.
import * as THREE from 'three';
import { EN, tr } from '../../../shared/lang.js';
import type { Table } from '../../../shared/table/index.ts';
import type { Plate } from '../input/pick.ts';
import { RULES } from '../sim/index.js';
import { HIGH } from './court.ts';
import { canvas } from './textures.ts';

const FONT = "'Pretendard Variable', Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
// 색은 놀게더 홈과 같게 (src/page.css). 밝은 방에서도 글이 읽히게 판은 비치지 않는다
const PANEL = '#161A1C';
/** 어두운 방에서도 판의 끝이 보이게 */
const EDGE = '#465054';
const FIELD = '#2B3336';
const INK = '#F2F5F4';
const SUB = '#B4BDBB';
const MINT = '#7FDDB6';
const MINT_INK = '#0B1F18';
const RIVAL = '#A9B4FF';
/** 1미터를 몇 픽셀로 그리는지 */
const PX = 2400;
const GO = tr('시작!', 'Go!');
const UP = new THREE.Vector3(0, 1, 0);

/** 끝나고 뜨는 쪽지 */
export interface Card {
  title: string;
  line: string;
  /** 기쁜 소식 (민트 글씨) */
  glad: boolean;
  /** off = 눌렀고 친구를 기다리는 중. 없으면 no 하나만 */
  yes: { id: string; label: string; off?: boolean } | null;
  no: { id: string; label: string };
}

export interface SignText {
  /** 친구와: 시작까지 남은 큰 숫자 (0 = 시작!) */
  count: 3 | 2 | 1 | 0 | null;
  /** 지금 누가 칠 차례인지, 누가 점수를 냈는지 */
  turn: string;
  /** 내 차례라 눈에 띄게 */
  mine: boolean;
  /** 지금 칠 사람이 벌써 친 번수. 치는 중이 아니면 -1 */
  used: number;
  /** 나, 상대 */
  names: readonly [string, string];
  /** 친구와: 이름 곁의 색 점 */
  colors: readonly [string, string] | null;
  /** 친구나 연결에 생긴 일 한 줄 (없으면 '') */
  note: string;
  score: readonly [number, number];
  card: Card | null;
  level: string;
  again: string;
  quit: string;
  /** 처음 하는 사람에게 하는 말 한 줄 (없으면 '') */
  tip: string;
}

type Rect = readonly [id: string, x: number, y: number, w: number, h: number];

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}

/** 표지판의 바탕 */
function board(g: CanvasRenderingContext2D, w: number, h: number, r: number): void {
  round(g, 2, 2, w - 4, h - 4, r, EDGE);
  round(g, 6, 6, w - 12, h - 12, r - 4, PANEL);
}

/** 칸에 넘치면 글자를 줄여 언제나 한 줄 */
function word(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, most: number, align: CanvasTextAlign = 'center'): void {
  const font = (px: number): string => `700 ${px * 0.94}px ${FONT}`;
  g.font = font(size);
  const w = g.measureText(s).width;
  if (w > most) g.font = font((size * most) / w);
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y + size * 0.04);
}

/** 100%일 때 놓이는 모습. lean과 turn은 그때의 각도이고, up과 across는 그때 눈이 보이던 각도: 눈이 다른 쪽에 있으면 그만큼 더 돌아본다 */
interface Spot {
  /** 눈까지의 거리 (미터): 이보다 멀면 그만큼 크게, 가까우면 작게 */
  far: number;
  big: number;
  least: number;
  most: number;
  lean: number;
  up: number;
  turn: number;
  across: number;
}
const STATUS: Spot = { far: 1.3, big: 1.5, least: 0.55, most: 2, lean: -0.3, up: 0.3, turn: 0, across: 0 }; // 임시값
const MENU: Spot = { far: 0.76, big: 1, least: 0.75, most: 2.2, lean: -0.6, up: 0.5, turn: -0.25, across: -0.65 }; // 임시값
const CARD: Spot = { far: 0.62, big: 1.05, least: 0.75, most: 1.5, lean: -0.24, up: 0.24, turn: 0, across: 0 }; // 임시값

class Panel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly plates: Plate[] = [];
  private readonly map: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private readonly w: number;
  private readonly h: number;
  private readonly rects: readonly Rect[];
  private last = '';
  big = 1;

  constructor(w: number, h: number, rects: readonly Rect[]) {
    const [c, g] = canvas(Math.round(w * PX), Math.round(h * PX));
    this.g = g;
    this.w = w;
    this.h = h;
    this.rects = rects;
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.map, transparent: true, toneMapped: false }));
    this.mesh.renderOrder = 3;
    for (const [id, , , rw, rh] of rects) this.plates.push({ id, center: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), w: rw / 2, h: rh / 2 });
  }

  /** 방의 at에. lean = 뒤로 누운 각도, turn = 옆으로 돈 각도, big = 몇 배로 */
  at(at: THREE.Vector3, lean: number, turn: number, big: number): void {
    this.big = big;
    this.mesh.position.copy(at);
    this.mesh.rotation.set(lean, turn, 0, 'YXZ');
    this.mesh.scale.setScalar(big);
    this.mesh.updateMatrix();
    const m = this.mesh.matrix;
    this.rects.forEach(([, rx, ry, rw, rh], i) => {
      const p = this.plates[i]!;
      p.w = (rw / 2) * big;
      p.h = (rh / 2) * big;
      p.right.setFromMatrixColumn(m, 0).normalize();
      p.up.setFromMatrixColumn(m, 1).normalize();
      p.center.set(rx + rw / 2 - this.w / 2, this.h / 2 - ry - rh / 2, 0).applyMatrix4(m);
    });
  }

  /** key가 달라졌을 때만 다시 그린다 */
  draw(key: string, paint: (g: CanvasRenderingContext2D, w: number, h: number, rect: (id: string) => readonly [number, number, number, number]) => void): void {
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
}

export class Signs {
  /** 방의 좌표 그대로 (코트와 함께 커지지 않는다) */
  readonly group = new THREE.Group();
  private readonly status: Panel;
  private readonly menu: Panel;
  /** 단추의 차례 */
  private readonly list: readonly string[];
  private readonly card = new Panel(0.32, 0.185, [
    ['quit', 0.018, 0.115, 0.13, 0.052],
    ['again', 0.158, 0.115, 0.144, 0.052],
    ['leave', 0.088, 0.115, 0.144, 0.052],
  ]);
  /** 단추 둘, 나가기만, 가운데 하나만 */
  private readonly pair: readonly Plate[];
  private readonly wait: readonly Plate[];
  private readonly one: readonly Plate[];
  private readonly tip = new Panel(EN ? 0.36 : 0.32, 0.042, []);
  private readonly none: readonly Plate[] = [];
  private pop = 0;
  private now: SignText | null = null;
  private key = '';
  private hot = '';
  private readonly all: readonly Panel[];
  private laid = -1;
  private readonly v = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  /** friend = 친구와 하는 방: 처음부터와 난이도가 없다 */
  constructor(friend = false) {
    this.status = new Panel(friend ? 0.45 : 0.36, 0.1, []); // 친구의 이름은 길 수 있다
    this.list = friend ? ['quit'] : ['again', 'level', 'quit'];
    const { length } = this.list;
    this.menu = new Panel(0.15, 0.01 + 0.054 * length, this.list.map((id, i) => [id, 0.01, 0.01 + 0.054 * i, 0.13, 0.044] as const));
    const { plates } = this.card;
    this.pair = plates.slice(0, 2);
    this.wait = plates.slice(0, 1);
    this.one = plates.slice(2);
    this.all = [this.status, this.menu, this.card, this.tip];
    this.group.add(...this.all.map((p) => p.mesh));
    // 글꼴은 글자 묶음마다 따로 받아진다: 새 묶음이 올 때마다 다시 그려야 몇 글자만 다른 글꼴로 남지 않는다
    document.fonts?.addEventListener('loadingdone', this.redo);
    // 글꼴의 목록(index.html의 #font)이 표지판보다 늦게 올 수도 있다
    this.study();
    document.getElementById('font')?.addEventListener('load', this.study);
  }

  private readonly study = (): void => {
    this.redo();
    this.learn(EN ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?:,.'" : '나 컴퓨터 내 차례 1점! 처음부터 정말 다시? 다시 하기 난이도 쉬움 보통 어려움 나가기 나갈까요? 이겼어요! 졌어요 친구 시작! 한 판 더 같이 기다리는 중 친구를 기다려요 다시 연결하는 중 게임이 끝났어요 대기실로 손으로 풍선을 쳐 보세요 앞으로 치면 넘어가요 빛날 때 세게 치면 내리쳐요 0123456789');
  };

  private readonly redo = (): void => {
    this.key = '';
    for (const p of this.all) p.forget();
  };
  /** 이 글자들의 글꼴을 미리 받는다 */
  private learn(text: string): void {
    document.fonts?.load(`700 40px 'Pretendard Variable'`, text).then(this.redo, () => {});
  }

  /** 지금 누를 수 있는 단추들 */
  get plates(): readonly Plate[] {
    const s = this.now;
    if (!this.group.visible || !s) return this.none;
    if (!s.card) return this.menu.plates;
    return this.pop <= 0.9 ? this.none : !s.card.yes ? this.one : s.card.yes.off ? this.wait : this.pair;
  }

  /** 코트가 움직였을 때만 다시 놓는다: 고개를 움직여도 표지판은 가만히 있다 */
  lay(table: Table, head: THREE.Vector3): void {
    if (this.laid === table.version) return;
    this.laid = table.version;
    const { side, scale } = table;
    const thick = HIGH * scale;
    // 뒤 끝의 너머, 상대 장갑보다 위에. 도움말은 그 위에 이어서
    const k = this.put(this.status, STATUS, table, head, (m, v) => table.around(v, 0, thick + 0.27 * m, side.deep + 0.07 * m));
    const { mesh } = this.status;
    this.tip.at(this.v.setFromMatrixColumn(mesh.matrix, 1).setLength(0.121 * k).add(mesh.position), mesh.rotation.x, mesh.rotation.y, 1.42 * k);
    // 오른쪽. 코트가 넓어지면 옆으로 멀어져 고개를 돌려야 보이므로, 그만큼 뒤쪽으로 물러나며 코트에 가리지 않게 올라온다
    const wide = THREE.MathUtils.smoothstep(side.deep, 1.5, 2.6); // 임시값
    const deep = THREE.MathUtils.lerp(Math.min(0.42, side.deep / 2), side.deep * 0.7, wide);
    this.put(this.menu, MENU, table, head, (m, v) => table.around(v, side.right + 0.12 * m, 0.08 * m + (thick + 0.05 * m) * wide, deep));
    // 코트 위, 그물 위쪽
    this.put(this.card, CARD, table, head, (m, v) => table.around(v, 0, thick + 0.3 * Math.min(1, scale) + 0.02 * m, Math.min(0.52, side.deep * 0.46)));
  }

  /** where = 몇 배로 할지에 따라 놓을 자리. 몇 배로 했는지 돌려준다 */
  private put(p: Panel, s: Spot, table: Table, head: THREE.Vector3, where: (m: number, v: THREE.Vector3) => THREE.Vector3): number {
    const { v, eye } = this;
    // 크기에 따라 자리가, 자리에 따라 크기가 조금 달라진다: 두 번이면 넉넉하다
    let m = 1;
    for (let i = 0; i < 2; i++) m = Math.min(s.most, Math.max(s.least, head.distanceTo(where(m, v)) / s.far));
    where(m, v);
    // 앞자리가 보는 쪽에서 본 눈
    eye.subVectors(head, v).applyAxisAngle(UP, -table.yaw);
    const flat = Math.hypot(eye.x, eye.z);
    const lean = s.lean - (Math.atan2(eye.y, flat) - s.up);
    const turn = flat > 0.1 ? s.turn + Math.max(-0.9, Math.min(0.9, Math.atan2(eye.x, eye.z) - s.across)) : s.turn;
    p.at(v, Math.max(-1.3, Math.min(0.6, lean)), table.yaw + turn, s.big * m);
    return m;
  }

  /** key = 글이 바뀔 때마다 달라지는 것 */
  update(dt: number, s: SignText, key: string, hot: string): void {
    if (this.now?.names[1] !== s.names[1] || this.now.names[0] !== s.names[0]) this.learn(s.names.join(''));
    this.now = s;
    const { card } = s;
    const tip = s.note || s.tip;
    if (card || this.pop) {
      this.pop = card ? Math.min(1, this.pop + dt * 3.2) : 0;
      const k = this.pop;
      this.card.mesh.scale.setScalar(this.card.big * (k < 1 ? 1 + 1.9 * (k - 1) ** 3 + 0.9 * (k - 1) ** 2 : 1));
    }
    this.card.mesh.visible = this.pop > 0;
    if (key === this.key && hot === this.hot) return;
    this.key = key;
    this.hot = hot;
    this.status.mesh.visible = this.menu.mesh.visible = !card;
    this.tip.mesh.visible = tip !== '' && !card;
    const said = s.count ? String(s.count) : s.count === 0 ? GO : s.turn;
    const bright = s.mine || s.count !== null;
    this.status.draw(`${said}|${bright}|${s.used}|${s.score}|${s.names}|${s.colors}`, (g, w, h) => {
      board(g, w, h, 54);
      const { colors } = s;
      word(g, s.names[0], 44, h / 2 + (colors ? 22 : 4), 46, INK, colors ? 158 : 130, 'left');
      word(g, s.names[1], w - 44, h / 2 + (colors ? 22 : 4), 46, INK, colors ? 158 : 180, 'right');
      colors?.forEach((c, i) => {
        g.beginPath();
        g.arc(i ? w - 60 : 60, h / 2 - 34, 15, 0, Math.PI * 2);
        g.fillStyle = c;
        g.fill();
      });
      s.score.forEach((n, i) => word(g, String(n), i ? w - 268 : s.colors ? 268 : 176, h / 2 + 2, 150, i ? RIVAL : MINT, 110));
      const at = ((s.colors ? 268 : 176) + w - 268) / 2;
      round(g, at - 150, 30, 300, 88, 44, bright ? MINT : FIELD);
      word(g, said, at, 75, 50, bright ? MINT_INK : INK, 268);
      for (let i = 0; i < RULES.touches; i++) {
        g.beginPath();
        g.arc(at + (i - 1) * 62, 178, 19, 0, Math.PI * 2);
        g.fillStyle = i < s.used ? (bright ? MINT : RIVAL) : '#3A4448';
        g.fill();
      }
    });
    if (tip) {
      this.tip.draw(tip, (g, w, h) => {
        board(g, w, h, h / 2 - 2);
        word(g, tip, w / 2, h / 2, 50, INK, w - 70);
      });
    }
    const names: Record<string, string> = { again: s.again, level: s.level, quit: s.quit };
    this.menu.draw(`${s.again}|${s.level}|${s.quit}|${hot}`, (g, w, h, at) => {
      board(g, w, h, 40);
      for (const id of this.list) {
        const [x, y, bw, bh] = at(id);
        const on = hot === id;
        round(g, x, y, bw, bh, 26, on ? MINT : FIELD);
        word(g, names[id]!, x + bw / 2, y + bh / 2, 46, on ? MINT_INK : id === 'quit' ? SUB : INK, bw - 36);
      }
    });
    if (!card) return;
    this.card.draw(`${card.title}|${card.line}|${card.yes?.label}|${card.yes?.off}|${card.no.label}|${hot}`, (g, w, h, at) => {
      board(g, w, h, 60);
      word(g, card.title, w / 2, 112, 118, card.glad ? MINT : INK, w - 80);
      word(g, card.line, w / 2, 220, 46, SUB, w - 80);
      const button = (key: string, label: string, fill: string, color: string): void => {
        const [x, y, bw, bh] = at(key);
        round(g, x, y, bw, bh, 36, fill);
        word(g, label, x + bw / 2, y + bh / 2, 58, color, bw - 40);
      };
      const { yes, no } = card;
      if (!yes) return button('leave', no.label, hot === 'leave' ? '#C4F5E1' : MINT, MINT_INK);
      button('quit', no.label, hot === 'quit' ? '#46535A' : FIELD, hot === 'quit' ? INK : SUB);
      button('again', yes.label, yes.off ? FIELD : hot === 'again' ? '#C4F5E1' : MINT, yes.off ? SUB : MINT_INK);
    });
  }
}
