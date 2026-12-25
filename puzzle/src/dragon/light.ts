// 둘레의 빛: 비늘과 금빛 뿔에 비치는 작은 방을 코드로 짓는다. 그림 파일은 없다.
import * as THREE from 'three';

function panel(scene: THREE.Scene, w: number, h: number, at: readonly [number, number, number], color: number, power: number): void {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
  m.position.set(...at);
  m.lookAt(0, 0, 0);
  scene.add(m);
}

/** 어두운 화면용: 위의 넓은 불빛, 옆의 민트, 뒤의 따뜻한 띠 */
export function makeRoom(r: THREE.WebGLRenderer, bright: boolean): THREE.Texture {
  const s = new THREE.Scene();
  s.background = new THREE.Color(bright ? 0x6f6c68 : 0x15191b);
  panel(s, 7, 4, [-3, 7, 3], 0xfff0dc, bright ? 7 : 8);
  panel(s, 2.2, 6, [8, 3, 1.5], 0xbfe9ff, bright ? 3 : 4);
  panel(s, 2, 5, [-8, 2, -2], 0x7fddb6, bright ? 1.2 : 3);
  panel(s, 9, 1.4, [0, 3, -8], 0xffc48a, bright ? 3 : 5);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 24).rotateX(-Math.PI / 2).translate(0, -2.5, 0), new THREE.MeshBasicMaterial({ color: bright ? 0x5a5048 : 0x0a0d0e }));
  s.add(floor);
  const pm = new THREE.PMREMGenerator(r);
  const t = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  s.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return t;
}
