import { useEffect, useRef } from 'react';

export default function ThermalView({ active }: { active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return undefined;
    let frame = 0;
    let tick = 0;
    const draw = () => {
      tick += 1;
      const image = ctx.createImageData(canvas.width, canvas.height);
      for (let i = 0; i < image.data.length; i += 4) {
        const n = 20 + ((i * 13 + tick * 7) % 40);
        image.data[i] = n;
        image.data[i + 1] = n + 10;
        image.data[i + 2] = 40;
        image.data[i + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      if (active) {
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.ellipse(150, 80, 16, 28, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f8fafc';
      ctx.font = '14px sans-serif';
      ctx.fillText('모의 영상 · 실제 열화상 아님', 8, 18);
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [active]);
  return <canvas ref={ref} width={280} height={160} aria-label="모의 열화상 영상" />;
}
