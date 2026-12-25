// 임시 그림: 특수 동물 넷. 판 위에서는 그림 하나로, 터질 때는 조각(머리, 몸통, 날개, 꼬리)을 따로 움직인다.
import { TAU, blob, fill, line, lump, oval, type Draw, type Pen } from './brush.ts';

function mirror(c: Pen, draw: (c: Pen, side: number) => void): void {
  for (const s of [-1, 1]) {
    c.save();
    c.translate(100, 0);
    c.scale(s, 1);
    draw(c, s);
    c.restore();
  }
}

/** 날카로운 눈 */
function keen(c: Pen, x: number, y: number, r: number, color: string, ink: string): void {
  mirror(c, (p) => {
    fill(p, ink, (q) => blob(q, [[x - r * 1.25, y + r * 0.35], [x - r * 0.2, y - r * 0.75], [x + r * 1.35, y - r * 0.95], [x + r * 0.95, y + r * 0.5], [x, y + r * 0.95]], 0.6));
    fill(p, color, (q) => oval(q, x + r * 0.1, y + r * 0.02, r * 0.68, r * 0.74));
    fill(p, ink, (q) => oval(q, x + r * 0.05, y + r * 0.02, r * 0.27, r * 0.6));
    fill(p, '#fff', (q) => oval(q, x + r * 0.34, y - r * 0.28, r * 0.2));
  });
}

// ---------- 백호

const tiger: Draw = (c) => {
  const ink = '#16243d';
  mirror(c, (p) => {
    lump(p, (q) => oval(q, 52, 44, 23, 23), '#ffffff', '#b9d4f5', '#27508f');
    fill(p, '#5b8fd8', (q) => oval(q, 52, 47, 12, 12));
  });
  // 볼털이 삐죽한 얼굴
  lump(c, (p) => {
    p.moveTo(100, 24);
    p.bezierCurveTo(140, 24, 162, 50, 164, 84);
    p.lineTo(190, 96);
    p.lineTo(168, 110);
    p.lineTo(186, 130);
    p.lineTo(156, 138);
    p.bezierCurveTo(142, 166, 122, 178, 100, 178);
    p.bezierCurveTo(78, 178, 58, 166, 44, 138);
    p.lineTo(14, 130);
    p.lineTo(32, 110);
    p.lineTo(10, 96);
    p.lineTo(36, 84);
    p.bezierCurveTo(38, 50, 60, 24, 100, 24);
    p.closePath();
  }, '#ffffff', '#c4dcf8', '#27508f');
  // 줄무늬
  const stripe = (p: Pen, pts: [number, number][]) => fill(p, ink, (q) => blob(q, pts, 0.7));
  mirror(c, (p) => {
    stripe(p, [[12, 30], [24, 28], [20, 50], [10, 62]]);
    stripe(p, [[38, 38], [50, 50], [38, 60], [26, 66]]);
    stripe(p, [[66, 84], [54, 92], [42, 92], [54, 84]]);
    stripe(p, [[68, 112], [54, 114], [44, 110], [56, 105]]);
    stripe(p, [[58, 138], [46, 134], [40, 126], [52, 128]]);
  });
  fill(c, ink, (p) => blob(p, [[95, 26], [105, 26], [103, 52], [100, 62], [97, 52]], 0.7));
  fill(c, '#fff', (p) => blob(p, [[100, 112], [126, 118], [136, 140], [120, 160], [100, 164], [80, 160], [64, 140], [74, 118]], 0.6));
  keen(c, 32, 88, 17, '#39c6ff', ink);
  fill(c, '#ff7f9e', (p) => blob(p, [[86, 114], [114, 114], [108, 126], [100, 131], [92, 126]], 0.6));
  line(c, ink, 5, (p) => {
    p.moveTo(100, 130);
    p.lineTo(100, 140);
    p.moveTo(78, 138);
    p.quadraticCurveTo(88, 152, 100, 140);
    p.quadraticCurveTo(112, 152, 122, 138);
  });
  for (const x of [84, 116]) fill(c, '#fff', (p) => blob(p, [[x - 5, 145], [x + 5, 145], [x, 160]], 0.4));
};

