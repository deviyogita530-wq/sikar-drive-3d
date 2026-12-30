import { memo, useEffect, useRef } from 'react';
import {
  MAP_LANDMARKS,
  PIPRALI_CIRCLE_POS,
  PIPRALI_INNER_RADIUS,
  PIPRALI_OUTER_RADIUS,
  RAILWAY_HALF_SPAN,
  RAILWAY_Z,
  ROAD_SEGMENTS,
  ROUNDABOUT_INNER_RADIUS,
  ROUNDABOUT_OUTER_RADIUS,
} from '../sim/mapData';

interface RadarProps {
  x: number;
  z: number;
  yaw: number;
  zoneName: string;
  getTraffic: () => { x: number; z: number }[];
  getRemotePlayers?: () => { x: number; z: number; color: string; name: string }[];
  getTrain?: () => { x: number; z: number };
  targetX?: number | null;
  targetZ?: number | null;
}

const LABELED_LANDMARK_IDS = new Set([
  'piprali-circle',
  'bagiya-hotel',
  'katrathal',
  'shekhawati-uni',
  'kudan',
  'home-village',
  'sabzi-mandi',
  'nh52',
]);

export const Radar = memo(function Radar({
  x,
  z,
  yaw,
  zoneName,
  getTraffic,
  getRemotePlayers,
  getTrain,
  targetX,
  targetZ,
}: RadarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = 0.24; // px per meter (covers Kalyan Circle, Piprali, Nawalgarh Rd, Katrathal, Kudan & Village)

    ctx.clearRect(0, 0, w, h);

    // Subtle radar disc background
    ctx.fillStyle = 'rgba(10, 14, 21, 0.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 3, 0, Math.PI * 2);
    ctx.clip();

    // Subtle distance rings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    [28, 52].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Transform into world centered on player
    ctx.translate(cx, cy);

    // Road segments
    ROAD_SEGMENTS.forEach((r) => {
      ctx.fillStyle = r.surface === 'asphalt' ? '#475569' : '#785a3c';
      const rx = (r.xMin - x) * scale;
      const ry = (r.zMin - z) * scale;
      const rw = (r.xMax - r.xMin) * scale;
      const rh = (r.zMax - r.zMin) * scale;
      ctx.fillRect(rx, ry, rw, rh);
    });

    // Sikar Junction Railway Track line
    const ryLine = (RAILWAY_Z - z) * scale;
    const rxStart = (-RAILWAY_HALF_SPAN - x) * scale;
    const rxEnd = (RAILWAY_HALF_SPAN - x) * scale;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(rxStart, ryLine);
    ctx.lineTo(rxEnd, ryLine);
    ctx.stroke();
    ctx.setLineDash([]);

    // Moving Indian Railways Train bar
    if (getTrain) {
      const tr = getTrain();
      const tx = (tr.x - x) * scale;
      const ty = (tr.z - z) * scale;
      if (Math.hypot(tx, ty) < cx + 22) {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(tx - 14, ty - 2, 18, 4);
      }
    }

    // Kalyan Circle roundabout
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = (ROUNDABOUT_OUTER_RADIUS - ROUNDABOUT_INNER_RADIUS) * scale;
    ctx.beginPath();
    ctx.arc(-x * scale, -z * scale, (ROUNDABOUT_OUTER_RADIUS + ROUNDABOUT_INNER_RADIUS) * 0.5 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Piprali Circle roundabout
    const pcx = (PIPRALI_CIRCLE_POS.x - x) * scale;
    const pcy = (PIPRALI_CIRCLE_POS.z - z) * scale;
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = (PIPRALI_OUTER_RADIUS - PIPRALI_INNER_RADIUS) * scale;
    ctx.beginPath();
    ctx.arc(pcx, pcy, (PIPRALI_OUTER_RADIUS + PIPRALI_INNER_RADIUS) * 0.5 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Ghanta Ghar center dot
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(-x * scale, -z * scale, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Landmark pins & crisp short zone labels
    ctx.font = '700 6.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    MAP_LANDMARKS.forEach((lm) => {
      if (lm.id === 'ghanta-ghar') return;
      const lx = (lm.x - x) * scale;
      const ly = (lm.z - z) * scale;
      if (Math.hypot(lx, ly) > cx - 6) return;
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (LABELED_LANDMARK_IDS.has(lm.id)) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
        ctx.fillText(lm.shortName, lx, ly + 4);
      }
    });

    // Active mission route line & clamped edge beacon
    if (typeof targetX === 'number' && typeof targetZ === 'number') {
      const tx = (targetX - x) * scale;
      const ty = (targetZ - z) * scale;
      const dist = Math.hypot(tx, ty);
      const maxR = cx - 9;
      const dx = dist > maxR ? (tx / dist) * maxR : tx;
      const dy = dist > maxR ? (ty / dist) * maxR : ty;

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(dx, dy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(dx, dy, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // AI traffic dots
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    const cars = getTraffic();
    for (let i = 0; i < cars.length; i++) {
      const tx = (cars[i].x - x) * scale;
      const ty = (cars[i].z - z) * scale;
      if (Math.hypot(tx, ty) > cx - 6) continue;
      ctx.fillRect(tx - 1.5, ty - 1.5, 3, 3);
    }

    // Remote multiplayer drivers
    if (getRemotePlayers) {
      const peers = getRemotePlayers();
      for (let i = 0; i < peers.length; i++) {
        const px = (peers[i].x - x) * scale;
        const py = (peers[i].z - z) * scale;
        const d = Math.hypot(px, py);
        if (d > cx - 8) continue;
        ctx.fillStyle = peers[i].color;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Player heading arrow (center)
    ctx.rotate(yaw);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5.5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Outer bezel ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.stroke();
  }, [x, z, yaw, getTraffic, getRemotePlayers, getTrain, targetX, targetZ]);

  return (
    <div className="flex flex-col items-start gap-1.5 pointer-events-none">
      <div className="relative rounded-full p-0.5 shadow-xl bg-black/45">
        <canvas
          ref={canvasRef}
          width={126}
          height={126}
          className="w-[90px] h-[90px] md:w-[120px] md:h-[120px] block rounded-full"
          aria-label="Sikar GPS Radar"
        />
        <span className="absolute top-1 left-1/2 -translate-x-1/2 text-[9px] font-bold tracking-wider text-amber-300/90">
          N
        </span>
      </div>
      <div className="hud-glass-subtle rounded-lg px-2.5 py-1 text-[11px] font-medium text-white/95 whitespace-nowrap">
        {zoneName}
      </div>
    </div>
  );
});
