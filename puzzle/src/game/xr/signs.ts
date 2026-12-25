// 혼합현실에서 판 곁에 서는 표지판. 뒤: 이름과 센 수. 오른쪽: 단추. 겨루기면 뒤에 두 이름과 시간, 왼쪽에 상대의 작은 판, 끝나면 뒤에 결과 쪽지. 글과 단추의 크기는 판을 따라가지 않고, 눈에 보이는 크기가 늘 비슷하다. (알까기의 표지판에서 옮겨 옴)
import * as THREE from 'three';
import type { Table } from '../../../../shared/table/index.ts';
import { BOARD } from '../../dragon/numbers.ts';
import { HURRY, clock } from '../../duel/hud.ts';
import type { Match, Player } from '../../duel/match.ts';
import type { Mini } from '../../duel/mini.ts';
import { ROOM } from '../rope.ts';

export type SignId = 'again' | 'sound' | 'quit';
export interface SignText {
  count: number;
  again: string;
  sound: string;
  quit: string;
  /** 처음 하는 사람에게 하는 말 (없으면 '') */
  tip: string;
  /** 겨루는 중이면 그 판과 상대의 작은 판 */
  match: Match | null;
  mini: Mini | null;
  card: Card | null;
}
/** 결과, 또는 끝났다는 말 */
export interface Card {
  title: string;
  rows: { name: string; color: string; value: string; me: boolean }[];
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
/** 아직 가리키지 않은 [한 판 더]: 가리키면 밝아진다 */
const MINT_DIM = '#5FB994';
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

/** 네모난 단추 (표지판의 왼쪽 위에서, 방의 미터) */
interface Plate {
  id: SignId;
  x: number;
  y: number;
  w: number;
  h: number;
}
const WIDE = 0.13;
const stack = (ids: readonly SignId[]): Plate[] => ids.map((id, i) => ({ id, x: 0.01, y: 0.01 + i * 0.054, w: WIDE, h: 0.044 }));
type Word = (s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign, weight?: number, most?: number) => number;
type Box = (x: number, y: number, w: number, h: number, r: number, fill: string) => void;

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

export class Signs {
  /** 방의 좌표 그대로 */
  readonly group = new THREE.Group();
  /** 센 수가 적힌 자리 (방): 떠나는 빛이 이리로 간다 */
  readonly home = new THREE.Vector3();
  private readonly count = new Panel(0.27, 0.088);
  private readonly menu = new Panel(WIDE + 0.02, 0.172, stack(['again', 'sound', 'quit']));
  private readonly tip = new Panel(0.3, 0.042);
  // ── 겨루기
  private readonly versus = new Panel(0.36, 0.1);
  private readonly less = new Panel(WIDE + 0.02, 0.118, stack(['sound', 'quit']));
  private readonly far = new Panel(0.146, 0.186);
  private readonly number = new Panel(0.17, 0.12);
  private readonly card = new Panel(0.34, 0.196);
  private readonly all = [this.count, this.menu, this.tip, this.versus, this.less, this.far, this.number, this.card];
  private laid = '';
  private duel = false;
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
    void document.fonts?.load(`700 40px 'Pretendard Variable'`, '동물 퍼즐 깨기 치운 동물 처음부터 정말 다시? 소리 켬 끔 나가기 나갈까요? 동물을 꼬집어 옆으로 밀어요 방아쇠로 집어 이겼어요! 비겼어요! 졌지만 잘했어요! 한 판 더 같이 친구를 기다리는 중 다시 연결하는 중 게임이 끝났어요 대기실로 다른 창에서 하고 있어요 잠시 나갔어요 컴퓨터 시작! 나 0123456789:').then(redo, () => {});
  }

