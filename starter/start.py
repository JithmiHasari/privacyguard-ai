"""PrivacyGuard AI Windows bootstrapper and service launcher.

Use ``python start.py --auto`` (the default in start.bat) for a guided,
elevated startup that does not require technical knowledge.  It starts the
local Redis service, applies Prisma schema changes, builds the backend,
starts API/worker/frontend, tests LLM connectivity, and waits for /ready.
"""

from __future__ import annotations

import argparse
import ctypes
import json
import os
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path
from typing import Any, Dict, Optional

from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich.prompt import Prompt

console = Console()
ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
LOG_DIR = Path(__file__).resolve().parent / "logs"
API_URL = "http://localhost:3001"
FRONTEND_URL = "http://localhost:5173"
processes: Dict[str, subprocess.Popen] = {}


def is_admin() -> bool:
    if sys.platform != "win32":
        return True
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def relaunch_as_admin() -> None:
    """Request UAC elevation and continue in the elevated child process."""
    if sys.platform != "win32" or is_admin():
        return
    params = " ".join(f'"{arg}"' for arg in sys.argv)
    result = ctypes.windll.shell32.ShellExecuteW(
        None, "runas", sys.executable, params, str(Path.cwd()), 1
    )
    if result <= 32:
        raise RuntimeError("Windows denied administrator elevation.")
    raise SystemExit(0)


def run(command: list[str], cwd: Path, timeout: int = 180, check: bool = False) -> subprocess.CompletedProcess[str]:
    console.print(f"[dim]$ {' '.join(command)}[/dim]")
    return subprocess.run(
        command,
        cwd=str(cwd),
        text=True,
        capture_output=True,
        timeout=timeout,
        check=check,
        encoding="utf-8",
        errors="replace",
    )


def powershell(script: str, timeout: int = 30) -> subprocess.CompletedProcess[str]:
    return run(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], ROOT, timeout)


def load_env() -> dict[str, str]:
    values: dict[str, str] = {}
    env_file = BACKEND / ".env"
    if not env_file.exists():
        return values
    for line in env_file.read_text(encoding="utf-8", errors="replace").splitlines():
        match = re.match(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$", line)
        if match:
            values[match.group(1)] = match.group(2).strip().strip('"').strip("'")
    return values


def check_port(host: str, port: int, timeout: float = 2.0) -> bool:
    import socket
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def http_json(url: str, timeout: float = 5.0) -> tuple[int, Any]:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as response:
            body = response.read().decode("utf-8", errors="replace")
            try:
                return response.status, json.loads(body)
            except json.JSONDecodeError:
                return response.status, body
    except urllib.error.HTTPError as error:
        try:
            return error.code, json.loads(error.read().decode("utf-8", errors="replace"))
        except Exception:
            return error.code, error.reason
    except Exception as error:
        return 0, str(error)


def start_memurai() -> bool:
    if check_port("127.0.0.1", 6379):
        console.print("[green]✓ Redis/Memurai is already listening on port 6379.[/green]")
        return True
    result = powershell("Start-Service -Name Memurai -ErrorAction Stop", 20)
    time.sleep(2)
    if check_port("127.0.0.1", 6379):
        console.print("[green]✓ Redis/Memurai started.[/green]")
        return True
    console.print(f"[red]✗ Redis/Memurai could not start: {result.stderr.strip() or result.stdout.strip()}[/red]")
    console.print("Install Memurai or start a Redis-compatible service on port 6379.")
    return False


def release_project_port(port: int) -> None:
    """Release a known project port only when its owner is Node/Python."""
    result = run(["netstat", "-ano"], ROOT, 15)
    pids: set[str] = set()
    for line in result.stdout.splitlines():
        if re.search(rf":{port}\s+.*LISTENING\s+(\d+)\s*$", line):
            pids.add(re.search(r"(\d+)\s*$", line).group(1))
    for pid in pids:
        process = run(["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"], ROOT, 15)
        if any(name in process.stdout.lower() for name in ("node.exe", "python.exe")):
            run(["taskkill", "/PID", pid, "/T", "/F"], ROOT, 15)
            console.print(f"[yellow]Restarted project process PID {pid} on port {port}.[/yellow]")
        else:
            console.print(f"[red]Port {port} is occupied by a non-project process (PID {pid}); not stopping it.[/red]")


def apply_database_schema() -> bool:
    result = run(["npm.cmd", "run", "db:push"], BACKEND, 180)
    if result.returncode == 0:
        console.print("[green]✓ PostgreSQL schema is synchronized.[/green]")
        return True
    console.print("[red]✗ PostgreSQL schema synchronization failed.[/red]")
    console.print(result.stdout[-1500:])
    console.print(result.stderr[-1500:])
    return False


def build_backend() -> bool:
    result = run(["npm.cmd", "run", "build"], BACKEND, 180)
    if result.returncode == 0:
        console.print("[green]✓ Backend build completed.[/green]")
        return True
    console.print("[red]✗ Backend build failed.[/red]")
    console.print(result.stdout[-1500:])
    console.print(result.stderr[-1500:])
    return False


def start_process(name: str, command: list[str], cwd: Path) -> Optional[subprocess.Popen]:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    log = (LOG_DIR / f"{name}.log").open("a", encoding="utf-8")
    try:
        flags = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        proc = subprocess.Popen(command, cwd=str(cwd), stdout=log, stderr=subprocess.STDOUT, creationflags=flags)
        processes[name] = proc
        console.print(f"[green]✓ Started {name} (PID {proc.pid}). Log: {log.name}[/green]")
        return proc
    except Exception as error:
        log.close()
        console.print(f"[red]✗ Could not start {name}: {error}[/red]")
        return None


def stop_processes() -> None:
    for name, proc in list(processes.items()):
        if proc.poll() is None:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True)
            console.print(f"Stopped {name} (PID {proc.pid}).")
    processes.clear()