/** 앞발: 위쪽으로 뻗는다 */
const paw: Draw = (c) => {
  lump(c, (p) => blob(p, [[100, 26], [140, 36], [152, 72], [138, 104], [134, 170], [66, 170], [62, 104], [48, 72], [60, 36]], 0.55), '#ffffff', '#b9d4f5', '#27508f');
  for (const y of [122, 144]) fill(c, '#16243d', (p) => blob(p, [[66, y - 5], [92, y], [68, y + 7]], 0.5));
  for (const y of [122, 144]) fill(c, '#16243d', (p) => blob(p, [[134, y - 5], [108, y], [132, y + 7]], 0.5));
  for (const x of [68, 90, 111, 132]) {
    fill(c, '#7fd6ff', (p) => blob(p, [[x - 6, 44], [x + 6, 44], [x + (x - 100) * 0.12, 4]], 0.5));
    line(c, '#8fb6e4', 4, (p) => {
      p.moveTo(x, 48);
      p.lineTo(x, 62);
    });
  }
  fill(c, '#ff9db4', (p) => blob(p, [[80, 86], [100, 76], [120, 86], [114, 104], [86, 104]], 0.6));
};

// ---------- 용 (오른쪽을 본다)

const SCALE = '#0a5a52';

function dragonFace(c: Pen): void {
  // 갈기
  lump(c, (p) => {
    p.moveTo(92, 40);
    p.lineTo(40, 22);
    p.lineTo(58, 58);
    p.lineTo(14, 62);
    p.lineTo(44, 92);
    p.lineTo(8, 112);
    p.lineTo(46, 122);
    p.lineTo(26, 154);
    p.lineTo(80, 148);
    p.closePath();
  }, '#ffe27a', '#f59a22', '#8a4508', 6);
  // 뿔
  for (const [dx, dy] of [[0, 0], [26, 6]] as const) {
    lump(c, (p) => blob(p, [[86 + dx, 50 + dy], [70 + dx, 26 + dy], [62 + dx, 6 + dy], [80 + dx, 18 + dy], [104 + dx, 44 + dy]], 0.6), '#fff3b8', '#e9b13c', '#8a5a10', 5);
  }
  // 아래턱
  lump(c, (p) => blob(p, [[74, 124], [120, 134], [168, 138], [160, 158], [112, 168], [72, 154]], 0.55), '#8ff0d2', '#17a08a', SCALE, 6);
  fill(c, '#b3263f', (p) => blob(p, [[96, 122], [170, 124], [160, 142], [110, 146]], 0.5));
  // 머리와 긴 주둥이
  lump(c, (p) => blob(p, [[58, 66], [92, 44], [124, 56], [146, 82], [178, 88], [194, 108], [182, 128], [140, 128], [104, 134], [66, 132], [48, 100]], 0.55), '#b4ffe6', '#17ae95', SCALE);
  for (const x of [132, 152, 172]) fill(c, '#fff', (p) => blob(p, [[x - 6, 124], [x + 6, 124], [x, 141]], 0.4));
  fill(c, SCALE, (p) => oval(p, 178, 102, 6, 4.5, 0.4));
  // 눈
  fill(c, '#06332f', (p) => blob(p, [[88, 84], [104, 72], [130, 84], [122, 100], [100, 102]], 0.6));
  fill(c, '#ffe14a', (p) => oval(p, 109, 88, 11, 10));
  fill(c, '#06332f', (p) => oval(p, 112, 88, 4, 9));
  fill(c, '#fff', (p) => oval(p, 106, 83, 3.4));
  line(c, '#ffd35c', 8, (p) => {
    p.moveTo(86, 74);
    p.quadraticCurveTo(108, 58, 134, 78);
  });
  // 수염
  line(c, '#ffd35c', 5, (p) => {
    p.moveTo(174, 118);
    p.quadraticCurveTo(170, 160, 132, 176);
  });
}

