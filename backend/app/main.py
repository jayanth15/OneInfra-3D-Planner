from __future__ import annotations

import asyncio
import json
import re
import sys
import uuid
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, StreamingResponse
from sqlmodel import Session, select
from sse_starlette.sse import AppStatus, EventSourceResponse

from .ai_assistant import generate_plan_with_ai
from .auth import (
    clear_session_cookie,
    create_session_token,
    get_current_admin_optional,
    require_admin,
    set_session_cookie,
    verify_admin_credentials,
)
from .chat_agent import reset_chat_history, run_plan_chat_turn
from .config import BACKEND_DIR, settings
from .database import create_db_and_tables, engine, get_session
from .dxf_export import export_plan_to_dxf
from .events import plan_events
from .mcp_server import MCP_TOOL_NAMES, mcp_server, slug_write_lock
from .models import Project, utcnow
from .plan_ops import compute_plan_analysis, generate_column_grid
from .schemas import (
    AIGeneratePlanRequest,
    AIGeneratePlanResponse,
    AIStatusResponse,
    ArchitecturalPlanDocument,
    AuthStatusResponse,
    LoginRequest,
    MCPInfoResponse,
    PlanAnalysisResponse,
    PlanChatRequest,
    PlanChatResponse,
    ProjectCreateRequest,
    ProjectSummaryResponse,
    ProjectUpdateRequest,
    ValidationReport,
    compute_area_summary,
)
from mcp.server.transport_security import TransportSecuritySettings
from .seed import seed_initial_projects
from .validator import validate_plan

# Build Streamable HTTP MCP sub-application once so its session_manager is initialized before lifespan
mcp_http_app = mcp_server.streamable_http_app(
    streamable_http_path="/",
    stateless_http=True,
    transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
)


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return cleaned[:90] or f"plan-{uuid.uuid4().hex[:6]}"


def _unique_slug(session: Session, desired: str) -> str:
    base = _slugify(desired)
    candidate = base
    suffix = 2
    while session.exec(select(Project.id).where(Project.slug == candidate)).first() is not None:
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


def _to_response(project: Project) -> ProjectSummaryResponse:
    plan = ArchitecturalPlanDocument.model_validate(project.plan_data)
    report = validate_plan(plan)
    return ProjectSummaryResponse(
        id=project.id or 0,
        slug=project.slug,
        title=project.title,
        subtitle=project.subtitle,
        description=project.description,
        location=project.location,
        status=project.status,  # type: ignore[arg-type]
        bhk_label=project.bhk_label,
        facing=project.facing,
        plot_width_ft=project.plot_width_ft,
        plot_depth_ft=project.plot_depth_ft,
        floor_count=project.floor_count,
        total_carpet_sqft=project.total_carpet_sqft,
        total_builtup_sqft=project.total_builtup_sqft,
        plan_data=plan,
        validation=report,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    create_db_and_tables()
    with Session(engine) as session:
        seed_initial_projects(session)
    async with mcp_server.session_manager.run():
        yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def mcp_token_guard(request: Request, call_next):
    if request.url.path.startswith("/mcp") and settings.mcp_api_token.strip():
        auth_header = request.headers.get("authorization", "")
        token = auth_header.removeprefix("Bearer ").strip()
        if token != settings.mcp_api_token.strip():
            return Response(content="Unauthorized MCP token", status_code=status.HTTP_401_UNAUTHORIZED)
    return await call_next(request)


# Mount OneInfra MCP Streamable HTTP endpoint at /mcp
app.mount("/mcp", mcp_http_app)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "oneinfra-3d-planner", "schema_version": "2"}


@app.get("/api/schema")
def get_plan_json_schema() -> dict[str, Any]:
    """Exports Pydantic JSON Schema for Monaco Editor autocomplete, hover docs, and inline validation."""
    return ArchitecturalPlanDocument.model_json_schema()


