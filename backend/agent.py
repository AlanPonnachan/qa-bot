import asyncio
from pydantic_ai import Agent, RunContext
from dataclasses import dataclass, field
from llm_config import get_pydantic_ai_model, get_gemini_embeddings
from langchain_postgres.vectorstores import PGVector
from database import engine

@dataclass
class AgentDeps:
    project_id: str
    has_documents: bool
    target_document_ids: list[str] | None = None
    retrieved_sources: list = field(default_factory=list) 

query_agent = Agent(
    get_pydantic_ai_model(),
    deps_type=AgentDeps,
)

@query_agent.system_prompt
def build_system_prompt(ctx: RunContext[AgentDeps]) -> str:
    base = (
        "You are the QA BOT, a highly capable AI Document Analyst. "
        "You assist users by analyzing their uploaded documents.\n"
    )
    
    if not ctx.deps.has_documents:
        base += "The user has NOT uploaded any documents yet. Answer purely based on your general knowledge.\n"
    elif ctx.deps.target_document_ids is not None and len(ctx.deps.target_document_ids) == 0:
        base += "The user has EXPLICITLY deselected all documents. Do not use the search tool. Answer based on your general knowledge.\n"
    else:
        base += (
            "You have access to the 'search_knowledge' tool. "
            "You MUST ALWAYS call this tool BEFORE answering questions about the project.\n"
            "If the search returns no relevant results, you MUST explicitly state it.\n"
            "IMPORTANT ABOUT CITATIONS: When you use information from a source, you MUST cite it by its SOURCE ID (e.g., [1],[2]).\n"
        )
    return base

@query_agent.tool
async def search_knowledge(ctx: RunContext[AgentDeps], query: str) -> str:
    """Searches the user's uploaded documents for relevant information."""
    print(f"[AI TOOL] 🔍 Searching documents for: '{query}'")
    
    if ctx.deps.target_document_ids is not None and len(ctx.deps.target_document_ids) == 0:
        return "No documents selected to search."

    def do_search():
        vector_store = PGVector(
            embeddings=get_gemini_embeddings(),
            collection_name="workspace_docs",
            connection=engine,
            use_jsonb=True,
            create_extension=False,
        )
        
        search_filter = {"project_id": ctx.deps.project_id}
        if ctx.deps.target_document_ids:
            search_filter = {
                "$and": [
                    {"project_id": ctx.deps.project_id},
                    {"document_id": {"$in": ctx.deps.target_document_ids}}
                ]
            }
            
        return vector_store.similarity_search(query, k=5, filter=search_filter)
    
    results = await asyncio.to_thread(do_search)
    
    if not results:
        return "No relevant information found."
    
    context = []
    for d in results:
        src_id = len(ctx.deps.retrieved_sources) + 1
        fname = d.metadata.get("filename", "unknown")
        doc_id = d.metadata.get("document_id", "")
        page_no = d.metadata.get("page", 1)
        ext = fname.split('.')[-1].lower() if '.' in fname else 'doc'

        type_map = {
            'pdf': 'pdf', 'xlsx': 'excel', 'csv': 'excel', 
            'md': 'doc', 'docx': 'doc', 'pptx': 'ppt',
            'png': 'image', 'jpg': 'image', 'jpeg': 'image', 'webp': 'image'  
        }
        src_type = type_map.get(ext, 'doc')

        ctx.deps.retrieved_sources.append({
            "id": src_id,
            "type": src_type,
            "content": d.page_content,
            "filename": fname,
            "document_id": doc_id,
            "page": page_no
        })
        
        context.append(f"SOURCE ID: [{src_id}] | FILE: {fname} | PAGE: {page_no}\nCONTENT: {d.page_content}")
        
    return "\n\n---\n\n".join(context)