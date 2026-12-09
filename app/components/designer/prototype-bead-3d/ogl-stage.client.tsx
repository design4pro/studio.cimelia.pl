// PROTOTYPE (issue #150) variant C: OGL (minimal WebGL lib, ~no scene-graph extras). It has no PBR material, so the shading
// below is hand-written (GGX-less "PBR-lite": fresnel + roughness-widened softbox highlight + clearcoat lobe + fake iridescence).
import { useEffect, useRef } from "react";
import { Camera, Geometry, Mesh, Program, Renderer, Transform } from "ogl";
import { attachOrbit, buildBeadMesh, cameraPos, FINISH_MATERIAL, makeOrbit, type StageProps } from "./model";

const vertex = /* glsl */ `#version 300 es
in vec3 position; in vec3 normal; in vec3 instanceOffset; in vec3 instanceColor;
uniform mat4 viewMatrix; uniform mat4 projectionMatrix;
out vec3 vN; out vec3 vW; out vec3 vC;
void main() {
  float c = cos(instanceOffset.z), s = sin(instanceOffset.z);
  mat2 R = mat2(c, s, -s, c);
  vec3 p = vec3(R * position.xy, position.z) + vec3(instanceOffset.xy, 0.0);
  vN = vec3(R * normal.xy, normal.z);
  vW = p; vC = instanceColor;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const fragment = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec3 vC;
uniform vec3 cameraPosition;
uniform float rough; uniform float metal; uniform float coat; uniform float irid; uniform float opacity;
out vec4 outColor;
vec3 env(vec3 r, float rg) {
  vec3 sky = mix(vec3(0.16, 0.16, 0.18), vec3(0.95, 0.96, 1.0), clamp(r.z * 0.5 + 0.5, 0.0, 1.0));
  vec3 box = normalize(vec3(0.4, 0.6, 1.0));
  float sp = pow(max(dot(r, box), 0.0), mix(180.0, 6.0, rg)) * mix(6.0, 0.6, rg);
  vec3 box2 = normalize(vec3(-0.7, -0.2, 0.8));
  float sp2 = pow(max(dot(r, box2), 0.0), mix(90.0, 5.0, rg)) * mix(2.5, 0.4, rg);
  return mix(sky, vec3(0.55), rg * 0.5) + vec3(sp + sp2);
}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N; // bore faces are lit from the inside
  vec3 col = pow(vC, vec3(2.2));
  float nv = max(dot(N, V), 0.0);
  vec3 L = normalize(vec3(0.4, 0.6, 1.0));
  vec3 F0 = mix(vec3(0.04), col, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-V, N);
  vec3 diff = (1.0 - metal) * col * (vec3(0.30) + max(dot(N, L), 0.0) * 0.9);
  vec3 spec = F * env(r, rough);
  vec3 cc = vec3(0.04 + 0.96 * pow(1.0 - nv, 5.0)) * env(r, 0.05) * coat;
  vec3 rgb = diff + spec + cc;
  if (irid > 0.0) rgb *= mix(vec3(1.0), 0.75 + 0.5 * cos(6.2831 * (nv * 1.2 + vec3(0.0, 0.33, 0.67))), irid * 0.6);
  rgb = rgb / (rgb + 0.9) * 1.55; // soft shoulder, not full tone mapping
  outColor = vec4(pow(rgb, vec3(1.0 / 2.2)), opacity);
}`;

export default function OglStage({ scene: spec, animate, onFirstFrame, onError }: StageProps) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    try {
      const renderer = new Renderer({ dpr: Math.min(devicePixelRatio, 2), antialias: true, alpha: true });
      const gl = renderer.gl;
      el.appendChild(gl.canvas as HTMLCanvasElement);
      (gl.canvas as HTMLCanvasElement).style.cssText = "display:block;width:100%;height:100%;touch-action:none";
      const cam = new Camera(gl, { fov: 30, near: 0.1, far: 2000 });
      const scene = new Transform();
      const mesh = buildBeadMesh(spec.shape, spec.length, spec.diameter, spec.hole, spec.count > 100 ? 10 : 24, spec.count > 100 ? 2 : 6);
      const off = new Float32Array(spec.count * 3);
      off.set(spec.instances);
      const colors = new Float32Array(spec.count * 3);
      const rgb = spec.palette.map((h) => [1, 3, 5].map((k) => Number.parseInt(h.slice(k, k + 2), 16) / 255));
      for (let i = 0; i < spec.count; i++) colors.set(rgb[spec.colorIdx[i]], i * 3);
      const geometry = new Geometry(gl, {
        position: { size: 3, data: mesh.position },
        normal: { size: 3, data: mesh.normal },
        index: { data: mesh.index },
        instanceOffset: { instanced: 1, size: 3, data: off },
        instanceColor: { instanced: 1, size: 3, data: colors },
      });
      const f = FINISH_MATERIAL[spec.finish];
      const program = new Program(gl, {
        vertex,
        fragment,
        transparent: f.opacity < 1,
        cullFace: false,
        uniforms: {
          rough: { value: f.roughness },
          metal: { value: f.metalness },
          coat: { value: f.clearcoat },
          irid: { value: f.iridescence },
          opacity: { value: f.opacity },
        },
      });
      const mesh3 = new Mesh(gl, { geometry, program });
      mesh3.setParent(scene);
      const orbit = makeOrbit(animate, spec.single);
      const size = () => {
        const w = el.clientWidth || 600;
        const h = el.clientHeight || 400;
        renderer.setSize(w, h);
        cam.perspective({ aspect: w / h });
      };
      size();
      const ro = new ResizeObserver(() => {
        size();
        draw();
      });
      ro.observe(el);
      let first = true;
      let raf = 0;
      let last = performance.now();
      function draw() {
        const p = cameraPos(orbit, spec, gl.canvas.width / gl.canvas.height);
        cam.position.set(p[0], p[1], p[2]);
        cam.up.set(0, 1, 0);
        cam.lookAt([0, 0, 0]);
        renderer.render({ scene, camera: cam });
        if (first) {
          first = false;
          requestAnimationFrame(() => onFirstFrame());
        }
      }
      const loop = (now: number) => {
        orbit.t += (now - last) / 1000;
        last = now;
        draw();
        raf = requestAnimationFrame(loop);
      };
      orbit.onChange = () => {
        if (!animate) draw();
      };
      const detach = attachOrbit(gl.canvas as HTMLCanvasElement, orbit);
      if (animate) raf = requestAnimationFrame(loop);
      else draw();
      return () => {
        cancelAnimationFrame(raf);
        detach();
        ro.disconnect();
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        (gl.canvas as HTMLCanvasElement).remove();
      };
    } catch (e) {
      onError(e);
    }
  }, [spec, animate, onFirstFrame, onError]);
  return <div ref={host} className="size-full" />;
}
