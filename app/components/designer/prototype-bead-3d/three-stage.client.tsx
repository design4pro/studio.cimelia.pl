// PROTOTYPE (issue #150) variant A: plain three.js, one InstancedMesh, MeshPhysicalMaterial + RoomEnvironment (PMREM).
import { useEffect, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  InstancedMesh,
  MeshPhysicalMaterial,
  Object3D,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { attachOrbit, buildBeadMesh, cameraPos, FINISH_MATERIAL, makeOrbit, type StageProps } from "./model";

export default function ThreeStage({ scene: spec, animate, onFirstFrame, onError }: StageProps) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    try {
      const renderer = new WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      el.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
      const scene = new Scene();
      const pm = new PMREMGenerator(renderer);
      scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      const key = new DirectionalLight(0xffffff, 1.2);
      key.position.set(0.4, 0.6, 1);
      scene.add(key);

      const mesh = buildBeadMesh(spec.shape, spec.length, spec.diameter, spec.hole, spec.count > 100 ? 10 : 24, spec.count > 100 ? 2 : 6);
      const geo = new BufferGeometry();
      geo.setAttribute("position", new BufferAttribute(mesh.position, 3));
      geo.setAttribute("normal", new BufferAttribute(mesh.normal, 3));
      geo.setIndex(new BufferAttribute(mesh.index, 1));
      const f = FINISH_MATERIAL[spec.finish];
      const mat = new MeshPhysicalMaterial({
        roughness: f.roughness,
        metalness: f.metalness,
        clearcoat: f.clearcoat,
        clearcoatRoughness: 0.08,
        iridescence: f.iridescence,
        transparent: f.opacity < 1,
        opacity: f.opacity,
        envMapIntensity: 1,
      });
      const inst = new InstancedMesh(geo, mat, spec.count);
      const o = new Object3D();
      const c = new Color();
      for (let i = 0; i < spec.count; i++) {
        o.position.set(spec.instances[i * 3], spec.instances[i * 3 + 1], 0);
        o.rotation.set(0, 0, spec.instances[i * 3 + 2]);
        o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
        inst.setColorAt(i, c.set(spec.palette[spec.colorIdx[i]]));
      }
      scene.add(inst);

      const cam = new PerspectiveCamera(30, 1, 0.1, 2000);
      const orbit = makeOrbit(animate, spec.single);
      const size = () => {
        const w = el.clientWidth || 600;
        const h = el.clientHeight || 400;
        renderer.setSize(w, h, false);
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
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
        const p = cameraPos(orbit, spec, cam.aspect);
        cam.position.set(p[0], p[1], p[2]);
        cam.up.set(0, 1, 0);
        cam.lookAt(0, 0, 0);
        renderer.render(scene, cam);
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
      const off = attachOrbit(renderer.domElement, orbit);
      if (animate) raf = requestAnimationFrame(loop);
      else draw();
      return () => {
        cancelAnimationFrame(raf);
        off();
        ro.disconnect();
        geo.dispose();
        mat.dispose();
        inst.dispose();
        pm.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    } catch (e) {
      onError(e);
    }
  }, [spec, animate, onFirstFrame, onError]);
  return <div ref={host} className="size-full" />;
}
