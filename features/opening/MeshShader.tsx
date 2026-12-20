"use client";

import { useEffect, useRef } from "react";

/**
 * Monochrome "mesh drift" background for the opening screen. Original WebGL1 fragment shader (domain-warped noise with
 * soft contour lines), written for TANIN in the spirit of the referenced 21st.dev shader, whose source was not
 * reachable without an account. No dependencies.
 *
 * Cost controls: renders at a reduced resolution, caps at ~30 fps, pauses off-screen and in hidden tabs, and draws a
 * single still frame when the user prefers reduced motion. If WebGL is unavailable it renders nothing and the page's
 * CSS background shows instead.
 */
const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
const FRAG = `precision highp float;
uniform vec2 r;uniform float t;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1.,0.)),u.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
vec2 uv=(gl_FragCoord.xy-.5*r)/min(r.x,r.y);
float tt=t*.035;
vec2 q=vec2(fbm(uv*1.3+tt),fbm(uv*1.3-tt+3.1));
vec2 w=vec2(fbm(uv*1.15+2.*q+vec2(1.7,9.2)+tt*1.4),fbm(uv*1.15+2.*q+vec2(8.3,2.8)-tt));
float f=fbm(uv*1.05+2.3*w);
float bands=abs(fract(f*8.)-.5);
float line=1.-smoothstep(0.,.05,bands);
float v=pow(f,2.4)*.5+line*f*.28;
v*=1.-smoothstep(.15,1.35,length(uv*vec2(.85,1.)));
v+=(h(gl_FragCoord.xy+fract(t))-.5)*.03;
gl_FragColor=vec4(vec3(v*.92,v*.94,v),1.);
}`;

export default function MeshShader({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // Start on the server-rendered mesh until the first successful draw.
    delete canvas.dataset.ready;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false });
    if (!gl || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) {
      canvas.style.display = "none";
      return;
    }
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) {
      canvas.style.display = "none";
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      canvas.style.display = "none";
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    if (!buf) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(prog, "r");
    const uT = gl.getUniformLocation(prog, "t");

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Bound the cost of the five noise passes independently of display density.
    const lowPower = (navigator.hardwareConcurrency ?? 4) <= 4;
    const budget = lowPower ? 180_000 : 400_000;
    const resize = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const scale = Math.min(lowPower ? 0.55 : 0.8, Math.sqrt(budget / (width * height)));
      const w = Math.max(1, Math.floor(width * scale));
      const h = Math.max(1, Math.floor(height * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    const fallback = () => { delete canvas.dataset.ready; };
    canvas.addEventListener("webglcontextlost", fallback);
    const draw = (seconds: number) => {
      gl.uniform2f(uR, canvas.width, canvas.height);
      gl.uniform1f(uT, seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!canvas.dataset.ready && !gl.isContextLost()) canvas.dataset.ready = "true";
    };

    let raf = 0;
    let visible = false;
    let nextDraw = 0;
    const interval = 1000 / 30;
    const start = performance.now();
    const loop = (now: number) => {
      raf = 0;
      if (!visible || document.hidden || reduce.matches) return;
      if (now >= nextDraw - 0.5) {
        nextDraw = (now - nextDraw >= interval ? now : nextDraw) + interval;
        draw((now - start) / 1000 + 12);
      }
      raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!visible || document.hidden || reduce.matches) {
        cancelAnimationFrame(raf);
        raf = 0;
        if (visible && !document.hidden && reduce.matches) draw(18);
        return;
      }
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e?.isIntersecting ?? true;
      kick();
    });
    io.observe(canvas);
    // Avoid a synchronous layout read for every frame.
    const ro = new ResizeObserver(() => {
      resize();
      kick();
    });
    ro.observe(canvas);
    resize();
    document.addEventListener("visibilitychange", kick);
    reduce.addEventListener("change", kick);
    kick();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", kick);
      reduce.removeEventListener("change", kick);
      canvas.removeEventListener("webglcontextlost", fallback);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={`tn-mesh-live block h-full w-full ${className}`} />;
}
