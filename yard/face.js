import data from "./head.json";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import one from "./textures/heads-1.jpg";
import two from "./textures/heads-2.jpg";
import three from "./textures/heads-3.jpg";
import { haircut } from "./hair.js";

const atlases = await Promise.all(
  [one, two, three].map(async (url) => {
    const map = await new T.TextureLoader().loadAsync(url);
    map.colorSpace = T.SRGBColorSpace;
    return map;
  }),
);
const head = new T.BufferGeometry();
head.setAttribute(
  "position",
  new T.Float32BufferAttribute(
    data.xyz.map((n) => n / 10000),
    3,
  ),
);
// The cropped source mesh has ragged triangles at the bottom of the neck.
const tris = [];
for (let i = 0; i < data.faces.length; i += 3) {
  const tri = data.faces.slice(i, i + 3);
  if (tri.every((n) => data.xyz[n * 3 + 1] > 15720)) tris.push(...tri);
}
head.setIndex(tris);
// Close the original eye openings so eyelids and pupils share one projection.
const eyes = [-1, 1].map((s) => {
  const g = new T.SphereGeometry(0.016, 16, 12).translate(
    s * 0.03195,
    1.708,
    0.0847,
  );
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  return g;
});
const template = mergeGeometries([head, ...eyes]);
const { smoothstep, clamp } = T.MathUtils;
export function portrait(p) {
  return ({ attachSkinned, xf, bones }) => {
    const hair = haircut(p);
    const g = mergeGeometries([template, hair]),
      pos = g.attributes.position;
    const uv = [],
      weights = [],
      indices = [],
      influence = [];
    const [cx, eye, span, nose, mouth, chin] = p.landmarks;
    const cell = p.tile % 5;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i),
        dx = Math.abs(x);
      if (i >= template.attributes.position.count) {
        // Sample the crown rather than stretching the forehead into the hair.
        const tx = 256 + 680 * x + 115 * z;
        const ty =
          (p.tile < 5 ? 60 : 69) + clamp(420 * (1.786 - y) + 95 * z, -21, 26);
        uv.push(
          ((cell % 3) * 512 + tx) / 1536,
          1 - (Math.floor(cell / 3) * 512 + ty) / 1024,
        );
        influence.push(0, 1, 0);
        indices.push(bones.head.i, 0, 0, 0);
        weights.push(1, 0, 0, 0);
        continue;
      }
      // Project in the undeformed bind pose. Piecewise vertical scale keeps
      // the features registered while the jaw and cheeks change shape.
      const py =
        y > 1.658
          ? eye + ((1.708 - y) * (nose - eye)) / 0.05
          : y > 1.633
            ? nose + ((1.658 - y) * (mouth - nose)) / 0.025
            : mouth + ((1.633 - y) * (chin - mouth)) / 0.049;
      const px = cx + (x * span) / 0.0639;
      uv.push(
        ((cell % 3) * 512 + clamp(px, 4, 508)) / 1536,
        1 - (Math.floor(cell / 3) * 512 + clamp(py, 4, 508)) / 1024,
      );
      const front = smoothstep(z, 0.029, 0.076);
      const edge = 1 - smoothstep(dx, 0.053, 0.072);
      const mask =
        front *
        edge *
        smoothstep(y, 1.58, 1.601) *
        (1 - smoothstep(y, 1.765, 1.8));
      const sockets =
        front *
        Math.exp(-(((dx - 0.032) / 0.027) ** 2 + ((y - 1.708) / 0.022) ** 2));
      influence.push(mask, 0, sockets);
      const taper = 1 - smoothstep(y, 1.608, 1.693);
      const bridge = Math.exp(-((x / 0.018) ** 2 + ((y - 1.668) / 0.026) ** 2));
      pos.setXYZ(
        i,
        x *
          p.width *
          (1 + (p.jaw - 1) * taper) *
          (1 - 0.46 * (1 - front) * (1 - smoothstep(y, 1.58, 1.629))),
        1.708 + (y - 1.708) * p.length,
        z * (1 - 0.39 * (1 - front) * (1 - smoothstep(y, 1.58, 1.635))) +
          front * bridge * (p.nose - 1) * 0.085,
      );
      indices.push(bones.head.i, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(influence, 3));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(indices, 4));
    g.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
    g.computeVertexNormals();
    // The photographs already contain shadows under the eyelids.
    // Blend out the second layer of shading from the sculpted eye sockets.
    const n = g.attributes.normal,
      v = new T.Vector3(),
      soft = new T.Vector3();
    for (let i = 0; i < template.attributes.position.count; i++) {
      const weight = influence[i * 3];
      if (weight === 0) continue;
      soft.set(pos.getX(i) * 6, (pos.getY(i) - 1.698) * 3, 1).normalize();
      v.fromBufferAttribute(n, i)
        .lerp(soft, weight * (0.42 + 0.56 * influence[i * 3 + 2]))
        .normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    g.applyMatrix4(xf);
    const material = new T.MeshStandardMaterial({
      map: atlases[Math.floor(p.tile / 5)],
      color: p.skin,
      vertexColors: true,
      roughness: 0.87,
    });
    // Fade into the player's base skin at the ears, jaw and temples.
    material.onBeforeCompile = (shader) => {
      shader.uniforms.hairTone = { value: new T.Color(p.hair) };
      shader.fragmentShader =
        "uniform vec3 hairTone;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `vec3 texel=texture2D(map,vMapUv).rgb;
           vec3 face=mix(diffuseColor.rgb,texel*(.87+.14*vColor.b),vColor.r);
           vec3 fiber=mix(hairTone,min(texel,hairTone*3.2),.76);
           diffuseColor.rgb=mix(face,fiber,vColor.g);`,
        )
        .replace("#include <color_fragment>", "");
    };
    return attachSkinned(g, material);
  };
}
export function sculpt(p) {
  return (ctx) => {
    const { geoPiece, place, col, mix, C, HEAD } = ctx;
    geoPiece(
      place(
        new T.SphereGeometry(0.062, 32, 24),
        0,
        1.568,
        -0.018,
        0,
        0,
        0,
        1,
        1.63,
        1.04,
      ),
      mix(col.skin, C(0x211417), 0.16),
      HEAD,
    );
  };
}
