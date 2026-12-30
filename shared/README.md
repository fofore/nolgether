# shared: 놀이들이 함께 쓰는 것

- `room/` 방에서 겨루기, 시작·모이는 중·결과 화면. `table/` 판을 두 손으로 옮기고 키우기.
- `lang.js` 화면의 말. 놀게더는 한국어, VRMR Games(vrmrgames.com, `../vrmrgames` 폴더)는 영어. 그 사이트는 여기서 만든 놀이를 가져가 쓴다.

## 한국어와 영어
- 어느 말인지는 `public/lang.js`가 정한다: 사이트, 그다음 주소 끝의 `?lang=en` / `?lang=ko` (그 탭에서만).
- 코드의 글은 둘을 나란히 적는다: `tr('내 차례', 'Your turn')`. 새 글을 넣을 때도 언제나 둘 다.
- HTML의 글: `<button data-en="Exit">나가기</button>`. aria-label은 `data-en-label`, placeholder는 `data-en-hint`, 사이트 이름은 `data-brand`.
- 컴퓨터에서 보기: `http://localhost:3000/alkkagi/?lang=en`, VRMR Games로 보기: `../vrmrgames`에서 `npm run dev`

## 영어로 쓰는 법
- 짧게 한 줄. 첫 글자만 대문자 (`Play again`). 마침표는 안 쓴다. 이름은 Alkkagi, Animal Match, Animal Stack.
- 늘 같은 말로:

| 한국어 | 영어 | 한국어 | 영어 |
|---|---|---|---|
| 나가기 / 나갈까요? | Exit / Exit? | 처음부터, 다시 / 정말 다시? | Restart / Restart? |
| 다시 하기, 한 판 더 | Play again | 여기서 하기 / 이어 하기 | Play here / Continue here |
| 혼합현실로 하기 / 이어 하기 | Play in MR / Continue in MR | 혼자 하기 | Solo |
| 같이하기 | With friends | 방 만들기 / 방 코드 / 입장 | Create room / Room code / Join |
| 대기실 / 대기실로 | Lobby / To lobby | 컴퓨터 | Computer |
| 쉬움, 보통, 어려움 | Easy, Normal, Hard | 친구 / 나 | Friend / You |
| 이겼어요! / 졌어요 / 무승부, 비겼어요 | You win! / You lose / Draw! | 단계 / 튜토리얼 | Level / Tutorial |
| 목표 / 남은 횟수 | Goals / Moves left | 도움말 / 닫기 | Help / Close |
| 다시 연결하는 중 / 연결하는 중 | Reconnecting / Connecting | 잠시 나갔어요 / 오고 있어요 | Away / On the way |
| 백호, 용, 불사조, 구미호 | White Tiger, Dragon, Phoenix, Nine-Tailed Fox (좁으면 Tiger, Fox) | 낙엽 / 상자 | Leaves / Crate |
