import type { AppApi } from '@app/core';
import { viewCommands } from '@app/engine-r3f';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { START_SPOTS } from '../config';
import { getSession, type RtsSession } from '../net/session';
import { Atmosphere } from './Atmosphere';
import { Buildings } from './Buildings';
import { SelectionBox, useRtsClick } from './Controls';
import { Effects } from './Effects';
import { heightfield } from './heightfield';
import { ParticlesProvider } from './Particles';
import { PostFx } from './PostFx';
import { Props } from './Props';
import { Terrain } from './Terrain';
import { Units } from './Units';

export const BASE_VIEW: [number, number, number] = [0, 24, 46];

/** Everything RTS-SILICON draws inside the 3D viewport. */
export function World3D(_: { api: AppApi }) {
  const session = getSession();
  const seed = useSyncExternalStore(session?.subscribe ?? (() => () => {}), () => session?.curr?.seed ?? 0);
  if (!session) return null;
  return (
    <>
      <Atmosphere />
      {seed ? <Planet session={session} seed={seed} /> : null}
      <PostFx />
    </>
  );
}

function Planet({ session, seed }: { session: RtsSession; seed: number }) {
  const hf = heightfield(seed);
  const onClick = useRtsClick(session, hf);
  useCameraOnBase(session);
  return (
    <ParticlesProvider>
      <Terrain session={session} seed={seed} onClick={onClick} />
      <Props session={session} seed={seed} hf={hf} />
      <Buildings session={session} hf={hf} />
      <Units session={session} hf={hf} />
      <Effects session={session} hf={hf} />
      <SelectionBox session={session} hf={hf} />
    </ParticlesProvider>
  );
}

/** Moves the camera to your base when you first get one (also after joining as VS). */
function useCameraOnBase(session: RtsSession) {
  const spot = useSyncExternalStore(session.subscribe, () => session.myFaction()?.spot ?? -1);
  const done = useRef(-1);
  useEffect(() => {
    if (spot < 0 || done.current === spot) return;
    done.current = spot;
    const [x, z] = START_SPOTS[spot]!;
    // Wait a frame so the camera controls exist.
    const t = setTimeout(() => viewCommands.focus([x, 0, z], BASE_VIEW), 50);
    return () => clearTimeout(t);
  }, [spot]);
}
