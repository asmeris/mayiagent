"use client";
/* eslint-disable @next/next/no-img-element -- the source is a runtime product-page media proxy inside a Three.js HTML billboard */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import type { ModelKind } from "@/lib/runway/show";

interface ProductModelProps {
  kind: ModelKind;
  accent: string;
  reducedMotion: boolean;
  productUrl?: string;
}

/** Linked product-page media when available, with a procedural category model as the resilient fallback. */
export function ProductModel({ kind, accent, reducedMotion, productUrl }: ProductModelProps) {
  let procedural = <CrystalModel accent={accent} />;
  if (kind === "gpu") procedural = <GpuModel accent={accent} reducedMotion={reducedMotion} />;
  else if (kind === "desktop") procedural = <DesktopModel accent={accent} />;
  else if (kind === "camera") procedural = <CameraModel accent={accent} />;
  else if (kind === "laptop") procedural = <LaptopModel accent={accent} />;
  else if (kind === "headphones") procedural = <HeadphonesModel accent={accent} />;
  else if (kind === "controller") procedural = <ControllerModel accent={accent} />;

  return productUrl ? <ProductPageMedia key={productUrl} productUrl={productUrl} fallback={procedural} /> : procedural;
}

function ProductPageMedia({ productUrl, fallback }: { productUrl: string; fallback: ReactNode }) {
  const [mediaState, setMediaState] = useState<"loading" | "loaded" | "failed">("loading");
  const [mediaSrc, setMediaSrc] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    void fetch(`/api/products/media?productUrl=${encodeURIComponent(productUrl)}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok || response.status === 204) throw new Error("Product media is unavailable.");
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setMediaSrc(objectUrl);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setMediaState("failed");
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [productUrl]);

  return (
    <group>
      {mediaState !== "loaded" && fallback}
      {mediaState !== "failed" && (
        <Html center distanceFactor={7.2} position={[0, 0.08, 0]} zIndexRange={[3, 0]} style={{ pointerEvents: "none" }}>
          <figure className={`runway-product-media ${mediaState === "loaded" ? "runway-product-media--loaded" : ""}`}>
            {mediaSrc && <img src={mediaSrc} alt="" onLoad={() => setMediaState("loaded")} onError={() => setMediaState("failed")} />}
            <figcaption>Linked product-page media</figcaption>
          </figure>
        </Html>
      )}
    </group>
  );
}

function Fan({ position, accent, reducedMotion, reverse }: { position: [number, number, number]; accent: string; reducedMotion: boolean; reverse?: boolean }) {
  const blades = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (blades.current && !reducedMotion) blades.current.rotation.z += delta * (reverse ? -7.5 : 7.5);
  });
  return (
    <group position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <torusGeometry args={[0.3, 0.045, 10, 28]} />
        <meshStandardMaterial color="#101815" roughness={0.5} metalness={0.55} />
      </mesh>
      <group ref={blades}>
        {Array.from({ length: 7 }, (_, index) => {
          const angle = (index / 7) * Math.PI * 2;
          return (
            <mesh key={index} position={[Math.cos(angle) * 0.16, Math.sin(angle) * 0.16, 0]} rotation={[0, 0, angle + 0.55]}>
              <boxGeometry args={[0.055, 0.21, 0.018]} />
              <meshStandardMaterial color="#28352f" roughness={0.4} metalness={0.5} />
            </mesh>
          );
        })}
        <mesh>
          <cylinderGeometry args={[0.075, 0.075, 0.04, 20]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.7} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

function GpuModel({ accent, reducedMotion }: { accent: string; reducedMotion: boolean }) {
  return (
    <group>
      {/* shroud */}
      <RoundedBox args={[2.05, 0.34, 1.02]} radius={0.06} smoothness={4} castShadow>
        <meshStandardMaterial color="#1b2420" roughness={0.38} metalness={0.62} />
      </RoundedBox>
      {/* glowing accent spine */}
      <mesh position={[0, 0.185, 0]}>
        <boxGeometry args={[1.9, 0.035, 0.12]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.6} toneMapped={false} />
      </mesh>
      {/* fans */}
      <Fan position={[-0.52, 0.18, 0]} accent={accent} reducedMotion={reducedMotion} />
      <Fan position={[0.52, 0.18, 0]} accent={accent} reducedMotion={reducedMotion} reverse />
      {/* backplate fins */}
      {[-0.32, -0.16, 0, 0.16, 0.32].map((z) => (
        <mesh key={z} position={[0, -0.02, z]}>
          <boxGeometry args={[2.12, 0.3, 0.045]} />
          <meshStandardMaterial color="#2b3833" roughness={0.45} metalness={0.6} />
        </mesh>
      ))}
      {/* IO bracket */}
      <mesh position={[1.08, 0.02, 0]}>
        <boxGeometry args={[0.06, 0.5, 0.92]} />
        <meshStandardMaterial color="#9aa8a1" roughness={0.3} metalness={0.85} />
      </mesh>
      {/* gold connector teeth */}
      {Array.from({ length: 12 }, (_, index) => (
        <mesh key={index} position={[-0.62 + index * 0.085, -0.24, 0.34]}>
          <boxGeometry args={[0.055, 0.14, 0.16]} />
          <meshStandardMaterial color="#e8c860" roughness={0.25} metalness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function DesktopModel({ accent }: { accent: string }) {
  return (
    <group>
      <RoundedBox args={[1.15, 0.6, 1.15]} radius={0.09} smoothness={5} castShadow>
        <meshStandardMaterial color="#cfd8d3" roughness={0.28} metalness={0.72} />
      </RoundedBox>
      {/* inset top plate with glowing ring */}
      <mesh position={[0, 0.305, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.34, 40]} />
        <meshStandardMaterial color="#aeb9b3" roughness={0.35} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0.31, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.29, 0.34, 40]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
      {/* front ports + status light */}
      {[-0.18, 0, 0.18].map((x) => (
        <mesh key={x} position={[x, -0.06, 0.585]}>
          <boxGeometry args={[0.12, 0.05, 0.02]} />
          <meshStandardMaterial color="#202824" roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0.4, -0.06, 0.585]}>
        <circleGeometry args={[0.028, 12]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={2} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Pocket gimbal camera: vertical grip, screen, articulated head, and lens. */
function CameraModel({ accent }: { accent: string }) {
  return (
    <group rotation={[0.02, -0.18, -0.03]}>
      <RoundedBox args={[0.48, 1.22, 0.34]} radius={0.1} smoothness={5} position={[0, -0.18, 0]} castShadow>
        <meshStandardMaterial color="#202725" roughness={0.42} metalness={0.58} />
      </RoundedBox>
      {/* rotatable portrait screen */}
      <RoundedBox args={[0.36, 0.5, 0.035]} radius={0.035} smoothness={4} position={[0, 0.02, 0.19]}>
        <meshStandardMaterial color="#080d0c" roughness={0.22} metalness={0.25} />
      </RoundedBox>
      <mesh position={[0, 0.02, 0.211]}>
        <planeGeometry args={[0.28, 0.4]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.48} toneMapped={false} />
      </mesh>
      <mesh position={[0, -0.35, 0.19]}>
        <circleGeometry args={[0.035, 20]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.6} toneMapped={false} />
      </mesh>
      {/* gimbal arm and camera head */}
      <mesh position={[-0.18, 0.57, 0]}>
        <boxGeometry args={[0.08, 0.34, 0.1]} />
        <meshStandardMaterial color="#69716e" roughness={0.3} metalness={0.8} />
      </mesh>
      <mesh position={[0, 0.72, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.22, 0.035, 10, 32, Math.PI * 1.55]} />
        <meshStandardMaterial color="#69716e" roughness={0.3} metalness={0.8} />
      </mesh>
      <RoundedBox args={[0.58, 0.42, 0.38]} radius={0.08} smoothness={5} position={[0.08, 0.78, 0]} castShadow>
        <meshStandardMaterial color="#171d1b" roughness={0.38} metalness={0.62} />
      </RoundedBox>
      <mesh position={[0.08, 0.78, 0.23]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.16, 0.19, 0.18, 32]} />
        <meshStandardMaterial color="#0a0f0e" roughness={0.2} metalness={0.75} />
      </mesh>
      <mesh position={[0.08, 0.78, 0.325]}>
        <circleGeometry args={[0.105, 32]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.62} roughness={0.08} metalness={0.2} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Open notebook silhouette with a lit display, keyboard, and trackpad. */
function LaptopModel({ accent }: { accent: string }) {
  return (
    <group rotation={[0, -0.12, 0]}>
      <RoundedBox args={[1.65, 0.12, 1.02]} radius={0.06} smoothness={4} position={[0, -0.34, 0.14]} castShadow>
        <meshStandardMaterial color="#aeb8b4" roughness={0.25} metalness={0.78} />
      </RoundedBox>
      <group position={[0, 0.19, -0.37]} rotation={[-0.08, 0, 0]}>
        <RoundedBox args={[1.62, 1.02, 0.08]} radius={0.06} smoothness={4} castShadow>
          <meshStandardMaterial color="#818c87" roughness={0.27} metalness={0.76} />
        </RoundedBox>
        <mesh position={[0, 0, 0.046]}>
          <planeGeometry args={[1.43, 0.83]} />
          <meshStandardMaterial color="#07110e" roughness={0.24} />
        </mesh>
        <mesh position={[0, 0, 0.049]}>
          <planeGeometry args={[1.22, 0.08]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.4} toneMapped={false} />
        </mesh>
      </group>
      {/* keyboard rows */}
      {Array.from({ length: 24 }, (_, index) => {
        const column = index % 8;
        const row = Math.floor(index / 8);
        return (
          <mesh key={index} position={[-0.57 + column * 0.164, -0.265, -0.03 + row * 0.14]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.12, 0.09]} />
            <meshStandardMaterial color="#28312e" roughness={0.62} />
          </mesh>
        );
      })}
      <mesh position={[0, -0.263, 0.39]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.56, 0.26]} />
        <meshStandardMaterial color="#8c9792" roughness={0.35} metalness={0.6} />
      </mesh>
    </group>
  );
}

/** Over-ear headphones with a padded band and two illuminated ear cups. */
function HeadphonesModel({ accent }: { accent: string }) {
  return (
    <group position={[0, -0.05, 0]} rotation={[0.05, -0.16, 0]}>
      <mesh position={[0, 0.18, 0]}>
        <torusGeometry args={[0.63, 0.09, 14, 48, Math.PI]} />
        <meshStandardMaterial color="#242c29" roughness={0.42} metalness={0.55} />
      </mesh>
      <mesh position={[0, 0.18, -0.015]} scale={0.9}>
        <torusGeometry args={[0.63, 0.035, 10, 48, Math.PI]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.3} toneMapped={false} />
      </mesh>
      {[-0.64, 0.64].map((x) => (
        <group key={x} position={[x, -0.21, 0]} rotation={[0, x < 0 ? -0.1 : 0.1, 0]}>
          <mesh position={[0, 0.2, 0]}>
            <boxGeometry args={[0.08, 0.38, 0.09]} />
            <meshStandardMaterial color="#6d7773" roughness={0.3} metalness={0.78} />
          </mesh>
          <RoundedBox args={[0.3, 0.48, 0.28]} radius={0.11} smoothness={5} castShadow>
            <meshStandardMaterial color="#151b19" roughness={0.35} metalness={0.58} />
          </RoundedBox>
          <RoundedBox args={[0.23, 0.39, 0.06]} radius={0.09} smoothness={4} position={[0, 0, 0.17]}>
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.65} roughness={0.3} toneMapped={false} />
          </RoundedBox>
        </group>
      ))}
    </group>
  );
}

/** Stream controller with an LCD key grid, touch strip, and four dials. */
function ControllerModel({ accent }: { accent: string }) {
  return (
    <group rotation={[-0.18, -0.12, 0]}>
      <RoundedBox args={[1.7, 0.26, 1.04]} radius={0.1} smoothness={5} castShadow>
        <meshStandardMaterial color="#111816" roughness={0.36} metalness={0.62} />
      </RoundedBox>
      {Array.from({ length: 8 }, (_, index) => {
        const column = index % 4;
        const row = Math.floor(index / 4);
        return (
          <RoundedBox key={index} args={[0.27, 0.055, 0.25]} radius={0.025} smoothness={3} position={[-0.52 + column * 0.35, 0.155, -0.28 + row * 0.31]}>
            <meshStandardMaterial color={index % 2 === 0 ? accent : "#8ecfff"} emissive={index % 2 === 0 ? accent : "#8ecfff"} emissiveIntensity={0.72} toneMapped={false} />
          </RoundedBox>
        );
      })}
      <mesh position={[0, 0.158, 0.24]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.35, 0.1]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.1} toneMapped={false} />
      </mesh>
      {[-0.51, -0.17, 0.17, 0.51].map((x) => (
        <mesh key={x} position={[x, 0.2, 0.42]}>
          <cylinderGeometry args={[0.1, 0.12, 0.14, 24]} />
          <meshStandardMaterial color="#76817c" roughness={0.27} metalness={0.82} />
        </mesh>
      ))}
    </group>
  );
}

function CrystalModel({ accent }: { accent: string }) {
  return (
    <group>
      <mesh castShadow rotation={[0.4, 0.2, 0.1]}>
        <icosahedronGeometry args={[0.62, 0]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.35} roughness={0.15} metalness={0.35} flatShading />
      </mesh>
      <mesh rotation={[0.4, 0.2, 0.1]} scale={1.18}>
        <icosahedronGeometry args={[0.62, 0]} />
        <meshBasicMaterial color={accent} wireframe transparent opacity={0.22} />
      </mesh>
    </group>
  );
}
