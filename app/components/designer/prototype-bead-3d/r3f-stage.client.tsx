// PROTOTYPE (issue #150) variant B: react-three-fiber. Same scene as variant A, declared in JSX. No drei (it would add size).
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, Color, type InstancedMesh, Object3D, PMREMGenerator } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { attachOrbit, buildBeadMesh, cameraPos, FINISH_MATERIAL, makeOrbit, type SceneSpec, type StageProps } from "./model";

function Env() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pm = new PMREMGenerator(gl);
    const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = tex;
    return () => {
      scene.environment = null;
      tex.dispose();
      pm.dispose();
    };
  }, [gl, scene]);
  return null;
}

function Beads({ spec }: { spec: SceneSpec }) {
  const ref = useRef<InstancedMesh>(null);
  const geo = useMemo(() => {
    const mesh = buildBeadMesh(spec.shape, spec.length, spec.diameter, spec.hole, spec.count > 100 ? 10 : 24, spec.count > 100 ? 2 : 6);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(mesh.position, 3));
    g.setAttribute("normal", new BufferAttribute(mesh.normal, 3));
    g.setIndex(new BufferAttribute(mesh.index, 1));
    return g;
  }, [spec]);
  useLayoutEffect(() => {
    const inst = ref.current;
    if (!inst) return;
    const o = new Object3D();
    const c = new Color();
    for (let i = 0; i < spec.count; i++) {
      o.position.set(spec.instances[i * 3], spec.instances[i * 3 + 1], 0);
      o.rotation.set(0, 0, spec.instances[i * 3 + 2]);
      o.updateMatrix();
      inst.setMatrixAt(i, o.matrix);
      inst.setColorAt(i, c.set(spec.palette[spec.colorIdx[i]]));
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }, [spec]);
  const f = FINISH_MATERIAL[spec.finish];
  return (
    <instancedMesh ref={ref} args={[geo, undefined, spec.count]} frustumCulled={false}>
      <meshPhysicalMaterial
        roughness={f.roughness}
        metalness={f.metalness}
        clearcoat={f.clearcoat}
        clearcoatRoughness={0.08}
        iridescence={f.iridescence}
        transparent={f.opacity < 1}
        opacity={f.opacity}
      />
    </instancedMesh>
  );
}

function Rig({ spec, animate, onFirstFrame }: { spec: SceneSpec; animate: boolean; onFirstFrame: () => void }) {
  const { camera, gl, invalidate, size } = useThree();
  const orbit = useMemo(() => makeOrbit(animate, spec.single), [animate, spec.single]);
  const first = useRef(true);
  useEffect(() => {
    orbit.onChange = invalidate;
    return attachOrbit(gl.domElement, orbit);
  }, [gl, orbit, invalidate]);
  useFrame((_, dt) => {
    orbit.t += dt;
    const p = cameraPos(orbit, spec, size.width / size.height);
    camera.position.set(p[0], p[1], p[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    if (first.current) {
      first.current = false;
      requestAnimationFrame(() => onFirstFrame());
    }
  });
  return null;
}

export default function R3fStage({ scene, animate, onFirstFrame, onError }: StageProps) {
  useEffect(() => {
    const h = (e: ErrorEvent) => onError(e.error);
    addEventListener("error", h);
    return () => removeEventListener("error", h);
  }, [onError]);
  return (
    <Canvas
      frameloop={animate ? "always" : "demand"}
      dpr={[1, 2]}
      camera={{ fov: 30, near: 0.1, far: 2000, position: [0, 0, 100] }}
      flat gl={{ antialias: true }}
      style={{ touchAction: "none" }}
    >
      <Env />
      <directionalLight position={[0.4, 0.6, 1]} intensity={1.2} />
      <Beads spec={scene} />
      <Rig spec={scene} animate={animate} onFirstFrame={onFirstFrame} />
    </Canvas>
  );
}
