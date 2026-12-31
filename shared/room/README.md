# shared/room: 방에서 겨루는 게임이 함께 쓰는 것

동물 쌓기(`nap/`)과 동물 퍼즐 깨기(`puzzle/`)의 겨루기가 함께 쓴다. 알까기는 차례로 두는 게임이라 자기 것(`alkkagi/src/online.ts`)을 그대로 쓴다.
풍선 배구(`balloon/`)는 방과 화면만 여기 것을 쓰고, 시작 화면과 판의 약속은 자기 것이다 (`balloon/기획.md`의 "함께하기", 심판은 `games/balloon.js`).
방과 사람은 놀게더의 대기실이 맡는다: 방장이 시작하면 대기실이 `/<게임>/r/<코드>`를 열고, 끝나면 대기실로 돌아온다.

## 사용자가 정한 것
- 동물 쌓기: 3분 점수 겨루기. 여러 명. 모두 같은 차례의 동물. 점수가 가장 높은 사람이 이긴다. 바구니가 먼저 넘친 사람은 그때까지의 점수로.
- 동물 퍼즐 깨기: 친구와 1:1 (혼자면 컴퓨터와). 맞춘 것이 상대를 공격한다.
- 방 만들기, 나가기의 자리와 모양은 알까기와 같다. 화면의 글은 짧게 한 줄.
- 동물은 다치거나 겁먹지 않는다.

## (제안) 겨루기 규칙
- 동물 쌓기: 2~10명. 시간이 끝나면 놓을 수 없고, 내려앉던 것까지 센다. 같은 점수는 같은 등수.
- 동물 퍼즐 깨기: **밧줄 당기기 + 낙엽**. 2분.
  - 맞춘 만큼 가운데 매듭이 내 쪽으로 온다. 끝까지 당기면 바로 이기고, 시간이 다 되면 더 당긴 쪽이 이긴다. 같으면 비긴다.
  - 신비한 동물이 나오면 상대 판에 낙엽이 내려앉는다. 낙엽을 덮은 동물은 못 옮긴다. 그 동물이 맞거나, 옆에서 맞거나, 효과가 닿거나, 시간이 지나면 낙엽이 날아간다.
  - 두 사람은 같은 판에서 시작한다.
- 셋 넘게 있는 방에서는 방장이 두 사람을 고르고 나머지는 대기실에서 점수를 본다. 동물 쌓기는 열 명까지만 시작할 수 있다.
- 하는 중에 들어온 사람은 대기실에서 점수를 본다. 다음 판에도 자리가 새로 생기지는 않는다: 대기실로 돌아와 다시 시작하면 함께 한다.
- 잠깐(8초) 자리를 비운 사람은 있는 것으로 보고 기다린다: 새로 고치는 사이에 판이 끝나거나 다음 판이 시작되지 않는다.
- 동물 퍼즐 깨기는 `endAt`에서 0.8초 더 받고 끝낸다: 마지막에 맞춘 것이 오는 시간.

## 흐름 (심판은 서버, 판은 저마다의 화면)
1. `gather`: 화면을 열고 준비되면 `ready`. 전화와 PC는 화면이 놀 수 있게 되면 저절로, 혼합현실이 되는 안경에서는 [혼합현실로 하기]나 [여기서 하기]를 누른 뒤에.
   모두 준비되면 시작. 아직 안 온 사람도 기다리고, 왔다가 간 사람은 기다리지 않는다. 만든 지 30초가 지났고 둘 넘게 준비됐으면 그 사람들끼리 시작하고, 늦은 사람은 남은 시간 동안 한다.
2. `play`: 서버가 `startAt`(3.5초 뒤)과 `endAt`을 정한다. 그때까지 3·2·1.
3. `result`: 모두 [한 판 더]를 누르면 새 씨앗으로 다시 `play`. 있지 않은(`here`가 아닌) 사람은 기다리지 않는다. 다만 둘은 눌러야 한다.
- 나가기: 자리가 빠진다. 둘보다 적어지면 모두 대기실로 (알까기의 1:1과 같다).
- 끊겼다 돌아오면(새로 고침도) 내 판을 이어서 한다. 저마다의 게임이 책임진다.

