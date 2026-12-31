// 안경 없이 할 때의 방: 따뜻한 나무 책상에 창가의 빛, 찻잔과 작은 화분, 풍선 펌프와 아직 안 분 풍선 몇 개.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRng } from '../sim/index.js';
import { boxShade } from './shade.ts';
import { canvas, paintWood, texture } from './textures.ts';

const BACK = 0x8f5f3e;

const turned = (pts: readonly (readonly [number, number])[], n = 36): THREE.BufferGeometry => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const lathe = (pts: readonly (readonly [number, number])[], m: THREE.Material, n = 36): THREE.Mesh => new THREE.Mesh(turned(pts, n), m);

/** 둥근 물건의 그늘 */
function under(r: number): THREE.Mesh {
  const s = boxShade(r * 2, r * 2, r * 0.8, 0.8, r);
  s.position.y = 0.0012;
  return s;
}

function cup(): THREE.Group {
  const g = new THREE.Group();
  const clay = new THREE.MeshStandardMaterial({ color: 0xf3e9dc, roughness: 0.28, envMapIntensity: 0.8 });
  const tea = new THREE.MeshStandardMaterial({ color: 0x8a4a14, roughness: 0.08, envMapIntensity: 1 });
  const body = turned([[0, 0], [0.021, 0], [0.022, 0.004], [0.031, 0.014], [0.036, 0.036], [0.037, 0.056], [0.0345, 0.056], [0.033, 0.036], [0.0325, 0.03]]); // prettier-ignore
  const ear = new THREE.TorusGeometry(0.014, 0.0035, 10, 20, Math.PI * 1.25).rotateZ(-Math.PI * 0.62).translate(0.038, 0.032, 0);
  const top = new THREE.Mesh(new THREE.CircleGeometry(0.0342, 32).rotateX(-Math.PI / 2), tea);
  top.position.y = 0.045;
  g.add(new THREE.Mesh(mergeGeometries([body, ear]), clay), top, under(0.04));
  return g;
}

function plant(): THREE.Group {
  const g = new THREE.Group();
  g.add(lathe([[0, 0], [0.032, 0], [0.034, 0.003], [0.046, 0.062], [0.049, 0.064], [0.049, 0.074], [0.044, 0.074], [0.042, 0.062], [0, 0.062]], new THREE.MeshStandardMaterial({ color: 0xb35c38, roughness: 0.75, envMapIntensity: 0.5 }))); // prettier-ignore
  const leaf = new THREE.SphereGeometry(1, 14, 8).scale(0.012, 0.0045, 0.03).translate(0, 0, 0.026);
  const leaves = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, envMapIntensity: 0.6 }), 34);
  const r = makeRng(8);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  o.rotation.order = 'YXZ';
  for (let i = 0; i < 34; i++) {
    const k = i / 34;
    o.position.set(0, 0.066 + k * 0.03, 0);
    o.rotation.set(-0.15 - k * 1.15, i * 2.399, 0);
    o.scale.setScalar(1.15 - k * 0.55);
    o.updateMatrix();
    leaves.setMatrixAt(i, o.matrix);
    leaves.setColorAt(i, c.setHSL(0.29 + r() * 0.05, 0.36 + r() * 0.12, 0.17 + k * 0.1 + r() * 0.04));
  }
  g.add(leaves, under(0.045));
  return g;
}

/** 손 펌프 */
function pump(): THREE.Group {
  const g = new THREE.Group();
  const cream = new THREE.MeshStandardMaterial({ color: 0xfff0d6, roughness: 0.35, envMapIntensity: 0.8 });
  const mint = new THREE.MeshStandardMaterial({ color: 0x6fd6ac, roughness: 0.35, envMapIntensity: 0.8 });
  const body = turned([[0, 0], [0.021, 0], [0.0225, 0.002], [0.0225, 0.115], [0.02, 0.118], [0.006, 0.119], [0.006, 0.15]]);
  const collar = turned([[0.0227, 0.0], [0.0245, 0.002], [0.0245, 0.016], [0.0227, 0.018]]);
  const lip = turned([[0.0227, 0.098], [0.0245, 0.1], [0.0245, 0.112], [0.0227, 0.114]]);
  const nose = turned([[0.0, -0.034], [0.0035, -0.034], [0.0042, -0.02], [0.009, -0.004], [0.013, 0]]);
  const grip = new THREE.CapsuleGeometry(0.0085, 0.045, 6, 14).rotateZ(Math.PI / 2).translate(0, 0.156, 0);
  g.add(new THREE.Mesh(body, cream), new THREE.Mesh(mergeGeometries([collar, lip, nose, grip.toNonIndexed()].map((x) => (x.index ? x.toNonIndexed() : x))), mint));
  // 책상에 뉘어 둔다
  for (const m of [...g.children]) m.position.y = -0.07;
  const lay = new THREE.Group();
  g.rotation.set(0, 0, Math.PI / 2);
  g.position.y = 0.0245;
  const shade = boxShade(0.17, 0.045, 0.03, 0.8, 0.02);
  shade.position.y = 0.0012;
  lay.add(g, shade);
  return lay;
}

