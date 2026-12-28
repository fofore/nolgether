// 혼합현실에서 판 곁에 서는 표지판. 뒤: 이름과 센 수. 오른쪽: 단추. 단계 깨기면 뒤에 단계와 목표와 남은 횟수, 겨루기면 뒤에 두 이름과 시간, 왼쪽에 상대의 작은 판. 끝나면 뒤에 결과 쪽지. 글과 단추의 크기는 판을 따라가지 않고, 눈에 보이는 크기가 늘 비슷하다. (알까기의 표지판에서 옮겨 옴)
import * as THREE from 'three';
import { EN, tr } from '../../../../shared/lang.js';
import type { Table } from '../../../../shared/table/index.ts';
import { BOARD } from '../../dragon/numbers.ts';
import { NAME, type Climb, type Goal } from '../../climb/climb.ts';
import { DONE, drawGift } from '../../climb/gift.ts';
import type { Icons } from '../../climb/icons.ts';
import type { Bag, Chip, Prize } from '../../climb/pack.ts';
import type { Tour } from '../../climb/tour.ts';
import { HURRY, clock } from '../../duel/hud.ts';
import type { Match, Player } from '../../duel/match.ts';
import type { Mini } from '../../duel/mini.ts';
import { sceneIn, shapesIn } from '../../help/art.ts';
import { DEEDS, SHAPES } from '../../help/deeds.ts';
import { LESSONS } from '../../lessons.js';
import { CLIMB } from '../../numbers.js';
import type { Special } from '../../sim/kinds.js';
import { STAGES } from '../../stages.js';
import { ROOM } from '../rope.ts';

type MenuId = 'again' | 'help' | 'sound' | 'quit';
/** 쪽지에서 바로 고르는 것: 가진 아이템, 상자 셋 */
export type PickId = `use-${Special}` | `box-${number}`;
export type SignId = MenuId | PickId;
export const picks = (id: SignId): id is PickId => id.startsWith('use-') || id.startsWith('box-');
export interface SignText {
  count: number;
  again: string;
  help: string;
  sound: string;
  quit: string;
  /** 처음 하는 사람에게 하는 말 (없으면 '') */
  tip: string;
  /** 겨루는 중이면 그 판과 상대의 작은 판 */
  match: Match | null;
  mini: Mini | null;
  /** 단계를 깨는 중이면 그 판과 목표의 그림 */
  climb: Climb | null;
  /** 튜토리얼을 하는 중이면 그 진행 */
  tour: Tour | null;
  /** 신비한 동물 도움말을 세워 두었나 */
  helped: boolean;
  icons: Icons;
  card: Card | null;
}
/** 무엇을 하는 중인가에 따라 다르게 놓는다 */
export type Way = '' | 'duel' | 'climb';
/** 결과, 또는 끝났다는 말 */
export interface Card {
  title: string;
  rows: { name: string; color: string; value: string; me: boolean }[];
  /** 단계 깨기: 못 채운 목표. soft = 이긴 것이 아니다 */
  goals?: Goal[];
  /** 단계를 시작하기 전: 옮길 수 있는 횟수 */
  moves?: number;
  soft?: boolean;
  /** 가진 아이템 */
  pack?: Bag;
  /** 상자 셋 */
  prize?: Prize;
  yes: { label: string; off: boolean } | null;
  no: string;
}

const FONT = "'Pretendard Variable', Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const PANEL = '#161A1C';
/** 어두운 방에서도 판의 끝이 보이게 */
const EDGE = '#465054';
const FIELD = '#2B3336';
const INK = '#F2F5F4';
const SUB = '#B4BDBB';
const MINT = '#7FDDB6';
const MINT_INK = '#0B1F18';
const RED = '#FF9C93';
/** 고르는 것을 가리켰을 때, 골랐을 때의 바탕 */
const LIFT = '#40494D';
const CHOSEN = '#1D332B';
/** 아직 가리키지 않은 [한 판 더]: 가리키면 밝아진다 */
const MINT_DIM = '#5FB994';
/** 미리 받아 둘 글자: 영어 */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 ×:/.,!?\'°%';
/** 1미터를 몇 픽셀로 */
const PX = 2400;
const UP = new THREE.Vector3(0, 1, 0);

