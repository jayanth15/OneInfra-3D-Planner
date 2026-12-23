# Plan: database-backed architectural assets

## Goal

Move generated GLBs, surface maps, baked daylight, and small drawing previews into versioned PostgreSQL storage so a deployment can serve the exact assets belonging to a plan. Keep large binaries out of PostgreSQL where an object store is available; the same interface should support both.

## Storage contract

Every URL uses an immutable content ID and version. A plan references asset **version IDs**, never a mutable filename.

```sql
CREATE TABLE assets (
  id uuid PRIMARY KEY,
  sha256 text UNIQUE NOT NULL,
  kind text NOT NULL,              -- glb | texture_rgb | texture_height | daylight | preview
  mime text NOT NULL,
  byte_size integer NOT NULL,
  width integer, height integer,   -- images only
  storage text NOT NULL DEFAULT 'postgres', -- postgres | s3
  object_key text,                  -- S3 key, or null for Postgres bytea
  content bytea,                   -- required when storage='postgres'
  metadata jsonb NOT NULL DEFAULT '{}', -- generator, unit scale, colour space
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((storage='postgres' AND content IS NOT NULL) OR (storage='s3' AND object_key IS NOT NULL)),
  CHECK (byte_size <= 26214400)    -- 25 MiB default ceiling
);

CREATE TABLE project_assets (
  project_id bigint REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,               -- e.g. furniture/marina-sofa, finish/marble-color
  asset_id uuid REFERENCES assets(id),
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, name, version)
);
```

`sha256` deduplicates identical materials across plans. A plan publish creates a **release** row pinning each `(name, version, asset_id)`; drafts can advance while a customer link keeps its release. SQLModel models and an Alembic migration create these tables; existing plan rows migrate without changing the current static assets.

## Delivery API

- `GET /api/projects/{slug}/assets/{name}` resolves the pinned release version and streams bytes with `ETag`, `Cache-Control: public, max-age=31536000, immutable` and correct MIME.
- `GET /api/projects/{slug}/assets/manifest` lists versions, hashes, UV/scale metadata and MIME for the viewer and MCP.
- `PUT /api/projects/{slug}/assets/{name}` is an **admin/MCP-token** operation. It computes SHA-256, checks size and MIME, creates the asset and a new project version. It never overwrites an existing row.
- Uploads up to 5 MiB can use a normal multipart/form field. For larger files, request a single-use URL and upload bytes directly, then commit metadata. No base64 JSON uploads.
- Private drafts require the existing admin cookie or a scoped upload token. Published release assets are public. Avoid putting secrets in paths; access is checked before streaming.
- `DELETE` removes only unreferenced blobs. Garbage collection runs after retaining old release rows for at least one rollback window.

The browser renders the procedural fallback until the manifest entry arrives, then swaps the texture/GLTF once. Asset loads are checked against the plan version so a late request cannot apply an older floor's daylight.

## Where each asset belongs

| Asset | Store | Notes |
| --- | --- | --- |
| Reusable GLB furniture, joinery, windows | Asset library, referenced by plan | 1–2 MB each; dedupe by hash; GLTFLoader caches by immutable URL |
| Surface colour/height maps | Asset library | Existing 16 WebP maps are under 900 KB total and are the first import |
| Per-floor daylight | Project asset | Keyed by geometry signature; invalidate when plan changes |
| Glazed/baked lighting packages | Project asset | Future Blender artifacts; pin to plan version |
| Drawings, PDFs, source sketches | Private project asset | Never expose publicly; OCR text separate from the original; strict access and retention |
| Screenshots / OG cards | Release asset | Regenerate after publish; immutable URL |

## Rollout

1. **Inventory and schema:** add the two tables and a manifest endpoint behind a feature flag; keep `frontend/public/architecture` unchanged as fallback. Back up Postgres before migrations.
2. **Import shared library:** hash the 36 GLBs and 16 finish maps; upload once. Replace hardcoded `/architecture/` paths with manifest lookups in dependency order (furniture, then finishes, then roofs/stairs).
3. **Project-scoped assets:** move daylight maps first. This deployment has no baked maps for its private buildings, so local daylight generation continues as fallback. Bail out to procedural shading if an asset is unavailable or fails checksum validation.
4. **MCP tools:** add `put_asset`, `get_asset_manifest` and `publish_release` tools returning immutable URLs. The existing structured plan tools continue to write projects directly to Postgres. A generated plan commits its asset pins atomically with the plan or explicitly reports missing assets.
5. **Validation:** test cache reuse, duplicate hash uploads, wrong MIME, oversize files, unauthorized draft access, rollback to a previous release and a plan referencing a missing asset. Verify mobile memory by limiting concurrent GLB loads and honouring `Save-Data` / reduced quality.

## Operational rules

- Database backups include `assets.content`; restore tests must confirm hashes. The existing Dokploy volume backs up Postgres, but configure scheduled off-server backups before relying on it.
- Streaming reads use server-side cursors/chunked transfer, never load every blob into memory. Cap upload concurrency and set Postgres statement timeouts.
- If total blobs exceed roughly 20–30 GB or backup windows grow too long, flip `storage` to `s3`: upload the object, store its key, and leave the `asset_id` contract unchanged. Do not mix S3 and bytea storage inside a single read transaction.
- Generated assets include provenance (`generator`, `prompt/source`, `unit`), so an AI-created object can be audited and regenerated. No private drawing or credential is exposed in public asset manifests.