function scaleRow(c: Pen, x: number, y: number): void {
  for (const dy of [-18, 0, 18]) {
    line(c, 'rgba(8,80,72,0.5)', 5, (p) => p.arc(x, y + dy, 11, Math.PI * 0.6, Math.PI * 1.4));
  }
}

/** 몸통 한 마디: 이어 붙여 긴 몸이 된다 */
const dragonBody: Draw = (c) => {
  fill(c, '#8a4508', (p) => blob(p, [[60, 60], [84, 8], [108, 40], [140, 60]], 0.4));
  fill(c, '#ffc648', (p) => blob(p, [[68, 60], [86, 20], [106, 46], [132, 62]], 0.4));
  lump(c, (p) => oval(p, 100, 106, 62, 58), '#9dfadc', '#149c87', SCALE);
  fill(c, '#ffeab0', (p) => blob(p, [[52, 138], [100, 128], [148, 138], [130, 160], [100, 166], [70, 160]], 0.6));
  scaleRow(c, 92, 94);
  scaleRow(c, 124, 94);
};

const dragonTail: Draw = (c) => {
  lump(c, (p) => {
    p.moveTo(96, 100);
    p.lineTo(20, 40);
    p.lineTo(44, 86);
    p.lineTo(4, 100);
    p.lineTo(44, 116);
    p.lineTo(20, 160);
    p.closePath();
  }, '#ffe27a', '#f59a22', '#8a4508', 6);
  lump(c, (p) => blob(p, [[74, 100], [110, 70], [176, 60], [176, 140], [110, 130]], 0.6), '#9dfadc', '#149c87', SCALE);
};

/** 판 위의 용: 날아갈 쪽으로 길게 누운 몸. 아래위로 나는 용은 이 그림을 세운 것 */
const dragon: Draw = (c) => {
  // 꼬리에서 목까지 물결치는 몸
  const spine = (p: Pen) => {
    p.moveTo(30, 76);
    p.bezierCurveTo(24, 128, 44, 154, 66, 144);
    p.bezierCurveTo(90, 132, 84, 92, 118, 96);
  };
  c.save();
  c.translate(4, 6);
  lump(c, (p) => blob(p, [[18, 84], [4, 44], [20, 52], [28, 22], [38, 52], [54, 46], [38, 84]], 0.4), '#ffe27a', '#f59a22', '#8a4508', 5);
  c.restore();
  // 등지느러미
  for (const [x, y, r] of [[20, 112, -1.9], [36, 152, -2.6], [76, 108, -0.7]] as const) {
    c.save();
    c.translate(x, y);
    c.rotate(r);
    lump(c, (p) => blob(p, [[-13, 8], [0, -17], [13, 8]], 0.3), '#ffe27a', '#f59a22', '#8a4508', 5);
    c.restore();
  }
  line(c, SCALE, 47, spine);
  line(c, '#1fb79e', 33, spine);
  c.save();
  c.translate(-3, -5);
  line(c, '#a9ffe4', 11, spine);
  c.restore();
  c.save();
  c.translate(64, 28);
  c.scale(0.68, 0.68);
  dragonFace(c);
  c.restore();
};

// ---------- 불사조

