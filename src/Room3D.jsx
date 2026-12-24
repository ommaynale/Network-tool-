import { useRef } from 'react';
import { BackSide, Vector3 } from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { ROOM } from '../shared/spots.js';
import { formatNumber, speedColor } from '../shared/readings.js';

const HALF = ROOM.width / 2;
const MARKER_HEIGHT = 1;
const WOOD = '#a9794f';

function Box({ size, color, ...props }) {
  return (
    <mesh {...props}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

/** Drawn from the inside only, so walls facing the camera don't block the view. */
function Shell() {
  return (
    <>
      <mesh position={[0, ROOM.height / 2, 0]}>
        <boxGeometry args={[ROOM.width, ROOM.height, ROOM.depth]} />
        <meshStandardMaterial attach="material-0" color="#dfe5ea" side={BackSide} />
        <meshStandardMaterial attach="material-1" color="#dfe5ea" side={BackSide} />
        <meshStandardMaterial attach="material-2" color="#f7f8f9" side={BackSide} />
        <meshStandardMaterial attach="material-3" color="#cdb798" side={BackSide} />
        <meshStandardMaterial attach="material-4" color="#e9edf0" side={BackSide} />
        <meshStandardMaterial attach="material-5" color="#e9edf0" side={BackSide} />
      </mesh>
      <gridHelper args={[ROOM.width, ROOM.width, '#a48f70', '#b9a383']} position={[0, 0.005, 0]} />
    </>
  );
}

function Window() {
  return (
    <group position={[0, 1.65, -HALF + 0.03]}>
      <Box size={[1.5, 1.2, 0.05]} color="#ffffff" />
      <mesh position={[0, 0, 0.01]}>
        <boxGeometry args={[1.36, 1.06, 0.05]} />
        <meshStandardMaterial color="#9fd3f2" emissive="#6fb6e0" emissiveIntensity={0.35} />
      </mesh>
      <Box size={[0.05, 1.06, 0.07]} position={[0, 0, 0.02]} color="#ffffff" />
      <Box size={[1.36, 0.05, 0.07]} position={[0, 0, 0.02]} color="#ffffff" />
    </group>
  );
}

function Table() {
  return (
    <group position={[HALF - 0.4, 0, 0]}>
      <Box size={[0.7, 0.05, 1.2]} position={[0, 0.72, 0]} color={WOOD} />
      {[-0.3, 0.3].flatMap((x) =>
        [-0.54, 0.54].map((z) => (
          <Box key={`${x}${z}`} size={[0.05, 0.7, 0.05]} position={[x, 0.35, z]} color="#7d5636" />
        )),
      )}
    </group>
  );
}

function Shelf() {
  return (
    <group position={[-HALF + 0.16, 0, 0]}>
      {[-0.5, 0.5].map((z) => (
        <Box key={z} size={[0.3, 1.8, 0.04]} position={[0, 0.9, z]} color="#7d5636" />
      ))}
      {[0.1, 0.65, 1.2, 1.78].map((y) => (
        <Box key={y} size={[0.3, 0.04, 1]} position={[0, y, 0]} color={WOOD} />
      ))}
    </group>
  );
}

function CeilingFan() {
  const blades = useRef();
  useFrame((_, delta) => {
    blades.current.rotation.y += Math.min(delta, 0.1) * 0.8; // about 8 s per turn
  });
  return (
    <group position={[0, ROOM.height, 0]}>
      <mesh position={[0, -0.15, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.3]} />
        <meshStandardMaterial color="#5b6670" />
      </mesh>
      <group ref={blades} position={[0, -0.33, 0]}>
        <mesh>
          <cylinderGeometry args={[0.1, 0.1, 0.1, 24]} />
          <meshStandardMaterial color="#5b6670" />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <group key={i} rotation={[0, (i * Math.PI) / 2, 0]}>
            <Box size={[0.55, 0.02, 0.14]} position={[0.36, 0, 0]} color="#8a6a4c" />
          </group>
        ))}
      </group>
    </group>
  );
}

function Marker({ spot, reading, selected, onSelect }) {
  const color = speedColor(reading);
  return (
    <group position={[spot.x, 0, spot.z]}>
      <mesh position={[0, MARKER_HEIGHT / 2, 0]}>
        <cylinderGeometry args={[0.015, 0.015, MARKER_HEIGHT]} />
        <meshStandardMaterial color="#4a5560" />
      </mesh>
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.17, selected ? 0.31 : 0.22, 32]} />
        <meshBasicMaterial color={selected ? '#16202a' : color} />
      </mesh>
      <mesh
        position={[0, MARKER_HEIGHT, 0]}
        scale={selected ? 1.3 : 1}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(spot.id);
        }}
      >
        <sphereGeometry args={[0.16, 24, 16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} />
      </mesh>
    </group>
  );
}

const point = new Vector3();

/** Keeps the HTML labels above their markers as the camera moves. */
function LabelPositions({ spots, elements }) {
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    for (const spot of spots) {
      const element = elements.current[spot.id];
      if (!element) continue;
      point.set(spot.x, MARKER_HEIGHT + 0.2, spot.z).project(camera);
      // Stay inside the view on narrow screens.
      const margin = element.offsetWidth / 2 + 4;
      const x = Math.min(Math.max(((point.x + 1) / 2) * size.width, margin), size.width - margin);
      const y = ((1 - point.y) / 2) * size.height;
      element.style.visibility = point.z < 1 ? 'visible' : 'hidden';
      element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      element.style.zIndex = Math.round((1 - point.z) * 10000); // nearest on top
    }
  });
  return null;
}

export default function Room3D({ spots, readings, selectedId, onSelect }) {
  const elements = useRef({});
  return (
    <>
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [4.2, 6.6, 8.2], fov: 42 }}
        onCreated={({ camera, size }) => {
          // Start further back on narrow screens so the whole room fits.
          camera.position.multiplyScalar(Math.max(1, (1.2 * size.height) / size.width));
        }}
      >
        <ambientLight intensity={2.2} />
        <directionalLight position={[3, 6, 5]} intensity={1.6} />
        <Shell />
        <Window />
        <Table />
        <Shelf />
        <CeilingFan />
        {spots.map((spot) => (
          <Marker
            key={spot.id}
            spot={spot}
            reading={readings[spot.id]}
            selected={spot.id === selectedId}
            onSelect={onSelect}
          />
        ))}
        <LabelPositions spots={spots} elements={elements} />
        <OrbitControls
          target={[0, 0.8, 0]}
          enablePan={false}
          minDistance={3}
          maxDistance={18}
          maxPolarAngle={Math.PI / 2 - 0.05}
        />
      </Canvas>
      <div className="labels">
        {spots.map((spot) => {
          const reading = readings[spot.id];
          return (
            <div
              key={spot.id}
              ref={(element) => {
                elements.current[spot.id] = element;
              }}
              className={`label${spot.id === selectedId ? ' selected' : ''}`}
              style={{ borderColor: speedColor(reading) }}
              data-label={spot.id}
            >
              <span>{spot.name}</span>
              <strong>{reading ? `${formatNumber(reading.download)} Mbps` : 'Not measured'}</strong>
            </div>
          );
        })}
      </div>
    </>
  );
}
