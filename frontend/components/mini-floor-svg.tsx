import { compileFloor } from "@/lib/plan-compiler"
import type { FloorSpec, PlotConfig } from "@/lib/plan-types"
import { ROOM_TYPE_MAP } from "@/lib/room-catalog"

interface MiniFloorSvgProps {
  plot: PlotConfig
  floor: FloorSpec
  className?: string
}

export function MiniFloorSvg({ plot, floor, className }: MiniFloorSvgProps) {
  const compiled = compileFloor(floor)
  const pad = 2
  const vw = plot.width_ft + pad * 2
  const vh = plot.length_ft + pad * 2

  return (
    <svg
      viewBox={`${-pad} ${-pad} ${vw} ${vh}`}
      className={className}
      role="img"
      aria-label={`${floor.name} blueprint preview`}
    >
      <rect
        x={0}
        y={0}
        width={plot.width_ft}
        height={plot.length_ft}
        fill="#f8fafc"
        stroke="#cbd5e1"
        strokeWidth={0.45}
      />
      {compiled.rooms.map((room) => {
        if (room.is_cutout) {
          return (
            <rect
              key={room.id}
              x={room.x}
              y={room.z}
              width={room.width_ft}
              height={room.length_ft}
              fill="none"
              stroke="#94a3b8"
              strokeWidth={0.22}
              strokeDasharray="0.8 0.5"
            />
          )
        }
        const meta = ROOM_TYPE_MAP[room.type] ?? ROOM_TYPE_MAP.custom
        return (
          <g key={room.id}>
            <rect
              x={room.x}
              y={room.z}
              width={room.width_ft}
              height={room.length_ft}
              fill={room.color || meta.fill2d}
              stroke={meta.stroke2d}
              strokeWidth={0.18}
              opacity={0.95}
            />
            {room.width_ft >= 5 && room.length_ft >= 4 ? (
              <text
                x={room.x + room.width_ft / 2}
                y={room.z + room.length_ft / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={Math.max(1.0, Math.min(1.65, room.width_ft * 0.17, room.length_ft * 0.24))}
                fill="#1e293b"
                fontWeight="600"
              >
                {room.name.split(" ")[0].slice(0, Math.max(4, Math.floor(room.width_ft * 0.9)))}
              </text>
            ) : null}
          </g>
        )
      })}
      {compiled.walls.map((w) => (
        <line
          key={w.id}
          x1={w.x1}
          y1={w.z1}
          x2={w.x2}
          y2={w.z2}
          stroke={w.kind === "parapet" ? "#64748b" : "#0f172a"}
          strokeWidth={Math.max(0.28, w.thickness_ft * 0.85)}
          strokeLinecap="square"
        />
      ))}
    </svg>
  )
}
