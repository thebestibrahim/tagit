import { VIEW_SIDES, type PerSide, type ViewPhotos } from "./sides";
import { context2d, makeCanvas } from "@/lib/photo";

/**
 * Turns five or six cut-out photos into an item that can be rotated.
 *
 * The outlines seen from the front, the side and above are intersected into one
 * solid (a visual hull), stored as three 2D distance fields and ray-marched in
 * a WebGL2 shader. On its own that leaves every slice of the item square, so
 * each slice is also rounded with the outline from above, fitted to the slice's
 * width and depth. Each point of the surface takes its colour from the photo it
 * faces. Hollows can't be recovered from outlines, so openings look flat.
 */

export type Face = "front" | "back" | "left" | "right" | "top" | "bottom";
const FACES: Face[] = ["front", "back", "left", "right", "top", "bottom"];

const GRID = 256;
const HALF = 1.12; // half-width of the space the distance fields cover
const TEXTURE = 1600; // longest edge of a photo on the item

const VERTEX = `#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID==1?3:-1,gl_VertexID==2?3:-1),0,1);}`;

const FRAGMENT = `#version 300 es
precision highp float;
out vec4 color;
uniform vec2 res; uniform mat3 cam; uniform vec3 size; uniform float halfSpan; uniform vec2 body;
uniform sampler2D field, slices, parts, tFront, tBack, tLeft, tRight, tTop, tBottom;
float both(float a, float b){ float k=.03, h=max(k-abs(a-b),0.)/k; return max(a,b)+h*h*k*.25; }
float dist(vec3 p){
  vec3 u=p/(2.*halfSpan);
  float f=texture(field,vec2(u.x+.5,.5-u.y)).r;
  float s=texture(field,vec2(u.z+.5,.5-u.y)).g;
  float t=texture(field,vec2(u.x+.5,u.z+.5)).b;
  // The slice at this height: its centre, and its share of the full width and depth.
  vec4 e=texture(slices,vec2(.5-u.y,.5));
  vec2 q=(p.xz-e.xy)/e.zw+body;
  float r=texture(field,q/(2.*halfSpan)+.5).a*min(min(e.z,e.w),1.)-.012;
  // Parts that stick out, like a clasp or a handle, keep their own outline.
  float a=texture(parts,vec2(u.x+.5,.5-u.y)).r, b=texture(parts,vec2(u.z+.5,.5-u.y)).g;
  return both(both(f,s),max(t,min(r,min(a,b))));
}
vec3 normalAt(vec3 p){
  vec2 e=vec2(.022,0);
  return normalize(vec3(dist(p+e.xyy)-dist(p-e.xyy),dist(p+e.yxy)-dist(p-e.yxy),dist(p+e.yyx)-dist(p-e.yyx))+1e-6);
}
vec3 photo(sampler2D s, vec2 uv, vec2 span, float px){
  vec2 texels=vec2(textureSize(s,0))/span*px;
  vec3 c=textureLod(s,uv,log2(max(max(texels.x,texels.y),1.))).rgb;
  return c*c;
}
vec3 shade(vec3 p, vec3 rd, float px){
  vec3 n=normalAt(p), w=pow(abs(n),vec3(7.)); w/=w.x+w.y+w.z;
  vec3 u=p/size*.985, c=vec3(0);
  if(w.z>.004) c+=w.z*(n.z>0.?photo(tFront,vec2(.5+u.x,.5-u.y),size.xy,px):photo(tBack,vec2(.5-u.x,.5-u.y),size.xy,px));
  if(w.x>.004) c+=w.x*(n.x<0.?photo(tLeft,vec2(.5+u.z,.5-u.y),size.zy,px):photo(tRight,vec2(.5-u.z,.5-u.y),size.zy,px));
  if(w.y>.004) c+=w.y*(n.y>0.?photo(tTop,vec2(.5+u.x,.5+u.z),size.xz,px):photo(tBottom,vec2(.5+u.x,.5-u.z),size.xz,px));
  vec3 light=cam*normalize(vec3(-.45,.75,.8)), h=normalize(light-rd);
  // The photos already carry their own light, so this only hints at the turn.
  c*=.84+.32*max(dot(n,light),0.);
  c+=.02*pow(max(dot(n,h),0.),18.);
  return sqrt(c);
}
void main(){
  vec2 v=(gl_FragCoord.xy*2.-res)/min(res.x,res.y);
  vec3 ro=cam*vec3(0,0,5.), rd=cam*normalize(vec3(v*1.3,-5.));
  vec3 box=size*.5+.03, inv=1./(rd+vec3(1e-6)), a=(-box-ro)*inv, b=(box-ro)*inv, lo=min(a,b), hi=max(a,b);
  float t=max(max(lo.x,lo.y),lo.z), end=min(min(hi.x,hi.y),hi.z);
  float pixel=2.6/min(res.x,res.y); // one pixel, at the item's distance
  float cover=0.; vec3 c=vec3(0);
  if(t<end){
    float near=1., at=t;
    for(int i=0;i<150;i++){
      float d=dist(ro+rd*t);
      if(d<near){ near=d; at=t; }
      if(d<.0012||t>end) break;
      t+=max(d*.7,.0012);
    }
    // A ray that only just misses covers part of its pixel: smooth edges.
    cover=near<.0012?1.:clamp(1.-near/pixel,0.,1.);
    if(cover>0.) c=shade(ro+rd*at,rd,pixel);
  }
  // A soft shadow where the item stands, seen from above only.
  float shadow=0.;
  if(cover<1.&&rd.y<-.02){
    vec3 g=ro+rd*((-size.y*.5-ro.y)/rd.y);
    if(max(abs(g.x),abs(g.z))<halfSpan*1.6){
      float d=max(dist(vec3(g.x,-size.y*.5+.05,g.z)),0.)+max(max(abs(g.x),abs(g.z))-halfSpan,0.);
      shadow=(.32*exp(-d*18.)+.1*exp(-d*7.))*smoothstep(.02,.22,-rd.y);
    }
  }
  float alpha=cover+(1.-cover)*shadow;
  color=vec4(c*cover+vec3(.12,.09,.06)*shadow*(1.-cover),alpha);
}`;

