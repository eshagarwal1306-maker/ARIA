"use client";

import { Suspense, Component, type ReactNode, useRef, useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Sphere, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { LAUNCH_REGIONS } from "@/lib/global-problem-stats";
import { GlobeVisual } from "@/components/aria/globe-visual";

function latLngToVector3(lat: number, lng: number, radius: number) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

function Marker({ lat, lng }: { lat: number; lng: number }) {
  const pos = useMemo(() => latLngToVector3(lat, lng, 1.02), [lat, lng]);
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 3) * 0.12);
  });
  return (
    <mesh ref={ref} position={pos}>
      <sphereGeometry args={[0.022, 12, 12]} />
      <meshBasicMaterial color="#34d399" />
    </mesh>
  );
}

function EarthScene() {
  const ref = useRef<THREE.Mesh>(null);
  const [colorMap, bumpMap] = useTexture([
    "https://raw.githubusercontent.com/mrdoob/three.js/r128/examples/textures/planets/earth_atmos_2048.jpg",
    "https://raw.githubusercontent.com/mrdoob/three.js/r128/examples/textures/planets/earth_normal_2048.jpg",
  ]);

  return (
    <group>
      <Sphere ref={ref} args={[1, 48, 48]}>
        <meshPhongMaterial
          map={colorMap}
          bumpMap={bumpMap}
          bumpScale={0.04}
          specular={new THREE.Color("#111")}
          shininess={8}
        />
      </Sphere>
      <Sphere args={[1.012, 48, 48]}>
        <meshBasicMaterial color="#6366f1" transparent opacity={0.1} side={THREE.BackSide} />
      </Sphere>
      {LAUNCH_REGIONS.map(r => (
        <Marker key={r.id} lat={r.lat} lng={r.lng} />
      ))}
    </group>
  );
}

function GlobeCanvas({ className = "", active = true }: { className?: string; active?: boolean }) {
  return (
    <div className={`relative w-full h-full min-h-[280px] ${className}`}>
      <Canvas
        camera={{ position: [0, 0, 2.5], fov: 42 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        style={{ background: "transparent", width: "100%", height: "100%" }}
        frameloop={active ? "always" : "never"}
      >
        <ambientLight intensity={0.45} />
        <directionalLight position={[5, 3, 5]} intensity={1.1} />
        <Suspense fallback={null}>
          <EarthScene />
        </Suspense>
        <OrbitControls
          enablePan={false}
          enableZoom={false}
          autoRotate={active}
          autoRotateSpeed={0.5}
          minPolarAngle={Math.PI / 3.5}
          maxPolarAngle={Math.PI / 1.5}
        />
      </Canvas>
    </div>
  );
}

class GlobeErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function Globe3D({
  className = "",
  active = true,
}: {
  className?: string;
  active?: boolean;
}) {
  const fallback = (
    <div className={`flex items-center justify-center w-full h-full min-h-[280px] ${className}`}>
      <GlobeVisual size={240} />
    </div>
  );

  return (
    <GlobeErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <GlobeCanvas className={className} active={active} />
      </Suspense>
    </GlobeErrorBoundary>
  );
}
