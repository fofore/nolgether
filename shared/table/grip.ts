// 판을 두 손으로 잡아 옮기고, 키우고, 기울이고, 돌리는 것 한 벌. 놀이는 이것 하나만 만들어 쓴다 (쓰는 법은 README.md).
// 셈(table, two-hands, rim), 빛과 글(view), 손마다 무엇으로 잡았는지를 잇는다. (방구석 헌터의 map-bar.ts와 input/controls.ts에서 옮겨 옴)
import { tr } from '../lang.js';
import { Vector3, type Object3D } from 'three';
import { BUZZ, PLACE, RIM, SHOW, type Buzz, type InputKind, type Place } from './numbers.ts';
import { Rim, RimSpot, type Beam } from './rim.ts';
import type { TableShape } from './shape.ts';
import { clamp, DEG, Table } from './table.ts';
import { TwoHands, type TwoHandsSink } from './two-hands.ts';
import { RimView, type Icon, type Look } from './view.ts';

/** 손 하나(또는 컨트롤러)의 지금 모습. 놀이마다 쓰는 Pincher가 그대로 맞는다 */
export interface Hand {
  /** 0 왼손, 1 오른손 */
  readonly hand: number;
  readonly kind: InputKind;
  readonly tracked: boolean;
  readonly sample: HandSample;
}
/** 방의 미터 */
export interface HandSample extends Beam {
  /** 고르는 점: 엄지와 검지 사이, 컨트롤러 앞 끝 */
  readonly px: number;
  readonly py: number;
  readonly pz: number;
  /** 움직임을 재는 점: 손은 고르는 점과 같고, 컨트롤러는 손잡이 */
  readonly mx: number;
  readonly my: number;
  readonly mz: number;
  /** 광선이 믿을 만한지 */
  readonly aims: boolean;
}

/** 플레이어가 맞춘 크기와 각도(도): 놀이가 저장한다 */
export interface Saved {
  size: number;
  tilt: number;
  turn: number;
}

export interface GripOptions {
  shape: TableShape;
  /** 100%일 때 놀이의 길이 1이 방에서 몇 미터인지 */
  base?: number;
  /** 허공에서 키우고 돌릴 때의 가운데 (놀이의 길이). 안 적으면 바닥의 가운데 */
  pivot?: readonly [number, number, number];
  place?: Partial<Place>;
  /** 기울일 수 있는 폭 (도). 안 적으면 [0, 45]: 먼 쪽이 올라온다. [-45, 0]이면 뒤로 눕는다 (앞이 트인 바구니) */
  tilt?: readonly [number, number];
  look?: Partial<Look>;
  /** 빛과 글의 renderOrder */
  order?: number;
  /** 이 손에는 지금 테두리를 내주지 않는다. byRay = 광선으로 찾는 중 */
  yields?: (s: HandSample, byRay: boolean) => boolean;
  /** hold 잡음, drop 놓음, notch 100%나 0도에 걸림, home 톡톡으로 되돌림 */
  sound?: (what: 'hold' | 'drop' | 'notch' | 'home') => void;
  pulse?: (hand: number, buzz: Buzz) => void;
  save?: (now: Saved) => void;
}

type Word = readonly [Icon, string];
const NONE: Word = ['move', ''];
type Changed = 'size' | 'tilt' | 'turn';

