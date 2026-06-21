import os
import itertools
from langchain_google_genai import  ChatGoogleGenerativeAI
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_postgres.vectorstores import PGVector
from database import engine
from pydantic_ai.models.google import GoogleModel
from pydantic_ai.providers.google import GoogleProvider

# Accepts a comma-separated list of keys: GOOGLE_API_KEYS="key1,key2,key3"
_api_keys = [k.strip() for k in os.getenv("GOOGLE_API_KEYS", os.getenv("GOOGLE_API_KEY", "")).split(",") if k.strip()]
if not _api_keys:
    raise ValueError("No GOOGLE_API_KEYS provided in environment.")

_key_iterator = itertools.cycle(_api_keys)

_vector_store = None

def get_vector_store():
    """
    Singleton pattern to prevent 'Table is already defined' race conditions
    when multiple background tasks try to initialize PGVector simultaneously.
    """
    global _vector_store
    if _vector_store is None:
        _vector_store = PGVector(
            embeddings=get_hf_embeddings(),
            collection_name="workspace_docs",
            connection=engine,
            use_jsonb=True,
            create_extension=False,
        )
    return _vector_store

def get_next_api_key() -> str:
    """Round-robin API key selection."""
    return next(_key_iterator)

def get_hf_embeddings():
    return HuggingFaceEmbeddings(
        model_name="sentence-transformers/all-mpnet-base-v2",
        model_kwargs={'device': 'cpu'},
        encode_kwargs={'normalize_embeddings': True}
    )

def get_gemini_chat_model():
    return ChatGoogleGenerativeAI(
        model="gemini-3.1-flash-lite",
        google_api_key=get_next_api_key(),
        temperature=0.0
    )

def get_pydantic_ai_model():
    provider = GoogleProvider(api_key=get_next_api_key())
    return GoogleModel("gemini-3.1-flash-lite", provider=provider)