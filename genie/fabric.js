import * as T from "three";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";

const swatches = import.meta.glob("./materials/*.webp", {
  eager: true,
  import: "default",
});
const fabricChromaBoosts = new WeakMap();

// Grade tone-mapped linear sRGB. Scaling the distance from neutral keeps
// luminance and hue direction stable. Limit the scale before channels clip.
const chromaShader = `
uniform float genieChromaBoost;
vec3 boostGenieChroma(vec3 color) {
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 chroma = color - luma;
  float above = max(max(chroma.r, chroma.g), chroma.b);
  float below = -min(min(chroma.r, chroma.g), chroma.b);
  float gamutScale = min((1.0 - luma) / max(above, 0.0001),
                         luma / max(below, 0.0001));
  return color + chroma * clamp(gamutScale - 1.0, 0.0, genieChromaBoost);
}`;
const applyChroma = `#include <tonemapping_fragment>
gl_FragColor.rgb = boostGenieChroma(gl_FragColor.rgb);`;

function gradeMaterial(material, boost) {
  fabricChromaBoosts.set(material, boost);
  const compileFabric = material.onBeforeCompile;
  const fabricKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compileFabric.call(material, shader, renderer);
    shader.uniforms.genieChromaBoost = { value: boost };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${chromaShader}`)
      .replace("#include <tonemapping_fragment>", applyChroma);
  };
  material.customProgramCacheKey = () => fabricKey + "|genie-chroma";
}

export async function createMaterials() {
  const loader = new T.TextureLoader();
  async function fabric(name, file, repeat, sheen, relief) {
    const map = await loader.loadAsync(
      swatches["./materials/" + file + ".webp"],
    );
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(...repeat);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    const mat = new T.MeshPhysicalMaterial({
      name,
      map,
      roughness: 0.93,
      sheen,
      sheenColor: 0xffeadc,
      sheenRoughness: 0.86,
      bumpMap: map,
      bumpScale: relief,
    });
    return mat;
  }
  const [blue, navy, ivory, red, gold] = await Promise.all([
    fabric("Sky fleece", "sky-blue-fleece", [3, 1.7], 0.26, 0.005),
    fabric("Navy pile", "navy-plush", [2.8, 1.7], 0.16, 0.003),
    fabric("Ivory plush", "ivory-fleece", [1.3, 1], 0.25, 0.003),
    fabric("Crimson felt", "crimson-felt", [2.8, 1.9], 0.13, 0.003),
    fabric("Gold braid", "gold-braid", [4, 0.25], 0.52, 0.0015),
  ]);
  blue.color.set(0xd1daff);
  navy.color.set(0xb7bce5);
  red.color.set(0xf2adc0);
  gold.color.set(0xffe3a0);
  blue.sheenColor.set(0x90bfff);
  navy.sheenColor.set(0x777eac);
  red.sheenColor.set(0xcb4962);
  gold.roughness = 0.51;
  gold.sheenColor.set(0xffc45d);
  // Grazing light scatters through the nap at the backlit edge of the plush.
  for (const material of [blue, navy, ivory, red]) {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
vec3 toRim = normalize(mat3(viewMatrix) * vec3(-0.85, 0.58, -0.65));
float backlight = smoothstep(-0.15, 0.88, dot(normal, toRim));
float grazing = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.7);
outgoingLight += vec3(1.0, 0.78, 0.68) * backlight * grazing * 0.90;
#include <opaque_fragment>`,
      );
    };
  }
  // The braid follows the long UV axis. Filter twisted-yarn relief at distance.
  gold.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `
#include <roughnessmap_fragment>
float yarnPhase = 100.0 * vMapUv.x + 7.0 * sin(6.283185 * vMapUv.y);
float resolved = 1.0 - smoothstep(0.25, 2.2, fwidth(yarnPhase));
roughnessFactor = clamp(roughnessFactor + 0.11 * sin(yarnPhase) * resolved,0.2,1.0);`,
    );
  };
  const felt = (name, color) =>
    new T.MeshStandardMaterial({ name, color, roughness: 0.9 });
  const satin = new T.MeshPhysicalMaterial({
    name: "Button satin",
    color: 0xfca51b,
    roughness: 0.36,
    metalness: 0.23,
    sheen: 0.43,
    sheenColor: 0xffcb6d,
    sheenRoughness: 0.45,
  });
  const materials = {
    blue,
    navy,
    ivory,
    red,
    gold,
    satin,
    eye: felt("Embroidered eye", 0x101736),
    thread: felt("Crimson topstitch", 0xf4555b),
    mouth: felt("Mouth lining", 0x6b132e),
    tongue: felt("Tongue", 0xff646e),
    piping: felt("Crimson thread", 0xc8233e),
    light: felt("Ivory thread", 0xfff4e7),
  };
  const boosts = {
    blue: 0.12,
    red: 0.12,
    thread: 0.12,
    piping: 0.12,
    gold: 0.08,
    satin: 0.08,
    navy: 0.05,
  };
  for (const [name, boost] of Object.entries(boosts)) {
    gradeMaterial(materials[name], boost);
  }
  return materials;
}
function seeded(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

// Static tapered ribbons actually extend beyond the toy silhouette. Each root
// uses the smooth surface normal and a tangent-plane groom in mesh-local space.
const strandVertex = `
attribute vec3 root, rootNormal;
attribute vec2 variation;
uniform float pileLength, pileWidth;
#ifdef MOUTH_MORPH
attribute vec3 relaxedOffset;
uniform float mouthRelax;
#endif
varying float along, edge, illumination;
void main(){
  float t=position.y;
  vec3 n=normalize(rootNormal);
  vec3 down=vec3(0.22,-1.0,0.12);
  vec3 tangent=down-n*dot(down,n);
  tangent=normalize(tangent+vec3(0.00001));
  vec3 crossFlow=cross(n,tangent);
  float a=variation.x*6.283185;
  vec3 flow=normalize(tangent*(0.72+0.4*cos(a))+crossFlow*0.95*sin(a));
  float length=pileLength*(0.62+0.85*variation.y);
  vec3 p=root+length*(n*(0.08+0.72*t-0.28*t*t)+flow*t+0.18*crossFlow*sin(t*3.14+a)*t);
  #ifdef MOUTH_MORPH
  p+=mouthRelax*relaxedOffset;
  #endif
  vec4 mv=modelViewMatrix*vec4(p,1.0);
  vec3 dir=normalize(normalMatrix*(n*(0.72-0.56*t)+flow));
  vec3 side=normalize(cross(dir,normalize(-mv.xyz))+vec3(0.0001));
  mv.xyz+=side*position.x*pileWidth*(1.0-0.88*t)*(0.7+variation.y*0.6);
  vec3 wn=normalize(mat3(modelMatrix)*n);
  float key=max(0.0,dot(wn,normalize(vec3(-2.,3.,3.))));
  float rim=max(0.0,dot(wn,normalize(vec3(-2.,2.,-2.))));
  illumination=0.57+0.48*key+0.35*rim+0.16*t+0.10*variation.y;
  along=t; edge=position.x;
  gl_Position=projectionMatrix*mv;
}`;
const strandFragment = `
uniform vec3 fiberColor;
varying float along, edge, illumination;
#ifdef GRADE_FLEECE
${chromaShader}
#endif
void main(){
  float coverage=(1.0-smoothstep(0.68,1.0,abs(edge)))*smoothstep(0.0,0.12,along);
  if(coverage<0.18)discard;
  gl_FragColor=vec4(fiberColor*illumination,coverage);
  #ifdef GRADE_FLEECE
  ${applyChroma}
  #else
  #include <tonemapping_fragment>
  #endif
  #include <colorspace_fragment>
}`;
export function addPile(
  mesh,
  { color, length, width, density },
  seed,
  materialIndex,
  fiberOffset,
) {
  let geometry = mesh.geometry;
  if (materialIndex !== undefined) {
    // A sleeve shares its vertices with the braid. Sample the felt faces only.
    geometry = new T.BufferGeometry();
    geometry.setAttribute("position", mesh.geometry.attributes.position);
    geometry.setAttribute("normal", mesh.geometry.attributes.normal);
    const indices = mesh.geometry.index.array;
    const selected = mesh.geometry.groups
      .filter((group) => group.materialIndex === materialIndex)
      .flatMap(({ start, count }) =>
        Array.from(indices.subarray(start, start + count)),
      );
    geometry.setIndex(selected);
  }
  const pos = geometry.attributes.position,
    idx = geometry.index;
  const tri = new T.Triangle();
  let area = 0;
  for (let i = 0; i < (idx?.count ?? pos.count); i += 3) {
    tri.setFromAttributeAndIndices(
      pos,
      ...[0, 1, 2].map((j) => (idx ? idx.getX(i + j) : i + j)),
    );
    area += tri.getArea();
  }
  const count = Math.ceil(area * density),
    random = seeded(seed);
  const sampler = new MeshSurfaceSampler({ geometry })
    .setRandomGenerator(random)
    .build();
  const roots = new Float32Array(count * 3),
    normals = new Float32Array(count * 3),
    vars = new Float32Array(count * 2);
  const p = new T.Vector3(),
    n = new T.Vector3();
  const uv = new T.Vector2();
  const offsets = fiberOffset && new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    sampler.sample(p, n, undefined, offsets ? uv : undefined);
    if (offsets) fiberOffset(uv.x, uv.y).toArray(offsets, i * 3);
    p.toArray(roots, i * 3);
    n.toArray(normals, i * 3);
    vars[i * 2] = random();
    vars[i * 2 + 1] = random();
  }
  const g = new T.InstancedBufferGeometry();
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [-1, 0, 0, 1, 0, 0, -1, 0.52, 0, 1, 0.52, 0, -1, 1, 0, 1, 1, 0],
      3,
    ),
  );
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]);
  g.setAttribute("root", new T.InstancedBufferAttribute(roots, 3));
  g.setAttribute("rootNormal", new T.InstancedBufferAttribute(normals, 3));
  g.setAttribute("variation", new T.InstancedBufferAttribute(vars, 2));
  if (offsets) g.setAttribute("relaxedOffset", new T.InstancedBufferAttribute(offsets, 3));
  g.instanceCount = count;
  geometry.computeBoundingSphere();
  g.boundingSphere = geometry.boundingSphere.clone();
  g.boundingSphere.radius += length * 2;
  const fabricMaterial =
    materialIndex === undefined ? mesh.material : mesh.material[materialIndex];
  const chromaBoost = fabricChromaBoosts.get(fabricMaterial);
  const defines = {};
  if (offsets) defines.MOUTH_MORPH = 1;
  if (chromaBoost) defines.GRADE_FLEECE = 1;
  const mat = new T.ShaderMaterial({
    name: "Groomed fleece GLSL",
    defines,
    uniforms: {
      fiberColor: { value: new T.Color(color) },
      genieChromaBoost: { value: chromaBoost ?? 0 },
      pileLength: { value: length },
      pileWidth: { value: width },
      mouthRelax: { value: 0 },
    },
    vertexShader: strandVertex,
    fragmentShader: strandFragment,
    side: T.DoubleSide,
    alphaToCoverage: true,
  });
  const fibers = new T.Mesh(g, mat);
  fibers.name = mesh.name + " fibers";
  mesh.add(fibers);
}