@app.post("/api/validate-plan", response_model=ValidationReport)
def api_validate_plan(
    plan: ArchitecturalPlanDocument,
    _admin: AuthStatusResponse = Depends(require_admin),
) -> ValidationReport:
    return validate_plan(plan)


# --- MCP Info ---


@app.get("/api/mcp/info", response_model=MCPInfoResponse)
def get_mcp_info(
    request: Request,
    _admin: AuthStatusResponse = Depends(require_admin),
) -> MCPInfoResponse:
    base_url = str(request.base_url).rstrip("/")
    python_exe = str(BACKEND_DIR / ".venv" / "bin" / "python")
    if not (BACKEND_DIR / ".venv" / "bin" / "python").exists():
        python_exe = sys.executable
    return MCPInfoResponse(
        server_name="oneinfra-3d-planner",
        http_endpoint=f"{base_url}/mcp",
        stdio_command=python_exe,
        stdio_args=["-m", "app.mcp_server"],
        auth_required=bool(settings.mcp_api_token.strip()),
        tools=MCP_TOOL_NAMES,
    )


# --- Auth ---


@app.get("/api/auth/me", response_model=AuthStatusResponse)
def auth_me(auth: AuthStatusResponse = Depends(get_current_admin_optional)) -> AuthStatusResponse:
    return auth


@app.post("/api/auth/login", response_model=AuthStatusResponse)
def login(payload: LoginRequest, response: Response) -> AuthStatusResponse:
    if not verify_admin_credentials(payload.email, payload.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin email or password.",
        )
    token = create_session_token(payload.email.strip().lower())
    set_session_cookie(response, token)
    return AuthStatusResponse(authenticated=True, email=payload.email.strip().lower(), role="admin")


@app.post("/api/auth/logout", response_model=AuthStatusResponse)
def logout(response: Response) -> AuthStatusResponse:
    clear_session_cookie(response)
    return AuthStatusResponse(authenticated=False, email=None, role="viewer")


# --- Projects ---


@app.get("/api/projects", response_model=list[ProjectSummaryResponse])
def list_projects(
    session: Session = Depends(get_session),
    auth: AuthStatusResponse = Depends(get_current_admin_optional),
) -> list[ProjectSummaryResponse]:
    stmt = select(Project).order_by(Project.updated_at.desc())
    if not auth.authenticated:
        stmt = stmt.where(Project.status == "published")
    projects = session.exec(stmt).all()
    return [_to_response(p) for p in projects]


@app.get("/api/projects/{slug}", response_model=ProjectSummaryResponse)
def get_project(
    slug: str,
    session: Session = Depends(get_session),
    auth: AuthStatusResponse = Depends(get_current_admin_optional),
) -> ProjectSummaryResponse:
    project = session.exec(select(Project).where(Project.slug == slug)).first()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    if project.status != "published" and not auth.authenticated:
        raise HTTPException(status_code=404, detail="Project not found.")
    return _to_response(project)


@app.get("/api/projects/{slug}/events")
async def stream_project_events(
    slug: str,
    request: Request,
    _admin: AuthStatusResponse = Depends(require_admin),
) -> EventSourceResponse:
    """
    Real-time SSE stream for live Studio updates from BOTH in-process HTTP MCP calls
    and external `stdio` MCP subprocesses writing to the shared SQLite database.
    """
    with Session(engine) as session:
        proj = session.exec(select(Project).where(Project.slug == slug)).first()
        if proj is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        last_seen = proj.updated_at.isoformat()

    queue = plan_events.subscribe(slug)

    async def event_generator():
        nonlocal last_seen
        try:
            yield {"event": "connected", "data": json.dumps({"slug": slug, "updated_at": last_seen})}
            while not AppStatus.should_exit:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=1.2)
                    ts = str(msg.get("updated_at", ""))
                    if ts and ts != last_seen:
                        last_seen = ts
                        yield {"event": "plan_updated", "data": json.dumps(msg)}
                except asyncio.TimeoutError:
                    # Also detect writes made by external stdio MCP processes via SQLite updated_at
                    with Session(engine) as poll_session:
                        row = poll_session.exec(select(Project.updated_at).where(Project.slug == slug)).first()
                    if row is not None:
                        ts = row.isoformat()
                        if ts != last_seen:
                            last_seen = ts
                            yield {
                                "event": "plan_updated",
                                "data": json.dumps({
                                    "type": "plan_updated",
                                    "slug": slug,
                                    "source": "mcp",
                                    "updated_at": ts,
                                }),
                            }
        finally:
            plan_events.unsubscribe(slug, queue)

    return EventSourceResponse(event_generator(), ping=20)


