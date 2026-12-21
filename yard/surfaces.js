import grass from "./textures/grass_ground.jpg";
import sky from "./textures/sky.jpg";
import concrete from "./textures/cracked_concrete_wall.jpg";
import denim from "./textures/denim_fabric.jpg";
export const [sod, panorama, wall, cloth] = await Promise.all(
  [grass, sky, concrete, denim].map(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  }),
);