/** 100%일 때 놓이는 모습. lean과 turn은 그때의 각도, up과 across는 그때 눈이 보이던 각도 */
interface Spot {
  /** 눈까지의 거리: 이보다 멀면 그만큼 크게, 가까우면 작게 */
  far: number;
  least: number;
  most: number;
  lean: number;
  up: number;
  turn: number;
  across: number;
}
const COUNT: Spot = { far: 0.92, least: 0.62, most: 2.2, lean: -0.34, up: 0.4, turn: 0, across: 0 }; // 임시값
const MENU: Spot = { far: 0.75, least: 0.75, most: 2.4, lean: -0.72, up: 0.6, turn: -0.25, across: -0.5 }; // 임시값

/** 겨루기: 상대의 작은 판은 왼쪽에. 단추와 마주 보게 */
const MINI: Spot = { ...MENU, turn: 0.25, across: 0.5 };

/** 도움말도 왼쪽에. 겨루기면 상대의 작은 판 위에 */
const HELP: Spot = { ...MINI, across: 0.55 }; // 임시값
/** 도움말의 한 줄: 동물 하나 */
const ROW = 0.078;

/** 네모난 단추 (표지판의 왼쪽 위에서, 방의 미터) */
interface Plate {
  id: SignId;
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 단계 깨기의 목표 하나가 차지하는 너비와 그림의 크기 */
const SLOT = { w: 0.106, pic: 0.05, y: 0.111 } as const;
const WIDE = 0.13;
/** 아이템 하나, 상자 하나의 자리 */
const CHIP = { w: 0.073, h: 0.068, gap: 0.008, pic: 0.044 } as const; // 임시값
const GIFTS = { size: 0.104, step: 0.106, y: 0.09 } as const; // 임시값
const stack = (ids: readonly MenuId[]): Plate[] => ids.map((id, i) => ({ id, x: 0.01, y: 0.01 + i * 0.054, w: WIDE, h: 0.044 }));
type Word = (s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign, weight?: number, most?: number) => number;
type Box = (x: number, y: number, w: number, h: number, r: number, fill: string) => void;

/** 종이에 미터로 그린다 */
function drawn(g: CanvasRenderingContext2D, paint: () => void): void {
  g.save();
  g.scale(PX, PX);
  g.imageSmoothingQuality = 'high';
  paint();
  g.restore();
}

class Panel {
  /** 지금 누를 수 있는 단추 */
  plates: readonly Plate[];
  readonly inverse = new THREE.Matrix4();
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly map: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  private last = '';

  constructor(w: number, h: number, plates: readonly Plate[] = []) {
    [this.w, this.h] = [w, h];
    this.plates = plates;
    const c = document.createElement('canvas');
    c.width = Math.round(w * PX);
    c.height = Math.round(h * PX);
    this.g = c.getContext('2d')!;
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.map, transparent: true, toneMapped: false }));
    this.mesh.renderOrder = 5;
    this.mesh.matrixAutoUpdate = false;
  }
  /** key가 달라졌을 때만 다시 그린다 */
  draw(key: string, paint: (box: Box, word: Word, g: CanvasRenderingContext2D) => void): void {
    if (key === this.last) return;
    this.last = key;
    const { g, w, h } = this;
    const box = (x: number, y: number, bw: number, bh: number, r: number, fill: string): void => {
      g.beginPath();
      g.roundRect(x * PX, y * PX, bw * PX, bh * PX, r * PX);
      g.fillStyle = fill;
      g.fill();
    };
    g.clearRect(0, 0, w * PX, h * PX);
    box(0.0008, 0.0008, w - 0.0016, h - 0.0016, 0.018, EDGE);
    box(0.0025, 0.0025, w - 0.005, h - 0.005, 0.0164, PANEL);
    paint(box, (s, x, y, size, color, align = 'center', weight = 700, most = 9) => {
      g.font = `${weight} ${size * PX}px ${FONT}`;
      // 긴 이름은 자리에 맞게 줄인다
      const long = g.measureText(s).width / PX;
      if (long > most) g.font = `${weight} ${((size * most) / long) * PX}px ${FONT}`;
      g.textAlign = align;
      g.textBaseline = 'middle';
      g.fillStyle = color;
      g.fillText(s, x * PX, (y + size * 0.04) * PX);
      return g.measureText(s).width / PX;
    }, g);
    this.map.needsUpdate = true;
  }
  forget(): void {
    this.last = '';
  }
}

