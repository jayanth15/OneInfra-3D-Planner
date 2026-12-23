"use client"

import * as React from "react"
import { MinusIcon, PlusIcon } from "lucide-react"

import { cn } from "@/lib/utils"

interface NumberInputProps {
  value: number | null | undefined
  onChange: (next: number | null) => void
  min?: number
  max?: number
  step?: number
  allowEmpty?: boolean
  unit?: string
  placeholder?: string
  stepper?: boolean
  className?: string
  inputClassName?: string
  disabled?: boolean
  "aria-label"?: string
}

/**
 * Smooth numeric input with local draft text so clearing/typing decimals (e.g. "10.5")
 * never fights the user's cursor. Supports optional inline unit badge and −/+ steppers.
 */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 0.5,
  allowEmpty = false,
  unit,
  placeholder,
  stepper = false,
  className,
  inputClassName,
  disabled = false,
  "aria-label": ariaLabel,
}: NumberInputProps) {
  const [focused, setFocused] = React.useState(false)
  const [draft, setDraft] = React.useState("")

  const formattedValue = value == null || Number.isNaN(value) ? "" : String(value)
  const displayValue = focused ? draft : formattedValue

  const clamp = (n: number) => {
    let out = n
    if (min !== undefined) out = Math.max(min, out)
    if (max !== undefined) out = Math.min(max, out)
    return Math.round(out * 1000) / 1000
  }

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim()
    if (trimmed === "") {
      if (allowEmpty) onChange(null)
      return
    }
    const parsed = Number(trimmed)
    if (Number.isFinite(parsed)) {
      onChange(clamp(parsed))
    }
  }

  const bump = (delta: number) => {
    const base = value ?? min ?? 0
    const next = clamp(base + delta)
    onChange(next)
    if (focused) setDraft(String(next))
  }

  return (
    <div
      className={cn(
        "flex h-9 w-full min-w-0 items-center rounded-md border border-input bg-transparent shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
        disabled && "pointer-events-none opacity-50",
        className
      )}
    >
      {stepper ? (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => bump(-step)}
          className="flex h-full w-7 shrink-0 items-center justify-center border-r border-input/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Decrease"
        >
          <MinusIcon className="size-3" />
        </button>
      ) : null}
      <input
        type="text"
        inputMode="decimal"
        disabled={disabled}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={displayValue}
        onFocus={(e) => {
          setFocused(true)
          setDraft(formattedValue)
          e.currentTarget.select()
        }}
        onChange={(e) => {
          const raw = e.target.value
          setDraft(raw)
          if (raw.trim() === "") {
            if (allowEmpty) onChange(null)
            return
          }
          // Only commit live when it's a complete finite number (not trailing "." or "-")
          if (/^-?\d+(\.\d+)?$/.test(raw.trim())) {
            const parsed = Number(raw.trim())
            if (Number.isFinite(parsed) && (min === undefined || parsed >= min)) {
              onChange(clamp(parsed))
            }
          }
        }}
        onBlur={() => {
          commitDraft(draft)
          setFocused(false)
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commitDraft(draft)
            e.currentTarget.blur()
          } else if (e.key === "ArrowUp") {
            e.preventDefault()
            bump(e.shiftKey ? step * 2 : step)
          } else if (e.key === "ArrowDown") {
            e.preventDefault()
            bump(e.shiftKey ? -step * 2 : -step)
          }
        }}
        className={cn(
          "h-full w-full min-w-0 bg-transparent px-2 text-sm tabular-nums outline-none placeholder:text-muted-foreground",
          stepper && "text-center px-1",
          inputClassName
        )}
      />
      {unit ? (
        <span className="shrink-0 pr-2 text-[11px] font-medium text-muted-foreground select-none">
          {unit}
        </span>
      ) : null}
      {stepper ? (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => bump(step)}
          className="flex h-full w-7 shrink-0 items-center justify-center border-l border-input/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Increase"
        >
          <PlusIcon className="size-3" />
        </button>
      ) : null}
    </div>
  )
}
