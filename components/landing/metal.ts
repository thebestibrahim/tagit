/**
 * Three metal cards, gold, black and silver, lit as the visitor moves them.
 * The lettering is cut into the face from a drawing, so any name can be
 * engraved. Without WebGL2 the caller keeps its still picture.
 */

export const METALS = ["gold", "black", "silver"] as const;
export type Metal = (typeof METALS)[number];

const WIDTH = 0.856;
const HEIGHT = 0.54;
const CORNER = 0.034;
const THICKNESS = 0.011;
const LAYERS = 12;

const VERTEX = `#version 300 es
in vec2 p;uniform mat4 vp;uniform mat4 m;uniform float grow;uniform float back;out vec2 q;out vec3 w;
void main(){q=p*(vec2(${WIDTH},${HEIGHT})*.5+grow);vec4 a=m*vec4(q,-back,1.);w=a.xyz;gl_Position=vp*a;}`;

const FRAGMENT = `#version 300 es
precision highp float;in vec2 q;in vec3 w;out vec4 o;
uniform sampler2D cut,grain;uniform mat4 m;uniform vec3 eye,metal,inlay;uniform vec2 lamp,texel;uniform float layer,blur,inset,gain;
float slab(vec2 p){vec2 d=abs(p)-vec2(${WIDTH},${HEIGHT})*.5+${CORNER};return length(max(d,0.))+min(max(d.x,d.y),0.)-${CORNER};}
float win(float u,float c,float w,float s){return smoothstep(c-w-s,c-w+s,u)-smoothstep(c+w-s,c+w+s,u);}
/* What the metal sees: one tall bright window, a thin one, and a dim room. */
float room(vec3 r,float s){float u=r.x+.42*r.y-lamp.x,v=r.y-lamp.y;
 return .055+2.5*win(u,-.02,.06,s)*smoothstep(-1.1,.2,v)+.62*win(u,.27,.022,s)+.42*win(u,-.40,.09,s*1.3)+.20*smoothstep(-.1,.8,v)+.10*smoothstep(.0,-.8,v);}
vec2 slope(vec2 p){vec2 e=vec2(.001,0.);return normalize(vec2(slab(p+e.xy)-slab(p-e.xy),slab(p+e.yx)-slab(p-e.yx))+1e-5);}
void main(){float d=slab(q),aa=fwidth(d);
 if(blur>0.){float k=1.-smoothstep(-blur*.55,blur,d);o=vec4(0.,0.,0.,k*k*.42);return;}
 float a=1.-smoothstep(-aa,aa*.35,d);if(a<=0.)discard;
 vec3 N=normalize(m[2].xyz),X=normalize(m[0].xyz),Y=normalize(m[1].xyz),V=normalize(eye-w);
 vec2 uv=vec2(q.x/${WIDTH}+.5,.5-q.y/${HEIGHT});vec3 col;
 if(layer>0.){vec2 g=slope(q);vec3 n=normalize(X*g.x+Y*g.y);col=metal*room(reflect(-V,n),.3)*1.3+metal*.10;}
 else{
  float c=texture(cut,uv).r;vec2 t=max(texel*1.5,vec2(length(dFdx(uv)),length(dFdy(uv)))*.8);
  vec2 g=vec2(texture(cut,uv+vec2(t.x,0.)).r-texture(cut,uv-vec2(t.x,0.)).r,texture(cut,uv-vec2(0.,t.y)).r-texture(cut,uv+vec2(0.,t.y)).r);
  vec2 s1=texture(grain,vec2(uv.x*.41,uv.y*1.31)).rg-.5,s2=texture(grain,vec2(uv.x*.9+.3,uv.y*2.7+.2)).rg-.5;float line=(s1.x+s2.x*.8)*.62*(1.-c*.8);
  float rim=smoothstep(-.0062,-.0008,d);vec2 bev=rim>0.?slope(q)*rim*.75:vec2(0.);
  line*=1.-rim;vec3 n0=N+X*(g.x*-.55*inset+bev.x+line*.030)+Y*(g.y*-.55*inset+bev.y+line*.085);
  float sum=0.;for(int i=0;i<7;i++){float k=(float(i)-3.)/3.;sum+=room(reflect(-V,normalize(n0+Y*k*.10+X*k*.012)),mix(.075,.14,c))*(1.-.55*abs(k));}
  sum/=4.8;vec3 F=mix(metal,inlay,c);float f=pow(1.-max(dot(N,V),0.),5.);
  col=mix(F,vec3(1.),f*.6)*sum*gain*(1.+line*.55)*(1.+rim*.5);}
 float pk=max(col.r,max(col.g,col.b));col*=(1.-exp(-pk*1.75))/max(pk,1e-4);col+=(vec3(1.,.93,.80)-col)*smoothstep(.45,1.7,pk)*.5;col=pow(col,vec3(1./2.2));o=vec4(col*a,a);}`;

