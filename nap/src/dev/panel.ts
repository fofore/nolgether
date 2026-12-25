// 주소 끝에 ?test를 붙였을 때만 나오는 시험 단추. ?test&seed=7 이면 늘 같은 차례.
import { ANIMALS, RULES, BASKET } from '../numbers.js';
import type { Game } from '../sim/game.js';
import type { Sound } from '../audio/sound.ts';
import type { Stage } from '../view/stage.ts';

export interface Bench {
  readonly game: Game;
  readonly aim: number;
  stage: Stage;
  sound: Sound;
  start(seed?: number): void;
  frame(dt: number): void;
  pause(on: boolean): void;
}

/** 바구니를 채운다: 서로 다른 동물을 층층이. room = 테두리까지 남길 칸 */
export function fill(g: Game, room: number): void {
  const mix = [4, 2, 5, 1, 3, 0, 6, 2, 4, 1, 5, 3, 0];
  for (let i = 0; i < 90 && g.room() > room; i++) {
    const kind = mix[i % mix.length]!;
    g.put(kind, g.aim(0.8 + ((i * 3.7) % 8.4), kind), -1.6);
    for (let t = 0; t < 170 && !g.over; t++) g.step();
  }
  g.events.length = 0;
}

export function panel(b: Bench): void {
  const el = document.createElement('div');
  el.id = 'bench';
  const add = (text: string, run: () => void) => {
    const n = document.createElement('button');
    n.type = 'button';
    n.textContent = text;
    n.addEventListener('click', () => {
      b.sound.unlock();
      run();
      n.blur();
    });
    el.append(n);
  };
  add('절반 채우기', () => fill(b.game, 6));
  add('거의 차게', () => fill(b.game, 1.1));
  add('끝내기', () => {
    for (let i = 0; i < 26; i++) b.game.put(5 + (i % 3), 2 + ((i * 3.1) % 6), -2 - i * 2);
  });
  add('고래 둘', () => {
    b.game.put(9, 3, 2);
    b.game.put(9, 7, 1);
  });
  add('연달아', () => {
    const g = b.game;
    // 고양이·토끼·개구리·햄스터가 붙어 있다: 햄스터 위에 햄스터를 놓으면 차례로 합쳐진다
    g.put(4, 1.31, 10.68);
    g.put(3, 3.72, 10.91);
    g.put(2, 5.68, 11.12);
    g.put(1, 5.0, 9.4);
    g.held = 1;
  });
  ANIMALS.forEach((a, i) => add(a.name, () => { b.game.held = i; }));
  add('그림 낮추기', () => b.stage.quality.set((b.stage.quality.step + 1) % 5));
  const fps = document.createElement('span');
  el.append(fps);
  document.body.append(el);

  let n = 0;
  let worst = 0;
  let last = performance.now();
  let from = last;
  const tick = (now: number) => {
    worst = Math.max(worst, now - last);
    last = now;
    n++;
    if (now - from > 500) {
      fps.textContent = `초당 ${Math.round((n * 1000) / (now - from))}장, 가장 긴 장 ${Math.round(worst)}ms, ${b.game.pieces.length}마리, 테두리까지 ${b.game.room().toFixed(1)}, 그림 ${b.stage.quality.step}단계, 그리기 ${b.stage.renderer.info.render.calls}번, 세모 ${Math.round(b.stage.renderer.info.render.triangles / 1000)}천`;
      n = worst = 0;
      from = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  Object.assign(window, { nap: b, napFill: fill, BASKET, RULES });
}
