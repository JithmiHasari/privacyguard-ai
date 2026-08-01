import sys
import os

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass

from rich.console import Console
from rich.panel import Panel
from rich.prompt import Prompt, IntPrompt
from rich.table import Table

from metrics.network_metrics import run_speedtest, measure_ping
from tests.determinism_test import run_determinism_test
from tests.opp115_accuracy_test import run_opp115_accuracy_test
from tests.baseline_risk_test import run_baseline_risk_test
from tests.full_automated_10_sites import run_automated_10_sites_evaluation

console = Console(force_terminal=True)

def print_header():
    console.clear()
    banner = """[bold cyan]
    ===============================================================
               PRIVACYGUARD AI - EVALUATION SUITE
    ===============================================================
    [/bold cyan]
    [bold yellow]Automated Accuracy, Determinism & Performance Evaluation Suite[/bold yellow]
    """
    console.print(Panel(banner, border_style="cyan", title="[bold white]PrivacyGuard AI - Ev Module[/bold white]"))

def main_menu():
    # Non-interactive CLI flag check (e.g. `python main.py --auto`)
    if len(sys.argv) > 1 and sys.argv[1] in ("--auto", "-a", "--all", "--run"):
        run_automated_10_sites_evaluation(console)
        sys.exit(0)

    while True:
        print_header()
        
        console.print("[bold white]Select an evaluation option from the menu below:[/bold white]\n")
        console.print("  [bold green][1][/bold green] Live Scan Determinism & Repeatability Test (Score Variance & Waiting Time)")
        console.print("  [bold green][2][/bold green] OPP-115 Benchmark Dataset Accuracy Evaluation (Precision, Recall, F1-Score)")
        console.print("  [bold green][3][/bold green] Baseline Relative Risk Ranking Test (Control Sites Comparison)")
        console.print("  [bold green][4][/bold green] Run FULL AUTOMATED 10-SITE Evaluation Suite (No Prompts, Exports Reports)")
        console.print("  [bold green][5][/bold green] Run System & Network Diagnostics (Ping, Latency, Bandwidth Speed)")
        console.print("  [bold red][6][/bold red] Exit Evaluation Suite\n")
        
        choice = Prompt.ask("[bold yellow]Enter selection[/bold yellow]", choices=["1", "2", "3", "4", "5", "6"], default="4")
        
        if choice == "1":
            target_url = Prompt.ask("[bold cyan]Enter Target Website URL[/bold cyan]", default="https://duckduckgo.com")
            num_runs = IntPrompt.ask("[bold cyan]Enter Number of Scan Iterations[/bold cyan]", default=3)
            run_determinism_test(console, target_url=target_url, num_runs=num_runs)
            Prompt.ask("\nPress [bold green]Enter[/bold green] to return to main menu...")
            
        elif choice == "2":
            run_opp115_accuracy_test(console)
            Prompt.ask("\nPress [bold green]Enter[/bold green] to return to main menu...")
            
        elif choice == "3":
            run_baseline_risk_test(console)
            Prompt.ask("\nPress [bold green]Enter[/bold green] to return to main menu...")
            
        elif choice == "4":
            run_automated_10_sites_evaluation(console)
            Prompt.ask("\nPress [bold green]Enter[/bold green] to return to main menu...")
            
        elif choice == "5":
            console.rule("[bold cyan]Network & Speed Diagnostics[/bold cyan]")
            console.print("[bold yellow]Measuring Internet Connection Throughput & Ping Latency...[/bold yellow]\n")
            diag = run_speedtest()
            
            table = Table(title="Network Performance Diagnostics", header_style="bold magenta")
            table.add_column("Metric", justify="left")
            table.add_column("Value", justify="right")
            
            table.add_row("Download Speed", f"[bold green]{diag['download_mbps']} Mbps[/bold green]")
            table.add_row("Upload Speed", f"[bold green]{diag['upload_mbps']} Mbps[/bold green]")
            table.add_row("Ping Latency", f"[bold green]{diag['ping_ms']} ms[/bold green]")
            table.add_row("Server", diag['server'])
            table.add_row("Status", f"[bold yellow]{diag['status'].upper()}[/bold yellow]")
            
            console.print(table)
            Prompt.ask("\nPress [bold green]Enter[/bold green] to return to main menu...")
            
        elif choice == "6":
            console.print("\n[bold cyan]Exiting Evaluation Suite. Goodbye![/bold cyan]")
            sys.exit(0)

if __name__ == "__main__":
    main_menu()
