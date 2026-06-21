import os
import urllib.parse
from sqlalchemy import create_engine, text
from sqlmodel import SQLModel, Session

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_NAME = os.getenv("DB_NAME", "postgres")
DB_USER = os.getenv("DB_USER", "postgres")
DB_PASS = os.getenv("DB_PASS", "postgres")

# URL-encode the password to handle special characters safely
encoded_pass = urllib.parse.quote_plus(DB_PASS)
encoded_user = urllib.parse.quote_plus(DB_USER)

DATABASE_URL = f"postgresql+psycopg://{encoded_user}:{encoded_pass}@{DB_HOST}:5432/{DB_NAME}?sslmode=require"

# ADD pool_pre_ping AND pool_recycle HERE
engine = create_engine(
    DATABASE_URL, 
    echo=False,
    pool_pre_ping=True,     
    pool_recycle=1800,       
    pool_size=5,
    max_overflow=10
)

def create_db_and_tables():
    try:
        with engine.connect() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            conn.commit()
    except Exception as e:
        print(f"Skipping vector extension creation: {e}")

    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session