/** 아직 안 분 풍선 셋 */
function flat(): THREE.Group {
  const g = new THREE.Group();
  const one = new THREE.CapsuleGeometry(0.0135, 0.026, 6, 16).scale(1, 1, 0.32).translate(0, 0.012, 0);
  const tail = new THREE.CylinderGeometry(0.004, 0.0052, 0.024, 12).scale(1, 1, 0.5).translate(0, -0.024, 0);
  const lip = new THREE.TorusGeometry(0.0052, 0.0014, 8, 14).rotateX(Math.PI / 2).scale(1, 1, 0.55).translate(0, -0.036, 0);
  const shape = mergeGeometries([one, tail, lip]);
  const m = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ roughness: 0.36, envMapIntensity: 0.9 }), 3);
  const o = new THREE.Object3D();
  [[0, 0, 0.5, 0xffc93c], [0.045, 0.018, -0.7, 0x8c9bff], [0.012, 0.055, 2.1, 0xff5f4d]].forEach(([x, z, a, c], i) => {
    o.position.set(x!, 0.0052, z!);
    o.rotation.set(-Math.PI / 2, 0, a!);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    m.setColorAt(i, new THREE.Color(c));
  });
  const s = boxShade(0.085, 0.09, 0.025, 0.5, 0.04);
  s.position.set(0.02, 0.001, 0.024);
  g.add(m, s);
  return g;
}

export class Room {
  readonly group = new THREE.Group();
  private readonly props: readonly THREE.Object3D[];
  static readonly back = new THREE.Color(BACK);
  static readonly fog = new THREE.Fog(BACK, 1.9, 4.6);

  constructor() {
    const [c, g] = canvas(1024, 1024);
    paintWood(g, 0, 0, 1024, 1024, { dark: 0x57331f, light: 0x8d5a38, rings: 9, bend: 0.14, bold: 0.6, seed: 44 });
    // 널빤지 사이 틈
    for (const x of [0, 341, 682]) {
      g.fillStyle = 'rgba(30, 14, 6, 0.55)';
      g.fillRect(x, 0, 3, 1024);
      g.fillStyle = 'rgba(255, 210, 160, 0.12)';
      g.fillRect(x + 3, 0, 2, 1024);
    }
    const map = texture(c);
    map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
    map.repeat.set(5, 5);
    map.rotation = Math.PI / 2;
    const top = new THREE.MeshStandardMaterial({ map, roughness: 0.55, envMapIntensity: 0.4 });
    // 창으로 비껴 든 햇빛이 책상에 네모나게 앉는다
    top.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDesk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDesk = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDesk;').replace(
        '#include <opaque_fragment>',
        `
	{
		vec2 q = mat2( 0.906, -0.423, 0.423, 0.906 ) * ( vDesk.xz - vec2( 0.05, -0.42 ) );
		vec2 pane = vec2( 0.62, 0.82 );
		vec2 f = abs( fract( q / pane + 0.5 ) - 0.5 );
		float in4 = smoothstep( 1.08, 0.98, abs( q.x ) / pane.x ) * smoothstep( 1.06, 0.98, abs( q.y ) / pane.y );
		float bar = smoothstep( 0.0, 0.035, min( 0.5 - f.x, 1.0 ) * pane.x ) * smoothstep( 0.0, 0.035, ( 0.5 - f.y ) * pane.y );
		outgoingLight *= 0.86 + vec3( 0.62, 0.50, 0.34 ) * in4 * bar;
	}
	#include <opaque_fragment>`,
      );
    };
    const desk = new THREE.Mesh(new THREE.CircleGeometry(4.2, 48).rotateX(-Math.PI / 2), top);
    desk.position.y = -0.0005;
    this.props = [cup(), plant(), pump(), flat()];
    this.group.add(desk, ...this.props);
    this.arrange(false);
  }

  /** 세로로 긴 화면은 위쪽에, 넓은 화면은 양옆에 놓는다 */
  arrange(tall: boolean): void {
    const at = tall
      ? [[0.3, -0.85, 0.6], [-0.3, -0.87, 0], [-0.03, -0.84, 0.35], [0.15, -0.76, 0.2]]
      : [[0.58, -0.36, 0.5], [-0.6, -0.42, 0], [0.62, 0.08, 1.25], [-0.6, 0.08, 0.3]]; // prettier-ignore
    this.props.forEach((p, i) => {
      p.position.set(at[i]![0]!, 0, at[i]![1]!);
      p.rotation.y = at[i]![2]!;
    });
  }
}
