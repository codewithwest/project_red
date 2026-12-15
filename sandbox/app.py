import asyncio
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI()
ROOT = Path("/workspace").resolve()
HOST_ROOT = Path("/host").resolve()
MAX_FILE_BYTES = 200_000
MAX_ENTRIES = 500


class RunRequest(BaseModel):
    command: str = Field(min_length=1, max_length=2000)
    cwd: str = "/workspace"
    timeout: int = Field(default=30, ge=1, le=60)


def checked_cwd(raw: str) -> Path:
    path = Path(raw).resolve()
    if path != ROOT and ROOT not in path.parents and path != HOST_ROOT and HOST_ROOT not in path.parents:
        raise HTTPException(status_code=400, detail="cwd must be inside /workspace or /host")
    if not path.is_dir():
        raise HTTPException(status_code=400, detail="cwd must be an existing directory")
    return path


@app.get("/health")
async def health():
    return {"ok": True, "workspace": str(ROOT)}


@app.post("/run")
async def run(req: RunRequest):
    cwd = checked_cwd(req.cwd)
    proc = await asyncio.create_subprocess_exec(
        "/bin/bash",
        "-lc",
        req.command,
        cwd=str(cwd),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    try:
        out, err = await asyncio.wait_for(
            proc.communicate(),
            timeout=req.timeout,
        )
        timed_out = False
    except asyncio.TimeoutError:
        proc.kill()
        out, err = await proc.communicate()
        timed_out = True

    return {
        "stdout": out.decode(errors="replace")[-20_000:],
        "stderr": err.decode(errors="replace")[-20_000:],
        "exit_code": proc.returncode,
        "timed_out": timed_out,
        "cwd": str(cwd),
    }


def checked_host_path(raw: str) -> Path:
    path = Path(raw).resolve()
    if path != HOST_ROOT and HOST_ROOT not in path.parents:
        raise HTTPException(status_code=400, detail="Path must stay inside /host")
    return path

@app.get("/files/roots")
async def file_roots():
    return {"roots": [str(HOST_ROOT)] if HOST_ROOT.is_dir() else []}

@app.post("/files/list")
async def file_list(body: dict):
    path = checked_host_path(str(body.get("path", "/host")))
    if not path.is_dir():
        raise HTTPException(status_code=400, detail="Not a directory")
    entries = []
    for child in sorted(path.iterdir(), key=lambda item: (not item.is_dir(), item.name.casefold())):
        try:
            if child.is_symlink():
                continue
            if child.is_dir() or child.is_file():
                entries.append({"name": child.name, "path": str(child), "kind": "directory" if child.is_dir() else "file", "size": child.stat().st_size if child.is_file() else None})
            if len(entries) >= MAX_ENTRIES:
                break
        except OSError:
            continue
    return {"path": str(path), "entries": entries, "truncated": len(entries) >= MAX_ENTRIES}

@app.post("/files/read")
async def file_read(body: dict):
    path = checked_host_path(str(body.get("path", "")))
    if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_FILE_BYTES:
        raise HTTPException(status_code=400, detail="Not a regular file or exceeds 200 KB")
    return {"path": str(path), "content": path.read_text(errors="replace")}

@app.post("/files/write")
async def file_write(body: dict):
    path = checked_host_path(str(body.get("path", "")))
    content = body.get("content")
    if not isinstance(content, str) or len(content.encode()) > MAX_FILE_BYTES:
        raise HTTPException(status_code=400, detail="Content is required and limited to 200 KB")
    if path.is_symlink() or not path.parent.is_dir() or (path.exists() and not path.is_file()):
        raise HTTPException(status_code=400, detail="Target must be a regular file in an existing directory")
    path.write_text(content)
    return {"ok": True, "path": str(path)}