/** "남은 횟수 26번"을 오른쪽 끝에 맞춰 한 줄로 (영어는 "Moves left 26") */
function moves(word: Word, label: string, n: number, right: number, ink: string): void {
  const x = EN ? right : right - 0.006 - word('번', right, 0.041, 0.0175, SUB, 'right', 500);
  const w = word(String(n), x, 0.036, 0.042, ink, 'right', 800);
  word(label, x - w - 0.009, 0.041, 0.0175, SUB, 'right', 500);
}
/** 민트 동그라미 안의 체크 */
function tick(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const at = (dx: number, dy: number): [number, number] => [(x + dx * r) * PX, (y + dy * r) * PX];
  g.fillStyle = MINT;
  g.beginPath();
  g.arc(x * PX, y * PX, r * PX, 0, 7);
  g.fill();
  g.strokeStyle = MINT_INK;
  g.lineWidth = r * 0.27 * PX;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...at(-0.42, 0.04));
  g.lineTo(...at(-0.09, 0.37));
  g.lineTo(...at(0.45, -0.32));
  g.stroke();
}
export class Signs {
  /** 방의 좌표 그대로 */
  readonly group = new THREE.Group();
  /** 센 수가 적힌 자리 (방): 떠나는 빛이 이리로 간다 */
  readonly home = new THREE.Vector3();
  private readonly count = new Panel(0.27, 0.088);
  private readonly menu = new Panel(WIDE + 0.02, 0.226, stack(['again', 'help', 'sound', 'quit']));
  private readonly tip = new Panel(0.3, 0.042);
  // ── 겨루기
  private readonly versus = new Panel(0.36, 0.1);
  private readonly less = new Panel(WIDE + 0.02, 0.172, stack(['help', 'sound', 'quit']));
  private readonly far = new Panel(0.146, 0.186);
  private readonly number = new Panel(0.17, 0.12);
  private readonly card = new Panel(0.34, 0.196);
  /** 아이템 줄이나 상자 셋이 있는 쪽지 */
  private readonly tall = new Panel(0.34, 0.286);
  // ── 단계 깨기
  private readonly climb = new Panel(0.36, 0.148);
  private readonly help = new Panel(0.366, 0.02 + ROW * DEEDS.length);
  private readonly all = [this.help, this.climb, this.count, this.menu, this.tip, this.versus, this.less, this.far, this.number, this.card, this.tall];
  private laid = '';
  private duel = false;
  private climbs = false;
  /** 낙엽이 오는 곳 (방): 상대의 작은 판 */
  readonly gate = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor() {
    this.group.add(...this.all.map((p) => p.mesh));
    // 글꼴은 글자 묶음마다 따로 받아진다: 올 때마다 다시 그린다
    const redo = (): void => this.all.forEach((p) => p.forget());
    document.fonts?.addEventListener('loadingdone', redo);
    void document.fonts?.load(`700 40px 'Pretendard Variable'`, (EN ? LETTERS : '동물 퍼즐 깨기 치운 동물 처음부터 정말 다시? 소리 켬 끔 나가기 나갈까요? 동물을 꼬집어 옆으로 밀어요 방아쇠로 집어 이겼어요! 비겼어요! 졌지만 잘했어요! 한 판 더 같이 친구를 기다리는 중 다시 연결하는 중 게임이 끝났어요 대기실로 다른 창에서 하고 있어요 잠시 나갔어요 컴퓨터 시작! 나 단계 남은 번 완료! 다음 조금만 더! 모두 깼어요! 도움말 닫기 튜토리얼 건너뛰기 준비 끝! 하기 한 번 아이템을 쓸까요? 횟수가 안 줄어요 받았어요! 깬 단계만큼 드려요 아이템 상자를 골라요 백호를 용을 불사조를 구미호를 얻었어요! 개 0123456789:/') + STAGES.map((s) => s.tip ?? '').join('') + DEEDS.map((d) => d.make + d.does + NAME[d.k]).join('') + LESSONS.flatMap((l) => l.acts.map((a) => a.say + a.then)).join('')).then(redo, () => {});
  }