/** 오른쪽 날개. 어깨가 (40, 130) */
const wing: Draw = (c) => {
  const feather = (tip: [number, number], root: [number, number], w: number, light: string, dark: string) => {
    const [dx, dy] = [tip[0] - root[0], tip[1] - root[1]];
    const n = Math.hypot(dx, dy);
    const [nx, ny] = [(-dy / n) * w, (dx / n) * w];
    lump(c, (p) => {
      p.moveTo(root[0] - nx * 0.6, root[1] - ny * 0.6);
      p.quadraticCurveTo(root[0] + dx * 0.55 - nx * 1.7, root[1] + dy * 0.55 - ny * 1.7, tip[0], tip[1]);
      p.quadraticCurveTo(root[0] + dx * 0.6 + nx * 1.3, root[1] + dy * 0.6 + ny * 1.3, root[0] + nx * 0.6, root[1] + ny * 0.6);
      p.closePath();
    }, light, dark, '#8f1408', 5);
  };
  feather([190, 122], [58, 132], 13, '#ff9a3a', '#e8351a');
  feather([194, 88], [56, 122], 15, '#ffae3e', '#ec3c1a');
  feather([180, 50], [54, 112], 16, '#ffc34a', '#f04a1a');
  feather([146, 16], [50, 106], 16, '#ffd95c', '#f5651c');
  lump(c, (p) => blob(p, [[30, 150], [24, 116], [48, 78], [78, 74], [92, 98], [76, 130], [52, 150]], 0.6), '#fff09a', '#ff9a26', '#8f1408', 6);
};

const phoenixBody: Draw = (c) => {
  // 꼬리깃
  for (const [x, len, color] of [[72, 184, '#f0401c'], [128, 184, '#f0401c'], [100, 196, '#ff7a20']] as const) {
    lump(c, (p) => blob(p, [[100 + (x - 100) * 0.3, 118], [x + 13, 158], [x, len], [x - 13, 158]], 0.6), '#ffcf52', color, '#8f1408', 5);
  }
  lump(c, (p) => blob(p, [[100, 70], [132, 84], [138, 116], [122, 144], [100, 152], [78, 144], [62, 116], [68, 84]], 0.6), '#ff9a3a', '#e22a12', '#8f1408');
  fill(c, '#ffd25a', (p) => blob(p, [[100, 104], [120, 110], [116, 134], [100, 144], [84, 134], [80, 110]], 0.6));
  // 볏
  for (const [x, y] of [[66, 12], [134, 12], [100, 0]] as const) {
    lump(c, (p) => blob(p, [[90, 48], [x - 6, y + 18], [x, y + 2], [x + 9, y + 20], [110, 48]], 0.6), '#fff09a', '#ff7a1e', '#8f1408', 4);
  }
  lump(c, (p) => blob(p, [[100, 32], [130, 40], [142, 66], [130, 92], [100, 102], [70, 92], [58, 66], [70, 40]], 0.6), '#fff6b0', '#ffb52a', '#8f1408');
  keen(c, 21, 64, 13, '#ff5a2a', '#541005');
  lump(c, (p) => blob(p, [[87, 76], [100, 70], [113, 76], [100, 104]], 0.6), '#ff8a4a', '#e2401c', '#7a1206', 4);
};

const phoenix: Draw = (c) => {
  for (const s of [-1, 1]) {
    c.save();
    c.translate(100 + s * 14, 112);
    c.scale(s, 1);
    c.rotate(-0.3);
    c.scale(0.6, 0.66);
    c.translate(-40, -130);
    wing(c);
    c.restore();
  }
  c.save();
  c.translate(17, 26);
  c.scale(0.83, 0.83);
  phoenixBody(c);
  c.restore();
};

// ---------- 구미호

export const TIP = ['#7be04f', '#4da3ff', '#ffd23a', '#ff7fb0', '#a47bff'] as const;

/** 꼬리 하나: 뿌리가 (100, 190), 위로 뻗는다. 끝의 빛깔은 다섯 동물의 색 */
function tail(c: Pen, tip: string): void {
  const shape = (p: Pen) => blob(p, [[100, 192], [84, 160], [66, 108], [70, 62], [96, 12], [128, 56], [136, 106], [116, 160]], 0.6);
  lump(c, shape, '#ffffff', '#dfe3ff', '#5a4aa8', 7);
  c.save();
  c.beginPath();
  shape(c);
  c.clip();
  const g = c.createLinearGradient(0, 14, 0, 96);
  g.addColorStop(0, tip);
  g.addColorStop(0.55, tip);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 200, 100);
  c.restore();
}

