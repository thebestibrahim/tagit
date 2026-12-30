import type { PieceKey } from "./pieces";

/**
 * A little real depth. The picture is laid over the measured shape of the set,
 * so it shifts as the visitor moves. Without WebGL the still picture stays.
 */

/** How far away each part of a picture is, on a grid. */
type Depth = { nx: number; ny: number; P: number[]; lo: number; hi: number; z: string };

const DEPTHS: Record<PieceKey, () => Promise<{ default: Depth }>> = {
  painting: () => import("./media/painting.json"),
  bag: () => import("./media/bag.json"),
  ring: () => import("./media/ring.json"),
  gown: () => import("./media/gown.json"),
  book: () => import("./media/book.json"),
};

const VERTEX = "attribute vec3 p;attribute vec2 uv;uniform mat4 m;varying vec2 v;void main(){v=uv;gl_Position=m*vec4(p,1.);}";
const FRAGMENT = "precision mediump float;varying vec2 v;uniform sampler2D t;uniform float a;void main(){gl_FragColor=vec4(texture2D(t,v).rgb*a,a);}";

type Model = { depth: Depth; texture: WebGLTexture; vertices: WebGLBuffer; indices: WebGLBuffer; count: number };

export type DepthScene = {
  show: (key: PieceKey, image: HTMLImageElement) => void;
  /** Keeps the view straight on, so a loose card can leave from exactly where it stands. */
  hold: (still: boolean) => void;
  destroy: () => void;
};

export function createDepthScene(canvas: HTMLCanvasElement): DepthScene | null {
  const context = canvas.getContext("webgl", { antialias: true, alpha: true });
  if (!context || context.isContextLost()) return null;
  const gl = context;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, "p");
  gl.bindAttribLocation(program, 1, "uv");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const uMatrix = gl.getUniformLocation(program, "m");
  const uAlpha = gl.getUniformLocation(program, "a");
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const models = new Map<PieceKey, Promise<Model | null>>();
  let wanted: PieceKey | null = null;
  let current: Model | null = null;
  let previous: Model | null = null;
  let mix = 1;
  let aim = [0, 0];
  const at = [0, 0];
  let held = false;
  let visible = false;
  let stopped = false;
  let last = 0;
  let raf = 0;

  function buffer(data: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>, target: number) {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }

  async function build(key: PieceKey, image: HTMLImageElement): Promise<Model | null> {
    const [{ default: depth }] = await Promise.all([DEPTHS[key](), image.decode()]);
    if (stopped) return null;
    const { nx, ny, P, lo, hi } = depth;
    const z = new Uint16Array(Uint8Array.from(atob(depth.z), (c) => c.charCodeAt(0)).buffer);

    const points = new Float32Array(nx * ny * 5);
    let n = 0;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const u = i / (nx - 1);
        const t = j / (ny - 1);
        const d = lo + ((hi - lo) * z[j * nx + i]) / 65535;
        points.set([((2 * u - 1 + P[8]) / P[0]) * d, ((1 - 2 * t + P[9]) / P[5]) * d, -d, u, t], n);
        n += 5;
      }

    const faces = new Uint16Array((nx - 1) * (ny - 1) * 6);
    n = 0;
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        // Split each square along its flatter diagonal, so edges stay clean.
        faces.set(Math.abs(z[a] - z[d]) < Math.abs(z[b] - z[c]) ? [a, c, d, a, d, b] : [a, c, b, b, c, d], n);
        n += 6;
      }

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return { depth, texture, vertices: buffer(points, gl.ARRAY_BUFFER), indices: buffer(faces, gl.ELEMENT_ARRAY_BUFFER), count: faces.length };
  }

  function draw({ depth, texture, vertices, indices, count }: Model, alpha: number, W: number, H: number) {
    const Q = depth.P;
    const shape = W / H;
    const native = 16 / 9;
    const sx = Math.max(1, native / shape) * 1.02;
    const sy = Math.max(1, shape / native) * 1.02;
    const focus = 4.7;
    const ox = at[0] * 0.07;
    const oy = -at[1] * 0.035;
    const near = 0.5;
    const far = depth.hi * 3;
    // The same crop as the still picture: held to its left edge, 75% down.
    const m = new Float32Array(16);
    m[0] = Q[0] * sx;
    m[5] = Q[5] * sy;
    m[8] = Q[8] * sx - (sx - 1) * 0.98 - (m[0] * ox) / focus;
    m[9] = Q[9] * sy - (sy - 1) * 0.5 - (m[5] * oy) / focus;
    m[10] = (far + near) / (near - far);
    m[11] = -1;
    m[12] = -ox * m[0];
    m[13] = -oy * m[5];
    m[14] = (2 * far * near) / (near - far);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uMatrix, false, m);
    gl.uniform1f(uAlpha, alpha);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  }

  function frame(ms: number) {
    if (!visible || stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ms - last) / 1000);
    last = ms;
    if (!current) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = Math.round(canvas.clientWidth * dpr);
    const H = Math.round(canvas.clientHeight * dpr);
    if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const drift = Math.sin(ms / 2600) * 0.3;
    const follow = 1 - Math.exp(-dt * (held ? 18 : 3));
    at[0] += ((held ? 0 : aim[0] + drift) - at[0]) * follow;
    at[1] += ((held ? 0 : aim[1]) - at[1]) * follow;
    mix = Math.min(1, mix + dt * 2.2);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (mix < 1 && previous) draw(previous, 1, W, H);
    draw(current, mix * mix * (3 - 2 * mix), W, H);
  }

  const hide = () => canvas.removeAttribute("data-on");

  async function show(key: PieceKey, image: HTMLImageElement) {
    wanted = key;
    let model = models.get(key);
    if (!model) {
      model = build(key, image).catch(() => null);
      models.set(key, model);
    }
    const next = await model;
    if (!next) models.delete(key);
    if (stopped || wanted !== key) return;
    if (!next) return hide();
    if (next !== current) {
      previous = current;
      current = next;
      mix = previous ? 0 : 1;
    }
    canvas.setAttribute("data-on", "");
  }

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "touch") aim = [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1];
  };
  const onLost = () => {
    stopped = true;
    hide();
  };
  addEventListener("pointermove", onMove, { passive: true });
  canvas.addEventListener("webglcontextlost", onLost);

  const watcher = new IntersectionObserver(([entry]) => {
    const was = visible;
    visible = entry.isIntersecting;
    if (visible && !was) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  });
  watcher.observe(canvas);

  return {
    show,
    hold(still) {
      held = still;
    },
    destroy() {
      stopped = true;
      cancelAnimationFrame(raf);
      watcher.disconnect();
      removeEventListener("pointermove", onMove);
      canvas.removeEventListener("webglcontextlost", onLost);
      hide();
      for (const model of models.values())
        model.then((m) => {
          if (!m) return;
          gl.deleteTexture(m.texture);
          gl.deleteBuffer(m.vertices);
          gl.deleteBuffer(m.indices);
        });
      gl.deleteProgram(program);
    },
  };
}
