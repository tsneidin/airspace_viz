import {
  AIRSPACE_COLORS,
  type AirspaceConflict,
  type AirspaceExcursion,
  type RouteSample,
  type Waypoint,
} from '../types/airspace';
import { haversineNm } from '../utils/geo';

interface VerticalProfileProps {
  waypoints: Waypoint[];
  samples: RouteSample[];
  conflicts: AirspaceConflict[];
  excursions: AirspaceExcursion[];
  totalDistNm: number;
  playbackProgress: number;
  elevationFt: number;
}

export function VerticalProfile({
  waypoints,
  samples,
  conflicts,
  excursions,
  totalDistNm,
  playbackProgress,
  elevationFt,
}: VerticalProfileProps) {
  if (waypoints.length < 2 || totalDistNm <= 0) return null;

  const width = 880;
  const height = 172;
  const padL = 56;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const rawMax = Math.max(
    10000,
    ...waypoints.map((w) => w.altFt + 1500),
    ...conflicts.map((c) => Math.min(18000, c.ceilingFt + 1000))
  );
  const maxAlt = Math.ceil(rawMax / 2000) * 2000;

  const xOf = (dist: number) => padL + (dist / totalDistNm) * plotW;
  const yOf = (alt: number) =>
    padT + plotH - (Math.max(0, Math.min(maxAlt, alt)) / maxAlt) * plotH;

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

  const areaD = `${pathD} L ${xOf(totalDistNm).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL} ${(padT + plotH).toFixed(1)} Z`;

  const altStep = maxAlt <= 10000 ? 2000 : maxAlt <= 16000 ? 4000 : 5000;
  const altTicks: number[] = [];
  for (let a = 0; a <= maxAlt; a += altStep) altTicks.push(a);

  const distStep = totalDistNm <= 20 ? 5 : totalDistNm <= 50 ? 10 : 20;
  const distTicks: number[] = [];
  for (let d = 0; d <= totalDistNm; d += distStep) distTicks.push(d);

  const groundY = yOf(elevationFt);
  const acX = xOf(playbackProgress * totalDistNm);

  return (
    <div className="border-t border-slate-800/90 bg-slate-950/95 px-4 py-2.5 backdrop-blur">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="font-semibold uppercase tracking-wider text-slate-200">
            Vertical Profile
          </span>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="inline-block h-0.5 w-3.5 bg-yellow-400" />
            Flight Path
          </span>
          <span className="flex items-center gap-1.5 text-[11px] text-rose-400">
            <span className="font-bold leading-none">✕</span>
            Excursion Entry ({excursions.length})
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          {totalDistNm.toFixed(1)} NM · Field Elev {elevationFt.toLocaleString()}&apos; MSL
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-40 w-full select-none overflow-visible"
      >
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          fill="rgba(15, 23, 42, 0.55)"
          stroke="rgba(148, 163, 184, 0.18)"
        />

        {/* Altitude gridlines & labels */}
        {altTicks.map((alt) => {
          const y = yOf(alt);
          return (
            <g key={alt}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="rgba(148, 163, 184, 0.18)"
                strokeDasharray={alt === 0 ? undefined : '4 4'}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-300 font-mono text-[10px]"
              >
                {alt === 0 ? 'SFC' : `${alt.toLocaleString()}'`}
              </text>
            </g>
          );
        })}

        {/* Distance gridlines & labels */}
        {distTicks.map((d) => {
          const x = xOf(d);
          return (
            <g key={d}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={padT + plotH}
                stroke="rgba(148, 163, 184, 0.12)"
                strokeDasharray="3 4"
              />
              <text
                x={x}
                y={padT + plotH + 13}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {d} NM
              </text>
            </g>
          );
        })}

        {/* Conflict airspace blocks */}
        {conflicts.map((c) => {
          const x1 = xOf(c.entryDistNm);
          const x2 = Math.max(x1 + 6, xOf(c.exitDistNm));
          const yTop = yOf(c.ceilingFt);
          const yBot = yOf(c.floorFt);
          const h = Math.max(6, yBot - yTop);
          const color = AIRSPACE_COLORS[c.airspaceClass];
          return (
            <g key={c.airspaceId}>
              <rect
                x={x1}
                y={yTop}
                width={x2 - x1}
                height={h}
                fill={color}
                fillOpacity={0.22}
                stroke={color}
                strokeOpacity={0.85}
                strokeWidth={1.2}
                rx={2}
              />
              {x2 - x1 > 28 && (
                <text
                  x={(x1 + x2) / 2}
                  y={Math.min(yTop + 12, padT + plotH - 4)}
                  textAnchor="middle"
                  className="font-mono text-[9px] font-bold"
                  fill={color}
                >
                  {c.airspaceClass}
                </text>
              )}
            </g>
          );
        })}

        {/* Ground / field elevation fill */}
        <rect
          x={padL}
          y={groundY}
          width={plotW}
          height={Math.max(0, padT + plotH - groundY)}
          fill="rgba(71, 85, 105, 0.35)"
        />
        <line
          x1={padL}
          y1={groundY}
          x2={width - padR}
          y2={groundY}
          stroke="#94a3b8"
          strokeWidth={1.2}
        />

        {/* Flight altitude gradient fill & line */}
        <path d={areaD} fill="rgba(250, 204, 21, 0.08)" />
        <path d={pathD} fill="none" stroke="#facc15" strokeWidth={2.5} strokeLinejoin="round" />

        {/* Aircraft progress line */}
        <line
          x1={acX}
          y1={padT}
          x2={acX}
          y2={padT + plotH}
          stroke="#38bdf8"
          strokeWidth={1.5}
          strokeDasharray="3 3"
        />

        {/* Red X markers where each excursion begins */}
        {excursions.map((exc) => {
          const ex = xOf(exc.distNm);
          const ey = yOf(exc.altFt);
          return (
            <g key={exc.id} transform={`translate(${ex}, ${ey})`}>
              <title>
                {`Excursion entry: ${exc.airspaceName} (${exc.airspaceClass}) @ ${exc.distNm.toFixed(1)} NM, ${Math.round(exc.altFt).toLocaleString()}' MSL`}
              </title>
              <circle r={8} fill="rgba(15, 23, 42, 0.85)" stroke="#ef4444" strokeWidth={1.5} />
              <line x1={-4.5} y1={-4.5} x2={4.5} y2={4.5} stroke="#ff2d2d" strokeWidth={2.4} strokeLinecap="round" />
              <line x1={4.5} y1={-4.5} x2={-4.5} y2={4.5} stroke="#ff2d2d" strokeWidth={2.4} strokeLinecap="round" />
            </g>
          );
        })}

        {/* Waypoint nodes & labels */}
        {wpPts.map((wp, idx) => {
          const wx = xOf(wp.dist);
          const wy = yOf(wp.alt);
          const labelY = wy < padT + 20 ? wy + 15 : wy - 9;
          return (
            <g key={idx}>
              <circle
                cx={wx}
                cy={wy}
                r={4}
                fill="#facc15"
                stroke="#0f172a"
                strokeWidth={1.5}
              />
              <text
                x={wx}
                y={labelY}
                textAnchor="middle"
                className="fill-yellow-200 font-mono text-[9.5px] font-semibold"
              >
                {`${Math.round(wp.alt).toLocaleString()}'`}
              </text>
              <text
                x={wx}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-200 font-mono text-[10px] font-semibold"
              >
                {wp.name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
