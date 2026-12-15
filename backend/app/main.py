import asyncio
import json
import os
import secrets

import httpx
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Nexus OS API", version="0.2.0")

TOKEN = os.environ["NEXUS_API_TOKEN"]
SANDBOX = os.getenv("SANDBOX_URL", "http://sandbox:8090")
MODEL = os.getenv("MODEL_URL", "http://llm:8080")
HOST_SOCKET = os.getenv("NEXUS_HOST_SOCKET", "/run/nexus-host/host.sock")


class RunRequest(BaseModel):
    command: str = Field(min_length=1, max_length=2000)
    cwd: str = "/workspace"
    timeout: int = Field(default=30, ge=1, le=60)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class HostFileRequest(BaseModel):
    path: str = Field(min_length=1, max_length=1000)
    content: str | None = None


def auth(value: str | None) -> None:
    if not value or not secrets.compare_digest(value, TOKEN):
        raise HTTPException(status_code=401, detail="Missing or invalid X-Nexus-Token")


async def host_call(payload: dict) -> dict:
    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_unix_connection(HOST_SOCKET),
            timeout=2,
        )
        writer.write((json.dumps(payload) + "\n").encode())
        await writer.drain()
        line = await asyncio.wait_for(reader.readline(), timeout=5)
        writer.close()
        await writer.wait_closed()

        if not line:
            raise RuntimeError("Host bridge returned an empty response")

        result = json.loads(line)
        if "error" in result:
            raise ValueError(result["error"])
        return result
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Host companion unavailable or rejected request: {exc}",
        ) from exc


@app.get("/health")
async def health():
    return {"ok": True, "service": "nexus-api"}


@app.post("/api/command")
async def command(
    body: RunRequest,
    x_nexus_token: str | None = Header(default=None),
):
    auth(x_nexus_token)

    async with httpx.AsyncClient(timeout=body.timeout + 5) as client:
        try:
            response = await client.post(
                f"{SANDBOX}/run",
                json=body.model_dump(),
            )
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Sandbox unavailable: {exc}",
            ) from exc


@app.post("/api/chat")
async def chat(
    body: ChatRequest,
    x_nexus_token: str | None = Header(default=None),
):
    auth(x_nexus_token)
    prompt = (
        "You are Nexus, a careful local assistant. You do not have tools in this "
        "endpoint. Never claim to execute commands or change files. Give concise "
        "plans.\n"
        f"User: {body.message}\nNexus:"
    )

    async with httpx.AsyncClient(timeout=90) as client:
        try:
            response = await client.post(
                f"{MODEL}/completion",
                json={
                    "prompt": prompt,
                    "n_predict": 180,
                    "temperature": 0.2,
                },
            )
            response.raise_for_status()
            return {
                "reply": response.json().get("content", "").strip(),
                "model": "local",
            }
        except httpx.HTTPError:
            return {
                "reply": (
                    "The local model is offline. Start it with: "
                    "docker compose --profile ai up -d"
                ),
                "model": "offline",
            }


@app.get("/api/host/roots")
async def host_roots(x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    return await host_call({"op": "list_roots"})


@app.post("/api/host/read")
async def host_read(
    body: HostFileRequest,
    x_nexus_token: str | None = Header(default=None),
):
    auth(x_nexus_token)
    return await host_call({"op": "read", "path": body.path})


@app.post("/api/host/write")
async def host_write(
    body: HostFileRequest,
    x_nexus_token: str | None = Header(default=None),
):
    auth(x_nexus_token)
    if body.content is None or len(body.content.encode()) > 200_000:
        raise HTTPException(
            status_code=400,
            detail="Content is required and limited to 200 KB",
        )
    return await host_call(
        {"op": "write", "path": body.path, "content": body.content}
    )
