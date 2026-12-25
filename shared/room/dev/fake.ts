// 가짜 판: 단추를 누르면 점수가 오른다. 진짜 놀이가 RoomLink와 RoomPages를 쓰는 차례는 이것과 같다.
import { RoomLink, RoomPages, roomCode, type Key, type Table } from '../index.ts';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const key = location.pathname.split('/')[1] as Key;
const nap = key === 'nap';
const code = roomCode();

const pages = new RoomPages({
  key,
  title: nap ? '동물 낮잠' : '동물 퍼즐 깨기',
  line: nap ? '같은 동물끼리 모아 재워요' : '셋씩 모아 신비한 동물을 불러요',
  how: nap ? '옆으로 움직여 고르고 손을 떼요' : '동물을 밀어 자리를 바꿔요',
  many: nap ? '친구와 열까지' : '친구와 1:1',
  solo: nap
    ? { note: () => '최고 12,340점' }
    : { modes: [{ id: 'free', label: '혼자 놀기' }, { id: 'cpu', label: '컴퓨터와 겨루기' }], levels: [{ id: 'easy', label: '쉬움' }, { id: 'normal', label: '보통' }, { id: 'hard', label: '어려움' }], levelsFor: 'cpu' },
  onSolo: (o) => {
    console.log('혼자', JSON.stringify(o));
    pages.show('none');
  },
  onRoom: () => {
    // 진짜 놀이는 여기서 그림을 다 받은 다음에
    setTimeout(() => link!.ready(), 300);
  },
});

const link = code ? new RoomLink({ key, code }) : null;
/** 지금 하는 판. 새 판이면 처음부터 */
let game = '';
const mine = { n: 0, big: 0, out: false, done: false };

function changed(): void {
  const l = link!;
  if (l.ended && l.ended !== 'replaced') return l.toLobby(); // 혼합현실 안이면 나온 다음에
  const t = l.table;
  if (!t || l.leaving) return pages.show('gather');
  const id = `${t.started}.${t.round}`;
  if (id !== game) {
    game = id;
    // 새로 고쳤으면 서버가 아는 데서부터 (진짜 놀이는 판까지 적어 두었다가 이어 한다)
    Object.assign(mine, { n: (nap ? l.mine!.score : l.mine!.sum) ?? 0, big: l.mine!.big ?? 0, out: l.mine!.out ?? false, done: false });
  }
  pages.show(t.phase === 'gather' || !l.mine!.ready ? 'gather' : 'none');
  result(t);
}

function result(t: Table): void {
  const l = link!;
  if (!t.result) return pages.result(null);
  const at = (id: string) => t.seats.find((s) => s.id === id)!;
  const me = t.result.places.find((p) => p.id === t.me!.id)!;
  const draw = t.result.places.filter((p) => p.place === 1).length === t.seats.length;
  pages.result({
    title: nap ? `${me.place}등이에요!` : draw ? '비겼어요!' : me.place === 1 ? '이겼어요!' : '아쉬워요!',
    rows: t.result.places.map((p) => ({ id: p.id, place: p.place, name: l.name(p.id), color: l.color(p.id), value: nap ? `${(at(p.id).score ?? 0).toLocaleString('ko-KR')}점` : `${at(p.id).sum}`, me: p.id === t.me!.id })),
    again: l.mine!.again ? { label: '친구를 기다리는 중', off: true, on: () => {} } : { label: '한 판 더', on: () => l.again() },
    out: { label: '나가기', on: () => l.leave() },
    side: true,
  });
}

function frame(): void {
  requestAnimationFrame(frame);
  const t = link?.table;
  if (!t || t.phase !== 'play') return pages.count(null);
  const now = performance.now();
  const [start, end] = [link!.at(t.startAt), link!.at(t.endAt)];
  pages.count(now < start - 3000 ? null : now < start ? (Math.ceil((start - now) / 1000) as 1 | 2 | 3) : now < start + 700 ? 0 : null);
  $('time').textContent = `${Math.max(0, Math.ceil((end - Math.max(now, start)) / 1000))}초`;
  $('score').textContent = `${mine.n}`;
  if (now < start) return;
  const m = nap ? { score: mine.n, big: mine.big, out: mine.out } : { sum: mine.n, leaves: Math.floor(mine.n / 10), board: '0'.repeat(56) };
  if (now < end) link!.tell(m);
  else if (nap && !mine.done) {
    mine.done = true;
    link!.done(m as { score: number; big: number; out: boolean });
  }
}

for (const [id, n] of [['more', 1], ['lots', 30]] as const) $(id).addEventListener('click', () => void (mine.out || (mine.n += n)));
$('over').addEventListener('click', () => void (mine.out = true));
$('over').hidden = !nap;
$('out').addEventListener('click', () => (link ? link.leave() : pages.show('start')));

if (link) {
  pages.link = link;
  link.onChange = changed;
  requestAnimationFrame(frame);
}
void link?.enter();
Object.assign(window, { link, pages, mine });
