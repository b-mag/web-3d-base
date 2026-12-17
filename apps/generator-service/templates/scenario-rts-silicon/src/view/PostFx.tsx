import { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';

/** Neon bloom, film grain and a soft vignette for the grimy, smog-noir look. */
export function PostFx() {
  return (
    <EffectComposer multisampling={0}>
      <Bloom mipmapBlur intensity={0.8} luminanceThreshold={0.75} luminanceSmoothing={0.2} />
      <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.35} />
      <Vignette offset={0.35} darkness={0.55} />
    </EffectComposer>
  );
}