  /** 판이 움직였을 때만 다시 놓는다: 고개를 움직여도 가만히 있다 */
  lay(table: Table, head: THREE.Vector3, way: Way = ''): void {
    const key = `${table.version}${way}`;
    if (this.laid === key) return;
    this.laid = key;
    const duel = (this.duel = way === 'duel');
    const climbs = (this.climbs = way === 'climb');
    const { side, scale } = table;
    const thick = BOARD.top * scale;
    // 뒤 끝의 너머. 맨 뒷줄 동물의 머리에 가리지 않게 살짝 위로
    // 겨루기면 그 앞에 밧줄이 있다: 밧줄의 동물 너머로
    const [deepest, over] = duel ? [side.deep + (ROOM.gap + ROOM.over) * scale, (ROOM.up + 0.03) * scale] : [side.deep, 0.03 * scale];
    const back = (p: Panel, half: number): void => this.put(p, COUNT, table, head, (m, v) => table.around(v, 0, thick + over + half * m, deepest + 0.06 * m));
    const sign = duel ? this.versus : climbs ? this.climb : this.count;
    back(sign, duel ? 0.053 : climbs ? 0.077 : 0.045);
    const c = sign.mesh;
    this.place(this.tip, this.v.setFromMatrixColumn(c.matrix, 1).multiplyScalar(duel ? 0.079 : climbs ? 0.105 : 0.075).add(c.position), c.rotation.x, c.rotation.y, c.scale.x);
    this.home.set(-0.02, -0.012, 0.004).applyMatrix4(c.matrix);
    if (climbs) {
      back(this.card, 0.1);
      back(this.tall, 0.146);
    }
    if (duel) {
      back(this.card, 0.1);
      this.place(this.number, this.v.setFromMatrixColumn(c.matrix, 1).multiplyScalar(0.125).add(c.position), c.rotation.x, c.rotation.y, c.scale.x);
    }
    // 오른쪽. 판이 넓어지면 뒤쪽 모서리로 물러나며 올라온다: 고개를 크게 돌리지 않아도 보인다
    const wide = THREE.MathUtils.smoothstep(side.deep, 0.5, 0.95); // 임시값
    const deep = THREE.MathUtils.lerp(side.deep * 0.52, side.deep, wide);
    for (const p of [this.menu, this.less]) this.put(p, MENU, table, head, (m, v) => table.around(v, side.right + 0.115 * m, (0.075 + (p.h - 0.172) * 0.4) * m + (thick + 0.03 * m) * wide, deep));
    this.put(this.help, HELP, table, head, (m, v) => table.around(v, -side.left - 0.215 * m, (duel ? 0.36 : 0.15) * m + (thick + 0.03 * m) * wide, deep));
    if (duel) {
      this.put(this.far, MINI, table, head, (m, v) => table.around(v, -side.left - 0.11 * m, 0.09 * m + (thick + 0.03 * m) * wide, deep));
      this.gate.set(0, -0.012, 0.01).applyMatrix4(this.far.mesh.matrix);
    }
    for (const p of this.all) p.inverse.copy(p.mesh.matrix).invert();
  }
  private put(p: Panel, s: Spot, table: Table, head: THREE.Vector3, where: (m: number, v: THREE.Vector3) => THREE.Vector3): void {
    const { v, eye } = this;
    // 크기에 따라 자리가, 자리에 따라 크기가 조금 달라진다: 두 번이면 넉넉하다
    let m = 1;
    for (let i = 0; i < 2; i++) m = Math.min(s.most, Math.max(s.least, head.distanceTo(where(m, v)) / s.far));
    where(m, v);
    eye.subVectors(head, v).applyAxisAngle(UP, -table.yaw);
    const flat = Math.hypot(eye.x, eye.z);
    const lean = s.lean - (Math.atan2(eye.y, flat) - s.up);
    const turn = flat > 0.1 ? s.turn + Math.max(-0.9, Math.min(0.9, Math.atan2(eye.x, eye.z) - s.across)) : s.turn;
    this.place(p, v, Math.max(-1.3, Math.min(0.6, lean)), table.yaw + turn, m);
  }
  private place(p: Panel, at: THREE.Vector3, lean: number, turn: number, big: number): void {
    p.mesh.position.copy(at);
    p.mesh.rotation.set(lean, turn, 0, 'YXZ');
    p.mesh.scale.setScalar(big);
    p.mesh.updateMatrix();
    p.mesh.matrixWorldNeedsUpdate = true;
  }

