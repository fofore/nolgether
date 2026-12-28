// 혼합현실에서 판 곁에 서는 작은 표지판들. 손으로 닿거나 가리켜서 꼬집는다.
// 뒤: 누구 차례인지와 남은 돌. 오른쪽: 단추. 끝나면 판 위: 쪽지.
// 판을 줄이거나 키우거나 기울이면 판의 끝을 따라가되, 크기는 눈에 보이는 크기가 늘 비슷하게 따로 정한다 (판과 함께 작아지거나 커지지 않는다).
import * as THREE from 'three';
import { EN, tr } from '../../../shared/lang.js';
import type { Table } from '../../../shared/table/index.ts';
import type { Plate } from '../input/pick.ts';
import { BOARD } from '../sim/index.js';
import { canvas } from './textures.ts';

/** 친구 이름에는 Pretendard에 없는 글자도 온다. 한 이름 안에서 글꼴이 섞이지 않게 기기의 글꼴로 */
const PLAIN = "'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const FONT = `'Pretendard Variable', Pretendard, ${PLAIN}`;
// 색은 놀게더 홈과 같게 (src/page.css). 밝은 방에서도 글이 읽히게 판은 비치지 않는다
const PANEL = '#161A1C';
/** 어두운 방에서도 판의 끝이 보이게 */
const EDGE = '#465054';
const FIELD = '#2B3336';
const INK = '#F2F5F4';
const SUB = '#B4BDBB';
const MINT = '#7FDDB6';
const MINT_INK = '#0B1F18';
/** 1미터를 몇 픽셀로 그리는지 */
const PX = 2400;
const UP = new THREE.Vector3(0, 1, 0);

/** 판 위에 크게 뜨는 쪽지: 결과, 친구가 나감 */
export interface Card {
  title: string;
  /** 제목에 사람 이름이 들었다 */
  named: boolean;
  line: string;
  /** 기쁜 소식 (민트 글씨) */
  glad: boolean;
  /** 첫째 단추. id가 ''이면 눌리지 않고, null이면 없다 */
  yes: { id: string; label: string } | null;
  /** 둘째 단추: 나가기 */
  no: { id: string; label: string };
}

export interface SignText {
  turn: string;
  /** 여럿이 두거나 구경할 때: 지금 칠 사람과 그 편. 있으면 turn 대신 보인다 */
  up: { name: string; tag: string; ours: boolean } | null;
  /** 내 차례라 눈에 띄게 */
  mine: boolean;
  /** 나, 상대 */
  names: readonly [string, string];
  left: readonly [number, number];
  /** 내가 흰 돌 */
  white: boolean;
  all: number;
  card: Card | null;
  /** 친구와 두는 중 (난이도와 처음부터가 없다) */
  duo: boolean;
  level: string;
  again: string;
  quit: string;
  /** 아래에 띄우는 한 줄: 처음 하는 사람에게 하는 말, 친구 소식 (없으면 '') */
  tip: string;
  /** 그 한 줄에 사람 이름이 들었다 */
  tipNamed: boolean;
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
function word(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, most: number, align: CanvasTextAlign = 'center', plain = false): void {
  const font = (px: number): string => (plain ? `700 ${px * 0.86}px ${PLAIN}` : `700 ${px * 0.94}px ${FONT}`);
  g.font = font(size);
  const w = g.measureText(s).width;
  if (w > most) g.font = font((size * most) / w);
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y + size * 0.04);
}

function stone(g: CanvasRenderingContext2D, x: number, y: number, r: number, white: boolean, on: boolean): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  if (!on) {
    g.lineWidth = r * 0.16;
    g.strokeStyle = '#59646A';
    g.stroke();
    return;
  }
  const l = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  l.addColorStop(0, white ? '#FFFFFF' : '#6B7074');
  l.addColorStop(1, white ? '#E4E6E3' : '#08090A');
  g.fillStyle = l;
  g.fill();
  if (!white) {
    // 어두운 판 위의 검은 돌은 테두리로 보인다
    g.lineWidth = r * 0.12;
    g.strokeStyle = '#9AA5A2';
    g.stroke();
  }
}

