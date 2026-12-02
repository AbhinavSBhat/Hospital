import { useEffect, useRef } from 'react';

interface SyringeCanvasProps {
  dark: boolean;
}

export function SyringeCanvas({ dark }: SyringeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = 1;
    let height = 1;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(rect.width, 1);
      height = Math.max(rect.height, 1);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const TAU = Math.PI * 2;
    const buildCylinder = (
      rTop: number,
      rBot: number,
      len: number,
      yCenter: number,
      steps: number,
      colorFn: (angle: number) => string
    ) =>
      Array.from({ length: steps }, (_, idx) => {
        const a1 = (idx / steps) * TAU;
        const a2 = ((idx + 1) / steps) * TAU;
        return {
          p: [
            [Math.cos(a1) * rTop, yCenter - len / 2, Math.sin(a1) * rTop],
            [Math.cos(a2) * rTop, yCenter - len / 2, Math.sin(a2) * rTop],
            [Math.cos(a2) * rBot, yCenter + len / 2, Math.sin(a2) * rBot],
            [Math.cos(a1) * rBot, yCenter + len / 2, Math.sin(a1) * rBot],
          ] as [number, number, number][],
          c: colorFn((a1 + a2) / 2),
        };
      });

    const buildCap = (radius: number, y: number, steps: number, color: string) => ({
      p: Array.from({ length: steps }, (_, idx) => {
        const angle = (idx / steps) * TAU;
        return [Math.cos(angle) * radius, y, Math.sin(angle) * radius] as [number, number, number];
      }),
      c: color,
    });

    const hsla = (h: number, s: number, l: number, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
    const startTime = performance.now();

    const render = (now: number) => {
      if (!canvas.isConnected) return;
      const t = reducedMotion ? 1.2 : (now - startTime) / 1000;
      const floatY = Math.sin(t * 1.3) * 9;
      const plunge = reducedMotion ? 10 : (Math.sin(t * 1.6) + 1) * 16;
      const rx = 0.24 + Math.sin(t * 0.7) * 0.06;
      const ry = 0.35 + Math.sin(t * 0.65) * 0.3;
      const rz = -0.62 + Math.cos(t * 0.5) * 0.04;
      const scale = height / 340;

      const rotate = (pt: [number, number, number]): [number, number, number] => {
        let [x, y, z] = pt;
        let cos = Math.cos(rx);
        let sin = Math.sin(rx);
        [y, z] = [y * cos - z * sin, y * sin + z * cos];
        cos = Math.cos(ry);
        sin = Math.sin(ry);
        [x, z] = [x * cos + z * sin, -x * sin + z * cos];
        cos = Math.cos(rz);
        sin = Math.sin(rz);
        [x, y] = [x * cos - y * sin, x * sin + y * cos];
        return [x * scale, (y + floatY) * scale, z * scale];
      };

      const project = (pt: [number, number, number]): [number, number] => {
        const persp = 640 / (640 + pt[2]);
        return [width / 2 + pt[0] * persp, height / 2 + pt[1] * persp];
      };

      const specular = (angle: number) => Math.max(0, Math.cos(angle - 0.5)) ** 4;
      const glassColor = (angle: number) =>
        dark
          ? `rgba(190,215,255,${0.1 + specular(angle) * 0.4})`
          : `rgba(37,86,224,${0.08 + specular(angle) * 0.3})`;

      const liquidHeight = Math.max(28, 78 - plunge);
      const faces = [
        ...buildCylinder(26, 26, 6, -132 + plunge, 24, (a) => hsla(222, 80, 45 + Math.cos(a) * 14)),
        buildCap(26, -135 + plunge, 24, hsla(222, 85, 62)),
        ...buildCylinder(6.5, 6.5, 86, -88 + plunge, 14, (a) =>
          hsla(215, 18, 72 + Math.cos(a) * 18)
        ),
        ...buildCylinder(19, 19, 13, -44 + plunge, 22, (a) => hsla(222, 40, 16 + Math.cos(a) * 8)),
        ...buildCylinder(18.6, 18.6, liquidHeight, 41 - liquidHeight / 2, 22, (a) =>
          hsla(222, 90, 52 + Math.cos(a) * 14, 0.92)
        ),
        ...buildCylinder(33, 33, 6, -68, 26, (a) =>
          dark
            ? `rgba(226,232,240,${0.7 + Math.cos(a) * 0.2})`
            : `rgba(255,255,255,${0.85 + Math.cos(a) * 0.1})`
        ),
        ...buildCylinder(21.5, 21.5, 114, -11, 26, glassColor),
        ...buildCylinder(13, 9.5, 16, 54, 18, (a) => hsla(222, 70, 40 + Math.cos(a) * 14)),
        ...buildCylinder(6.5, 4.5, 11, 67, 14, (a) => hsla(210, 25, 78 + Math.cos(a) * 14)),
        ...buildCylinder(2.1, 0.7, 74, 108, 10, (a) => hsla(210, 30, 82 + Math.cos(a) * 12)),
      ]
        .map((face) => {
          const rotated = face.p.map(rotate);
          return {
            p: rotated,
            c: face.c,
            z: rotated.reduce((acc, pt) => acc + pt[2], 0) / rotated.length,
          };
        })
        .sort((a, b) => b.z - a.z);

      ctx.clearRect(0, 0, width, height);
      const [gx, gy] = project(rotate([0, 0, 0]));
      const gradRadius = 150 * scale;
      const grad = ctx.createRadialGradient(gx, gy, 10, gx, gy, gradRadius);
      grad.addColorStop(0, dark ? 'rgba(107,147,255,0.28)' : 'rgba(37,86,224,0.16)');
      grad.addColorStop(1, 'rgba(37,86,224,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, gradRadius, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.16)' : 'rgba(16,24,40,0.2)';
      ctx.lineWidth = 0.6;

      for (const face of faces) {
        const projected = face.p.map(project);
        ctx.beginPath();
        projected.forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = face.c;
        ctx.fill();
        ctx.stroke();
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    resize();
    rafId = requestAnimationFrame(render);
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [dark]);

  return (
    <div ref={containerRef} className="relative h-64 w-full sm:h-72">
      <canvas ref={canvasRef} aria-hidden="true" className="h-full w-full" />
    </div>
  );
}