@app.get("/api/projects/{slug}/analysis", response_model=PlanAnalysisResponse)
def get_project_analysis(
    slug: str,
    session: Session = Depends(get_session),
    auth: AuthStatusResponse = Depends(get_current_admin_optional),
) -> PlanAnalysisResponse:
    project = session.exec(select(Project).where(Project.slug == slug)).first()
    if project is None or (project.status != "published" and not auth.authenticated):
        raise HTTPException(status_code=404, detail="Project not found.")
    plan = ArchitecturalPlanDocument.model_validate(project.plan_data)
    return compute_plan_analysis(plan)


@app.post("/api/projects/{slug}/auto-columns", response_model=ProjectSummaryResponse)
def auto_generate_project_columns(
    slug: str,
    session: Session = Depends(get_session),
    _admin: AuthStatusResponse = Depends(require_admin),
) -> ProjectSummaryResponse:
    project = session.exec(select(Project).where(Project.slug == slug)).first()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    plan = ArchitecturalPlanDocument.model_validate(project.plan_data)
    for floor in plan.floors:
        floor.built_up_area.columns = generate_column_grid(floor)
    project.plan_data = plan.model_dump()
    project.updated_at = utcnow()
    session.add(project)
    session.commit()
    session.refresh(project)
    return _to_response(project)


@app.get("/api/projects/{slug}/export.dxf")
def export_project_dxf(
    slug: str,
    session: Session = Depends(get_session),
    _admin: AuthStatusResponse = Depends(require_admin),
) -> Response:
    project = session.exec(select(Project).where(Project.slug == slug)).first()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    plan = ArchitecturalPlanDocument.model_validate(project.plan_data)
    dxf_content = export_plan_to_dxf(plan, title=project.title)
    filename = f"{project.slug}.dxf"
    return PlainTextResponse(
        content=dxf_content,
        media_type="application/dxf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/projects", response_model=ProjectSummaryResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreateRequest,
    session: Session = Depends(get_session),
    _admin: AuthStatusResponse = Depends(require_admin),
) -> ProjectSummaryResponse:
    report = validate_plan(payload.plan_data)
    if payload.status == "published" and not report.valid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "message": f"Cannot publish plan with {report.error_count} validation error(s). Save as draft or fix errors first.",
                "validation": report.model_dump(),
            },
        )
    summary = compute_area_summary(payload.plan_data)
    slug = _unique_slug(session, payload.slug or payload.title)
    project = Project(
        slug=slug,
        title=payload.title.strip(),
        subtitle=payload.subtitle.strip(),
        description=payload.description.strip(),
        location=payload.location.strip(),
        status=payload.status,
        bhk_label=payload.bhk_label.strip(),
        facing=payload.plan_data.plot.facing,
        plot_width_ft=payload.plan_data.plot.width_ft,
        plot_depth_ft=payload.plan_data.plot.length_ft,
        floor_count=len(payload.plan_data.floors),
        total_carpet_sqft=summary.total_carpet_sqft,
        total_builtup_sqft=summary.total_built_up_sqft,
        plan_data=payload.plan_data.model_dump(),
    )
    session.add(project)
    session.commit()
    session.refresh(project)
    return _to_response(project)


