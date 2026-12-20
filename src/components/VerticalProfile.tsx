import {
  AIRSPACE_COLORS,
  type AirspaceConflict,
  type RouteSample,
  type Waypoint,
} from '../types/airspace';
import { haversineNm } from '../utils/geo';

interface VerticalProfileProps {
  waypoints: Waypoint[];
  samples: RouteSample[];
  conflicts: AirspaceConflict[];
  totalDistNm: number;
  playbackProgress: number;
  elevationFt: number;
}

export function VerticalProfile({
  waypoints,
  samples,
  conflicts,
  totalDistNm,
  playbackProgress,
  elevationFt,
}: VerticalProfileProps) {
  if (waypoints.length < 2 || totalDistNm <= 0) return null;

  const width = 720;
  const height = 118;
  const padL = 44;
  const padR = 16;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxAlt = Math.max(
    12000,
    ...waypoints.map((w) => w.altFt + 1500),
    ...conflicts.map((c) => Math.min(18000, c.ceilingFt + 1000))
  );

  const xOf = (dist: number) => padL + (dist / totalDistNm) * plotW;
  const yOf = (alt: number) =>
    padT + plotH - (Math.max(0, Math.min(maxAlt, alt)) / maxAlt) * plotH;

  // Compute cumulative distance for each waypoint
  const wpPts: { dist: number; alt: number; name: string }[] = [];
  let acc = 0;
  waypoints.forEach((wp, i) => {
    if (i > 0) {
      acc += haversineNm(
        waypoints[i - 1].lat,
        waypoints[i - 1].lon,
        wp.lat,
        wp.lon
      );
    }
    wpPts.push({ dist: acc, alt: wp.altFt, name: wp.name });
  });

  const pathD = samples
    .map(
      (s, i) =>
        `${i === 0 ? 'M' : 'L'} ${xOf(s.distNm).toFixed(1)} ${yOf(s.altFt).toFixed(1)}`
    )
    .join(' ');

  const groundY = yOf(elevationFt);
  const acX = xOf(playbackProgress * totalDistNm);

  return (
    <div className="border-t border-slate-800/90 bg-slate-950/90 px-4 py-2 backdrop-blur">
      <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
        <span className="font-semibold uppercase tracking-wider text-slate-300">
          Vertical Flight Profile
        </span>
        <span className="font-mono">
          Total: {totalDistNm.toFixed(1)} NM · Field Elev: {elevationFt.toLocaleString()}&apos; MSL
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-24 w-full select-none overflow-visible"
      >
        {/* Horizontal grid lines */}
        {[0, 5000, 10000, 15000]
          .filter((a) => a <= maxAlt)
          .map((alt) => (
            <g key={alt}>
              <line
                x1={padL}
                y1={yOf(alt)}
                x2={width - padR}
                y2={yOf(alt)}
                stroke="rgba(148, 163, 184, 0.14)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={yOf(alt) + 3}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[9px]"
              >
                {alt === 0 ? '0' : `${alt / 1000}k`}
              </text>
            </g>
          ))}

        {/* Conflict airspace blocks */}
        {conflicts.map((c) => {
          const x1 = xOf(c.entryDistNm);
          const x2 = Math.max(x1 + 3, xOf(c.exitDistNm));
          const yTop = yOf(c.ceilingFt);
          const yBot = yOf(c.floorFt);
          return (
            <rect
              key={c.airspaceId}
              x={x1}
              y={yTop}
              width={x2 - x1}
              height={Math.max(2, yBot - yTop)}
              fill={AIRSPACE_COLORS[c.airspaceClass]}
              fillOpacity={0.22}
              stroke={AIRSPACE_COLORS[c.airspaceClass]}
              strokeOpacity={0.7}
              strokeWidth={1}
            />
          );
        })}

        {/* Field elevation baseline */}
        <line
          x1={padL}
          y1={groundY}
          x2={width - padR}
          y2={groundY}
          stroke="#475569"
          strokeWidth={1.5}
        />

        {/* Flight altitude path */}
        <path d={pathD} fill="none" stroke="#facc15" strokeWidth={2.2} />

        {/* Aircraft progress line */}
        <line
          x1={acX}
          y1={padT}
          x2={acX}
          y2={padT + plotH}
          stroke="#38bdf8"
          strokeWidth={1.2}
          strokeDasharray="2 2"
        />

        {/* Waypoint nodes */}
        {wpPts.map((wp, idx) => (
          <g key={idx}>
            <circle
              cx={xOf(wp.dist)}
              cy={yOf(wp.alt)}
              r={3.5}
              fill="#facc15"
              stroke="#0f172a"
              strokeWidth={1.2}
            />
            <text
              x={xOf(wp.dist)}
              y={height - 5}
              textAnchor="middle"
              className="fill-slate-400 font-mono text-[9px]"
            >
              {wp.name}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