def check_llm_apis(env: dict[str, str]) -> dict[str, Any]:
    results: dict[str, Any] = {}
    groq_key = env.get("GROQ_API_KEY", "")
    gemini_key = env.get("GEMINI_API_KEY", "")
    if groq_key:
        request = urllib.request.Request(
            "https://api.groq.com/openai/v1/models",
            headers={"Authorization": f"Bearer {groq_key}"},
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                results["groq"] = {"configured": True, "reachable": response.status == 200, "status": response.status}
        except urllib.error.HTTPError as error:
            results["groq"] = {"configured": True, "reachable": False, "status": error.code, "error": "authentication/quota/provider response"}
        except Exception as error:
            results["groq"] = {"configured": True, "reachable": False, "error": str(error)[:200]}
    else:
        results["groq"] = {"configured": False, "reachable": False, "error": "GROQ_API_KEY is missing"}
    if gemini_key:
        request = urllib.request.Request(
            "https://generativelanguage.googleapis.com/v1beta/models",
            headers={"x-goog-api-key": gemini_key},
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                results["gemini"] = {"configured": True, "reachable": response.status == 200, "status": response.status}
        except urllib.error.HTTPError as error:
            results["gemini"] = {"configured": True, "reachable": False, "status": error.code, "error": "authentication/quota/provider response"}
        except Exception as error:
            results["gemini"] = {"configured": True, "reachable": False, "error": str(error)[:200]}
    else:
        results["gemini"] = {"configured": False, "reachable": False, "error": "GEMINI_API_KEY is missing"}
    console.print(Panel(json.dumps(results, indent=2), title="LLM API Diagnostics", border_style="cyan"))
    return results


def wait_until_ready(timeout: int = 180) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        status, payload = http_json(f"{API_URL}/ready", 5)
        if status == 200 and isinstance(payload, dict) and payload.get("status") == "ready":
            console.print(Panel(json.dumps(payload, indent=2), title="PrivacyGuard AI is READY", border_style="green"))
            return True
        if status:
            console.print(f"[yellow]Waiting for readiness: HTTP {status} {payload}[/yellow]")
        else:
            console.print("[yellow]Waiting for API to start...[/yellow]")
        time.sleep(4)
    return False


def automated_start() -> int:
    relaunch_as_admin()
    console.print(Panel("PrivacyGuard AI automated startup and diagnostics", border_style="cyan"))
    if not BACKEND.exists() or not FRONTEND.exists():
        console.print(f"[red]Invalid workspace. Expected backend and frontend under {ROOT}.[/red]")
        return 1
    env = load_env()
    if not env.get("DATABASE_URL"):
        console.print("[red]DATABASE_URL is missing from backend/.env[/red]")
        return 1
    if not env.get("GROQ_API_KEY") and not env.get("GEMINI_API_KEY"):
        console.print("[yellow]Warning: no GROQ_API_KEY or GEMINI_API_KEY is configured.[/yellow]")

    release_project_port(3001)
    release_project_port(5173)
    if not start_memurai():
        return 1
    if not apply_database_schema():
        return 1
    if not build_backend():
        return 1
    check_llm_apis(env)

    api = start_process("api", ["node", "dist/index.js"], BACKEND)
    worker = start_process("worker", ["node", "dist/workers/scanWorker.js"], BACKEND)
    frontend = start_process("frontend", ["npm.cmd", "run", "dev", "--", "--host", "127.0.0.1"], FRONTEND)
    if not api or not worker or not frontend:
        stop_processes()
        return 1
    if not wait_until_ready():
        console.print("[red]Startup timed out. Check starter/logs/api.log and worker.log.[/red]")
        stop_processes()
        return 1
    console.print(f"[green]Open {FRONTEND_URL} in your browser.[/green]")
    console.print("Press Ctrl+C to stop services.")
    try:
        while True:
            for name, proc in processes.items():
                if proc.poll() is not None:
                    console.print(f"[red]{name} exited with code {proc.returncode}.[/red]")
            time.sleep(5)
    except KeyboardInterrupt:
        stop_processes()
    return 0


def interactive_start() -> int:
    relaunch_as_admin()
    console.print("Use `python start.py --auto` for full automatic startup.")
    return automated_start()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--auto", action="store_true", help="run complete elevated startup")
    args = parser.parse_args()
    return automated_start() if args.auto else interactive_start()


if __name__ == "__main__":
    signal.signal(signal.SIGINT, lambda *_: stop_processes())
    raise SystemExit(main())
