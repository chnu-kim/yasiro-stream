// 31안(12-13 사용자 "다 해보자", TGA 2026 올해의 게임 참고): 두 판이 내려올 자리 위에서 켜지는 빛 원뿔과, 판과 함께 떨어지는 금빛 반짝이.
// 둘 다 무대 안 3D 물체다(평면 효과로 만들면 조잡해 보였다: 23안 빛 웅덩이). 판 자리(cards)는 이음 카메라 앞 월드 좌표.
import * as THREE from 'three';
import type { OpeningKit, Slot } from './index';

const CONE_VS = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vY;
void main() {
  vY = uv.y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
// 원뿔 옆면을 정면으로 볼수록 빛 기둥이 두꺼우니 밝게(가장자리는 사라짐), 위(광원)는 밝고 아래로 흐려진다
const CONE_FS = /* glsl */ `
uniform vec3 color; uniform float level;
varying vec3 vN; varying vec3 vV; varying float vY;
void main() {
  float f = abs(dot(normalize(vN), normalize(vV)));
  // pow(음수)는 NaN이고 블룸이 NaN을 화면 전체로 번져 프레임이 통째로 검게 비었다(12-13 A31-d). y를 0..1로 묶는다
  float y = clamp(vY, 0.0, 1.0);
  float a = level * pow(f, 1.6) * pow(y, 0.8) * smoothstep(0.0, 0.3, y);
  gl_FragColor = vec4(color * a, a);
}`;

const N_GLINT = 420;

interface Fx {
  kit: OpeningKit;
  group: THREE.Group;
  cones: THREE.Mesh[];
  coneMats: THREE.ShaderMaterial[];
  points: THREE.Points;
  seed: Float32Array; // 판 번호(0/1)·가로·깊이·속도·위상·밝기
  pos: Float32Array;
  col: Float32Array;
}
let fx: Fx | null = null;

function glintTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,240,200,0.8)');
  r.addColorStop(1, 'rgba(255,220,150,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function make(kit: OpeningKit): Fx {
  const group = new THREE.Group();
  group.renderOrder = 5;
  const cones: THREE.Mesh[] = [];
  const coneMats: THREE.ShaderMaterial[] = [];
  for (let j = 0; j < 2; j++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: CONE_VS,
      fragmentShader: CONE_FS,
      uniforms: { color: { value: new THREE.Color(1.0, 0.86, 0.62) }, level: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 1, 1, 64, 1, true), mat);
    m.frustumCulled = false;
    cones.push(m);
    coneMats.push(mat);
    group.add(m);
  }
  const seed = new Float32Array(N_GLINT * 6);
  let s = 12345;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N_GLINT; i++) {
    seed[i * 6] = i % 2;
    seed[i * 6 + 1] = (rnd() * 2 - 1) * (0.25 + 0.75 * rnd());
    seed[i * 6 + 2] = rnd() * 2 - 1;
    seed[i * 6 + 3] = 0.45 + 0.5 * rnd();
    seed[i * 6 + 4] = rnd();
    seed[i * 6 + 5] = 0.35 + 0.65 * rnd();
  }
  const pos = new Float32Array(N_GLINT * 3);
  const col = new Float32Array(N_GLINT * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pm = new THREE.PointsMaterial({
    size: kit.portrait ? 0.06 : 0.05,
    map: glintTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const points = new THREE.Points(geo, pm);
  points.frustumCulled = false;
  group.add(points);
  kit.ctx.scene.add(group);
  return { kit, group, cones, coneMats, points, seed, pos, col };
}

/** cone: 빛 원뿔 밝기(0~1), rain: 반짝이 양(0~1), rt: 반짝이가 떨어지기 시작한 뒤 초, top: 원뿔 꼭대기 높이(판 가운데 위 m) */
export function fx31(kit: OpeningKit, cards: [Slot, Slot] | null, cone: number, rain: number, rt: number, top: number) {
  // 세기가 0이어도 보이는 채로 둔다: 처음 보일 때 셰이더를 만들며 한 프레임 비었다(12-13 A31-d 15.7초). 호출 쪽이 미리(두 판 시작부터) 부른다
  if (!cards) {
    if (fx) fx.group.visible = false;
    return;
  }
  if (!fx || fx.kit !== kit) {
    if (fx) fx.group.removeFromParent();
    fx = make(kit);
  }
  fx.group.visible = true;
  const below = 1.1;
  cards.forEach((cd, j) => {
    const h = cd.s * 1.25;
    const len = top + below + h / 2;
    const m = fx!.cones[j];
    m.scale.set(cd.s * 0.95, len, cd.s * 0.95);
    m.position.set(cd.p.x, cd.p.y + top - len / 2, cd.p.z);
    fx!.coneMats[j].uniforms.level.value = 0.45 * cone;
  });
  const { seed, pos, col } = fx;
  for (let i = 0; i < N_GLINT; i++) {
    const cd = cards[seed[i * 6]];
    const span = top + cd.s * 0.8;
    const fall = (seed[i * 6 + 4] * span + rt * seed[i * 6 + 3] * 1.1) % span;
    // 처음엔 위쪽에서만 떨어지기 시작한다(첫 줄이 한꺼번에 화면 가득 생기지 않게)
    const born = rt > 0 && seed[i * 6 + 4] * span < rt * 1.6 ? 1 : 0;
    pos[i * 3] = cd.p.x + seed[i * 6 + 1] * cd.s * 0.75;
    pos[i * 3 + 1] = cd.p.y + top - fall;
    pos[i * 3 + 2] = cd.p.z + seed[i * 6 + 2] * 0.35;
    const tw = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(rt * (6 + 5 * seed[i * 6 + 3]) + seed[i * 6 + 4] * 40), 3);
    const k = 1.6 * rain * born * seed[i * 6 + 5] * tw;
    col[i * 3] = 1.0 * k;
    col[i * 3 + 1] = 0.82 * k;
    col[i * 3 + 2] = 0.5 * k;
  }
  fx.points.geometry.attributes.position.needsUpdate = true;
  fx.points.geometry.attributes.color.needsUpdate = true;
}
