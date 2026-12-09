// Per-item 3D shoe models, made from the owner's photos. One right shoe per file: toe along +Z, sole at y = 0,
// SHOE_LENGTH_M long. The try-on places one on each foot (mirrored for the left). Items without an entry use the generic mesh.
export const SHOE_LENGTH_M = 0.28;

const CUSTOM_SHOES: Record<string, string> = {
  "/sample/adidas-sneakers.webp": "custom/adidas-sneaker.glb",
  "/sample/converse-high-tops.webp": "custom/converse-high-top.glb",
  "/sample/orange-running-shoes.webp": "custom/orange-running-shoe.glb",
};

/** The model file (under /models/) that replaces the generic mesh for a piece with this photo, if there is one. */
export function customShoeFor(photo: string | null | undefined): string | null {
  return (photo && Object.hasOwn(CUSTOM_SHOES, photo) ? CUSTOM_SHOES[photo] : null);
}