## 숫자: `rules.js` (서버와 화면이 같은 것을 읽는다)
```js
export const RULES = {
  nap: { seats: 10, seconds: 180 },
  puzzle: { seats: 2, seconds: 120, limit: 60 }, // limit = 매듭을 끝까지 당기는 힘. 동물 퍼즐 깨기에서 재어 고친다
  gatherMs: 30000,
  countMs: 3500,
};
```

## 서버가 보내는 판 (`state.game`)
```ts
interface Table {
  key: 'nap' | 'puzzle';    // 풍선 배구의 판은 balloon/기획.md
  phase: 'gather' | 'play' | 'result';
  started: number;          // 대기실에서 시작한 때 (게임 하나를 가리키는 번호)
  round: number;            // 몇째 판 (1부터)
  seed: number;             // 이 판의 씨앗. 모두 같다
  startAt: number; endAt: number;   // 서버 시각(ms). gather면 0
  seats: Seat[];
  me?: { id: string };      // 내 자리. 구경이면 없다
  result: null | { places: { id: string; place: number }[]; how: 'time' | 'pull' };  // 비기면 둘 다 place 1. 등수 차례
  limit?: number;           // 동물 퍼즐 깨기만: RULES.puzzle.limit (대기실의 밧줄이 쓴다)
}
interface Seat {
  id: string; ready: boolean; here: boolean; again: boolean;
  // 동물 쌓기
  score?: number; big?: number; out?: boolean;     // big = 가장 큰 동물의 번호, out = 바구니가 넘쳤다
  // 동물 퍼즐 깨기
  sum?: number; leaves?: number; board?: string;   // 이 판에서 지금까지 당긴 힘의 합, 보낸 낙엽의 합, 지금 판의 모습
}
```
이름과 색은 `state.roster[id]`.

## 화면이 보내는 것
- `game:action` (답이 온다): `{type:'here', on}`, `{type:'ready'}`, `{type:'again'}`, `{type:'quit'}`, 동물 쌓기만 `{type:'done', round, score, big, out}` = 내 마지막 점수.
- `game:signal` (저장은 하되 모두에게 판 전체를 다시 보내지는 않는다). 언제나 **이 판의 처음부터의 합**을 보낸다: 빠지거나 두 번 와도 맞는다.
  - 동물 쌓기: `{round, score, big, out}` 바뀌었을 때, 1초에 4번까지
  - 동물 퍼즐 깨기: `{round, sum, leaves, board}` 바뀌었을 때, 1초에 5번까지. `board`는 칸 56개를 한 글자씩 (보통 영문 글자와 기호. 한글은 안 된다)
  - 다른 사람들은 `{from: id, ...}`로 받는다. 줄어드는 합, 말이 안 되는 숫자, 지난 판의 것은 서버가 버린다. 정수만 된다. 너무 빨리 느는 것도 버린다 (`games/nap.js`, `games/puzzle.js`의 `most`: 점수는 2만 + 1초에 500, 당긴 힘은 `limit`의 10배 + 1초에 2배).
- 동물 퍼즐 깨기는 `|합의 차| ≥ limit`이 되는 순간 서버가 `result`로 바꾼다. 동물 쌓기는 `endAt` 뒤 모두 `done`을 보냈거나 4초가 지나면 끝. 있는 사람이 모두 넘쳤으면 그 전에라도 끝.

- `clock`: 답에 서버의 시각(`now`)이 온다. `RoomLink`가 알아서 묻는다.

