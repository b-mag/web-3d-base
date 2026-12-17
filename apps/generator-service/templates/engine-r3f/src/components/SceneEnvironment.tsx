import { Environment, Grid, Lightformer, Sky } from '@react-three/drei';

/** Low, front-left sun so shadows fall to the back-right — visible from the default camera. */
export const SUN_POSITION: [number, number, number] = [-9, 14, 10];

/**
 * Lighting and surroundings. Everything is procedural (no HDR downloads), so the viewport
 * looks the same offline and behind corporate firewalls.
 */
export function SceneEnvironment({ showGrid = true }: { showGrid?: boolean }) {
  return (
    <>
      <color attach="background" args={['#dfe6ec']} />
      <fog attach="fog" args={['#dfe6ec', 50, 180]} />
      <Sky sunPosition={SUN_POSITION} turbidity={5} rayleigh={1.1} mieCoefficient={0.004} mieDirectionalG={0.85} distance={900} />

      <hemisphereLight args={['#e4edf6', '#6e6252', 0.55]} />
      <directionalLight
        castShadow
        position={SUN_POSITION}
        intensity={2.8}
        color="#fff4e2"
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />

      {/* Soft studio-style reflections for metal and paint. */}
      <Environment resolution={256} environmentIntensity={0.55}>
        <Lightformer form="rect" intensity={2.2} position={[0, 6, -10]} scale={[14, 5, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[-10, 3, 2]} rotation-y={Math.PI / 2} scale={[10, 3, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[10, 3, 2]} rotation-y={-Math.PI / 2} scale={[10, 3, 1]} />
        <Lightformer form="ring" intensity={3} position={[0, 12, 0]} rotation-x={Math.PI / 2} scale={4} />
      </Environment>

      <mesh name="ground" rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color="#c3c9cd" roughness={0.95} metalness={0} />
      </mesh>
      {showGrid && (
        <Grid
          position={[0, 0.002, 0]}
          infiniteGrid
          cellSize={1}
          sectionSize={5}
          cellThickness={0.6}
          sectionThickness={1.1}
          cellColor="#9aa5ae"
          sectionColor="#6f7c88"
          fadeDistance={70}
          fadeStrength={1.4}
        />
      )}
    </>
  );
}
