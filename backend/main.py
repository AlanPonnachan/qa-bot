import os
import json
import mimetypes
import uuid
import jwt
import io
import PyPDF2
from datetime import timedelta
from fastapi import FastAPI, Depends, HTTPException, BackgroundTasks, UploadFile, File, Response, Request
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic_ai.messages import ModelRequest, ModelResponse, UserPromptPart, TextPart
from sqlmodel import Session, select, delete
from dotenv import load_dotenv

from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

load_dotenv()

from database import create_db_and_tables, get_session, engine
from models import Project, User, Message, Document
from schemas import ProjectCreate, ProjectResponse, ChatRequest, ChatResponse, DocumentResponse, UserCreate, Token
from agent import query_agent, AgentDeps
from llm_config import get_vector_store
from processor import process_document_queue
from blob_service import upload_blob, download_blob_to_temp, delete_blob
from auth import get_current_user, get_password_hash, verify_password, create_access_token, ACCESS_TOKEN_EXPIRE_MINUTES,SECRET_KEY, ALGORITHM

limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="QA BOT API")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def on_startup():
    create_db_and_tables()
    # Pre-warm the vector store singleton on the main thread to avoid race conditions
    get_vector_store()


# AUTH ENDPOINTS

@app.post("/auth/register", response_model=Token)
def register(user_in: UserCreate, session: Session = Depends(get_session)):
    user = session.exec(select(User).where(User.email == user_in.email)).first()
    if user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    new_user = User(
        email=user_in.email,
        name=user_in.name,
        hashed_password=get_password_hash(user_in.password)
    )
    session.add(new_user)
    session.commit()
    session.refresh(new_user)
    
    access_token = create_access_token(
        data={"sub": str(new_user.id)},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    return {"access_token": access_token, "token_type": "bearer"}

@app.post("/auth/login", response_model=Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), session: Session = Depends(get_session)):
    user = session.exec(select(User).where(User.email == form_data.username)).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
        
    access_token = create_access_token(
        data={"sub": str(user.id)}, expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    return {"access_token": access_token, "token_type": "bearer"}

@app.get("/auth/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {"name": current_user.name, "email": current_user.email}

# PROJECT ENDPOINTS

@app.post("/projects", response_model=ProjectResponse)
def create_project(project_in: ProjectCreate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    project = Project(name=project_in.name, user_id=current_user.id)
    session.add(project)
    session.commit()
    session.refresh(project)
    return project

@app.get("/projects", response_model=list[ProjectResponse])
def get_projects(session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return session.exec(select(Project).where(Project.user_id == current_user.id)).all()

@app.delete("/projects/{project_id}")
def delete_project(project_id: str, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    project = session.get(Project, project_id)
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    docs = session.exec(select(Document).where(Document.project_id == project.id)).all()
    for doc in docs:
        if doc.blob_name:
            try: delete_blob(doc.blob_name)
            except: pass
        session.delete(doc)

    try:
        from sqlalchemy import text
        session.execute(text("DELETE FROM langchain_pg_embedding WHERE cmetadata->>'project_id' = :proj_id"), {"proj_id": str(project.id)})
    except Exception: pass

    session.exec(delete(Message).where(Message.project_id == project.id))
    session.delete(project)
    session.commit()
    return {"status": "success"}


# DOCUMENT ENDPOINTS

@app.post("/projects/{project_id}/documents", response_model=DocumentResponse)
@limiter.limit("5/minute")
async def upload_document(
    request: Request,
    project_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    project = session.get(Project, project_id)
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    # 1. Extension Check
    allowed_exts = {"pdf", "xlsx", "xls", "csv", "docx", "md", "png", "jpg", "jpeg", "webp"}
    ext = file.filename.split(".")[-1].lower() if "." in file.filename else ""
    if ext not in allowed_exts:
        raise HTTPException(status_code=400, detail=f"File type '{ext}' not allowed. ")

    file_bytes = await file.read()

    # 2. Size Check (20 MB limit)
    if len(file_bytes) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds the 20MB limit.")

    # 3. PDF Page Limit Check (200 pages)
    if ext == "pdf":
        try:
            pdf_reader = PyPDF2.PdfReader(io.BytesIO(file_bytes))
            if len(pdf_reader.pages) > 200:
                raise HTTPException(status_code=400, detail=f"PDF has {len(pdf_reader.pages)} pages. Max allowed is 200.")
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid or corrupted PDF file.")

    document = Document(project_id=project.id, filename=file.filename, status="PENDING")
    session.add(document)
    session.commit()
    session.refresh(document)

    blob_name = f"projects/{project.id}/{document.id}_{file.filename}"
    upload_blob(file_bytes, blob_name)

    document.blob_name = blob_name
    session.commit()

    background_tasks.add_task(process_document_queue, document_id=document.id, project_id=str(project.id))
    return document

@app.get("/projects/{project_id}/documents", response_model=list[DocumentResponse])
def get_documents(project_id: str, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return session.exec(select(Document).where(Document.project_id == project_id)).all()

@app.delete("/projects/{project_id}/documents/{document_id}")
def delete_document(project_id: str, document_id: str, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    project = session.get(Project, project_id)
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    doc = session.get(Document, document_id)
    if not doc or doc.project_id != project.id:
        raise HTTPException(status_code=404, detail="Document not found")

    # 1. Delete from Azure Blob Storage
    if doc.blob_name:
        try:
            delete_blob(doc.blob_name)
        except Exception:
            pass

    # 2. Delete vectors from Postgres
    try:
        from sqlalchemy import text
        session.execute(text("DELETE FROM langchain_pg_embedding WHERE cmetadata->>'document_id' = :doc_id"), {"doc_id": str(doc.id)})
    except Exception:
        pass

    session.delete(doc)
    session.commit()
    return {"status": "success"}

# CHAT ENDPOINTS

@app.get("/projects/{project_id}/messages")
def get_project_messages(project_id: str, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    project = session.get(Project, project_id)
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found")
    statement = select(Message).where(Message.project_id == project.id).order_by(Message.created_at.asc())
    return session.exec(statement).all()

@app.post("/projects/{project_id}/chat", response_model=ChatResponse)
@limiter.limit("10/minute")
async def chat_with_project(
    request: Request,
    project_id: str,
    chat_req: ChatRequest,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    project = session.get(Project, project_id)
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    # FIX: Fetch the last 5 messages for AI Memory
    statement = select(Message).where(Message.project_id == project.id).order_by(Message.created_at.desc()).limit(5)
    recent_db_messages = session.exec(statement).all()
    recent_db_messages.reverse()

    message_history = []
    for msg in recent_db_messages:
        if msg.role == "user":
            message_history.append(ModelRequest(parts=[UserPromptPart(content=msg.content)]))
        else:
            message_history.append(ModelResponse(parts=[TextPart(content=msg.content)]))

    user_msg = Message(project_id=project.id, role="user", content=chat_req.message)
    session.add(user_msg)
    session.commit()
    
    doc_count = session.exec(select(Document).where(Document.project_id == project.id)).all()
    
    deps = AgentDeps(project_id=str(project.id), has_documents=len(doc_count)>0, target_document_ids=chat_req.document_ids)

    try:
        result = await query_agent.run(chat_req.message, deps=deps, message_history=message_history)
        reply_text = result.output
    except Exception as e:
        reply_text = f"**Error (Possible Rate Limit):** {str(e)}"

    cited_ids = []
    for src in deps.retrieved_sources:
        if f"[{src['id']}]" in reply_text or src["filename"] in reply_text:
            cited_ids.append(src["id"])

    if not cited_ids and deps.retrieved_sources:
        cited_ids = [s["id"] for s in deps.retrieved_sources]

    ai_msg = Message(
        project_id=project.id, 
        role="assistant", 
        content=reply_text,
        sources_json=json.dumps({"cited_ids": cited_ids, "all_sources": deps.retrieved_sources})
    )
    session.add(ai_msg)
    session.commit()

    return ChatResponse(reply=reply_text, cited_ids=cited_ids, all_sources=deps.retrieved_sources)

@app.get("/documents/{document_id}/view")
def view_document(document_id: str, token: str, session: Session = Depends(get_session)):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")
        
    user = session.get(User, uuid.UUID(user_id))
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
        
    doc = session.get(Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="File not found")
        
    project = session.get(Project, doc.project_id)
    if not project or project.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized to view this document")
        
    if not doc.blob_name:
        raise HTTPException(status_code=404, detail="File blob not found")
        
    temp_path = download_blob_to_temp(doc.blob_name, doc.filename)
    try:
        with open(temp_path, "rb") as f:
            file_bytes = f.read()
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)
            
    content_type, _ = mimetypes.guess_type(doc.filename)
    return Response(
        content=file_bytes, 
        media_type=content_type or "application/octet-stream", 
        headers={"Content-Disposition": f"inline; filename=\"{doc.filename}\""}
    )