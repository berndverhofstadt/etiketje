/** Pixelbewerkingen zonder DOM, zodat ze los te testen zijn. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const luminance = (d: Uint8ClampedArray, i: number): number => {
  const a = d[i + 3] / 255;
  return (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * a + 255 * (1 - a);
};

const put = (d: Uint8ClampedArray, i: number, black: boolean): void => {
  d[i] = d[i + 1] = d[i + 2] = black ? 0 : 255;
  d[i + 3] = 255;
};

export const threshold = (img: Pixels, level = 140): void => {
  for (let i = 0; i < img.data.length; i += 4) put(img.data, i, luminance(img.data, i) < level);
};

/** Atkinson-rastering: houdt foto's leesbaar op een printer die enkel zwart kent. */
export const dither = (img: Pixels): void => {
  const { width: w, height: h, data } = img;
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = luminance(data, i * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const black = g[i] < 128;
      const err = (g[i] - (black ? 0 : 255)) / 8;
      put(data, i * 4, black);
      for (const [dx, dy] of [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]]) {
        if (x + dx >= 0 && x + dx < w && y + dy < h) g[(y + dy) * w + x + dx] += err;
      }
    }
  }
};
