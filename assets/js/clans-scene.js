/* =========================================================================
   clans-scene.js — 3D-макет района у Центрального парка.

   Дома настоящие: контуры, высота и цвет из OpenStreetMap и Overture Maps
   (assets/clans/_README.md). Окна рисует шейдер. Кадр зависит только от
   прогресса: draw(p) можно вызывать в любом порядке.
   ========================================================================= */
import * as T from '/assets/vendor/three-0.180.0.min.js';
import { cells, contested, routes, state, span, ease, R } from './clans-story.js';

const COLORS = { a: '#00C7BE', b: '#FF6B35', you: '#CCFF40', lena: '#5AC8FA', max: '#AF7BFF' };
const THEME = {
  dark: { block: '#1D2530', street: '#46505E', park: '#1E4A33', water: '#1D4A66', side: '#111822', tree: '#3E8A5B', sky: '#8FA9D6', ground: '#141A26', sun: '#C9D8FF', sunK: 1.5, skyK: 1.15, facade: 0.36, night: 1, fill: 0.36, ink: '#F4F7FA' },
  light: { block: '#D3D3CE', street: '#8E9499', park: '#8DBB78', water: '#7DB6CE', side: '#A9B1B3', tree: '#5E9455', sky: '#DCEBFF', ground: '#A79F90', sun: '#FFF1DA', sunK: 2.5, skyK: 1.45, facade: 1, night: 0, fill: 0.4, ink: '#0B1118' },
};
const W = 36, H = 27;                     // размер карты улиц в сотнях метров
const ASSETS = '/assets/clans/';

