from pydantic import BaseModel, EmailStr, Field
import uuid
from datetime import datetime
from typing import List, Optional

class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str

class ProjectCreate(BaseModel):
    name: str

class ProjectResponse(BaseModel):
    id: uuid.UUID
    name: str
    user_id: uuid.UUID
    created_at: datetime

class ChatRequest(BaseModel):
    message: str
    document_ids: Optional[List[str]] = None

class DocumentResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    filename: str
    status: str
    created_at: datetime

class Source(BaseModel):
    id: int
    type: str
    content: str
    filename: Optional[str] = None
    document_id: Optional[str] = None  
    page: Optional[int] = 1

class ChatResponse(BaseModel):
    reply: str
    cited_ids: List[int] = []
    all_sources: List[Source] = []