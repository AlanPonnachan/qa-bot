import os
import uuid
import asyncio
import time
import base64
import pandas as pd
from PIL import Image
import io
from sqlmodel import Session
from database import engine
from models import Document
from langchain_core.documents import Document as LCDocument
from langchain_postgres.vectorstores import PGVector
from docling.document_converter import DocumentConverter, PdfFormatOption
from docling.datamodel.base_models import InputFormat
from docling.datamodel.pipeline_options import PdfPipelineOptions
from docling_core.transforms.chunker import HybridChunker
from docling_core.types.doc import PictureItem

from blob_service import download_blob_to_temp
from llm_config import get_gemini_chat_model, get_gemini_embeddings

async def process_document_queue(document_id: uuid.UUID, project_id: str):
    print(f"[QUEUE] Processing {document_id}...")
    with Session(engine) as session:
        doc = session.get(Document, document_id)
        if doc:
            doc.status = "PROCESSING"
            session.add(doc)
            session.commit()
            
    await asyncio.to_thread(_run_docling_pipeline, document_id, project_id)

def _enrich_image_with_vision(image_bytes: bytes, mime_type: str) -> str:
    b64 = base64.b64encode(image_bytes).decode('utf-8')
    llm_vision = get_gemini_chat_model()
    
    msg = llm_vision.invoke([
        ("system", "Describe this image in detail. Focus on text, numbers, and data."),
        ("human", [{"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}}])
    ])
    
    # Clean up the output if Gemini returns a list of blocks
    content = msg.content
    if isinstance(content, list):
        return " ".join([b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text"])
    return str(content)

def _run_docling_pipeline(document_id: uuid.UUID, project_id: str):
    safe_filename = "unknown_file"
    blob_name = None
    
    with Session(engine) as session:
        doc = session.get(Document, document_id)
        if doc:
            safe_filename = doc.filename
            blob_name = doc.blob_name

    if not blob_name:
        return

    temp_file_path = download_blob_to_temp(blob_name, safe_filename)

    try:
        ext = safe_filename.split('.')[-1].lower() if '.' in safe_filename else ''
        lc_docs = []

        if ext in ['png', 'jpg', 'jpeg', 'webp', 'gif']:
            print(f"[WORKER] 🖼️ Standalone image processing for {safe_filename}...")
            with open(temp_file_path, "rb") as image_file:
                img_bytes = image_file.read()
            
            mime_type = "image/jpeg" if ext in ["jpg", "jpeg"] else f"image/{ext}"
            description = _enrich_image_with_vision(img_bytes, mime_type)
            
            lc_docs.append(LCDocument(
                page_content=f"Standalone Image Description:\n{description}",
                metadata={"project_id": project_id, "document_id": str(document_id), "filename": safe_filename, "page": 1}
            ))
        else:
            # --- TABULAR LIMITS ---
            if ext in ['xlsx', 'xls', 'csv']:
                if os.path.getsize(temp_file_path) / (1024 * 1024) > 8.0:
                    raise ValueError("Tabular document exceeds 8MB limit.")
                row_count = 0
                if ext == 'csv':
                    with open(temp_file_path, 'r', encoding='utf-8', errors='ignore') as f:
                        row_count = sum(1 for _ in f) - 1
                else:
                    xl = pd.ExcelFile(temp_file_path)
                    for sheet in xl.sheet_names:
                        row_count += len(xl.parse(sheet, nrows=1001))
                        if row_count > 1000: break
                if row_count > 1000:
                    raise ValueError("Tabular document exceeds 1000 rows limit.")

            # --- DOCLING PIPELINE ---
            print(f"[WORKER] 📑 Processing {safe_filename}...")
            pipeline_options = PdfPipelineOptions()
            pipeline_options.do_ocr = False 
            pipeline_options.generate_picture_images = True
            
            converter = DocumentConverter(
                allowed_formats=[InputFormat.PDF, InputFormat.DOCX, InputFormat.PPTX, InputFormat.XLSX, InputFormat.MD],
                format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=pipeline_options)}
            )
            
            docling_doc = converter.convert(temp_file_path).document
            
            # 1. Text Chunking
            chunker = HybridChunker(tokenizer="sentence-transformers/all-MiniLM-L6-v2")
            for chunk in chunker.chunk(docling_doc):
                page_no = 1
                try:
                    if chunk.meta and chunk.meta.doc_items:
                        prov = chunk.meta.doc_items[0].prov
                        if prov: page_no = prov[0].page_no
                except Exception: pass

                lc_docs.append(LCDocument(
                    page_content=chunker.serialize(chunk=chunk), 
                    metadata={"project_id": project_id, "document_id": str(document_id), "filename": safe_filename, "page": page_no}
                ))

            # 2. Embedded Image Enrichment (Capped to 5 images)
            valid_pictures = []
            for element, _ in docling_doc.iterate_items():
                if isinstance(element, PictureItem):
                    pil_img = element.get_image(docling_doc)
                    if pil_img and (pil_img.size[0] * pil_img.size[1]) > 25000:
                        page_no = element.prov[0].page_no if element.prov else 1
                        valid_pictures.append((pil_img, page_no))

            valid_pictures = valid_pictures[:5]

            for pil_img, page_no in valid_pictures:
                try:
                    img_byte_arr = io.BytesIO()
                    pil_img.save(img_byte_arr, format='PNG')
                    description = _enrich_image_with_vision(img_byte_arr.getvalue(), "image/png")
                    
                    lc_docs.append(LCDocument(
                        page_content=f"Embedded Image Description:\n{description}",
                        metadata={"project_id": project_id, "document_id": str(document_id), "filename": safe_filename, "page": page_no}
                    ))
                    time.sleep(2) 
                except Exception as exc:
                    print(f"[WORKER] Image enrichment failed: {exc}")

        # --- SAVE TO PGVECTOR ---
        if lc_docs:
            vector_store = PGVector(
                embeddings=get_gemini_embeddings(),
                collection_name="workspace_docs",
                connection=engine,
                use_jsonb=True,
                create_extension=False,
            )
            vector_store.add_documents(lc_docs)

        with Session(engine) as session:
            doc = session.get(Document, document_id)
            if doc:
                doc.status = "READY"
                session.add(doc)
                session.commit()

    except Exception as e:
        print(f"[WORKER]  Error: {e}")
        with Session(engine) as session:
            doc = session.get(Document, document_id)
            if doc:
                doc.status = "FAILED"
                session.add(doc)
                session.commit()
    finally:
        if os.path.exists(temp_file_path):
            os.remove(temp_file_path)