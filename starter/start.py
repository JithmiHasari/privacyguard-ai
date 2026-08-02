import os
import sys
import time
import signal
import subprocess
import webbrowser
import urllib.request
from typing import Dict, Optional, Any

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass

from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich.prompt import Prompt

console = Console()

# Base workspace path (parent of starter/)
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
BACKEND_DIR = os.path.join(BASE_DIR, 'backend')
FRONTEND_DIR = os.path.join(BASE_DIR, 'frontend')

processes: Dict[str, subprocess.Popen] = {}

def check_url_health(url: str, timeout: float = 2.0) -> bool:
    """Checks HTTP endpoint availability."""
    try:
        req = urllib.request.urlopen(url, timeout=timeout)
        return req.status == 200
    except Exception:
        return False

def start_service(service_key: str, command: str, cwd: str) -> Optional[subprocess.Popen]:
    """Launches a background service process."""
    if service_key in processes and processes[service_key].poll() is None:
        console.print(f"[yellow]⚠️ {service_key} is already running (PID: {processes[service_key].pid})[/yellow]")
        return processes[service_key]

    console.print(f"[bold cyan]🚀 Starting {service_key}...[/bold cyan]")
    try:
        kwargs: Dict[str, Any] = {
            "cwd": cwd,
            "shell": True,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
        }
        if sys.platform == "win32":
            kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
        else:
            kwargs["preexec_fn"] = os.setsid

        proc = subprocess.Popen(command, **kwargs)
        processes[service_key] = proc
        return proc
    except Exception as e:
        console.print(f"[bold red]❌ Failed to start {service_key}: {e}[/bold red]")
        return None

def stop_service(service_key: str):
    """Cleanly terminates a running service process tree."""
    if service_key not in processes:
        return

    proc = processes[service_key]
    if proc.poll() is None:
        console.print(f"[yellow]🛑 Stopping {service_key} (PID: {proc.pid})...[/yellow]")
        try:
            import psutil
            parent = psutil.Process(proc.pid)
            for child in parent.children(recursive=True):
                child.terminate()
            parent.terminate()
        except Exception:
            try:
                proc.terminate()
            except Exception:
                pass
    del processes[service_key]

def stop_all_services():
    """Stops all running PrivacyGuard services on exit."""
    keys = list(processes.keys())
    for k in keys:
        stop_service(k)

def signal_handler(sig, frame):
    console.print("\n[bold red]Shutting down all PrivacyGuard AI services...[/bold red]")
    stop_all_services()
    sys.exit(0)

signal.signal(signal.SIGINT, signal_handler)
signal.signal(signal.SIGTERM, signal_handler)

def print_status_table():
    table = Table(title="PrivacyGuard AI Service Manager Status", header_style="bold magenta")
    table.add_column("Service Name", justify="left")
    table.add_column("Command", justify="left")
    table.add_column("PID", justify="center")
    table.add_column("URL / Endpoint", justify="left")
    table.add_column("Health Status", justify="center")

    services_info = [
        ("Backend API", "npm run dev", BACKEND_DIR, "http://localhost:3001/health", "backend"),
        ("Scan Worker", "npm run worker", BACKEND_DIR, "BullMQ Queue Worker", "worker"),
        ("Frontend UI", "npm run dev", FRONTEND_DIR, "http://localhost:5173", "frontend"),
    ]

    for name, cmd, directory, endpoint, key in services_info:
        proc = processes.get(key)
        if proc and proc.poll() is None:
            pid_str = str(proc.pid)
            if endpoint.startswith("http"):
                is_healthy = check_url_health(endpoint)
                status_badge = "[bold green]ONLINE 🟢[/bold green]" if is_healthy else "[bold yellow]STARTING 🟡[/bold yellow]"
            else:
                status_badge = "[bold green]RUNNING 🟢[/bold green]"
        else:
            pid_str = "OFF"
            status_badge = "[bold red]STOPPED 🔴[/bold red]"

        table.add_row(name, cmd, pid_str, endpoint, status_badge)

    console.print(table)

def main():
    while True:
        console.clear()
        banner = """[bold cyan]
    ===============================================================
       PRIVACYGUARD AI - SERVICE LAUNCHER & ORCHESTRATOR
    ===============================================================
    [/bold cyan]
    [bold yellow]Manage Backend API, Scan Worker & Frontend UI[/bold yellow]
        """
        console.print(Panel(banner, border_style="cyan", title="[bold white]Starter Module[/bold white]"))
        print_status_table()

        console.print("\n[bold white]Select an action:[/bold white]\n")
        console.print("  [bold green][1][/bold green] 🚀 Start ALL Services (Backend, Worker, Frontend)")
        console.print("  [bold green][2][/bold green] ⚙️  Start Backend API Only (http://localhost:3001)")
        console.print("  [bold green][3][/bold green] 🔄 Start Scan Worker Process Only")
        console.print("  [bold green][4][/bold green] 💻 Start Frontend UI Only (http://localhost:5173)")
        console.print("  [bold yellow][5][/bold yellow] 🛑 Stop ALL Running Services")
        console.print("  [bold cyan][6][/bold cyan] 🌐 Open Frontend in Web Browser")
        console.print("  [bold red][7][/bold red] 🚪 Exit Launcher\n")

        choice = Prompt.ask("[bold yellow]Enter selection[/bold yellow]", choices=["1", "2", "3", "4", "5", "6", "7"], default="1")

        if choice == "1":
            start_service("backend", "npm run dev", BACKEND_DIR)
            start_service("worker", "npm run worker", BACKEND_DIR)
            start_service("frontend", "npm run dev", FRONTEND_DIR)
            console.print("\n[bold green]Waiting for services to initialize...[/bold green]")
            time.sleep(3)

        elif choice == "2":
            start_service("backend", "npm run dev", BACKEND_DIR)
            time.sleep(2)

        elif choice == "3":
            start_service("worker", "npm run worker", BACKEND_DIR)
            time.sleep(2)

        elif choice == "4":
            start_service("frontend", "npm run dev", FRONTEND_DIR)
            time.sleep(2)

        elif choice == "5":
            stop_all_services()
            console.print("\n[bold red]All services stopped.[/bold red]")
            time.sleep(2)

        elif choice == "6":
            console.print("[bold cyan]Opening http://localhost:5173 in default browser...[/bold cyan]")
            webbrowser.open("http://localhost:5173")
            time.sleep(1)

        elif choice == "7":
            console.print("\n[bold yellow]Stopping background processes before exiting...[/bold yellow]")
            stop_all_services()
            sys.exit(0)

if __name__ == "__main__":
    main()
