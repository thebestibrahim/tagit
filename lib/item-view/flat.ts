import { context2d, makeCanvas } from "@/lib/photo";
import { loadPhoto, type Renderer } from "./engine";
import type { FlatPhotos, FlatSize } from "./sides";

/**
 * Turns photos of a flat piece into a thin block that can be tilted, and turned
 * over when its back was photographed. The front, back and right edge carry
 * their photos. Edges nobody photographed stay one plain colour, and nothing is
 * added to the surface: no made-up brushwork, only light that shifts as it turns.
 */

/** Thickness when neither a measurement nor an edge photo gives it, as a share of the longer side. */
const THIN = 0.02;

/** Width, height and thickness, with the longer of width and height as 1. */
export function proportions(size: FlatSize, front: number, edge: number | null): [number, number, number] {
  const ratio = size.width && size.height ? size.width / size.height : front;
  const depth =
    size.depth && size.height ? size.depth / size.height
    : size.depth && size.width ? (size.depth / size.width) * ratio
    : edge ?? THIN * Math.max(1, ratio);
  const scale = 1 / Math.max(1, ratio);
  return [ratio * scale, scale, Math.min(1, Math.max(0.003, depth * scale))];
}

/** The block, with softly rolled front and back edges. Position then normal, six numbers a corner. */
export function block(w: number, h: number, d: number): { points: Float32Array; order: Uint16Array } {
  const roll = Math.min(0.007, d * 0.35);
  const radius = Math.max(roll, 0.01 * Math.min(w, h));
  const [CORNER, ROLL] = [6, 4];
  const points: number[] = [];
  const order: number[] = [];
  const around = 4 * (CORNER + 1);
  const ring = (z: number, inset: number, lift: number) => {
    for (let q = 0; q < 4; q++)
      for (let k = 0; k <= CORNER; k++) {
        const a = ((q + k / CORNER) * Math.PI) / 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const [sx, sy] = [q === 0 || q === 3 ? 1 : -1, q < 2 ? 1 : -1];
        const flat = Math.sqrt(1 - lift * lift);
        points.push(sx * (w / 2 - radius) + c * (radius - inset), sy * (h / 2 - radius) + s * (radius - inset), z, c * flat, s * flat, lift);
      }
  };
  for (const side of [1, -1])
    for (let i = 0; i <= ROLL; i++) {
      const a = ((side === 1 ? i : ROLL - i) / ROLL) * (Math.PI / 2);
      ring(side * (d / 2 - roll * (1 - Math.cos(a))), roll * (1 - Math.sin(a)), side * Math.cos(a));
    }
  const rings = 2 * (ROLL + 1);
  for (let r = 0; r < rings - 1; r++)
    for (let i = 0; i < around; i++) {
      const [a, b] = [r * around + i, r * around + ((i + 1) % around)];
      order.push(a, a + around, b, b, a + around, b + around);
    }
  const last = (rings - 1) * around;
  for (let i = 1; i < around - 1; i++) order.push(0, i, i + 1, last, last + i + 1, last + i);
  return { points: new Float32Array(points), order: new Uint16Array(order) };
}

const BLOCK_VERTEX = `#version 300 es
layout(location=0) in vec3 at; layout(location=1) in vec3 normal;
uniform mat3 turn; uniform vec4 view; uniform float eye;
out vec3 p; out vec3 n; out vec3 world; out vec3 wn;
void main(){
  p=at; n=normal; world=turn*at; wn=turn*normal;
  float w=1.-world.z/eye;
  gl_Position=vec4(world.xy*view.xy+view.zw*w,0,w);
}`;

const BLOCK_FRAGMENT = `#version 300 es
precision highp float;
in vec3 p; in vec3 n; in vec3 world; in vec3 wn;
uniform sampler2D tFront, tBack, tEdge;
uniform vec3 size, plain; uniform bvec2 has; uniform float eye;
out vec4 colour;
void main(){
  vec2 uv=p.xy/size.xy+.5;
  vec3 front=texture(tFront,vec2(uv.x,1.-uv.y)).rgb;
  vec3 back=has.x?texture(tBack,vec2(1.-uv.x,1.-uv.y)).rgb:plain;
  vec3 edge=has.y?texture(tEdge,vec2(.5-p.z/size.z,1.-uv.y)).rgb:plain;
  vec3 m=normalize(n);
  vec3 c=mix(plain,edge,smoothstep(.6,.8,m.x));
  c=mix(c,m.z>0.?front:back,smoothstep(.35,.75,abs(m.z)));
  vec3 q=normalize(wn), light=normalize(vec3(-.45,.6,.75)), see=normalize(vec3(0,0,eye)-world);
  // Exactly 1 when the piece faces the viewer, so its colours are the photo's own.
  float lit=(.6+.4*max(dot(q,light),0.))/(.6+.4*light.z);
  float sheen=pow(max(dot(q,normalize(light+see)),0.),28.)*.09;
  colour=vec4(c*lit+sheen,1);
}`;

const SHADOW_VERTEX = `#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID==1?3:-1,gl_VertexID==2?3:-1),0,1);}`;