  update(s: SignText, hot: SignId | ''): void {
    const { match: m, climb: c, tour: t, card } = s;
    const duel = this.duel && m !== null;
    const climbs = !duel && this.climbs && (c !== null || t !== null);
    const done = climbs && card !== null;
    this.count.mesh.visible = !duel && !climbs;
    this.climb.mesh.visible = climbs && !card;
    this.menu.mesh.visible = !duel && !done;
    this.versus.mesh.visible = duel && !card;
    this.less.mesh.visible = duel && !card;
    this.far.mesh.visible = duel;
    this.help.mesh.visible = s.helped && !card;
    if (this.help.mesh.visible) this.drawHelp(s.icons);
    const tall = !!(card?.pack || card?.prize);
    this.card.mesh.visible = ((duel && card !== null) || done) && !tall;
    this.tall.mesh.visible = done && tall;
    const count = duel && !card ? m.count : null;
    this.number.mesh.visible = count !== null;
    this.tip.mesh.visible = s.tip !== '' && count === null && !card;
    if (this.tip.mesh.visible) this.tip.draw(s.tip, (_, word) => word(s.tip, this.tip.w / 2, this.tip.h / 2, 0.0185, INK, 'center', 700, this.tip.w - 0.03));
    if (duel) {
      if (card) this.drawCard(card, hot, s.icons);
      else this.drawVersus(m);
      if (count !== null) this.number.draw(`${count}`, (_, word) => word(count ? String(count) : tr('시작!', 'Go!'), this.number.w / 2, this.number.h / 2, count ? 0.1 : 0.056, count ? INK : MINT, 'center', 800));
      this.drawFar(m, s.mini);
    } else if (climbs) {
      if (card) this.drawCard(card, hot, s.icons);
      else if (t) this.drawTour(t, s.icons);
      else this.drawClimb(c!, s.icons);
    } else
      this.count.draw(`${s.count}`, (_, word) => {
        word(tr('동물 퍼즐 깨기', 'Animal Match'), 0.018, 0.026, 0.0165, SUB, 'left', 500);
        const w = word(tr('치운 동물', 'Matched'), 0.018, 0.058, 0.022, INK, 'left');
        word(String(s.count), 0.018 + w + 0.01, 0.0575, 0.028, MINT, 'left', 800);
      });
    const menu = duel ? this.less : this.menu;
    if (menu.mesh.visible)
      menu.draw(`${s.again}${s.help}${s.sound}${s.quit}${hot}`, (box, word) => {
        for (const p of menu.plates) this.button(box, word, p, s[p.id as MenuId], hot === p.id, p.id === 'again' ? INK : SUB);
      });
  }
  private button(box: Box, word: Word, p: Plate, label: string, on: boolean, ink: string, fill = FIELD): void {
    box(p.x, p.y, p.w, p.h, 0.011, on ? MINT : fill);
    word(label, p.x + p.w / 2, p.y + p.h / 2, 0.019, on ? MINT_INK : ink, 'center', 700, p.w - 0.012);
  }
  /** 단계 깨기: i번째 목표의 그림이 놓인 자리 (방). 떠난 동물의 빛이 이리로 간다 */
  goal(i: number, n: number, out: THREE.Vector3): THREE.Vector3 {
    const { climb: p } = this;
    return out.set((i - n / 2) * SLOT.w + 0.006 + SLOT.pic / 2, p.h / 2 - SLOT.y, 0.004).applyMatrix4(p.mesh.matrix);
  }
  /** 몇 단계, 남은 횟수, 그 아래에 목표들 */
  private drawClimb(c: Climb, icons: Icons): void {
    const { climb: p } = this;
    p.draw(JSON.stringify([c.no, c.left, c.goals, icons.version]), (_, word, g) => {
      word(tr(`${c.no}단계`, `Level ${c.no}`), 0.02, 0.036, 0.027, INK, 'left', 800);
      moves(word, tr('남은 횟수', 'Moves left'), c.left, p.w - 0.02, c.left <= CLIMB.few ? RED : INK);
      word(tr('목표', 'Goals'), 0.02, 0.074, 0.0175, SUB, 'left', 600);
      this.goals(word, g, icons, c.goals, p.w / 2, SLOT.y);
    });
  }
  /** 몇째인지와 그 과의 그림, 그 아래에 할 말 */
  private drawTour(t: Tour, icons: Icons): void {
    const { climb: p } = this;
    p.draw(JSON.stringify(['tour', t.no, t.say, t.done, icons.version]), (box, word, g) => {
      word(`${tr('튜토리얼', 'Tutorial')} ${t.no} / ${t.last}`, 0.02, 0.034, 0.0215, INK, 'left', 800);
      const { shapes, kinds } = t.pics;
      const pic = 0.042;
      let x = p.w - 0.016;
      for (const k of [...kinds].reverse()) g.drawImage(icons.get(k), (x -= pic) * PX, (0.033 - pic / 2) * PX, pic * PX, pic * PX);
      if (shapes.length) drawn(g, () => shapesIn(g, icons, shapes, x - 0.086, 0.033 - 0.019, 0.08, 0.038, 0.017));
      box(0.012, 0.066, p.w - 0.024, 0.068, 0.012, t.done ? '#1D332B' : FIELD);
      word(t.say, p.w / 2, 0.1, 0.024, t.done ? MINT : INK, 'center', 800, p.w - 0.05);
    });
  }
  /** 신비한 동물 넷: 부르는 모양, 동물, 하는 일 */
  private drawHelp(icons: Icons): void {
    const { help: p } = this;
    p.draw(`${icons.version}`, (box, word, g) => {
      DEEDS.forEach(({ k, make, does }, i) => {
        const y = 0.01 + i * ROW;
        if (i) box(0.014, y - 0.0005, p.w - 0.028, 0.001, 0, FIELD);
        drawn(g, () => {
          shapesIn(g, icons, SHAPES[k], 0.014, y + 0.005, 0.104, 0.046, 0.021);
          g.drawImage(icons.get(k), 0.126, y + 0.003, 0.052, 0.052);
          sceneIn(g, icons, k, undefined, 0.19, y + 0.006, ROW - 0.012);
        });
        word(make, 0.066, y + 0.063, 0.0142, INK, 'center', 600, 0.106);
        word(NAME[k], 0.152, y + 0.063, 0.0165, INK, 'center', 800);
        word(does, 0.256, y + ROW / 2, 0.0142, INK, 'left', 600, p.w - 0.264);
      });
    });
  }
  private goals(word: Word, g: CanvasRenderingContext2D, icons: Icons, list: readonly Goal[], x: number, y: number): void {
    list.forEach(({ k, left }, i) => {
      const at = x + (i - list.length / 2) * SLOT.w + 0.006;
      g.globalAlpha = left ? 1 : 0.55;
      g.drawImage(icons.get(k), at * PX, (y - SLOT.pic / 2) * PX, SLOT.pic * PX, SLOT.pic * PX);
      g.globalAlpha = 1;
      const n = at + SLOT.pic + 0.005;
      if (left) return void word(String(left), n, y, 0.028, INK, 'left', 800, 0.042);
      tick(g, n + 0.013, y, 0.013);
    });
  }
  /** 두 이름과 당긴 힘, 가운데에 남은 시간. 밧줄의 양끝과 같은 쪽에 */
  private drawVersus(m: Match): void {
    const { versus: p } = this;
    const [time, late] = [clock(m.left), m.left > 0 && m.left <= HURRY];
    p.draw(JSON.stringify([m.me, m.foe, time]), (_, word, g) => {
      const side = (who: Player, left: boolean): void => {
        const x = left ? 0.02 : p.w - 0.02;
        g.fillStyle = who.color;
        g.beginPath();
        g.arc((left ? x + 0.005 : x - 0.005) * PX, 0.032 * PX, 0.005 * PX, 0, 7);
        g.fill();
        const align = left ? 'left' : 'right';
        word(who.name, left ? x + 0.015 : x - 0.015, 0.032, 0.0185, INK, align, 600, 0.095);
        word(who.note || String(who.sum), x, 0.068, who.note ? 0.016 : 0.028, who.note ? SUB : INK, align, who.note ? 500 : 800, 0.11);
      };
      side(m.me, true);
      side(m.foe, false);
      word(time, p.w / 2, 0.05, 0.04, late ? RED : INK, 'center', 800);
    });
  }
  private drawFar(m: Match, mini: Mini | null): void {
    if (!mini) return;
    mini.paint(m.picture);
    const { far: p } = this;
    p.draw(`${m.foe.name}${m.foe.color}${mini.version}`, (_, word, g) => {
      g.fillStyle = m.foe.color;
      g.beginPath();
      g.arc(0.016 * PX, 0.0185 * PX, 0.0045 * PX, 0, 7);
      g.fill();
      word(m.foe.name, 0.0255, 0.0185, 0.0165, INK, 'left', 600, p.w - 0.036);
      g.save();
      g.beginPath();
      g.roundRect(0.01 * PX, 0.034 * PX, 0.126 * PX, 0.144 * PX, 0.006 * PX);
      g.clip();
      g.drawImage(mini.canvas, 0.01 * PX, 0.034 * PX, 0.126 * PX, 0.144 * PX);
      g.restore();
    });
  }
  private drawCard(c: Card, hot: SignId | '', icons: Icons): void {
    const { pack, prize } = c;
    const p = pack || prize ? this.tall : this.card;
    const [y, h, w] = [p.h - 0.056, 0.044, p.w - 0.024];
    const half = (w - 0.008) / 2;
    p.plates = c.yes ? [{ id: 'quit', x: 0.012, y, w: half, h }, ...(c.yes.off ? [] : [{ id: 'again' as const, x: 0.02 + half, y, w: half, h }])] : [{ id: 'quit', x: 0.012, y, w, h }];
    const some = c.rows.length > 0 || !!c.goals?.length || p === this.tall;
    const [chips, gifts] = [pack ? this.chips(pack.chips, p.w / 2, c.goals ? 0.152 : 0.118) : [], prize ? [0, 1, 2].map((i): Plate => ({ id: `box-${i}`, x: p.w / 2 + (i - 1) * GIFTS.step - GIFTS.size / 2, y: GIFTS.y, w: GIFTS.size, h: GIFTS.size })) : []];
    if (pack?.use) p.plates = [...p.plates, ...chips.filter((_, i) => !pack.chips[i]!.off)];
    if (prize && prize.picked < 0) p.plates = [...p.plates, ...gifts];
    // 열리는 동안만 자꾸 다시 그린다
    const beat = prize && [prize.picked, Math.round(Math.min(prize.t, DONE) * 30)];
    p.draw(JSON.stringify([{ ...c, prize: beat }, hot, icons.version]), (box, word, g) => {
      if (c.moves) {
        word(c.title, 0.024, 0.036, 0.031, INK, 'left', 800);
        moves(word, tr('횟수', 'Moves'), c.moves, p.w - 0.024, MINT);
      } else word(c.title, p.w / 2, some ? 0.034 : 0.072, 0.031, c.yes && !c.soft ? MINT : INK, 'center', 800, w);
      if (c.goals) this.goals(word, g, icons, c.goals, p.w / 2, 0.092);
      c.rows.forEach((r, i) => {
        const at = 0.07 + i * 0.033;
        if (r.me) box(0.012, at - 0.015, w, 0.03, 0.008, FIELD);
        g.fillStyle = r.color;
        g.beginPath();
        g.arc(0.028 * PX, at * PX, 0.005 * PX, 0, 7);
        g.fill();
        word(r.name, 0.04, at, 0.0185, INK, 'left', 600, 0.17);
        word(r.value, p.w - 0.024, at, 0.0195, i ? INK : MINT, 'right', 800);
      });
      if (pack) {
        const at = chips[0]!.y - (c.goals ? 0.016 : 0.03);
        if (pack.plus) {
          word(pack.say, 0.024, at, 0.0185, INK, 'left', 700, w / 2);
          word(pack.plus, p.w - 0.024, at, 0.0165, MINT, 'right', 600, w / 2);
        } else word(pack.say, p.w / 2, at, 0.0185, INK, 'center', 700, w);
        pack.chips.forEach((o, i) => this.chip(box, word, g, icons, o, chips[i]!, hot === chips[i]!.id));
      }
      if (prize) {
        word(prize.say, p.w / 2, 0.072, 0.0205, prize.k ? INK : SUB, 'center', 700, w);
        gifts.forEach(({ id, x, y: top }, i) => {
          const [mine, on] = [i === prize.picked, hot === id];
          if (on) box(x, top, GIFTS.size, GIFTS.size, 0.014, LIFT);
          g.globalAlpha = prize.picked >= 0 && !mine ? 0.3 : 1;
          drawGift(g, icons, x * PX, top * PX, GIFTS.size * PX, mine ? prize.t : -1, mine ? prize.k : null);
          g.globalAlpha = 1;
        });
      }
      const quit = p.plates[0];
      const again = p.plates.find((o) => o.id === 'again');
      this.button(box, word, quit!, c.no, hot === 'quit', SUB);
      if (!c.yes) return;
      const wait = prize && prize.picked < 0; // 아직 안 연 상자가 먼저 눈에 띄게
      if (again) this.button(box, word, again, c.yes.label, hot === 'again', wait ? INK : MINT_INK, wait ? FIELD : MINT_DIM);
      else word(c.yes.label, 0.02 + half * 1.5, y + h / 2, 0.018, SUB, 'center', 600, half - 0.006);
    });
  }
  /** 가진 아이템이 놓이는 자리들: 가운데로 모은다 */
  private chips(list: readonly Chip[], x: number, y: number): Plate[] {
    const { w, h, gap } = CHIP;
    return list.map(({ k }, i) => ({ id: `use-${k}`, x: x + (i - list.length / 2) * (w + gap) + gap / 2, y, w, h }));
  }
  /** 그림과 가진 수. 고른 것은 민트 테와 체크 */
  private chip(box: Box, word: Word, g: CanvasRenderingContext2D, icons: Icons, c: Chip, { x, y, w, h }: Plate, hot: boolean): void {
    g.globalAlpha = c.off ? 0.35 : 1;
    if (c.on) box(x, y, w, h, 0.012, MINT);
    box(x + 0.0025, y + 0.0025, w - 0.005, h - 0.005, 0.0098, c.on ? CHOSEN : hot ? LIFT : FIELD);
    g.drawImage(icons.get(c.k), (x + (w - CHIP.pic) / 2) * PX, (y + 0.003) * PX, CHIP.pic * PX, CHIP.pic * PX);
    word(tr(`${c.n}개`, `×${c.n}`), x + w / 2, y + 0.0555, 0.0155, c.on ? MINT : INK, 'center', 700);
    if (c.on) tick(g, x + w - 0.012, y + 0.012, 0.0095);
    g.globalAlpha = 1;
  }