const foxFace: Draw = (c) => {
  mirror(c, (p) => {
    lump(p, (q) => {
      q.moveTo(14, 74);
      q.quadraticCurveTo(40, 40, 66, 14);
      q.quadraticCurveTo(82, 54, 72, 98);
      q.closePath();
    }, '#ffffff', '#e2e4ff', '#5a4aa8');
    fill(p, '#ff6f8f', (q) => blob(q, [[36, 68], [60, 38], [64, 78]], 0.5));
  });
  lump(c, (p) => {
    p.moveTo(100, 62);
    p.bezierCurveTo(150, 62, 178, 92, 186, 116);
    p.bezierCurveTo(164, 128, 146, 148, 128, 166);
    p.quadraticCurveTo(100, 190, 72, 166);
    p.bezierCurveTo(54, 148, 36, 128, 14, 116);
    p.bezierCurveTo(22, 92, 50, 62, 100, 62);
    p.closePath();
  }, '#ffffff', '#dadfff', '#5a4aa8');
  // 이마와 볼의 붉은 무늬
  fill(c, '#ff4f78', (p) => blob(p, [[100, 68], [108, 82], [100, 98], [92, 82]], 0.6));
  mirror(c, (p) => {
    // 가늘게 웃는 눈
    line(p, '#2e2264', 8, (q) => {
      q.moveTo(20, 116);
      q.quadraticCurveTo(38, 96, 58, 106);
    });
    line(p, '#ff4f78', 6, (q) => {
      q.moveTo(58, 102);
      q.lineTo(70, 94);
    });
    line(p, '#ff4f78', 5, (q) => {
      q.moveTo(40, 132);
      q.lineTo(58, 126);
    });
  });
  fill(c, '#2e2264', (p) => blob(p, [[90, 148], [110, 148], [100, 160]], 0.7));
  line(c, '#2e2264', 4.5, (p) => {
    p.moveTo(86, 166);
    p.quadraticCurveTo(100, 176, 114, 166);
  });
};

export const FAN = Array.from({ length: 9 }, (_, i) => (i - 4) * 0.36);

const fox: Draw = (c) => {
  // 바깥 꼬리부터
  for (const i of [0, 8, 1, 7, 2, 6, 3, 5, 4]) {
    c.save();
    c.translate(100, 122);
    c.rotate(FAN[i]!);
    c.scale(0.44, 0.55);
    c.translate(-100, -190);
    tail(c, TIP[(i * 2) % 5]!);
    c.restore();
  }
  c.save();
  c.translate(39, 66);
  c.scale(0.61, 0.61);
  foxFace(c);
  c.restore();
};

export const MYTHIC_ART = {
  tiger,
  paw,
  dragon,
  dragonHead: ((c) => dragonFace(c)) as Draw,
  dragonBody,
  dragonTail,
  phoenix,
  phoenixBody,
  phoenixWing: wing,
  fox,
  foxFace,
  foxTail0: ((c) => tail(c, TIP[0])) as Draw,
  foxTail1: ((c) => tail(c, TIP[1])) as Draw,
  foxTail2: ((c) => tail(c, TIP[2])) as Draw,
  foxTail3: ((c) => tail(c, TIP[3])) as Draw,
  foxTail4: ((c) => tail(c, TIP[4])) as Draw,
} satisfies Record<string, Draw>;

// ---------- 효과의 조각 (흰색으로 그려 두고 쓸 때 물들인다)

function soft(c: Pen, stops: [number, number][], r = 98): void {
  const g = c.createRadialGradient(100, 100, 0, 100, 100, r);
  for (const [t, a] of stops) g.addColorStop(t, `rgba(255,255,255,${a})`);
  c.fillStyle = g;
  c.fillRect(0, 0, 200, 200);
}