export class TableGrip implements TwoHandsSink {
  readonly table: Table;
  readonly hands: TwoHands;
  readonly view: RimView;
  /** 방에서의 테두리 */
  readonly rim = new Rim();
  private readonly o: GripOptions;
  private readonly where: Place;
  /** 손마다: 꼬집고 있는지, 판을 무엇으로 잡고 있는지 */
  private readonly down = [false, false];
  private readonly drag: ('' | 'pinch' | 'squeeze')[] = ['', ''];
  /** 손마다 잡았거나 잡으려는 곳 */
  private readonly spots = [new RimSpot(), new RimSpot()] as const;
  private readonly found = new RimSpot();
  private laid = -1;
  /** 스틱으로 바꾼 것과, 글이 떠 있을 남은 시간 */
  private shown: Changed = 'size';
  private shownT = 0;
  /** 손마다 테두리를 가리킨 시간 */
  private readonly stay = [0, 0];
  private last = '';
  private readonly head = new Vector3(0, 1.2, 0);
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor(o: GripOptions) {
    this.o = o;
    this.where = { ...PLACE, ...o.place };
    this.table = new Table(o.shape, o.base, o.tilt);
    this.hands = new TwoHands(this.table, this);
    if (o.pivot) this.hands.pivot.fromArray(o.pivot);
    this.view = new RimView(o.look, o.order);
  }

  // ── 자리 ──

  /** 판의 모양이 바뀜 */
  refit(shape: TableShape): void {
    this.dropAll();
    this.table.refit(shape);
  }

