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
// Sample the crown of each portrait to shade individual strands.
const hairPixels = atlases.map(({ image }) => {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, image.width, image.height).data;
});
function strand(p, x, y, z) {
  const tile = p.tile % 5;
  const cx = (tile % 3) * 512 + 256,
    cy = Math.floor(tile / 3) * 512;
  const pixels = hairPixels[Math.floor(p.tile / 5)];
  const u = cx + Math.round(710 * x + 203 * z);
  const v = cy + Math.round(56 + 23 * Math.sin(y * 56 + z * 16));
  const i = (1536 * v + u) * 4;
  return new T.Color().setRGB(
    pixels[i] / 255,
    pixels[i + 1] / 255,
    pixels[i + 2] / 255,
    T.SRGBColorSpace,
  );
}
const head = new T.BufferGeometry();
head.setAttribute(
  "position",
  new T.Float32BufferAttribute(
    data.xyz.map((n) => n / 10000),
    3,
  ),
);
head.setIndex(data.faces);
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
    const g = template.clone(),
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
      influence.push(mask, mask, mask);
      const taper = 1 - smoothstep(y, 1.608, 1.693);
      const bridge = Math.exp(-((x / 0.018) ** 2 + ((y - 1.668) / 0.026) ** 2));
      pos.setXYZ(
        i,
        x * p.width * (1 + (p.jaw - 1) * taper),
        1.708 + (y - 1.708) * p.length,
        z + front * bridge * (p.nose - 1) * 0.085,
      );
      indices.push(bones.head.i, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(influence, 3));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(indices, 4));
    g.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
    g.computeVertexNormals();
    g.applyMatrix4(xf);
    const material = new T.MeshStandardMaterial({
      map: atlases[Math.floor(p.tile / 5)],
      color: p.skin,
      vertexColors: true,
      roughness: 0.87,
    });
    // Fade into the player's base skin at the ears, jaw and temples.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          "diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv).rgb * 0.77, vColor.r);",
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
        new T.SphereGeometry(0.069, 28, 16),
        0,
        1.568,
        -0.01,
        0,
        0,
        0,
        1,
        1.46,
        1.04,
      ),
      mix(col.skin, C(0x211417), 0.16),
      HEAD,
    );
    haircut(p, ctx, strand);
  };
}
