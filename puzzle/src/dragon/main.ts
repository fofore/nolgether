// 용 견본의 화면: 단추와 켜기. 어디에서도 이어지지 않는 주소(/puzzle/dragon.html)로만 열린다.
import './dragon.css';
import { loadHead } from './head.ts';
import type { Way } from './numbers.ts';
import { Stage } from './stage.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

async function main(): Promise<void> {
  const say = $('say');
  let stage: Stage;
  try {
    stage = new Stage($<HTMLCanvasElement>('view'), await loadHead());
    await stage.warm();
  } catch (e) {
    console.error(e);
    say.textContent = '이 기기에서는 열 수 없어요';
    return;
  }
  say.hidden = true;
  document.body.classList.add('ready');
  const ways = [...document.querySelectorAll<HTMLButtonElement>('[data-way]')];
  stage.onState = () => {
    for (const b of ways) b.setAttribute('aria-pressed', String(b.dataset['way'] === stage.show.way));
    $('slow').setAttribute('aria-pressed', String(stage.slow));
  };
  $('again').onclick = () => stage.play();
  for (const b of ways) b.onclick = () => stage.play(b.dataset['way'] as Way);
  $('slow').onclick = () => {
    stage.slow = !stage.slow;
    stage.onState();
  };
  const xr = $('xr');
  if (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) {
    xr.hidden = false;
    xr.onclick = () => {
      stage.mixed.enter().catch((e: unknown) => {
        console.error(e);
        xr.textContent = '혼합현실을 켜지 못했어요';
      });
    };
  }
  stage.onState();
  Object.assign(window, { stage });
  if (!location.hash.includes('hold')) stage.start();
}
if (import.meta.env.DEV && new URLSearchParams(location.search).has('emu')) {
  const { installEmulator } = await import('./dev/emu.ts');
  installEmulator();
}
void main();
