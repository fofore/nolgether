# shared/room: 방에서 겨루는 게임이 함께 쓰는 것

동물 낮잠(`nap/`)과 숲속 대소동(`puzzle/`)의 겨루기가 함께 쓴다. 알까기는 차례로 두는 게임이라 자기 것(`alkkagi/src/online.ts`)을 그대로 쓴다.
방과 사람은 놀게더의 대기실이 맡는다: 방장이 시작하면 대기실이 `/<게임>/r/<코드>`를 열고, 끝나면 대기실로 돌아온다.

## 사용자가 정한 것
- 동물 낮잠: 3분 점수 겨루기. 여러 명. 모두 같은 차례의 동물. 점수가 가장 높은 사람이 이긴다. 바구니가 먼저 넘친 사람은 그때까지의 점수로.
- 숲속 대소동: 친구와 1:1 (혼자면 컴퓨터와). 맞춘 것이 상대를 공격한다.
- 방 만들기, 나가기의 자리와 모양은 알까기와 같다. 화면의 글은 짧게 한 줄.
- 동물은 다치거나 겁먹지 않는다.

## (제안) 겨루기 규칙
- 동물 낮잠: 2~10명. 시간이 끝나면 놓을 수 없고, 내려앉던 것까지 센다. 같은 점수는 같은 등수.
- 숲속 대소동: **밧줄 당기기 + 낙엽**. 2분.
  - 맞춘 만큼 가운데 매듭이 내 쪽으로 온다. 끝까지 당기면 바로 이기고, 시간이 다 되면 더 당긴 쪽이 이긴다. 같으면 비긴다.
  - 신비한 동물이 나오면 상대 판에 낙엽이 내려앉는다. 낙엽을 덮은 동물은 못 옮긴다. 그 동물이 맞거나, 옆에서 맞거나, 효과가 닿거나, 시간이 지나면 낙엽이 날아간다.
  - 두 사람은 같은 판에서 시작한다.
- 셋 넘게 있는 방에서는 방장이 두 사람을 고르고 나머지는 대기실에서 점수를 본다.

## 흐름 (심판은 서버, 판은 저마다의 화면)
1. `gather`: 화면을 열고 준비되면 `ready`. 전화와 PC는 화면이 놀 수 있게 되면 저절로, 혼합현실이 되는 안경에서는 [혼합현실로 하기]나 [여기서 하기]를 누른 뒤에.
   있는 사람이 모두 준비되면 시작. 만든 지 30초가 지났고 둘 넘게 준비됐으면 그 사람들끼리 시작하고, 늦은 사람은 남은 시간 동안 한다.
2. `play`: 서버가 `startAt`(3.5초 뒤)과 `endAt`을 정한다. 그때까지 3·2·1.
3. `result`: 모두 [한 판 더]를 누르면 새 씨앗으로 다시 `play`. 있지 않은(`here`가 아닌) 사람은 기다리지 않는다.
- 나가기: 자리가 빠진다. 둘보다 적어지면 모두 대기실로 (알까기의 1:1과 같다).
- 끊겼다 돌아오면(새로 고침도) 내 판을 이어서 한다. 저마다의 게임이 책임진다.

## 숫자: `rules.js` (서버와 화면이 같은 것을 읽는다)
```js
export const RULES = {
  nap: { seats: 10, seconds: 180 },
  puzzle: { seats: 2, seconds: 120, limit: 60 }, // limit = 매듭을 끝까지 당기는 힘. 숲속 대소동에서 재어 고친다
  gatherMs: 30000,
  countMs: 3500,
};
```

## 서버가 보내는 판 (`state.game`)
```ts
interface Table {
  key: 'nap' | 'puzzle';
  phase: 'gather' | 'play' | 'result';
  started: number;          // 대기실에서 시작한 때 (게임 하나를 가리키는 번호)
  round: number;            // 몇째 판 (1부터)
  seed: number;             // 이 판의 씨앗. 모두 같다
  startAt: number; endAt: number;   // 서버 시각(ms). gather면 0
  seats: Seat[];
  me?: { id: string };      // 내 자리. 구경이면 없다
  result: null | { places: { id: string; place: number }[]; how: 'time' | 'pull' };  // 비기면 둘 다 place 1
}
interface Seat {
  id: string; ready: boolean; here: boolean; again: boolean;
  // 동물 낮잠
  score?: number; big?: number; out?: boolean;     // big = 가장 큰 동물의 번호, out = 바구니가 넘쳤다
  // 숲속 대소동
  sum?: number; leaves?: number; board?: string;   // 이 판에서 지금까지 당긴 힘의 합, 보낸 낙엽의 합, 지금 판의 모습
}
```
이름과 색은 `state.roster[id]`.