  /** 저장해 둔 크기와 각도로. 없거나 망가졌으면 100%, 0도. 폭을 벗어난 값은 가장 가까운 끝으로 */
  restore(saved: unknown): void {
    const { size, tilt, turn } = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
    const num = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : or);
    this.hands.arrive();
    this.table.setSize(num(size, 1));
    this.table.setTilt(num(tilt, 0) * DEG);
    this.table.setSpin(num(turn, 0) * DEG);
    this.table.update();
    this.last = JSON.stringify(this.saved);
  }
  /** 지금의 크기와 각도 */
  get saved(): Saved {
    const { size, tilt, spin } = this.table;
    const r = (v: number, k: number): number => Math.round(v * k) / k + 0;
    return { size: r(size, 1000), tilt: r(tilt / DEG, 10), turn: r(spin / DEG, 10) };
  }

  /** 판을 플레이어 앞에. (gx, gz)는 보는 쪽. 크기와 각도는 그대로 */
  place(head: Vector3, gx: number, gz: number): void {
    this.dropAll();
    this.head.copy(head);
    this.hands.place(head, gx, gz, this.where);
  }

  /** 혼합현실이 아닐 때: 100%, 0도로, 바닥의 가운데가 (x, y, z)에 오고 앞이 +z를 보게. 저장하지 않는다: 혼합현실로 돌아가면 restore를 부른다 */
  put(x: number, y: number, z: number): void {
    this.dropAll();
    Object.assign(this.table, { size: 1, tilt: 0, spin: 0 });
    this.table.bar.set(x, y, z + this.table.arm);
    this.hands.face(0);
  }

  /** 화면의 것을 판의 자리로 (자리, 방향, 크기) */
  apply(o: Object3D): void {
    this.table.apply(o);
  }

  /** 장면마다 한 번, 손들의 move 뒤에. stick = 그 손의 스틱 (컨트롤러가 아니거나 다른 것을 쥐고 있으면 null). x = 오른쪽, y = 아래가 + (gamepad.axes[2], [3] 그대로) */
  tick(real: number, head: Vector3, stick?: (hand: number) => { x: number; y: number } | null): void {
    this.head.copy(head);
    this.shownT -= real;
    for (const hand of [0, 1]) {
      const s = this.hands.moving ? null : stick?.(hand);
      const what = this.hands.stick(hand, s ? s.x : 0, s ? -s.y : 0, real);
      if (!what) continue;
      this.shown = what;
      this.shownT = SHOW.value;
    }
    this.hands.tick(real, head);
  }

  // ── 고르기 ── 놀이의 것이 언제나 먼저고, 테두리는 남는 자리다

  /** 손끝이 테두리에 바짝 붙었는지: 놀이의 것이 손끝에 하나도 안 닿았을 때, 광선으로 고르기 전에 묻는다. held = 바로 앞 장면에도 테두리를 골랐는지 */
  touches(s: HandSample, held = false): boolean {
    return this.seek(s, false, this.found) * (held ? RIM.stick : 1) < RIM.sure;
  }
  /** 테두리를 잡을 만큼 가까운지: 놀이의 것이 광선에도 하나도 안 걸렸을 때 마지막으로 묻는다 */
  reaches(s: HandSample, held = false): boolean {
    const k = held ? RIM.stick : 1;
    return this.seek(s, false, this.found) * k < 1 || (s.aims && this.seek(s, true, this.found) * k < 1);
  }

  /** 손끝이나 광선에서 가장 가까운 테두리를 out에. 1보다 작으면 잡힌다. 판 위를 짚거나 가리키고 있으면 안 잡힌다 */
  private seek(s: HandSample, byRay: boolean, out: RimSpot): number {
    if (this.o.yields?.(s, byRay)) return Infinity;
    const rim = this.lay();
    // 손이 판 위에 있으면 광선이 저쪽 끝을 스쳐도 테두리가 아니다: 판 위에서 놀다가 판이 움직이지 않게
    if (rim.over(s.px, s.py, s.pz, RIM.finger, RIM.low, RIM.high)) return Infinity;
    if (byRay) return rim.hit(s, RIM.lip) ? Infinity : rim.ray(s, RIM.ray, RIM.least, out);
    return rim.near(s.px, s.py, s.pz, out) / RIM.near;
  }
  private lay(): Rim {
    if (this.laid !== this.table.version) this.rim.lay(this.table);
    this.laid = this.table.version;
    return this.rim;
  }
  /** 이 손의 자리를 다시 재고, 테두리가 잡힐 만큼 가까운지 */
  private atRim({ hand, sample }: Hand): boolean {
    const spot = this.spots[hand as 0 | 1];
    return this.seek(sample, false, spot) * RIM.stick < 1 || this.seek(sample, true, spot) < 1;
  }

  /** 테두리를 고른 손이 짚은 곳 (방). far가 0이면 손끝으로, 아니면 광선으로 그만큼 앞. 놀이가 조준점을 그릴 때 */
  spot(p: Hand): RimSpot {
    this.atRim(p);
    return this.spots[p.hand as 0 | 1];
  }

  // ── 잡고 놓기 ──

  /** 이 손이 판을 움직이는 중이라 다른 것을 고르지 않는지. 옆 단추만 혼자 쥔 손은 아니다: 저도 모르게 쥐고 있을 때가 많다 */
  busy(hand: number): boolean {
    return this.drag[hand] !== '' && !this.idle(hand);
  }
  private idle(hand: number): boolean {
    return this.drag[hand] === 'squeeze' && this.drag[1 - hand] === '';
  }

  /** 꼬집기(방아쇠)가 시작될 때마다 맨 먼저 부른다. 거짓이면 이 손은 옆 단추로 판을 움직이는 중이니 놀이는 아무것도 하지 않는다 */
  press(hand: number, t: number): boolean {
    if (this.drag[hand] === 'squeeze') {
      if (!this.idle(hand)) return false;
      this.end(hand, t, false);
    }
    this.down[hand] = true;
    return true;
  }
  /** 놀이가 테두리를 골랐으면, press 다음에: 테두리를 잡는다 */
  hold(p: Hand, t: number): void {
    this.drag[p.hand] = 'pinch';
    this.take(p, false, t);
  }
  /** 꼬집기가 끝날 때마다. done이 거짓이면 제대로 놓은 것이 아님 */
  release(hand: number, t: number, done: boolean): void {
    this.down[hand] = false;
    if (this.drag[hand] === 'pinch') this.end(hand, t, done);
  }
  /** 컨트롤러 옆 단추(그립)를 쥐고 놓을 때마다: 어디에서든 판을 잡는다 */
  squeeze(p: Hand, on: boolean, t: number): void {
    const { hand } = p;
    if (!on) {
      if (this.drag[hand] === 'squeeze') this.end(hand, t, true);
      return;
    }
    if (this.down[hand] || this.drag[hand] || !p.tracked) return;
    this.drag[hand] = 'squeeze';
    this.take(p, true, t);
  }
  /** 손이 사라짐, 손과 컨트롤러가 바뀜 */
  drop(hand: number, t = 0): void {
    this.down[hand] = false;
    if (this.drag[hand]) this.end(hand, t, false);
  }
  /** 멈춤, 나가기 */
  dropAll(): void {
    for (const hand of [0, 1]) this.drop(hand);
    this.hands.freeze();
  }
  /** 장면마다 손마다 한 번 */
  move({ hand, tracked, sample: s }: Hand): void {
    if (tracked && this.drag[hand]) this.hands.move(hand, s.mx, s.my, s.mz);
  }

  private take(p: Hand, grip: boolean, t: number): void {
    const { hands, spots, a, b } = this;
    const { hand, sample: s } = p;
    const spot = spots[hand as 0 | 1];
    const air = !this.atRim(p) && grip;
    // 허공을 쥔 손의 빛과 글은 판 앞의 왼쪽이나 오른쪽에
    if (air) this.lay().near(...this.table.fromBar(b.set(hand ? SHOW.apart : -SHOW.apart, 0, 0)).toArray(), spot);
    hands.grab(hand, p.kind, t, a.set(s.mx, s.my, s.mz), air ? null : spot.at, !air && spot.far === 0);
    // 먼저 잡고 기다리던 손은 그동안 움직였을 수 있다: 빛과 글도 지금 있는 데로
    const other = 1 - hand;
    if (hands.moving && hands.atRim(other)) this.lay().near(...hands.spot(other, b).toArray(), spots[other as 0 | 1]);
    // 저도 모르게 허공을 한 손만 쥔 것은 소리 없이 살짝만
    if (hands.waiting(hand)) return this.o.pulse?.(hand, BUZZ.soft);
    this.o.sound?.('hold');
    // 이제 움직인다고 두 손에
    for (const h of hands.moving ? [0, 1] : [hand]) this.o.pulse?.(h, BUZZ.grab);
  }
  private end(hand: number, t: number, done: boolean): void {
    const { hands } = this;
    this.drag[hand] = '';
    if (!hands.has(hand)) return;
    if (!hands.waiting(hand)) this.o.sound?.('drop');
    hands.drop(hand, t, done);
  }

  // ── TwoHands가 알려 주는 일 ──

  notch(hand: number): void {
    this.o.sound?.('notch');
    this.o.pulse?.(hand, BUZZ.notch);
  }
  clapped(): void {
    if (this.home()) for (const hand of [0, 1]) this.o.pulse?.(hand, BUZZ.home);
  }
  /** 크기와 기울기, 돌린 각도를 처음으로. 벌써 처음이면 거짓 */
  home(): boolean {
    const { size, tilt, spin } = this.table;
    if (size === 1 && !tilt && !spin) return false;
    this.hands.home();
    this.o.sound?.('home');
    return true;
  }
  settled(): void {
    const now = JSON.stringify(this.saved);
    if (now === this.last) return;
    this.last = now;
    this.o.save?.(this.saved);
  }

  private valueOf(what: Changed): string {
    const { size, tilt, spin } = this.table;
    return what === 'size' ? `${Math.round(size * 100)}%` : what === 'tilt' ? `${tr('기울기', 'Tilt')} ${Math.round(Math.abs(tilt) / DEG)}${tr('도', '°')}` : `${tr('돌리기', 'Turn')} ${Math.round(spin / DEG) + 0}${tr('도', '°')}`;
  }

  // ── 보이기 ──

  /**
   * 장면마다 맨 나중에: 테두리의 빛과 글.
   * hover = 그 손이 지금 고른 것: 'rim' 테두리, 'other' 놀이의 것, '' 없음. busy = 놀이의 것을 쥐고 있음. on = 판이 보이는지
   */
  show(real: number, list: readonly Hand[], hover: (hand: number) => 'rim' | 'other' | '', busy: (hand: number) => boolean, on = true): void {
    const { view, hands } = this;
    this.lay();
    // 손마다 0 = 멀다, 1 = 잡을 수 있다, 2 = 잡았다
    const now = [0, 0];
    for (const p of list) {
      const near = p.tracked && hover(p.hand) === 'rim';
      // 저도 모르게 허공을 쥔 채 테두리를 가리키면, 가리킨 것으로
      if (hands.has(p.hand) && !(near && hands.waiting(p.hand))) now[p.hand] = 2;
      else if (near) now[p.hand] = 1;
    }
    // 이제 마저 잡으면 되는지: 한 손이 이미 잡았거나, 둘 다 테두리에 닿았을 때. 쉬는 손의 광선이 스친 것은 아니다
    const [l, r] = this.spots;
    const second = now[0]! > 0 && now[1]! > 0 && (hands.held > 0 || (l.far === 0 && r.far === 0));
    for (const hand of [0, 1] as const) {
      const p = list.find((v) => v.hand === hand);
      const spot = this.spots[hand];
      const state = now[hand]!;
      this.stay[hand] = state ? this.stay[hand]! + real : 0;
      const quiet = state === 2 ? hands.waiting(hand) && this.stay[hand]! > SHOW.ask : this.stay[hand]! < SHOW.dwell;
      let light = state === 2 && !quiet ? 1 : state === 1 ? 0.75 : 0;
      if (p && state < 2) {
        if (state === 1) this.atRim(p);
        else if (p.tracked && !busy(hand)) {
          // 손이 다가가는 동안에는 광선이 판 위의 무엇을 스치고 있어도 여기 테두리가 있다고 알려 준다
          if (this.seek(p.sample, false, spot) < Infinity) light = 0.55 * Math.max(0, 1 - spot.off / SHOW.close);
          if (!light && p.sample.aims && hover(hand) === '') light = 0.4 * clamp(1 - (this.seek(p.sample, true, spot) - 1) / (SHOW.beam - 1), 0, 1);
        }
      }
      this.rim.point(spot.t, spot.at);
      view.shine(hand, real, light, this.rim, spot.t);
      const [icon, word] = !p || quiet ? NONE : this.wordOf(hand, state, second);
      const at = this.a.subVectors(spot.at, this.head).setY(0);
      at.setLength(Math.min(SHOW.away, at.length())).add(spot.at).y += SHOW.up;
      view.tell(hand, real, icon, word, state === 2, at, this.head);
    }
    // 스틱으로 바꾼 값은 판 앞에
    this.table.fromBar(this.a.set(0, 0.07, 0));
    view.tell(2, real, this.shown, this.shownT > 0 && !hands.moving ? this.valueOf(this.shown) : '', true, this.a, this.head);
    view.done(on);
  }

  /** 그 손 곁에 띄울 그림과 글 */
  private wordOf(hand: number, state: number, second: boolean): Word {
    const { changing, held, moving } = this.hands;
    if (moving) {
      // 오른손에는 크기, 왼손에는 돌리거나 기울인 각도. 아직 안 바꿨으면 무엇을 할 수 있는지
      if (hand === 1) return ['size', changing ? this.valueOf('size') : tr('벌려서 크게', 'Pull to grow')];
      return changing === 'turn' || changing === 'tilt' ? [changing, this.valueOf(changing)] : ['tilt', changing ? '' : tr('들어서 기울기', 'Lift to tilt')];
    }
    if (state === 2) return ['move', tr('다른 손도 잡기', 'Add other hand')];
    if (!second) return ['move', tr('두 손으로 잡기', 'Use two hands')];
    return hand === 1 && !held ? ['size', tr('벌려서 크게', 'Pull to grow')] : ['move', tr('잡고 옮기기', 'Grab to move')];
  }
}

