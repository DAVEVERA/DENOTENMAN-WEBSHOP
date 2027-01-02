export const storefrontMenuRootOrder = [
  "noten",
  "gedroogd-fruit",
  "chocolade-zoet",
  "muesli-granen",
  "pitten-zaden",
  "snacks-zoutjes",
  "bakproducten",
  "honing-natuurvoeding",
  "cadeaus",
] as const;

export const storefrontMenuParentSlug = {
  "gedroogd-fruit": null,
  "pitten-zaden": null,
  pitten: "pitten-zaden",
  zaden: "pitten-zaden",
} as const;

/**
 * Cadeaus is a main category of its own, all year round. The catalogue already
 * carried a gift category under one of these slugs before it got a public page,
 * so the taxonomy sync reuses whichever row exists (keeping its product links
 * and URL) instead of creating a second one.
 */
export const giftRootSlugAliases = ["cadeaus", "cadeau", "geschenken"] as const;
