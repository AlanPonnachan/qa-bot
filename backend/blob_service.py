import os
import uuid
import tempfile
from azure.storage.blob import BlobServiceClient

_blob_service_client = None

def get_blob_service_client() -> BlobServiceClient:
    global _blob_service_client
    if not _blob_service_client:
        conn_str = os.getenv("AZURE_STORAGE_CONNECTION_STRING")
        if not conn_str:
            raise ValueError("AZURE_STORAGE_CONNECTION_STRING not set.")
        _blob_service_client = BlobServiceClient.from_connection_string(conn_str)
    return _blob_service_client

def get_container_client():
    container_name = os.getenv("AZURE_STORAGE_CONTAINER_NAME", "ainotebook")
    client = get_blob_service_client()
    container = client.get_container_client(container_name)
    if not container.exists():
        container.create_container()
    return container

def upload_blob(data: bytes, blob_name: str) -> str:
    container = get_container_client()
    blob_client = container.get_blob_client(blob_name)
    blob_client.upload_blob(data, overwrite=True)
    return blob_name

def download_blob(blob_name: str) -> bytes:
    container = get_container_client()
    blob_client = container.get_blob_client(blob_name)
    return blob_client.download_blob().readall()

def download_blob_to_temp(blob_name: str, original_filename: str = "") -> str:
    temp_dir = tempfile.gettempdir()
    ext = f".{original_filename.split('.')[-1]}" if "." in original_filename else ""
    temp_path = os.path.join(temp_dir, f"{uuid.uuid4().hex}{ext}")
    
    with open(temp_path, "wb") as f:
        f.write(download_blob(blob_name))
    return temp_path

def delete_blob(blob_name: str):
    container = get_container_client()
    blob_client = container.get_blob_client(blob_name)
    if blob_client.exists():
        blob_client.delete_blob()