/** Squared distance to the nearest set cell (Felzenszwalb and Huttenlocher). */
function squaredDistance(set: Uint8Array, n: number): Float32Array {
  const a = new Float32Array(n * n);
  for (let i = 0; i < a.length; i++) a[i] = set[i] ? 0 : 1e9;
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const line = (offset: number, step: number) => {
    for (let i = 0; i < n; i++) f[i] = a[offset + i * step];
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      const cross = () => (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      let s = cross();
      while (s <= z[k]) {
        k--;
        s = cross();
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      a[offset + q * step] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < n; x++) line(x, n);
  for (let y = 0; y < n; y++) line(y * n, 1);
  return a;
}

/**
 * Split an outline into the item's body and what sticks out of it: handles,
 * clasps, zip pulls, anything thinner than twice `reach`.
 */
export function splitBody(inside: Uint8Array, n: number, reach: number) {
  const toOutside = squaredDistance(inside.map((v) => 1 - v), n);
  const toCore = squaredDistance(inside.map((_, i) => (toOutside[i] > reach * reach ? 1 : 0)), n);
  // A square corner of the body sits 1.42 reaches from its core; anything further sticks out.
  const limit = (reach * 1.5) ** 2;
  return {
    body: inside.map((v, i) => (v && toCore[i] <= limit ? 1 : 0)),
    parts: inside.map((v, i) => (v && toCore[i] > limit ? 1 : 0)),
  };
}

/** Signed distance in cells to an outline: negative inside, positive outside. */
export function signedDistance(inside: Uint8Array, n: number): Float32Array {
  const out = squaredDistance(inside, n);
  const inn = squaredDistance(inside.map((v) => 1 - v), n);
  let r = new Float32Array(n * n);
  for (let i = 0; i < r.length; i++) r[i] = Math.min(Math.sqrt(out[i]), n) - Math.min(Math.sqrt(inn[i]), n) + (inside[i] ? 0.5 : -0.5);
  // Smooth away the pixel steps, which would otherwise light up as ridges.
  for (let pass = 0; pass < 14; pass++) {
    const q = r.slice();
    for (let y = 1; y < n - 1; y++) {
      for (let x = 1; x < n - 1; x++) {
        const i = y * n + x;
        q[i] = (r[i] * 4 + r[i - 1] + r[i + 1] + r[i - n] + r[i + n]) / 8;
      }
    }
    r = q;
  }
  return r;
}

function outline(photo: HTMLCanvasElement, w: number, h: number) {
  const canvas = makeCanvas(GRID, GRID);
  const ctx = context2d(canvas);
  const k = GRID / (2 * HALF);
  ctx.drawImage(photo, (HALF - w / 2) * k, (HALF - h / 2) * k, w * k, h * k);
  const px = ctx.getImageData(0, 0, GRID, GRID).data;
  const inside = new Uint8Array(GRID * GRID);
  for (let i = 0; i < inside.length; i++) inside[i] = px[i * 4 + 3] > 128 ? 1 : 0;
  return { inside, distance: signedDistance(inside, GRID).map((d) => d / k) };
}

/**
 * For each row of an outline, its centre and its share of the full width. Rows
 * above and below the item repeat the nearest one, and neighbours are averaged
 * so a sudden change of width doesn't tear the surface.
 */
export function rowSpans(inside: Uint8Array, n: number, full: number, cell: number): [number, number][] {
  const rows = Array.from({ length: n }, (_, y): [number, number] | null => {
    const row = inside.subarray(y * n, (y + 1) * n);
    const [first, last] = [row.indexOf(1), row.lastIndexOf(1)];
    if (first < 0) return null;
    return [((first + last + 1) / 2 - n / 2) * cell, ((last - first + 1) * cell) / full];
  });
  const top = rows.findIndex(Boolean);
  if (top < 0) return rows.map(() => [0, 1]);
  let nearest = rows[top]!;
  const filled = rows.map((row) => (nearest = row ?? nearest));
  return filled.map((_, y) => {
    const around = filled.slice(Math.max(0, y - 3), y + 4);
    const mean = (i: 0 | 1) => around.reduce((sum, row) => sum + row[i], 0) / around.length;
    return [mean(0), Math.max(mean(1), 0.02)];
  });
}

function mirrored(photo: HTMLCanvasElement) {
  const canvas = makeCanvas(photo.width, photo.height);
  const ctx = context2d(canvas);
  ctx.translate(photo.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(photo, 0, 0);
  return canvas;
}

/** Spread the item's colours past its outline so no background shows at the seams. */
function spreadColour(photo: HTMLCanvasElement, gain: number[]) {
  const scale = Math.min(1, TEXTURE / Math.max(photo.width, photo.height));
  const canvas = makeCanvas(photo.width * scale, photo.height * scale);
  const [w, h] = [canvas.width, canvas.height];
  const ctx = context2d(canvas);
  ctx.drawImage(photo, 0, 0, w, h);
  if (gain.some((g) => Math.abs(g - 1) > 0.004)) {
    const image = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < image.data.length; i++) if (i % 4 < 3) image.data[i] *= gain[i % 4];
    ctx.putImageData(image, 0, 0);
  }
  const item = makeCanvas(w, h);
  context2d(item).drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = "destination-over";
  for (let s = 256; s >= 1; s /= 2) {
    const small = makeCanvas(s, s);
    context2d(small).drawImage(item, 0, 0, s, s);
    for (let i = 0; i < 5; i++) ctx.drawImage(small, 0, 0, w, h);
  }
  return canvas;
}

type Rgb = [number, number, number];
type Edge = "l" | "r" | "t" | "b";

/** The item's typical colour along one edge of a photo. */
function edgeColour(photo: HTMLCanvasElement, edge: Edge): Rgb | null {
  const n = 64;
  const canvas = makeCanvas(n, n);
  const ctx = context2d(canvas);
  ctx.drawImage(photo, 0, 0, n, n);
  const px = ctx.getImageData(0, 0, n, n).data;
  const found: Rgb[] = [];
  for (let line = 0; line < n; line++) {
    for (let step = 0, taken = 0; step < n / 2 && taken < 5; step++) {
      const x = edge === "l" ? step : edge === "r" ? n - 1 - step : line;
      const y = edge === "t" ? step : edge === "b" ? n - 1 - step : line;
      const i = (y * n + x) * 4;
      if (px[i + 3] < 250) continue;
      // Skip the outermost pixel, which can carry some background.
      if (taken++ > 0) found.push([px[i], px[i + 1], px[i + 2]]);
    }
  }
  if (found.length < n) return null;
  const median = (c: number) => found.map((p) => p[c]).sort((a, b) => a - b)[found.length >> 1];
  return [median(0), median(1), median(2)];
}

/**
 * Small colour corrections that make photos taken in slightly different light
 * meet cleanly. Edges are matched only where they already nearly agree: a
 * bigger gap means a different material, which must be left alone.
 */
export function matchGains(pairs: [number, number, Rgb, Rgb][], count: number): Rgb[] {
  const log: Rgb[] = Array.from({ length: count }, () => [0, 0, 0]);
  const near = pairs.filter(([, , a, b]) => a.every((v, c) => Math.abs(Math.log((v + 8) / (b[c] + 8))) < 0.3));
  for (let round = 0; round < 60; round++) {
    for (let k = 0; k < count; k++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let weight = 1; // holds each photo close to how it was taken
        for (const [i, j, a, b] of near) {
          if (i !== k && j !== k) continue;
          const gap = Math.log((b[c] + 8) / (a[c] + 8));
          sum += i === k ? log[j][c] + gap : log[i][c] - gap;
          weight++;
        }
        log[k][c] = sum / weight;
      }
    }
  }
  return log.map((g) => g.map((v) => Math.exp(Math.max(-0.14, Math.min(0.14, v)))) as Rgb);
}

export function loadPhoto(url: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = makeCanvas(img.naturalWidth, img.naturalHeight);
      context2d(canvas).drawImage(img, 0, 0);
      resolve(canvas);
    };
    img.onerror = () => reject(new Error("A photo could not be loaded."));
    img.src = url;
  });
}

