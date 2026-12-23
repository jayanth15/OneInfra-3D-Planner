# Manual Studio backup

The full manual plan editor was removed from the live route on 23 December 2026.
Nothing was deleted. Hidden entry points and components remain in the repository:

- `frontend/_backup/manual-editor/manual-studio-page.tsx.bak` is the complete
  previous `/admin/projects/[slug]` page: 2D placement tools, visual inspector,
  Developer JSON Studio, reset/undo controls, quick fixes and autosave.
- `frontend/components/place-tool-panel.tsx`, `floor-plan-2d.tsx` (editable
  mode), `visual-plan-editor.tsx`, `json-plan-studio.tsx`, `ai-layout-dialog.tsx`
  and `lib/plan-mutations.ts` / `lib/plan-quick-fixes.ts` are unchanged.
- The old `new-project-dialog.tsx` scaffold logic is kept in the minimal
  project-creation dialog; only the JSON template picker was removed.

To restore the manual workspace, copy the `.bak` file over
`frontend/app/admin/projects/[slug]/page.tsx` (remove the `.bak` extension),
then run `npm run typecheck` in `frontend`. Do not restore it without re-adding
the manual-editor entry points and hidden controls you intend to expose.