/** 100%일 때 놓이는 모습. lean과 turn은 그때의 각도이고, up과 across는 그때 눈이 보이던 각도: 판이 달라져 눈이 다른 쪽에 있으면 그만큼 더 돌아본다 */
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
const STATUS: Spot = { far: 0.914, big: 1.22, least: 0.62, most: 2.2, lean: -0.32, up: 0.375, turn: 0, across: 0 }; // 임시값
const MENU: Spot = { far: 0.715, big: 1, least: 0.75, most: 2.4, lean: -0.75, up: 0.535, turn: -0.25, across: -0.647 }; // 임시값
const CARD: Spot = { far: 0.552, big: 1, least: 0.8, most: 1.5, lean: -0.42, up: 0.44, turn: 0, across: 0 }; // 임시값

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
    this.mesh.renderOrder = 5;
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
  /** 방의 좌표 그대로 (판과 함께 커지지 않는다) */
  readonly group = new THREE.Group();
  private readonly status = new Panel(0.4, 0.105, []);
  private readonly menu = new Panel(0.15, 0.172, [
    ['again', 0.01, 0.01, 0.13, 0.044],
    ['level', 0.01, 0.064, 0.13, 0.044],
    ['quit', 0.01, 0.118, 0.13, 0.044],
  ]);
  private readonly leave = new Panel(0.15, 0.064, [['quit', 0.01, 0.01, 0.13, 0.044]]);
  private readonly card = new Panel(0.32, 0.185, [
    ['quit', 0.018, 0.115, 0.13, 0.052],
    ['again', 0.158, 0.115, 0.144, 0.052],
    ['only', 0.08, 0.115, 0.16, 0.052],
  ]);
  private readonly tip = new Panel(EN ? 0.36 : 0.34, 0.042, []);
  private readonly none: readonly Plate[] = [];
  private pop = 0;
  private now: SignText | null = null;
  private readonly able: Plate[] = [];
  private readonly all: readonly Panel[];
  private laid = -1;
  private readonly v = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor() {
    this.all = [this.status, this.menu, this.leave, this.card, this.tip];
    this.group.add(...this.all.map((p) => p.mesh));
    // 글꼴은 글자 묶음마다 따로 받아진다: 새 묶음이 올 때마다 다시 그려야 몇 글자만 다른 글꼴로 남지 않는다
    document.fonts?.addEventListener('loadingdone', this.redo);
    // 글꼴의 목록(index.html의 #font)이 표지판보다 늦게 올 수도 있다
    this.study();
    document.getElementById('font')?.addEventListener('load', this.study);
  }

  private readonly study = (): void => {
    this.redo();
    if (EN) return this.learn("ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?:,.'·…");
    this.learn('나 컴퓨터 내 차례 생각 중 처음부터 다시 하기 난이도 쉬움 보통 어려움 나가기 나갈까요? 한 번 더 눌러요 이겼어요! 졌어요 무승부! 0123456789');
    this.learn('우리 편 상대 편 검은 돌 흰 돌 구경하는 중이에요 빼고 하기 이 이겼어요!');
    this.learn('친구를 기다리는 중 친구 차례 연결 중 친구가 잠시 나갔어요 오고 있어요 바늘이 가운데일 때 놓아요 안 와요 더 기다리기 한 판 더 하재요 게임이 끝났어요 대기실로 방이 사라졌어요 다른 창에서 하고 있어요');
  };

  private readonly redo = (): void => this.all.forEach((p) => p.forget());
  /** 이 글자들의 글꼴을 미리 받는다 */
  private learn(text: string): void {
    document.fonts?.load(`700 40px 'Pretendard Variable'`, text).then(this.redo, () => {});
  }

  /** 지금 누를 수 있는 단추들 */
  get plates(): readonly Plate[] {
    const s = this.now;
    if (!this.group.visible || !s) return this.none;
    if (!s.card) return s.duo ? this.leave.plates : this.menu.plates;
    if (this.pop <= 0.9) return this.none;
    const [quit, yes, only] = this.card.plates;
    this.able.length = 0;
    quit!.id = only!.id = s.card.no.id;
    this.able.push(s.card.yes ? quit! : only!);
    if (s.card.yes?.id) {
      yes!.id = s.card.yes.id;
      this.able.push(yes!);
    }
    return this.able;
  }

  /** 판이 움직였을 때만 다시 놓는다: 고개를 움직여도 표지판은 가만히 있다 */
  lay(table: Table, head: THREE.Vector3): void {
    if (this.laid === table.version) return;
    this.laid = table.version;
    const { side, scale } = table;
    const thick = BOARD.thick * scale;
    // 뒤 끝의 너머. 도움말은 그 위에 이어서
    const k = this.put(this.status, STATUS, table, head, (m, v) => table.around(v, 0, thick + 0.05 * m, side.deep + 0.08 * m));
    const { mesh } = this.status;
    this.tip.at(this.v.setFromMatrixColumn(mesh.matrix, 1).setLength(0.1031 * k).add(mesh.position), mesh.rotation.x, mesh.rotation.y, 1.15 * k);
    // 오른쪽. 판이 넓어지면 옆으로 멀어져 고개를 돌려야 보이므로, 그만큼 뒤쪽 모서리로 물러나며 판에 가리지 않게 올라온다
    const wide = THREE.MathUtils.smoothstep(side.deep, 0.5, 0.85); // 임시값
    const deep = THREE.MathUtils.lerp(Math.min(0.22, side.deep / 2), side.deep, wide);
    this.put(this.menu, MENU, table, head, (m, v) => table.around(v, side.right + 0.12 * m, 0.075 * m + (thick + 0.03 * m) * wide, deep));
    this.put(this.leave, MENU, table, head, (m, v) => table.around(v, side.right + 0.12 * m, 0.05 * m + thick * wide, deep));
    // 판 위
    this.put(this.card, CARD, table, head, (m, v) => table.around(v, 0, thick + 0.15 * m, Math.min(0.23, side.deep * 0.46)));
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

  update(dt: number, s: SignText, hot: string): void {
    this.now = s;
    const { card } = s;
    this.pop = card ? Math.min(1, this.pop + dt * 3.2) : 0;
    const k = this.pop;
    this.card.mesh.visible = k > 0;
    this.card.mesh.scale.setScalar(this.card.big * (k < 1 ? 1 + 1.9 * (k - 1) ** 3 + 0.9 * (k - 1) ** 2 : 1));
    this.status.mesh.visible = !card;
    this.menu.mesh.visible = !card && !s.duo;
    this.leave.mesh.visible = !card && s.duo;

    const { up } = s;
    this.status.draw(`${s.turn}|${up?.name}|${up?.tag}|${s.mine}|${s.left}|${s.names}|${s.white}`, (g, w, h) => {
      board(g, w, h, 54);
      // 편이 있으면 양쪽 글이 짧아서("우리", "상대") 이름이 넓게 들어간다
      // 영어는 차례의 글이 길다 (Computer's turn): 이름 사이의 빈 데까지 넓게
      const wide = up?.tag ? 620 : tr(344, 412);
      const most = up?.tag ? tr(110, 118) : tr(240, 222);
      round(g, (w - wide) / 2, 26, wide, 96, 48, s.mine ? MINT : FIELD);
      word(g, up ? `${up.tag ? `${up.tag} · ` : ''}${tr(`${up.name} 차례`, `${up.name}'s turn`)}` : s.turn, w / 2, 74, 58, s.mine ? MINT_INK : up?.ours ? MINT : INK, wide - 34, 'center', !!up);
      s.names.forEach((name, who) => {
        const dir = who === 0 ? 1 : -1;
        const x = who === 0 ? 44 : w - 44;
        word(g, name, x, 74, 46, INK, most, who === 0 ? 'left' : 'right', s.duo);
        for (let i = 0; i < s.all; i++) stone(g, x + dir * (28 + i * 68), 180, 27, (who === 1) !== s.white, i < s.left[who]!);
      });
    });
    this.tip.mesh.visible = s.tip !== '' && !card;
    if (s.tip) {
      this.tip.draw(s.tip, (g, w, h) => {
        board(g, w, h, h / 2 - 2);
        word(g, s.tip, w / 2, h / 2, 50, INK, w - 70, 'center', s.tipNamed);
      });
    }
    const names: Record<string, string> = { again: s.again, level: s.level, quit: s.quit };
    this.menu.draw(`${s.again}|${s.level}|${s.quit}|${hot}`, (g, w, h, at) => {
      board(g, w, h, 40);
      for (const id of ['again', 'level', 'quit']) {
        const [x, y, bw, bh] = at(id);
        const on = hot === id;
        round(g, x, y, bw, bh, 26, on ? MINT : FIELD);
        word(g, names[id]!, x + bw / 2, y + bh / 2, 46, on ? MINT_INK : id === 'quit' ? SUB : INK, bw - 36);
      }
    });
    this.leave.draw(`${s.quit}|${hot}`, (g, w, h, at) => {
      board(g, w, h, 40);
      const [x, y, bw, bh] = at('quit');
      const on = hot === 'quit';
      round(g, x, y, bw, bh, 26, on ? MINT : FIELD);
      word(g, s.quit, x + bw / 2, y + bh / 2, 46, on ? MINT_INK : SUB, bw - 36);
    });
    if (!card) return;
    const { yes } = card;
    this.card.draw(`${card.title}|${card.line}|${card.no.label}|${yes?.id}|${yes?.label}|${hot}`, (g, w, h, at) => {
      board(g, w, h, 60);
      word(g, card.title, w / 2, card.line ? 112 : 140, 118, card.glad ? MINT : INK, w - 80, 'center', card.named);
      word(g, card.line, w / 2, 220, 46, SUB, w - 80, 'center', s.duo);
      const button = (key: string, label: string, fill: string, color: string): void => {
        const [x, y, bw, bh] = at(key);
        round(g, x, y, bw, bh, 36, fill);
        word(g, label, x + bw / 2, y + bh / 2, 58, color, bw - 40);
      };
      button(yes ? 'quit' : 'only', card.no.label, hot === card.no.id ? '#46535A' : FIELD, hot === card.no.id ? INK : SUB);
      if (yes) button('again', yes.label, !yes.id ? '#1F2527' : hot === yes.id ? '#C4F5E1' : MINT, yes.id ? MINT_INK : SUB);
    });
  }
}