export async function loadPhotos(urls: ViewPhotos): Promise<PerSide<HTMLCanvasElement>> {
  const loaded = await Promise.all(
    VIEW_SIDES.flatMap((side) => {
      const url = urls[side];
      return url ? [loadPhoto(url).then((photo) => [side, photo] as const)] : [];
    })
  );
  return Object.fromEntries(loaded) as PerSide<HTMLCanvasElement>;
}

/** The side of the item facing the viewer. */
export function facing(yaw: number, pitch: number): Face {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const toward: Record<Face, number> = {
    front: cy * cp,
    back: -cy * cp,
    right: sy * cp,
    left: -sy * cp,
    top: sp,
    bottom: -sp,
  };
  return FACES.reduce((best, f) => (toward[f] > toward[best] ? f : best));
}

export type Renderer = { draw(yaw: number, pitch: number): void; dispose(): void };

/** Throws when the browser has no WebGL2. */
export function createRenderer(canvas: HTMLCanvasElement, photos: PerSide<HTMLCanvasElement>): Renderer {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) throw new Error("WebGL2 is not available.");

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("The 3D view could not start.");
  gl.useProgram(program);

  // Each photo is cropped to the item, so its proportions give the item's size.
  const width = photos.front.width / photos.front.height;
  const depth = photos.left.width / photos.left.height;
  const scale = 1.9 / Math.max(width, depth, 1);
  const [w, h, d] = [width * scale, scale, depth * scale];

  const [front, side, top] = [outline(photos.front, w, h), outline(photos.left, d, h), outline(photos.top, w, d)];
  const cell = (2 * HALF) / GRID;
  // The rounding follows the main body of the item, not what sticks out of it.
  const reach = 0.04 / (cell / 1.9);
  const [bodyFront, bodySide, bodyTop] = [front, side, top].map((o) => splitBody(o.inside, GRID, reach));
  const spanOf = (used: number[]) => {
    const [first, last] = [used.indexOf(1), used.lastIndexOf(1)];
    return first < 0 ? null : { mid: ((first + last + 1) / 2 - GRID / 2) * cell, half: ((last - first + 1) / 2) * cell };
  };
  const line = Array.from({ length: GRID }, (_, i) => i);
  const wide = spanOf(line.map((x) => (line.some((y) => bodyTop.body[y * GRID + x]) ? 1 : 0)));
  const deep = spanOf(line.map((y) => (line.some((x) => bodyTop.body[y * GRID + x]) ? 1 : 0)));
  // An item that is thin all over has no body to follow, so it isn't rounded.
  const rounded = wide && deep ? signedDistance(bodyTop.body, GRID).map((v) => v * cell) : new Float32Array(GRID * GRID).fill(-1);
  const [bodyW, bodyD] = [wide ? wide.half * 2 : w, deep ? deep.half * 2 : d];
  const [across, along] = [rowSpans(bodyFront.body, GRID, bodyW, cell), rowSpans(bodySide.body, GRID, bodyD, cell)];
  const [partsFront, partsSide] = [bodyFront, bodySide].map((o) => signedDistance(o.parts, GRID));
  const parts = new Float32Array(GRID * GRID * 4);
  for (let i = 0; i < GRID * GRID; i++) parts.set([partsFront[i] * cell, partsSide[i] * cell, 0, 1], i * 4);
  const slices = new Float32Array(GRID * 4);
  for (let y = 0; y < GRID; y++) slices.set([across[y][0], along[y][0], across[y][1], along[y][1]], y * 4);
  const field = new Float32Array(GRID * GRID * 4);
  for (let i = 0; i < GRID * GRID; i++) field.set([front.distance[i], side.distance[i], top.distance[i], rounded[i]], i * 4);

  const texture = (unit: number, name: string) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
  };
  texture(0, "field");
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, GRID, GRID, 0, gl.RGBA, gl.FLOAT, field);
  texture(8, "parts");
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, GRID, GRID, 0, gl.RGBA, gl.FLOAT, parts);
  texture(1, "slices");
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, GRID, 1, 0, gl.RGBA, gl.FLOAT, slices);
  const skins: [string, HTMLCanvasElement][] = [
    ["tFront", photos.front],
    ["tBack", photos.back],
    ["tLeft", photos.left],
    ["tRight", photos.right ?? mirrored(photos.left)],
    ["tTop", photos.top],
    ["tBottom", photos.bottom],
  ];
  // Which edges touch, by position in `skins`: front, back, left, right, top, bottom.
  const seams: [number, Edge, number, Edge][] = [
    [0, "l", 2, "r"], [0, "r", 3, "l"], [1, "r", 2, "l"], [1, "l", 3, "r"],
    [0, "t", 4, "b"], [1, "t", 4, "t"], [2, "t", 4, "l"], [3, "t", 4, "r"],
    [0, "b", 5, "t"], [1, "b", 5, "b"], [2, "b", 5, "l"], [3, "b", 5, "r"],
  ];
  const pairs = seams.flatMap(([i, a, j, b]): [number, number, Rgb, Rgb][] => {
    const [from, to] = [edgeColour(skins[i][1], a), edgeColour(skins[j][1], b)];
    return from && to ? [[i, j, from, to]] : [];
  });
  const gains = matchGains(pairs, skins.length);
  skins.forEach(([name, photo], i) => {
    texture(i + 2, name);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, spreadColour(photo, gains[i]));
    gl.generateMipmap(gl.TEXTURE_2D);
  });

  const at = (name: string) => gl.getUniformLocation(program, name);
  const [res, cam] = [at("res"), at("cam")];
  gl.uniform3f(at("size"), w, h, d);
  gl.uniform1f(at("halfSpan"), HALF);
  gl.uniform2f(at("body"), wide?.mid ?? 0, deep?.mid ?? 0);

  // Sharp by default. A phone that can't keep up gets fewer pixels instead of a stutter.
  let ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2.5);
  let last = 0;
  let slow = 0;

  return {
    draw(yaw, pitch) {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const now = performance.now();
      const gap = now - last;
      last = now;
      if (gap < 200) slow = gap > 32 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 8 && ratio > 1) {
        ratio = Math.max(1, ratio * 0.8);
        slow = 0;
      }
      const [pw, ph] = [Math.round(box.width * ratio), Math.round(box.height * ratio)];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
      gl.viewport(0, 0, pw, ph);
      gl.uniform2f(res, pw, ph);
      gl.uniformMatrix3fv(cam, false, [cy, 0, -sy, -sy * sp, cp, -cy * sp, sy * cp, sp, cy * cp]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
