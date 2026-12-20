import { useEffect, useRef, useState } from 'react';
import { defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';
import SimMap from './SimMap';

export default function HeroSim() {
  const simRef = useRef<SearchSim | null>(null);
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const home = defaultConfig().home;

  useEffect(() => {
    const sim = new SearchSim(defaultConfig({ droneCount: 3, failAtS: null, failKind: null, gpsNoiseM: 0, commsDelayMs: 0 }));
    simRef.current = sim;
    setSnap(sim.snapshot());
    const timer = window.setInterval(() => {
      const current = simRef.current;
      if (!current) return;
      if (current.snapshot().done) {
        current.reset();
      } else {
        current.step();
        current.step();
      }
      setSnap(current.snapshot());
    }, 180);
    return () => window.clearInterval(timer);
  }, []);

  const photo = Math.round((snap?.progress.photo ?? 0) * 100);
  return (
    <div className="hero-sim">
      <div className="hero-sim-bar">
        <span>시뮬레이션 · 실제 비행 아님</span>
        <span>가상 드론 3대</span>
        <span>촬영 {photo}%</span>
      </div>
      <SimMap snap={snap} satellite home={home} camera="area" />
    </div>
  );
}