## 화면이 보내는 것
- `game:action` (답이 온다): `{type:'here', on}`, `{type:'ready'}`, `{type:'again'}`, `{type:'quit'}`, 동물 낮잠만 `{type:'done', round, score, big, out}` = 내 마지막 점수.
- `game:signal` (저장은 하되 모두에게 판 전체를 다시 보내지는 않는다). 언제나 **이 판의 처음부터의 합**을 보낸다: 빠지거나 두 번 와도 맞는다.
  - 동물 낮잠: `{round, score, big, out}` 바뀌었을 때, 1초에 4번까지
  - 숲속 대소동: `{round, sum, leaves, board}` 바뀌었을 때, 1초에 5번까지. `board`는 칸 56개를 한 글자씩
  - 다른 사람들은 `{from: id, ...}`로 받는다. 줄어드는 합, 말이 안 되는 숫자, 지난 판의 것은 서버가 버린다.
- 숲속 대소동은 `|합의 차| ≥ limit`이 되는 순간 서버가 `result`로 바꾼다. 동물 낮잠은 `endAt` 뒤 모두 `done`을 보냈거나 4초가 지나면 끝. 있는 사람이 모두 넘쳤으면 그 전에라도 끝.

## 화면 쪽 (`index.ts`, 브라우저에서만)
```ts
export function roomCode(): string | null;                 // 주소가 /<게임>/r/1234 이면 '1234'
export class RoomLink {
  constructor(o: { key: 'nap' | 'puzzle'; code: string });
  table: Table | null; ended: null | 'over' | 'missing' | 'replaced'; lost: boolean;
  name(id: string): string; color(id: string): string;
  /** 화면 시계(performance.now)로 바꾼 때 */
  at(serverMs: number): number;
  session: XRSession | null;                               // 혼합현실이면 안경이 보이는지로 here를 안다
  onChange: () => void;                                    // table, ended, lost가 바뀜. signal로 온 것도 table.seats에 이미 넣어 둔다
  onSignal: (from: string, seat: Seat) => void;
  enter(): Promise<void>; ready(): void; again(): void; leave(): void;
  done(m: { score: number; big: number; out: boolean }): void;       // 답이 올 때까지 다시 보낸다
  tell(m: object): void;                                   // signal. round는 저절로 붙고, 잦으면 마지막 것만 보낸다. 다시 이어지면 마지막 것을 또 보낸다
  toLobby(): void;                                         // 까닭 한 줄을 남기고 대기실로 (알까기와 같다)
}
```
같은 모양이어야 하는 화면(DOM과 CSS)도 여기 있다. 글과 단추의 모양, 자리는 알까기를 따른다.
```ts
export class RoomPages {
  constructor(o: {
    key: 'nap' | 'puzzle'; title: string; line: string; how: string;
    many: string;                                          // 같이하기 옆의 작은 글: '친구와 열까지'
    solo: { note?: () => string; modes?: { id: string; label: string }[]; levels?: { id: string; label: string }[]; levelsFor?: string };
    onSolo: (o: { mode: string; level: string; xr: boolean }) => void;
    onRoom: (o: { xr: boolean }) => void;                  // 안경: 혼합현실로, 또는 여기서. 전화·PC는 저절로 xr:false
  });
  link: RoomLink | null;
  xrOk(ok: boolean, why?: string): void;                   // 혼합현실이 되는지. 되고 준비도 끝난 다음에만 true
  show(page: 'start' | 'gather' | 'none'): void;
  count(n: 3 | 2 | 1 | 0 | null): void;                    // 가운데 큰 숫자. 0은 "시작!"
  result(o: null | { title: string; rows: { id: string; place: number; name: string; color: string; value: string; me: boolean }[]; again: { label: string; on: () => void }; out: { label: string; on: () => void }; side?: boolean }): void;
}
```
혼합현실 안의 표지는 저마다의 게임이 그린다.