## 화면 쪽 (`index.ts`, 브라우저에서만)
```ts
export function roomCode(): string | null;                 // 주소가 /<게임>/r/1234 이면 '1234'
export class RoomLink {
  constructor(o: { key: 'nap' | 'puzzle' | 'balloon'; code: string });
  table: Table | null; ended: null | 'over' | 'missing' | 'replaced'; lost: boolean; leaving: boolean;
  mine: Seat | null;                                       // table에서 내 자리
  name(id: string): string; color(id: string): string;
  /** 화면 시계(performance.now)로 바꾼 때. 가장 빨리 온 답으로 맞추고, 더 좋은 것이 오면 조금 고쳐지니 쓸 때마다 묻는다 */
  at(serverMs: number): number;
  session: XRSession | null;                               // 혼합현실에 들어가면 넣고 나오면 null. 안경이 보이는지로 here를 안다
  onChange: () => void;                                    // table, ended, lost가 바뀜. signal로 온 것도 table.seats에 이미 넣어 둔다
  onSignal: (from: string, seat: Seat) => void;
  enter(): Promise<void>; ready(): void; again(): void; leave(): void;
  done(m: { score: number; big: number; out: boolean }): void;       // 답이 올 때까지 다시 보낸다
  tell(m: object): void;                                   // signal. round는 저절로 붙고, 잦으면 마지막 것만 보낸다. 다시 이어지면 마지막 것을 또 보낸다
  toLobby(): void;                                         // 까닭 한 줄을 남기고 대기실로 (알까기와 같다)

  // 차례로 주고받는 놀이(풍선 배구)만 쓴다. 안 쓰면 아무것도 안 달라진다
  onNews: null | ((m: News) => void);                      // 넣어 두면 친구가 보낸 것을 그대로 준다 (자리에 안 넣고 onSignal도 안 부른다). News = { from, round, ... }
  onBack: () => void;                                      // 이어질 때마다 (처음에도). 답을 못 받은 것을 다시 보낼 때
  send(m: object): Promise<{ ok: boolean; silent?: boolean }>;   // 답을 받는 signal. round는 저절로. 4초 안에 답이 없으면 silent이고 다시 잇는다
  toss(m: object): void;                                   // 늦으면 버려도 되는 signal
  refresh(): void;                                         // 판(state)을 다시 달라고 한다
  readonly ping: number | null;                            // 서버까지 갔다 오는 가장 짧은 시간 (ms)
}
```
같은 모양이어야 하는 화면(DOM과 CSS)도 여기 있다. 글과 단추의 모양, 자리는 알까기를 따른다.
```ts
export class RoomPages {
  constructor(o: {
    key: 'nap' | 'puzzle' | 'balloon'; title: string; line: string; how: string;
    many: string;                                          // 같이하기 옆의 작은 글: '친구와 열까지'
    // onSolo와 onRoom이 약속(Promise)을 돌려주면 그동안 단추가 잠기고, 깨지면 "켜지 못했어요. 다시 눌러 주세요"가 보인다
    solo: { note?: () => string; modes?: { id: string; label: string }[]; levels?: { id: string; label: string }[]; levelsFor?: string };
    onSolo: (o: { mode: string; level: string; xr: boolean }) => void;
    onRoom: (o: { xr: boolean }) => void;                  // 안경: 혼합현실로, 또는 여기서. 전화·PC는 저절로 xr:false
  });
  link: RoomLink | null;
  xrOk(ok: boolean, why?: string): void;                   // 혼합현실이 되는지. 되고 준비도 끝난 다음에만 true
  show(page: 'start' | 'gather' | 'none'): void;
  count(n: 3 | 2 | 1 | 0 | null): void;                    // 가운데 큰 숫자. 0은 "시작!"
  result(o: null | { title: string; rows: { id: string; place: number; name: string; color: string; value: string; me: boolean }[]; again: { label: string; on: () => void; off?: boolean }; out: { label: string; on: () => void }; side?: boolean }): void;
}
```
혼합현실 안의 표지는 저마다의 게임이 그린다.
`result`의 `again.off`는 누른 다음 친구를 기다리는 동안: 단추가 흐려지고 안 눌린다.

