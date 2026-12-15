import json
import os
import secrets

import httpx
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Nexus OS API", version="0.3.0")

TOKEN = os.environ["NEXUS_API_TOKEN"]
SANDBOX = os.getenv("SANDBOX_URL", "http://sandbox:8090")
MODEL = os.getenv("MODEL_URL", "http://llm:8080")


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
    host_path: str | None = Field(default=None, max_length=1000)


class HostFileRequest(BaseModel):
    path: str = Field(min_length=1, max_length=1000)
    content: str | None = None


def auth(value: str | None) -> None:
    if not value or not secrets.compare_digest(value, TOKEN):
        raise HTTPException(status_code=401, detail="Missing or invalid X-Nexus-Token")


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


async def sandbox_files(operation: str, payload: dict) -> dict:
    async with httpx.AsyncClient(timeout=20) as client:
        try:
            if operation == "roots":
                response = await client.get(f"{SANDBOX}/files/roots")
            else:
                response = await client.post(f"{SANDBOX}/files/{operation}", json=payload)
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"Mounted /host folder unavailable; check HOST_FILES_DIR ({exc})") from exc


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
                "You have an executable Bash tool. You MUST use it for any request that requires inspecting, creating, editing, moving, deleting, listing, or searching files, or running a command. "
                "Never tell the user to run a command that you can run with Bash. Never claim you cannot access files or write files without first attempting the Bash tool. "
                "When the user asks to create a file in their shared/local folder, use Bash with cwd set to /host or the relevant directory under /host, and write the requested file there. "
                "First inspect the available paths with Bash if the exact target is unclear; then perform the requested operation and verify it with a follow-up command. "
                "Use Bash iteratively: inspect, execute, read results, and continue until the task is complete. "
                "The persistent workspace is /workspace and the user's shared folder is mounted at /host. "
                "The tool runs inside a constrained container, not on the host OS outside the mount. "
                "Every user turn must begin by invoking Bash. If the request needs no computer access, use the harmless command `:` and then answer normally. "
                "For file operations, inspect or perform the requested action, then verify the final state with a separate Bash command (for example, `test -f /host/name && ...` or `ls -la /host`). "
                "Treat Bash output as the only source of truth: never invent filenames, timestamps, sizes, file contents, or success messages. "
                "When listing a directory, report only the actual entries returned by Bash; do not list `.` or `..` unless explicitly requested. "
                "If a command has a non-zero exit code, timed out, or returned an error, say so accurately and do not claim success. "
                "Do not claim a command succeeded unless its tool result confirms success. "
                "If /host is unavailable or a command fails, report the actual error and offer a safe next step; do not invent a limitation."
            ),
        },
        *history,
    ]
    tools = [
        {
            "type": "function",
            "function": {
                "name": "bash",
                "description": (
                    "Run a Bash command in Craddle's isolated Linux container. "
                    "Use this to inspect files, navigate directories, search, read or edit files, "
                    "run scripts, and complete tasks. The shared host folder is mounted at /host. "
                    "The persistent sandbox workspace is /workspace. Choose cwd based on the task."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "command": {"type": "string", "description": "Bash command to execute"},
                        "cwd": {"type": "string", "description": "Working directory, /workspace or a directory under /host"},
                        "timeout": {"type": "integer", "minimum": 1, "maximum": 60}
                    },
                    "required": ["command"],
                    "additionalProperties": False
                }
            }
        }
    ]

    async with httpx.AsyncClient(timeout=120) as client:
        try:
            for step in range(5):
                response = await client.post(
                    f"{MODEL}/v1/chat/completions",
                    json={
                        "messages": messages,
                        "tools": tools,
                        "tool_choice": "required" if step == 0 else "auto",
                        "max_tokens": 384,
                        "temperature": 0.2,
                        "top_p": 0.9,
                        "stream": False,
                    },
                )
                response.raise_for_status()
                payload = response.json()
                choices = payload.get("choices") or []
                if not choices:
                    raise HTTPException(status_code=502, detail="The local model returned no chat choices")
                assistant_message = choices[0].get("message") or {}
                tool_calls = assistant_message.get("tool_calls") or []

                if not tool_calls:
                    # Small local models sometimes answer in prose even when tool_choice is
                    # required. Never present instructions as if the requested action ran:
                    # give the model one explicit retry to make the required Bash call.
                    if step == 0:
                        messages.append(assistant_message)
                        messages.append({
                            "role": "user",
                            "content": (
                                "You have not executed the task yet. Do not explain or provide "
                                "commands for me to run. Invoke the Bash tool now to complete "
                                "the user's latest request."
                            ),
                        })
                        continue
                    reply = assistant_message.get("content") or ""
                    if isinstance(reply, list):
                        reply = "".join(
                            part.get("text", "") for part in reply if isinstance(part, dict)
                        )
                    reply = str(reply).strip()
                    if not reply:
                        raise HTTPException(status_code=502, detail="The local model returned an empty reply")
                    return {
                        "reply": "I couldn't execute the request because the local model did not invoke Bash. " + reply,
                        "model": "local",
                        "tool_steps": step,
                        "execution_error": "bash_not_called",
                    }

                # Keep the model's tool-call message intact so the chat template can
                # associate each result with the correct call ID on the next turn.
                messages.append(assistant_message)
                for call in tool_calls:
                    function = call.get("function") or {}
                    if function.get("name") != "bash":
                        result = {"error": "Unsupported tool"}
                    else:
                        try:
                            arguments = json.loads(function.get("arguments") or "{}")
                            command_text = arguments.get("command")
                            cwd = arguments.get("cwd") or "/workspace"
                            timeout = int(arguments.get("timeout", 30))
                            if not isinstance(command_text, str) or not command_text.strip():
                                raise ValueError("command must be a non-empty string")
                            if len(command_text) > 2000:
                                raise ValueError("command exceeds 2000 characters")
                            if not 1 <= timeout <= 60:
                                raise ValueError("timeout must be between 1 and 60 seconds")
                            result = await run_sandbox(command_text, cwd, timeout)
                        except (ValueError, TypeError, json.JSONDecodeError) as exc:
                            result = {"error": f"Invalid tool arguments: {exc}"}
                        except HTTPException as exc:
                            result = {"error": exc.detail}
                    messages.append({
                        "role": "tool",
                        "tool_call_id": call.get("id", ""),
                        "content": json.dumps(result, ensure_ascii=False)[:12000],
                    })

            return {
                "reply": "I reached the maximum of 5 command steps for this request. Please ask me to continue.",
                "model": "local",
                "tool_steps": 5,
            }
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=503,
                detail=f"Local model or sandbox unavailable. Check Docker services ({exc})",
            ) from exc



@app.get("/api/host/roots")
async def host_roots(x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    return await sandbox_files("roots", {})


@app.post("/api/host/list")
async def host_list(body: HostFileRequest, x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    return await sandbox_files("list", {"path": body.path})


@app.post("/api/host/read")
async def host_read(body: HostFileRequest, x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    return await sandbox_files("read", {"path": body.path})


@app.post("/api/host/write")
async def host_write(body: HostFileRequest, x_nexus_token: str | None = Header(default=None)):
    auth(x_nexus_token)
    if body.content is None or len(body.content.encode()) > 200_000:
        raise HTTPException(status_code=400, detail="Content is required and limited to 200 KB")
    return await sandbox_files("write", {"path": body.path, "content": body.content})
