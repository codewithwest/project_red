import asyncio
import json
import os
import re
import secrets

import httpx
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Nexus OS API", version="0.3.0")

TOKEN = os.environ["NEXUS_API_TOKEN"]
SANDBOX = os.getenv("SANDBOX_URL", "http://sandbox:8090")
MODEL = os.getenv("MODEL_URL", "http://llm:8080")
HOST_SOCKET = os.getenv("NEXUS_HOST_SOCKET", "/run/nexus-host/host.sock")


class RunRequest(BaseModel):
    command: str = Field(min_length=1, max_length=2000)
    cwd: str = "/workspace"
    timeout: int = Field(default=30, ge=1, le=60)


class ChatMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    message: str | None = Field(default=None, max_length=4000)
    messages: list[ChatMessage] = Field(default_factory=list, max_length=20)


class HostFileRequest(BaseModel):
    path: str = Field(min_length=1, max_length=1000)
    content: str | None = None


def auth(value: str | None) -> None:
    if not value or not secrets.compare_digest(value, TOKEN):
        raise HTTPException(status_code=401, detail="Missing or invalid X-Nexus-Token")


async def host_call(payload: dict) -> dict:
    try:
        reader, writer = await asyncio.wait_for(asyncio.open_unix_connection(HOST_SOCKET), timeout=2)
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
        raise HTTPException(status_code=503, detail=f"Host companion unavailable or rejected request: {exc}") from exc


@app.get("/health")
async def health():
    return {"ok": True, "service": "nexus-api"}


async def run_sandbox(command_text: str, cwd: str = "/workspace", timeout: int = 15) -> dict:
    async with httpx.AsyncClient(timeout=timeout + 5) as client:
        try:
            response = await client.post(
                f"{SANDBOX}/run",
                json={"command": command_text, "cwd": cwd, "timeout": timeout},
            )
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"Sandbox unavailable: {exc}") from exc


@app.post("/api/command")
async def command(body: RunRequest, x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    return await run_sandbox(body.command, body.cwd, body.timeout)


@app.post("/api/chat")
async def chat(body: ChatRequest, x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    history = [{"role": item.role, "content": item.content} for item in body.messages]
    if not history and body.message and body.message.strip():
        history = [{"role": "user", "content": body.message.strip()}]
    if not history or history[-1]["role"] != "user":
        raise HTTPException(status_code=400, detail="The conversation must end with a user message")

    # Keep the request small for low-memory local models.
    history = history[-12:]
    history = [
        {"role": item["role"], "content": item["content"][-4000:]}
        for item in history
    ]
    latest = history[-1]["content"].strip()
    lowered = latest.lower()

    # Deterministic, bounded filesystem actions: these do not depend on the
    # tiny model deciding whether it has tools, and never execute model output.
    if re.search(r"\\b(pwd|current working directory|working directory|where am i)\\b", lowered):
        result = await run_sandbox("pwd", "/workspace", 10)
        if result.get("exit_code") == 0:
            return {"reply": f"Current working directory (sandbox): {result.get('stdout', '').strip()}", "model": "tool"}
        return {"reply": result.get("stderr") or "Could not determine the sandbox working directory.", "model": "tool"}

    list_intent = re.search(r"\\b(list|show|display|see)\\b", lowered) and re.search(r"\\b(files?|folders?|directories|contents)\\b", lowered)
    if list_intent:
        result = await run_sandbox("pwd && ls -la", "/workspace", 15)
        if result.get("exit_code") == 0:
            output = result.get("stdout", "").strip() or "(This directory is empty.)"
            return {"reply": f"I checked the sandbox workspace. Current directory: /workspace\\n\\n\`\`\`text\\n{output}\\n\`\`\`", "model": "tool"}
        return {"reply": result.get("stderr") or "I couldn't list the sandbox workspace.", "model": "tool"}

    if re.search(r"\\b(what|which|show|list).{0,30}\\b(access|folders|directories|locations|roots)\\b", lowered):
        accessible = ["Sandbox workspace: /workspace"]
        try:
            host = await host_call({"op": "list_roots"})
            accessible.extend(f"Host folder: {root}" for root in host.get("roots", []))
            if not host.get("roots"):
                accessible.append("No host folders are currently allowlisted.")
        except HTTPException:
            accessible.append("Host folders: unavailable (the host companion is not connected).")
        return {"reply": "These are the locations currently exposed to Craddle:\\n" + "\\n".join(f"- {item}" for item in accessible), "model": "tool"}

    messages = [
        {
            "role": "system",
            "content": (
                "You are Craddle, a concise and helpful local PC assistant. "
                "Your name is Craddle, never Nexus. Always answer in the same language "
                "as the user's latest message; when the user writes English, reply in "
                "natural English. Do not reply in Chinese unless the user writes Chinese. "
                "Answer only the latest request and use earlier messages only as context. "
                "Do not repeat the conversation or invent example dialogue. "
                "You cannot execute commands or inspect files in this chat endpoint. "
                "Be honest about that limitation, but give useful commands or instructions "
                "when asked. For requests to list files, explain that the Files page can "
                "browse configured host folders, or provide a Bash command to run in Terminal."
            ),
        },
        *history,
    ]
    async with httpx.AsyncClient(timeout=120) as client:
        try:
            response = await client.post(
                f"{MODEL}/v1/chat/completions",
                json={
                    "messages": messages,
                    "max_tokens": 384,
                    "temperature": 0.6,
                    "top_p": 0.95,
                    "stream": False,
                },
            )
            response.raise_for_status()
            payload = response.json()
            choices = payload.get("choices") or []
            if not choices:
                raise HTTPException(status_code=502, detail="The local model returned no chat choices")
            reply = (choices[0].get("message") or {}).get("content") or ""
            if isinstance(reply, list):
                reply = "".join(
                    part.get("text", "") for part in reply if isinstance(part, dict)
                )
            reply = str(reply).strip()
            if not reply:
                raise HTTPException(status_code=502, detail="The local model returned an empty reply")
            return {"reply": reply, "model": "local"}
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=503,
                detail=f"Local model unavailable. Start/check it with: docker compose --profile ai up -d llm ({exc})",
            ) from exc


@app.get("/api/host/roots")
async def host_roots(x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    return await host_call({"op": "list_roots"})


@app.post("/api/host/list")
async def host_list(body: HostFileRequest, x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    return await host_call({"op": "list", "path": body.path})


@app.post("/api/host/read")
async def host_read(body: HostFileRequest, x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    return await host_call({"op": "read", "path": body.path})


@app.post("/api/host/write")
async def host_write(body: HostFileRequest, x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    if body.content is None or len(body.content.encode()) > 200_000:
        raise HTTPException(status_code=400, detail="Content is required and limited to 200 KB")
    return await host_call({"op": "write", "path": body.path, "content": body.content})
