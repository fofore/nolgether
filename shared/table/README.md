# shared/table — 두 손으로 판 잡기

혼합현실에서 판(이나 바구니)의 테두리를 두 손으로 잡아 옮기고, 돌리고, 키우고 줄이고(50~250%), 기울인다(0~45도).
두 손으로 함께 톡톡 하면 100%와 0도로. 한 손만으로는 아무 일도 없다. 방구석 헌터(room-hunter)의 손맛과 숫자를 그대로 옮겨 왔다.

| 파일 | 하는 일 |
| --- | --- |
| `index.ts` | 놀이가 가져다 쓰는 것은 모두 여기에서 |
| `grip.ts` | `TableGrip`: 손마다 무엇으로 잡았는지, 스틱, 빛과 글, 저장할 값. 놀이는 이것 하나만 만든다 |
| `table.ts` | `Table`: 판의 자리, 크기, 기울기, 돌린 각도와, 방 ↔ 판 바꾸기 |
| `two-hands.ts` | 두 손이 움직인 만큼 판을 바꾸는 셈, 100%와 0도에 걸리기, 톡톡 |
| `rim.ts` | 테두리에서 가장 가까운 곳, 판 위를 짚은 것인지 |
| `shape.ts` | 모양: `board` 네모난 판, `round` 바구니, `loop` 마음대로 |
| `view.ts` | 테두리의 빛과 글판 (두 번 그린다) |
| `numbers.ts` | 숫자. 바꾸면 세 놀이가 함께 바뀐다 |

## 놀이에 붙이기

이 폴더에는 `node_modules`가 없다. `three`는 쓰는 놀이의 것을 쓴다. 두 곳만 고치면 `npm run dev`, 빌드, 타입 검사가 모두 된다.

```ts
// vite.config.ts
resolve: { dedupe: ['three'] },                 // 놀이의 three 하나만
server: { fs: { allow: ['.', '../shared'] } },  // '..'는 쓰지 않는다: 저장소 전체가 열린다
```

```jsonc
// tsconfig.json의 compilerOptions
"paths": { "three": ["./node_modules/@types/three"] }
```

`node --test`로 이 폴더의 코드를 바로 불러오면 `three`를 못 찾는다(`import type`은 괜찮다). 그런 시험은 맨 앞에서 `test/three-here.mjs`(알까기)처럼 길을 알려 준 뒤 `await import()`로 부른다.

## 만들기

```ts
import { TableGrip, board, round } from '../../shared/table/index.ts';

const grip = new TableGrip({
  shape: board(0.5, 0.5, 0.055),          // 가로, 앞뒤, 두께. 바구니: round(0.25, 0.2, 0.16)  (반지름 둘, 테두리 높이)
  base: 1,                                // 100%일 때 놀이의 길이 1이 방에서 몇 미터인지
  pivot: [0, 0, 0],                       // 허공을 쥐고 키울 때의 가운데 (놀이의 길이)
  place: { ahead: 0.52, below: 0.44 },    // 눈에서 가운데까지 앞으로, 바닥까지 아래로
  yields: (s, byRay) => holding,          // 참이면 이 손에는 테두리를 내주지 않는다
  sound: (what) => {},                    // 'hold' | 'drop' | 'notch' | 'home'
  pulse: (hand, buzz) => {},              // 컨트롤러 떨림
  save: (now) => {},                      // { size, tilt, turn }을 이 기기에 적어 둔다
  look: { glow: '#7fddb6' },              // 색과 글꼴 (안 적으면 놀게더의 것)
});
scene.add(grip.view.group);               // 방의 좌표라 장면에 바로. 판의 그룹에 넣지 않는다
```

모양의 좌표: 가운데의 **바닥이 (0, 0, 0)**, 위가 +y, 플레이어 쪽이 +z.

손은 `{ hand, kind, tracked, sample }` 모양이면 된다. 알까기의 `Pincher`가 그대로 맞는다.

## 부르는 차례

| 언제 | 부를 것 |
| --- | --- |
| 혼합현실에 들어옴 | `grip.restore(적어 둔 값)` → 머리 자리를 알면 `grip.place(head, 보는쪽x, 보는쪽z)` |
| 정면을 다시 맞춤 | `grip.place(...)` (크기와 각도는 그대로) |
| 보통 화면(PC, 전화) | `grip.put(0, 0, 0)`: 100%, 0도로 못박는다. 적어 둔 값은 안 건드린다 |
| 장면마다 | 손마다 `grip.move(p)` → `grip.tick(dt, head, stick)` → 고르기 → `grip.apply(판의 그룹)` → 맨 나중에 `grip.show(...)` |
| 꼬집기(방아쇠) 시작 | **맨 먼저** `if (!grip.press(p.hand, t)) return;` → 놀이의 것을 고르고 → 테두리면 `grip.hold(p, t)` |
| 꼬집기 끝 | 언제나 `grip.release(p.hand, t, done)` |
| 옆 단추 | `grip.squeeze(p, on, t)` |
| 손이 사라짐 / 멈춤, 나가기 | `grip.drop(p.hand)` / `grip.dropAll()` |
| 놀이의 것을 집음 | `grip.hands.freeze()`: 제자리로 가던 판이 바로 닿아서, 쥐고 있는 동안 안 움직인다 |

`grip.busy(hand)`가 참인 손은 판을 움직이는 중이니 아무것도 고르지 않는다.
`stick(hand)`은 `{ x: axes[2], y: axes[3] }`을, 그 손이 다른 것을 쥐고 있으면 `null`을 돌려준다.

## 고르는 차례: 놀이의 것이 언제나 먼저

1. 손끝에 닿는 놀이의 것 (돌, 조각, 단추)
2. `grip.touches(sample)`: 손끝이 테두리에 바짝 붙음
3. 광선이 가리키는 놀이의 것
4. `grip.reaches(sample)`: 남는 자리면 테두리

판의 안쪽 위를 짚거나 가리키는 손은 테두리로 치지 않는다. 놀이의 것을 쥔 동안에는 `yields`로 막고, `stick`도 `null`로. 알까기의 `src/input/pick.ts`가 본보기다.

## 크기를 바꾸면 챙길 것

- 판 위의 것은 `grip.apply(그룹)` 하나면 함께 커지고 기운다.
- 판에서의 자리가 필요하면 `grip.table.toField(v)`, 방에서의 자리는 `toRoom(v)`. 한 점씩 그 자리에서 바꾼다. `grip.table.scale` = 놀이의 길이 1이 방에서 몇 미터인지.
- 손끝이 닿는 거리, 당기는 길이처럼 **손의 것은 방의 미터**로 잰다. 그래야 크기를 바꿔도 손놀림이 같다.
- 글과 단추는 판의 그룹에 넣지 말고 장면에 둔다. 50%에서 못 읽고 250%에서 너무 커진다. 자리는 `grip.table.around(v, 옆, 위, 뒤로)`와 `table.side`로 잡고, `table.version`이 바뀔 때만 다시 놓는다 (알까기의 `Signs.lay`).
- 혼자 하는 놀이가 아니면 크기와 기울기는 남에게 보내지 않는다. 그 사람 눈에만 그렇다.
