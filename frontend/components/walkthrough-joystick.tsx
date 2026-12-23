"use client"

import * as React from "react"

export interface JoystickVector {
  /** Strafe: -1 (left) to +1 (right) */
  x: number
  /** Move: -1 (backward) to +1 (forward) */
  y: number
}

interface WalkthroughJoystickProps {
  vectorRef: React.MutableRefObject<JoystickVector>
  className?: string
  size?: number
}

/**
 * Zero-rerender multi-touch virtual thumbstick for mobile/tablet first-person walkthrough.
 * Tracks its own pointerId so left thumb walks while right thumb looks around on the 3D canvas.
 */
export function WalkthroughJoystick({
  vectorRef,
  className,
  size = 112,
}: WalkthroughJoystickProps) {
  const baseRef = React.useRef<HTMLDivElement | null>(null)
  const knobRef = React.useRef<HTMLDivElement | null>(null)
  const activePointerId = React.useRef<number | null>(null)
  const [engaged, setEngaged] = React.useState(false)

  const maxRadius = size * 0.34

  const updateFromClient = React.useCallback(
    (clientX: number, clientY: number) => {
      const el = baseRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const dx = clientX - cx
      const dy = clientY - cy
      const dist = Math.hypot(dx, dy)
      const clamped = Math.min(dist, maxRadius)
      const angle = Math.atan2(dy, dx)
      const ox = dist > 0.001 ? Math.cos(angle) * clamped : 0
      const oy = dist > 0.001 ? Math.sin(angle) * clamped : 0

      if (knobRef.current) {
        knobRef.current.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0)`
      }

      // Apply slight deadzone (12%) so resting thumb doesn't drift
      const normDist = clamped / maxRadius
      if (normDist < 0.12) {
        vectorRef.current.x = 0
        vectorRef.current.y = 0
      } else {
        const scaled = (normDist - 0.12) / 0.88
        const ux = dist > 0.001 ? dx / dist : 0
        const uy = dist > 0.001 ? dy / dist : 0
        vectorRef.current.x = ux * scaled
        vectorRef.current.y = -uy * scaled // screen up = move forward (+1)
      }
    },
    [maxRadius, vectorRef]
  )

  const resetStick = React.useCallback(() => {
    activePointerId.current = null
    setEngaged(false)
    vectorRef.current.x = 0
    vectorRef.current.y = 0
    if (knobRef.current) {
      knobRef.current.style.transform = "translate3d(0px, 0px, 0)"
    }
  }, [vectorRef])

  React.useEffect(() => {
    const vec = vectorRef.current
    return () => {
      vec.x = 0
      vec.y = 0
    }
  }, [vectorRef])

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Walkthrough movement joystick"
      style={{ width: size, height: size }}
      className={
        className ??
        "relative flex touch-none select-none items-center justify-center rounded-full border border-white/30 bg-slate-900/45 shadow-lg backdrop-blur-md"
      }
      onPointerDown={(e) => {
        if (activePointerId.current !== null) return
        e.stopPropagation()
        e.preventDefault()
        activePointerId.current = e.pointerId
        setEngaged(true)
        e.currentTarget.setPointerCapture(e.pointerId)
        updateFromClient(e.clientX, e.clientY)
      }}
      onPointerMove={(e) => {
        if (activePointerId.current !== e.pointerId) return
        e.stopPropagation()
        updateFromClient(e.clientX, e.clientY)
      }}
      onPointerUp={(e) => {
        if (activePointerId.current !== e.pointerId) return
        e.stopPropagation()
        resetStick()
      }}
      onPointerCancel={(e) => {
        if (activePointerId.current !== e.pointerId) return
        resetStick()
      }}
      onLostPointerCapture={() => {
        if (activePointerId.current !== null) resetStick()
      }}
    >
      {/* Subtle directional guides */}
      <span className="pointer-events-none absolute top-2 text-[9px] font-bold text-white/55">▲</span>
      <span className="pointer-events-none absolute bottom-2 text-[9px] font-bold text-white/55">▼</span>
      <span className="pointer-events-none absolute left-2.5 text-[9px] font-bold text-white/55">◀</span>
      <span className="pointer-events-none absolute right-2.5 text-[9px] font-bold text-white/55">▶</span>

      {/* Inner deadzone ring */}
      <div className="pointer-events-none size-12 rounded-full border border-dashed border-white/20" />

      {/* Movable thumb knob */}
      <div
        ref={knobRef}
        className={`pointer-events-none absolute flex size-11 items-center justify-center rounded-full border shadow-md transition-colors ${
          engaged
            ? "border-white bg-primary text-primary-foreground shadow-primary/40"
            : "border-white/60 bg-white/85 text-slate-900"
        }`}
      >
        <div className={`size-2.5 rounded-full ${engaged ? "bg-white" : "bg-primary"}`} />
      </div>
    </div>
  )
}