  /** 판이 움직였을 때만 다시 놓는다: 고개를 움직여도 가만히 있다 */
  lay(table: Table, head: THREE.Vector3, duel = false): void {
    const key = `${table.version}${duel}`;
    if (this.laid === key) return;
    this.laid = key;
    this.duel = duel;
    const { side, scale } = table;
    const thick = BOARD.top * scale;
    // 뒤 끝의 너머. 맨 뒷줄 동물의 머리에 가리지 않게 살짝 위로
    // 겨루기면 그 앞에 밧줄이 있다: 밧줄의 동물 너머로
    const [deepest, over] = duel ? [side.deep + (ROOM.gap + ROOM.over) * scale, (ROOM.up + 0.03) * scale] : [side.deep, 0.03 * scale];
    const back = (p: Panel, half: number): void => this.put(p, COUNT, table, head, (m, v) => table.around(v, 0, thick + over + half * m, deepest + 0.06 * m));
    const sign = duel ? this.versus : this.count;
    back(sign, duel ? 0.053 : 0.045);
    const c = sign.mesh;
    this.place(this.tip, this.v.setFromMatrixColumn(c.matrix, 1).multiplyScalar(duel ? 0.079 : 0.075).add(c.position), c.rotation.x, c.rotation.y, c.scale.x);
    this.home.set(-0.02, -0.012, 0.004).applyMatrix4(c.matrix);
    if (duel) {
      back(this.card, 0.1);
      this.place(this.number, this.v.setFromMatrixColumn(c.matrix, 1).multiplyScalar(0.125).add(c.position), c.rotation.x, c.rotation.y, c.scale.x);
    }
    // 오른쪽. 판이 넓어지면 뒤쪽 모서리로 물러나며 올라온다: 고개를 크게 돌리지 않아도 보인다
    const wide = THREE.MathUtils.smoothstep(side.deep, 0.5, 0.95); // 임시값
    const deep = THREE.MathUtils.lerp(side.deep * 0.52, side.deep, wide);
    for (const p of [this.menu, this.less]) this.put(p, MENU, table, head, (m, v) => table.around(v, side.right + 0.115 * m, 0.075 * m + (thick + 0.03 * m) * wide, deep));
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
    const { match: m, card } = s;
    const duel = this.duel && m !== null;
    this.count.mesh.visible = !duel;
    this.menu.mesh.visible = !duel;
    this.versus.mesh.visible = duel && !card;
    this.less.mesh.visible = duel && !card;
    this.far.mesh.visible = duel;
    this.card.mesh.visible = duel && card !== null;
    const count = duel && !card ? m.count : null;
    this.number.mesh.visible = count !== null;
    this.tip.mesh.visible = s.tip !== '' && count === null && !card;
    if (this.tip.mesh.visible) this.tip.draw(s.tip, (_, word) => word(s.tip, this.tip.w / 2, this.tip.h / 2, 0.0185, INK, 'center', 700, this.tip.w - 0.03));
    if (duel) {
      if (card) this.drawCard(card, hot);
      else this.drawVersus(m);
      if (count !== null) this.number.draw(`${count}`, (_, word) => word(count ? String(count) : '시작!', this.number.w / 2, this.number.h / 2, count ? 0.1 : 0.056, count ? INK : MINT, 'center', 800));
      this.drawFar(m, s.mini);
    } else
      this.count.draw(`${s.count}`, (_, word) => {
        word('동물 퍼즐 깨기', 0.018, 0.026, 0.0165, SUB, 'left', 500);
        const w = word('치운 동물', 0.018, 0.058, 0.022, INK, 'left');
        word(String(s.count), 0.018 + w + 0.01, 0.0575, 0.028, MINT, 'left', 800);
      });
    const menu = duel ? this.less : this.menu;
    if (menu.mesh.visible)
      menu.draw(`${s.again}${s.sound}${s.quit}${hot}`, (box, word) => {
        for (const p of menu.plates) this.button(box, word, p, s[p.id], hot === p.id, p.id === 'again' ? INK : SUB);
      });
  }
  private button(box: Box, word: Word, p: Plate, label: string, on: boolean, ink: string, fill = FIELD): void {
    box(p.x, p.y, p.w, p.h, 0.011, on ? MINT : fill);
    word(label, p.x + p.w / 2, p.y + p.h / 2, 0.019, on ? MINT_INK : ink, 'center', 700, p.w - 0.012);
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
  private drawCard(c: Card, hot: SignId | ''): void {
    const { card: p } = this;
    const [y, h, w] = [p.h - 0.056, 0.044, p.w - 0.024];
    const half = (w - 0.008) / 2;
    p.plates = c.yes ? [{ id: 'quit', x: 0.012, y, w: half, h }, ...(c.yes.off ? [] : [{ id: 'again' as const, x: 0.02 + half, y, w: half, h }])] : [{ id: 'quit', x: 0.012, y, w, h }];
    p.draw(JSON.stringify([c, hot]), (box, word, g) => {
      word(c.title, p.w / 2, c.rows.length ? 0.034 : 0.072, 0.031, c.yes ? MINT : INK, 'center', 800, w);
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
      const [quit, again] = p.plates;
      this.button(box, word, quit!, c.no, hot === 'quit', SUB);
      if (!c.yes) return;
      if (again) this.button(box, word, again, c.yes.label, hot === 'again', MINT_INK, MINT_DIM);
      else word(c.yes.label, 0.02 + half * 1.5, y + h / 2, 0.018, SUB, 'center', 600, half - 0.006);
    });
  }

  /** 지금 보이는 단추 표지판 */
  private get live(): Panel[] {
    return [this.menu, this.less, this.card].filter((p) => p.mesh.visible);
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
