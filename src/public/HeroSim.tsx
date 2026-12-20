import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';
import SimMap from './SimMap';

const Sim3D = lazy(() => import('./Sim3D'));

function webglOk(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

export default function HeroSim() {
  const simRef = useRef<SearchSim | null>(null);
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const [use3d, setUse3d] = useState(false);
  const home = defaultConfig().home;

  useEffect(() => {
    setUse3d(webglOk() && window.innerWidth >= 768);
    const sim = new SearchSim(defaultConfig({ droneCount: 3, failAtS: 24, failKind: 'lost', gpsNoiseM: 0, commsDelayMs: 0 }));
    simRef.current = sim;
    setSnap(sim.snapshot());
    const timer = window.setInterval(() => {
      const current = simRef.current;
      if (!current) return;
      if (current.snapshot().done) current.reset();
      else {
        current.step();
        current.step();
      }
      setSnap(current.snapshot());
    }, 180);
    return () => window.clearInterval(timer);
  }, []);

  const photo = ((snap?.progress.photo ?? 0) * 100).toFixed(1);
  return (
    <div className="hero-sim">
      <div className="hero-sim-bar">
        <span>시뮬레이션 · 실제 비행 아님</span>
        <span>가상 드론 3대</span>
        <span>촬영 완료율 {photo}%</span>
      </div>
      {use3d ? (
        <Suspense fallback={<div className="sim-map sim-3d" aria-label="3D 시뮬레이션 불러오는 중" />}>
          <Sim3D snap={snap} followId={null} fpv={false} fitArea quality="low" cameraMode="overview" />
        </Suspense>
      ) : (
        <SimMap snap={snap} satellite home={home} camera="area" />
      )}
    </div>
  );
}
