import asyncio
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI()
ROOT = Path("/workspace").resolve()


class RunRequest(BaseModel):
    command: str = Field(min_length=1, max_length=2000)
    cwd: str = "/workspace"
    timeout: int = Field(default=30, ge=1, le=60)


def checked_cwd(raw: str) -> Path:
    path = Path(raw).resolve()
    if path != ROOT and ROOT not in path.parents:
        raise HTTPException(
            status_code=400,
            detail="cwd must be inside /workspace",
        )
    path.mkdir(parents=True, exist_ok=True)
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
