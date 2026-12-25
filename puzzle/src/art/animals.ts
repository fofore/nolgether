// 임시 그림: 보통 동물 다섯. 색을 못 가려도 알아보게 윤곽부터 다르게 했다.
//   개구리 = 옆으로 넓적하고 눈이 위로 불룩 / 펭귄 = 길쭉하고 날개가 벌어짐 / 병아리 = 동그랗고 머리털 셋
//   토끼 = 긴 귀 둘 / 부엉이 = 네모나고 뿔처럼 뾰족한 귀깃, 커다란 눈
import type { Animal } from '../sim/kinds.js';
import { blob, blush, eyes, fill, line, lump, oval, smile, type Face, type Pen } from './brush.ts';

function frog(c: Pen, face: Face): void {
  lump(c, (p) => {
    blob(p, [[100, 58], [122, 48], [136, 29], [160, 32], [170, 58], [182, 98], [174, 142], [136, 168], [100, 172], [64, 168], [26, 142], [18, 98], [30, 58], [40, 32], [64, 29], [78, 48]], 0.55);
  }, '#a6ee62', '#37a146', '#14592c');
  fill(c, 'rgba(240,255,190,0.55)', (p) => oval(p, 100, 150, 52, 20));
  if (face === '') {
    fill(c, '#fffef2', (p) => {
      oval(p, 52, 58, 20, 21);
      p.closePath();
      p.moveTo(168, 58);
      oval(p, 148, 58, 20, 21);
    });
    eyes(c, face, 55, 145, 59, 13, '#17321f');
  } else eyes(c, face, 52, 148, 58, 16, '#17452a');
  blush(c, 42, 158, 116, 'rgba(255,130,110,0.55)', 13);
  fill(c, '#1d6a33', (p) => {
    oval(p, 90, 92, 3.4, 4);
    p.closePath();
    p.moveTo(114, 92);
    oval(p, 110, 92, 3.4, 4);
  });
  if (face === '') {
    line(c, '#17522b', 6, (p) => {
      p.moveTo(54, 108);
      p.quadraticCurveTo(100, 150, 146, 108);
    });
  } else smile(c, face, 100, 114, face === 'happy' ? 34 : 24, '#17522b');
}

function penguin(c: Pen, face: Face): void {
  // 발
  lump(c, (p) => {
    oval(p, 78, 176, 17, 9);
    p.closePath();
    p.moveTo(139, 176);
    oval(p, 122, 176, 17, 9);
  }, '#ffb84a', '#f28a1c', '#8a4208', 5);
  // 날개
  for (const s of [-1, 1]) {
    c.save();
    c.translate(100, 0);
    c.scale(s, 1);
    lump(c, (p) => blob(p, [[42, 78], [64, 92], [84, 128], [78, 138], [58, 132], [42, 116]], 0.6), '#4d9bff', '#1d55c4', '#0f2f7c', 6);
    c.restore();
  }
  lump(c, (p) => {
    blob(p, [[100, 22], [138, 36], [152, 74], [160, 122], [144, 164], [100, 176], [56, 164], [40, 122], [48, 74], [62, 36]], 0.6);
  }, '#69b4ff', '#1f5fd0', '#0f2f7c');
  // 머리털
  line(c, '#0f2f7c', 13, (p) => {
    p.moveTo(98, 24);
    p.quadraticCurveTo(96, 10, 112, 8);
  });
  line(c, '#4d9bff', 5, (p) => {
    p.moveTo(98, 26);
    p.quadraticCurveTo(97, 13, 110, 9);
  });
  // 흰 얼굴과 배
  fill(c, '#f6fbff', (p) => blob(p, [[100, 62], [124, 50], [140, 72], [134, 98], [144, 132], [130, 160], [100, 168], [70, 160], [56, 132], [66, 98], [60, 72], [76, 50]], 0.6));
  eyes(c, face, 80, 120, 80, 10.5, '#14213d');
  blush(c, 68, 132, 97, 'rgba(255,140,160,0.6)', 9);
  if (face === '') {
    lump(c, (p) => blob(p, [[86, 92], [100, 87], [114, 92], [100, 108]], 0.7), '#ffc35a', '#f58a1f', '#a85208', 3);
  } else {
    lump(c, (p) => blob(p, [[84, 91], [100, 85], [116, 91], [108, 112], [100, 118], [92, 112]], 0.7), '#ffc35a', '#f58a1f', '#a85208', 3);
    fill(c, '#8a2436', (p) => oval(p, 100, 102, 8, 9));
  }
}

