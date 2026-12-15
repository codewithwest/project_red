"""Host companion: allowlisted file operations only; intentionally no shell API."""
import json, os, socket
from pathlib import Path

SOCKET_PATH = Path(os.getenv("NEXUS_HOST_SOCKET", "./runtime/host-socket/host.sock"))
ROOTS = [Path(p).expanduser().resolve() for p in os.getenv("NEXUS_HOST_ALLOWED_DIRS", "").split(os.pathsep) if p]
MAX_BYTES = 200_000

def resolve_allowed(raw):
    target = Path(raw).expanduser().resolve()
    if not any(target == root or root in target.parents for root in ROOTS):
        raise PermissionError("Path is outside configured Nexus host directories")
    return target

def dispatch(req):
    op = req.get("op")
    if op == "list_roots":
        return {"roots": [str(p) for p in ROOTS]}
    if op == "read":
        p = resolve_allowed(req["path"])
        if not p.is_file() or p.stat().st_size > MAX_BYTES:
            raise ValueError("Not a file or exceeds 200 KB")
        return {"path": str(p), "content": p.read_text(errors="replace")}
    if op == "write":
        p = resolve_allowed(req["path"])
        data = req.get("content", "")
        if not isinstance(data, str) or len(data.encode()) > MAX_BYTES:
            raise ValueError("Content exceeds 200 KB")
        if not p.parent.is_dir():
            raise ValueError("Parent directory must exist")
        if p.exists() and not p.is_file():
            raise ValueError("Only regular files can be written")
        p.write_text(data)
        return {"ok": True, "path": str(p)}
    raise ValueError("Unsupported host operation")

def main():
    if not ROOTS:
        raise SystemExit("Set NEXUS_HOST_ALLOWED_DIRS to an explicit directory")
    SOCKET_PATH.parent.mkdir(parents=True, exist_ok=True)
    if SOCKET_PATH.exists():
        SOCKET_PATH.unlink()
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(str(SOCKET_PATH))
    os.chmod(SOCKET_PATH, 0o660)
    server.listen(8)
    print("Nexus host file bridge roots:", *[str(p) for p in ROOTS], flush=True)
    while True:
        conn, _ = server.accept()
        with conn:
            try:
                data = b""
                while not data.endswith(b"\n") and len(data) < MAX_BYTES + 4096:
                    chunk = conn.recv(4096)
                    if not chunk:
                        break
                    data += chunk
                result = dispatch(json.loads(data.decode()))
            except Exception as exc:
                result = {"error": str(exc)}
            conn.sendall((json.dumps(result) + "\n").encode())

if __name__ == "__main__":
    main()
