
# QA Bot: AI-Powered Document Analysis Workspace

QA Bot is a full-stack AI web application that allows users to upload documents (PDF, Excel, Word, Images), parse them, and chat with an intelligent agent backed by Retrieval-Augmented Generation (RAG).

---

##  System Architecture

The application is deployed entirely on the Azure cloud ecosystem using a decoupled frontend/backend architecture.

```mermaid
graph TD
    Client[Web Browser] -->|HTTPS| Frontend[Azure App Service\nReact + Vite]
    Frontend -->|REST API| Backend[Azure Container App\nFastAPI Backend]
    
    Backend -->|Store/Retrieve Files| Blob[Azure Blob Storage]
    Backend -->|Read/Write Vectors| DB[(Azure PostgreSQL Flexible\nwith pgvector)]
    Backend -->|Prompts/Chat| Gemini[Google Gemini API\nLLM]
    
    subgraph "Local CPU"
        Backend -.->|Chunking & OCR| Docling[Docling Parser]
        Backend -.->|Generate Vectors| HF[HuggingFace Embeddings\nall-mpnet-base-v2]
    end
```

### The RAG (Retrieval-Augmented Generation) Flow

```mermaid
sequenceDiagram
    participant User
    participant API as FastAPI
    participant DB as PostgreSQL (pgvector)
    participant LLM as Gemini Agent
    
    User->>API: Asks a question
    API->>LLM: Pass user query & system prompt
    LLM-->>API: Tool Call: search_knowledge(query)
    API->>API: Generate embedding for query (HuggingFace)
    API->>DB: Cosine Similarity Search (Top 5 chunks)
    DB-->>API: Return relevant document chunks
    API-->>LLM: Return chunk content & Source IDs
    LLM->>API: Generate final answer with [Citations]
    API->>User: Display markdown response & Source Viewer
```

---

##  Setup Instructions (Local Development)

### 1. Prerequisites
* Python 3.11+
* Node.js 20+
* PostgreSQL database with the `pgvector` extension installed.

### 2. Backend Setup
```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -e .
```
Create a `.env` file in the `backend` folder:
```ini
DB_HOST=localhost
DB_NAME=postgres
DB_USER=postgres
DB_PASS=your_password
AZURE_STORAGE_CONNECTION_STRING=your_azure_blob_string
GOOGLE_API_KEYS=your_gemini_key
SECRET_KEY=dev-secret-key
```
Run the backend:
```bash
uvicorn main:app --reload --port 8000
```

### 3. Frontend Setup
```bash
cd frontend
npm install
```
Create a `.env` file in the `frontend` folder:
```ini
VITE_API_URL=http://127.0.0.1:8000
```
Run the frontend:
```bash
npm run dev
```
