/**
 * Unified discriminated selection model for every editable material/element
 * on the 2D architectural canvas (rooms, walls, doors, windows, furniture, stairs, columns).
 */
export type CanvasSelection =
  | { kind: "room"; floorId: string; spaceId: string }
  | { kind: "wall"; floorId: string; wallId: string }
  | { kind: "door"; floorId: string; doorId: string; ownerKind: "space"; spaceId: string }
  | { kind: "door"; floorId: string; doorId: string; ownerKind: "wall"; wallId: string }
  | { kind: "window"; floorId: string; windowId: string; ownerKind: "space"; spaceId: string }
  | { kind: "window"; floorId: string; windowId: string; ownerKind: "wall"; wallId: string }
  | { kind: "furniture"; floorId: string; spaceId: string; furnitureId: string }
  | { kind: "stair"; floorId: string; stairId: string }
  | { kind: "column"; floorId: string; columnId: string }

export function getSelectionRoomId(selection: CanvasSelection | null | undefined): string | null {
  if (!selection) return null
  if (selection.kind === "room") return selection.spaceId
  return null
}

export function getSelectionParentSpaceId(selection: CanvasSelection | null | undefined): string | null {
  if (!selection) return null
  if (selection.kind === "room" || selection.kind === "furniture") return selection.spaceId
  if ((selection.kind === "door" || selection.kind === "window") && selection.ownerKind === "space") {
    return selection.spaceId
  }
  return null
}
