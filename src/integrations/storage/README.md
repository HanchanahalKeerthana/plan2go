# Image storage slot
Stage 5 saves uploaded images to `uploads/` and stores the relative path in PostgreSQL.
Swap in a cloud provider later by implementing save(buffer, mime) -> url and remove(url).