const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 middle, corner[4]; uniform float unit, thick;
out vec4 colour;
// Distance to the outline of the piece as it is turned right now.
float away(vec2 p){
  float d=1e9, inside=1.;
  float way=sign((corner[1].x-corner[0].x)*(corner[2].y-corner[0].y)-(corner[1].y-corner[0].y)*(corner[2].x-corner[0].x));
  for(int i=0;i<4;i++){
    vec2 a=corner[i], e=corner[(i+1)%4]-a, q=p-a;
    d=min(d,length(q-e*clamp(dot(q,e)/max(dot(e,e),1e-6),0.,1.)));
    if((e.x*q.y-e.y*q.x)*way<=0.) inside=-1.;
  }
  return -d*inside-thick;
}
void main(){
  vec2 p=(gl_FragCoord.xy-middle)/unit;
  float a=.26*(1.-smoothstep(-.09,.09,away(p-vec2(.035,-.06))))+.2*(1.-smoothstep(-.03,.03,away(p-vec2(.012,-.02))));
  colour=vec4(vec3(.16,.13,.09)*a,a);
}`;

/** The most common look of an edge photo, as one colour for the edges beside it. */
function plainColour(photo: HTMLCanvasElement | undefined): [number, number, number] {
  if (!photo) return [0.9, 0.885, 0.855];
  const small = makeCanvas(8, 64);
  context2d(small).drawImage(photo, 0, 0, 8, 64);
  const px = context2d(small).getImageData(0, 0, 8, 64).data;
  const middle = (c: number) => Array.from({ length: 512 }, (_, i) => px[i * 4 + c]).sort((a, b) => a - b)[256] / 255;
  return [middle(0), middle(1), middle(2)];
}

/** Space kept clear for the label above and the hint below, in CSS pixels. */
const [ABOVE, BELOW, BESIDE] = [68, 62, 28];

/** Throws when the browser has no WebGL2. */
export async function createFlatRenderer(canvas: HTMLCanvasElement, urls: FlatPhotos, size: FlatSize): Promise<Renderer> {
  const [front, back, edge] = await Promise.all([loadPhoto(urls.front), urls.back ? loadPhoto(urls.back) : undefined, urls.edge ? loadPhoto(urls.edge) : undefined]);
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) throw new Error("WebGL2 is not available.");

  const build = (vertex: string, fragment: string) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("The 3D view could not start.");
    return { program, at: (name: string) => gl.getUniformLocation(program, name) };
  };
  const shadow = build(SHADOW_VERTEX, SHADOW_FRAGMENT);
  const piece = build(BLOCK_VERTEX, BLOCK_FRAGMENT);

  const [w, h, d] = proportions(size, front.width / front.height, edge ? edge.width / edge.height : null);
  const { points, order } = block(w, h, d);
  const mesh = gl.createVertexArray();
  const empty = gl.createVertexArray();
  gl.bindVertexArray(mesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
  for (const i of [0, 1]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
  }

  const eye = 7;
  gl.useProgram(piece.program);
  gl.uniform3f(piece.at("size"), w, h, d);
  gl.uniform3f(piece.at("plain"), ...plainColour(edge));
  gl.uniform2i(piece.at("has"), back ? 1 : 0, edge ? 1 : 0);
  gl.uniform1f(piece.at("eye"), eye);
  // Keeps the picture crisp when it is seen at an angle.
  const slant = gl.getExtension("EXT_texture_filter_anisotropic");
  [["tFront", front], ["tBack", back], ["tEdge", edge]].forEach(([name, photo], i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, (photo as HTMLCanvasElement | undefined) ?? makeCanvas(1, 1));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (slant) gl.texParameterf(gl.TEXTURE_2D, slant.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.uniform1i(piece.at(name as string), i);
  });
  const [turn, view] = [piece.at("turn"), piece.at("view")];
  const [middle, corner, unit, thick] = ["middle", "corner", "unit", "thick"].map(shadow.at);
  gl.enable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    draw(yaw, pitch) {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 3);
      const [pw, ph] = [Math.round(box.width * ratio), Math.round(box.height * ratio)];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const room = [box.width - 2 * BESIDE, box.height - ABOVE - BELOW];
      const scale = Math.max(40, Math.min(room[0] / w, room[1] / h) * 0.92) * ratio;
      const centre = [pw / 2, ph - (ABOVE + room[1] / 2) * ratio];
      const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(shadow.program);
      gl.bindVertexArray(empty);
      gl.uniform2f(middle, centre[0], centre[1]);
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) => {
        const [px, py] = [(x * w) / 2, (y * h) / 2];
        const near = 1 - (px * sy * cp + py * sp) / eye;
        return [(px * cy) / near, (py * cp - px * sy * sp) / near];
      });
      gl.uniform2fv(corner, corners);
      gl.uniform1f(thick, (d / 2) * Math.max(Math.abs(sy), Math.abs(sp)));
      gl.uniform1f(unit, scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(piece.program);
      gl.bindVertexArray(mesh);
      gl.uniformMatrix3fv(turn, false, [cy, -sy * sp, sy * cp, 0, cp, sp, -sy, -cy * sp, cy * cp]);
      gl.uniform4f(view, (2 * scale) / pw, (2 * scale) / ph, (2 * centre[0]) / pw - 1, (2 * centre[1]) / ph - 1);
      gl.drawElements(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
