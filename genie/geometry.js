import * as T from "three";

export const vec = (x, y, z) => new T.Vector3(x, y, z);
export function surface(rows, columns, sample, reverse = false) {
  const pos = [],
    uv = [],
    indices = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      const u = i / columns,
        v = j / rows;
      pos.push(...sample(u, v).toArray());
      uv.push(u, v);
      if (i < columns && j < rows) {
        const a = j * (columns + 1) + i,
          b = a + 1,
          c = a + columns + 1,
          d = c + 1;
        indices.push(...(reverse ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  // Join duplicate UV-seam normals on surfaces closed around U.
  const n = g.attributes.normal,
    p = g.attributes.position;
  for (let j = 0; j <= rows; j++) {
    const a = j * (columns + 1),
      b = a + columns;
    if (
      new T.Vector3()
        .fromBufferAttribute(p, a)
        .distanceToSquared(new T.Vector3().fromBufferAttribute(p, b)) > 1e-9
    )
      continue;
    const normal = new T.Vector3()
      .fromBufferAttribute(n, a)
      .add(new T.Vector3().fromBufferAttribute(n, b))
      .normalize();
    n.setXYZ(a, normal.x, normal.y, normal.z);
    n.setXYZ(b, normal.x, normal.y, normal.z);
  }
  return g;
}
const curve = (points) =>
  new T.CatmullRomCurve3(points, false, "catmullrom", 0.45);
export function sweepProfile(points) {
  const spine = curve(points.map((p) => vec(...p.slice(0, 3))));
  const widths = curve(points.map((p) => vec(p[3], p[4], 0)));

  function frame(t) {
    const center = spine.getPoint(t);
    const tangent = spine.getTangent(t);
    const across = vec(0, 0, 1).cross(tangent).normalize();
    const depth = tangent.clone().cross(across).normalize();
    const radii = widths.getPoint(t);
    return { center, tangent, across, depth, radii };
  }

  return { spine, frame };
}
export function sweepPoint({ center, across, depth, radii }, u) {
  const angle = 2 * Math.PI * u;
  return center
    .clone()
    .addScaledVector(across, Math.max(0.0001, radii.x) * Math.cos(angle))
    .addScaledVector(depth, Math.max(0.0001, radii.y) * Math.sin(angle));
}
export function sweep(points, columns = 40) {
  const { frame } = sweepProfile(points);
  const rows = (points.length - 1) * 8;
  const frames = Array.from({ length: rows + 1 }, (_, row) =>
    frame(row / rows),
  );
  return surface(rows, columns, (u, v) =>
    sweepPoint(frames[Math.round(v * rows)], u),
  );
}
export function loft(profile) {
  const c = curve(profile.map((p) => vec(p[0], p[1], p[2])));
  return surface((profile.length - 1) * 6, 80, (u, t) => {
    const p = c.getPoint(t),
      a = 2 * Math.PI * u;
    return vec(p.y * Math.sin(a), p.x, p.z * Math.cos(a));
  });
}
export const tube = (points, r, closed = false) =>
  new T.TubeGeometry(
    new T.CatmullRomCurve3(points, closed, "catmullrom", 0.45),
    Math.max(24, points.length * 3),
    r,
    10,
    closed,
  );
