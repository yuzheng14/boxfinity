import type { DrawerPart, MeshData } from './types.ts';

const grooveDepth = 0.6;
const minimumBase = 2.8;
const minimumSpan = 80;
const maximumPitch = 60;

function profile(size: number, rim: number) {
  const span = size - 2 * rim;
  const zones = span >= minimumSpan ? Math.ceil(span / maximumPitch) : 1;
  const points = [
    { position: rim, depth: 0 },
    { position: rim + grooveDepth, depth: 0 },
  ];
  for (let zone = 1; zone < zones; zone++) {
    const center = rim + (zone * span) / zones;
    // A V-groove narrows at 45° as print Z rises, including at the ends.
    points.push(
      { position: center - grooveDepth, depth: 0 },
      { position: center, depth: grooveDepth },
      { position: center + grooveDepth, depth: 0 },
    );
  }
  points.push({ position: size - rim - grooveDepth, depth: 0 }, { position: size - rim, depth: 0 });
  return points;
}

// Fill the recessed area, then stitch its flat boundary to the drawer shell.
export function addBottomGrooves(
  { vertices, triangles }: MeshData,
  part: DrawerPart,
  outerCorners: number[],
  outerCount: number,
) {
  const rim = Math.max(part.wall + 3, part.radius + 2, 6);
  const width = part.width - 2 * rim;
  const depth = part.depth - 2 * rim;
  if (part.base < minimumBase || Math.min(width, depth) < 4 || Math.max(width, depth) < minimumSpan)
    return false;

  const xs = profile(part.width, rim);
  const ys = profile(part.depth, rim);
  const start = vertices.length;
  const vertex = (x: number, y: number) => start + y * xs.length + x;
  const lastX = xs.length - 1;
  const lastY = ys.length - 1;
  const atRim = (x: number, y: number) => x === 0 || x === lastX || y === 0 || y === lastY;

  for (const [y, row] of ys.entries()) {
    for (const [x, column] of xs.entries()) {
      vertices.push([
        column.position,
        row.position,
        atRim(x, y) ? 0 : Math.max(column.depth, row.depth),
      ]);
    }
  }
  for (let y = 0; y < lastY; y++) {
    for (let x = 0; x < lastX; x++) {
      const a = vertex(x, y),
        b = vertex(x + 1, y),
        c = vertex(x + 1, y + 1),
        d = vertex(x, y + 1);
      const ac = vertices[a][2] + vertices[c][2],
        bd = vertices[b][2] + vertices[d][2];
      // The higher diagonal follows the taper at a groove end. The lower one
      // follows the seam between the two sloping surfaces at a crossing.
      if (atRim(x, y) || atRim(x + 1, y + 1) ? ac >= bd : ac <= bd) {
        triangles.push([a, d, c], [a, c, b]);
      } else {
        triangles.push([a, d, b], [b, d, c]);
      }
    }
  }

  // Each strip joins one straight grid edge to a section of the convex shell.
  // Share boundary indices on both sides so the exported mesh has no T-junctions.
  const sides = [
    xs.map((_, x) => vertex(lastX - x, lastY)),
    ys.map((_, y) => vertex(0, lastY - y)),
    xs.map((_, x) => vertex(x, 0)),
    ys.map((_, y) => vertex(lastX, y)),
  ];
  for (const [side, edge] of sides.entries()) {
    const end = outerCorners[(side + 1) % sides.length];
    for (let i = outerCorners[side]; i !== end; i = (i + 1) % outerCount)
      triangles.push([edge[0], (i + 1) % outerCount, i]);
    for (let i = 1; i < edge.length; i++) triangles.push([end, edge[i - 1], edge[i]]);
  }
  return true;
}
