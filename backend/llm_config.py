import os
import itertools
from langchain_google_genai import GoogleGenerativeAIEmbeddings, ChatGoogleGenerativeAI
from pydantic_ai.models.google import GoogleModel
from pydantic_ai.providers.google import GoogleProvider

# Accepts a comma-separated list of keys: GOOGLE_API_KEYS="key1,key2,key3"
_api_keys = [k.strip() for k in os.getenv("GOOGLE_API_KEYS", os.getenv("GOOGLE_API_KEY", "")).split(",") if k.strip()]
if not _api_keys:
    raise ValueError("No GOOGLE_API_KEYS provided in environment.")

_key_iterator = itertools.cycle(_api_keys)

def get_next_api_key() -> str:
    """Round-robin API key selection."""
    return next(_key_iterator)

def get_gemini_embeddings():
    """Configures embeddings to use 768 dimensions for Postgres optimization."""
    return GoogleGenerativeAIEmbeddings(
        model="gemini-embedding-2-preview",
        google_api_key=get_next_api_key(),
        output_dimensionality=768,
        task_type="RETRIEVAL_DOCUMENT"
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