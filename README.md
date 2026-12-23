# OneInfra 3D Planner (v2 — AI-First Architecture Studio + Live 3D)

An Indian-first residential architecture studio, **Model Context Protocol (MCP) server**, and B2B client presentation platform. Plans are authored through the AI/MCP agent — from an architect's drawing or a written brief — reviewed in a read-only 2D/3D Studio, and published as view-only interactive models with layered **AutoCAD `.DXF`** and white-labeled **Blueprint PDF** exports.

**Live deployment:** [OneInfra Studio](https://oneinfra-3d-frontend-x4o7bn-4c362f-157-20-172-114.sslip.io) · [Backend health](https://oneinfra-3d-backend-tchfft-a36dfc-157-20-172-114.sslip.io/api/health) · [Deployment guide](docs/DEPLOYMENT.md) · [Asset database plan](docs/ASSET_STORAGE_PLAN.md)

## Key Capabilities

### 1. Built-in MCP Server (`stdio` + Streamable HTTP `/mcp`)
Connect Claude Desktop, Cursor, Windsurf, or any MCP client directly to OneInfra (`backend/app/mcp_server.py`) with domain tools for drawing tracing, plan editing and review:
- `import_drawing_draft` (transcribe an architect's drawing into a traced new draft), `init_plan`, `list_projects`, `get_plan` (ASCII spatial map + room/opening summary)
- `update_plot_or_floor` (plot size, built-up footprint, wall height, exterior/interior wall thickness)
- `upsert_rooms` (exact coordinates, `anchor` corners like `NE`/`SW`, `relative_to` another room, or `auto_place`), `delete_room`
- `set_openings` (doors & windows), `add_custom_wall`, `set_stairs_and_columns` (including RCC column grids), `furnish_rooms`
- `clone_floor`, `validate_and_fix_plan` (auto-repairs overlaps, openings and area mismatches), `publish_plan`, `set_branding`

**Drawing-first workflow (recommended):** send the agent a legible photo, scan or PDF with one known dimension. It asks about unclear scale, units, orientation and heights, but never invents geometry, rounds traced walls or auto-fixes a traced floor. Compare the generated plan with the original drawing before publishing.

**Example MCP prompt for an explicitly requested new design:**
> *"Initiate a plan with total area 2400 sqft (40W × 60L), built-up 35W × 55L, exterior wall thickness 9 in, interior 4.5 in, wall height 11 ft, East facing 30ft road. Add a 4BHK Vastu layout, furnish all rooms, auto-generate the RCC column grid, validate and auto-fix."*

### 2. Real-Time Browser Live Sync (SSE)
Open any project in the Studio (`/admin/projects/[slug]`):
- Subscribes to `GET /api/projects/{slug}/events` (Server-Sent Events)
- Detects edits from **both** HTTP MCP (`/mcp`) and external `stdio` MCP subprocesses (`python -m app.mcp_server`)
- Refreshes the read-only 2D/3D preview, plan checks, Vastu scorecard and areas automatically

### 3. AI-First Studio (manual drafting disabled)
- **Studio Dashboard (`/admin`)**: modern project library with floor-plan cards, status at a glance, site/area metrics and publish/share/duplicate actions.
- **Read-Only Review Workspace (`/admin/projects/[slug]`)**: 2D, 3D, split and Areas views; floor switcher; cutaway and labels; tappable rooms with a read-only summary; **Assistant** chat; **Plan health** checks with review notes, Vastu snapshot and cost tiers; publish/unpublish, PDF, DXF and MCP connection actions.
- **Customer Showcase (`/`, `/view/[slug]`)**: view-only 2D plans and 3D orbit, top and cutaway views with white-label branding. First-person mode is disabled in `frontend/lib/studio-config.ts`; legacy `?walk=1` links open the standard viewer.
- **Manual drafting tools are intentionally hidden, not deleted.** The previous editor page and instructions are preserved in `frontend/_backup/manual-editor/`; the underlying tool components also remain in `frontend/components/`.

### 4. Builder Deliverables & 9-Category Validation Engine
- **9-Category Validator (`backend/app/validator.py`)**: Checks plot/road, setbacks/footprint, overlaps/minimums, height & slab collisions, opening bounds, multi-floor stair alignment, furniture bounds, plus **non-architect guardrails** (`ROOM_UNREACHABLE` graph connectivity, `WINDOW_ON_INTERIOR_WALL`, and `MISSING_VENTILATION`).
- **AutoCAD `.DXF` Export**: `GET /api/projects/{slug}/export.dxf` produces layered R12 `.dxf` (`PLOT`, `SETBACK`, `ROAD`, `WALLS_EXT`, `WALLS_INT`, `WALLS_PARAPET`, `DOORS`, `WINDOWS`, `STAIRS`, `COLUMNS`, `ROOMS`, `LABELS`).
- **Blueprint PDF Sheet**: Client-ready printable presentation sheet with white-label builder title block, dimensioned floors, `sq.ft` / `sq.yd` / `sq.m` area schedules, Vastu scorecard (`GET /api/projects/{slug}/analysis`), and Standard/Premium/Luxury turnkey cost estimates.
- **Customer View-Only Showcase (`/`, `/view/[slug]`)**: Strictly read-only 2D/3D viewer with white-label company branding and Blueprint PDF print button.

## Running Locally

### 1. Backend (`http://127.0.0.1:8000`)
```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000
```

Configure `backend/.env` (see `backend/.env.example`):
- OpenRouter Pydantic AI: `OPENROUTER_API_KEY=...`, `OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash-1214`, `AI_MODEL=openrouter:deepseek/deepseek-v4.1-flash-1214`
- Optional MCP Bearer Auth for `/mcp`: `MCP_API_TOKEN=...`
- Local dev admin login: `admin@oneinfra.local` / `admin123`

### 2. Connecting MCP Clients
Open a project workspace, then choose **Connect AI client via MCP** from the project actions menu for copy-paste configs, or configure manually:
- **Streamable HTTP**: `http://127.0.0.1:8000/mcp`
- **Stdio (`Claude Desktop` / `Cursor`)**:
  ```json
  {
    "mcpServers": {
      "oneinfra-3d-planner": {
        "command": "/abs/path/to/backend/.venv/bin/python",
        "args": ["-m", "app.mcp_server"]
      }
    }
  }
  ```

### 3. Frontend (`http://localhost:3000`)
```bash
cd frontend
npm run dev
```
`frontend/next.config.ts` proxies `/api/*` → `http://127.0.0.1:8000/api/*` and `/mcp` → `http://127.0.0.1:8000/mcp/`.
