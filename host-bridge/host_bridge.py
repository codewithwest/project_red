"""Host companion: allowlisted file operations only; intentionally no shell API."""

import json
import os
import socket
from pathlib import Path

SOCKET_PATH = Path(os.getenv("NEXUS_HOST_SOCKET", "./runtime/host-socket/host.sock"))
ROOTS = [Path(path).expanduser().resolve() for path in os.getenv("NEXUS_HOST_ALLOWED_DIRS", "").split(os.pathsep) if path]
MAX_BYTES = 200_000
MAX_ENTRIES = 500


def resolve_allowed(raw: str) -> Path:
    target = Path(raw).expanduser().resolve()
    if not any(target == root or root in target.parents for root in ROOTS):
        raise PermissionError("Path is outside configured Nexus host directories")
    return target


def dispatch(req: dict) -> dict:
    operation = req.get("op")
    if operation == "list_roots":
        return {"roots": [str(root) for root in ROOTS]}

    if operation == "list":
        path = resolve_allowed(req["path"])
        if not path.is_dir():
            raise ValueError("Not a directory")
        entries = []
        for child in sorted(path.iterdir(), key=lambda item: (not item.is_dir(), item.name.casefold())):
            try:
                resolved = child.resolve()
                if not any(resolved == root or root in resolved.parents for root in ROOTS):
                    continue
                is_dir = child.is_dir()
                is_file = child.is_file()
                if not (is_dir or is_file):
                    continue
                entries.append({
                    "name": child.name,
                    "path": str(child),
                    "kind": "directory" if is_dir else "file",
                    "size": child.stat().st_size if is_file else None,
                })
                if len(entries) >= MAX_ENTRIES:
                    break
            except (OSError, PermissionError):
                continue
        return {"path": str(path), "entries": entries, "truncated": len(entries) >= MAX_ENTRIES}

    if operation == "read":
        path = resolve_allowed(req["path"])
        if not path.is_file() or path.stat().st_size > MAX_BYTES:
            raise ValueError("Not a file or exceeds 200 KB")
        return {"path": str(path), "content": path.read_text(errors="replace")}

    if operation == "write":
        path = resolve_allowed(req["path"])
        content = req.get("content", "")
        if not isinstance(content, str) or len(content.encode()) > MAX_BYTES:
            raise ValueError("Content exceeds 200 KB")
        if not path.parent.is_dir():
            raise ValueError("Parent directory must exist")
        if path.exists() and not path.is_file():
            raise ValueError("Only regular files can be written")
        path.write_text(content)
        return {"ok": True, "path": str(path)}

    raise ValueError("Unsupported host operation")


def main() -> None:
    if not ROOTS:
        raise SystemExit("Set NEXUS_HOST_ALLOWED_DIRS to an explicit directory")
    SOCKET_PATH.parent.mkdir(parents=True, exist_ok=True)
    if SOCKET_PATH.exists():
        SOCKET_PATH.unlink()
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(str(SOCKET_PATH))
    os.chmod(SOCKET_PATH, 0o660)
    server.listen(8)
    print("Nexus host file bridge roots:", *[str(root) for root in ROOTS], flush=True)
    while True:
        connection, _ = server.accept()
        with connection:
            try:
                data = b""
                while not data.endswith(b"\\n") and len(data) < MAX_BYTES + 4096:
                    chunk = connection.recv(4096)
                    if not chunk:
                        break
                    data += chunk
                result = dispatch(json.loads(data.decode()))
            except Exception as exc:
                result = {"error": str(exc)}
            connection.sendall((json.dumps(result) + "\\n").encode())


if __name__ == "__main__":
    main()