@app.put("/api/projects/{slug}", response_model=ProjectSummaryResponse)
def update_project(
    slug: str,
    payload: ProjectUpdateRequest,
    session: Session = Depends(get_session),
    _admin: AuthStatusResponse = Depends(require_admin),
) -> ProjectSummaryResponse:
    project = session.exec(select(Project).where(Project.slug == slug)).first()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")

    effective_status = payload.status if payload.status is not None else project.status
    effective_plan = (
        payload.plan_data
        if payload.plan_data is not None
        else ArchitecturalPlanDocument.model_validate(project.plan_data)
    )
    report = validate_plan(effective_plan)
    if effective_status == "published" and not report.valid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": f"Cannot publish plan with {report.error_count} validation error(s). Save as draft or fix errors first.",
                "validation": report.model_dump(),
            },
        )

    if payload.title is not None:
        project.title = payload.title.strip()
    if payload.subtitle is not None:
        project.subtitle = payload.subtitle.strip()
    if payload.description is not None:
        project.description = payload.description.strip()
    if payload.location is not None:
        project.location = payload.location.strip()
    if payload.status is not None:
        project.status = payload.status
    if payload.bhk_label is not None:
        project.bhk_label = payload.bhk_label.strip()
    if payload.plan_data is not None:
        summary = compute_area_summary(payload.plan_data)
        project.plan_data = payload.plan_data.model_dump()
        project.facing = payload.plan_data.plot.facing
        project.plot_width_ft = payload.plan_data.plot.width_ft
        project.plot_depth_ft = payload.plan_data.plot.length_ft
        project.floor_count = len(payload.plan_data.floors)
        project.total_carpet_sqft = summary.total_carpet_sqft
        project.total_builtup_sqft = summary.total_built_up_sqft

    project.updated_at = utcnow()
    session.add(project)
    session.commit()
    session.refresh(project)
    plan_events.publish(
        project.slug,
        {
            "type": "plan_updated",
            "slug": project.slug,
            "source": "studio",
            "updated_at": project.updated_at.isoformat(),
        },
    )
    return _to_response(project)


@app.post("/api/projects/{slug}/duplicate", response_model=ProjectSummaryResponse, status_code=status.HTTP_201_CREATED)
def duplicate_project(
    slug: str,
    session: Session = Depends(get_session),
    _admin: AuthStatusResponse = Depends(require_admin),
) -> ProjectSummaryResponse:
    source = session.exec(select(Project).where(Project.slug == slug)).first()
    if source is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    copy_slug = _unique_slug(session, f"{source.slug}-copy")
    copy_project = Project(
        slug=copy_slug,
        title=f"{source.title} (Copy)",
        subtitle=source.subtitle,
        description=source.description,
        location=source.location,
        status="draft",
        bhk_label=source.bhk_label,
        facing=source.facing,
        plot_width_ft=source.plot_width_ft,
        plot_depth_ft=source.plot_depth_ft,
        floor_count=source.floor_count,
        total_carpet_sqft=source.total_carpet_sqft,
        total_builtup_sqft=source.total_builtup_sqft,
        plan_data=source.plan_data,
    )
    session.add(copy_project)
    session.commit()
    session.refresh(copy_project)
    return _to_response(copy_project)


@app.delete("/api/projects/{slug}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    slug: str,
    session: Session = Depends(get_session),
    _admin: AuthStatusResponse = Depends(require_admin),
) -> None:
    project = session.exec(select(Project).where(Project.slug == slug)).first()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    session.delete(project)
    session.commit()


# --- Optional Pydantic AI Assistant (Admin only) ---


@app.get("/api/ai/status", response_model=AIStatusResponse)
def ai_status(_admin: AuthStatusResponse = Depends(require_admin)) -> AIStatusResponse:
    model = settings.detected_ai_model
    return AIStatusResponse(
        llm_configured=model is not None,
        model=model,
        mode="llm" if model else "deterministic_fallback",
    )


@app.post("/api/ai/generate-plan", response_model=AIGeneratePlanResponse)
async def ai_generate_plan(
    payload: AIGeneratePlanRequest,
    _admin: AuthStatusResponse = Depends(require_admin),
) -> AIGeneratePlanResponse:
    return await generate_plan_with_ai(payload)