export async function createScene(canvas, { small }) {
  const [city, mask] = await Promise.all([
    fetch(ASSETS + 'city.json').then(r => { if (!r.ok) throw new Error('city.json: ' + r.status); return r.json(); }),
    new T.TextureLoader().loadAsync(ASSETS + 'map.webp'),
  ]);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;       // город неподвижен: тень считается один раз
  mask.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new T.Scene();
  const trash = [mask];
  const own = thing => { trash.push(thing); return thing; };
  const sky = new T.HemisphereLight(), sun = new T.DirectionalLight();
  sun.position.set(16, 20, 15);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 17, bottom: -17, near: 1, far: 60 });
  sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
  sun.shadow.normalBias = 0.02;
  scene.add(sky, sun);
  const shared = { night: { value: 0 }, facade: { value: 1 }, take: { value: [0, 0] }, cA: { value: new T.Color(COLORS.a) }, cB: { value: new T.Color(COLORS.b) } };

  /* ---- Сборка геометрии ---------------------------------------------------------- */
  const corner = (n, q) => [Math.sin(n * Math.PI / 3) * q, Math.cos(n * Math.PI / 3) * q];
  const geometry = (position, extra = {}) => {
    const g = own(new T.BufferGeometry());
    g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    for (const [name, [data, size]] of Object.entries(extra)) g.setAttribute(name, new T.Float32BufferAttribute(data, size));
    return g;
  };
  // Плоские фигуры сразу для списка сот: одна геометрия — один вызов отрисовки.
  const flat = {
    fill: () => { const v = []; for (let n = 0; n < 6; n++) v.push([0, 0], corner(n, R * 0.97), corner(n + 1, R * 0.97)); return v; },
    ring: () => { const v = [], o = R * 0.965, i = R * 0.905; for (let n = 0; n < 6; n++) v.push(corner(n, i), corner(n, o), corner(n + 1, o), corner(n, i), corner(n + 1, o), corner(n + 1, i)); return v; },
    dash: () => {
      const v = [], o = R * 0.965, i = R * 0.905;
      for (let n = 0; n < 6; n++) for (let k = 0; k < 5; k++) {
        const at = (t, q) => { const a = corner(n, q), b = corner(n + 1, q); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
        const s = (k + 0.2) / 5, e = (k + 0.8) / 5;
        v.push(at(s, i), at(s, o), at(e, o), at(s, i), at(e, o), at(e, i));
      }
      return v;
    },
    // Свои знаки кланов: гора и искра.
    markA: () => [[-0.7, 0.45], [-0.2, -0.45], [0.18, 0.45], [-0.08, 0.45], [0.27, -0.24], [0.72, 0.45]],
    markB: () => { const v = [], p = Array.from({ length: 8 }, (_, n) => { const q = n % 2 ? 0.19 : 0.72, a = n * Math.PI / 4; return [Math.sin(a) * q, Math.cos(a) * q]; }); for (let n = 0; n < 8; n++) v.push([0, 0], p[n], p[(n + 1) % 8]); return v; },
  };
  const spread = (kind, list) => {
    const shape = flat[kind](), v = [], local = [];
    for (const c of list) for (const [x, z] of shape) { v.push(x + c.x, 0, z + c.z); local.push(x, z); }
    return geometry(v, { aLocal: [local, 2] });
  };

  /* ---- Плита из 46 сот с картой улиц ----------------------------------------------- */
  const groundMaterial = own(new T.MeshLambertMaterial());
  const paint = Object.fromEntries(['block', 'street', 'park', 'water'].map(k => [k, { value: new T.Color() }]));
  groundMaterial.onBeforeCompile = s => {
    Object.assign(s.uniforms, { mask: { value: mask }, block: paint.block, street: paint.street, park: paint.park, water: paint.water });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMap;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvMap = vec2(position.x / ${W}. + .5, .5 - position.z / ${H}.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMap; uniform sampler2D mask; uniform vec3 block, street, park, water;')
      .replace('#include <color_fragment>', 'vec3 m = texture2D(mask, vMap).rgb; vec3 land = mix(block, park, smoothstep(.3, .7, m.g)); land = mix(land, mix(street, park * 1.9, smoothstep(.3, .7, m.g) * .6), smoothstep(.12, .6, m.r)); diffuseColor.rgb = mix(land, water, smoothstep(.35, .65, m.b) * (1. - step(.4, m.r)));');
  };
  {
    const top = [], up = [], wall = [], out = [];
    for (const c of cells) for (let n = 0; n < 6; n++) {
      const a = corner(n, R * 0.985), b = corner(n + 1, R * 0.985), m = corner(n + 0.5, 1);
      top.push(c.x, 0, c.z, c.x + a[0], 0, c.z + a[1], c.x + b[0], 0, c.z + b[1]); up.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      const quad = [[a, 0], [a, -0.6], [b, -0.6], [a, 0], [b, -0.6], [b, 0]];
      for (const [q, y] of quad) { wall.push(c.x + q[0], y, c.z + q[1]); out.push(m[0], 0, m[1]); }
    }
    const ground = new T.Mesh(geometry(top, { normal: [up, 3] }), groundMaterial);
    ground.receiveShadow = true;
    scene.add(ground);
    var sideMaterial = own(new T.MeshLambertMaterial());
    scene.add(new T.Mesh(geometry(wall, { normal: [out, 3] }), sideMaterial));
  }

  /* ---- Дома: контур из данных, стены и крыша ---------------------------------------- */
  const facade = own(new T.MeshLambertMaterial({ vertexColors: true }));
  facade.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWall; attribute float aClan; varying vec4 vWall; varying float vClan; varying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall; vClan = aClan; vAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vWall; varying float vClan; varying vec3 vAt; uniform float night, facade; uniform float take[2]; uniform vec3 cA, cB;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 glow = vec3(0.);
      diffuseColor.rgb *= facade * mix(.6, 1., smoothstep(0., .3, vAt.y));
      if (vWall.z >= 0.) {
        // Этаж 3,6 м, окно шагом 3,2 м. Вдали сетка плавно переходит в средний цвет.
        vec2 grid = vWall.xy / vec2(.032, .036), id = floor(grid), f = fract(grid), w = fwidth(grid);
        float glass = vWall.z, far = smoothstep(.35, .9, max(w.x, w.y));
        vec2 pad = mix(vec2(.27, .25), vec2(.06, .14), glass);
        vec2 e = smoothstep(pad - w, pad + w, f) * smoothstep(pad - w, pad + w, 1. - f);
        float pane = mix(e.x * e.y, mix(.26, .62, glass), far);
        float lit = mix(step(.76, hash(id + vWall.w)), .24, far);
        vec3 day = mix(vec3(.13, .17, .21), vec3(.42, .56, .68) * (.65 + .3 * smoothstep(0., 3., vAt.y)), glass);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(day, vec3(.035, .05, .08), night), pane * mix(.72, .8, glass));
        glow = mix(vec3(1., .72, .4), vec3(.95, .9, .8), hash(id.yx + vWall.w * 3.)) * pane * lit * night * mix(.6, .42, far);
      }
      // Цвет хозяина соты ложится на дома едва заметно.
      float mine = vClan < .5 ? 1. : vClan < 1.5 ? 0. : vClan < 2.5 ? step(vAt.x + 1.732, -1.9 + 3.8 * take[0]) : step(vAt.x - 1.732, -1.9 + 3.8 * take[1]);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(cB, cA, mine) * mix(1., .3, night), vClan < 1.5 ? .1 : .34);`)
      .replace('#include <opaque_fragment>', 'outgoingLight += glow;\n#include <opaque_fragment>');
  };
  {
    const pos = [], nor = [], col = [], wall = [], clan = [], tint = new T.Color(), palette = city.colors.map(c => new T.Color(c));
    let order = 0;
    for (const [cell, top, low, color, glass, roof, rise, turn, rings] of city.buildings) {
      const y0 = low / 1000, y1 = top / 1000, eave = y1 - (roof ? rise / 1000 : 0), seed = (order++ % 97) + 1, c = cells[cell], i = contested.indexOf(c);
      const code = i >= 0 ? 2 + i : c.ours ? 0 : 1;
      if (small && y1 - y0 < 0.02) continue;
      const loops = rings.map(flat => { let x = 0, z = 0; const out = []; for (let n = 0; n < flat.length; n += 2) out.push(new T.Vector2((x += flat[n]) / 500, (z += flat[n + 1]) / 500)); return out; });
      let mx = 0, mz = 0; loops[0].forEach(p => { mx += p.x / loops[0].length; mz += p.y / loops[0].length; });
      // Скат: крыша поднимается в одну сторону, как у Ситигруп-центра.
      const dx = Math.cos(turn * Math.PI / 180), dz = Math.sin(turn * Math.PI / 180);
      let lo = Infinity, hi = -Infinity; loops[0].forEach(p => { const d = p.x * dx + p.y * dz; lo = Math.min(lo, d); hi = Math.max(hi, d); });
      const roofY = p => roof === 2 ? eave + (1 - (p.x * dx + p.y * dz - lo) / (hi - lo || 1)) * (y1 - eave) : eave;
      tint.copy(palette[color]);
      const put = (x, y, z, n, w) => { pos.push(x, y, z); nor.push(...n); col.push(tint.r, tint.g, tint.b); wall.push(...w); clan.push(code); };
      for (const loop of loops) {
        let along = 0;
        for (let n = 0; n < loop.length; n++) {
          const a = loop[n], b = loop[(n + 1) % loop.length], len = a.distanceTo(b);
          if (!len) continue;
          const N = [(b.y - a.y) / len, 0, -(b.x - a.x) / len], ya = roofY(a), yb = roofY(b), g = glass;
          const A0 = [a.x, y0, a.y, N, [along, y0, g, seed]], B0 = [b.x, y0, b.y, N, [along + len, y0, g, seed]];
          const A1 = [a.x, ya, a.y, N, [along, ya, g, seed]], B1 = [b.x, yb, b.y, N, [along + len, yb, g, seed]];
          for (const q of [A0, A1, B1, A0, B1, B0]) put(...q);
          along += len;
        }
      }
      tint.multiplyScalar(glass ? 0.8 : 0.92);
      const none = [0, 0, -1, 0];
      if (roof === 1) {
        for (let n = 0; n < loops[0].length; n++) {
          const a = loops[0][n], b = loops[0][(n + 1) % loops[0].length];
          const N = new T.Vector3(b.x - a.x, 0, b.y - a.y).cross(new T.Vector3(mx - a.x, y1 - eave, mz - a.y)).normalize();
          if (N.y < 0) N.negate();
          for (const q of [[a.x, eave, a.y], [mx, y1, mz], [b.x, eave, b.y]]) put(...q, [N.x, N.y, N.z], none);
        }
      } else {
        const all = loops.flat();
        for (const [a, b, d] of T.ShapeUtils.triangulateShape(loops[0], loops.slice(1))) for (const k of [a, d, b]) put(all[k].x, roofY(all[k]), all[k].y, [0, 1, 0], none);
      }
    }
    facade.side = T.DoubleSide;
    const houses = new T.Mesh(geometry(pos, { normal: [nor, 3], color: [col, 3], aWall: [wall, 4], aClan: [clan, 1] }), facade);
    houses.castShadow = houses.receiveShadow = true;
    scene.add(houses);
    var triangles = pos.length / 9;
  }

  const treeMaterial = own(new T.MeshLambertMaterial({ flatShading: true }));
  {
    const count = Math.min(city.trees.length / 3, small ? 700 : 1500), m = new T.Matrix4();
    const trees = new T.InstancedMesh(own(new T.IcosahedronGeometry(1, 0)), treeMaterial, count), tone = new T.Color();
    for (let n = 0; n < count; n++) {
      const r = city.trees[n * 3 + 2] / 100 * (small ? 1.2 : 1);
      trees.setMatrixAt(n, m.makeScale(r, r * 1.15, r).setPosition(city.trees[n * 3] / 100, r * 0.9, city.trees[n * 3 + 1] / 100));
      trees.setColorAt(n, tone.setScalar(0.82 + (n % 7) * 0.05));
    }
    trees.castShadow = true;
    scene.add(trees);
  }

  /* ---- Цвет сот, границы и эмблемы ----------------------------------------------------- */
  // Клан виден по цвету, рисунку заливки и границы, и по эмблеме.
  const overlay = options => own(new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, ...options }));
  const alpha = { value: 0.4 };
  const fillOf = (list, take, strong) => {
    const uniforms = { cA: shared.cA, cB: shared.cB, take: { value: take }, alpha, strong: { value: strong } };
    const mesh = new T.Mesh(spread('fill', list), own(new T.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'attribute vec2 aLocal; varying vec2 vP, vW; void main() { vP = aLocal; vW = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vP, vW; uniform vec3 cA, cB; uniform float take, alpha, strong;
        void main() {
          float front = mix(-1.9, 1.9, take), mine = smoothstep(front + .03, front - .03, vP.x);
          float hatch = smoothstep(.36, .44, abs(fract((vW.x + vW.y) * 1.6) - .5));
          vec3 c = mix(cB, cA, mine); float a = alpha * strong * mix(.62 + .38 * hatch, 1., mine);
          float wave = take > 0. && take < 1. ? smoothstep(.22, 0., abs(vP.x - front)) : 0.;
          gl_FragColor = vec4(mix(c, vec3(1.), wave * .8), max(a, wave));
          #include <colorspace_fragment>
        }`,
    })));
    mesh.position.y = 0.012;
    scene.add(mesh);
    return uniforms.take;
  };
  // Линия на земле и её бледный след поверх домов.
  const lineOf = (g, color, ghostly = 0.22) => {
    const near = new T.Mesh(g, overlay({ color })), ghost = new T.Mesh(g, overlay({ color, opacity: ghostly, depthTest: false }));
    near.position.y = ghost.position.y = 0.03; near.renderOrder = 2; ghost.renderOrder = 6;
    scene.add(near, ghost);
    return { show: on => { near.visible = ghost.visible = on; }, color: c => { near.material.color.set(c); ghost.material.color.set(c); } };
  };
  const signOf = (kind, list, opacity, over) => { const m = new T.Mesh(spread(kind, list), overlay({ depthTest: !over, opacity })); m.position.y = 0.05; m.renderOrder = 7; scene.add(m); return m; };
  const rest = own => cells.filter(c => !contested.includes(c) && c.ours === own);
  fillOf(rest(true), 1, 1); fillOf(rest(false), 0, 1);
  lineOf(spread('ring', rest(true)), COLORS.a); lineOf(spread('dash', rest(false)), COLORS.b);
  const signs = [signOf('markA', rest(true), 0.42), signOf('markB', rest(false), 0.42)];
  const duel = contested.map(c => {
    const here = [{ x: 0, z: 0 }], group = kind => { const m = signOf(kind, here, 0.95, true); m.position.x = c.x; m.position.z = c.z; signs.push(m); return m; };
    return { take: fillOf([c], 0, 1.9), mine: lineOf(spread('ring', [c]), COLORS.a, 0.6), theirs: lineOf(spread('dash', [c]), '#FFFFFF', 0.6), a: group('markA'), b: group('markB') };
  });

  /* ---- Маршруты: лента растёт вслед за бегуном ------------------------------------------ */
  function ribbon(route, color, width, order) {
    const N = 200, v = [], index = [];
    for (let n = 0; n <= N; n++) {
      const a = route.point(Math.max(0, (n - 0.5) / N)), b = route.point(Math.min(1, (n + 0.5) / N)), p = route.point(n / N);
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l * width / 2, nz = (b.x - a.x) / l * width / 2;
      v.push(p.x + nx, 0, p.z + nz, p.x - nx, 0, p.z - nz);
      if (n < N) index.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2);
    }
    const g = geometry(v); g.setIndex(index);
    const near = new T.Mesh(g, overlay({ color })), ghost = new T.Mesh(g, overlay({ color, depthTest: false }));
    near.renderOrder = order; ghost.renderOrder = order - 0.5; near.position.y = ghost.position.y = 0.05 + order / 1000;
    scene.add(near, ghost);
    return (t, bright) => { g.setDrawRange(0, Math.round(t * N) * 6); near.visible = ghost.visible = t > 0; near.material.opacity = bright; ghost.material.opacity = 0.4 * bright; };
  }
  const lines = { lena: ribbon(routes.lena, COLORS.lena, 0.12, 8), max: ribbon(routes.max, COLORS.max, 0.12, 8), you: ribbon(routes.you, COLORS.you, 0.18, 9) };

  /* ---- Фигура бегуна ----------------------------------------------------------------------- */
  // Позы шага: [доля цикла, бедро вперёд, сгиб колена]. Шаг зависит от пути, не от времени.
  const RUN = [[0, 32, 14], [0.13, 12, 38], [0.32, -24, 14], [0.46, -20, 62], [0.6, 14, 112], [0.76, 52, 92], [0.9, 48, 34], [1, 32, 14]];
  const pose = t => { t = ((t % 1) + 1) % 1; let n = 0; while (RUN[n + 1][0] < t) n++; const a = RUN[n], b = RUN[n + 1], k = ease((t - a[0]) / (b[0] - a[0])); return [1, 2].map(i => (a[i] + (b[i] - a[i]) * k) * Math.PI / 180); };
  const you = (() => {
    const root = new T.Group(), body = new T.Group();
    const skin = own(new T.MeshLambertMaterial({ color: COLORS.you, emissive: COLORS.you, emissiveIntensity: 0.35 }));
    const limb = (len, r) => { const joint = new T.Group(), mesh = new T.Mesh(own(new T.CapsuleGeometry(r, len, 4, 12).translate(0, -len / 2, 0)), skin); mesh.renderOrder = 10; joint.add(mesh); return joint; };
    const legs = [-1, 1].map(s => { const hip = limb(0.25, 0.048), knee = limb(0.24, 0.036), foot = limb(0.07, 0.028); hip.position.x = s * 0.06; knee.position.y = foot.position.y = -0.25; foot.rotation.x = -1.4; hip.add(knee); knee.add(foot); body.add(hip); return { hip, knee }; });
    const arms = [-1, 1].map(s => { const top = limb(0.15, 0.032), low = limb(0.14, 0.026); top.position.set(s * 0.12, 0.3, 0); low.position.y = -0.15; low.rotation.x = -1.6; top.add(low); body.add(top); return top; });
    const torso = limb(0.28, 0.082); torso.position.y = 0.3; body.add(torso);
    const head = new T.Mesh(own(new T.SphereGeometry(0.078, 20, 14)), skin); head.position.y = 0.48; head.renderOrder = 10; body.add(head);
    const halo = new T.Mesh(own(new T.RingGeometry(0.2, 0.28, 40).rotateX(-Math.PI / 2)), overlay({ color: COLORS.you, depthTest: false })); halo.position.y = 0.07; halo.renderOrder = 9.5;
    body.rotation.x = 0.14;
    root.add(body, halo);
    scene.add(root);
    return (t, size) => {
      root.visible = t > 0;
      const at = routes.you.point(t), phase = t * routes.you.length * 0.9, p = pose(phase), q = pose(phase + 0.5);
      root.position.set(at.x, 0, at.z); root.rotation.y = at.dir; root.scale.setScalar(size);
      [p, q].forEach(([hip, knee], n) => { legs[n].hip.rotation.x = -hip; legs[n].knee.rotation.x = knee; });
      const reach = ([h, k]) => Math.cos(h) * 0.25 + Math.cos(h - k) * 0.25;
      body.position.y = Math.max(reach(p), reach(q)) + 0.05;
      const swing = Math.cos(phase * Math.PI * 2) * 0.7;
      arms[0].rotation.x = swing; arms[1].rotation.x = -swing;
    };
  })();

  /* ---- Камера: [p, глаз xyz, взгляд xyz, угол] ------------------------------------------------ */
  const SHOTS = {
    wide: [[0, -10, 13.5, 24, 0.6, 0.6, -1, 32], [0.13, -8, 10.5, 18, 0.4, 0.6, -0.8, 32], [0.36, -3, 14, 14.5, 0, 0, -0.3, 32], [0.44, -7.6, 4.2, 8.4, -2, 1, -0.4, 34], [0.68, -0.6, 4.2, 9, 2.6, 1, -0.4, 34], [0.73, -1, 7.8, 11.5, 0.3, 0.3, 0, 32], [0.85, 0, 8.4, 12, 0.3, 0.3, 0, 32], [1, 7, 14, 23, 0.8, 0.6, -0.8, 32]],
    tall: [[0, -6, 17, 27, 0, 0.6, -0.6, 36], [0.13, -4, 14, 19, 0, 0.4, 0, 36], [0.36, 0, 17, 15, 0, 0, 0.2, 36], [0.44, -6.4, 6, 10.5, -3, 0.9, -0.2, 36], [0.68, 0.6, 6, 11, 2.8, 0.9, -0.2, 36], [0.73, 0.5, 19.5, 22, 0.5, 0.2, 0, 36], [0.85, 0.5, 20, 22.5, 0.5, 0.2, 0, 36], [1, 3, 20, 27, 0.2, 0.4, -0.4, 36]],
  };
  const camera = new T.PerspectiveCamera(32, 1, 0.5, 120);
  function shoot(keys, p) {
    let n = 0;
    while (n < keys.length - 2 && keys[n + 1][0] <= p) n++;
    const k = ease(span(p, keys[n][0], keys[n + 1][0])), v = keys[n].map((a, i) => a + (keys[n + 1][i] - a) * k);
    camera.position.set(v[1], v[2], v[3]); camera.fov = v[7]; camera.updateProjectionMatrix(); camera.lookAt(v[4], v[5], v[6]); camera.updateMatrixWorld();
  }

  let width = 1, height = 1, look = THEME.dark, freshShadow = true;
  function resize(w, h, shift) {
    width = w; height = h;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.75 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (shift) camera.setViewOffset(w, h, -shift, 0, w, h); else camera.clearViewOffset();
  }
  function theme(name) {
    look = THEME[name];
    for (const k in paint) paint[k].value.set(look[k]);
    sideMaterial.color.set(look.side); treeMaterial.color.set(look.tree);
    sky.color.set(look.sky); sky.groundColor.set(look.ground); sky.intensity = look.skyK;
    sun.color.set(look.sun); sun.intensity = look.sunK;
    shared.night.value = look.night; shared.facade.value = look.facade; alpha.value = look.fill;
    signs.forEach(s => s.material.color.set(look.ink));
    freshShadow = true;
  }

  const vector = new T.Vector3();
  function tag(id, x, y, z) {
    vector.set(x, y, z).project(camera);
    return { id, x: (vector.x + 1) / 2 * width, y: (1 - vector.y) / 2 * height, on: vector.z < 1 && Math.abs(vector.x) < 1 && Math.abs(vector.y) < 1 };
  }

  /** onlyMe — подсветить один свой маршрут. Возвращает места подписей на экране. */
  function draw(p, onlyMe) {
    const s = state(p), tall = width / height < 0.85, size = tall ? 1.35 : 1.15;
    shared.take.value = s.take;
    duel.forEach((d, n) => {
      const mine = s.take[n] > 0.5, turn = Math.max(0.01, Math.abs(s.take[n] * 2 - 1));   // знак переворачивается вместе с сотой
      d.take.value = s.take[n];
      d.mine.show(mine); d.theirs.show(!mine); d.theirs.color(look.night ? '#FFFFFF' : '#0B1118');
      d.a.visible = mine; d.b.visible = !mine; d.a.scale.x = d.b.scale.x = turn;
    });
    for (const who in lines) lines[who](s.run[who], onlyMe && who !== 'you' ? 0.12 : 1);
    you(s.run.you, size);
    shoot(tall ? SHOTS.tall : SHOTS.wide, p);
    renderer.shadowMap.needsUpdate = freshShadow; freshShadow = false;
    renderer.render(scene, camera);

    const tags = [];
    if (s.run.you > 0) { const at = routes.you.point(s.run.you); tags.push(tag('you', at.x, size * 1.22, at.z)); }
    if (p < 0.44) for (const who of ['lena', 'max']) if (s.run[who] > 0) { const at = routes[who].point(s.run[who]); tags.push(tag(who, at.x, 0.3, at.z)); }
    if (p < 0.72) contested.forEach((c, n) => tags.push(tag('cell' + n, c.x, 0.1, c.z + 1.4)));
    return tags;
  }

  return {
    resize, theme, draw,
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, houses: triangles }),
    destroy() { trash.forEach(t => t.dispose()); renderer.dispose(); },
  };
}
