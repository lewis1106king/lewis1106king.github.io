import { useEffect, useRef } from 'react';
import type { SimSnapshot } from '../sim/engine';
import { colorOf } from '../public/SimMap';

const ORIGIN = { lat: 37.5018, lng: 127.003 };

function project(lat: number, lng: number, width: number, height: number) {
  const x = (lng - ORIGIN.lng) * 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
  const z = (lat - ORIGIN.lat) * 111_320;
  return { x: width * 0.5 + x * 0.72, y: height * 0.52 - z * 0.72 };
}

export default function FallbackStage({ snap, scene }: { snap: SimSnapshot | null; scene: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const draw = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#050814';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#164e63';
      for (let x = 0; x < width; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      if (!snap) return;
      snap.partitions.forEach((part, index) => {
        ctx.beginPath();
        part.path.forEach((point, pointIndex) => {
          const p = project(point.lat, point.lng, width, height);
          if (pointIndex === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
        ctx.fillStyle = `${colorOf(index)}33`;
        ctx.fill();
        ctx.strokeStyle = colorOf(index);
        ctx.stroke();
      });
      if (scene >= 4) {
        for (const cell of snap.cells) {
          if (cell.state !== 'photographed' && cell.state !== 'confirmed') continue;
          const a = project(cell.south, cell.west, width, height);
          const b = project(cell.north, cell.east, width, height);
          ctx.fillStyle = '#22d3ee55';
          ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        }
      }
      snap.drones.forEach((drone, index) => {
        const p = project(drone.lat, drone.lng, width, height);
        ctx.fillStyle = drone.lost || drone.fault ? '#ef4444' : colorOf(index);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.font = '12px sans-serif';
        ctx.fillText(drone.callsign, p.x + 10, p.y - 8);
      });
    };
    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [snap, scene]);
  return <canvas ref={ref} className="cine-canvas" aria-label="2D 대체 시연" />;
}