/** Colour of the metal, colour inside the cut, and how strongly it is lit. */
const LOOK: Record<Metal, { metal: number[]; inlay: number[]; gain: number }> = {
  gold: { metal: [1.0, 0.585, 0.175], inlay: [0.17, 0.075, 0.014], gain: 1.12 },
  silver: { metal: [0.86, 0.875, 0.89], inlay: [0.1, 0.105, 0.11], gain: 1.75 },
  black: { metal: [0.052, 0.054, 0.06], inlay: [1.0, 0.62, 0.22], gain: 1.3 },
};

/** Where a card sits. The chosen one is in front, the other two behind it. */
type Spot = { x: number; y: number; z: number; ry: number; rx: number; rz: number };
const SPOTS: Spot[] = [
  { x: 0, y: -0.085, z: 0.1, ry: -0.2, rx: 0.1, rz: -0.035 },
  { x: 0.27, y: 0.165, z: -0.24, ry: -0.3, rx: 0.06, rz: 0.05 },
  { x: -0.25, y: 0.245, z: -0.52, ry: 0.1, rx: 0.02, rz: -0.09 },
];

const PLATE_W = 1712;
const PLATE_H = 1080;

function multiply(a: ArrayLike<number>, b: ArrayLike<number>) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

function pose(p: Spot, tiltX: number, tiltY: number) {
  const cx = Math.cos(p.rx + tiltX), sx = Math.sin(p.rx + tiltX);
  const cy = Math.cos(p.ry + tiltY), sy = Math.sin(p.ry + tiltY);
  const cz = Math.cos(p.rz), sz = Math.sin(p.rz);
  const X = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1];
  const Y = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
  const Z = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const m = multiply(multiply(Y, X), Z);
  m[12] = p.x;
  m[13] = p.y;
  m[14] = p.z;
  return m;
}

/** The brushing: long fine lines, the same every time. */
function brushing() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const pen = canvas.getContext("2d")!;
  const pixels = pen.createImageData(512, 512);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows = Array.from({ length: 512 }, () => Array.from({ length: 9 }, random));
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const k = (x / 512) * 8, i = Math.floor(k), f = k - i, e = f * f * (3 - 2 * f);
      const a = rows[y][i], b = rows[y][(i + 1) % 8];
      const v = (a + (b - a) * e) * 0.75 + random() * 0.12 + rows[(y * 7) % 512][8] * 0.13;
      const j = (y * 512 + x) * 4;
      pixels.data[j] = pixels.data[j + 1] = pixels.data[j + 2] = v * 255;
      pixels.data[j + 3] = 255;
    }
  pen.putImageData(pixels, 0, 0);
  return canvas;
}

/** The Tagit mark in plain white, because white is what gets cut away. */
async function whiteMark(size: number) {
  const image = new Image(size, size);
  image.src = "/tagit-icon.svg";
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const pen = canvas.getContext("2d")!;
  pen.drawImage(image, 0, 0, size, size);
  pen.globalCompositeOperation = "source-in";
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, size, size);
  return canvas;
}

export type MetalCards = { engrave: (name: string) => void; choose: (metal: Metal) => void; destroy: () => void };