export const BIT_ART = {
  glow: (c) => soft(c, [[0, 0.95], [0.18, 0.62], [0.42, 0.24], [0.7, 0.06], [1, 0]]),
  /** 가운데가 꽉 찬 빛 */
  core: (c) => soft(c, [[0, 1], [0.34, 1], [0.5, 0.55], [0.72, 0.14], [1, 0]]),
  ring: (c) => soft(c, [[0, 0], [0.62, 0], [0.8, 0.22], [0.9, 1], [0.94, 0.85], [1, 0]]),
  dot: (c) => fill(c, '#fff', (p) => oval(p, 100, 100, 78)),
  puff: (c) => {
    for (const [x, y, r] of [[78, 104, 56], [122, 92, 54], [104, 126, 52], [96, 74, 46]] as const) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.8)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.5)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 200, 200);
    }
  },
  spark: (c) => {
    fill(c, '#fff', (p) => {
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 17 : 96;
        p.lineTo(100 + Math.cos((i * TAU) / 8) * r, 100 + Math.sin((i * TAU) / 8) * r);
      }
    });
    soft(c, [[0, 0.8], [0.3, 0.2], [0.6, 0]]);
  },
  /** 불꽃 혀: 위로 뾰족 */
  flame: (c) => {
    c.filter = 'blur(5px)';
    fill(c, 'rgba(255,255,255,0.55)', (p) => blob(p, [[104, 6], [130, 62], [158, 108], [148, 164], [100, 188], [52, 164], [42, 110], [76, 72]], 0.6));
    c.filter = 'blur(3px)';
    fill(c, '#fff', (p) => blob(p, [[104, 58], [122, 96], [134, 134], [122, 164], [100, 174], [76, 164], [66, 134], [86, 102]], 0.6));
    c.filter = 'none';
  },
  /** 길게 끄는 빛: 오른쪽이 머리 */
  streak: (c) => {
    const g = c.createLinearGradient(4, 0, 196, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.96, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.filter = 'blur(4px)';
    fill(c, g as unknown as string, (p) => blob(p, [[6, 100], [120, 82], [188, 92], [194, 100], [188, 108], [120, 118]], 0.5));
    c.filter = 'none';
  },
  /** 양쪽으로 스러지는 띠 */
  band: (c) => {
    const g = c.createLinearGradient(0, 0, 0, 200);
    g.addColorStop(0.02, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.98, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 200, 200);
  },
  /** 할퀸 자국 하나: 세로로 휜 칼날 */
  claw: (c) => {
    c.filter = 'blur(3px)';
    fill(c, 'rgba(255,255,255,0.6)', (p) => blob(p, [[120, 2], [128, 60], [112, 130], [76, 198], [86, 128], [98, 60]], 0.6));
    c.filter = 'none';
    fill(c, '#fff', (p) => blob(p, [[119, 12], [120, 62], [105, 128], [80, 188], [94, 128], [106, 62]], 0.6));
  },
  feather: (c) => {
    fill(c, '#fff', (p) => blob(p, [[100, 8], [134, 60], [130, 124], [104, 190], [72, 124], [68, 60]], 0.6));
    line(c, 'rgba(0,0,0,0.18)', 6, (p) => {
      p.moveTo(101, 40);
      p.lineTo(103, 186);
    });
  },
  /** 판의 칸과 바탕 */
  slab: (c) => fill(c, '#fff', (p) => p.roundRect(4, 4, 192, 192, 44)),
  frame: (c) => line(c, '#fff', 13, (p) => p.roundRect(14, 14, 172, 172, 42)),
  chevron: (c) =>
    line(c, '#fff', 26, (p) => {
      p.moveTo(76, 44);
      p.lineTo(130, 100);
      p.lineTo(76, 156);
    }),
} satisfies Record<string, Draw>;