  /** 지금 보이는 단추 표지판 */
  private get live(): Panel[] {
    return [this.menu, this.less, this.card, this.tall].filter((p) => p.mesh.visible);
  }
  /** 표지판 위의 점(표지판의 좌표)에 있는 단추. slack만큼 벗어나도 (방의 미터). [단추, 벗어난 만큼] */
  private at(panel: Panel, v: THREE.Vector3, slack: number): SignId | '' {
    const k = panel.mesh.scale.x;
    const [x, y] = [v.x + panel.w / 2, panel.h / 2 - v.y];
    let best: SignId | '' = '';
    let near = slack / k + 0.0001;
    for (const p of panel.plates) {
      const off = Math.max(p.y - y, y - p.y - p.h, p.x - x, x - p.x - p.w, 0);
      if (off < near) [near, best] = [off, p.id];
    }
    return best;
  }
  /** 손끝이 닿은 단추 */
  touch(p: THREE.Vector3, near: number): SignId | '' {
    for (const panel of this.live) {
      const v = this.v.copy(p).applyMatrix4(panel.inverse);
      const id = Math.abs(v.z) * panel.mesh.scale.x < near ? this.at(panel, v, near * 0.4) : '';
      if (id) return id;
    }
    return '';
  }
  /** 광선이 가리키는 단추 */
  ray(o: THREE.Vector3, dir: THREE.Vector3, slack: number): SignId | '' {
    for (const panel of this.live) {
      const v = this.v.copy(o).applyMatrix4(panel.inverse);
      const d = this.d.copy(dir).transformDirection(panel.inverse);
      if (d.z > -1e-3 || v.z < 0) continue;
      const id = this.at(panel, v.addScaledVector(d, -v.z / d.z), slack);
      if (id) return id;
    }
    return '';
  }
  centre(id: SignId, out: THREE.Vector3): THREE.Vector3 {
    for (const panel of this.live) {
      const p = panel.plates.find((q) => q.id === id);
      if (p) return out.set(p.x + p.w / 2 - panel.w / 2, panel.h / 2 - p.y - p.h / 2, 0).applyMatrix4(panel.mesh.matrix);
    }
    return out;
  }
}
