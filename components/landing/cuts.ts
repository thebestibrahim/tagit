/** Where each piece stands inside its own cut-out picture, measured from the pictures: the middle of its foot (x, y), its size (w, h), and the shape of the whole cut-out. */
export const CUTS = {
  painting: { x: 0.3217, y: 0.8672, w: 0.4812, h: 0.8198, wide: 1.4542 },
  book: { x: 0.3124, y: 0.8732, w: 0.4539, h: 0.828, wide: 1.3189 },
  gown: { x: 0.3259, y: 0.8848, w: 0.5561, h: 0.8437, wide: 1.394 },
  ring: { x: 0.3083, y: 0.8761, w: 0.4419, h: 0.8319, wide: 1.2616 },
  bag: { x: 0.3284, y: 0.8693, w: 0.5287, h: 0.8226, wide: 1.5384 },
} as const;