def _sync_browser_plan_if_provided(slug: str, current_plan: ArchitecturalPlanDocument | None) -> None:
    with slug_write_lock(slug), Session(engine) as session:
        project = session.exec(select(Project).where(Project.slug == slug)).first()
        if project is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        if current_plan is not None:
            summary = compute_area_summary(current_plan)
            project.plan_data = current_plan.model_dump()
            project.facing = current_plan.plot.facing
            project.plot_width_ft = current_plan.plot.width_ft
            project.plot_depth_ft = current_plan.plot.length_ft
            project.floor_count = len(current_plan.floors)
            project.total_carpet_sqft = summary.total_carpet_sqft
            project.total_builtup_sqft = summary.total_built_up_sqft
            project.updated_at = utcnow()
            session.add(project)
            session.commit()


def _load_project_response(slug: str) -> ProjectSummaryResponse:
    with Session(engine) as session:
        refreshed = session.exec(select(Project).where(Project.slug == slug)).first()
        if refreshed is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        return _to_response(refreshed)


@app.post("/api/projects/{slug}/chat", response_model=PlanChatResponse)
async def project_ai_chat(
    slug: str,
    payload: PlanChatRequest,
    _admin: AuthStatusResponse = Depends(require_admin),
) -> PlanChatResponse:
    _sync_browser_plan_if_provided(slug, payload.current_plan)

    try:
        reply, model_label, tool_calls, plan_modified = await run_plan_chat_turn(
            slug=slug,
            user_message=payload.message,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI Architect error: {exc}",
        ) from exc

    return PlanChatResponse(
        reply=reply,
        model=model_label,
        tool_calls=tool_calls,
        plan_modified=plan_modified,
        project=_load_project_response(slug),
    )


@app.post("/api/projects/{slug}/chat/stream")
async def project_ai_chat_stream(
    slug: str,
    payload: PlanChatRequest,
    _admin: AuthStatusResponse = Depends(require_admin),
) -> StreamingResponse:
    """
    Streams live NDJSON events as the Pydantic AI Harness executes building tools,
    sending heartbeats every 4s so proxies never time out and 2D/3D updates appear live.
    """
    _sync_browser_plan_if_provided(slug, payload.current_plan)

    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

    def on_tool_call(rec, modified: bool) -> None:
        event: dict[str, Any] = {
            "type": "tool",
            "name": rec.name,
            "summary": rec.summary,
            "modified": modified,
        }
        if modified:
            try:
                event["project"] = _load_project_response(slug).model_dump(mode="json")
            except Exception:
                pass
        loop.call_soon_threadsafe(queue.put_nowait, event)

    async def worker() -> None:
        try:
            reply, model_label, tool_calls, plan_modified = await run_plan_chat_turn(
                slug=slug,
                user_message=payload.message,
                on_tool_call=on_tool_call,
            )
            proj_resp = _load_project_response(slug)
            done_payload = PlanChatResponse(
                reply=reply,
                model=model_label,
                tool_calls=tool_calls,
                plan_modified=plan_modified,
                project=proj_resp,
            )
            await queue.put({"type": "done", **done_payload.model_dump(mode="json")})
        except Exception as exc:
            await queue.put({"type": "error", "detail": f"AI Architect error: {exc}"})
        finally:
            await queue.put(None)

    async def ndjson_generator():
        task = asyncio.create_task(worker())
        yield json.dumps({"type": "started"}) + "\n"
        try:
            while not AppStatus.should_exit:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=4.0)
                except asyncio.TimeoutError:
                    yield json.dumps({"type": "ping"}) + "\n"
                    continue
                if item is None:
                    break
                yield json.dumps(item) + "\n"
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(
        ndjson_generator(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/projects/{slug}/chat/reset")
def project_ai_chat_reset(
    slug: str,
    _admin: AuthStatusResponse = Depends(require_admin),
) -> dict[str, str]:
    reset_chat_history(slug)
    return {"status": "reset", "slug": slug}