function chick(c: Pen, face: Face): void {
  lump(c, (p) => {
    oval(p, 80, 178, 13, 7);
    p.closePath();
    p.moveTo(133, 178);
    oval(p, 120, 178, 13, 7);
  }, '#ffb04a', '#f0851c', '#8a4a08', 5);
  // 머리털 셋
  lump(c, (p) => {
    p.moveTo(82, 62);
    p.quadraticCurveTo(70, 34, 60, 30);
    p.quadraticCurveTo(82, 22, 94, 46);
    p.quadraticCurveTo(90, 20, 102, 8);
    p.quadraticCurveTo(114, 26, 108, 46);
    p.quadraticCurveTo(122, 24, 142, 32);
    p.quadraticCurveTo(128, 38, 120, 62);
    p.closePath();
  }, '#fff08a', '#ffc62e', '#9c5a06');
  // 날개
  for (const s of [-1, 1]) {
    c.save();
    c.translate(100, 0);
    c.scale(s, 1);
    lump(c, (p) => blob(p, [[54, 104], [80, 92], [88, 104], [80, 124], [58, 134]], 0.6), '#ffe569', '#f5a81a', '#9c5a06', 6);
    c.restore();
  }
  lump(c, (p) => oval(p, 100, 114, 64, 61), '#fff27d', '#fbb41e', '#9c5a06');
  fill(c, 'rgba(255,255,230,0.6)', (p) => oval(p, 100, 148, 36, 20));
  eyes(c, face, 74, 126, 102, 11, '#40240a');
  blush(c, 56, 144, 122, 'rgba(255,110,80,0.5)', 12);
  if (face === 'happy') {
    lump(c, (p) => blob(p, [[80, 116], [100, 108], [120, 116], [110, 138], [100, 144], [90, 138]], 0.7), '#ff9a4a', '#ee6a1c', '#9c3a06', 4);
    fill(c, '#8a2030', (p) => oval(p, 100, 126, 9, 10));
  } else lump(c, (p) => blob(p, [[82, 118], [100, 109], [118, 118], [100, 135]], 0.7), '#ff9a4a', '#ee6a1c', '#9c3a06', 4);
}

function rabbit(c: Pen, face: Face): void {
  for (const s of [-1, 1]) {
    c.save();
    c.translate(100, 0);
    c.scale(s, 1);
    lump(c, (p) => oval(p, 34, 52, 19, 45, 0.13), '#ffc3da', '#f27fae', '#8d2456');
    fill(c, '#ff5f98', (p) => oval(p, 34, 56, 8.5, 31, 0.13));
    c.restore();
  }
  lump(c, (p) => blob(p, [[100, 80], [138, 86], [164, 112], [166, 142], [142, 168], [100, 176], [58, 168], [34, 142], [36, 112], [62, 86]], 0.55), '#ffd9e8', '#f58ab5', '#8d2456');
  fill(c, 'rgba(255,255,255,0.75)', (p) => blob(p, [[100, 134], [118, 128], [134, 142], [124, 160], [100, 164], [76, 160], [66, 142], [82, 128]], 0.6));
  eyes(c, face, 72, 128, 120, 11.5, '#4a1230');
  blush(c, 50, 150, 138, 'rgba(255,70,120,0.42)', 12);
  fill(c, '#e63f7d', (p) => blob(p, [[91, 132], [109, 132], [100, 142]], 0.8));
  if (face === '') {
    fill(c, '#fff', (p) => p.roundRect(93, 150, 14, 13, 4));
    line(c, '#8d2456', 4, (p) => {
      p.moveTo(100, 142);
      p.lineTo(100, 148);
      p.moveTo(84, 146);
      p.quadraticCurveTo(92, 154, 100, 148);
      p.quadraticCurveTo(108, 154, 116, 146);
    });
  } else smile(c, face, 100, 148, 15, '#8d2456');
}

function owl(c: Pen, face: Face): void {
  lump(c, (p) => {
    // 뾰족한 귀깃과 네모난 몸
    p.moveTo(20, 18);
    p.quadraticCurveTo(48, 24, 72, 40);
    p.quadraticCurveTo(100, 32, 128, 40);
    p.quadraticCurveTo(152, 24, 180, 18);
    p.quadraticCurveTo(178, 48, 170, 66);
    p.quadraticCurveTo(182, 116, 168, 158);
    p.quadraticCurveTo(140, 180, 100, 180);
    p.quadraticCurveTo(60, 180, 32, 158);
    p.quadraticCurveTo(18, 116, 30, 66);
    p.quadraticCurveTo(22, 48, 20, 18);
    p.closePath();
  }, '#bfa2ff', '#6237d3', '#2c1573');
  // 배의 깃
  fill(c, '#d9c8ff', (p) => blob(p, [[100, 116], [138, 126], [142, 156], [120, 172], [80, 172], [58, 156], [62, 126]], 0.55));
  for (const [x, y] of [[82, 142], [100, 142], [118, 142], [91, 157], [109, 157]] as const) {
    line(c, '#8a63e6', 5, (p) => {
      p.moveTo(x - 6, y);
      p.quadraticCurveTo(x, y + 8, x + 6, y);
    });
  }
  // 커다란 눈
  for (const x of [66, 134]) {
    fill(c, '#3d1f96', (p) => oval(p, x, 86, 35));
    fill(c, '#f3ecff', (p) => oval(p, x, 86, 30));
    if (face === '') fill(c, '#ffc93a', (p) => oval(p, x, 87, 21));
  }
  eyes(c, face, 66, 134, 87, face === '' ? 13 : 17, '#24104f');
  lump(c, (p) => blob(p, [[88, 98], [100, 92], [112, 98], [100, 122]], 0.6), '#ffd05a', '#f79a1f', '#8a4a08', 4);
}

export const ANIMAL_ART: Record<Animal, (c: Pen, face: Face) => void> = { frog, penguin, chick, rabbit, owl };
