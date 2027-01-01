import fragment from './fragment.glsl?raw';
import vertex from './vertex.glsl?raw';
export const segments = 240,
  lines = 27,
  dust = 1700;
export function prepare(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  if (!program) throw Error('WebGL unavailable');
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw Error('Shader not available');
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? 'Shader failed');
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) ?? 'Link failed');
  gl.useProgram.call(gl, program);
  const uniforms = {
    paper: gl.getUniformLocation(program, 'paper'),
    density: gl.getUniformLocation(program, 'density'),
    time: gl.getUniformLocation(program, 'time'),
    mouse: gl.getUniformLocation(program, 'mouse'),
    aspect: gl.getUniformLocation(program, 'aspect'),
    px: gl.getUniformLocation(program, 'px'),
    stage: gl.getUniformLocation(program, 'stage'),
    dist: gl.getUniformLocation(program, 'dist'),
    hit: gl.getUniformLocation(program, 'hit'),
    power: gl.getUniformLocation(program, 'power'),
    age: gl.getUniformLocation(program, 'age'),
  };
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const software = !!debug && /swiftshader|llvmpipe/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  const maxBuffer = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  const capacity = software ? 43000 : 350000;
  attachGeometry(gl, capacity);
  const attrib = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(attrib);
  gl.vertexAttribPointer(attrib, 4, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  return { uniforms, attrib, capacity, maxBuffer, software };
}
function attachGeometry(gl: WebGLRenderingContext, capacity: number) {
  const data = new Float32Array(4 * (dust + capacity + lines * (segments + 1)));
  let offset = 0,
    seed = 123;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < dust * 4; i++) data[offset++] = random();
  for (let i = 0; i < capacity; i++) {
    // Every prefix of the R2 sequence covers both axes when the adaptive draw count changes.
    data[offset++] = (0.5 + i * 0.7548776662) % 1;
    data[offset++] = (0.5 + i * 0.569840291) % 1;
    data[offset++] = random();
    data[offset++] = 0;
  }
  // Indices start at the first thread so even the desktop mesh fits in 16 bits.
  const edges = new Uint16Array(2 * lines * segments);
  let n = 0;
  for (let j = 0; j < lines; j++)
    for (let i = 0; i <= segments; i++) {
      data[offset++] = i / segments;
      data[offset++] = (j + 0.5) / lines;
      data[offset++] = 0.5;
      data[offset++] = j === 13 ? 3 : 2;
      if (i) {
        const end = j * (segments + 1) + i;
        edges[n++] = end - 1;
        edges[n++] = end;
      }
    }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, edges, gl.STATIC_DRAW);
}
