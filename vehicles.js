// Vehicles: the fort's truck, jeeps and motorcycles, to drive, ride in and tune (Tab), with multiplayer.
// Loaded after the main game script, so it uses the game's globals (scene, camera, P, keys, TG, groundAt, toonMat, NET, ...).
// The game calls into VEH (declared in index.html) from its loop, input, camera and networking.
//
// Conventions: a vehicle's yaw y points it along (sin y, 0, cos y), like the trucks; the driver's right is
// (-cos y, 0, sin y), so steering right turns the yaw down. Models are built facing +Z with their left side on +X.
//
// Multiplayer: whoever drives a vehicle simulates it on their own machine and sends its state; the host simulates
// the parked ones and relays everything in its snapshots. In a crash each machine pushes the vehicles it simulates,
// using the other vehicle's reported speed, so both cars react.
(() => {
  // ---------------------------------------------------------------- tuning: what the Tab panel edits
  // [key, label, min, max, step, unit, which vehicles, section]
  const TUNE = [
    ['power', 'Acceleration', 2, 40, 0.5, 'm/s²', 'all', 'Engine'],
    ['top', 'Top speed', 40, 400, 5, 'km/h', 'all', 'Engine'],
    ['brake', 'Brakes', 2, 40, 0.5, 'm/s²', 'all', 'Engine'],
    ['rev', 'Reverse speed', 5, 80, 1, 'km/h', 'all', 'Engine'],
    ['steer', 'Steering lock', 8, 60, 1, '°', 'all', 'Steering and grip'],
    ['steerFall', 'Lock halves at', 20, 600, 10, 'km/h', 'all', 'Steering and grip'],
    ['steerRate', 'Steering speed', 1, 30, 0.5, '', 'all', 'Steering and grip'],
    ['maxLat', 'Grip (how hard it can corner)', 0.3, 8, 0.05, 'g', 'all', 'Steering and grip'],
    ['downforce', 'Downforce (extra grip at speed)', 0, 6, 0.1, 'g', 'all', 'Steering and grip'],
    ['grip', 'Slide recovery', 1, 40, 0.5, '', 'all', 'Sliding and handbrake'],
    ['hand', 'Handbrake power', 0, 25, 0.5, 'm/s²', 'all', 'Sliding and handbrake'],
    ['slide', 'Grip on the handbrake', 0.1, 10, 0.1, '', 'all', 'Sliding and handbrake'],
    ['mass', 'Weight', 100, 6000, 10, 'kg', 'all', 'Body'],
    ['wheelbase', 'Length (wheelbase)', 1, 6, 0.05, 'm', 'all', 'Body'],
    ['track', 'Width (track)', 0.8, 3, 0.05, 'm', 'truck', 'Body'],
    ['wheelR', 'Wheel size (radius)', 0.15, 0.8, 0.01, 'm', 'all', 'Body'],
    ['spring', 'Suspension stiffness', 0.4, 8, 0.1, 'Hz', 'all', 'Suspension'],
    ['damp', 'Suspension damping', 0.05, 2, 0.05, '', 'all', 'Suspension'],
    ['travel', 'Body roll and dive', 0, 4, 0.1, '×', 'all', 'Suspension'],
    ['lean', 'Lean into turns', 0, 2, 0.05, '×', 'motorcycle', 'Suspension'],
    ['gravity', 'Gravity', 2, 40, 0.5, 'm/s²', 'all', 'Air and crashes'],
    ['airPitch', 'Nose control in the air', 0, 10, 0.1, '', 'all', 'Air and crashes'],
    ['bounce', 'Bounce off walls', 0, 1.5, 0.05, '', 'all', 'Air and crashes'],
    ['hp', 'Health', 20, 1000, 10, '', 'all', 'Damage'],
  ];
  const HELP = {
    hp: 'How much damage wrecks it. A Carbine hit does 6, a Battery Gun pellet 5; a grenade or F tube shell does up to 25 to a person and 2.5 times that to a vehicle. It smokes from 60% health, thick and black from a third. Changing it repairs it.',
    steerFall: 'The steering lock fades as you go faster; this is the speed where you get half of it. Max it for full lock at any speed (grip still limits the turn).',
    steerRate: 'How quickly the wheels turn when you press A or D. Higher is twitchier.',
    downforce: 'Extra grip that grows with speed, like a race car\'s wings (0 is none): this many g more at 62 mph, four times as much at 124.',
    slide: 'How much the tyres still hold sideways on the handbrake. Low lets the back swing out into a drift.',
    maxLat: 'This is what limits turning once you\'re moving: past a walking pace the car turns only as hard as its grip allows, however far you steer. Raise it to turn harder at speed. 1.5 is a road car, 3 a race car, 6 and up a cartoon. (The banked turns add a little.)',
    grip: 'How quickly a sideways slide straightens out. Low is drifty, high snaps straight.',
    hand: 'How hard the handbrake stops you. It locks the back wheels and cuts the engine while you hold it.',
    mass: 'How hard you hit, and how far you get shoved, when vehicles collide.',
    travel: 'How far the body dives under braking, squats under power and leans in corners.',
  };
  const BASE_TRUCK = { power: 10, top: 170, brake: 11, rev: 40, hand: 9, slide: 1.6, steer: 34, steerFall: 65, grip: 8, maxLat: 2.2, mass: 1200,
    wheelbase: 2.6, track: 1.6, wheelR: 0.34, spring: 2, damp: 0.5, travel: 1, lean: 0, gravity: 14, airPitch: 2.2, bounce: 0.25, steerRate: 7, downforce: 0 };
  const BASE_MOTORCYCLE = { power: 13, top: 190, brake: 10, rev: 10, hand: 7, slide: 2.4, steer: 40, steerFall: 45, grip: 10, maxLat: 2.0, mass: 230,
    wheelbase: 1.45, track: 0.3, wheelR: 0.33, spring: 2.4, damp: 0.5, travel: 0.8, lean: 1, gravity: 14, airPitch: 2.2, bounce: 0.3, steerRate: 7, downforce: 0 };
  const PRESETS = {
    // Austin's tuning (2026-11-22). It never goes faster than its top speed setting, downhill included (a fixed 42 mph until then).
    // All 15% faster (2026-12-07): the motorcycle 64.78 km/h (40 mph), the jeep 44.54 (28 mph), the truck 63.25 (39 mph)
    // Top speeds (2026-12-06): the motorcycle's 35 mph (56.33 km/h; 80, 50 mph, before), and the jeep's cut by as much, to 38.73 km/h (24 mph; 55, 34 mph, before)
    // Its wheelbase and wheel size come from the Motorcycle model once that has loaded (setMotorcycleModel).
    motorcycle: { kind: 'motorcycle', name: 'Motorcycle', color: 0xc9342b, p: { power: 13.5, top: 64.78, brake: 10, rev: 10, hand: 7, slide: 2.4, steer: 40, steerFall: 210, grip: 10, maxLat: 3.7, mass: 230, wheelbase: 1.5832, track: 0.3, wheelR: 0.3689, spring: 2.4, damp: 0.5, travel: 0.8, lean: 1, gravity: 14, airPitch: 2.2, bounce: 0.1, steerRate: 19, downforce: 0, hp: 281 } },
    // The truck (Austin's tuning, 2026-11-03, on James's jeep): two seats in front, six on benches in the back. Drawn from the Cargo Truck
    // model once it has loaded (setModel), which also sets its wheelbase, track and wheel size; until then built from boxes.
    // The Officer Jeep (2026-12-04): four seats, two in front and two behind, all facing forward, in a closed body with open windows. Its handling is
    // halfway between the Motorcycle's and the Truck's (each setting the middle of theirs, rounded). Drawn from Officer_Jeep (tools/build_jeep.py)
    // once it has loaded, like the truck; until then built from boxes.
    jeep: { kind: 'truck', name: 'Jeep', color: 0x4a4440, p: { power: 10, top: 44.54, brake: 6, rev: 22, hand: 8, slide: 0.9, steer: 37, steerFall: 140, grip: 4, maxLat: 3.2, mass: 3530, wheelbase: 2.329, track: 1.565, wheelR: 0.456, spring: 2, damp: 0.55, travel: 0.65, lean: 0, gravity: 14, airPitch: 1.8, bounce: 0.1, steerRate: 7.5, downforce: 0, hp: 375 } }, // (Austin's tuning, 2026-12-05; health up a quarter, 2026-12-06)
    truck: { kind: 'truck', name: 'Truck', color: 0x5b6142, p: { power: 6.5, top: 63.25, brake: 2, rev: 40, hand: 9, slide: 4.3, steer: 34, steerFall: 65, grip: 3, maxLat: 2.75, mass: 4460, wheelbase: 3.0433, track: 1.9286, wheelR: 0.5704, spring: 1.6, damp: 0.6, travel: 0.5, lean: 0, gravity: 14, airPitch: 2.2, bounce: 0.25, steerRate: 9, downforce: 0, hp: 600 } },
  };
  const DEAD_LEAN = 1.32; // a wrecked motorcycle lies on its side
  const LEAN_MAX = 0.85 * 0.7; // the furthest a motorcycle leans in a turn, radians (~34°; 0.85, ~49°, until 2026-11-22: cut by 30%)
  const defaults = key => Object.assign({}, PRESETS[key].kind === 'motorcycle' ? BASE_MOTORCYCLE : BASE_TRUCK, PRESETS[key].p);

  // ---------------------------------------------------------------- models from the asset library
  // A preset can be drawn from a model file once it has loaded (VEH.setModel): the fort's Cargo Truck, from
  // tools/build_truck.py, which describes its parts and markers. Its wheels go on the preset's axles, so the preset takes the
  // model's wheelbase, track and wheel size.
  const MODELS = {};
  function setModel(key, sc) {
    if (PRESETS[key].kind === 'motorcycle') return setMotorcycleModel(key, sc);
    const get = n => sc.getObjectByName(n), at = n => get(n).position.clone();
    const boxes = ['Box_Cab', 'Box_Back', 'Box_Under'].map(get).map(o => ({ c: o.position.clone(), h: o.scale.clone() }));
    let z0 = Infinity, z1 = -Infinity;
    for (const b of boxes) { z0 = Math.min(z0, b.c.z - b.h.z); z1 = Math.max(z1, b.c.z + b.h.z); }
    const fl = get('Wheel_FL'), rr = get('Wheel_RR');
    const m = { body: get('Body'), wreck: get('Wreck'), wheelLeft: get('Wheel_L'), wheelRight: get('Wheel_R'), steer: get('SteeringWheel'), seats: [], boxes,
      len: z1 - z0, mid: (z0 + z1) / 2, half: Math.max(boxes[1].h.x, boxes[2].h.x), // the cab box is wider: it takes in the mirrors
      wheelbase: fl.position.z - rr.position.z, track: fl.position.x - rr.position.x, wheelR: fl.scale.x };
    if (key === 'jeep') splitJeep(m);
    // The jeep's seats sit lower than they were built (2026-12-05): sat on them upright, heads went through the roof. The cushions and backs come down with the seats
    const drop = key === 'jeep' ? JEEP_SEAT_DROP : 0;
    if (drop) m.body.traverse(o => { if (o.isMesh && o.material && o.material.name === 'Jeep Seats' && !o.userData.dropped) { o.geometry.translate(0, -drop, 0); o.userData.dropped = true; } });
    const rows = !!get('Eye_0'); // a model with Eye_ empties (the jeep) seats everyone facing forward, their eyes where the empties are
    for (let k = 0; get('Seat_' + k); k++) { // the truck: the cab's two seats face forward; the benches face in
      const p = at('Seat_' + k).add(new V3(0, -drop, 0)), side = k < 2 || rows ? 0 : Math.sign(p.x);
      m.seats.push({ p, eye: rows ? at('Eye_' + k) : p.clone().add(new V3(-side * 0.15, k < 2 ? 1.05 : 0.8, k < 2 ? -0.02 : 0)), yaw: side * -Math.PI / 2, row: rows }); // the cab's eyes sit high, to see the road over the hood
    }
    // The bench seat nearest the cab on each side is wedged against the container's front wall: nobody can see from it, so it's never offered
    if (!rows) for (const sd of [-1, 1]) {
      const side = m.seats.filter((q, k) => k > 1 && Math.sign(q.p.x) === sd);
      if (side.length) side.reduce((a, b) => Math.abs(a.p.z - m.seats[0].p.z) < Math.abs(b.p.z - m.seats[0].p.z) ? a : b).blocked = true;
    }
    MODELS[key] = m;
    Object.assign(PRESETS[key].p, { wheelbase: m.wheelbase, track: m.track, wheelR: m.wheelR });
    refresh(key, { wheelbase: m.wheelbase, track: m.track, wheelR: m.wheelR });
  }
  // Vehicles already out when their model arrives (the level was up before the file came in, as on a slow connection or a
  // guest who joins at once) were built from boxes: build them again from the model, on its axles
  function refresh(key, axles) { for (const v of list) if (v.key === key) { Object.assign(v.p, axles); rebuild(v); } }
  // The Officer Jeep's body, cut up once as it loads (2026-12-05): its whip antenna comes out (buildModel draws a bendy one in its place, antennaTick), and its four
  // doors become meshes of their own, which blow off when it's wrecked (blowApart). Doors: [name, side (+1 the driver's, +x), front z, back z], each from the window
  // frame's top down to the sill, less the wheel arches
  const JEEP_SEAT_DROP = 0.2; // (the cushions' tops, 1.2 m up as built, at 1.0: a seated head clears the roof's underside, 2.15)
  const MOTO_PASS_UP = 0.3; // (the motorcycle passenger: how much higher than the saddle they sit, so they shoot over the rider's head)
  const JEEP_DOORS = [['Door_FL', 1, 0.56, -0.18], ['Door_RL', 1, -0.18, -0.9], ['Door_FR', -1, 0.56, -0.18], ['Door_RR', -1, -0.18, -0.9]];
  function splitJeep(m) {
    let mesh = null; m.body.traverse(o => { if (o.isMesh && o.material && o.material.name === 'Officer Truck') mesh = o; });
    if (!mesh || !mesh.geometry.index) return;
    const g = mesh.geometry, P = g.attributes.position, ix = g.index, uv = g.attributes.uv;
    // The antenna: the thin rod under the body's highest point (its mount, a short cone on the roof, stays)
    let top = 0; for (let i = 1; i < P.count; i++) if (P.getY(i) > P.getY(top)) top = i;
    let ax = 0, az = 0, nt = 0; for (let i = 0; i < P.count; i++) if (P.getY(i) > P.getY(top) - 0.001) { ax += P.getX(i); az += P.getZ(i); nt++; } ax /= nt; az /= nt; // (the rod's axis: the middle of its tip)
    const rod = i => Math.hypot(P.getX(i) - ax, P.getZ(i) - az) < 0.02 && P.getY(i) > 2.2;
    let y0 = Infinity; for (let i = 0; i < P.count; i++) if (rod(i)) y0 = Math.min(y0, P.getY(i));
    m.antenna = { x: ax, z: az, y0, y1: P.getY(top), uv: uv ? [uv.getX(top), uv.getY(top)] : [0, 0], mat: mesh.material };
    const arch = (y, z) => [m.wheelbase / 2, -m.wheelbase / 2].some(wz => Math.hypot(y - m.wheelR, z - wz) < m.wheelR + 0.22);
    const rest = [], doors = JEEP_DOORS.map(() => []);
    for (let t = 0; t < ix.count; t += 3) {
      const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2);
      if (rod(a) && rod(b) && rod(c)) continue;
      const x = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, y = (P.getY(a) + P.getY(b) + P.getY(c)) / 3, z = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3;
      const k = y > 0.68 && y < 2.06 && !arch(y, z) ? JEEP_DOORS.findIndex(([, sd, f, bk]) => x * sd > 0.75 && z < f && z > bk) : -1;
      (k < 0 ? rest : doors[k]).push(a, b, c);
    }
    const part = idx => { const q = new THREE.BufferGeometry(); for (const n in g.attributes) q.setAttribute(n, g.attributes[n]); q.setIndex(idx); q.computeBoundingSphere(); return q; };
    mesh.geometry = part(rest);
    m.doors = JEEP_DOORS.map(([name, side], k) => {
      if (!doors[k].length) return null;
      const d = new THREE.Mesh(part(doors[k]), mesh.material); d.name = name; d.castShadow = mesh.castShadow; d.receiveShadow = mesh.receiveShadow; m.body.add(d);
      d.geometry.computeBoundingBox(); return { name, side, c: d.geometry.boundingBox.getCenter(new V3()) };
    }).filter(Boolean);
  }
  // A motorcycle model (tools/build_motorcycle.py): the body, the steering parts under Steer (at the front axle, its y up the
  // steering axis), the two wheels and where the rider sits. Its wheels go on the preset's axles like the truck's.
  function setMotorcycleModel(key, sc) {
    const get = n => sc.getObjectByName(n), at = n => get(n).position.clone(), wf = get('Wheel_Front'), wb = get('Wheel_Back');
    const m = { motorcycle: true, body: get('Body'), steer: get('Steer'), wheelF: get('Wheel_F'), wheelB: get('Wheel_B'),
      seats: [0, 1].map(k => ({ p: at('Seat_' + k), peg: at('Peg_' + k) })), // the rider on the front of the saddle, a passenger behind
      wheelbase: wf.position.z - wb.position.z, wheelR: wf.scale.x };
    MODELS[key] = m;
    Object.assign(PRESETS[key].p, { wheelbase: m.wheelbase, wheelR: m.wheelR });
    refresh(key, { wheelbase: m.wheelbase, wheelR: m.wheelR });
  }
  function buildMotorcycleModel(v, m) {
    const p = v.p, L = p.wheelbase, r = p.wheelR, k = r / m.wheelR, g = new THREE.Group(), body = new THREE.Group();
    g.add(body); body.add(m.body.clone());
    // The fork and bars turn on the steering axis with the body (on the suspension); the front wheel turns on the same axis at the axle
    const head = new THREE.Group(); head.position.copy(m.steer.position); head.quaternion.copy(m.steer.quaternion); body.add(head);
    const fork = new THREE.Group(); head.add(fork);
    for (const c of m.steer.children) fork.add(c.clone());
    const tilt = new THREE.Group(); tilt.position.set(0, r, L / 2); tilt.quaternion.copy(m.steer.quaternion); g.add(tilt);
    const piv = new THREE.Group(), spin = new THREE.Group(), wf = m.wheelF.clone(); tilt.add(piv); piv.add(spin); spin.add(wf);
    spin.quaternion.identity(); wf.position.set(0, 0, 0); wf.quaternion.copy(m.steer.quaternion).invert(); wf.scale.setScalar(k);
    const rp = new THREE.Group(), rs = new THREE.Group(), wb = m.wheelB.clone(); rp.position.set(0, r, -L / 2); g.add(rp); rp.add(rs); rs.add(wb);
    wb.position.set(0, 0, 0); wb.scale.setScalar(k);
    // Seats: p is just under the saddle's top (where a seated body's middle goes, like the cars'); peg is the left footpeg
    // The passenger sits MOTO_PASS_UP higher than the saddle behind the rider (2026-12-06), so they see and shoot over the rider's head
    const seats = m.seats.map((s, k) => { const sp = s.p.clone().add(new V3(0, k ? MOTO_PASS_UP : 0, 0)); return { p: sp.clone().add(new V3(0, -0.03, 0)), eye: sp.clone().add(new V3(0, k ? 0.72 : 0.68, k ? 0 : 0.1)), yaw: 0, peg: s.peg.clone(), saddle: sp }; });
    return { g, body, wheels: [{ piv, spin }, { piv: rp, spin: rs }], steerN: 1, fork, grips: ['Grip_L', 'Grip_R'].map(n => fork.getObjectByName(n)), seats };
  }
  // A vehicle drawn from its model: the body on the suspension, the wheels on the axles, the steering wheel turning on its
  // column. The wreck waits hidden until it's needed (darken).
  function buildModel(v, m) {
    const p = v.p, g = new THREE.Group(), body = new THREE.Group(), shell = m.body.clone(), wreck = m.wreck.clone();
    g.add(body); wreck.visible = false; body.add(shell, wreck);
    const col = new THREE.Group(), sw = new THREE.Group(); col.position.copy(m.steer.position); col.quaternion.copy(m.steer.quaternion); body.add(col); col.add(sw);
    for (const c of m.steer.children) sw.add(c.clone());
    const L = p.wheelbase, T = p.track, r = p.wheelR, wheels = [];
    for (const [x, z] of [[T / 2, L / 2], [-T / 2, L / 2], [T / 2, -L / 2], [-T / 2, -L / 2]]) {
      const piv = new THREE.Group(), spin = new THREE.Group(), w = (x > 0 ? m.wheelLeft : m.wheelRight).clone();
      piv.position.set(x, r, z); g.add(piv); piv.add(spin); w.scale.setScalar(r / m.wheelR); spin.add(w);
      wheels.push({ piv, spin });
    }
    // The headlight and tail-light lenses get their own materials, so they can glow (lampGlow)
    const heads = [], tails = [];
    shell.traverse(o => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const n = o.material.name || '';
      if (/^Headlight/i.test(n)) { o.material = o.material.clone(); heads.push(o); }
      else if (/^brakes/i.test(n)) { o.material = o.material.clone(); tails.push(o); }
    });
    // The jeep: its antenna (a thin rod, bent by antennaTick), and its doors, to blow off (blowApart). It has no wreck of its own: its body stays, burnt and sagging
    let ant = null;
    if (m.antenna) {
      const A = m.antenna, len = A.y1 - A.y0, geo = new THREE.CylinderGeometry(0.006, 0.011, len, 6, 12, true); geo.translate(0, len / 2, 0);
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, A.uv[0], A.uv[1]);
      const mesh = new THREE.Mesh(geo, A.mat); mesh.position.set(A.x, A.y0, A.z); mesh.castShadow = true; mesh.frustumCulled = false; shell.add(mesh);
      ant = { mesh, x: A.x, y: A.y0, z: A.z, len, rest: Float32Array.from(geo.attributes.position.array), dx: 0, dz: 0, vx: 0, vz: 0, pp: null, pv: new V3() };
    }
    const doors = (m.doors || []).map(d => ({ obj: shell.getObjectByName(d.name), c: d.c, side: d.side })).filter(d => d.obj);
    return { g, body, wheels, steerN: 2, steerWheel: sw, model: m, shell, wreckMesh: m.antenna ? null : wreck, ant, doors, heads, tails, seats: m.seats.map(s => ({ p: s.p.clone(), eye: s.eye.clone(), yaw: s.yaw, blocked: s.blocked, row: s.row })),
      grips: m.seats[0] && m.seats[0].row ? WHEEL_GRIPS.map(([x, y]) => { const o = new THREE.Object3D(); o.position.set(x, y, 0); sw.add(o); return o; }) : null };
  }
  // Where a seated driver's hands go on the jeep's steering wheel (its local x across, -y up the rim, z along the column): ten to two, so they turn with it
  const WHEEL_GRIPS = [[0.15, -0.075], [-0.15, -0.075]];
  // The body's length, and where its middle is (ahead of the point halfway between the axles)
  const lenOf = v => v.model ? v.model.len : v.p.wheelbase + (v.kind === 'motorcycle' ? 0.6 : 0.9);
  const midOf = v => v.model ? v.model.mid : 0;

  // ---------------------------------------------------------------- materials and models
  const mat = c => toonMat({ color: c });
  const M = { dark: mat(0x1d1f22), seat: mat(0x2b2f35), chrome: mat(0xb9c0c6), light: mat(0xfff3c4), tail: mat(0xb3261e), tyre: mat(0x18191b), rim: mat(0x8a9097) };
  function part(g, geo, m, x, y, z) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; }
  const box = (g, w, h, d, m, x, y, z) => part(g, new THREE.BoxGeometry(w, h, d), m, x, y, z);
  function wheel(g, r, w, x, y, z) { // a pivot (steering) holding a spinner (rolling)
    const piv = new THREE.Group(); piv.position.set(x, y, z); g.add(piv);
    const spin = new THREE.Group(); piv.add(spin);
    part(spin, new THREE.CylinderGeometry(r, r, w, 18).rotateZ(Math.PI / 2), M.tyre, 0, 0, 0);
    part(spin, new THREE.BoxGeometry(w * 1.05, r * 0.9, r * 0.22), M.rim, 0, 0, 0);
    part(spin, new THREE.BoxGeometry(w * 1.05, r * 0.22, r * 0.9), M.rim, 0, 0, 0);
    return { piv, spin };
  }
  // The truck: an open chassis with the two front seats and steering wheel well forward, and a bed behind with low sides, a
  // tailgate and a bench down each side (three seats a side, facing in). A roll bar behind the front seats.
  function buildTruck(v) {
    if (MODELS[v.key]) return buildModel(v, MODELS[v.key]);
    const p = v.p, g = new THREE.Group(), body = new THREE.Group(), paint = mat(v.color), wood = mat(0x6b4f33);
    g.add(body);
    const L = p.wheelbase, T = p.track, r = p.wheelR, floor = r * 0.7 + 0.08, len = L + 0.9, rail = T / 2 - 0.15;
    for (const s of [-1, 1]) box(body, 0.12, 0.16, len, paint, s * rail, floor, 0);
    for (const z of [L / 2, -L / 2, 0]) box(body, T - 0.2, 0.1, 0.12, paint, 0, floor, z);
    for (const z of [len / 2, -len / 2]) box(body, T * 0.9, 0.16, 0.14, paint, 0, floor + 0.05, z);
    for (const s of [-1, 1]) { box(body, 0.2, 0.1, 0.04, M.light, s * T * 0.32, floor + 0.12, len / 2 + 0.08); box(body, 0.18, 0.1, 0.04, M.tail, s * T * 0.36, floor + 0.12, -len / 2 - 0.08); }
    // Cab: floor, two seats, the wheel; a roll bar behind
    const sx = Math.min(0.42, T / 2 - 0.35), seatZ = L * 0.16;
    box(body, T - 0.3, 0.04, 1.6, M.dark, 0, floor + 0.02, seatZ + 0.25);
    for (const s of [1, -1]) {
      box(body, 0.5, 0.1, 0.5, M.seat, s * sx, floor + 0.14, seatZ);
      box(body, 0.5, 0.64, 0.08, M.seat, s * sx, floor + 0.5, seatZ - 0.28).rotation.x = -0.18;
    }
    const col = new THREE.Group(); col.position.set(sx, floor + 0.66, seatZ + 0.5); col.rotation.x = -0.55; body.add(col);
    const sw = new THREE.Group(); col.add(sw);
    part(sw, new THREE.TorusGeometry(0.19, 0.024, 8, 22), M.dark, 0, 0, 0);
    box(sw, 0.36, 0.03, 0.02, M.dark, 0, 0, 0); box(sw, 0.03, 0.19, 0.02, M.dark, 0, -0.09, 0);
    box(col, 0.05, 0.05, 0.7, M.chrome, 0, 0, 0.36);
    const barZ = seatZ - 0.5, barH = 1.25;
    for (const s of [-1, 1]) box(body, 0.08, barH, 0.08, M.dark, s * (T / 2 - 0.12), floor + barH / 2, barZ);
    box(body, T - 0.16, 0.08, 0.08, M.dark, 0, floor + barH, barZ);
    // Bed: plank floor, low sides, a tailgate; a bench down each side
    const bz0 = -len / 2 + 0.1, bz1 = barZ - 0.1, bl = bz1 - bz0, bm = (bz0 + bz1) / 2, side = 0.4;
    box(body, T - 0.12, 0.05, bl, wood, 0, floor + 0.06, bm);
    for (const s of [-1, 1]) box(body, 0.06, side, bl, paint, s * (T / 2 - 0.03), floor + 0.06 + side / 2, bm);
    box(body, T - 0.12, side, 0.06, paint, 0, floor + 0.06 + side / 2, bz0);
    const bx = T / 2 - 0.36, rear = [];
    for (const s of [1, -1]) {
      box(body, 0.36, 0.08, bl - 0.1, wood, s * bx, floor + 0.42, bm);
      for (let k = 0; k < 3; k++) { const z = bz1 - 0.35 - k * (bl - 0.4) / 2.2; rear.push({ p: new V3(s * bx, floor + 0.46, z), eye: new V3(s * (bx - 0.15), floor + 1.25, z), yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2 }); }
    }
    const wheels = [];
    for (const [x, z] of [[T / 2, L / 2], [-T / 2, L / 2], [T / 2, -L / 2], [-T / 2, -L / 2]]) wheels.push(wheel(g, r, Math.max(0.2, r * 0.6), x, r, z));
    return { g, body, wheels, steerN: 2, steerWheel: sw, seats: [
      { p: new V3(sx, floor + 0.2, seatZ), eye: new V3(sx, floor + 1.22, seatZ - 0.02), yaw: 0 },
      { p: new V3(-sx, floor + 0.2, seatZ), eye: new V3(-sx, floor + 1.22, seatZ - 0.02), yaw: 0 }, ...rear] };
  }
  function buildMotorcycle(v) {
    if (MODELS[v.key] && MODELS[v.key].motorcycle) return buildMotorcycleModel(v, MODELS[v.key]);
    const p = v.p, g = new THREE.Group(), body = new THREE.Group(), paint = mat(v.color), L = p.wheelbase, r = p.wheelR;
    g.add(body);
    const fork = new THREE.Group(); fork.position.set(0, r, L / 2); g.add(fork);
    const front = wheel(fork, r, 0.12, 0, 0, 0);
    box(fork, 0.06, 0.8, 0.06, M.chrome, 0, 0.42, -0.1).rotation.x = -0.35;
    box(fork, 0.72, 0.05, 0.05, M.dark, 0, 0.86, -0.24);
    const rear = wheel(g, r, 0.15, 0, r, -L / 2);
    box(body, 0.28, 0.3, L * 0.42, paint, 0, r + 0.5, L * 0.12); box(body, 0.24, 0.12, L * 0.42, M.seat, 0, r + 0.52, -L * 0.2);
    box(body, 0.2, 0.28, L * 0.6, M.dark, 0, r + 0.2, 0); box(body, 0.08, 0.08, L * 0.5, M.chrome, 0.16, r + 0.1, -L * 0.3);
    box(body, 0.12, 0.12, 0.04, M.light, 0, r + 0.5, L / 2 + 0.12);
    return { g, body, wheels: [front, rear], steerN: 0, fork, seats: [{ p: new V3(0, r + 0.55, -L * 0.15), eye: new V3(0, r + 1.25, -L * 0.18), yaw: 0 }] }; // one rider
  }
  function rebuild(v) {
    if (v.g) scene.remove(v.g);
    stopFire(v); // (the fire was on the old body)
    v.model = v.shell = v.wreckMesh = null;
    v.heads = v.tails = v.lens = v.tailLens = v.tailAt = v.dome = v.cabDome = v.grips = v.ant = v.doors = null; // (a model's lenses, or none for one built from boxes)
    Object.assign(v, v.kind === 'motorcycle' ? buildMotorcycle(v) : buildTruck(v));
    v.lamps = lampsOf(v);
    v.mirrors = mirrorsOf(v);
    if (!v.occ || v.occ.length !== v.seats.length) v.occ = v.seats.map((_, k) => (v.occ && v.occ[k]) || null); // occ[k]: who's in seat k (0 is the driver's, kept in owner)
    if (v.hit) v.g.add(v.hit); // a shootable box, if the game gave it one
    if (v.dead) darken(v);
    scene.add(v.g); pose(v, 0);
    if (v.dead) startFire(v); // (a wreck drawn again, as when its model comes: still burning)
  }
  // ---------------------------------------------------------------- the jeep's side mirrors (2026-12-07)
  // From the seats you see what's behind in them: a small, low-res picture (MIRROR.w x MIRROR.h) drawn each frame from a camera at the glass, looking the way the
  // glass throws your eye's line back (one mirror a frame, in turn), over the model's own glass. Only the jeep you're in, and not in the kill cam
  const MIRROR = { w: 40, h: 104, fov: 26, far: 90, lift: 0.004 };
  const mirrorRT = [], _mc = new V3(), _mn = new V3(), _md = new V3(), _mq = new THREE.Quaternion();
  let mirrorCam = null, mirrorTurn = 0;
  function mirrorsOf(v) { // a plane on the back face (the glass) of each of the model's mirrors, in the body's frame
    if (!(v.model && v.key === 'jeep')) return null;
    let src = null; v.g.traverse(o => { if (!src && o.isMesh && o.name === 'Body_mirror') src = o; }); if (!src) return null;
    v.g.updateMatrixWorld(true);
    const M = new THREE.Matrix4().copy(v.body.matrixWorld).invert().multiply(src.matrixWorld), pos = src.geometry.attributes.position, nor = src.geometry.attributes.normal;
    const out = [];
    for (const side of [-1, 1]) {
      const pts = [], n = new V3();
      for (let i = 0; i < pos.count; i++) {
        const p = new V3().fromBufferAttribute(pos, i).applyMatrix4(M), d = new V3().fromBufferAttribute(nor, i).transformDirection(M);
        if (Math.sign(p.x) === side && d.z < 0) { pts.push(p); n.add(d); }
      }
      if (pts.length < 3) continue;
      n.normalize(); const c = pts.reduce((a, q) => a.add(q), new V3()).divideScalar(pts.length);
      const x = new V3(0, 1, 0).cross(n).normalize(), y = n.clone().cross(x);
      const w = Math.max(...pts.map(q => q.clone().sub(c).dot(x))) * 2, h = Math.max(...pts.map(q => q.clone().sub(c).dot(y))) * 2;
      const k = out.length; if (!mirrorRT[k]) { mirrorRT[k] = new THREE.WebGLRenderTarget(MIRROR.w, MIRROR.h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); mirrorRT[k].texture.encoding = renderer.outputEncoding; mirrorRT[k].texture.wrapS = THREE.RepeatWrapping; mirrorRT[k].texture.repeat.x = -1; } // (flipped: a mirror's left is your right)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: mirrorRT[k].texture, fog: false }));
      m.matrix.makeBasis(x, y, n).setPosition(c.clone().addScaledVector(n, MIRROR.lift)); m.matrix.decompose(m.position, m.quaternion, m.scale);
      m.visible = false; v.body.add(m); out.push(m);
    }
    return out;
  }
  function mirrors() {
    const v = cur || ride, own = v && v.mirrors && v.mirrors.length && !v.dead && !(typeof KC !== 'undefined' && KC.on);
    for (const o of list) if (o.mirrors) for (const m of o.mirrors) m.visible = !!own && o === v;
    if (!own) return;
    if (!mirrorCam) mirrorCam = new THREE.PerspectiveCamera(MIRROR.fov, MIRROR.w / MIRROR.h, 0.05, MIRROR.far);
    const k = mirrorTurn = (mirrorTurn + 1) % v.mirrors.length, m = v.mirrors[k];
    m.updateWorldMatrix(true, false); m.getWorldPosition(_mc); _mn.set(0, 0, 1).applyQuaternion(m.getWorldQuaternion(_mq));
    _md.copy(_mc).sub(camera.position).normalize(); _md.addScaledVector(_mn, -2 * _md.dot(_mn)); // (your line of sight to it, thrown back off the glass)
    mirrorCam.position.copy(_mc); mirrorCam.up.set(0, 1, 0); mirrorCam.lookAt(_mc.add(_md)); mirrorCam.updateMatrixWorld();
    const was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false; m.visible = false; // (the shadows as they are; and not the mirror in itself)
    renderer.setRenderTarget(mirrorRT[k]); renderer.clear(); renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(was); renderer.shadowMap.autoUpdate = auto; m.visible = true;
  }
  // ---------------------------------------------------------------- headlights and tail lights (headlights.js lights them)
  // Each lamp: where it sits in the part it's fixed to (the body; a motorcycle's on the fork, so it turns with the bars), the way it
  // points there, how far it reaches, how wide (the cosine of the cone's half angle; fov: the shadow camera's) and its colour.
  // Headlights point ahead and down (LAMP_DIP), so the light lands just in front. The truck's sit on its headlight lenses;
  // the motorcycle's one is on its model's lens. Tail lights are only the truck's brake-light lenses (lampGlow), no beam.
  // Each beam is a wide oval (LAMP_ASP: how many times wider than tall; round cones until 2026-11-23)
  const LAMP_DIP = { truck: 0.42, motorcycle: 0.3 }, LAMP_ASP = { truck: 2, motorcycle: 1.8 }, HEAD_COL = new V3(1.5, 1.45, 1.3);
  // The middle and the front (or back) of some meshes' vertices, in o's frame: per side (x < 0 and x > 0) or all together
  function lensSpots(meshes, o, split, front) {
    const inv = new THREE.Matrix4().copy(o.matrixWorld).invert(), v = new V3(), out = split ? [[], []] : [[]];
    for (const m of meshes) {
      m.updateWorldMatrix(true, false); const pos = m.geometry.attributes.position, M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k).applyMatrix4(M); out[split ? (v.x < 0 ? 0 : 1) : 0].push(v.clone()); }
    }
    return out.filter(a => a.length).map(a => {
      const c = a.reduce((s, q) => s.add(q), new V3()).divideScalar(a.length);
      c.z = front ? Math.max(...a.map(q => q.z)) + 0.05 : Math.min(...a.map(q => q.z)) - 0.05; return c;
    });
  }
  function lampsOf(v) {
    const o = (v.kind === 'motorcycle' && v.fork) || v.body || v.g, moto = v.kind === 'motorcycle';
    v.g.updateMatrixWorld(true);
    const M = new THREE.Matrix4().copy(o.matrixWorld).invert().multiply(v.g.matrixWorld);
    const dip = LAMP_DIP[v.kind], ahead = new V3(0, -Math.sin(dip), Math.cos(dip)).transformDirection(M);
    const head = p => ({ o, p, d: ahead.clone(), far: moto ? 30 : 40, cone: 0.92, fov: 46, asp: LAMP_ASP[v.kind] || 1, col: HEAD_COL });
    let at, lamps = null;
    if (v.heads && v.heads.length) lamps = lensSpots(v.heads, o, true, true).map(head); // the truck, from its model's lenses
    else if (v.model && v.key === 'truck') at = [[0.62, 1.76, 3.6], [-0.62, 1.76, 3.6]];
    else if (moto && MODELS[v.key] && MODELS[v.key].motorcycle) at = [[0, 1.085, 0.655]]; // the middle of the model's headlight lens
    else if (moto) at = [[0, v.p.wheelR + 0.5, v.p.wheelbase / 2 + 0.2]];
    else {
      const b = new THREE.Box3(), gi = new THREE.Matrix4().copy(v.g.matrixWorld).invert(), bb = new THREE.Box3();
      v.g.traverse(m => { if (m.isMesh && m.geometry) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(bb.copy(m.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(gi, m.matrixWorld))); } });
      if (b.isEmpty()) return [];
      at = [1, -1].map(sd => [sd * (b.max.x - b.min.x) * 0.3, b.min.y + (b.max.y - b.min.y) * 0.3, b.max.z + 0.05]);
    }
    if (!lamps) lamps = at.map(a => head(new V3(a[0], a[1], a[2]).applyMatrix4(M)));
    if (moto) { // the motorcycle's lens: a disc over the model's own, which glows at night
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.072, 20), new THREE.MeshBasicMaterial({ color: 0x5a5648, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      lens.position.copy(lamps[0].p); lens.lookAt(lens.position.clone().add(new V3(0, 0, 1).transformDirection(M))); o.add(lens);
      v.lens = lens;
    }
    if (moto && MODELS[v.key] && MODELS[v.key].motorcycle) { // a tail light on the tip of the back mudguard (the model has none): red, dim with the headlights, bright on the brakes
      v.body.updateMatrixWorld(true);
      const Mb = new THREE.Matrix4().copy(v.body.matrixWorld).invert().multiply(v.g.matrixWorld), tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: TAIL_OFF }));
      tail.position.set(0, 0.94, -1.315).applyMatrix4(Mb); v.body.add(tail); v.tailLens = tail;
    }
    if (v.tails && v.tails.length) v.tailAt = lensSpots(v.tails, v.body, false, false)[0]; // the truck's brake lights: the middle of the two, just behind them (their glow)
    if (v.model && v.key === 'jeep') { // the jeep: just the small one on the ceiling, between the two rows
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 12), new THREE.MeshBasicMaterial({ color: DOME_OFF }));
      cab.position.set(0, 2.13, 0.1); v.body.add(cab); v.cabDome = cab; // (over the front two, 2026-12-05)
    }
    if (v.model && v.key === 'truck') { // a dome light under the container's roof, on with the headlights, that lights the back
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 14), new THREE.MeshBasicMaterial({ color: DOME_OFF }));
      dome.position.set(0, 3.615, -1.2); v.body.add(dome); v.dome = dome;
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 12), new THREE.MeshBasicMaterial({ color: DOME_OFF })); // and a small dim one on the cab's ceiling, between the two seats
      cab.position.set(0, 2.785, 1.55); v.body.add(cab); v.cabDome = cab;
    }
    return lamps;
  }
  // The lit ones, in the world: [{ o: where, d: which way, far, cone, fov, asp, col, v: the vehicle }]. They're on while the headlights are (lightsOn: L at the
  // wheel; they come on by themselves when you get in at dusk or night, unless someone has switched them, and they stay as they are when you get out; until
  // 2026-11-23 they were on only while someone drove)
  // In the kill cam (2026-12-07), as they were then (index.html's kcApply: kcLit), on the whole copy of one wrecked since (kcGhost)
  const kcOn = () => typeof KC !== 'undefined' && KC.on;
  function lampBeams() {
    const out = [], kc = kcOn();
    for (const v of list) {
      const src = kc && v.kcGhost && v.kcGhost.g.visible ? v.kcGhost : v;
      if (!(kc ? v.kcLit : !v.dead && v.lightsOn) || !src.lamps) continue;
      for (const l of src.lamps) {
        l.o.updateWorldMatrix(true, false);
        out.push({ o: l.p.clone().applyMatrix4(l.o.matrixWorld), d: l.d.clone().transformDirection(l.o.matrixWorld), far: l.far, cone: l.cone, fov: l.fov, asp: l.asp, col: l.col, v });
      }
    }
    return out;
  }
  // The lenses: headlights glow white when they're on; the brake lights glow red only while braking, day or night: for
  // the driver, the whole time S (back) or Space is held; everyone else gets the driver's word (brakeOn, in the vehicle's
  // network state)
  const _lampOn = new THREE.Color(0xfff2c8), _tailOn = new THREE.Color(0xff1a10), _tailDim = new THREE.Color(0x5a0a06), _off = new THREE.Color(0x000000);
  const TAIL_OFF = 0x3a1210, TAIL_DIM = 0x8a1a12, TAIL_ON = 0xff3020, DOME_OFF = 0x5a5650, DOME_ON = 0xfff0c8, CAB_ON = 0xd8c8a0;
  function lampGlow(v) {
    const lit = !v.dead && !!v.lightsOn; // (day or night, since 2026-11-24)
    if (v === cur) { const inp = input(); v.brakeOn = inp.hand || inp.thr < 0; }
    else v.brakeOn = !!v.owner && !!v.netBrake;
    for (const m of v.heads || []) m.material.emissive.copy(lit ? _lampOn : _off);
    for (const m of v.tails || []) m.material.emissive.copy(v.brakeOn ? _tailOn : lit ? _tailDim : _off); // (dim with the headlights on, like the motorcycle's)
    if (v.lens) v.lens.material.color.setHex(lit ? 0xfff6d8 : 0x5a5648);
    if (v.tailLens) v.tailLens.material.color.setHex(v.brakeOn ? TAIL_ON : lit ? TAIL_DIM : TAIL_OFF);
    if (v.dome) v.dome.material.color.setHex(lit ? DOME_ON : DOME_OFF);
    if (v.cabDome) v.cabDome.material.color.setHex(lit ? CAB_ON : DOME_OFF);
  }
  // Their glows (index.html's GLOW): the dome light fills the truck's back with warm light, and a dim one lights the cab; the brake lights (the motorcycle's and the truck's) throw red on the ground
  // behind (a little with only the headlights on). Stronger at night, faint by day
  const _gp = new V3();
  GLOW_SRC.push(() => {
    const out = [], k = nightOn() ? 1 : 0.3;
    for (const v of list) {
      if (v.dead) continue;
      if (v.cabDome && v.lightsOn) out.push({ p: v.cabDome.getWorldPosition(new V3()).add(_gp.set(0, -0.2, 0)), c: new V3(1, 0.84, 0.6).multiplyScalar(0.7 * k), r: 1.8 }); // (dim: just enough to see the dash and your hands by)
      if (v.dome && v.lightsOn) out.push({ p: v.dome.getWorldPosition(new V3()).add(_gp.set(0, -0.35, 0)), c: new V3(1, 0.82, 0.55).multiplyScalar(1.5 * k), r: 3.4 });
      if (v.tailLens && (v.brakeOn || v.lightsOn)) {
        const p = v.tailLens.getWorldPosition(new V3()).add(_gp.set(-Math.sin(v.yaw) * 0.3, 0, -Math.cos(v.yaw) * 0.3));
        out.push({ p, c: new V3(1, 0.06, 0.04).multiplyScalar((v.brakeOn ? 1.1 : 0.3) * k), r: 3 });
      }
      if (v.tailAt && (v.brakeOn || v.lightsOn)) { // the truck's, the same, wider for its two lamps
        const p = v.tailAt.clone().applyMatrix4(v.body.matrixWorld).add(_gp.set(-Math.sin(v.yaw) * 0.3, 0, -Math.cos(v.yaw) * 0.3));
        out.push({ p, c: new V3(1, 0.06, 0.04).multiplyScalar((v.brakeOn ? 1.3 : 0.35) * k), r: 3.8 });
      }
    }
    return out;
  });

  // L at the wheel: the headlights on or off (they stay that way when you get out)
  function toggleLights() { const v = cur; if (!v) return; v.lightsOn = !v.lightsOn; v.lightsSet = true; note(`Headlights ${v.lightsOn ? 'on' : 'off'}`, 1); }

  // Wrecked: a model swaps to its wreck (burnt darker, on its own wheels); anything else just goes dark
  function darken(v) {
    if (v.wreckMesh) { v.shell.visible = false; v.wreckMesh.visible = true; v.steerWheel.parent.visible = false; v.wheels.forEach(w => { w.piv.visible = false; }); }
    if (v.kind === 'motorcycle' && v.wheels[0]) v.wheels[0].piv.visible = false; // its front wheel blew off (blowWheel)
    if (v.blown) { for (const i of v.blown.wheels) if (v.wheels[i]) v.wheels[i].piv.visible = false; for (const i of v.blown.doors) if (v.doors && v.doors[i]) v.doors[i].obj.visible = false; } // (the jeep's, blowApart)
    (v.wreckMesh || v.g).traverse(o => { if (o.isMesh && o.material.color && !o.userData.dark) { o.material = o.material.clone(); o.material.color.multiplyScalar(v.wreckMesh || v.ant ? 0.55 : v.kind === 'motorcycle' ? 0.4 : 0.25); o.userData.dark = true; } });
  }

  // ---------------------------------------------------------------- damage (Austin, 2026-11-26): each vehicle has health (p.hp, in the same units as people's), that
  // shots into its body (armorRay: the truck's armour, the motorcycle's frame) and blasts (BLAST_K times what a person would take) wear down. The host keeps the count; a
  // guest's hits go to it ('vdmg'), and everyone learns how hurt each one is from the host's vehicle state (status: dmg). It smokes from 60% health, thick and black from a
  // third; at nothing it blows up (as big a blast as a grenade's, which hurts whoever's near, aboard or not; anyone aboard bails out) and is wrecked: the truck swaps to
  // its wreck, the motorcycle's front wheel flies off and it falls on its side. A wreck smoulders, and stays a wreck till the round starts again (onLevel: the lot again)
  const BLAST_K = 2.5, SMOKE_AT = 0.4, BLACK_AT = 0.67; // (smoke from 60% health, thick and black from a third)
  const hurt = v => (v.dead ? 1 : NET.role === 'guest' ? v.netDmg || 0 : Math.max(0, Math.min(1, 1 - v.hp / v.p.hp))); // 0 whole .. 1 wrecked
  function damageV(v, d, by) { // by: whoever did it (the wreck's blast is theirs)
    if (!v || v.dead || !(d > 0) || matchOver) return;
    if (NET.role === 'guest') { if (NET.conn && NET.conn.open) NET.conn.send({ t: 'vdmg', i: v.i, d: Math.round(d * 100) / 100 }); return; }
    if (by) v.lastBy = by;
    v.hp -= d; if (v.hp <= 0) { v.hp = 0; VEH.wreck(v); }
  }
  // Knocks (Austin, 2026-12-05): a hard landing, a wall at speed, another vehicle, someone run down, all take health off. Each machine counts the knocks of the
  // vehicles it simulates (a guest's go to the host, as its shots do). Landings and walls, past a speed, cost a share of the vehicle's health (per m/s over); two
  // vehicles each take what their own change of speed comes to, so the heavier one takes less (the jeep rams the motorcycle hard, the motorcycle barely dents the
  // jeep); running someone down, if it kills them, dents it a little (a motorcycle more)
  const KNOCK = { land: 10, landK: 0.00875, landMoto: 0.7, wall: 12, wallK: 0.0025, ram: 6, ramK: 0.5, person: 0.00375, personMoto: 0.01 }; // (walls, rams and people run down halved, 2026-12-06, and halved twice more; landings halved twice, and a motorcycle's 30% less again)
  const driverOf = v => (v === cur ? P : v.owner ? ents.find(e => e.id === v.owner) || null : null);
  function knock(v, d, by) { if (!v.dead && d > 0.5) damageV(v, d, by === undefined ? driverOf(v) : by); }
  // A blast at o: how far it is to the nearest of the body's boxes, and the damage at that distance (dmgAt, what a person there would take) times BLAST_K
  const _bo2 = new V3();
  function blastV(o, dmgAt, by) {
    for (const v of list) {
      if (v.dead || !v.armInv) continue;
      _bo2.copy(o).applyMatrix4(v.armInv); let gap = Infinity;
      for (const b of armorOf(v) || [[-0.5, 0.5, 0, 1.2, -1, 1]]) gap = Math.min(gap, Math.hypot(Math.max(0, b[0] - _bo2.x, _bo2.x - b[1]), Math.max(0, b[2] - _bo2.y, _bo2.y - b[3]), Math.max(0, b[4] - _bo2.z, _bo2.z - b[5])));
      const d = dmgAt(gap); if (d > 0) damageV(v, d * BLAST_K, by);
    }
  }
  // Where the engine is, in the body's frame (the smoke comes from there, and the blast)
  const engineAt = v => (v.kind === 'motorcycle' ? new V3(0, 0.7, 0.15) : v.model && v.key === 'jeep' ? new V3(0, 1.35, 1.55) : v.model ? new V3(0, 2.45, 2.6) : new V3(0, 0.9, v.p.wheelbase / 2));
  const engineWorld = v => { if (!v.armM) bodyMatrix(v); return engineAt(v).applyMatrix4(v.armM); };
  // How far someone (feet to head) is from a vehicle's armour boxes (or a box round it, for one without)
  const _hg = new V3(), _hg2 = new V3(), _c2 = new THREE.Matrix4();
  function hullGap(v, e) {
    if (!v.armInv) bodyMatrix(v);
    _hg.copy(e.pos).applyMatrix4(v.armInv); _hg2.set(e.pos.x, e.pos.y + (e.h || 1.8), e.pos.z).applyMatrix4(v.armInv);
    const y0 = Math.min(_hg.y, _hg2.y), y1 = Math.max(_hg.y, _hg2.y), x = (_hg.x + _hg2.x) / 2, z = (_hg.z + _hg2.z) / 2;
    let g = Infinity;
    for (const b of armorOf(v) || [[-0.5, 0.5, 0, 1.2, -1, 1]]) g = Math.min(g, Math.hypot(Math.max(0, b[0] - x, x - b[1]), Math.max(0, b[2] - y1, y0 - b[3]), Math.max(0, b[4] - z, z - b[5])));
    return Math.max(0, g - 0.3); // (a body's half width)
  }
  // Wrecked (2026-12-06): it stops dead where it is, and everyone aboard is thrown out round it before the blast, so whoever it kills falls there, their guns, ammo
  // and batteries spilt on the ground round the wreck (they stayed in their seats, and it all landed inside it). The host's own people: you and its bots, and guests
  // (where it counts them; their own game puts them back where they say they are)
  function spill(v) {
    const who = [[v.owner, 0], ...v.occ.map((id, k) => [id, k]).slice(1)].filter(([id]) => id);
    for (const [id, k] of who) {
      const e = ents.find(o => o.id === id || (o === P && id === me())); if (!e || !e.alive) continue;
      // (beside their door, then out away from the body a little more, and along it: the guns they drop go down within 0.6 m of them, all clear of it)
      const s = spotFor(v, k), dx = s.x - v.pos.x, dz = s.z - v.pos.z, d = Math.hypot(dx, dz) || 1, out = 0.5 + Math.random() * 0.8, side = (Math.random() - 0.5) * 1.4;
      const x = s.x + dx / d * out - dz / d * side, z = s.z + dz / d * out + dx / d * side, g = groundAt(x, z, v.pos.y + 2);
      e.pos.set(x, g !== null ? g : s.y, z); if (e.vel) e.vel.set(0, 0, 0);
    }
  }
  // Killed in a seat (2026-12-06): their body goes down on the ground beside their door, not in the seat (it stayed sitting there, drawn by seat, till they came back)
  function fallOut(e) {
    const id = e === P ? me() : e.id, v = list.find(o => o.owner === id || (o.occ && o.occ.includes(id))); if (!v) return false;
    const k = v.owner === id ? 0 : v.occ.indexOf(id), s = spotFor(v, k);
    e.pos.set(s.x, s.y, s.z); if (e.vel) e.vel.set(0, 0, 0);
    return true;
  }
  function wreckFx(v) {
    if (simulated(v)) { v.vel.x = v.vel.z = 0; v.speed = 0; v.steer = 0; v.pivot = 0; } // (it stops dead)
    if (NET.role !== 'guest') spill(v);
    const p = engineWorld(v);
    // A grenade's blast (its flash, its sound and its damage, to people and vehicles near; guests see it from the host), from the whole body rather than just the engine
    // (2026-12-05): its rings are measured from the nearest of the body's boxes, and those aboard or against it are hit through it (it used to shelter them from its own blast)
    if (NET.role !== 'guest') RANGE.boom(p, v.lastBy || null, 'wreck', { gap: e => (v.owner === e.id || v.occ.includes(e.id) ? 0 : hullGap(v, e)), through: e => v.owner === e.id || v.occ.includes(e.id) || hullGap(v, e) < 0.6 });
    for (let i = 0; i < 10; i++) _puff(GUN_FX.shotgun.flash.tex, p.clone().add(new V3((Math.random() - 0.5) * 2.4, Math.random() * 1.6, (Math.random() - 0.5) * 2.4)), 2.4 + Math.random() * 1.6, 0.45, { flash: true, additive: true }); // (bigger and brighter, 2026-12-06)
    if (simulated(v)) v.vy = (v.vy || 0) + (v.kind === 'motorcycle' ? 2.5 : 1.5); // it jumps a little
    v.smokeDeadT = 0;
    if (v.kind === 'motorcycle') blowWheel(v);
    if (v.doors && v.doors.length) blowApart(v);
    startFire(v);
  }
  // A wreck burns (2026-12-05): one fire of pixel flames over the engine, the jeep's with its foot on the hood's surface, the motorcycle's on its engine as it
  // lies. It burns as long as the vehicle stays wrecked. The flames: a small grid of heat, fed along its bottom row and rising, cooling and drifting a pixel at
  // a time, drawn in eight colours
  const FIRE = { w: 16, h: 22, width: 0.95, widthMoto: 0.75, fps: 20 };
  const burns = v => v.kind === 'motorcycle' || !!v.ant; // (the jeep and the motorcycle)
  const FIRE_PAL = [null, [70, 14, 6], [130, 28, 8], [190, 56, 10], [228, 100, 18], [246, 150, 40], [252, 200, 80], [255, 236, 160]];
  const _fr = new THREE.Raycaster();
  // The hood under the jeep's fire is burnt black (2026-12-06): a ragged blot of black and near-black pixels lying on its skin, as blocky as the flames (SCORCH.px
  // pixels across, SCORCH.size metres)
  const SCORCH = { px: 20, size: 1.25, lift: 0.012 };
  let scorchTex = null;
  function scorchMark(at, n) {
    if (!scorchTex) {
      const N = SCORCH.px, cv = document.createElement('canvas'); cv.width = cv.height = N; const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
      const lobes = [...Array(5)].map(() => [Math.random() * Math.PI * 2, 0.12 + Math.random() * 0.14]); // (a few bulges, so it isn't round)
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const edge = 0.62 + lobes.reduce((t, [la, h]) => t + h * Math.max(0, Math.cos(a - la)) ** 3, 0) + (Math.random() - 0.5) * 0.12, k = (r / edge), i = (y * N + x) * 4;
        if (k > 1) { d[i + 3] = 0; continue; }
        const c = k < 0.55 ? 8 : k < 0.85 ? 20 : 34; d[i] = c; d[i + 1] = c * 0.9; d[i + 2] = c * 0.8; d[i + 3] = k < 0.85 ? 255 : 200; // black at the middle, sooty at the edge
      }
      ctx.putImageData(img, 0, 0); scorchTex = new THREE.CanvasTexture(cv); scorchTex.magFilter = scorchTex.minFilter = THREE.NearestFilter;
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(SCORCH.size, SCORCH.size), new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.position.copy(at).addScaledVector(n, SCORCH.lift); m.quaternion.setFromUnitVectors(_c.set(0, 0, 1), n); m.rotateZ(Math.random() * Math.PI * 2);
    return m;
  }
  function startFire(v) {
    stopFire(v); if (!burns(v)) return;
    let scorch = null;
    const at = engineAt(v), moto = v.kind === 'motorcycle'; v.body.updateMatrixWorld(true);
    if (v.shell) {
      _fr.set(at.clone().setY(4).applyMatrix4(v.body.matrixWorld), new V3(0, -1, 0).applyQuaternion(v.body.getWorldQuaternion(_bq)));
      const hit = _fr.intersectObject(v.shell, true).find(h => h.object !== (v.ant && v.ant.mesh));
      if (hit) {
        const inv = _c2.copy(v.body.matrixWorld).invert(), n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).transformDirection(inv);
        at.y = hit.point.applyMatrix4(inv).y - 0.03; // (its foot just under the hood's skin)
        scorch = scorchMark(hit.point, n); v.body.add(scorch);
      }
    }
    const { w: W, h: H } = FIRE, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    const fw = moto ? FIRE.widthMoto : FIRE.width;
    sp.center.set(0.5, 0); sp.scale.set(fw, fw * H / W, 1); sp.renderOrder = 5; // (drawn after the smoke round it)
    if (moto) v.g.add(sp); else { sp.position.copy(at); v.body.add(sp); } // (the motorcycle's follows its engine as it falls over: fireTick)
    v.fire = { sp, tex, scorch, ctx: cv.getContext('2d'), img: new ImageData(W, H), heat: new Float32Array(W * H), age: 0, step: 0 };
  }
  function stopFire(v) { if (!v.fire) return; v.fire.sp.parent && v.fire.sp.parent.remove(v.fire.sp); const sc = v.fire.scorch; if (sc) { sc.parent && sc.parent.remove(sc); sc.geometry.dispose(); sc.material.dispose(); } v.fire.tex.dispose(); v.fire.sp.material.dispose(); v.fire = null; }
  function fireTick(v, dt) {
    const F = v.fire; if (!F) return;
    if (v.kind === 'motorcycle') { // on top of the engine, the way up being the world's, whichever way the motorcycle lies
      v.body.updateMatrixWorld(true); const e = engineAt(v).applyMatrix4(v.body.matrixWorld); e.y += 0.12;
      F.sp.position.copy(v.g.worldToLocal(e));
    }
    F.age += dt; if ((F.step -= dt) > 0) return; F.step = 1 / FIRE.fps;
    const { w: W, h: H } = FIRE, heat = F.heat;
    for (let x = 0; x < W; x++) { const edge = Math.min(1, Math.min(x, W - 1 - x) / (W / 2) * 2.2); heat[(H - 1) * W + x] = Math.random() < 0.85 ? edge * (0.75 + Math.random() * 0.25) : 0; }
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W; x++) {
      const sx = Math.min(W - 1, Math.max(0, x + (Math.random() * 3 | 0) - 1));
      heat[y * W + x] = Math.max(0, heat[(y + 1) * W + sx] - Math.random() * 2.4 / H);
    }
    const d = F.img.data;
    for (let i = 0; i < W * H; i++) { const c = FIRE_PAL[Math.min(7, Math.floor(heat[i] * 8))]; if (c) { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; } else d[i * 4 + 3] = 0; }
    F.ctx.putImageData(F.img, 0, 0); F.tex.needsUpdate = true;
  }
  // The fire lights what's round it (2026-12-06): a warm, flickering glow from the burning wrecks nearest the camera, up to GLOW.n of them. A fixed set of lights,
  // made once and left dark when nothing's burning (lights coming and going would have three.js build every material's shader again)
  const GLOW = { n: 2, col: 0xff7428, power: 1.2, reach: 9, up: 0.45, rise: 0.6 };
  const glows = [], _gw = new V3();
  function glowTick(dt) {
    if (!glows.length) for (let k = 0; k < GLOW.n; k++) { const l = new THREE.PointLight(GLOW.col, 0, GLOW.reach, 2); scene.add(l); glows.push({ l, t: Math.random() * 9 }); }
    const kc = kcOn(), lit = list.filter(v => v.fire && !(kc && v.kcAlive)).sort( // (the kill cam: not before it was wrecked)
      (a, b) => a.pos.distanceToSquared(camera.position) - b.pos.distanceToSquared(camera.position));
    glows.forEach((G, k) => {
      const v = lit[k]; if (!v) { G.l.intensity = 0; return; }
      G.t += dt; v.fire.sp.getWorldPosition(_gw); G.l.position.set(_gw.x, _gw.y + GLOW.up, _gw.z);
      const flick = 0.82 + 0.1 * Math.sin(G.t * 11) + 0.06 * Math.sin(G.t * 27 + 1.3) + Math.random() * 0.08; // (the flames' own flicker)
      G.l.intensity = GLOW.power * flick * Math.min(1, v.fire.age / GLOW.rise);
    });
  }
  // A piece blown off (a wheel, a door): a darkened copy of obj, turning about its middle (at, in obj's own frame; its origin if none), sent off at vel spinning,
  // bouncing on the ground until it lies flat. Its thin side is along its own x (a wheel's axle, a door's face), so flat is that side up; thick: half of it
  function fling(v, obj, at, vel, spin, r, thick, face = 1) { // face: which way along x its outside is (a door's: the side it was on), the way up once it lies flat
    obj.updateWorldMatrix(true, false);
    const g = new THREE.Group(), c = obj.clone(); g.add(c); c.quaternion.identity(); c.scale.copy(obj.getWorldScale(new V3()));
    c.position.copy(at || _c.set(0, 0, 0)).multiply(c.scale).negate();
    g.position.copy(at || _c.set(0, 0, 0)).applyMatrix4(obj.matrixWorld); obj.getWorldQuaternion(g.quaternion);
    c.visible = true; c.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.45); o.material.side = THREE.DoubleSide; o.castShadow = true; } }); // (a door is a shell: seen from inside too)
    scene.add(g); obj.visible = false;
    (v.loose || (v.loose = [])).push({ g, vel, spin, r, thick, face, rest: false });
  }
  // The motorcycle's front wheel, off and away: forward and up, spinning, bouncing on the ground until it lies flat
  function blowWheel(v) {
    const w = v.wheels[0]; if (!w) return; dropWheel(v);
    const [fx, fz] = fwdOfYaw(v.yaw), side = Math.random() < 0.5 ? -1 : 1;
    fling(v, w.spin, null, new V3(fx * 3 + fz * side * 1.5, 5 + Math.random() * 2, fz * 3 - fx * side * 1.5), new V3(8 + Math.random() * 6, Math.random() * 4, Math.random() * 3), v.p.wheelR, 0.09);
    w.piv.visible = false;
  }
  // The jeep comes apart (2026-12-05): its two front wheels and some of its doors (both on one side, and maybe one on the other) blow off, out and up from where
  // they were, and the body sags onto its nose
  function blowApart(v) {
    dropWheel(v);
    const side = Math.random() < 0.5 ? 1 : -1, doors = v.doors.map((d, i) => i).filter(i => v.doors[i].side === side);
    const other = v.doors.map((d, i) => i).filter(i => v.doors[i].side !== side); if (other.length && Math.random() < 0.6) doors.push(other[Math.random() * other.length | 0]);
    v.blown = { wheels: [0, 1].filter(i => v.wheels[i]), doors }; // (the front two: wheels are built front first)
    v.body.updateMatrixWorld(true);
    const out = new V3(), up = new V3(0, 1, 0).applyQuaternion(v.body.getWorldQuaternion(_bq)), q = _bq;
    for (const i of v.blown.doors) {
      const d = v.doors[i]; out.set(d.side, 0, 0).applyQuaternion(q);
      fling(v, d.obj, d.c, out.clone().multiplyScalar(4 + Math.random() * 3).addScaledVector(up, 4 + Math.random() * 3).add(v.vel), new V3(Math.random() * 4 - 2, Math.random() * 6 - 3, Math.random() * 8 - 4), 0.6, 0.06, d.side);
    }
    for (const i of v.blown.wheels) {
      const w = v.wheels[i]; out.copy(w.piv.position).setY(0).normalize().applyQuaternion(v.g.quaternion);
      fling(v, w.spin, null, out.clone().multiplyScalar(4 + Math.random() * 3).addScaledVector(up, 5 + Math.random() * 3).add(v.vel), new V3(8 + Math.random() * 6, Math.random() * 4, Math.random() * 3), v.p.wheelR, 0.13);
      w.piv.visible = false;
    }
    sagOf(v);
  }
  // A body missing wheels sits down on those corners: how far down its middle is, and the pitch and roll (pose adds them)
  function sagOf(v) {
    if (!v.blown) { v.sag = null; return; }
    const L = v.p.wheelbase, T = v.p.track, d = v.wheels.map((w, i) => (v.blown.wheels.includes(i) ? v.p.wheelR * 0.75 : 0)); // (FL, FR, RL, RR)
    v.sag = { y: (d[0] + d[1] + d[2] + d[3]) / 4, p: ((d[0] + d[1]) - (d[2] + d[3])) / 2 / L, r: -((d[0] + d[2]) - (d[1] + d[3])) / 2 / T };
  }
  function dropWheel(v) { if (v.loose) for (const L of v.loose) scene.remove(L.g); v.loose = null; }
  function wheelTick(v, dt) { if (v.loose) for (const L of v.loose) looseTick(L, dt); }
  const _lo = new V3(), _lp = new V3();
  function looseTick(L, dt) { // (it bounces off walls and floors like a grenade: small steps, one axis at a time)
    if (L.rest || L.gone) return;
    L.t = (L.t || 0) + dt;
    if (L.t > 12) { // still not down (wedged somewhere): onto whatever is below it
      const hit = tgRay(L.g.position.x, L.g.position.y + 0.3, L.g.position.z, 0, -1, 0, 60);
      if (hit === null) { scene.remove(L.g); L.gone = true; return; } // (nothing under it: gone)
      L.rest = true; L.g.rotation.set(0, L.g.rotation.y, L.face * Math.PI / 2, 'YXZ'); L.g.position.y += 0.3 - hit + L.thick; return;
    }
    const P0 = L.g.position, sub = Math.max(1, Math.ceil(L.vel.length() * dt / 0.1)), h = dt / sub, rr = Math.min(0.3, L.r * 0.6);
    for (let k = 0; k < sub; k++) {
      L.vel.y -= 14 * h;
      for (const ax of ['x', 'y', 'z']) {
        const q = P0.clone(); q[ax] += L.vel[ax] * h;
        if (!solidPt(q.x, q.y, q.z, rr)) { P0[ax] = q[ax]; continue; }
        if (ax === 'y' && L.vel.y < 0) {
          const g = groundAt(P0.x, P0.z, P0.y + 0.3);
          if (g === null || P0.y - g > rr + 0.25) { // what it hit is no floor (a steep hillside, a wall's edge): it slides off, down and away, rather than stopping there in the air
            _lo.set(0, 0, 0); sphereTris(_lp.copy(P0), rr + 0.05, (t, q) => { _lo.x += P0.x - q.x; _lo.z += P0.z - q.z; });
            const l = Math.hypot(_lo.x, _lo.z); if (l > 1e-5) { L.vel.x += _lo.x / l * 1.5; L.vel.z += _lo.z / l * 1.5; } else { L.vel.x += Math.random() - 0.5; L.vel.z += Math.random() - 0.5; }
            L.vel.y = 0; continue;
          }
          if (Math.abs(L.vel.y) < 2 && Math.hypot(L.vel.x, L.vel.z) < 0.8) { // down and slow: it falls flat (a wheel's axle upright, a door face up)
            L.rest = true; L.g.rotation.set(0, L.g.rotation.y, L.face * Math.PI / 2, 'YXZ'); P0.y = g + L.thick; return;
          }
        }
        L.vel[ax] *= -0.35; for (const o of ['x', 'y', 'z']) if (o !== ax) L.vel[o] *= 0.7; L.spin.multiplyScalar(0.6);
      }
    }
    L.g.rotation.x += L.spin.x * dt; L.g.rotation.y += L.spin.y * dt; L.g.rotation.z += L.spin.z * dt;
    if (P0.y < KILL_Y) { scene.remove(L.g); L.gone = true; }
  }
  // Smoke off a hurt vehicle's engine (and a wreck's, thick for a while, then a wisp: half as many puffs since 2026-12-06)
  function smokeTick(v, dt) {
    const h = hurt(v); if (h < SMOKE_AT) return;
    if (v.dead) v.smokeDeadT = (v.smokeDeadT || 0) + dt;
    const heavy = h >= BLACK_AT, every = v.dead ? (v.smokeDeadT < 25 ? 0.1 : 0.6) : heavy ? 0.06 : 0.12;
    if ((v.dmgSmokeT = (v.dmgSmokeT || 0) - dt) > 0) return; v.dmgSmokeT = every;
    const tex = GUN_FX.shotgun && GUN_FX.shotgun.smoke.tex; if (!tex) return;
    const p = engineWorld(v), dark = v.dead || heavy;
    _puff(tex, p.add(new V3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3)), (dark ? 1.1 : 0.8) + Math.random() * 0.4, (dark ? 3.4 : 2.4) + Math.random() * 0.8,
      { color: dark ? 0x1e1c1b : 0xa8a6a2, grow: dark ? 3.6 : 2.6, rise: dark ? 2 : 1.4, opacity: dark ? 0.85 : 0.6, spin: 0.8, vel: new V3((Math.random() - 0.5) * 0.4, 0.9, (Math.random() - 0.5) * 0.4) });
  }
  // Back as good as new, where it started the round (a guest, when the host's vehicles say so)
  function revive(v) {
    if (v === cur) leave(true); if (v === ride) unride(true);
    v.dead = false; v.hp = v.p.hp; v.netDmg = 0; v.smokeDeadT = 0; v.lastBy = null; v.blown = v.sag = null; stopFire(v); dropWheel(v); v.occ = v.occ.map(() => null); v.owner = null; v.claim = v.dropFor = null; v.botDrv = null; v.net = null;
    rebuild(v); if (NET.role !== 'guest') respawn(v);
  }

  // ---------------------------------------------------------------- armour: the parts of a body bullets and eyes can't get through
  // The Cargo Truck as solid boxes in its own frame, [x0, x1, y0, y1, z0, z1] (x to the driver's side, y up, z forward). The cab
  // is solid below the window line, with a roof and pillars round the windshield and the two door windows, which are open. The
  // container is closed but for its open back. Underneath, the chassis down to just above the ground.
  const TRUCK_ARMOR = [ // (the windows measured off the model: sills at 2.42, tops at 2.78)
    [-0.95, 0.95, 0.75, 2.42, 0.74, 2.25], [-0.95, 0.95, 0.75, 2.2, 2.25, 2.95], // cab doors and dash; the hood
    [-0.95, 0.95, 2.78, 2.95, 0.74, 2.25], // cab roof
    [0.87, 0.95, 2.42, 2.78, 0.74, 1.37], [-0.95, -0.87, 2.42, 2.78, 0.74, 1.37], // door pillars behind the windows
    [0.87, 0.95, 2.42, 2.78, 2.05, 2.25], [-0.95, -0.87, 2.42, 2.78, 2.05, 2.25], // and in front of them
    [0.85, 0.95, 2.42, 2.78, 2.05, 2.25], [-0.95, -0.85, 2.42, 2.78, 2.05, 2.25], // either side of the windshield
    [1.08, 1.17, 1.47, 3.72, -3.31, 0.87], [-1.17, -1.08, 1.47, 3.72, -3.31, 0.87], // container sides
    [-1.17, 1.17, 3.64, 3.72, -3.31, 0.87], [-1.17, 1.17, 1.47, 3.72, 0.79, 0.87], // its roof and front wall
    [-1.14, 1.14, 0.6, 1.6, -3.17, 2.64], // the chassis and the container's floor
  ];
  // The Officer Jeep (tools/build_jeep.py's boxes): solid below the window line and over the hood, a roof, the posts either side of the windshield,
  // and the back behind the rear side windows, which has none. The windshield and the side windows are open
  const JEEP_ARMOR = [
    [-1.03, 1.03, 0.58, 1.67, -2.07, 0.74], [-1.03, 1.03, 0.58, 1.53, 0.74, 2.2], // the body below the windows; the hood
    [-1.03, 1.03, 2.07, 2.23, -2.07, 0.74], // the roof
    [0.84, 1.03, 1.67, 2.07, 0.6, 0.74], [-1.03, -0.84, 1.67, 2.07, 0.6, 0.74], // either side of the windshield
    [-1.03, 1.03, 1.67, 2.07, -2.07, -0.9], // the back, which has no windows
  ];
  // The motorcycle: one box round its frame, tank and engine, below the saddle (a rider above it is shot as a rider)
  const MOTO_ARMOR = [[-0.22, 0.22, 0.3, 0.95, -1.0, 0.95]];
  const armorOf = v => (v.model && v.key === 'truck' ? TRUCK_ARMOR : v.model && v.key === 'jeep' ? JEEP_ARMOR : v.kind === 'motorcycle' ? MOTO_ARMOR : null);
  const _ai = new THREE.Matrix4(), _ao = new V3(), _ad = new V3(), _an = new V3();
  // First armour along a ray within far: { t, n (the face's normal, world), v }, or null. A box the ray starts inside doesn't
  // count, so whoever sits in a seat shoots (and sees) out through the windows, and the open back. Nor does a vehicle at all for a ray that starts inside its hull
  // (2026-12-06): shooting from a seat down through your own door goes out through it, and doesn't hurt the vehicle you're in
  const hullOf = boxes => boxes.hull || (boxes.hull = [0, 1, 2].map(a => [Math.min(...boxes.map(b => b[a * 2])), Math.max(...boxes.map(b => b[a * 2 + 1]))]));
  function armorRay(o, d, far) {
    let best = null;
    for (const v of list) {
      const boxes = armorOf(v); if (!boxes) continue; // (v.layout until 337b2e1 renamed it: since then nothing stopped at a truck's walls)
      const cx = v.pos.x - o.x, cy = v.pos.y + 2 - o.y, cz = v.pos.z - o.z, along = cx * d.x + cy * d.y + cz * d.z; // skip it unless the ray passes within 4.5 m of its middle
      if (along < -4.5 || along > far + 4.5 || cx * cx + cy * cy + cz * cz - along * along > 20.25) continue;
      if (!v.armM) continue; _ai.copy(v.armInv);
      _ao.copy(o).applyMatrix4(_ai); _ad.copy(d).transformDirection(_ai);
      const H = hullOf(boxes); if (_ao.x > H[0][0] && _ao.x < H[0][1] && _ao.y > H[1][0] && _ao.y < H[1][1] && _ao.z > H[2][0] && _ao.z < H[2][1]) continue; // (inside it)
      for (const b of boxes) {
        let t0 = -Infinity, t1 = Infinity, ax = -1, inside = true;
        for (let a = 0; a < 3; a++) {
          const oa = a === 0 ? _ao.x : a === 1 ? _ao.y : _ao.z, da = a === 0 ? _ad.x : a === 1 ? _ad.y : _ad.z, lo = b[a * 2], hi = b[a * 2 + 1];
          if (oa < lo || oa > hi) inside = false;
          if (Math.abs(da) < 1e-9) { if (oa < lo || oa > hi) { t0 = Infinity; break; } continue; }
          let ta = (lo - oa) / da, tb = (hi - oa) / da; if (ta > tb) { const q = ta; ta = tb; tb = q; }
          if (ta > t0) { t0 = ta; ax = a; } if (tb < t1) t1 = tb;
        }
        if (inside || t0 > t1 || t0 < 0 || t0 >= far || (best && t0 >= best.t)) continue;
        const da = ax === 0 ? _ad.x : ax === 1 ? _ad.y : _ad.z;
        _an.set(0, 0, 0).setComponent(ax, da > 0 ? -1 : 1).transformDirection(v.armM);
        best = { t: t0, n: _an.clone(), v };
      }
    }
    return best;
  }

  const list = [];
  // The chase camera starts a little above and behind (CAM_PITCH, Austin's angle: 2026-11-03) and stays wherever the mouse leaves it
  const CAM_PITCH = 0.25, MOTORCYCLE_PITCH = -0.3; // MOTORCYCLE_PITCH: riding a motorcycle, the seat view looks this far down, so the handlebars sit across the bottom of the screen
  const seatPitch = () => (cur && cur.kind === 'motorcycle' ? MOTORCYCLE_PITCH : 0);
  let wantOut = false; // you asked the bot driving to let you out
  let holdE = null; // E going down by a free motorcycle: let go soon and you ride it; hold it (HOLD_E s) and you get on the back for a bot to drive (index.html's botDrive)
  const HOLD_E = 0.45;
  let cur = null, ride = null, rideSeat = 0, view = 'chase', camYaw = 0, camPitch = CAM_PITCH, tuneOpen = false; // ride: the vehicle you're a passenger in, in seat rideSeat
  const camPos = new V3(), camLook = new V3();
  const me = () => (NET.role === 'guest' ? NET.myId : P.id);
  const simulated = v => v.owner === me() || ((!v.owner || v.botDrv) && NET.role !== 'guest'); // the driver runs their own vehicle; the host runs parked ones, and those its bots drive

  function make(key, x, z, yaw) {
    const pr = PRESETS[key];
    const v = { i: list.length, key, kind: pr.kind, name: pr.name, color: pr.color, p: defaults(key), home: [x, z, yaw], pos: new V3(), vel: new V3(), yaw, pitch: 0, roll: 0, lean: 0, vy: 0,
      pitchRate: 0, steer: 0, spin: 0, onGround: true, owner: null, net: null, dead: false, susp: { h: 0, hv: 0, p: 0, pv: 0, r: 0, rv: 0 }, prevV: new V3(), prevYaw: yaw, speed: 0, slip: 0 };
    v.hp = v.p.hp; list.push(v); rebuild(v); place(v); return v;
  }
  function clearAll() { for (const v of list) { scene.remove(v.g); dropWheel(v); } list.length = 0; for (const G of glows) G.l.intensity = 0; if (cur) soundStop(); cur = null; ride = null; setTune(false); }
  function spawnLot(lot) { clearAll(); for (const [key, x, z, yaw] of lot) make(key, x, z, yaw); }
  // Take vehicles out: anyone in them gets out first; the rest keep their order
  function removeVehicles(vs) {
    for (const v of vs) { if (v === cur) leave(true); if (v === ride) unride(true); scene.remove(v.g); dropWheel(v); }
    for (let k = list.length - 1; k >= 0; k--) if (vs.includes(list[k])) list.splice(k, 1);
    list.forEach((v, k) => { v.i = k; });
  }
  function place(v, x = v.home[0], z = v.home[1], yaw = v.home[2], y) {
    const g = y !== undefined ? y : groundAt(x, z, 50) || 0;
    v.pos.set(x, g, z); v.vel.set(0, 0, 0); v.yaw = yaw; v.pitch = v.roll = v.lean = v.vy = v.pitchRate = v.steer = 0; v.onGround = true; v.speed = v.slip = 0;
    pose(v, 0);
  }

  // R (or stuck in the scenery): the nearest flat, open, dry spot, searched in rings out from where the vehicle is, at about its
  // height or a little above. Flat: the ground under all four corners within a hand's width; open: nothing above the wheels
  // along the body (walls, ceilings, the hill itself) and no other vehicle; not under the hill, not in the sea.
  function clearAt(v, x, g, z, yaw) {
    const len = lenOf(v), mid = midOf(v), r = v.kind === 'motorcycle' ? 0.4 : v.model ? v.model.half : Math.min(v.p.track / 2 + 0.1, 1.05), fx = Math.sin(yaw), fz = Math.cos(yaw);
    const n = Math.max(2, Math.ceil(len / (2 * r)) + 1), c = new V3();
    for (let i = 0; i < n; i++) {
      const sd = mid - len / 2 + r + (len - 2 * r) * i / (n - 1);
      for (const h of [0.6, 1.5]) {
        let hit = false; c.set(x + fx * sd, g + h, z + fz * sd);
        sphereTris(c, r, (t, q) => { if (q.y > g + 0.35 && !TG.CAR[t]) hit = true; });
        if (hit) return false;
      }
    }
    return !list.some(o => o !== v && Math.hypot(o.pos.x - x, o.pos.z - z) < lenOf(o) / 2 + len / 2 + 0.5);
  }
  const openSky = (x, z, g) => { let open = true; tgEach(x, z, x, z, t => { if (TG.CAR[t]) return; const y = triYAt(TG.T, t * 9, x, z); if (y !== null && y > g + 0.35) open = false; }); return open; };
  function flatSpot(v, x0 = v.pos.x, z0 = v.pos.z, y0 = v.pos.y) {
    const L = v.p.wheelbase / 2 + 0.2, W = (v.kind === 'motorcycle' ? 0.3 : v.p.track) / 2 + 0.1, top = Math.max(y0, v.lastGround ? v.lastGround[1] : -Infinity) + 6;
    for (let r = 0; r <= 40; r += 1) {
      const n = r ? Math.ceil(2 * Math.PI * r / 1.2) : 1;
      for (let i = 0; i < n; i++) {
        const a = v.yaw + 2 * Math.PI * i / n, x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r, g = groundAt(x, z, top);
        if (g === null || g < waterAt(x, z) + 0.3 || !openSky(x, z, g)) continue; // (nothing overhead: not under a floor, the hill or a tree)
        for (const yaw of [v.yaw, v.yaw + Math.PI / 2, v.yaw + Math.PI, v.yaw - Math.PI / 2]) {
          const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
          const flat = [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([a1, b1]) => { const h = groundAt(x + fx * L * a1 + rx * W * b1, z + fz * L * a1 + rz * W * b1, g + 0.5); return h !== null && Math.abs(h - g) < 0.2; });
          if (flat && clearAt(v, x, g, z, yaw)) return [x, z, yaw, g];
        }
      }
    }
    return null;
  }
  // Back where it was parked at the start (or the nearest clear spot to it, if something's parked there now)
  function respawn(v) {
    const [x, z, yaw] = v.home, g = groundAt(x, z, 50);
    if (g !== null && clearAt(v, x, g, z, yaw)) return place(v);
    const s = flatSpot(v, x, z, g === null ? 50 : g); if (s) place(v, ...s); else place(v);
  }
  function unstick(v) { const s = flatSpot(v); if (s) place(v, ...s); else respawn(v); }

  // ---------------------------------------------------------------- driving
  const fwdOfYaw = y => [Math.sin(y), Math.cos(y)];
  // The surface under a wheel: any slope counts (people can't walk up steep hillsides, but a wheel still sits on one)
  // The island's ground (its hillsides and rock), as opposed to buildings: the outdoor ground material, or the fort's terrain meshes
  function terrain() {
    const G = TG; if (G.vterr) return G.vterr;
    const k = new Uint8Array(G.NR.length / 3);
    for (let t = 0; t < k.length; t++) { const m = G.meshes[G.MESH[t]]; k[t] = G.OUT[t] || (m && /^(Terrain|Fort_Rock)/.test(m.name)) ? 1 : 0; }
    return (G.vterr = k);
  }
  function hAt(x, z, top, fallback, reach = 0) { // reach: how much higher the island's ground (only) may be, for steep hillsides
    let best = null, above = null; const G = TG, TR = terrain();
    tgEach(x, z, x, z, t => { if (G.CAR[t]) return; const y = triYAt(G.T, t * 9, x, z); if (y === null) return; if (y <= top + (TR[t] ? reach : 0)) { if (best === null || y > best) best = y; } else if (y <= top + 2.5 && (above === null || y < above)) above = y; });
    // A surface just above the wheel (a steep bank, or we've dipped into the ground) beats one far below it: Minimal has a sheet
    // down at the sea floor under everything, and picking that dropped trucks straight through the hillsides
    if (above !== null && (best === null || best < top - 2.5)) return above;
    return best !== null ? best : fallback;
  }
  function drive(v, dt, inp) {
    const p = v.p, top = p.top / 3.6, rev = p.rev / 3.6, G = p.gravity;
    let [fx, fz] = fwdOfYaw(v.yaw), vf = v.vel.x * fx + v.vel.z * fz;
    const near = v.onGround || v.pos.y - (v.gcPrev === undefined ? -1e3 : v.gcPrev) < 0.3; // (skimming a crest, a hand's breadth up: it still steers)
    if (near) {
      const sMax = p.steer * Math.PI / 180 / (1 + Math.abs(vf) / (p.steerFall / 3.6));
      v.steer += (inp.steer * sMax - v.steer) * Math.min(1, dt * p.steerRate);
      let yr = vf * Math.tan(v.steer) / p.wheelbase;
      // The tyres only hold so much cornering force: the cornering limit, plus downforce growing with speed, plus a share of
      // gravity on banking (the track leans into the turn)
      const lat = (p.maxLat + p.downforce * (vf / 27.8) ** 2) * 9.8 + G * Math.abs(Math.sin(v.roll)) * 0.8;
      const cap = lat / Math.max(1, Math.abs(vf));
      v.steerVis = v.steer;
      if (inp.hand) yr *= 1.3; // on the handbrake the back steps out and the car swings round
      else if (Math.abs(yr) > cap) { // past the grip: the car turns only as hard as the tyres hold, and the wheels show that
        yr = Math.sign(yr) * cap; v.steerVis = Math.sign(v.steer) * Math.atan(cap * p.wheelbase / Math.max(0.5, Math.abs(vf)));
      }
      v.yaw -= yr * dt;
    } else { v.steer *= 1 - Math.min(1, dt * 3); v.steerVis = v.steer; }
    [fx, fz] = fwdOfYaw(v.yaw); const rx = -fz, rz = fx;
    vf = v.vel.x * fx + v.vel.z * fz; let vr = v.vel.x * rx + v.vel.z * rz;
    const touching = near; // a hop over a bump still has the tyres on the ground
    if (touching) {
      const up = Math.sin(v.pitch) > 0; // (rolling back down a hill on the gas, the engine pulls as well as the brakes)
      if (inp.thr > 0 && !inp.hand) vf += (vf < -0.5 ? Math.max(p.brake, up ? p.power : 0) : p.power * Math.max(0, 1 - (vf / top) ** 2)) * inp.thr * dt; // the handbrake cuts the engine
      else if (inp.thr < 0) vf -= (vf > 0.5 ? p.brake : p.power * 0.5 * Math.max(0, 1 + vf / rev)) * -inp.thr * dt;
      const sl = G * Math.sin(v.pitch); // rolling up and down slopes and ramps (before the brakes, so a handbrake holds on a hill)
      vf -= (sl > 0 && inp.thr > 0 ? Math.min(sl, p.power * 0.5) : sl) * dt; // (on the gas, a climb never takes more than half the engine: every vehicle gets up every hill, the truck too at a fair pace; 3/4 until 2026-11-25, when it crawled up the island's hills)
      const res = (0.5 + (inp.hand ? p.hand : 0)) * dt; vf -= Math.sign(vf) * Math.min(Math.abs(vf), res);
      vr *= Math.exp(-(inp.hand ? p.slide : p.grip) * dt);
    }
    // A burnout: the handbrake and the gas together from (nearly) a standstill. It stays put while the back tyre(s) spin; let go of the handbrake with the gas
    // still on and it launches, laying rubber for the next few metres (burnT: how long it's been burning; launch: the kick off the line; trail: metres of marks left)
    const burn = touching && !!inp.hand && inp.thr > 0 && Math.abs(vf) < BURN_V;
    if (burn) v.burnT = Math.min(2, (v.burnT || 0) + dt);
    else if (v.burnT) { if (inp.thr > 0 && !inp.hand && v.burnT > 0.25) { v.launch = LAUNCH_T; v.trail = BURN_TRAIL; } v.burnT = 0; }
    v.burning = burn;
    if (v.launch > 0) { v.launch -= dt; if (touching && inp.thr > 0) vf += p.power * 0.9 * inp.thr * dt; }
    if (v.trail > 0) v.trail -= Math.abs(vf) * dt;
    vf -= 0.0009 * vf * Math.abs(vf) * dt;
    if (v.kind === 'motorcycle' && vf > top) vf = top; // (a motorcycle's top speed is a hard limit, downhill included)
    v.vel.x = fx * vf + rx * vr; v.vel.z = fz * vf + rz * vr;
    v.pos.x += v.vel.x * dt; v.pos.z += v.vel.z * dt;
    // Steering in a burnout turns the nose the way you steer while the spinning back tyres push the tail out the other way, pivoting
    // slowly about the front axle: doughnuts (D: nose right, tail left; until 2026-11-22 it went the other way, and four times as fast).
    // pivot: how fast it's turning (radians a second, + is left), easing in and out so it doesn't snap round
    v.pivot = (v.pivot || 0) + ((burn ? -inp.steer * BURN_TURN : 0) - (v.pivot || 0)) * Math.min(1, dt * 2);
    if (Math.abs(v.pivot) > 1e-3) {
      const a = p.wheelbase / 2, ax = v.pos.x + Math.sin(v.yaw) * a, az = v.pos.z + Math.cos(v.yaw) * a; // the front axle stays put
      v.yaw += v.pivot * dt; v.pos.x = ax - Math.sin(v.yaw) * a; v.pos.z = az - Math.cos(v.yaw) * a;
    }
    v.slip = Math.max(Math.abs(vr), inp.hand && v.onGround && Math.abs(vf) > 2 ? 9 : 0, burn ? 14 : 0); v.speed = vf; // locked wheels squeal too, and a burnout's spinning ones
    v.skidIn = { brake: inp.thr < 0 && vf > SKID_V, hand: !!inp.hand && Math.abs(vf) > SKID_V, slide: Math.abs(vr) > SLIDE_V }; // (for tyreMarks, once it's moved)
    // Wheels follow the ground; off the end of a ramp you fly, and land on whatever is below
    const L = p.wheelbase / 2, W = (v.kind === 'motorcycle' ? 0.3 : p.track) / 2, top2 = v.pos.y + 0.5, fb = v.pos.y - 3; // wheels climb ramps, banking and hills, never up a wall
    const rh = Math.max(L, W) * 2.2; // up the island's hillsides the wheels find ground as steep as ~65° (steeper is a cliff: hitWalls)
    // The ground under the four corners, once each (front/back pitch it, right/left roll it; a motorcycle doesn't roll with the ground)
    const corner = (a, b) => hAt(v.pos.x + fx * L * a + rx * W * b, v.pos.z + fz * L * a + rz * W * b, top2, fb, rh);
    const FR = corner(1, 1), FL = corner(1, -1), BR = corner(-1, 1), BL = corner(-1, -1);
    const hf = Math.max(FR, FL), hb = Math.max(BR, BL);
    const gc = Math.max((hf + hb) / 2, Math.min(hf, hb) + 0.02), pT = Math.atan2(hf - hb, 2 * L), rT = v.kind === 'motorcycle' ? 0 : Math.atan2(Math.max(FL, BL) - Math.max(FR, BR), 2 * W);
    // Momentum (Austin, 2026-11-25: the truck followed the ground up and down however fast it went): it leaves the ground wherever the ground falls away faster than
    // gravity can bring it down, going on along the way it was moving, up off a crest or a ramp, out over a drop. Not slower than LAUNCH_V, where it just rolls over
    // (and the motorcycle, lighter on its springs, a little sooner than the truck: LIFT)
    const hs = Math.hypot(v.vel.x, v.vel.z), free = v.pos.y + v.vy * dt - 0.5 * G * dt * dt, lift = v.kind === 'motorcycle' ? 0.004 : 0.012;
    if (v.onGround) {
      if (gc < v.pos.y - 0.6 || (v.vy > 3 && gc < v.pos.y + v.vy * dt - 0.12) || (hs > LAUNCH_V && gc < free - lift)) { // off a crest, a ramp's lip, or a real drop
        v.onGround = false; v.pitchRate = Math.max(-1.5, Math.min(1.5, v.pitchRate));
        if (v.vy > 0) v.vy = Math.min(v.vy, hs * Math.tan(Math.max(0, Math.min(0.8, v.pitch))), hs * 0.6, LAUNCH_VY); // (up only as steeply as the body was climbing: a jolt in the ground doesn't fire it into the sky)
      }
      else {
        const vy = (gc - v.pos.y) / Math.max(dt, 1e-3); v.vy += (Math.min(25, vy) - v.vy) * Math.min(1, dt * 20); v.pos.y = gc;
        const np = v.pitch + (pT - v.pitch) * Math.min(1, dt * 12); v.pitchRate = (np - v.pitch) / Math.max(dt, 1e-3); v.pitch = np;
        v.roll += (rT - v.roll) * Math.min(1, dt * 12);
      }
    }
    if (!v.onGround) {
      v.vy -= G * dt; v.pos.y += v.vy * dt;
      v.pitchRate += (-inp.thr * p.airPitch - v.pitchRate * 0.6) * dt; v.pitch = Math.max(-1.1, Math.min(1.1, v.pitch + v.pitchRate * dt));
      if (v.pos.y <= gc) {
        const gv = vf * Math.tan(pT), hit = Math.max(0, gv - v.vy); v.pos.y = gc; v.vy = gv; v.onGround = true; v.pitch += (pT - v.pitch) * 0.6; // (the hit: how fast it meets the ground, not just how fast it falls: landing on a down slope is soft)
        v.susp.hv -= Math.min(4, hit * 0.25) * p.travel; // the body dips on landing
        if (hit > 5) { if (v === cur) shake = Math.max(shake, Math.min(0.09, hit * 0.006)); v.vel.multiplyScalar(Math.max(0.75, 1 - hit * 0.012)); thud(v, hit); }
        if (hit > KNOCK.land) knock(v, (hit - KNOCK.land) * KNOCK.landK * p.hp * (v.kind === 'motorcycle' ? KNOCK.landMoto : 1)); // (10 m/s is a drop of about 3.5 m)
      }
    }
    v.gcPrev = gc;
    if (v.onGround) { v.safe = v.safe || {}; Object.assign(v.safe, { x: v.pos.x, z: v.pos.z, yaw: v.yaw }); v.lastGround = [+v.pos.x.toFixed(1), +v.pos.y.toFixed(1), +v.pos.z.toFixed(1)]; }
    if (v.kind === 'motorcycle') { // lean into turns (what keeps a motorcycle up), never past LEAN_MAX; on the kickstand when stopped
      const yawRate = vf * Math.tan(v.steer) / p.wheelbase, want = Math.abs(vf) > 1.5 ? Math.atan(vf * yawRate / 9.8) * p.lean : 0.22;
      if (v.dead) v.lean += (DEAD_LEAN - v.lean) * Math.min(1, dt * 2.5); // wrecked: down on its side
      else v.lean += (Math.max(-LEAN_MAX, Math.min(LEAN_MAX, want)) - v.lean) * Math.min(1, dt * 6);
      v.roll = v.lean;
    }
    if (inp.reset) unstick(v); // R: onto the nearest flat, open ground
  }
  // Suspension: the body (not the wheels) dives, squats, rolls and bounces on springs. It's for the feel and the look;
  // the grip doesn't depend on it. Runs for every vehicle, driven by how its speed and heading change.
  function suspension(v, dt) {
    if (dt <= 0) return;
    const p = v.p, s = v.susp, [fx, fz] = fwdOfYaw(v.yaw);
    const aL = ((v.vel.x - v.prevV.x) * fx + (v.vel.z - v.prevV.z) * fz) / dt;
    const yawRate = -((v.yaw - v.prevYaw + Math.PI * 3) % (Math.PI * 2) - Math.PI) / dt, aLat = (v.vel.x * fx + v.vel.z * fz) * yawRate;
    v.prevV.copy(v.vel); v.prevYaw = v.yaw;
    const soft = (2 / p.spring) ** 2 * p.travel, w = 2 * Math.PI * p.spring, z = p.damp;
    const tp = v.kind === 'motorcycle' ? 0 : Math.max(-0.15, Math.min(0.15, Math.max(-25, Math.min(25, aL)) * 0.011 * soft));
    const tr = v.kind === 'motorcycle' ? 0 : Math.max(-0.14, Math.min(0.14, -Math.max(-25, Math.min(25, aLat)) * 0.009 * soft));
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; // small fixed steps keep a stiff spring stable
    for (let i = 0; i < n; i++) {
      s.pv += (w * w * (tp - s.p) - 2 * z * w * s.pv) * h; s.p += s.pv * h;
      s.rv += (w * w * (tr - s.r) - 2 * z * w * s.rv) * h; s.r += s.rv * h;
      s.hv += (w * w * (0 - s.h) - 2 * z * w * s.hv) * h; s.h += s.hv * h;
    }
    if (![s.p, s.pv, s.r, s.rv, s.h, s.hv].every(Number.isFinite)) Object.assign(s, { h: 0, hv: 0, p: 0, pv: 0, r: 0, rv: 0 });
    // at the end of its travel the body stops (and stops moving)
    if (s.h < -0.25 || s.h > 0.15) { s.h = Math.max(-0.25, Math.min(0.15, s.h)); s.hv = 0; }
    if (Math.abs(s.p) > 0.25) { s.p = Math.sign(s.p) * 0.25; s.pv = 0; }
    if (Math.abs(s.r) > 0.25) { s.r = Math.sign(s.r) * 0.25; s.rv = 0; }
  }

  // ---------------------------------------------------------------- bumping into things
  const _f = new V3(), _r = new V3(), _c = new V3();
  function axes(v) { _f.set(Math.sin(v.yaw), 0, Math.cos(v.yaw)); _r.set(-Math.cos(v.yaw), 0, Math.sin(v.yaw)); }
  // The body as spheres along its length: [x, y, z, r]. Asked for many times a frame (walls, other vehicles, everyone on foot, E's reach), so it's
  // kept until the vehicle moves, turns or changes shape. Don't change the arrays it hands out
  function spheres(v) {
    axes(v); // (callers use _f and _r)
    const p = v.p, c = v.sph;
    if (c && c.x === v.pos.x && c.y === v.pos.y && c.z === v.pos.z && c.yaw === v.yaw && c.wb === p.wheelbase && c.tr === p.track && c.m === v.model) return c.out;
    const len = lenOf(v), mid = midOf(v), r = v.kind === 'motorcycle' ? 0.4 : v.model ? v.model.half : Math.min(p.track / 2 + 0.1, 1.05), n = Math.max(2, Math.ceil(len / (2 * r)) + 1), out = [];
    const y = v.pos.y + 0.55;
    for (let i = 0; i < n; i++) { const s = mid - len / 2 + r + (len - 2 * r) * i / (n - 1); out.push([v.pos.x + _f.x * s, y, v.pos.z + _f.z * s, r]); }
    v.sph = { x: v.pos.x, y: v.pos.y, z: v.pos.z, yaw: v.yaw, wb: p.wheelbase, tr: p.track, m: v.model, out };
    return out;
  }
  function hitWalls(v) {
    let worst = 0; const bounce = 1 + v.p.bounce, TR = terrain();
    for (const [x, y, z, r] of spheres(v)) {
      _c.set(x, y, z);
      sphereTris(_c, r, (t, q, dist) => {
        if (TG.leaf && TG.leaf.tris.length && t >= TG.leaf.tris[0]) return; // the gate doors stop people, not cars (they squeeze through)
        if (TG.BOTW && TG.BOTW[t]) return; // nor the walls only bots keep to (the valley's fence)
        if (TG.CAR[t]) return; // nor what vehicles drive through (LV.carThru: the courtyard's barrels)
        const ny = Math.abs(TG.NR[t * 3 + 1]); if (ny >= FLOOR_NY || (TR[t] && ny >= 0.3)) return; // floors, and the island's hillsides short of a cliff, are the suspension's business
        if (q.y < v.pos.y + 0.45) return; // nor anything below the axles (a ramp's lip as you leave it)
        let nx = _c.x - q.x, nz = _c.z - q.z, l = Math.hypot(nx, nz); if (l < 1e-5) { nx = TG.NR[t * 3]; nz = TG.NR[t * 3 + 2]; l = Math.hypot(nx, nz) || 1; }
        nx /= l; nz /= l; const push = r - dist;
        v.pos.x += nx * push; v.pos.z += nz * push; _c.x += nx * push; _c.z += nz * push;
        const vn = v.vel.x * nx + v.vel.z * nz;
        if (vn < 0) { v.vel.x -= nx * vn * bounce; v.vel.z -= nz * vn * bounce; worst = Math.max(worst, -vn); }
      });
    }
    if (worst > KNOCK.wall) knock(v, (worst - KNOCK.wall) * KNOCK.wallK * v.p.hp);
    if (worst > 4) { if (v === cur) shake = Math.max(shake, Math.min(0.1, worst * 0.008)); thud(v, worst); v.susp.rv += (Math.random() - 0.5) * worst * 0.05 * v.p.travel; }
  }
  // Each machine moves only the vehicles it simulates; the other one's reported speed goes into the push
  function bumpVehicles() {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], sa = simulated(a), sb = simulated(b);
      if ((!sa && !sb) || a.pos.distanceTo(b.pos) > 14) continue;
      for (const [ax, ay, az, ar] of spheres(a)) for (const [bx, by, bz, br] of spheres(b)) {
        let nx = ax - bx, nz = az - bz; const d = Math.hypot(nx, nz); if (d >= ar + br || d < 1e-4 || Math.abs(ay - by) > 1.6) continue;
        nx /= d; nz /= d; const pen = ar + br - d, ma = a.p.mass, mb = b.p.mass, s = ma + mb;
        if (sa) { a.pos.x += nx * pen * mb / s; a.pos.z += nz * pen * mb / s; }
        if (sb) { b.pos.x -= nx * pen * ma / s; b.pos.z -= nz * pen * ma / s; }
        const vn = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
        if (vn < 0) {
          const j2 = -1.3 * vn / (1 / ma + 1 / mb);
          if (sa) { a.vel.x += nx * j2 / ma; a.vel.z += nz * j2 / ma; a.susp.rv += j2 / ma * 0.06 * a.p.travel; }
          if (sb) { b.vel.x -= nx * j2 / mb; b.vel.z -= nz * j2 / mb; b.susp.rv -= j2 / mb * 0.06 * b.p.travel; }
          if (-vn > KNOCK.ram) { // each its own change of speed
            const now = performance.now(), ka = a.knockT || (a.knockT = {}), kb = b.knockT || (b.knockT = {});
            if (!(now - (ka[b.i] || 0) < 400)) { ka[b.i] = kb[a.i] = now; if (sa) knock(a, j2 / ma * KNOCK.ramK, driverOf(b)); if (sb) knock(b, j2 / mb * KNOCK.ramK, driverOf(a)); }
          }
          if (-vn > 4) { thud(a, -vn); if (a === cur || b === cur) shake = Math.max(shake, Math.min(0.12, -vn * 0.01)); }
        }
      }
    }
  }
  // A vehicle with someone at the wheel hurts whoever it hits at speed (the driver's kill); parked ones just shove
  function runOver(v) {
    const driver = v === cur ? P : ents.find(e => e.id === v.owner); if (!driver || !driver.alive) return;
    const now = performance.now();
    for (const e of ents) {
      if (e === driver || !e.alive || (e.vehHitT && now - e.vehHitT < 450) || v.occ.includes(e.id) || (e === P && ride === v)) continue;
      if (v.pos.distanceTo(e.pos) > 12) continue;
      for (const [x, y, z, r] of spheres(v)) {
        if (e.pos.y > y + r || e.pos.y + e.h < y - r - 0.3) continue;
        const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz); if (d >= r + R + 0.15 || d < 1e-4) continue;
        const sp = (v.vel.x * dx + v.vel.z * dz) / d; if (sp < 4) continue; // the vehicle's own speed toward them (blockBody has already shoved them clear, which would cancel a relative speed)
        e.vehHitT = now; damage(e, Math.max(1, Math.round(Math.min(300, (sp - 2) * 14 * (v.key === 'truck' || v.p.mass > 2500 ? 2.5 : v.p.mass > 1000 ? 1.75 : 1)) * maxHp(e) / HP)), driver, 'car', false); // trucks hit much harder, the jeep in between
        if (!e.alive) knock(v, v.p.hp * (v.kind === 'motorcycle' ? KNOCK.personMoto : KNOCK.person), driver);
        break;
      }
    }
  }
  // People on foot can't walk through vehicles, and a moving one knocks you aside
  // The jeep's hood and roof take someone's weight (2026-12-06): jump onto the hood from the ground and onto the roof from the hood. [x0, x1, z0, z1, top] in its
  // own frame (JEEP_ARMOR's tops). Someone standing there goes where the jeep goes; a step up of more than TOP_STEP (the roof's edge, from the hood) is a wall
  const JEEP_TOPS = [[-1.03, 1.03, 0.74, 2.2, 1.53], [-1.03, 1.03, -2.07, 0.74, 2.23]], TOP_STEP = 0.45, TOP_EDGE = 0.45; // (TOP_EDGE: a body's width over the edge is enough)
  const _tl = new V3(), _tw = new V3();
  const topAt = (lx, lz, m) => { let t = null; for (const [x0, x1, z0, z1, y] of JEEP_TOPS) if (lx > x0 - m && lx < x1 + m && lz > z0 - m && lz < z1 + m && (t === null || y > t)) t = y; return t; };
  function standOn(e, v) { // true: e is on (or above) its top, and nothing else of it pushes them about
    if (v.key !== 'jeep' || !v.model || !v.armInv) return false;
    const was = e.onTop && e.onTop.v === v ? e.onTop : null;
    if (was) { _tw.copy(was.l).applyMatrix4(v.armM); e.pos.x += _tw.x - was.w.x; e.pos.z += _tw.z - was.w.z; e.pos.y += _tw.y - was.w.y; } // (carried along with it)
    _tl.copy(e.pos).applyMatrix4(v.armInv);
    let top = topAt(_tl.x, _tl.z, TOP_EDGE);
    if (was && (top === null || top > was.l.y + TOP_STEP)) { // walked off the edge, or into the roof's side from the hood
      if (top !== null) { _tl.x = was.l.x; _tl.z = was.l.z; top = was.l.y; _tw.copy(_tl).applyMatrix4(v.armM); e.pos.x = _tw.x; e.pos.z = _tw.z; e.vel.x = e.vel.z = 0; }
      else { e.onTop = null; return false; }
    }
    if (top === null || _tl.y < top - TOP_STEP) { if (was) e.onTop = null; return false; }
    if (_tl.y > top + 0.05 && !was) return true; // (in the air over it)
    if (e.vel.y > 0 && _tl.y > top - 0.05) { e.onTop = null; return true; } // (jumping off it)
    _tl.y = top; _tw.copy(_tl).applyMatrix4(v.armM); e.pos.copy(_tw); e.vel.y = 0; e.onGround = true;
    e.onTop = { v, l: _tl.clone(), w: _tw.clone() };
    return true;
  }
  function blockBody(e) {
    if (!list.length || (e === P && cur)) { if (e.onTop) e.onTop = null; return; }
    for (const v of list) {
      if (v.pos.distanceTo(e.pos) > 12) continue;
      if (standOn(e, v)) continue;
      for (const [x, y, z, r] of spheres(v)) {
        if (e.pos.y > y + r || e.pos.y + e.h < y - r - 0.3) continue;
        let nx = e.pos.x - x, nz = e.pos.z - z; const d = Math.hypot(nx, nz), min = r + R; if (d >= min || d < 1e-4) continue;
        nx /= d; nz /= d; e.pos.x += nx * (min - d); e.pos.z += nz * (min - d);
        const vn = e.vel.x * nx + e.vel.z * nz; if (vn < 0) { e.vel.x -= nx * vn; e.vel.z -= nz * vn; }
        const sp = v.vel.x * -nx + v.vel.z * -nz; if (sp > 3) { e.vel.x += nx * sp; e.vel.z += nz * sp; e.vel.y = Math.max(e.vel.y, sp * 0.4); }
      }
    }
  }

  // ---------------------------------------------------------------- tyre marks and burnouts
  // A wheel that skids leaves a black line on the ground (art.js's spray in black, as wide as the tyre: everyone sees it, like paint): every wheel braking hard
  // on S or sliding sideways, the back ones on the handbrake (they lock). A burnout (drive) lays a fat streak under the back tyre(s), and the next few metres
  // after its launch keep laying one. Only the machine that runs the vehicle draws them; its smoke and spinning wheels everyone works out (burnOf)
  const LAUNCH_V = 7, LAUNCH_VY = 10, BURN_V = 2.5, BURN_SPIN = 32, BURN_TRAIL = 3.5, LAUNCH_T = 0.6, SKID_V = 2.5, SLIDE_V = 3.5, BURN_FAT = 1.5;
  const BURN_TURN = 0.45; // how fast a burnout turns at full steer, radians a second: slow, a full circle in about 14 s (1.8 until 2026-11-22)
  const wheelSpots = v => { const L = v.p.wheelbase / 2, T = v.p.track / 2; return v.kind === 'motorcycle' ? [[0, L], [0, -L]] : [[T, L], [-T, L], [T, -L], [-T, -L]]; }; // front first, as the wheels are built
  const rearFrom = v => (v.kind === 'motorcycle' ? 1 : 2);
  const tyreHalf = v => (v.kind === 'motorcycle' ? 0.065 : Math.max(0.1, v.p.wheelR * 0.28)); // half the tyre's width
  const burnOf = v => (simulated(v) ? !!v.burning : !!v.netBurn);
  const _cp = new V3();
  function contact(v, lx, lz) { // the ground under a wheel ([lx, lz] across and along the vehicle)
    const x = v.pos.x + _r.x * lx + _f.x * lz, z = v.pos.z + _r.z * lx + _f.z * lz, g = groundAt(x, z, v.pos.y + 1);
    return g === null ? null : _cp.set(x, g, z);
  }
  function tyreMarks(v) {
    const k = v.skidIn; if (!k) return;
    axes(v); const r0 = rearFrom(v), half = tyreHalf(v), any = v.onGround && !v.dead;
    wheelSpots(v).forEach(([lx, lz], i) => {
      const rear = i >= r0, key = v.i + ':' + i, fat = rear && (v.burning || v.trail > 0);
      if (!any || !(k.brake || k.slide || (rear && k.hand) || fat)) { ART.skidEnd(key); return; }
      const p = contact(v, lx, lz); if (!p) { ART.skidEnd(key); return; }
      ART.skid(key, p, fat ? half * BURN_FAT : half, rear && v.burning ? _f : null);
    });
  }
  function burnSmoke(v) { // a few puffs off the back tyre(s), drifting back and up
    v.smokeT = 0.05; axes(v); const tex = GUN_FX.shotgun && GUN_FX.shotgun.smoke.tex; if (!tex) return;
    wheelSpots(v).forEach(([lx, lz], i) => {
      if (i < rearFrom(v)) return; const p = contact(v, lx, lz); if (!p) return;
      _puff(tex, p.clone().setY(p.y + 0.25), 0.5 + Math.random() * 0.5, 1.4 + Math.random() * 0.8, { color: 0xdedad2, grow: 2.4, rise: 0.8, opacity: 0.5, spin: 1, vel: new V3(-_f.x * 1.8 + (Math.random() - 0.5), 0.5, -_f.z * 1.8 + (Math.random() - 0.5)) });
    });
  }

  // ---------------------------------------------------------------- drawing
  // The body's world matrix (and its inverse) for this frame, worked out straight away rather than at the next render: shots
  // and sight lines test against it
  function bodyMatrix(v) {
    v.armM = v.armM || new THREE.Matrix4(); v.armInv = v.armInv || new THREE.Matrix4();
    v.g.updateMatrix(); v.body.updateMatrix(); v.armM.multiplyMatrices(v.g.matrix, v.body.matrix); v.armInv.copy(v.armM).invert();
  }
  // Wheelies (2026-12-06): a motorcycle pulling away hard lifts its front wheel, the whole machine tipping back about where its back wheel meets the ground, more
  // the harder it pulls (its own acceleration, so everyone sees it the same): a little (WHEELIE.small), or out of a burnout up to WHEELIE.max; it comes down as the pull eases off or it gets up to speed
  const WHEELIE = { a0: 3, a1: 5.5, vMin: 0.3, vMax: 13, max: Math.PI / 4, small: 15 * Math.PI / 180, burn: 0.25, big: 2.5, hold: 0.75, smooth: 6, up: 5, down: 5 };
  const _wl0 = new V3(), _wl1 = new V3();
  function wheelie(v, dt) {
    const W = WHEELIE, sp = v.speed || 0, a = dt > 0 && v.wlSp !== undefined ? (sp - v.wlSp) / dt : 0; v.wlSp = sp;
    // Only a launch out of a burnout (held W.burn s or more) lifts it all the way, for the next W.big s; pulling away otherwise just lightens the front (W.small)
    if (burnOf(v)) { v.wlBurn = (v.wlBurn || 0) + dt; v.wlBig = v.wlBurn >= W.burn ? W.big : 0; } else { v.wlBurn = 0; if (v.wlBig > 0) v.wlBig -= dt; }
    if (Math.abs(a) < 60) v.wlA = (v.wlA || 0) + (a - (v.wlA || 0)) * Math.min(1, dt * W.smooth); // (not a jump in speed, as when it's put back on its wheels)
    let want = !v.dead && v.onGround && sp > W.vMin && sp < W.vMax ? (v.wlBig > 0 ? W.max : W.small) * Math.max(0, Math.min(1, (v.wlA - W.a0) / (W.a1 - W.a0))) : 0;
    // Out of a burnout the big wheelie stays up at its height for W.hold s after the pull that raised it fades (it came down after about half a second, 2026-12-07)
    if (v.wlBig > 0 && want > W.max / 2) { v.wlHold = W.hold; v.wlPeak = Math.max(v.wlPeak || 0, want); } else if (v.wlHold > 0) v.wlHold -= dt;
    if (v.wlHold > 0 && !v.dead && sp > W.vMin) want = Math.max(want, v.wlPeak); else { v.wlHold = 0; v.wlPeak = 0; } // (over a bump too: it stays up)
    v.wl = (v.wl || 0) + (want - (v.wl || 0)) * Math.min(1, dt * (want > (v.wl || 0) ? W.up : W.down));
    if (v.wl < 1e-3) return;
    const L = v.p.wheelbase / 2;
    v.g.updateMatrix(); _wl0.set(0, 0, -L).applyMatrix4(v.g.matrix);
    v.g.rotation.x -= v.wl; v.g.updateMatrix(); _wl1.set(0, 0, -L).applyMatrix4(v.g.matrix);
    v.g.position.add(_wl0.sub(_wl1));
  }
  function pose(v, dt) {
    v.g.position.copy(v.pos); v.g.rotation.set(-v.pitch, v.yaw, v.roll, 'YXZ');
    if (v.kind === 'motorcycle') wheelie(v, dt);
    const s = v.susp, sg = v.sag; v.body.position.y = s.h - (sg ? sg.y : 0); v.body.rotation.set(-s.p + (sg ? sg.p : 0), 0, s.r + (sg ? sg.r : 0)); // (sg: a wrecked jeep down on the corners that lost their wheels)
    const burn = burnOf(v), r0 = rearFrom(v);
    v.spin += (v.speed || 0) / v.p.wheelR * dt; v.spinR = (v.spinR === undefined ? v.spin : v.spinR) + (burn ? BURN_SPIN : v.speed || 0) / v.p.wheelR * dt;
    const sv = v.steerVis === undefined ? v.steer : v.steerVis;
    v.wheels.forEach((w, i) => { w.spin.rotation.x = i >= r0 ? v.spinR : v.spin; if (i < v.steerN) w.piv.rotation.y = -sv; });
    if (burn && !v.dead && (v.smokeT = (v.smokeT || 0) - dt) <= 0) burnSmoke(v);
    if (v.fork) v.fork.rotation.y = -sv;
    if (v.steerWheel) v.steerWheel.rotation.z = sv * 9;
  }
  // The jeep's whip antenna (2026-12-05): its tip is a spring, pushed by how its foot accelerates (driving, braking, turning, the body pitching and rolling on the
  // suspension), seen from the body; it lags, overshoots and wobbles back. The rod bends along its length (most near the tip), a cantilever's curve
  const ANT = { hz: 1.7, damp: 0.09, push: 0.055, max: 0.62 }; // push: metres of tip lean per m/s² (times the spring's stiffness); max: the most the tip leans
  const _am = new THREE.Matrix3(), _aw = new V3(), _av = new V3();
  function antennaTick(v, dt) {
    const A = v.ant; if (!A || !(dt > 0) || !v.armM) return;
    const foot = _aw.set(A.x, A.y, A.z).applyMatrix4(v.armM);
    if (!A.pp) { A.pp = foot.clone(); A.pv.set(0, 0, 0); return; }
    _av.copy(foot).sub(A.pp).divideScalar(dt); A.pp.copy(foot);
    const acc = A.pv.sub(_av).negate().divideScalar(dt).clone(); A.pv.copy(_av); // (A.pv: the foot's velocity last frame)
    if (acc.length() > 80) acc.setLength(80); // (a jump in where it's drawn, as when it's put back on its wheels)
    acc.applyMatrix3(_am.setFromMatrix4(v.armInv)); // into the body's frame
    const w = 2 * Math.PI * ANT.hz, k = w * w, c = 2 * ANT.damp * w, n = Math.ceil(dt / 0.008), h = dt / n;
    for (let i = 0; i < n; i++) {
      A.vx += (-k * A.dx - c * A.vx - k * ANT.push * acc.x) * h; A.vz += (-k * A.dz - c * A.vz - k * ANT.push * acc.z) * h;
      A.dx += A.vx * h; A.dz += A.vz * h;
    }
    const d = Math.hypot(A.dx, A.dz); if (d > ANT.max) { A.dx *= ANT.max / d; A.dz *= ANT.max / d; A.vx *= 0.5; A.vz *= 0.5; }
    const pos = A.mesh.geometry.attributes.position, r = A.rest, dd = (A.dx * A.dx + A.dz * A.dz) / A.len;
    for (let i = 0; i < pos.count; i++) {
      const t = r[i * 3 + 1] / A.len, f = t * t * (3 - t) / 2;
      pos.setXYZ(i, r[i * 3] + A.dx * f, r[i * 3 + 1] - 0.5 * dd * f, r[i * 3 + 2] + A.dz * f);
    }
    pos.needsUpdate = true;
  }
  // Someone else's vehicle: glide toward the latest reported state (extrapolated a little by its speed)
  function follow(v, dt) {
    const n = v.net; if (!n) return;
    const age = Math.min(0.25, (performance.now() - n.t) / 1000), k = Math.min(1, dt * 12);
    v.pos.lerp(_c.set(n.x + n.vx * age, n.y + n.vy * age, n.z + n.vz * age), k);
    v.vel.set(n.vx, n.vy, n.vz);
    v.yaw += ((n.yaw - v.yaw + Math.PI * 3) % (Math.PI * 2) - Math.PI) * k;
    v.pitch += (n.pitch - v.pitch) * k; v.roll += (n.roll - v.roll) * k; v.lean = v.roll; v.steer += (n.steer - v.steer) * k; v.steerVis = v.steer;
    const [fx, fz] = fwdOfYaw(v.yaw); v.speed = v.vel.x * fx + v.vel.z * fz;
  }

  // ---------------------------------------------------------------- sound: an engine note that climbs through the gears, and tyre squeal
  const S = { on: false };
  function soundStart(v) {
    initAudio(); if (!AC) return;
    soundStop();
    const o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), gn = AC.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 700; gn.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(gn); gn.connect(master); o.start(); o2.start();
    const n = AC.createBufferSource(), nf = AC.createBiquadFilter(), ng = AC.createGain();
    n.buffer = noiseBuf; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 1900; nf.Q.value = 4; ng.gain.value = 0;
    n.connect(nf); nf.connect(ng); ng.connect(master); n.start();
    Object.assign(S, { on: true, o, o2, gn, n, ng, v });
  }
  function soundStop() { if (!S.on) return; try { S.o.stop(); S.o2.stop(); S.n.stop(); } catch (e) {} S.on = false; }
  function soundTick() {
    if (!S.on || !AC) return; const v = S.v, t = AC.currentTime;
    if (!isFinite(v.speed) || !isFinite(v.slip)) return;
    const base = v.kind === 'motorcycle' ? [70, 150, 14] : v.p.mass > 2500 ? [38, 60, 9] : [55, 95, 12];
    const sp = Math.abs(v.speed), gear = Math.min(5, Math.floor(sp / base[2])), frac = (sp - gear * base[2]) / base[2];
    const gas = v === cur && keys.KeyW; // (a passenger hears the engine, but it's not their foot on the pedal)
    const fr = base[0] + (gear ? 0.35 : 0) * base[1] + frac * base[1] * 0.65 + (gas ? 6 : 0);
    S.o.frequency.setTargetAtTime(fr, t, 0.05); S.o2.frequency.setTargetAtTime(fr * 0.5, t, 0.05);
    S.gn.gain.setTargetAtTime(0.055 + (gas ? 0.03 : 0), t, 0.08);
    S.ng.gain.setTargetAtTime(v.onGround ? Math.min(0.12, Math.max(0, (v.slip - 3) / 40)) : 0, t, 0.05);
  }
  // Everyone else's (2026-12-07: only the one you're in made a sound, so bots' and other players' vehicles drove by silent): the same note, for the
  // OTHERS.n nearest vehicles someone's driving within OTHERS.range, quieter with distance and panned to the side it's on. A fixed few voices, handed
  // to whichever vehicles are nearest each frame
  const OTHERS = { n: 3, range: 70, gain: 0.07 }, others = [], _sr = new V3();
  function othersTick(dt) {
    if (!AC || AC.state !== 'running') return;
    if (!others.length) for (let k = 0; k < OTHERS.n; k++) {
      const o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), gn = AC.createGain(), n = AC.createBufferSource(), nf = AC.createBiquadFilter(), ng = AC.createGain();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 700; gn.gain.value = 0;
      n.buffer = noiseBuf; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 1900; nf.Q.value = 4; ng.gain.value = 0;
      const pn = AC.createStereoPanner ? AC.createStereoPanner() : null, out = pn || master; if (pn) pn.connect(master);
      o.connect(f); o2.connect(f); f.connect(gn); gn.connect(out); n.connect(nf); nf.connect(ng); ng.connect(out); o.start(); o2.start(); n.start();
      others.push({ o, o2, gn, ng, pn, v: null });
    }
    const mine = cur || ride, t = AC.currentTime;
    const near = list.filter(v => v !== mine && !v.dead && (v.owner || v.botDrv) && v.pos.distanceTo(camera.position) < OTHERS.range)
      .sort((a, b) => a.pos.distanceToSquared(camera.position) - b.pos.distanceToSquared(camera.position)).slice(0, OTHERS.n);
    for (const V of others) if (V.v && !near.includes(V.v)) V.v = null; // (a voice keeps its vehicle while it's still among the nearest)
    for (const v of near) if (!others.some(V => V.v === v)) { const V = others.find(W => !W.v); if (V) V.v = v; }
    _sr.set(1, 0, 0).applyQuaternion(camera.quaternion);
    for (const V of others) {
      const v = V.v;
      if (!v || !isFinite(v.speed)) { V.gn.gain.setTargetAtTime(0, t, 0.1); V.ng.gain.setTargetAtTime(0, t, 0.1); continue; }
      const base = v.kind === 'motorcycle' ? [70, 150, 14] : v.p.mass > 2500 ? [38, 60, 9] : [55, 95, 12];
      const sp = Math.abs(v.speed), gear = Math.min(5, Math.floor(sp / base[2])), frac = (sp - gear * base[2]) / base[2];
      const acc = dt > 0 && v.sndSp !== undefined ? (sp - v.sndSp) / dt : 0; v.sndSp = sp; v.sndGas = (v.sndGas || 0) + ((acc > 1 ? 1 : 0) - (v.sndGas || 0)) * Math.min(1, dt * 6); // (on the gas: speeding up)
      const fr = base[0] + (gear ? 0.35 : 0) * base[1] + frac * base[1] * 0.65 + v.sndGas * 6, k = vol(v.pos, OTHERS.range) * OTHERS.gain / 0.055;
      V.o.frequency.setTargetAtTime(fr, t, 0.05); V.o2.frequency.setTargetAtTime(fr * 0.5, t, 0.05);
      V.gn.gain.setTargetAtTime((0.055 + v.sndGas * 0.03) * k, t, 0.08);
      V.ng.gain.setTargetAtTime(v.onGround !== false ? Math.min(0.12, Math.max(0, ((v.slip || 0) - 3) / 40)) * k : 0, t, 0.05);
      if (V.pn) { const d = _c.copy(v.pos).sub(camera.position), l = d.length() || 1; V.pn.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, d.dot(_sr) / l)), t, 0.05); }
    }
  }
  function thud(v, hit) { if (AC && hit > 4) sBoom(vol(v.pos, 60) * Math.min(0.5, hit / 40)); }

  // ---------------------------------------------------------------- getting in and out
  function nearest() { // within reach of any part of the body, and not someone else's
    let best = null, bd = 1.6;
    for (const v of list) {
      if (Math.abs(v.pos.y - P.pos.y) > 3 || v.pos.distanceTo(P.pos) > 14) continue;
      for (const [x, , z, r] of spheres(v)) { const d = Math.hypot(x - P.pos.x, z - P.pos.z) - r; if (d < bd) { bd = d; best = v; } }
    }
    return best;
  }
  // Where you're standing picks the seat: the left side is the driver's, the right side rides along, the back climbs in. A motorcycle has one button from any side: the
  // front seat if nobody's riding it, the back once someone is (until 2026-11-21 coming up behind it always took the back seat)
  function zoneOf(v) {
    if (v.seats.length < 2) return 'driver';
    if (v.kind === 'motorcycle') return v.owner && v.owner !== me() ? 'passenger' : 'driver';
    axes(v); const dx = P.pos.x - v.pos.x, dz = P.pos.z - v.pos.z, lz = dx * _f.x + dz * _f.z, lx = dx * _r.x + dz * _r.z;
    if (v.seats.length > 2 && lz < midOf(v) - lenOf(v) / 2 + 1.0) return 'rear';
    return lx > 0.2 ? 'passenger' : 'driver';
  }
  // The back fills from the tailgate in: the first one aboard sits at the open end, where they can see out and shoot
  const freeRear = v => { let best = -1; for (let k = 2; k < v.seats.length; k++) if (!v.occ[k] && !v.seats[k].blocked && (best < 0 || v.seats[k].p.z < v.seats[best].p.z)) best = k; return best; };
  // What pressing E here would do: [text, action or null]
  function offer(v) {
    const n = v.name.toLowerCase();
    if (v.dead) return [`The ${n} is wrecked`, null];
    const z = zoneOf(v);
    if (z === 'rear') { const k = freeRear(v); return k > 0 ? [`E  Climb in the back of the ${n}`, () => rideAlong(v, k)] : [`The back of the ${n} is full`, null]; }
    if (z === 'passenger') return !v.occ[1] ? [`E  ${v.kind === 'motorcycle' ? 'Ride on the back of' : 'Ride along in'} the ${n}`, () => rideAlong(v, 1)] : [`The passenger seat is taken`, null];
    if (v.owner && v.owner !== me()) return v.seats.length > 1 ? [`Someone is driving: go round to the other side to ride along`, null] : [`Someone is riding the ${n}`, null];
    if (v.kind === 'motorcycle' && !v.owner && !v.occ[1]) return [`E  Ride the ${n}   (hold E: on the back, a bot drives)`, () => enter(v)];
    return [`E  ${v.kind === 'motorcycle' ? 'Ride' : 'Drive'} the ${n}`, () => enter(v)];
  }
  function use(v) { const [text, act] = offer(v); if (act) act(); else note(text, 1.5); }
  function rideAlong(v, k) {
    v.boardAt = P.pos.clone(); ride = v; rideSeat = k; v.occ[k] = me(); view = 'seat'; camYaw = 0; camPitch = 0; // in the fort you ride in your seat, ready to shoot
    camPos.copy(camera.position); camLook.copy(v.pos);
    if (NET.role === 'guest' && NET.conn && NET.conn.open) NET.conn.send({ t: 'vride', i: v.i, s: k });
    note(`${k > 1 ? 'In the back of' : 'Riding along in'} the ${v.name.toLowerCase()}. ${TOUCH ? 'Exit gets out' : 'V changes view, E gets out'}`, 3);
  }
  // Out beside your seat: the driver on the left, the front passenger on the right, the back over the tailgate
  function spotFor(v, k) {
    axes(v);
    const side = (v.kind === 'motorcycle' ? 0.4 : v.model ? v.model.half : v.p.track / 2) + 0.7, back = lenOf(v) / 2 - midOf(v) + 0.8;
    const fwd = lenOf(v) / 2 + midOf(v) + 0.8;
    const first = k > 1 ? [[0, -back], [-side, -back + 1], [side, -back + 1]] : k === 1 ? [[side, 0], [-side, 0]] : [[-side, 0], [side, 0]];
    const tries = [...first, [-side, -back + 1], [side, -back + 1], [0, -back], [0, fwd], [-side, fwd - 1], [side, fwd - 1]];
    // (only ground at about the vehicle's own level, with nothing between the seat and it: in a corner, the ground found past a wall was the cellar under
    // the courtyard, or nothing at all, and you were put out under the map, 2026-12-06)
    const ok = (x, g, z, sight = true) => {
      if (g === null || Math.abs(g - v.pos.y) > 1.6 || meshBlocked(x, g + 0.05, z, STAND_H)) return false;
      if (!sight || typeof tgRay !== 'function') return true;
      return [1.1, 1.6].some(h => { // (at the waist or the head: one may start inside a low step the vehicle's up against)
        const ox = v.pos.x, oy = v.pos.y + h, oz = v.pos.z, dx = x - ox, dy = g + h - oy, dz = z - oz, d = Math.hypot(dx, dy, dz);
        return d < 0.01 || tgRay(ox, oy, oz, dx / d, dy / d, dz / d, d) >= d - 0.05;
      });
    };
    for (const [sr, sf] of tries) { // sr: toward the driver's right, sf: forward
      const x = v.pos.x + _r.x * sr + _f.x * sf, z = v.pos.z + _r.z * sr + _f.z * sf, g = groundAt(x, z, v.pos.y + 2);
      if (ok(x, g, z)) return new V3(x, g, z);
    }
    for (let r = side + 0.3; r <= side + 3; r += 0.5) for (let i = 0; i < 16; i++) { // further out, all the way round
      const a = v.yaw + i * Math.PI / 8, x = v.pos.x + Math.sin(a) * r, z = v.pos.z + Math.cos(a) * r, g = groundAt(x, z, v.pos.y + 2);
      if (ok(x, g, z)) return new V3(x, g, z);
    }
    const e = v.boardAt; if (e && Math.hypot(e.x - v.pos.x, e.z - v.pos.z) > side - 0.3 && ok(e.x, groundAt(e.x, e.z, e.y + 0.5), e.z)) return e.clone(); // where you got on (if it's not where the vehicle is now)
    for (let r = side; r <= side + 3; r += 0.5) for (let i = 0; i < 16; i++) { // the nearest open ground at its level, seen from the seat or not
      const a = v.yaw + i * Math.PI / 8, x = v.pos.x + Math.sin(a) * r, z = v.pos.z + Math.cos(a) * r, g = groundAt(x, z, v.pos.y + 2);
      if (ok(x, g, z, false)) return new V3(x, g, z);
    }
    return new V3(v.pos.x, v.pos.y + (v.kind === 'motorcycle' ? 1.2 : 2.3), v.pos.z); // nowhere at all: up on top (a jeep's roof holds you: standOn)
  }
  function unride(force) {
    const v = ride; if (!v) return false;
    if (Math.hypot(v.vel.x, v.vel.z) > 9 && !force) { // a bot at the wheel pulls over to let you out (you get out once it's slowed down: update)
      if (v.owner && !human(v.owner)) { pullOver(v); wantOut = true; note('The driver is pulling over', 1.5); } else note('Wait till it slows down to get out', 1.5);
      return false;
    }
    wantOut = false;
    const spot = spotFor(v, rideSeat);
    P.pos.copy(spot); P.vel.set(0, 0, 0); P.yaw = Math.atan2(-_f.x, -_f.z); P.pitch = -0.1; P.viewY = spot.y + 1.6;
    if (v.occ[rideSeat] === me()) v.occ[rideSeat] = null;
    if (NET.role === 'guest' && NET.conn && NET.conn.open) NET.conn.send({ t: 'vunride', i: v.i, s: rideSeat });
    ride = null;
    return true;
  }
  function enter(v) {
    if (v.owner && v.owner !== me()) { note(`Someone is already in the ${v.name.toLowerCase()}`, 1.5); return; }
    // everything starts in the chase view, behind it (a motorcycle started in the rider's own eyes from 2026-11-21 to 2026-12-06; V still goes there)
    v.boardAt = P.pos.clone(); v.owner = me(); v.net = null; cur = v; view = 'chase'; camYaw = 0; camPitch = view === 'chase' ? CAM_PITCH : seatPitch();
    camPos.copy(camera.position); camLook.copy(v.pos);
    if (!v.lightsSet && nightOn()) v.lightsOn = true; // headlights on by themselves at dusk and night, the first time (after that they're as someone left them)
    if (NET.role === 'guest' && NET.conn && NET.conn.open) NET.conn.send({ t: 'vreq', i: v.i });
    note(TOUCH ? `${v.name}: left stick up to drive, down to brake and reverse, sideways to steer. Brake is the handbrake, Exit gets out` : `${v.name}: W/S drive, A/D steer, Space handbrake, R puts you back on your wheels. L headlights, V changes view, E gets out`, 4);
  }
  function leave(force) {
    const v = cur; if (!v) return false;
    if (Math.hypot(v.vel.x, v.vel.z) > 9 && !force && v.onGround) { note('Slow down to get out', 1.5); return false; }
    const spot = spotFor(v, 0);
    P.pos.copy(spot); P.vel.set(v.vel.x * 0.5, 0, v.vel.z * 0.5);
    P.yaw = Math.atan2(-_f.x, -_f.z); P.pitch = -0.1; P.viewY = spot.y + 1.6;
    cur = null; v.owner = null; setTune(false); soundStop();
    if (NET.role === 'guest' && NET.conn && NET.conn.open) NET.conn.send({ t: 'vfree', i: v.i, s: [...stateOf(v), v.brakeOn ? 1 : 0, 0, v.lightsOn ? 1 : 0] }); // (its headlights stay as you left them)
    return true;
  }



  // ---------------------------------------------------------------- HUD and the tuning panel
  const css = document.createElement('style');
  css.textContent = `
  #vhud{position:fixed;right:18px;bottom:18px;z-index:6;color:#eef3ea;font:600 15px/1.35 system-ui,sans-serif;text-align:right;text-shadow:0 1px 4px #000;pointer-events:none;display:none}
  #vhud b{font-size:30px}
  #vprompt{position:fixed;left:50%;top:62%;transform:translateX(-50%);z-index:6;color:#fff;font:600 16px system-ui,sans-serif;text-shadow:0 1px 5px #000;pointer-events:none;display:none}
  #vtune{position:fixed;top:0;right:0;bottom:0;width:min(360px,100vw);z-index:40;background:rgba(18,22,27,.94);color:#e8ece6;font:14px/1.35 system-ui,sans-serif;overflow-y:auto;padding:16px 16px 24px;box-sizing:border-box;display:none;border-left:1px solid #2f3742}
  #vtune h2{margin:0 0 2px;font-size:20px}#vtune .sub{color:#9aa5b1;margin:0 0 10px;font-size:13px}
  #vtune h3{margin:16px 0 6px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#f0874d}
  #vtune .row{display:grid;grid-template-columns:1fr auto;gap:2px 8px;margin:7px 0}
  #vtune .row label{font-size:13px}#vtune .row output{font:600 13px ui-monospace,Menlo,monospace;color:#fff}
  #vtune input[type=range]{grid-column:1/-1;width:100%;accent-color:#f0874d}
  #vtune .help{grid-column:1/-1;color:#8b96a2;font-size:12px}
  #vtune .btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:16px}
  #vtune button{flex:1 1 auto;padding:8px 10px;border-radius:4px;border:1px solid #3a4450;background:#232a33;color:#e8ece6;font:600 13px system-ui,sans-serif;cursor:pointer}
  #vtune button.go{background:#f0874d;color:#1a1208;border-color:#f0874d}
  #vtune .info{color:#9aa5b1;font-size:12px;margin-top:10px}
  #vhud .vhp{display:block;width:120px;height:6px;margin:5px 0 2px auto;background:rgba(0,0,0,.45);border-radius:3px;overflow:hidden}
  #vhud .vhp i{display:block;height:100%}`;
  document.head.append(css);
  const hud = document.createElement('div'); hud.id = 'vhud';
  const prompt = document.createElement('div'); prompt.id = 'vprompt';
  const panel = document.createElement('div'); panel.id = 'vtune';
  document.body.append(hud, prompt, panel);
  const fmt = (n, step) => (step >= 1 ? Math.round(n) : step >= 0.1 ? n.toFixed(1) : n.toFixed(2));
  function buildPanel() {
    const v = cur; if (!v) return;
    let html = `<h2>Tune: ${v.name}</h2><p class="sub">Changes take effect as you drag. Only this ${v.name.toLowerCase()} changes, for everyone in the game.</p>`;
    let sec = '';
    for (const [k, label, min, max, step, unit, kinds, section] of TUNE) {
      if (kinds !== 'all' && kinds !== v.kind) continue;
      if (section !== sec) { html += `<h3>${section}</h3>`; sec = section; }
      html += `<div class="row"><label for="vt-${k}">${label}</label><output id="vo-${k}">${shown(v.p[k], step, unit)}</output>
        <input type="range" id="vt-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v.p[k]}">${HELP[k] ? `<div class="help">${HELP[k]}</div>` : ''}</div>`;
      if (k === 'downforce') html += `<div class="help" id="vturn" style="color:#cfd6dd"></div>`;
    }
    html += `<div class="btns"><button type="button" class="go" id="vt-go">Drive (Tab)</button><button type="button" id="vt-reset">Reset to ${v.name} defaults</button>
      <button type="button" id="vt-all">Use these on every ${v.name.toLowerCase()}</button><button type="button" id="vt-copy">Copy settings</button></div>
      <p class="info">Copy settings puts the numbers on your clipboard, to paste to Claude or a friend.</p>`;
    panel.innerHTML = html; turnInfo();
    panel.querySelectorAll('input[type=range]').forEach(el => el.oninput = () => {
      const k = el.dataset.k, row = TUNE.find(t => t[0] === k); cur.p[k] = +el.value; if (k === 'hp' && !cur.dead) cur.hp = cur.p.hp; // (a new health is a full tank)
      panel.querySelector('#vo-' + k).textContent = shown(cur.p[k], row[4], row[5]);
      if (['steer', 'wheelbase', 'maxLat', 'downforce', 'top'].includes(k)) turnInfo();
      paramsChanged(cur, ['wheelbase', 'track', 'wheelR'].includes(k));
    });
    panel.querySelector('#vt-go').onclick = () => setTune(false, true);
    panel.querySelector('#vt-reset').onclick = () => { cur.p = defaults(cur.key); paramsChanged(cur, true); buildPanel(); };
    panel.querySelector('#vt-all').onclick = () => { for (const o of list) if (o !== cur && o.kind === cur.kind) { o.p = Object.assign({}, cur.p); paramsChanged(o, true); } note(`Every ${cur.name.toLowerCase()} now uses these settings`, 2); };
    panel.querySelector('#vt-copy').onclick = e => { const txt = JSON.stringify({ vehicle: cur.name, ...cur.p }); navigator.clipboard.writeText(txt).then(() => { e.target.textContent = 'Copied'; }).catch(() => prompt2(txt)); };
  }
  function prompt2(txt) { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'width:100%;height:90px;margin-top:8px'; panel.append(ta); ta.select(); }
  // What the steering and grip add up to: the tightest turn, and the speed where grip (not the steering) becomes the limit
  // Speeds are tuned in km/h (the stored numbers, and Copy settings, stay so) but shown in miles per hour
  const MPH = 0.621371, shown = (val, step, unit) => unit === 'km/h' ? `${Math.round(val * MPH)} mph` : `${fmt(val, step)} ${unit}`;
  function turnInfo() {
    const el = panel.querySelector('#vturn'); if (!el || !cur) return;
    const p = cur.p, tan = Math.tan(p.steer * Math.PI / 180), full = Math.sqrt(p.maxLat * 9.8 * p.wheelbase / tan) * 3.6;
    const turn = R => Math.sqrt((p.maxLat * 9.8) * R) * 3.6;
    el.textContent = `Tightest turn: ${(p.wheelbase / tan).toFixed(1)} m radius. Full lock works up to about ${Math.round(full * MPH)} mph; faster than that, grip decides how hard you turn. These turns can be taken flat out at about ${Math.round(Math.min(p.top, turn(45)) * MPH)} mph${p.downforce ? ' (more with downforce)' : ''}.`;
  }
  function paramsChanged(v, shape) {
    if (shape) { clearTimeout(v.rebuildT); v.rebuildT = setTimeout(() => rebuild(v), 120); }
    clearTimeout(v.sendT); v.sendT = setTimeout(() => sendParams(v), 250);
  }
  // Tab in a vehicle opens the panel (the mouse is freed to use it); Tab again, or Drive, goes back to driving
  function setTune(on, relock) {
    if (on === tuneOpen) return;
    tuneOpen = on; panel.style.display = on ? 'block' : 'none';
    if (on) { buildPanel(); if (document.pointerLockElement) document.exitPointerLock(); }
    else if (relock && !matchOver) renderer.domElement.requestPointerLock();
  }
  addEventListener('keydown', e => { if (tuneOpen && e.code === 'Escape') { setTune(false); setPlaying(false); } });
  // The page is only touched when something on it changes (it was rewritten every frame)
  const shownAs = new WeakMap();
  function setShown(el, key, val, apply) { const m = shownAs.get(el) || {}; if (m[key] === val) return; m[key] = val; shownAs.set(el, m); apply(val); }
  const hpBar = v => { const k = 1 - hurt(v), c = k > 0.5 ? '#8fd16a' : k > 0.25 ? '#f0c040' : '#f05a3c'; return `<span class="vhp"><i style="width:${Math.round(k * 100)}%;background:${c}"></i></span>`; };
  function hudTick() {
    const on = list.length > 0 && (locked || tuneOpen);
    let html = null;
    if (cur && on) {
      const v = cur, mph = Math.round(Math.abs(v.speed) * 2.23694);
      html = `<b>${mph} mph</b><br>${v.name}${v.speed < -0.5 ? ' · reverse' : ''}${hpBar(v)}${TOUCH ? '' : '<br><small>Tab tune · R back on your wheels · V view · E out</small>'}`;
    } else if (ride && on) {
      const v = ride, mph = Math.round(Math.abs(v.speed) * 2.23694), d = ents.find(e => e.id === v.owner && e !== P);
      html = `<b>${mph} mph</b><br>${rideSeat > 1 ? 'In the back of' : 'Riding along in'} the ${v.name.toLowerCase()}${d ? ` with ${esc(d.name)}` : ''}${hpBar(v)}${TOUCH ? '' : '<br><small>V view · E out</small>'}`;
    }
    if (html !== null) setShown(hud, 'html', html, h => { hud.innerHTML = h; });
    setShown(hud, 'display', html !== null ? 'block' : 'none', d => { hud.style.display = d; });
    const nv = on && !cur && !ride && P.alive ? nearest() : null;
    setShown(prompt, 'display', nv ? 'block' : 'none', d => { prompt.style.display = d; });
    if (nv) setShown(prompt, 'text', offer(nv)[0], t => { prompt.textContent = t; });
  }

  // ---------------------------------------------------------------- networking
  const r3 = n => Math.round(n * 1000) / 1000;
  const stateOf = v => [v.i, r3(v.pos.x), r3(v.pos.y), r3(v.pos.z), r3(v.yaw), r3(v.pitch), r3(v.roll), r3(v.vel.x), r3(v.vel.y), r3(v.vel.z), r3(v.steerVis === undefined ? v.steer : v.steerVis)];
  function setNet(v, s) {
    const [, x, y, z, yaw, pitch, roll, vx, vy, vz, steer] = s.map(Number);
    if (![x, y, z, yaw].every(Number.isFinite)) return;
    if (s.length > 11) v.netBrake = s[11] === 1; // (a driver's own state message: its brake lights, and whether it's doing a burnout)
    if (s.length > 12) v.netBurn = s[12] === 1;
    if (s.length > 13) { v.lightsOn = s[13] === 1; v.lightsSet = true; } // its headlights
    v.net = { x, y, z, yaw, pitch: pitch || 0, roll: roll || 0, vx: vx || 0, vy: vy || 0, vz: vz || 0, steer: steer || 0, t: performance.now() };
  }
  function applyParams(v, p) {
    if (!v || !p || typeof p !== 'object') return;
    let shape = false;
    for (const [k, , min, max] of TUNE) if (Number.isFinite(+p[k])) { const n = Math.max(min, Math.min(max, +p[k])); if (['wheelbase', 'track', 'wheelR'].includes(k) && n !== v.p[k]) shape = true; if (k === 'hp' && n !== v.p[k] && !v.dead) v.hp = n; v.p[k] = n; }
    if (shape) rebuild(v);
  }
  function sendParams(v) {
    const m = { t: 'vp', i: v.i, p: v.p };
    if (NET.role === 'guest') { if (NET.conn && NET.conn.open) NET.conn.send(m); } else broadcast(m);
  }

  // ---------------------------------------------------------------- bots at the wheel
  // A person riding on their own in the jeep (any seat but the driver's) draws a bot over to drive (index.html's botDrive), which takes them round the ring road
  // round the hill in the middle of the island a few times, then up the road into the fort: an assault, where the bots get out and fight. A bot can also take an
  // empty vehicle it comes across (v.claim) and, once its side's bots nearby have climbed in, drive them straight up to the fort. The host runs it, as it runs its
  // bots (v.botDrv: the driver's state)
  // The ring road, a loop of [x, z] points about 2 m apart: road A from the junction below the fort down to clearing A, the dirt track under the mountains to
  // clearing B, road B back up toward the valley, and the valley floor (the level's botLink) back to the junction
  const RING = { step: 2, look: 6, lookK: 0.55, fast: 30, slow: 10, bendSlow: 0.4, gas: 2, steerK: 2.6, huntR: 32, huntLose: 45, huntCone: 1.3, huntFor: 8, huntRest: 3, near: 28, stuckT: 1.4, waitF: 2.5, backT: 1.6, ahead: 9, wide: 1.6 };
  let ringLv = null, ringPts = null;
  function ringRoad() {
    if (ringLv === LV) return ringPts; ringLv = LV; ringPts = null;
    if (!LV || !LV.tracks || !LV.tracks[0] || !LV.roads || !LV.roads.roads || !LV.roads.roads[1] || !LV.botLink) return null;
    const raw = [...LV.tracks[0], ...LV.roads.roads[1].map(p => [p[0], p[1]]).reverse(), ...LV.botLink].filter((p, k, a) => !k || Math.hypot(p[0] - a[k - 1][0], p[1] - a[k - 1][1]) > 0.5);
    const dense = typeof trackDense === 'function' ? trackDense([...raw, raw[0]]) : [...raw, raw[0]], out = [dense[0]];
    let run = 0;
    for (let k = 1; k < dense.length; k++) { run += Math.hypot(dense[k][0] - dense[k - 1][0], dense[k][1] - dense[k - 1][1]); if (run >= RING.step) { out.push(dense[k]); run = 0; } }
    if (Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < RING.step * 0.5) out.pop(); // (closed: the last point is the first)
    return (ringPts = out);
  }
  const aboard = (v, by) => { const id = by === P ? me() : by && by.id; return !!id && !!v && (v.owner === id || v.occ.includes(id)); };
  const human = id => { if (!id) return false; const e = ents.find(o => o.id === id); return !!e && !e.bot; };
  // A jeep (or a motorcycle: hold E to get on the back) with someone riding in it and nobody at the wheel (or a bot): it wants a bot to drive
  // (or one a bot has taken for an assault). Not again for the same people once a bot has dropped them at the fort (v.dropFor), till they get out and back in
  const crew = v => v.occ.filter((id, k) => k > 0 && human(id)).sort().join(',');
  function wantsDriver(v, b) {
    if (v.dead || !(v.key === 'jeep' || v.kind === 'motorcycle') || !ringRoad() || (v.owner && !(b && v.owner === b.id))) return false;
    if (b && v.claim === b.id) return true;
    const c = crew(v); if (!c) { v.dropFor = null; return false; }
    return c !== v.dropFor;
  }
  const dropOff = v => { v.dropFor = crew(v) || null; v.claim = null; };
  const canAssault = () => { const N = driveNet(); return !!N && N.lanes.some(l => l.name === 'fort'); };
  function botIn(v, b) { v.owner = b.id; v.net = null; v.botDrv = { i: -1, dir: 0, stuck: 0, back: 0, stop: 0, assault: v.claim === b.id }; if (!v.lightsSet && nightOn()) v.lightsOn = true; }
  function pullOver(v) {
    if (v.botDrv) v.botDrv.stop = 3;
    else if (NET.role === 'guest' && NET.conn && NET.conn.open) NET.conn.send({ t: 'vstop', i: v.i }); // (the host runs the bot)
  }
  function botOut(v, b) { if (v.owner === b.id) v.owner = null; v.botDrv = null; }
  const _bi = { thr: 0, steer: 0, hand: false, reset: false };
  // ---------------------------------------------------------------- where bots drive (2026-12-06)
  // A network of ways a vehicle can go, built once a level the first time a bot drives: the ring road and the main road from the junction up through the gate
  // into the fort's courtyard (lanes), and the bunker track if a vehicle fits along all of it (drivable). Nodes every DNET.step metres, joined where lanes meet
  const DNET = { step: 2, grade: 0.4, tilt: 0.36, halfW: 1.15, gateR: 12, gateV: 6 };
  let dnetLv = null, dnet = null;
  const resample = (pts, step) => { const out = [pts[0]]; let run = 0; for (let k = 1; k < pts.length; k++) { run += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (run >= step) { out.push(pts[k]); run = 0; } } if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]); return out; };
  const smooth = pts => resample(typeof trackDense === 'function' ? trackDense(pts) : pts, DNET.step);
  // Can a vehicle drive straight from a to b ([x, z]), starting on the ground at g0 (or the ground there)? Every metre: ground (no higher than a step up or down
  // from the last), a gentle enough slope along and across, above the water, and the way to the next metre clear at 0.7 and 1.5 m up, down the middle and either
  // side. The ground's height at b if so, null if not
  function drivable(a, b, g0) {
    const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d)), ux = dx / (d || 1), uz = dz / (d || 1), rx = uz, rz = -ux;
    let px = a[0], pz = a[1], pg = g0 !== undefined && g0 !== null ? g0 : groundAt(px, pz, 90); if (pg === null) return null;
    for (let k = 1; k <= n; k++) {
      const t = k / n, x = a[0] + dx * t, z = a[1] + dz * t, st = Math.hypot(x - px, z - pz), g = groundAt(x, z, pg + 2.5);
      if (g === null || Math.abs(g - pg) > DNET.grade * st + 0.15 || g < waterAt(x, z) + 0.3) return null;
      const gl = groundAt(x + rx * DNET.halfW, z + rz * DNET.halfW, g + 2), gr = groundAt(x - rx * DNET.halfW, z - rz * DNET.halfW, g + 2);
      if (gl === null || gr === null || Math.abs(gl - gr) > DNET.tilt * 2 * DNET.halfW) return null;
      for (const off of [-DNET.halfW, 0, DNET.halfW]) for (const h of [0.7, 1.5]) {
        const ox = px + rx * off, oz = pz + rz * off, oy = pg + h, ex = x + rx * off - ox, ey = g + h - oy, ez = z + rz * off - oz, len = Math.hypot(ex, ey, ez);
        if (tgRay(ox, oy, oz, ex / len, ey / len, ez / len, len) < len) return null;
      }
      px = x; pz = z; pg = g;
    }
    return pg;
  }
  function driveNet() {
    if (dnetLv === LV) return dnet; dnetLv = LV; dnet = null;
    const ring = ringRoad(); if (!ring || typeof tgRay !== 'function') return null;
    const t0 = performance.now(), nodes = [], lanes = [];
    const N = { nodes, lanes };
    N.addLane = (name, pts, opts = {}) => {
      const ids = pts.map(([x, z]) => { nodes.push({ x, z, nb: [], lane: name, cap: 99 }); return nodes.length - 1; });
      for (let k = 1; k < ids.length; k++) N.link(ids[k - 1], ids[k], opts.k || 1);
      if (opts.loop) N.link(ids[ids.length - 1], ids[0], 1);
      lanes.push({ name, ids, ...opts }); return ids;
    };
    N.link = (a, b, k) => { const c = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z) * k; nodes[a].nb.push([b, c]); nodes[b].nb.push([a, c]); };
    N.nearest = (x, z, not) => { let best = -1, bd = Infinity; nodes.forEach((n, i) => { if (not && not(n)) return; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = i; } }); return [best, Math.sqrt(bd)]; };
    N.addLane('ring', ring, { loop: true });
    // The main road up to the fort and in through the gate to the courtyard (LV.fortDrive, or the gate and the middle of the courtyard), and the branch to the bunker
    if (LV.botMain) {
      const g = LV.gate && LV.gate.at, end = LV.fortDrive || (g ? [[g[0], g[1] + 1], [g[0] + 0.2, g[1] - 4], [g[0] + 0.3, g[1] - 9]] : []);
      const ids = N.addLane('fort', smooth([...LV.botMain, ...end]));
      const [j, jd] = N.nearest(nodes[ids[0]].x, nodes[ids[0]].z, n => n.lane !== 'fort'); if (j >= 0 && jd < 8) N.link(ids[0], j, 1);
      if (g) for (const i of ids) if (Math.hypot(nodes[i].x - g[0], nodes[i].z - g[1]) < DNET.gateR) nodes[i].cap = DNET.gateV; // (slow through the gate)
      lanes[lanes.length - 1].end = ids[ids.length - 1];
    }
    if (LV.botBunker && drivableLine(LV.botBunker)) { const ids = N.addLane('bunker', smooth(LV.botBunker)); const [j, jd] = N.nearest(nodes[ids[0]].x, nodes[ids[0]].z, n => n.lane !== 'bunker'); if (j >= 0 && jd < 8) N.link(ids[0], j, 1); lanes[lanes.length - 1].end = ids[ids.length - 1]; }
    // Lanes that cross or touch join there
    for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) if (nodes[a].lane !== nodes[b].lane && Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z) < 2.5) N.link(a, b, 1);
    dnet = N; console.info(`Drive network: ${nodes.length} nodes, ${lanes.map(l => l.name).join(', ')} (${Math.round(performance.now() - t0)} ms)`);
    return dnet;
  }
  const drivableLine = pts => pts.every((p, k) => !k || drivable(pts[k - 1], p) !== null);
  function dijkstra(nodes, from, to) { // cost from `from` to everything (or the way to `to`)
    const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1), open = [from]; dist[from] = 0;
    while (open.length) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (dist[open[k]] < dist[open[bi]]) bi = k;
      const i = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (i === to) break;
      for (const [j, c] of nodes[i].nb) if (dist[i] + c < dist[j]) { if (dist[j] === Infinity) open.push(j); dist[j] = dist[i] + c; prev[j] = i; }
    }
    if (to === undefined) return dist;
    if (dist[to] === Infinity) return null;
    const way = []; for (let i = to; i >= 0; i = prev[i]) way.push(i); return way.reverse();
  }
  // ---------------------------------------------------------------- trips
  // What a bot at the wheel does: a few laps of the ring road (TRIP.laps; none when it took the vehicle for an assault), then the shortest way up the road and in
  // through the gate to the fort's courtyard, where it stops (D.done) and index.html's botDrive gets the bots out to fight. No fort on the level: laps for ever
  const TRIP = { laps: [2, 3] };
  // An enemy's vehicle within FOE.r: at least FOE.laps laps from then, and another while it's been seen in the last FOE.hold seconds (up to FOE.extra more);
  // already within FOE.commit of the courtyard, it carries on in
  const FOE = { r: 60, laps: 2, hold: 20, extra: 3, commit: 45 };
  function nearNode(N, x, z, yaw) { // the nearest node, preferring one ahead
    let best = 0, bd = Infinity; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    N.nodes.forEach((n, i) => { const dx = n.x - x, dz = n.z - z, d = Math.hypot(dx, dz) + (dx * fx + dz * fz < 0 ? 4 : 0); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function planTrip(v, D) {
    const N = driveNet(); if (!N) return false;
    const from = nearNode(N, v.pos.x, v.pos.z, v.yaw), fort = N.lanes.find(l => l.name === 'fort');
    if (D.laps === undefined) D.laps = !fort ? Infinity : D.assault ? 0 : TRIP.laps[0] + (Math.random() * (TRIP.laps[1] - TRIP.laps[0] + 1) | 0);
    if (D.laps <= 0 && D.foeT > 0 && (D.extra || 0) < FOE.extra) { D.laps = 1; D.extra = (D.extra || 0) + 1; } // (still at it with the other side's vehicle: another lap)
    if (D.laps > 0) { // once round the ring the way it's facing
      D.laps--;
      const ring = N.lanes[0].ids, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      let k0 = 0, kd = Infinity; ring.forEach((i, k) => { const d = Math.hypot(N.nodes[i].x - v.pos.x, N.nodes[i].z - v.pos.z); if (d < kd) { kd = d; k0 = k; } });
      const a = N.nodes[ring[(k0 + 1) % ring.length]], b = N.nodes[ring[(k0 - 1 + ring.length) % ring.length]], dir = (a.x - b.x) * fx + (a.z - b.z) * fz >= 0 ? 1 : -1, way = [];
      for (let s = 0; s <= ring.length; s++) way.push(ring[((k0 + dir * s) % ring.length + ring.length) % ring.length]);
      return setRoute(v, D, from === way[0] ? way : [...(dijkstra(N.nodes, from, way[0]) || [from]), ...way.slice(1)], 'ring');
    }
    return setRoute(v, D, dijkstra(N.nodes, from, fort.end) || [from], 'fort');
  }
  function setRoute(v, D, ids, kind) {
    const N = dnet; D.path = ids.map(i => [N.nodes[i].x, N.nodes[i].z, N.nodes[i].cap]); D.pi = 0; D.kind = kind; return true;
  }
  // ---------------------------------------------------------------- driving it
  // Pure pursuit along the route: steer for the curve that runs through a point a little way ahead (further the faster), as fast as the bends coming up allow (each
  // bend's speed from how sharp it is and how hard the tyres hold; braking for it in time), slower through the gate. Behind it (a dead end, or a new trip back the
  // way it came): it backs round, the wheel the other way. An enemy on foot ahead: it leaves the route and runs them down (RING.hunt*), then picks it up again
  const FEEL = { ang: 0.45, len: 2.5, k: 0.3, h: 0.8, push: 1.2 };
  const AVOID = { scan: 40, horizon: 1.8, miss: 3.2, yieldK: 3, ahead: 6, k: 0.9, wide: 3.2, head: 0.12, gap: 5, closeK: 0.8, creep: 3, steer: 1.4 };
  const DRIVE = { pace: 0.7, look: 4, lookK: 0.45, lookMax: 14, fast: 30, latK: 0.8, brake: 6, behind: 2.1, turned: 1.0, backFor: 2.5, arrive: 4 };
  const enemyOf = (drv, e) => e !== drv && e.alive && !(typeof isArtist === 'function' && isArtist(e)) && (typeof teamsOn === 'function' && teamsOn() ? !sameTeam(drv, e) : true);
  function botInput(v, dt) {
    const D = v.botDrv, p = v.p, px = v.pos.x, pz = v.pos.z;
    if (D.done) { const vf0 = v.vel.x * Math.sin(v.yaw) + v.vel.z * Math.cos(v.yaw); _bi.thr = vf0 > 0.4 ? -1 : vf0 < -0.4 ? 1 : 0; _bi.steer = 0; _bi.hand = Math.abs(vf0) < 0.5; return _bi; } // (at the fort: everyone out)
    if (!D.path && !planTrip(v, D)) return parked;
    const [fx, fz] = fwdOfYaw(v.yaw), vf = v.vel.x * fx + v.vel.z * fz, path = D.path, last = path.length - 1;
    // Where it is along the route: the nearest point a little behind to well ahead of the last
    let bd = Infinity; for (let k = Math.max(0, D.pi - 2); k <= Math.min(last, D.pi + 14); k++) { const d = (path[k][0] - px) ** 2 + (path[k][1] - pz) ** 2; if (d < bd) { bd = d; D.pi = k; } }
    const end = path[last], toEnd = Math.hypot(end[0] - px, end[1] - pz);
    const stops = D.kind === 'fort'; // (the fort: it stops there; a lap carries on into the next)
    if (D.pi >= last - 1 && toEnd < DRIVE.arrive) { if (!stops) { D.path = null; return botInput(v, 0); } D.done = true; return botInput(v, dt); }
    const drv = ents.find(e => e.id === v.owner) || null;
    // The other side out driving too: it keeps to the ring road for a few laps more (its passengers shooting it out), and gives up on the fort for now
    if (drv && (D.foeLook = (D.foeLook || 0) - dt) <= 0) {
      D.foeLook = 0.5; D.foeT = Math.max(0, (D.foeT || 0) - 0.5);
      const foe = list.some(o => {
        if (o === v || o.dead || !o.owner || Math.hypot(o.pos.x - px, o.pos.z - pz) > FOE.r) return false;
        const e = ents.find(x => x.id === o.owner); return !!e && enemyOf(drv, e);
      });
      if (foe) {
        D.foeT = FOE.hold;
        if (!D.foeLaps) { D.foeLaps = true; D.laps = Math.max(D.laps || 0, FOE.laps); D.extra = 0; }
        const fe = D.kind === 'fort' && D.path[D.path.length - 1];
        if (fe && Math.hypot(fe[0] - px, fe[1] - pz) > FOE.commit && !D.prey) D.path = null; // (not already up at the gate)
      }
    }
    // Someone to run down: kept while they're alive, on foot and in reach, for huntFor seconds; then a rest before the next
    const prey = D.prey, gone = e => !e.alive || VEH.carrying(e.id) || Math.hypot(e.pos.x - px, e.pos.z - pz) > RING.huntLose || Math.abs(e.pos.y - v.pos.y) > 4;
    if (prey && (gone(prey) || (D.huntT += dt) > RING.huntFor)) { D.prey = null; D.rest = RING.huntRest; D.path = null; }
    if (!D.prey && drv && !D.hold && (D.rest = (D.rest || 0) - dt) <= 0 && (D.look = (D.look || 0) - dt) <= 0) {
      D.look = 0.3; let pick = null, pd = RING.huntR;
      for (const e of ents) {
        if (!enemyOf(drv, e) || v.occ.includes(e.id) || VEH.carrying(e.id) || Math.abs(e.pos.y - v.pos.y) > 3) continue;
        const dx = e.pos.x - px, dz = e.pos.z - pz, d = Math.hypot(dx, dz);
        if (d < pd && Math.abs(wrapA(Math.atan2(dx, dz) - v.yaw)) < RING.huntCone) { pick = e; pd = d; }
      }
      if (pick) { D.prey = pick; D.huntT = 0; }
    }
    if (!D.path) { if (!planTrip(v, D)) return parked; return botInput(v, 0); }
    // The point to steer for, look metres along the route ahead of where it is
    const look = Math.min(DRIVE.lookMax, DRIVE.look + Math.abs(vf) * DRIVE.lookK);
    let tx = path[last][0], tz = path[last][1], run = Math.sqrt(bd);
    for (let k = D.pi; k < last; k++) { const s = Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]); if (run + s >= look) { const f = (look - run) / s; tx = path[k][0] + (path[k + 1][0] - path[k][0]) * f; tz = path[k][1] + (path[k + 1][1] - path[k][1]) * f; break; } run += s; }
    if (D.prey) { tx = D.prey.pos.x; tz = D.prey.pos.z; }
    const ld = Math.max(2, Math.hypot(tx - px, tz - pz)), alpha = wrapA(Math.atan2(tx - px, tz - pz) - v.yaw);
    // How fast: the slowest the bends ahead allow, each one's limit brought back to here at DRIVE.brake m/s² (and to a stop at the end)
    const latA = p.maxLat * 9.8 * DRIVE.latK, reach = vf * vf / (2 * DRIVE.brake) + 12;
    let want = D.prey || !stops ? DRIVE.fast : Math.min(DRIVE.fast, Math.sqrt(2 * DRIVE.brake * Math.max(0, toEnd - 2)) + 1), dist = 0;
    if (!D.prey) for (let k = D.pi; k < last - 2 && dist < reach; k++) {
      const a = path[k], b = path[k + 1], c = path[Math.min(last, k + 3)], s = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const turn = Math.abs(wrapA(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]))), arc = Math.hypot(c[0] - b[0], c[1] - b[1]) + s * 0.5;
      const lim = Math.min(turn > 1e-3 ? Math.sqrt(latA * arc / turn) : 99, b[2] || 99);
      want = Math.min(want, Math.sqrt(lim * lim + 2 * DRIVE.brake * dist)); dist += s;
    }
    want = Math.min(want, p.top / 3.6 * DRIVE.pace); // (bots drive a little under flat out)
    if (Math.abs(alpha) > 1.2) want = Math.min(want, 5);
    let friend = false, dodge = 0;
    for (const e of ents) { // one of its own (or someone riding along) on foot ahead: stop for them; still there after a moment, go round them slowly
      if (!e.alive || v.occ.includes(e.id) || e.id === v.owner || (drv && enemyOf(drv, e)) || VEH.carrying(e.id)) continue;
      const dx = e.pos.x - px, dz = e.pos.z - pz, f = dx * fx + dz * fz, s = dx * fz - dz * fx;
      if (f > 0 && f < RING.ahead + Math.max(0, vf) * 0.6 && Math.abs(s) < RING.wide && Math.abs(e.pos.y - v.pos.y) < 3) {
        friend = true;
        if ((D.waitF || 0) < RING.waitF) want = 0;
        else { want = Math.min(want, f < 3 ? 0 : 2.5); dodge += Math.sign(wrapA(Math.atan2(dx, dz) - v.yaw)) || 1; }
        break;
      }
    }
    D.waitF = friend ? (D.waitF || 0) + dt : 0;
    // Other vehicles in the way (driving, parked or wrecked): no faster than one ahead going the same way, and round it; one coming the other way, both keep to
    // the same hand and pass. Not while running someone down
    if (!D.prey) for (const o of list) {
      if (o === v) continue;
      const dx = o.pos.x - px, dz = o.pos.z - pz, f = dx * fx + dz * fz, range = AVOID.ahead + Math.max(0, vf) * AVOID.k;
      if (Math.abs(o.pos.y - v.pos.y) > 3 || Math.abs(dx) + Math.abs(dz) > AVOID.scan) continue;
      // Paths that meet in the next moment (where each is going, at the speed it's going): the smaller, or else the one behind, or else the later in the
      // list, gives way, braking, and the other carries on
      const wx = o.vel.x - v.vel.x, wz = o.vel.z - v.vel.z, w2 = wx * wx + wz * wz;
      if (w2 > 1 && o.owner && !o.dead) { // (one standing still is just something in the way: below)
        const t = -(dx * wx + dz * wz) / w2;
        if (t > 0 && t < AVOID.horizon && Math.hypot(dx + wx * t, dz + wz * t) < AVOID.miss) {
          const [ofx, ofz] = fwdOfYaw(o.yaw), behind = f > 0 && -(dx * ofx + dz * ofz) < 0, ms = v.p.mass, mo = o.p.mass;
          if (behind || ms < mo * 0.8 || (ms < mo * 1.25 && f > 0 && list.indexOf(o) < list.indexOf(v))) want = Math.min(want, Math.max(0, Math.min(vf, t * AVOID.yieldK)));
        }
      }
      if (f <= 0 || f > range) continue;
      const side = dx * fz - dz * fx; if (Math.abs(side) > AVOID.wide) continue;
      const beta = wrapA(Math.atan2(dx, dz) - v.yaw), of = o.vel.x * fx + o.vel.z * fz, near = (1 - f / range) * (1 - Math.abs(side) / AVOID.wide);
      dodge += (Math.abs(beta) < AVOID.head || of < -2 ? 1 : Math.sign(beta)) * near;
      want = Math.min(want, Math.max(AVOID.creep, of - 1 + (f - AVOID.gap) * AVOID.closeK));
    }
    // Trees, rocks and walls just ahead either side (feelers along the ground, at bumper height): ease away from the nearer, and slow if both are close
    if (Math.abs(vf) > 0.3 || want > 0) {
      const reachF = FEEL.len + Math.max(0, vf) * FEEL.k, gy = v.pos.y; let close = 0;
      for (const sd of [-1, 1]) {
        const a = v.yaw + sd * FEEL.ang, ux = Math.sin(a), uz = Math.cos(a), ex = px + ux * reachF, ez = pz + uz * reachF;
        const ge = groundAt(ex, ez, gy + 3), rise = ge === null ? 0 : Math.max(-1.5, Math.min(1.5, ge - gy)), len = Math.hypot(reachF, rise);
        const hit = tgRay(px, gy + FEEL.h, pz, ux * reachF / len, rise / len, uz * reachF / len, len);
        if (hit < len) { const k = 1 - hit / len; dodge += sd * k * FEEL.push; close = Math.max(close, k); }
      }
      if (close > 0.5) want = Math.min(want, Math.max(AVOID.creep, want * (1.5 - close)));
    }
    if (D.stop > 0) { D.stop -= dt; want = 0; } // asked to stop (a passenger getting out)
    if (D.hold) want = 0; // waiting for its side's bots to climb in (index.html's botDrive)
    // Steering: the wheel angle for the arc through the target (2 L sin α / ld), as a share of how far the wheel turns at this speed
    const sMax = p.steer * Math.PI / 180 / (1 + Math.abs(vf) / (p.steerFall / 3.6));
    let steer = Math.max(-1, Math.min(1, -Math.atan(2 * p.wheelbase * Math.sin(alpha) / ld) / sMax));
    if (dodge) steer = Math.max(-1, Math.min(1, steer + dodge * AVOID.steer));
    let thr = Math.max(-1, Math.min(1, (want - vf) * RING.gas));
    if (want === 0) thr = vf > 0.4 ? -1 : 0;
    // The target behind it: back round (reversing turns it the other way, so the wheel goes the other way), till it's facing it
    if (!D.back && want > 0 && Math.abs(alpha) > DRIVE.behind && Math.abs(vf) < 3) D.turnT = DRIVE.backFor;
    if (D.turnT > 0) { D.turnT -= dt; if (Math.abs(alpha) < DRIVE.turned) D.turnT = 0; else { thr = vf > 0.5 ? -1 : -0.7; steer = Math.sign(alpha); } }
    // Stuck (pushing on the gas and going nowhere): back up for a moment, steering the other way, then try again
    if (D.back > 0) { D.back -= dt; thr = -0.8; steer = -steer; }
    else if (want > 1 && Math.abs(vf) < 0.8 && !(D.turnT > 0)) { if ((D.stuck += dt) > RING.stuckT) { D.stuck = 0; D.back = RING.backT; if ((D.stuckN = (D.stuckN || 0) + 1) > 4) { D.path = null; D.stuckN = 0; } } }
    else { D.stuck = 0; if (Math.abs(vf) > 3) D.stuckN = 0; }
    // Stuck in one spot for STUCK_RESET s (within 3 m of where it was, whatever it tried): put back on its route a little way ahead (2026-12-06)
    if (!D.anchor || D.hold || Math.hypot(px - D.anchor[0], pz - D.anchor[1]) > 3) { D.anchor = [px, pz]; D.anchorT = 0; } // (not while it waits for its side to climb in)
    else if ((D.anchorT += dt) > STUCK_RESET) { rescue(v, D); _bi.thr = _bi.steer = 0; _bi.hand = false; return _bi; }
    _bi.thr = thr; _bi.steer = steer; _bi.hand = want === 0 && Math.abs(vf) < 0.4;
    return _bi;
  }
  const STUCK_RESET = 20;
  function rescue(v, D) {
    const path = D.path; D.anchor = null; D.anchorT = 0; D.stuck = D.back = D.turnT = 0; D.stuckN = 0;
    if (path) for (let k = Math.min(path.length - 2, D.pi + 3); k < path.length - 1; k++) { // a clear spot on the route, 6 m on or more, facing along it
      const [x, z] = path[k], [x2, z2] = path[k + 1], yaw = Math.atan2(x2 - x, z2 - z), g = groundAt(x, z, v.pos.y + 8);
      if (Math.hypot(x - v.pos.x, z - v.pos.z) < 6 || g === null || !clearAt(v, x, g, z, yaw)) continue;
      place(v, x, z, yaw, g); D.pi = k; return;
    }
    unstick(v); D.path = null; // (no route, or nowhere clear on it: the nearest clear spot, and a fresh route from there)
  }

  // ---------------------------------------------------------------- hooks the game calls
  // Keys, plus the touch stick (up for gas, down to brake and reverse, sideways to steer), with a little dead zone
  const stick = a => Math.abs(a) < 0.15 ? 0 : (a - Math.sign(a) * 0.15) / 0.85, clamp1 = a => Math.max(-1, Math.min(1, a));
  const TOUCH = typeof isTouch !== 'undefined' && isTouch; // (a phone: the touch buttons, not keys)
  const input = () => {
    const j = typeof joy !== 'undefined' && joy.id !== null ? joy : null;
    return {
      thr: clamp1((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - (j ? stick(j.y) : 0)),
      steer: clamp1((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + (j ? stick(j.x) : 0)),
      hand: !!keys.Space, reset: false,
    };
  };
  const idle = { thr: 0, steer: 0, hand: false, reset: false }, parked = { thr: 0, steer: 0, hand: true, reset: false }; // nobody aboard: the handbrake's on
  let resetQ = false;
  function setSelf(on) { // your own body is normally only a shadow; in Test Drive it's drawn (third person, or riding in the open)
    if (!P.rig) return; // set every frame: the game's first-person body view (on foot) switches the same materials
    for (const o of P.rig.body || []) if (o.material.colorWrite !== on) { o.material.colorWrite = on; o.material.depthWrite = on; } // (only the body: the gun it holds shares its materials)
  }
  // Seat someone's body in a vehicle seat (crouched, which reads as sitting)
  const seatWorld = (v, k) => { v.body.updateMatrixWorld(true); return v.seats[k].p.clone().applyMatrix4(v.body.matrixWorld); };
  // A driver's hands are on the wheel or the bars: the gun is put away (after() brings it back once they're out of the seat)
  function stowGun(rig) { if (rig.gunVis) { rig.gunVis.visible = false; rig.seatHid = true; } }
  // The truck's passengers. The front one sits back from the seat's point (crouched over it, as until 2026-11-24, the gun came out through the front of the cab), a little
  // up, turned toward their own window; the ones on the benches in the back sit in from the sides (rearIn), so legs and backs stay inside the bed
  const PASS = { back: 0.2, turn: 0.75, lift: 0.16, rearIn: 0.18, maxYaw: 2.4 }, _sb = new V3();
  // Where seat k's body faces (the way the rig is turned before a passenger twists at the waist toward their aim)
  const seatFace = (v, k) => v.yaw + v.seats[k].yaw + (k === 1 && !v.seats[k].yaw && !v.seats[k].row ? Math.sign(v.seats[k].p.x) * PASS.turn : 0); // (the jeep's front passenger faces forward)
  // Seated bodies (2026-12-06): posed in full every frame only close to the camera and in view; further off every SEAT_LOD.mid frames, out of view every
  // SEAT_LOD.off. In between, the body is just carried along with the vehicle, as last posed in it (rig.seatRel: its place in the vehicle's frame). Yours: always
  const SEAT_LOD = { near: 20, far: 50, mid: 2, farN: 4, off: 8 }, _sFr = new THREE.Frustum(), _sPm = new THREE.Matrix4(), _sSph = new THREE.Sphere(), _sm = new THREE.Matrix4();
  const seatView = () => { camera.updateMatrixWorld(); _sPm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _sFr.setFromProjectionMatrix(_sPm); }; // (once a frame: after)
  function seat(rig, wrap, v, dt, k, who) {
    if (who === P) { seatFull(rig, wrap, v, dt, k, who); rig.seatRel = null; return; }
    const d = camera.position.distanceTo(v.pos), seen = _sFr.intersectsSphere(_sSph.set(v.pos, 3));
    const every = !seen ? SEAT_LOD.off : d < SEAT_LOD.near ? 1 : d < SEAT_LOD.far ? SEAT_LOD.mid : SEAT_LOD.farN;
    rig.seatDt = (rig.seatDt || 0) + dt; rig.seatN = (rig.seatN || 0) + 1;
    if (rig.seatRel && rig.seatAt === v && rig.seatK === k && rig.seatN % every) { // (carried along, as last posed)
      v.body.updateMatrixWorld(true);
      _sm.multiplyMatrices(v.body.matrixWorld, rig.seatRel).decompose(wrap.position, wrap.quaternion, wrap.scale); wrap.visible = true;
      if (k === 0) stowGun(rig);
      return;
    }
    seatFull(rig, wrap, v, Math.min(0.2, rig.seatDt), k, who); rig.seatDt = 0;
    wrap.updateMatrixWorld(true);
    rig.seatRel = (rig.seatRel || new THREE.Matrix4()).copy(v.body.matrixWorld).invert().multiply(wrap.matrixWorld); rig.seatAt = v; rig.seatK = k;
  }
  function seatFull(rig, wrap, v, dt, k, who) {
    rig.amp = 0; // (the game walks your body at the vehicle's speed: sitting, the legs stay still)
    if (v.seats[k].peg && rig.bones.thighL && rig.piv1) return seatMotorcycle(rig, wrap, v, dt, k, who);
    if (v.seats[k].row && rig.bones.thighL && rig.piv1) return seatRow(rig, wrap, v, dt, k, who);
    const s = v.seats[k], front = k === 1 && !s.yaw, rear = !!s.yaw;
    v.body.updateMatrixWorld(true);
    const p = s.p.clone().add(_sb.set(rear ? -Math.sign(s.p.x) * PASS.rearIn : 0, 0, front ? -PASS.back : 0)).applyMatrix4(v.body.matrixWorld);
    const face = seatFace(v, k);
    wrap.position.set(p.x, p.y - 0.5 + (front ? PASS.lift : 0), p.z); wrap.rotation.set(-v.pitch, face, v.roll, 'YXZ'); wrap.visible = true;
    // A passenger aims: up and down with the arms (the rig's pitch), and round at the waist toward where they look, as on the motorcycle
    const pass = k > 0 && who && who.alive !== false;
    animRig(rig, dt, 0, true, pass ? who.pitch || 0 : 0.2);
    if (pass && rig.upper.length && rig.piv1) {
      const look = who.isPlayer ? who.yaw + Math.PI : who.yawV !== undefined ? who.yawV : who.yaw; // (your own yaw is the way you look; everyone else's is the way their body faces)
      const yaw = Math.max(-PASS.maxYaw, Math.min(PASS.maxYaw, wrapA(look - face)));
      wrap.updateMatrixWorld(true);
      const up = _b1.copy(_UP).applyQuaternion(wrap.quaternion).applyQuaternion(rig.upper[0].b.parent.getWorldQuaternion(_bq2).invert());
      _bq3.setFromAxisAngle(up, yaw);
      for (const u of rig.upper) { u.b.position.sub(rig.piv1).applyQuaternion(_bq3).add(rig.piv1); u.b.quaternion.premultiply(_bq3); }
    }
    if (k === 0) stowGun(rig); // (the truck's driver; until 2026-11-22 they sat holding it, and it showed in the driver's seat view)
  }
  // Astride a motorcycle: hips on the saddle and feet on the pegs; the rider leans to the grips with both hands (the gun put away:
  // shots still go from the eyes), a passenger behind turns at the waist toward where they aim, gun up
  const _bq = new THREE.Quaternion(), _bq2 = new THREE.Quaternion(), _bq3 = new THREE.Quaternion(), _bm = new THREE.Matrix4(), _bm2 = new THREE.Matrix4();
  const _b1 = new V3(), _b2 = new V3(), _b3 = new V3(), _b4 = new V3(), _b5 = new V3(), _UP = new V3(0, 1, 0);
  const _unturn = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), -RIG_TURN);
  const motorcycleQ = (v, q) => q.setFromEuler(new THREE.Euler(-v.pitch, v.yaw, v.roll, 'YXZ'));
  const hipsOf = (rig, out) => out.copy(rigBone(rig, 'DEF-Thigh_1L').getWorldPosition(_b4)).add(rigBone(rig, 'DEF-Thigh_1R').getWorldPosition(_b5)).multiplyScalar(0.5);
  function seatMotorcycle(rig, wrap, v, dt, k, who) {
    const s = v.seats[k], rider = k === 0, pass = !rider && who && who.alive !== false;
    v.body.updateMatrixWorld(true); motorcycleQ(v, _bq);
    wrap.quaternion.copy(_bq).multiply(_unturn); wrap.position.copy(s.saddle).applyMatrix4(v.body.matrixWorld); wrap.visible = true; // (the rig is drawn turned 10° right: square it up)
    animRig(rig, dt, 0, true, pass ? who.pitch || 0 : 0.15);
    // Legs: the hinge angles that put the ankles over the pegs, worked out once per character and seat
    const legs = rig.model.motorcycleLegs || (rig.model.motorcycleLegs = {}), lk = v.key + k;
    if (!legs[lk]) { wrap.updateMatrixWorld(true); legs[lk] = solveLegs(rig, v, s); }
    wrap.updateMatrixWorld(true);
    for (const side of ['L', 'R']) legPose(rig, side, legs[lk][side], _bq);
    // A passenger turns at the waist (everything above the hips, about the spine's base) toward the aim
    if (pass && rig.upper.length) {
      // (your own yaw is the way you look; everyone else's is stored half a circle round, the way their body is drawn)
      const look = who.isPlayer ? who.yaw + Math.PI : who.yawV !== undefined ? who.yawV : who.yaw;
      const yaw = Math.max(-2.6, Math.min(2.6, wrapA(look - v.yaw)));
      wrap.updateMatrixWorld(true);
      const up = _b1.copy(_UP).applyQuaternion(_bq).applyQuaternion(rig.upper[0].b.parent.getWorldQuaternion(_bq2).invert());
      _bq3.setFromAxisAngle(up, yaw);
      for (const u of rig.upper) { u.b.position.sub(rig.piv1).applyQuaternion(_bq3).add(rig.piv1); u.b.quaternion.premultiply(_bq3); }
    }
    // Hips onto the saddle
    wrap.updateMatrixWorld(true);
    const want = _b2.copy(s.saddle).add(_b3.set(0, 0.1, 0)).applyMatrix4(v.body.matrixWorld);
    wrap.position.add(want.sub(hipsOf(rig, _b3))); wrap.updateMatrixWorld(true);
    if (rider && v.grips && v.grips[0]) { // lean in over the tank until the grips are in reach, then hands on them
      armsBack(rig); rig.root.updateMatrixWorld(true);
      const lean = rig.model.motorcycleLean || (rig.model.motorcycleLean = {});
      if (lean[lk] === undefined) lean[lk] = leanToReach(rig, v, _bq);
      else bendUpper(rig, lean[lk], _bq);
      for (const [side, gi] of [['L', 0], ['R', 1]]) reach(rig, side, v.grips[gi], _bq);
      stowGun(rig);
    }
  }
  // Sitting in a seat that faces forward (the jeep's four, 2026-12-05): upright, hips on the cushion and back against the seat back, thighs forward and
  // feet on the floor ahead. The driver's hands are on the steering wheel (the gun put away); a passenger holds theirs and turns at the waist toward the aim
  const ROW = { up: 0.05, back: 0.06, foot: 0.09, ahead: 0.62, aheadFront: 0.74, apart: 0.14 }; // hips above the cushion's top and behind its middle; ankles above the floor, ahead of the hips and either side
  const ROW_FLOOR = 0.93; // (the jeep's floor, in its frame)
  function seatRow(rig, wrap, v, dt, k, who) {
    const s = v.seats[k], driver = k === 0, pass = !driver && who && who.alive !== false;
    v.body.updateMatrixWorld(true); v.body.getWorldQuaternion(_bq);
    wrap.quaternion.copy(_bq).multiply(_unturn); wrap.position.copy(s.p).applyMatrix4(v.body.matrixWorld); wrap.visible = true;
    animRig(rig, dt, 0, true, pass ? who.pitch || 0 : 0); // (crouched, for the hit boxes; the legs and the lean are set again below)
    upright(rig);
    const legs = rig.model.rowLegs || (rig.model.rowLegs = {}), lk = v.key + k;
    if (!legs[lk]) {
      wrap.updateMatrixWorld(true);
      const dy = ROW_FLOOR + ROW.foot - s.p.y - ROW.up;
      const ah = k < 2 ? ROW.aheadFront : ROW.ahead; // (the front row's feet go in under the dash; the back row's stop at the front seats)
      legs[lk] = solveAnkles(rig, _bq, { L: new V3(ROW.apart, dy, ah), R: new V3(-ROW.apart, dy, ah) });
    }
    wrap.updateMatrixWorld(true);
    for (const side of ['L', 'R']) legPose(rig, side, legs[lk][side], _bq);
    if (pass && rig.upper.length) {
      const look = who.isPlayer ? who.yaw + Math.PI : who.yawV !== undefined ? who.yawV : who.yaw;
      const yaw = Math.max(-PASS.maxYaw, Math.min(PASS.maxYaw, wrapA(look - v.yaw)));
      wrap.updateMatrixWorld(true);
      const up = _b1.copy(_UP).applyQuaternion(_bq).applyQuaternion(rig.upper[0].b.parent.getWorldQuaternion(_bq2).invert());
      _bq3.setFromAxisAngle(up, yaw);
      for (const u of rig.upper) { u.b.position.sub(rig.piv1).applyQuaternion(_bq3).add(rig.piv1); u.b.quaternion.premultiply(_bq3); }
    }
    wrap.updateMatrixWorld(true);
    const want = _b2.copy(s.p).add(_b3.set(0, ROW.up, -ROW.back)).applyMatrix4(v.body.matrixWorld);
    wrap.position.add(want.sub(hipsOf(rig, _b3))); wrap.updateMatrixWorld(true);
    if (driver && v.grips) {
      armsBack(rig); rig.root.updateMatrixWorld(true);
      for (const [side, gi] of [['L', 0], ['R', 1]]) reach(rig, side, v.grips[gi], _bq);
      stowGun(rig);
    }
  }
  // The upper body as animRig sets it standing: no crouch lean (the arms still follow the aim)
  function upright(r) {
    if (!r.upper.length) return;
    const fp = r === P.rig ? bodyK : 0, a1 = -r.pt * 0.4 * (1 - fp) - Math.abs(r.pt) * 0.5 * fp;
    poseUpper(r, a1, -r.pt - a1, r === P.rig ? fpvA2 * bodyK : 0);
  }
  // Everything above the hips bends forward about the spine's base (the motorcycle's side-to-side axis)
  function bendUpper(rig, ang, q) {
    if (!ang) return;
    const ax = _b1.set(1, 0, 0).applyQuaternion(q).applyQuaternion(rig.upper[0].b.parent.getWorldQuaternion(_bq2).invert());
    _bq3.setFromAxisAngle(ax, ang);
    for (const u of rig.upper) { u.b.position.sub(rig.piv1).applyQuaternion(_bq3).add(rig.piv1); u.b.quaternion.premultiply(_bq3); }
    rig.wrap.updateMatrixWorld(true); rig.root.updateMatrixWorld(true);
  }
  function leanToReach(rig, v, q) {
    const arm = s => { const S = rigBone(rig, 'DEF-UpperArm_1' + s).getWorldPosition(new V3()), E = rigBone(rig, 'DEF-Forearm_1' + s).getWorldPosition(new V3()), W = rigBone(rig, 'DEF-Wrist' + s).getWorldPosition(new V3());
      return [S, S.distanceTo(E) + E.distanceTo(W)]; };
    let total = 0;
    for (let i = 0; i < 3; i++) { // (at most ~9° on top of the sitting lean: the rider sits up, arms reaching out to the bars)
      const far = Math.max(...[['L', 0], ['R', 1]].map(([s, gi]) => { const [S, len] = arm(s); return S.distanceTo(v.grips[gi].getWorldPosition(_b2)) / len; }));
      if (far < 1.05) break; // (the wrist sits a little short of the grip: the hand makes up the rest)
      bendUpper(rig, 0.05, q); total += 0.05;
    }
    return total;
  }
  const wrapA = a => ((a % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  // A leg: thigh and knee bent on their hinges, then the whole leg swung out at the hip (about the motorcycle's length) to clear the tank
  function legPose(rig, side, [a, b, out], q) {
    const th = rig.bones['thigh' + side]; setBone(th, a); setBone(rig.bones['knee' + side], b);
    th.b.updateWorldMatrix(false, true);
    turnWorld(th.b, _bq3.setFromAxisAngle(_b5.set(0, 0, 1).applyQuaternion(q), side === 'L' ? out : -out));
  }
  // Thigh, knee and splay (a grid, then a finer one) that put each ankle just above and behind its peg, in the motorcycle's frame
  function solveLegs(rig, v, s) {
    const t = sx => new V3(sx * (s.peg.x - 0.02), s.peg.y + 0.08, s.peg.z - 0.09).sub(new V3(0, s.saddle.y + 0.1, s.saddle.z)); // the ankle, from the hips
    return solveAnkles(rig, motorcycleQ(v, new THREE.Quaternion()), { L: t(1), R: t(-1) });
  }
  // The same, for any ankles: tgts.L and tgts.R, from the hips in the vehicle's frame (q: the vehicle's turn)
  function solveAnkles(rig, q, tgts) {
    const inv = q.clone().invert(), hip = hipsOf(rig, new V3()), res = {};
    for (const side of ['L', 'R']) {
      const tgt = tgts[side];
      const foot = rigBone(rig, 'DEF-Foot' + side), d = new V3();
      const err = p => { legPose(rig, side, p, q); d.copy(foot.getWorldPosition(_b1)).sub(hip).applyQuaternion(inv); return (d.x - tgt.x) ** 2 + (d.y - tgt.y) ** 2 + (d.z - tgt.z) ** 2; };
      let best = [-1.2, 1.2, 0.1], be = Infinity;
      for (const [r, n] of [[[[-2.4, 0], [0, 2.6], [0, 0.6]], [16, 16, 6]], [null, [10, 10, 6]]]) {
        const c = best, rg = r || [[c[0] - 0.15, c[0] + 0.15], [c[1] - 0.15, c[1] + 0.15], [c[2] - 0.1, c[2] + 0.1]];
        for (let i = 0; i <= n[0]; i++) for (let j = 0; j <= n[1]; j++) for (let l = 0; l <= n[2]; l++) {
          const p = [0, 1, 2].map((m, x) => rg[m][0] + (rg[m][1] - rg[m][0]) * [i, j, l][x] / n[m]), e = err(p);
          if (e < be) { be = e; best = p; }
        }
      }
      res[side] = best;
    }
    return res;
  }
  // Two-bone reach: the upper arm and forearm turn so the wrist lands at the grip, the elbow out and down; the hand comes
  // along, and the fingers (loose bones in this rig) follow the wrist
  // The reach bends the forearms and wrists, which nothing else poses: keep how they were, and put them back before each pose
  // (or the bends pile up frame on frame) and once off the motorcycle (or the arms stay bent for holding a gun)
  const IK_BONES = ['DEF-Forearm_1L', 'DEF-WristL', 'DEF-Forearm_1R', 'DEF-WristR'];
  function armsBack(rig) {
    if (!rig.ikRest) return;
    for (const [b, q] of rig.ikRest) b.quaternion.copy(q);
    rig.ikBent = false;
  }
  function reach(rig, side, grip, q) {
    const sh = rigBone(rig, 'DEF-UpperArm_1' + side), fa = rigBone(rig, 'DEF-Forearm_1' + side), wr = rigBone(rig, 'DEF-Wrist' + side);
    if (!sh || !fa || !wr) return;
    if (!rig.ikRest) rig.ikRest = IK_BONES.map(n => rigBone(rig, n)).filter(Boolean).map(b => [b, b.quaternion.clone()]);
    rig.ikBent = true;
    const S = sh.getWorldPosition(new V3()), E = fa.getWorldPosition(new V3()), W = wr.getWorldPosition(new V3()), a = S.distanceTo(E), b = E.distanceTo(W);
    const sx = side === 'L' ? 1 : -1, right = new V3(sx, 0, 0).applyQuaternion(q), up = new V3(0, 1, 0).applyQuaternion(q), fwd = new V3(0, 0, 1).applyQuaternion(q);
    const T = grip.getWorldPosition(new V3()).addScaledVector(fwd, -0.12).addScaledVector(right, -0.07).addScaledVector(up, 0.05); // the wrist, just behind and above the grip (the hand closes over it)
    const n = T.clone().sub(S), dist = Math.max(Math.abs(a - b) + 0.01, Math.min(a + b - 0.005, n.length())); n.normalize();
    const pole = right.clone().multiplyScalar(0.7).addScaledVector(up, -0.6).addScaledVector(fwd, -0.3); pole.addScaledVector(n, -pole.dot(n)).normalize();
    const ca = (a * a + dist * dist - b * b) / (2 * a * dist), E2 = S.clone().addScaledVector(n, a * ca).addScaledVector(pole, a * Math.sqrt(Math.max(0, 1 - ca * ca)));
    const before = wr.matrixWorld.clone(), wq0 = wr.getWorldQuaternion(new THREE.Quaternion());
    const F0 = rigBone(rig, 'DEF-Finger_Middle1' + side).getWorldPosition(new V3()).sub(W), T0 = rigBone(rig, 'DEF-Finger_Thumb1' + side).getWorldPosition(new V3()).sub(W);
    turnWorld(sh, _bq2.setFromUnitVectors(E.clone().sub(S).normalize(), E2.clone().sub(S).normalize()));
    const E3 = fa.getWorldPosition(new V3()), W3 = wr.getWorldPosition(new V3()), T2 = S.clone().addScaledVector(n, dist);
    turnWorld(fa, _bq2.setFromUnitVectors(W3.sub(E3).normalize(), T2.sub(E3).normalize()));
    // The hand over the grip: knuckles forward and a little down, thumb in toward the tank
    const dq = wr.getWorldQuaternion(new THREE.Quaternion()).multiply(wq0.invert());
    const frame = (f, t) => { f = f.clone().normalize(); t = t.clone().addScaledVector(f, -t.dot(f)).normalize(); return new THREE.Matrix4().makeBasis(f, t, f.clone().cross(t)); };
    const now = frame(F0.applyQuaternion(dq), T0.applyQuaternion(dq));
    const want = frame(fwd.clone().multiplyScalar(0.75).addScaledVector(up, -0.55), right.clone().multiplyScalar(-0.8).addScaledVector(fwd, 0.4).addScaledVector(up, -0.3));
    turnWorld(wr, new THREE.Quaternion().setFromRotationMatrix(want.multiply(now.transpose())));
    _bm.copy(wr.matrixWorld).multiply(_bm2.copy(before).invert()); // how the wrist moved
    for (const f of sh.parent.children) if (f.isBone && f.name.startsWith('DEF-Finger_') && f.name.endsWith(side)) {
      const m = _bm2.copy(f.parent.matrixWorld).invert().multiply(_bm).multiply(f.matrixWorld);
      m.decompose(f.position, f.quaternion, _b1); f.updateWorldMatrix(false, true);
    }
  }
  function turnWorld(bone, dq) { // turn a bone (and so its children) by dq in world space
    const w = bone.getWorldQuaternion(new THREE.Quaternion()), pw = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(pw.invert().multiply(dq.clone().multiply(w))); bone.updateWorldMatrix(false, true);
  }
  // In a seat you aim where the camera looks, from your eyes (the game's shots take your yaw and pitch, and start at myEye)
  const _cd = new V3(), _ce = new THREE.Euler(), _cq = new THREE.Quaternion(), _ct = new V3(), _cw = new V3(), _cdir = new V3(); // (and the camera's scratch, reused every frame)
  function aimFromCamera(v, k) {
    camera.getWorldDirection(_cd); P.yaw = Math.atan2(-_cd.x, -_cd.z); P.pitch = Math.asin(Math.max(-1, Math.min(1, _cd.y)));
    if (v.armM) myEye.copy(v.seats[k].eye).applyMatrix4(v.armM);
  }
  Object.defineProperty(VEH, 'cur', { get: () => cur, configurable: true });
  Object.defineProperty(VEH, 'tuneOpen', { get: () => tuneOpen, configurable: true });
  Object.defineProperty(VEH, 'riding', { get: () => cur || ride, configurable: true }); // you're in a vehicle, any seat
  Object.defineProperty(VEH, 'noGuns', { get: () => !!cur || (!!ride && view === 'chase'), configurable: true }); // passengers shoot from their seat; drivers (a motorcycle's rider too: hands on the bars) don't, and get no crosshair
  Object.assign(VEH, {
    list,
    rides: id => list.some(v => v.owner === id || (v.occ && v.occ.includes(id))), // someone (a guest, by id) is in a seat
    onLevel() {
      if (LV && LV.vehicles) spawnLot(LV.vehicles);
      else { clearAll(); setSelf(false); }
    },
    spawn: (key, pos, yaw) => { const v = make(key, pos.x, pos.z, yaw); return v; },
    remove: removeVehicles,
    // A vehicle is wrecked: nobody can drive it, and anyone in it bails out
    intact(v) { // a fresh, whole copy of its body (the kill cam's, for before it was wrecked), with its headlights
      const o = Object.assign({ kind: v.kind, key: v.key, p: v.p }, v.kind === 'motorcycle' ? buildMotorcycle(v) : buildTruck(v)); o.g.traverse(x => { if (x.isMesh) x.castShadow = x.receiveShadow = true; });
      o.lamps = lampsOf(o); return o;
    },
    kcLights(v, lit, alive) { v.kcLit = lit; v.kcAlive = alive; if (v.kcGhost) { v.kcGhost.lightsOn = lit; lampGlow(v.kcGhost); } }, // (the kill cam: the headlights on then, and not wrecked yet)
    mirrors, // (index.html, just before the frame's drawn: the side mirrors' pictures)
    kcGlow: () => glowTick(0), // (the fire's light again, once kcLights has said which were burning then)
    wreck(v) { if (!v || v.dead) return; v.dead = true; v.hp = 0; darken(v); wreckFx(v); },
    damage: (v, d, by) => { if (!aboard(v, by)) damageV(v, d, by); }, // (v, amount, who): a shot into its body; on a guest it's sent to the host. Not from anyone in it
    blast: blastV,   // (where, distance -> damage to a person there, who): a grenade, mine or F tube shell
    // Bots driving (index.html's botDrive): a jeep that wants a driver (someone riding, nobody at the wheel), and a bot getting in and out of its driver's seat
    wantsDriver, botIn, botOut, dropOff, canAssault, ringRoad, driveNet, botInput, // (driveNet: the network bots drive, for a look at it)
    carrying: id => list.find(v => !v.dead && (v.owner === id || v.occ.includes(id))) || null, // the vehicle someone's driving or riding in
    update(dt) {
      if (!list.length) return;
      for (const v of list) {
        if (![v.pos.x, v.pos.y, v.pos.z, v.vel.x, v.vel.z, v.yaw, v.pitch, v.roll].every(Number.isFinite)) place(v);
        if (simulated(v)) { // fell out of the world, or sank in the sea: back where it was parked
          v.wet = v.pos.y < waterAt(v.pos.x, v.pos.z) - 0.6 ? (v.wet || 0) + dt : 0;
          // (and down by the sea, below the level's line for people too: whoever's in it is lost with it, the driver's game for them and the host's for its bots)
          if (v.pos.y < seaLine(v.pos.x, v.pos.z) && !v.dead) {
            if (cur === v || ride === v) damage(P, 999, P, 'fall', false);
            for (const e of ents) if (e.bot && e.alive && (v.owner === e.id || (v.occ && v.occ.includes(e.id)))) damage(e, 999, e, 'fall', false);
            respawn(v); continue;
          }
          if (v.pos.y < KILL_Y || v.wet > 2) { console.warn('Vehicle fell out of the world; last on the ground at [x, y, z]:', v.lastGround, v.name); v.wet = 0; respawn(v); }
        }
        if (simulated(v)) { drive(v, dt, v.dead ? parked : v === cur && locked ? Object.assign(input(), { reset: resetQ }) : v === cur ? idle : v.botDrv ? botInput(v, dt) : parked); hitWalls(v); tyreMarks(v); }
        else follow(v, dt);
      }
      resetQ = false;
      bumpVehicles();
      for (const v of list) if (simulated(v) && v.owner && !v.dead && !matchOver) runOver(v);
      for (const v of list) { suspension(v, dt); pose(v, dt); bodyMatrix(v); antennaTick(v, dt); fireTick(v, dt); smokeTick(v, dt); wheelTick(v, dt); }
      glowTick(dt);
      // Dying in a vehicle leaves it where it is (you come back at a spawn point, on foot)
      if (!P.alive) { if (cur) leave(true); if (ride) unride(true); }
      if (cur && cur.dead) { leave(true); note('Bail out! It\'s wrecked', 2); }
      if (ride && ride.dead) { unride(true); note('Bail out! It\'s wrecked', 2); }
      if (cur) { // the game still sees you where you're sitting
        const p = seatWorld(cur, 0); P.pos.set(p.x, p.y - 0.5, p.z); P.vel.copy(cur.vel); P.onGround = true;
      }
      if (holdE) {
        const h = holdE, v = h.v;
        if (!P.alive || cur || ride || v.dead || v.owner || v.occ[1] || nearest() !== v) holdE = null;
        else if (!keys.KeyE) { holdE = null; use(v); }
        else if ((h.t += dt) >= HOLD_E) { holdE = null; rideAlong(v, 1); note(NET.role === 'guest' || bots.length ? 'On the back of the motorcycle: a bot is coming to drive' : 'On the back of the motorcycle', 2.5); }
      }
      if (ride && wantOut && Math.hypot(ride.vel.x, ride.vel.z) < 8) unride(false);
      if (!ride) wantOut = false;
      if (ride) {
        if (ride.occ[rideSeat] !== me()) { ride = null; note('You were let out', 1.5); }
        else { const p = seatWorld(ride, rideSeat); P.pos.set(p.x, p.y - 0.5, p.z); P.vel.copy(ride.vel); P.onGround = true; }
      }
      const mine = cur || ride; // the engine plays for everyone aboard, whichever seat (and stops when you're let out, killed, or it's wrecked)
      if (mine !== S.want) { S.want = mine; if (mine) soundStart(mine); else soundStop(); }
      soundTick(); othersTick(dt);
    },
    block: blockBody,
    armorRay,
    // Someone sits in the truck or the jeep (behind its armour): how far above their position their head is (a seated body's position is half a metre under
    // the seat), else 0. The jeep's seats are lower in a lower cabin, so their heads are too
    // Someone at point o is behind the back of the jeep that id sits in (2026-12-06): from there nobody in it can be shot, not even through a rear side window
    behindJeep: (id, o) => { const v = list.find(v => v.key === 'jeep' && v.armInv && (v.owner === id || v.occ.includes(id))); return !!v && _ao.copy(o).applyMatrix4(v.armInv).z < JEEP_ARMOR[0][4]; },
    inArmour: id => { const v = list.find(v => v.model && v.kind === 'truck' && armorOf(v) && (v.owner === id || v.occ.includes(id))); return v ? (v.key === 'jeep' ? 1.3 : 1.45) : 0; },
    setModel,
    lampBeams, // the headlights that are on (headlights.js lights them at dusk and night)
    // For bots riding along (index.html's botRide): where seat k is in the world, where to get out of it, and a free seat to take (the front passenger's, else the back's)
    seatAt: seatWorld, seatFace, exitSpot: spotFor, passPose: PASS, fallOut,
    freeSeat: v => (v.seats.length > 1 && !v.occ[1] && !v.seats[1].blocked ? 1 : freeRear(v)),
    toggleLights: () => (cur ? (toggleLights(), true) : false), // L at the wheel (and the touch Light button)
    driving: () => cur,
    rearOf: v => lenOf(v) / 2 - midOf(v), // how far the back of the body is behind the vehicle's position
    lenOf,
    // Boxes round the body ({ c: centre, h: half sizes }, in the vehicle's frame)
    boxesOf: v => v.model ? v.model.boxes : [{ c: new V3(0, 1.1, 0), h: new V3((v.p.track + 0.1) / 2, 1, (v.p.wheelbase + 1) / 2) }],
    mouse(dx, dy) {
      if (!cur && !ride) return false;
      const inv = view === 'chase' ? -1 : 1; // the chase camera swings round you: mouse up takes it down (looking up past the vehicle); in the seat, up looks up
      camYaw -= dx * SENS * CTL.sens; camPitch = Math.max(-0.6, Math.min(0.9, camPitch - inv * dy * SENS * CTL.sens)); return true;
    },
    key(code) {
      if (!list.length) return false;
      if (code === 'KeyE') { // in or out; with no vehicle in reach E does its usual job (in Test Drive, nothing)
        if (cur) { leave(false); return true; } if (ride) { unride(false); return true; }
        const v = P.alive ? nearest() : null; if (!v) return false;
        if (v.kind === 'motorcycle' && !v.dead && !v.owner && !v.occ[1] && zoneOf(v) === 'driver') { holdE = { v, t: 0 }; return true; } // a tap rides it, a hold gets on the back (update)
        use(v); return true;
      }
      if ((cur || ride) && code === 'KeyV') { view = view === 'chase' ? 'seat' : 'chase'; camYaw = 0; camPitch = view === 'chase' ? CAM_PITCH : seatPitch(); return true; } // (each view starts from its own default)
      if (cur && code === 'KeyR') { resetQ = true; return true; }
      if (cur && code === 'KeyL') { toggleLights(); return true; } // the headlights (on foot, L is the flashlight)
      const gunKeys = ['KeyR', 'KeyF', 'KeyG', 'KeyQ', 'KeyX', 'Digit1', 'Digit2', 'Digit3', 'Digit4'];
      return (VEH.noGuns && gunKeys.includes(code)) || (!!cur && code === 'KeyC');
    },
    tab() { if (!list.length || !cur) return false; setTune(!tuneOpen, true); return true; },
    camera(dt) {
      if (!list.length) return;
      if (!cur && !ride) return; // on foot: your own eyes (the game's camera)
      const v = cur || ride, k0 = cur ? 0 : rideSeat; axes(v); // (the view stays where you leave it: it no longer settles back behind the vehicle)
      const fov = 72 + Math.min(14, Math.abs(v.speed || 0) * 0.25); if (camera.fov !== fov && !(ride && view === 'seat')) { camera.fov = fov; camera.updateProjectionMatrix(); } // (a passenger's own view: the game's, aiming down the sights)
      if (view === 'seat') { // the driver's eyes: open chassis, nothing in the way
        if (!v.armM) bodyMatrix(v);
        camera.position.copy(v.seats[k0].eye).applyMatrix4(v.armM); // (the same eyes you shoot from)
        camera.quaternion.setFromEuler(_ce.set(-v.pitch - v.susp.p, v.yaw, v.roll + v.susp.r, 'YXZ')).multiply(_cq.setFromEuler(_ce.set(camPitch, Math.PI + camYaw + v.seats[k0].yaw, 0, 'YXZ')));
        camera.updateMatrixWorld(); aimFromCamera(v, k0); return;
      }
      const dist = 3.6 + v.p.wheelbase * 1.1, h = 1.5 + v.p.wheelbase * 0.25, target = _ct.set(v.pos.x, v.pos.y + 0.9, v.pos.z);
      const y = v.yaw + camYaw, c = Math.cos(camPitch), want = _cw.set(target.x - Math.sin(y) * dist * c, target.y + h + Math.sin(camPitch) * dist, target.z - Math.cos(y) * dist * c);
      const dir = _cdir.copy(want).sub(target), len = dir.length(); dir.divideScalar(len);
      const hit = tgRay(target.x, target.y, target.z, dir.x, dir.y, dir.z, len); if (hit < len) want.copy(target).addScaledVector(dir, Math.max(1, hit - 0.4));
      const gy = groundAt(want.x, want.z, want.y + 1); if (gy !== null && want.y < gy + 0.5) want.y = gy + 0.5;
      if (![camPos.x, camPos.y, camPos.z, camLook.x].every(Number.isFinite)) { camPos.copy(want); camLook.copy(target); }
      camPos.lerp(want, 1 - Math.exp(-9 * dt)); camLook.lerp(target.addScaledVector(_f, 3), 1 - Math.exp(-14 * dt));
      camera.position.copy(camPos); camera.up.set(0, 1, 0); camera.lookAt(camLook); camera.updateMatrixWorld();
      aimFromCamera(v, k0);
    },
    after(dt) {
      hudTick();
      const noGun = VEH.noGuns && (cur || ride);
      for (const id of ['ammo', 'c1', 'c2', 'c3', 'c4']) { const e = $(id); if (e) setShown(e, 'vis', noGun ? 'hidden' : '', s => { e.style.visibility = s; }); }
      if (!list.length) return;
      for (const v of list) lampGlow(v);
      if (noGun) { vm.visible = false; knifeVM.visible = false; }
      // Your body: in Test Drive drawn on foot (third person); in a vehicle drawn in the chase view, hidden in your seat's view
      if (cur || ride) setSelf(view === 'chase'); // (on foot the game's own body view decides)
      for (const e of ents) if (e.rig) { // out of the driver's seat, the gun comes back and the arms straighten (a driver's are posed again below)
        if (!VEH.rides(e.id)) e.rig.seatRel = null; // (out of the seat: posed in full when back in one)
        e.rig.viewHid = false;
        if (e.rig.seatHid) { e.rig.seatHid = false; if (e.rig.gunVis) e.rig.gunVis.visible = true; }
        if (e.rig.ikBent && !(e.rig.seatRel && VEH.rides(e.id))) armsBack(e.rig); // (not a driver carried along as last posed: seat)
      }
      // A passenger holds the gun they have out, in either view (on foot, first person hides your own; the game swaps it as you change weapons: updateSelfView)
      if (ride && P.rig && P.rig.gunVis) P.rig.gunVis.visible = P.alive && !P.rig.hideHeld && view === 'chase'; // (in the seat's view it's the game's own, sights up)
      if ((cur || ride) && P.rig && P.rig.gear) P.rig.gear.visible = view === 'chase'; // the guns you carry show on your body in the chase view (not in your seat's view)
      if (cur && P.rig) seat(P.rig, P.rig.wrap, cur, dt, 0, P);
      if (ride && P.rig) seat(P.rig, P.rig.wrap, ride, dt, rideSeat, P);
      // Everyone else sits in their seats
      seatView();
      for (const v of list) v.occ.forEach((id, k) => {
        const who = k === 0 ? v.owner : id; if (!who || who === me()) return;
        const e = ents.find(x => x.id === who && x !== P); if (e && e.alive !== false && e.rig && e.mesh) seat(e.rig, e.mesh, v, dt, k, e); // (not the dead: their body's on the ground: fallOut)
      });
      // Riding a motorcycle in your own eyes, the one on the back isn't drawn (2026-12-06): you can't see behind you, and their arms and gun, aiming over
      // your head, came into view beside it (the kill cam still has them: viewHid)
      if (cur && view === 'seat' && cur.kind === 'motorcycle') cur.occ.forEach((id, k) => {
        const e = k > 0 && id && ents.find(x => x.id === id && x !== P); if (e && e.rig && e.mesh) { e.mesh.visible = false; e.rig.viewHid = true; }
      });
    },
    exit: () => (cur ? leave(true) : unride(true)),
    // Networking: the host's snapshot carries every vehicle; a guest's state message carries the one they drive
    // vh entry: [preset, driver, x, y, z, yaw, pitch, roll, vx, vy, vz, steer, status (1 wrecked; + 4 brake lights on, + 8 a burnout, + 16 headlights on, + 32 × how hurt, 0-15), who's in seat 1, seat 2, ...]
    netSnapshot: () => list.map(v => [v.key, v.owner || 0, ...stateOf(v).slice(1), (v.dead ? 1 : 0) + (v.brakeOn ? 4 : 0) + (burnOf(v) ? 8 : 0) + (v.lightsOn ? 16 : 0) + Math.round(hurt(v) * 15) * 32, ...v.occ.slice(1).map(o => o || 0)]),
    myState: () => (cur && simulated(cur) ? [...stateOf(cur), cur.brakeOn ? 1 : 0, cur.burning ? 1 : 0, cur.lightsOn ? 1 : 0] : null),
    applyNet(vh) {
      if (!Array.isArray(vh)) return;
      // Match the host's vehicles: rebuild from the first one that differs
      let k = 0; while (k < list.length && k < vh.length && Array.isArray(vh[k]) && list[k].key === vh[k][0]) k++;
      if (k < list.length) removeVehicles(list.slice(k));
      for (let j = k; j < vh.length; j++) { const s = vh[j]; if (Array.isArray(s) && PRESETS[s[0]]) make(s[0], +s[2] || 0, +s[4] || 0, +s[5] || 0); else break; }
      vh.forEach((s, i) => {
        const v = list[i]; if (!v || !Array.isArray(s)) return;
        const st = s[12] | 0;
        if ((st & 3) === 1 && !v.dead) VEH.wreck(v);
        else if (!(st & 1) && v.dead) revive(v); // (back as good as new)
        v.netDmg = ((st >> 5) & 15) / 15;
        if (v !== cur) { v.netBrake = !!(st & 4); v.netBurn = !!(st & 8); v.lightsOn = !!(st & 16); v.lightsSet = true; }
        for (let q = 1; q < v.seats.length; q++) if (!(v === ride && q === rideSeat)) v.occ[q] = s[12 + q] || null; // (our own seat stands until the host says otherwise)
        if (v === cur) return; // ours: we're the authority (the host says no with 'vdeny')
        v.owner = s[1] || null; setNet(v, [i, ...s.slice(2, 12)]);
      });
    },
    remoteState(r, s) { if (!Array.isArray(s)) return; const v = list[s[0] | 0]; if (v && v.owner === r.id) setNet(v, s); },
    welcome(r) { sendTo(r, { t: 'vpall', ps: list.map(v => v.p) }); },
    onLeave(r) { for (const v of list) v.occ.forEach((o, q) => { if (q && o === r.id) v.occ[q] = null; }); for (const v of list) if (v.owner === r.id) { v.owner = null; v.botDrv = null; if (v.net) { v.pos.set(v.net.x, v.net.y, v.net.z); v.vel.set(v.net.vx, 0, v.net.vz); } v.net = null; } },
    onGuestMsg(r, m) { // host side
      const v = list[m.i | 0];
      if (m.t === 'vreq' && v) { if ((!v.owner || v.owner === r.id) && !v.dead) { v.owner = r.id; v.net = null; } else sendTo(r, { t: 'vdeny', i: v.i }); }
      else if (m.t === 'vfree' && v && v.owner === r.id) { if (Array.isArray(m.s)) { setNet(v, m.s); v.pos.set(v.net.x, v.net.y, v.net.z); v.yaw = v.net.yaw; v.vel.set(v.net.vx, 0, v.net.vz); } v.owner = null; v.net = null; }
      else if (m.t === 'vp' && v && v.owner === r.id) { applyParams(v, m.p); broadcast({ t: 'vp', i: v.i, p: v.p }, r.conn); }
      else if (m.t === 'vride' && v) { const q = m.s | 0; if (q > 0 && q < v.seats.length && (!v.occ[q] || v.occ[q] === r.id) && !v.dead) v.occ[q] = r.id; else sendTo(r, { t: 'vdeny', i: v.i, ride: 1 }); }
      else if (m.t === 'vdmg' && v && !aboard(v, r)) damageV(v, Math.min(500, +m.d || 0), r); // a guest's shot (not into the vehicle they're in)
      else if (m.t === 'vstop' && v) pullOver(v); // a guest riding with a bot driver wants out
      else if (m.t === 'vunride' && v) { const q = m.s | 0; if (v.occ[q] === r.id) v.occ[q] = null; }
    },
    onHostMsg(m) { // guest side; true when handled
      if (m.t === 'vdeny') { const v = list[m.i | 0]; if (v && m.ride && v === ride) { if (v.occ[rideSeat] === me()) v.occ[rideSeat] = null; ride = null; note('Someone got there first', 2); } else if (v && v === cur) { leave(true); note('Someone got there first', 2); } return true; }
      if (m.t === 'vp') { const v = list[m.i | 0]; if (v && v !== cur) applyParams(v, m.p); return true; }
      if (m.t === 'vpall') { (m.ps || []).forEach((p, i) => applyParams(list[i], p)); return true; }
      return false;
    },
  });
})();