export function createMetalCards(
  canvas: HTMLCanvasElement,
  options: { font: string; line: string; onLost: () => void },
): MetalCards | null {
  const context = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!context || context.isContextLost()) return null;
  const gl = context;
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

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
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const U = {
    vp: uniform("vp"), m: uniform("m"), grow: uniform("grow"), back: uniform("back"), eye: uniform("eye"), metal: uniform("metal"),
    inlay: uniform("inlay"), lamp: uniform("lamp"), layer: uniform("layer"), blur: uniform("blur"), inset: uniform("inset"), gain: uniform("gain"),
  };

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  function fill(unit: number, source: HTMLCanvasElement) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  function texture(unit: number, source: HTMLCanvasElement, wrap: number) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    fill(unit, source);
    return t;
  }

  const plate = document.createElement("canvas");
  plate.width = PLATE_W;
  plate.height = PLATE_H;
  const pen = plate.getContext("2d");
  if (!pen) return null;
  const textures = [texture(0, plate, gl.CLAMP_TO_EDGE), texture(1, brushing(), gl.REPEAT)];
  gl.uniform1i(uniform("cut"), 0);
  gl.uniform1i(uniform("grain"), 1);
  gl.uniform2f(uniform("texel"), 1 / PLATE_W, 1 / PLATE_H);

  let dirty = true;
  let stopped = false;
  let name = "";
  let mark: HTMLCanvasElement | null = null;

  function cut() {
    if (stopped || !pen) return;
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, PLATE_W, PLATE_H);
    pen.fillStyle = "#fff";
    if (mark) pen.drawImage(mark, 120, 116);
    let size = 158;
    do {
      pen.font = `${size}px ${options.font}`;
      size -= 4;
    } while (pen.measureText(name).width > PLATE_W - 240 && size > 60);
    pen.textBaseline = "alphabetic";
    pen.fillText(name, 116, 846);
    pen.font = `78px ${options.font}`;
    pen.fillText(options.line, 118, 962);
    fill(0, plate);
    dirty = true;
  }
  whiteMark(290).then((drawn) => {
    mark = drawn;
    cut();
  }, cut);
  document.fonts.load(`80px ${options.font}`).then(cut, cut);

  const cards = METALS.map((metal, i) => ({ metal, at: { ...SPOTS[i] }, slot: i }));
  const hand = [0, 0];
  let aim = [0, 0];
  let visible = false;
  let last = 0;
  let now = 0;
  let raf = 0;

  function draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = Math.round(canvas.clientWidth * dpr);
    const H = Math.round(canvas.clientHeight * dpr);
    if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const shape = W / H;
    const lens = 3.4;
    const far = (lens * Math.max(1.42 / shape, 1.03)) / 2;
    const view = new Float32Array([lens / shape, 0, 0, 0, 0, lens, 0, 0, 0, 0, -1.02, -1, 0, -0.045 * lens, far - 0.05, far]);
    gl.uniformMatrix4fv(U.vp, false, view);
    gl.uniform3f(U.eye, 0, 0, far);
    gl.uniform2f(U.lamp, hand[0] * 0.34 - 0.27 + Math.sin(now * 0.35) * 0.05, -hand[1] * 0.2);

    for (const card of [...cards].sort((a, b) => a.at.z - b.at.z)) {
      const m = pose(card.at, hand[1] * 0.16 + Math.sin(now * 0.5 + card.slot) * 0.012, hand[0] * 0.24 + Math.sin(now * 0.37 + card.slot * 2) * 0.022);
      const look = LOOK[card.metal];

      const shadow = m.slice();
      shadow[12] += 0.035;
      shadow[13] -= 0.055;
      shadow[14] -= 0.1;
      gl.uniformMatrix4fv(U.m, false, shadow);
      gl.uniform1f(U.blur, 0.085);
      gl.uniform1f(U.grow, 0.1);
      gl.uniform1f(U.back, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.uniformMatrix4fv(U.m, false, m);
      gl.uniform1f(U.blur, 0);
      gl.uniform1f(U.grow, 0.01);
      gl.uniform3fv(U.metal, look.metal);
      gl.uniform3fv(U.inlay, look.inlay);
      gl.uniform1f(U.gain, look.gain);
      gl.uniform1f(U.inset, card.metal === "black" ? 0.35 : 1);
      for (let i = LAYERS; i >= 0; i--) {
        gl.uniform1f(U.back, (THICKNESS * i) / LAYERS);
        gl.uniform1f(U.layer, i ? 1 : 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
  }

  function frame(ms: number) {
    if (!visible || stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ms - last) / 1000);
    last = ms;
    let moving = dirty;
    dirty = false;
    if (!calm) {
      now += dt;
      const follow = 1 - Math.exp(-dt * 5);
      hand[0] += (aim[0] - hand[0]) * follow;
      hand[1] += (aim[1] - hand[1]) * follow;
    }
    const settle = calm ? 1 : 1 - Math.exp(-dt * 6);
    for (const card of cards)
      for (const axis of ["x", "y", "z", "rx", "ry", "rz"] as const) {
        const gap = SPOTS[card.slot][axis] - card.at[axis];
        if (Math.abs(gap) > 1e-4) {
          card.at[axis] += gap * settle;
          moving = true;
        }
      }
    if (!calm || moving) draw();
  }

  const clamp = (v: number) => Math.max(-1.1, Math.min(1.1, v));
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const r = canvas.getBoundingClientRect();
    aim = [clamp(((e.clientX - r.left - r.width / 2) / innerWidth) * 2), clamp(((e.clientY - r.top - r.height / 2) / innerHeight) * 2)];
  };
  const onTouch = (e: TouchEvent) => {
    const r = canvas.getBoundingClientRect();
    const t = e.touches[0];
    aim = [clamp(((t.clientX - r.left) / r.width) * 2 - 1), clamp(((t.clientY - r.top) / r.height) * 2 - 1)];
  };
  const onLost = () => {
    stopped = true;
    options.onLost();
  };
  addEventListener("pointermove", onMove, { passive: true });
  canvas.addEventListener("touchmove", onTouch, { passive: true });
  canvas.addEventListener("webglcontextlost", onLost);

  const watcher = new IntersectionObserver(
    ([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was) {
        last = performance.now();
        dirty = true;
        raf = requestAnimationFrame(frame);
      }
    },
    { rootMargin: "20% 0%" },
  );
  watcher.observe(canvas);
  const sizer = new ResizeObserver(() => {
    dirty = true;
  });
  sizer.observe(canvas);

  return {
    engrave(text) {
      if (text === name) return;
      name = text;
      cut();
    },
    choose(metal) {
      let behind = 1;
      for (const card of cards) card.slot = card.metal === metal ? 0 : behind++;
      dirty = true;
    },
    destroy() {
      stopped = true;
      cancelAnimationFrame(raf);
      watcher.disconnect();
      sizer.disconnect();
      removeEventListener("pointermove", onMove);
      canvas.removeEventListener("touchmove", onTouch);
      canvas.removeEventListener("webglcontextlost", onLost);
      for (const t of textures) gl.deleteTexture(t);
      gl.deleteBuffer(quad);
      gl.deleteProgram(program);
    },
  };
}