## 놀이에 붙이기
본보기는 `dev/fake.ts` (단추를 누르면 점수가 오르는 가짜 판, 120줄). 차례는 이렇다.
```ts
import { RoomLink, RoomPages, roomCode } from '../../shared/room/index.ts';

const pages = new RoomPages({ ... , onRoom: ({ xr }) => 놀이를_켠다(xr).then(() => link!.ready()) });
const code = roomCode();                                   // 없으면 시작 화면이 저절로 떠 있다
const link = code ? new RoomLink({ key: 'nap', code }) : null;
if (link) {
  pages.link = link;                                       // 모이는 화면은 스스로 고쳐진다
  link.onChange = () => {
    if (link.ended && link.ended !== 'replaced') return link.toLobby();   // 혼합현실 안이면 나온 다음에
    const t = link.table;
    if (!t || link.leaving) return pages.show('gather');
    // started나 round가 바뀌었으면 새 판을 차린다 (t.seed, link.mine의 점수)
    pages.show(t.phase === 'gather' || !link.mine!.ready ? 'gather' : 'none');
    // t.result가 있으면 pages.result(...), 없으면 pages.result(null)
  };
  void link.enter();                                       // 기다릴 필요 없다: 판은 onChange로 온다
}
// 매 장면: now = performance.now(), start = link.at(t.startAt), end = link.at(t.endAt)
//   now < start 면 pages.count(3·2·1), 막 지났으면 count(0), 그 뒤 count(null)
//   start와 end 사이에는 link.tell({ score, big, out }) — 바뀐 것만 정한 횟수까지 간다
//   end가 지나고 다 내려앉으면 link.done({ score, big, out }) 한 번
```
- 전화와 PC는 판이 오면 `onRoom({xr:false})`이 저절로 불린다. 안경에서는 단추를 누른 그 자리에서 불리므로 `requestSession`을 바로 부를 수 있다.
- `xrOk(true)`를 부르기 전까지 안경에서는 단추가 "혼합현실 준비하는 중"으로 기다린다.
- 혼합현실에서 나오면 `link.session = null`, `pages.show('gather')`: [혼합현실로 이어 하기]와 [여기서 이어 하기]가 보인다.
- 새로 고친 뒤에 적어 둔 판이 없으면 `link.mine`의 합에서 이어 센다: 그보다 작은 합은 서버가 버린다.
- 놀이의 `page.css`와 이름이 안 섞인다 (모두 `rp-`). 화면 위 순서는 `z-index: 20`.
- `vite.config.ts`: `server.fs.allow`에 `'../shared'` (이미 있다), 방까지 해 보려면 알까기처럼 `proxy: { '^/(?!nap/)': { target: 놀게더, ws: true } }`.

## 진짜 게임 없이 해 보기
```
PORT=3040 PUBLIC_URL=http://localhost:5290 VERSUS_PLAY_MS=15000 node server.js
SITE=http://localhost:3040 PORT=5290 node shared/room/dev/serve.mjs
```
http://localhost:5290/ 은 놀게더 그대로이고 `/nap/`과 `/puzzle/`만 가짜 판이다. 완성본에는 안 들어간다.
시험할 때만 쓰는 시간: `VERSUS_PLAY_MS`, `VERSUS_COUNT_MS`, `VERSUS_GATHER_MS`, `VERSUS_DONE_MS`, `VERSUS_AWAY_MS`. 서버의 시험은 `test/versus.test.js`.

| 파일 | 하는 일 |
| --- | --- |
| `rules.js` | 숫자 (서버와 화면이 함께) |
| `link.ts` | `RoomLink`: 연결, 돌아오기, 시계, 점수 보내기. css를 안 부르므로 `node --test`에서도 바로 쓸 수 있다 |
| `pages.ts`, `room.css` | `RoomPages`: 시작, 모이는 중, 3·2·1, 결과 |
| `dev/` | 가짜 판과 그것을 여는 서버 |
| `../../games/versus.js` | 심판. `games/nap.js`, `games/puzzle.js`가 저마다의 숫자와 합을 넣는다 |
