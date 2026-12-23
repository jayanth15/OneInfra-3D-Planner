/**
 * Product mode: plans are authored through AI/MCP, never by hand in the Studio.
 * The manual editor and its components remain in the repo as a backup; this
 * flag documents the intent and can gate any future experimental entry points.
 */
export const MANUAL_PLAN_EDITING_ENABLED = false

// Keep the camera rig available for development, but disable all entry points.
export const FIRST_PERSON_ENABLED = false
