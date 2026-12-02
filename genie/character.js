import * as T from "three";
import {
  vec,
  surface,
  sweep,
  sweepPoint,
  sweepProfile,
  loft,
  tube,
} from "./geometry.js";
import { addPile } from "./fabric.js";

const tau = 2 * Math.PI;
const ellipse = (x, y, z) => new T.SphereGeometry(1, 52, 36).scale(x, y, z);
const signed = (v, p) => Math.sign(v) * Math.abs(v) ** p;
const ring = (cx, cy, rx, ry, count = 64) =>
  Array.from({ length: count }, (_, i) => [
    cx + rx * Math.cos((tau * i) / count),
    cy + ry * Math.sin((tau * i) / count),
  ]);

export function createGenie(m, compact = false, clay = false) {
  const root = new T.Group();
  root.name = "Plush Bellhop Genie";
  const clayMat = new T.MeshStandardMaterial({
    color: 0xdacdc3,
    roughness: 0.96,
  });
  let seed = 713;
  const fiberStyles = new Map([
    [m.blue, [0x78b4f9, 0.016, 0.0014, 5400]],
    [m.navy, [0x242847, 0.019, 0.0013, 6000]],
    [m.ivory, [0xffeee5, 0.018, 0.0017, 5200]],
    [m.red, [0xac0d28, 0.008, 0.0011, 4000]],
  ]);
  function part(
    parent,
    name,
    geometry,
    material,
    position = [0, 0, 0],
    fuzzy = true,
    fiberOffset,
  ) {
    const multipleMaterials = Array.isArray(material);
    let displayMaterial = material;
    if (clay)
      displayMaterial = multipleMaterials
        ? material.map(() => clayMat)
        : clayMat;
    const mesh = new T.Mesh(geometry, displayMaterial);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    const f = fiberStyles.get(multipleMaterials ? material[0] : material);
    if (f && fuzzy && !clay)
      addPile(
        mesh,
        {
          color: f[0],
          length: f[1],
          width: f[2],
          density: f[3] * (compact ? 0.48 : 1),
        },
        seed++,
        multipleMaterials ? 0 : undefined,
        fiberOffset,
      );
    return mesh;
  }
  function group(parent, name, p) {
    const g = new T.Group();
    g.name = name;
    g.position.set(...p);
    parent.add(g);
    return g;
  }
  function pivot(parent, name, point, ...parts) {
    const joint = group(parent, name, point);
    for (const piece of parts) {
      piece.position.sub(joint.position);
      joint.add(piece);
    }
    return joint;
  }
  function ball(g, name, p, r, mat, tilt = 0, fuzzy = true) {
    const o = part(g, name, ellipse(...r), mat, p, fuzzy);
    o.rotation.z = tilt;
    return o;
  }
  function cord(g, name, coords, r, mat, closed = false) {
    return part(
      g,
      name,
      tube(
        coords.map((p) => vec(...p)),
        r,
        closed,
      ),
      mat,
      [0, 0, 0],
      false,
    );
  }
  function lofted(g, name, profile, mat) {
    return part(g, name, loft(profile), mat);
  }
  function swept(g, name, points, mat) {
    return part(g, name, sweep(points), mat);
  }
  // Head surface and its inverse share the same cheek profile. All embroidery
  // and the inset mouth follow the underlying face, including on the far side.
  const head = group(root, "Portrait", [0.005, 2.59, 0.02]);
  head.rotation.z = 0.16;
  const cheek = (y) => 1 + 0.055 * Math.exp(-((y + 0.33) ** 2) / 0.065);
  function section(y) {
    return Math.pow(Math.max(0, 1 - Math.pow(Math.abs(y / 0.91), 2.3)), 0.43);
  }
  function faceZ(x, y) {
    const r = Math.max(0.001, section(y)),
      h = x / (0.99 * r * cheek(y));
    return (
      0.79 *
      r *
      Math.pow(Math.max(0.0001, 1 - Math.pow(Math.abs(h), 2.18)), 1 / 2.18)
    );
  }
  function headPoint(a, y) {
    const r = section(y);
    return vec(
      0.99 * r * cheek(y) * signed(Math.sin(a), 0.918),
      y,
      0.79 * r * signed(Math.cos(a), 0.918),
    );
  }
  function templeAngle(y) {
    const underBrim = Math.exp(-(((y - 0.4) / 0.27) ** 2));
    const sideburn = Math.exp(-(((y - 0.045) / 0.105) ** 2));
    const aboveEar = T.MathUtils.smoothstep(y, -0.19, 0.045);
    return 1.53 - 0.21 * aboveEar - 0.15 * underBrim - 0.085 * sideburn;
  }

  // Both fabrics share the head contour, including their normals at the seam.
  // Each pile is sampled on its own panel, with no blue layer behind the navy.
  function headPanel(name, material, angleAt) {
    const columns = 88;
    const rows = 80;
    const heightAt = (v) => 0.91 * Math.sin((v - 0.5) * Math.PI);
    const geometry = surface(rows, columns, (u, v) => {
      const y = heightAt(v);
      return headPoint(angleAt(u, templeAngle(y)), y);
    });
    const normals = geometry.attributes.normal;
    for (let row = 0; row <= rows; row++) {
      const y = heightAt(row / rows);
      const edge = templeAngle(y);
      for (let col = 0; col <= columns; col++) {
        const angle = angleAt(col / columns, edge);
        const along = headPoint(angle + 0.001, y).sub(
          headPoint(angle - 0.001, y),
        );
        const up = headPoint(angle, Math.min(0.91, y + 0.001)).sub(
          headPoint(angle, Math.max(-0.91, y - 0.001)),
        );
        const normal =
          row === 0 || row === rows
            ? vec(0, Math.sign(y), 0)
            : along.cross(up).normalize();
        normals.setXYZ(row * (columns + 1) + col, normal.x, normal.y, normal.z);
      }
    }
    part(head, name, geometry, material);
  }
  headPanel("Blue padded face", m.blue, (u, edge) => (2 * u - 1) * edge);
  headPanel(
    "Navy back and temples",
    m.navy,
    (u, edge) => edge + (tau - 2 * edge) * u,
  );
  for (const s of [-1, 1]) {
    const ear = group(head, "Folded ear " + s, [s * 0.88, -0.12, 0.19]);
    ear.scale.set(1.22, 1.53, 1.34);
    ear.rotation.y = s * 0.32;
    const g = sweep([
      [0, -0.04, 0, 0.14, 0.105],
      [s * 0.1, -0.032, 0.012, 0.148, 0.104],
      [s * 0.22, 0.012, 0.014, 0.114, 0.081],
      [s * 0.34, 0.096, 0.018, 0.069, 0.052],
      [s * 0.406, 0.155, 0.02, 0.012, 0.013],
      [s * 0.408, 0.158, 0.02, 0.001, 0.001],
    ]);
    part(ear, "Ear fleece " + s, g, m.blue);
    swept(
      ear,
      "Inner ear fold " + s,
      [
        [s * 0.032, -0.052, 0.101, 0.007, 0.006],
        [s * 0.115, -0.0, 0.111, 0.043, 0.037],
        [s * 0.225, 0.062, 0.084, 0.034, 0.031],
        [s * 0.335, 0.113, 0.052, 0.002, 0.002],
      ],
      m.blue,
    );
  }
  const cap = group(head, "Bellhop cap", [-0.055, 0.63, -0.055]);
  cap.rotation.z = 0.105;
  cap.rotation.x = -0.24;
  cap.scale.set(1.14, 1.52, 1.17);
  lofted(
    cap,
    "Red felt crown",
    [
      [-0.09, 0.02, 0.02],
      [-0.086, 0.72, 0.59],
      [-0.046, 0.882, 0.713],
      [0.01, 0.902, 0.727],
      [0.19, 0.884, 0.715],
      [0.305, 0.871, 0.7],
      [0.35, 0.84, 0.674],
      [0.398, 0.77, 0.615],
      [0.426, 0.58, 0.49],
      [0.435, 0.001, 0.001],
    ],
    m.red,
  );
  function band(g, name, y, rx, rz, h, mat) {
    return lofted(
      g,
      name,
      [
        [y - h / 2, rx - 0.014, rz - 0.014],
        [y - h * 0.36, rx, rz],
        [y + h * 0.3, rx, rz],
        [y + h / 2, rx - 0.013, rz - 0.013],
      ],
      mat,
    );
  }
  function runningStitch(parent, name, height, radiusX, radiusZ, count) {
    const stitch = new T.SphereGeometry(1, 8, 6);
    const thread = new T.InstancedMesh(
      stitch,
      clay ? clayMat : m.thread,
      count,
    );
    thread.name = name;
    const placement = new T.Object3D();
    const along = vec(1, 0, 0);
    for (let i = 0; i < count; i++) {
      const a = (tau * i) / count;
      const tangent = vec(radiusX * Math.cos(a), 0, -radiusZ * Math.sin(a));
      placement.position.set(
        radiusX * Math.sin(a),
        height,
        radiusZ * Math.cos(a),
      );
      placement.scale.set(
        ((tangent.length() * tau) / count) * 0.35,
        0.0045,
        0.0045,
      );
      placement.quaternion.setFromUnitVectors(along, tangent.normalize());
      placement.updateMatrix();
      thread.setMatrixAt(i, placement.matrix);
    }
    parent.add(thread);
  }
  runningStitch(cap, "Crown seam stitches", 0.335, 0.865, 0.696, 96);
  band(cap, "Lower gold hat band", -0.004, 0.913, 0.739, 0.048, m.gold);
  band(cap, "Upper gold hat band", 0.093, 0.907, 0.733, 0.049, m.gold);
  band(cap, "Stitched crown piping", 0.34, 0.863, 0.694, 0.045, m.piping);
  const topknot = swept(
    head,
    "Swept stuffed topknot",
    [
      [0.07, 0.88, -0.24, 0.1, 0.15],
      [0.01, 1.085, -0.26, 0.26, 0.25],
      [-0.22, 1.245, -0.27, 0.3, 0.26],
      [-0.49, 1.235, -0.27, 0.303, 0.27],
      [-0.71, 1.12, -0.265, 0.26, 0.235],
      [-0.93, 0.99, -0.255, 0.182, 0.17],
      [-1.11, 0.965, -0.24, 0.166, 0.15],
      [-1.238, 1.055, -0.23, 0.081, 0.07],
      [-1.26, 1.15, -0.23, 0.001, 0.001],
    ],
    m.navy,
  );
  topknot.scale.set(1.31, 1.34, 1.48);
  topknot.position.set(0.035, -0.32, -0.04);
  const ponytail = pivot(head, "Ponytail pivot", [0.127, 0.859, -0.395], topknot);
  function embroidery(name, xy, width) {
    const p = xy.map(([x, y], i) => [
      x,
      y,
      faceZ(x, y) + 0.014,
      i === 0 || i === xy.length - 1 ? 0.003 : width,
      i === 0 || i === xy.length - 1 ? 0.003 : width * 0.65,
    ]);
    return swept(head, name, p, m.navy);
  }
  const winkPath = [
    [-0.56, 0.014],
    [-0.511, 0.069],
    [-0.428, 0.1],
    [-0.347, 0.098],
    [-0.27, 0.064],
    [-0.218, 0.016],
  ];
  const leftLid = embroidery(
    "Winking eye",
    winkPath,
    0.034,
  );
  const rightLid = embroidery("Right closed eye", winkPath.map(([x, y]) => [-x - 0.035, y + 0.035]), 0.028);
  rightLid.visible = false;
  const leftBrow = embroidery(
    "Left embroidered brow",
    [
      [-0.57, 0.29],
      [-0.505, 0.334],
      [-0.412, 0.35],
      [-0.322, 0.332],
      [-0.243, 0.277],
    ],
    0.03,
  );
  const rightBrow = embroidery(
    "Right embroidered brow",
    [
      [0.287, 0.306],
      [0.327, 0.36],
      [0.394, 0.394],
      [0.459, 0.384],
      [0.49, 0.35],
    ],
    0.024,
  );
  function openEye(name, x, y, width, depth) {
    const eye = group(head, name, [x, y, faceZ(x, y) + 0.015]);
    const oval = ball(eye, "Oval embroidery", [0, 0, 0], [width, 0.185, 0.039], m.eye, -0.035);
    oval.rotation.y = depth;
    ball(eye, "Stitched glint", [-0.026, 0.076, 0.035], [0.031, 0.041, 0.012], m.light);
    return { eye, x, y };
  }
  const eyes = [openEye("Left eye", -0.39, 0.073, 0.103, -0.28), openEye("Right eye", 0.354, 0.115, 0.098, 0.28)];
  eyes[0].eye.visible = false;
  const contour = (pts) =>
    new T.CatmullRomCurve3(
      pts.map(([x, y]) => vec(1.22 * x, (y + 0.45) * 1.18 - 0.415, 0)),
      true,
      "catmullrom",
      0.45,
    );
  const outer = contour([
    [-0.333, -0.405],
    [-0.29, -0.31],
    [-0.17, -0.274],
    [-0.035, -0.284],
    [0.08, -0.297],
    [0.215, -0.269],
    [0.31, -0.295],
    [0.356, -0.408],
    [0.319, -0.565],
    [0.226, -0.66],
    [0.062, -0.704],
    [-0.125, -0.683],
    [-0.266, -0.598],
    [-0.331, -0.492],
  ]);
  const inner = contour([
    [-0.162, -0.376],
    [-0.14, -0.363],
    [-0.084, -0.376],
    [-0.012, -0.389],
    [0.071, -0.389],
    [0.141, -0.371],
    [0.196, -0.356],
    [0.195, -0.418],
    [0.157, -0.498],
    [0.097, -0.553],
    [0.023, -0.571],
    [-0.051, -0.55],
    [-0.116, -0.487],
    [-0.147, -0.426],
  ]);
  // Build the blue muzzle around a physical opening and set its lining behind the lip.
  function faceSurface(name, sample, mat, area = () => 1) {
    const g = surface(20, 88, sample);
    // Contours run clockwise on the face. Orient faces toward the viewer.
    const n = g.attributes.normal;
    let avg = 0;
    for (let i = 0; i < n.count; i++) avg += n.getZ(i);
    if (avg < 0) {
      const ix = g.index.array;
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i];
        ix[i] = ix[i + 1];
        ix[i + 1] = a;
      }
      g.computeVertexNormals();
    }
    const offset = (u, v) => {
      const p = sample(u, v);
      const y = T.MathUtils.lerp(p.y, -0.44, 0.48 * area(v));
      return vec(0, y - p.y, faceZ(p.x, y) - faceZ(p.x, p.y));
    };
    const relaxed = g.clone();
    const position = relaxed.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < position.count; i++) {
      const delta = offset(uv.getX(i), uv.getY(i));
      position.setXYZ(i, position.getX(i), position.getY(i) + delta.y, position.getZ(i) + delta.z);
    }
    relaxed.computeVertexNormals();
    g.morphAttributes.position = [position];
    g.morphAttributes.normal = [relaxed.attributes.normal];
    return part(head, name, g, mat, [0, 0, 0], true, offset);
  }
  const muzzle = faceSurface(
    "Stuffed muzzle with smile opening",
    (u, t) => {
      const p = outer.getPoint(u % 1).lerp(inner.getPoint(u % 1), t);
      p.z =
        faceZ(p.x, p.y) +
        0.024 +
        0.078 * Math.sin(t * Math.PI * 0.86) +
        0.046 * t;
      return p;
    },
    m.blue,
    (v) => v * v,
  );
  const lining = faceSurface(
    "Recessed mouth lining",
    (u, t) => {
      const p = inner.getPoint(u % 1).lerp(vec(0.021, -0.451, 0), t);
      p.z = faceZ(p.x, p.y) + 0.04 + 0.066 * Math.pow(1 - t, 5);
      return p;
    },
    m.mouth,
  );
  const tongueShape = contour(ring(0.023, -0.518, 0.109, 0.049));
  const tongue = faceSurface(
    "Coral tongue",
    (u, t) => {
      const p = tongueShape.getPoint(u % 1).lerp(vec(0.028, -0.495, 0), t);
      p.z = faceZ(p.x, p.y) + 0.061 + 0.01 * Math.sin(Math.PI * t);
      return p;
    },
    m.tongue,
  );
  const border = Array.from({ length: 80 }, (_, i) => {
    const p = outer.getPoint(i / 80);
    return [p.x, p.y, faceZ(p.x, p.y) + 0.032];
  });
  cord(head, "Navy goatee cord", border, 0.051, m.navy, true);
  swept(
    head,
    "Pointed goatee",
    [
      [0.035, -0.65, faceZ(0.035, -0.65) + 0.042, 0.012, 0.013],
      [0.055, -0.69, faceZ(0.055, -0.69) + 0.049, 0.101, 0.052],
      [0.052, -0.745, faceZ(0.052, -0.745) + 0.047, 0.073, 0.045],
      [0.035, -0.802, faceZ(0.035, -0.802) + 0.039, 0.028, 0.024],
      [0.008, -0.815, faceZ(0.008, -0.815) + 0.03, 0.001, 0.001],
    ],
    m.navy,
  );
  const body = group(root, "Bellhop uniform", [0.008, 0, 0]);
  body.rotation.z = -0.085;
  body.scale.set(1.09, 1.03, 1.14);
  const jacket = lofted(
    body,
    "Tailored jacket",
    [
      [0.7, 0.001, 0.001],
      [0.71, 0.54, 0.385],
      [0.743, 0.7, 0.475],
      [0.798, 0.745, 0.494],
      [1.08, 0.766, 0.52],
      [1.44, 0.746, 0.518],
      [1.69, 0.684, 0.486],
      [1.84, 0.575, 0.4],
      [1.916, 0.34, 0.275],
      [1.926, 0.001, 0.001],
    ],
    m.red,
  );
  runningStitch(body, "Jacket hem stitches", 0.8, 0.748, 0.498, 86);
  band(body, "Raised jacket hem", 0.776, 0.744, 0.497, 0.041, m.piping);
  cord(
    body,
    "Rear jacket seam",
    [
      [0, 0.79, -0.497],
      [0, 1.06, -0.521],
      [0, 1.43, -0.52],
      [0, 1.67, -0.491],
      [0, 1.84, -0.406],
    ],
    0.008,
    m.piping,
  );
  cord(
    body,
    "Overlapping coat placket",
    [
      [-0.2, 0.795, 0.487],
      [-0.18, 1.09, 0.511],
      [-0.176, 1.4, 0.506],
      [-0.15, 1.655, 0.485],
      [-0.098, 1.746, 0.455],
      [0.162, 1.85, 0.398],
    ],
    0.014,
    m.piping,
  );
  cord(
    body,
    "Gold collar",
    [
      [-0.33, 1.85, 0.33],
      [-0.16, 1.806, 0.423],
      [0.006, 1.77, 0.454],
      [0.17, 1.814, 0.42],
      [0.33, 1.86, 0.33],
    ],
    0.032,
    m.gold,
  );
  for (const [row, y, z] of [
    [1, 1.565, 0.506],
    [2, 1.28, 0.521],
    [3, 0.987, 0.515],
  ]) {
    for (const [side, x] of [
      ["left", -0.02],
      ["right", 0.312],
    ]) {
      const btn = ball(
        body,
        "Button " + row + " " + side,
        [x, y, z * Math.sqrt(1 - (x / 0.75) ** 2)],
        [0.094, 0.09, 0.051],
        m.satin,
      );
      btn.rotation.y = x * 0.72;
    }
  }
  function sleeveWithCuff(name, points) {
    const { spine, frame } = sweepProfile(points);
    const length = spine.getLength();
    const columns = 52;
    const sections = [
      { end: length - 0.222, material: 0 },
      { end: length - 0.166, material: 1 },
      { end: length - 0.118, material: 0 },
      { end: length - 0.062, material: 1 },
      { end: length - 0.023, material: 0 },
      { end: length, material: 0 },
    ];
    const frames = [frame(0)];
    let start = 0;
    for (const section of sections) {
      const rows = Math.max(5, Math.ceil((section.end - start) / 0.013));
      section.firstRow = frames.length - 1;
      section.rows = rows;
      for (let row = 1; row <= rows; row++) {
        const fraction = row / rows;
        const distance = T.MathUtils.lerp(start, section.end, fraction);
        const ring = frame(spine.getUtoTmapping(distance / length));
        const relief =
          section.material === 1
            ? 0.007 * Math.sin(Math.PI * fraction) ** 2
            : 0;
        const turnIn =
          0.7 + 0.3 * T.MathUtils.smootherstep(length - distance, 0, 0.023);
        ring.radii.multiplyScalar(turnIn).addScalar(relief);
        frames.push(ring);
      }
      start = section.end;
    }
    const rows = frames.length - 1;
    const geometry = surface(rows, columns, (u, v) =>
      sweepPoint(frames[Math.round(v * rows)], u),
    );
    for (const section of sections) {
      geometry.addGroup(
        section.firstRow * columns * 6,
        section.rows * columns * 6,
        section.material,
      );
    }
    return {
      mesh: part(body, name, geometry, [m.red, m.gold]),
      wrist: frame(1),
    };
  }

  const raised = sleeveWithCuff("Raised sleeve and cuff", [
    [0.47, 1.745, -0.04, 0.13, 0.16],
    [0.655, 1.67, -0.016, 0.253, 0.243],
    [0.824, 1.79, 0.01, 0.238, 0.23],
    [1.004, 1.98, 0.053, 0.221, 0.217],
    [1.154, 2.18, 0.082, 0.209, 0.2],
    [1.292, 2.385, 0.11, 0.19, 0.18],
  ]);
  const bent = sleeveWithCuff("Bent sleeve and cuff", [
    [-0.47, 1.758, -0.04, 0.148, 0.15],
    [-0.675, 1.65, -0.004, 0.228, 0.22],
    [-0.87, 1.39, 0.04, 0.244, 0.237],
    [-1.07, 1.34, 0.19, 0.23, 0.218],
    [-1.16, 1.42, 0.358, 0.205, 0.2],
    [-1.205, 1.55, 0.431, 0.196, 0.189],
  ]);

  function shoulderPad(name, sleeve, x, z, width, depth) {
    // Project the pad's footprint onto the sleeve and jacket in body space.
    // The lower half sinks into the felt, so the raised edge stays supported.
    const down = new T.Raycaster(vec(0, 2.5, 0), vec(0, -1, 0));
    // Sample local geometry before placing it under the body's transform.
    const supports = [jacket, sleeve.mesh].map(
      (mesh) => new T.Mesh(mesh.geometry, mesh.material),
    );
    const columns = 48;
    const rows = 28;
    const underside = [];
    for (let row = 0; row <= rows / 2; row++) {
      const radius = Math.sin((Math.PI * row) / rows);
      for (let col = 0; col <= columns; col++) {
        const angle = (tau * col) / columns;
        const px = x + width * radius * Math.cos(angle);
        const pz = z + depth * radius * Math.sin(angle);
        down.ray.origin.set(px, 2.5, pz);
        const [contact] = down.intersectObjects(supports, false);
        underside.push(vec(px, contact.point.y, pz));
      }
    }
    const geometry = surface(
      rows,
      columns,
      (u, v) => {
        const ring = Math.round(rows * Math.min(v, 1 - v));
        const p =
          underside[ring * (columns + 1) + Math.round(u * columns)].clone();
        const height = -Math.cos(Math.PI * v);
        p.y += 0.002 + height * (v < 0.5 ? 0.042 : 0.083);
        return p;
      },
      true,
    );
    return part(body, name, geometry, m.satin);
  }
  const raisedPad = shoulderPad("Raised shoulder epaulette", raised, 0.752, -0.012, 0.136, 0.185);
  const bentPad = shoulderPad("Bent shoulder epaulette", bent, -0.89, 0.02, 0.119, 0.141);

  function glove(name, { center, tangent, across, depth }, scale, lean = 0) {
    const g = group(
      body,
      name,
      center.clone().addScaledVector(tangent, 0.076).toArray(),
    );
    g.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(across.clone().negate(), tangent, depth),
    );
    g.rotateX(lean);
    g.scale.setScalar(scale);
    // A tapered fabric wrist fills the rolled rim beneath the padded hand.
    ball(g, name + " wrist", [0, -0.069, 0], [0.126, 0.145, 0.12], m.ivory);
    return g;
  }
  const wave = glove("Waving glove", raised.wrist, 1.33);
  wave.scale.setScalar(1.33);
  // A stitched mitten with individual fingers seated well inside the padded palm.
  ball(wave, "Open palm", [0, 0.084, 0], [0.225, 0.208, 0.13], m.ivory);
  const fingers = [
    [-0.205, 0.174, 0.03, 0.083, 0.142, 0.087, 0.59],
    [-0.127, 0.313, 0, 0.083, 0.168, 0.083, 0.19],
    [-0.011, 0.346, -0.016, 0.085, 0.183, 0.084, 0.02],
    [0.112, 0.318, -0.021, 0.08, 0.162, 0.077, -0.17],
    [0.196, 0.242, -0.018, 0.068, 0.127, 0.072, -0.32],
  ];
  for (const [i, f] of fingers.entries())
    ball(
      wave,
      "Padded finger " + i,
      f.slice(0, 3),
      f.slice(3, 6),
      m.ivory,
      f[6],
    );
  const fist = glove("Tucked glove", bent.wrist, 1.23, -0.16);
  ball(fist, "Soft fist", [0, 0.069, 0], [0.206, 0.222, 0.167], m.ivory);
  ball(
    fist,
    "Folded knuckles",
    [-0.009, 0.133, 0.068],
    [0.164, 0.126, 0.105],
    m.ivory,
    -0.21,
  );
  ball(
    fist,
    "Folded thumb",
    [0.127, 0.051, 0.117],
    [0.081, 0.114, 0.087],
    m.ivory,
    -0.62,
  );
  const waveWrist = pivot(body, "Waving wrist pivot", raised.wrist.center.toArray(), wave);
  const fistWrist = pivot(body, "Tucked wrist pivot", bent.wrist.center.toArray(), fist);
  const waveShoulder = pivot(body, "Raised shoulder pivot", [0.47, 1.745, -0.04], raised.mesh, raisedPad, waveWrist);
  const fistShoulder = pivot(body, "Bent shoulder pivot", [-0.47, 1.758, -0.04], bent.mesh, bentPad, fistWrist);
  const tailMesh = swept(
    root,
    "Floating curled tail",
    [
      [0.027, 0.921, -0.012, 0.405, 0.34],
      [0.05, 0.736, -0.002, 0.586, 0.404],
      [-0.01, 0.504, 0.006, 0.558, 0.385],
      [-0.26, 0.306, 0.006, 0.452, 0.34],
      [-0.59, 0.205, -0.03, 0.35, 0.276],
      [-0.9, 0.066, -0.13, 0.257, 0.211],
      [-1.12, -0.122, -0.269, 0.16, 0.143],
      [-1.215, -0.292, -0.37, 0.113, 0.082],
      [-1.212, -0.367, -0.404, 0.064, 0.048],
      [-1.197, -0.397, -0.415, 0.001, 0.001],
    ],
    m.blue,
  );
  const tail = pivot(root, "Tail pivot", [0.027, 0.921, -0.012], tailMesh);
  const mouthPile = muzzle.children[0]?.material.uniforms.mouthRelax;
  root.rig = {
    head, body, ponytail, tail, eyes, faceZ,
    lids: [leftLid, rightLid], brows: [leftBrow, rightBrow],
    waveWrist, fistWrist, waveShoulder, fistShoulder,
    relaxMouth(value) {
      for (const mesh of [muzzle, lining, tongue]) mesh.morphTargetInfluences[0] = value;
      if (mouthPile) mouthPile.value = value;
    },
  };
  return root;
}
