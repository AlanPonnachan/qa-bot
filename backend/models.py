import uuid
from datetime import datetime, timezone
from typing import List, Optional
from sqlmodel import Field, SQLModel, Relationship

class User(SQLModel, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    email: str = Field(unique=True, index=True)
    hashed_password: str
    name: str

    projects: List["Project"] = Relationship(back_populates="user")

class Project(SQLModel, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    name: str
    user_id: uuid.UUID = Field(foreign_key="user.id")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    
    user: User = Relationship(back_populates="projects")
    documents: List["Document"] = Relationship(back_populates="project")
    messages: List["Message"] = Relationship(back_populates="project")

class Document(SQLModel, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    project_id: uuid.UUID = Field(foreign_key="project.id")
    filename: str
    blob_name: Optional[str] = None
    status: str = Field(default="PENDING")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    
    project: Project = Relationship(back_populates="documents")

class Message(SQLModel, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    project_id: uuid.UUID = Field(foreign_key="project.id")
    role: str  # "user" or "assistant"
    content: str
    sources_json: Optional[str] = None  
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    
    project: Project = Relationship(back_populates="messages")