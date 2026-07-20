"use client";

import { Html, Line } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import worldAtlas from "world-atlas/countries-110m.json";
import type { ProductMarketResult } from "@/lib/products/market-types";

const MAP_WIDTH = 7.4;
const MAP_HEIGHT = 3.7;

type WorldTopology = Topology<{ countries: GeometryCollection }>;
type MapPoint = [number, number, number];

export function flatMapPoint(latitude: number, longitude: number, depth = 0.1): MapPoint {
  return [
    THREE.MathUtils.clamp(longitude, -180, 180) / 180 * MAP_WIDTH / 2,
    THREE.MathUtils.clamp(latitude, -90, 90) / 90 * MAP_HEIGHT / 2,
    depth,
  ];
}

function splitAtDateLine(coordinates: number[][]): number[][][] {
  const sections: number[][][] = [];
  let section: number[][] = [];
  for (const coordinate of coordinates) {
    const previous = section.at(-1);
    if (previous && Math.abs(previous[0] - coordinate[0]) > 180) {
      if (section.length > 1) sections.push(section);
      section = [];
    }
    section.push(coordinate);
  }
  if (section.length > 1) sections.push(section);
  return sections;
}

const topology = worldAtlas as unknown as WorldTopology;
const worldBorders = mesh(topology, topology.objects.countries).coordinates
  .flatMap(splitAtDateLine)
  .map((line) => line.map(([longitude, latitude]) => flatMapPoint(latitude, longitude, 0.105)));

const latitudeLines = [-60, -30, 0, 30, 60].map((latitude) => (
  Array.from({ length: 73 }, (_, index) => flatMapPoint(latitude, index * 5 - 180, 0.08))
));
const longitudeLines = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map((longitude) => (
  Array.from({ length: 37 }, (_, index) => flatMapPoint(index * 5 - 90, longitude, 0.08))
));

export function MarketMapScene({ result, reducedMotion }: { result: ProductMarketResult | null; reducedMotion: boolean }) {
  const marker = useRef<THREE.Group>(null);
  const markerPosition = useMemo(
    () => result?.countryCode ? flatMapPoint(result.latitude, result.longitude, 0.16) : null,
    [result],
  );

  useFrame(({ clock }) => {
    if (!marker.current || reducedMotion) return;
    const pulse = 1 + Math.sin(clock.elapsedTime * 3.4) * 0.08;
    marker.current.scale.setScalar(pulse);
  });

  return (
    <group position={[0, 0.35, 0]} rotation={[-0.035, 0, 0]}>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[MAP_WIDTH + 0.2, MAP_HEIGHT + 0.2, 0.14]} />
        <meshStandardMaterial color="#041a12" emissive="#063323" emissiveIntensity={0.34} roughness={0.78} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0, 0.076]}>
        <planeGeometry args={[MAP_WIDTH, MAP_HEIGHT]} />
        <meshBasicMaterial color="#08271c" transparent opacity={0.93} />
      </mesh>
      {latitudeLines.map((points, index) => (
        <Line key={`latitude-${index}`} points={points} color="#6ef0a2" lineWidth={0.45} transparent opacity={0.12} />
      ))}
      {longitudeLines.map((points, index) => (
        <Line key={`longitude-${index}`} points={points} color="#6ef0a2" lineWidth={0.45} transparent opacity={0.1} />
      ))}
      {worldBorders.map((points, index) => (
        <Line key={`country-${index}`} points={points} color="#8bd3ae" lineWidth={0.8} transparent opacity={0.48} />
      ))}
      {markerPosition && result && (
        <group ref={marker} position={markerPosition}>
          <pointLight position={[0, 0, 0.4]} intensity={5} distance={1.6} color="#c9f15a" />
          <mesh>
            <circleGeometry args={[0.075, 28]} />
            <meshBasicMaterial color="#efffc7" toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, -0.006]} scale={2.3}>
            <ringGeometry args={[0.07, 0.12, 32]} />
            <meshBasicMaterial color="#c9f15a" transparent opacity={0.62} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
          <Html center position={[0, 0.27, 0.05]} distanceFactor={6.5} style={{ pointerEvents: "none" }}>
            <span
              className="market-map__label"
              style={{
                display: "block",
                minWidth: 70,
                padding: "6px 8px",
                color: "#142019",
                background: "#c9f15a",
                border: "1px solid #efffc7",
                font: "900 8px Arial, sans-serif",
                textAlign: "center",
                textTransform: "uppercase",
                letterSpacing: ".1em",
                boxShadow: "0 0 25px #c9f15a66",
                whiteSpace: "nowrap",
              }}
            >
              {result.countryCode} · {result.sellers.length}
            </span>
          </Html>
        </group>
      )}
    </group>
  );
}
