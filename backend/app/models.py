from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Project(SQLModel, table=True):
    __tablename__ = "projects"

    id: int | None = Field(default=None, primary_key=True)
    slug: str = Field(index=True, unique=True, max_length=120)
    title: str = Field(max_length=180)
    subtitle: str = Field(default="", max_length=240)
    description: str = Field(default="")
    location: str = Field(default="", max_length=160)
    status: str = Field(default="draft", index=True, max_length=24)  # "published" | "draft"
    bhk_label: str = Field(default="3 BHK", max_length=32)
    facing: str = Field(default="E", max_length=8)
    plot_width_ft: float = Field(default=30.0)
    plot_depth_ft: float = Field(default=40.0)
    floor_count: int = Field(default=2)
    total_carpet_sqft: float = Field(default=0.0)
    total_builtup_sqft: float = Field(default=0.0)
    plan_data: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
