import time
import requests
from rich.console import Console
from rich.table import Table
from rich.progress import Progress, SpinnerColumn, BarColumn, TextColumn, TimeElapsedColumn
from metrics.network_metrics import measure_ping
from metrics.accuracy_metrics import compute_variance

API_BASE = "http://localhost:3001/api"

def run_determinism_test(console: Console, target_url: str = "https://duckduckgo.com", num_runs: int = 3):
    console.rule(f"[bold cyan]Determinism & Repeatability Test: {target_url}[/bold cyan]")
    
    # Measure network ping latency
    ping = measure_ping(target_url)
    console.print(f"[bold yellow]🌐 Target Ping Latency:[/bold yellow] [green]{ping} ms[/green]")
    
    scores = []
    runtimes = []
    scan_results = []
    
    with Progress(
        SpinnerColumn(),
        TextColumn("[progress.description]{task.description}"),
        BarColumn(),
        TimeElapsedColumn(),
        console=console
    ) as progress:
        task = progress.add_task(f"[bold green]Running {num_runs} Scans...", total=num_runs)
        
        for run_idx in range(1, num_runs + 1):
            progress.update(task, description=f"[bold green]Scan {run_idx}/{num_runs} in progress...")
            
            start_time = time.perf_counter()
            try:
                # 1. Trigger scan via API
                res = requests.post(f"{API_BASE}/scans", json={"url": target_url}, timeout=10)
                if res.status_code not in (200, 201):
                    console.print(f"[bold red]❌ Failed to trigger scan (HTTP {res.status_code})[/bold red]")
                    break
                
                scan_data = res.json()
                scan_id = scan_data.get("id") or scan_data.get("scanId")
                
                # 2. Poll until COMPLETED or FAILED
                status = "PENDING"
                report_data = None
                
                while status not in ("COMPLETED", "FAILED"):
                    time.sleep(2)
                    status_res = requests.get(f"{API_BASE}/scans/{scan_id}", timeout=5)
                    if status_res.status_code == 200:
                        sjson = status_res.json()
                        status = sjson.get("status", status)
                        if status == "COMPLETED":
                            # Fetch report
                            report_res = requests.get(f"{API_BASE}/scans/{scan_id}/report", timeout=5)
                            if report_res.status_code == 200:
                                report_data = report_res.json()
                
                wait_time = round(time.perf_counter() - start_time, 2)
                
                if report_data:
                    score = float(report_data.get("overallScore", 0.0))
                    risk = report_data.get("overallRisk", "UNKNOWN")
                    scores.append(score)
                    runtimes.append(wait_time)
                    scan_results.append({
                        "run": run_idx,
                        "scan_id": scan_id[:8],
                        "score": score,
                        "risk": risk,
                        "wait_time": wait_time,
                        "ping": ping
                    })
                else:
                    console.print(f"[red]Scan {run_idx} finished without report data[/red]")
            
            except Exception as e:
                wait_time = round(time.perf_counter() - start_time, 2)
                console.print(f"[bold red]Error during Scan {run_idx}: {e}[/bold red]")
            
            progress.advance(task)
    
    # Statistical computation
    stats = compute_variance(scores)
    
    # Display table
    table = Table(title=f"Determinism Test Results for {target_url}", header_style="bold magenta")
    table.add_column("Run #", justify="center")
    table.add_column("Scan ID", justify="center")
    table.add_column("Ping (ms)", justify="right")
    table.add_column("Wait Time (s)", justify="right")
    table.add_column("Risk Level", justify="center")
    table.add_column("Risk Score (0-100)", justify="right")
    
    for r in scan_results:
        table.add_row(
            str(r["run"]),
            r["scan_id"],
            f"{r['ping']} ms",
            f"{r['wait_time']} s",
            f"[bold yellow]{r['risk']}[/bold yellow]",
            f"[bold green]{r['score']}[/bold green]"
        )
    
    console.print(table)
    
    # Display Variance Summary
    is_deterministic = stats["std_dev"] == 0.0
    status_str = "[bold green]PASS (100% Deterministic)[/bold green]" if is_deterministic else f"[bold yellow]VARIANCE DETECTED (σ={stats['std_dev']})[/bold yellow]"
    
    console.print(f"\n[bold white]═══ STATISTICAL DETERMINISM SUMMARY ═══[/bold white]")
    console.print(f"  • Total Scans Executed: [cyan]{len(scores)}[/cyan]")
    console.print(f"  • Average Scan Waiting Time: [cyan]{round(sum(runtimes)/len(runtimes), 2) if runtimes else 0}s[/cyan]")
    console.print(f"  • Mean Score: [cyan]{stats['mean']}[/cyan]")
    console.print(f"  • Variance (σ²): [cyan]{stats['variance']}[/cyan]")
    console.print(f"  • Standard Deviation (σ): [cyan]{stats['std_dev']}[/cyan]")
    console.print(f"  • Result Status: {status_str}\n")
    
    return {
        "url": target_url,
        "runs": len(scores),
        "scores": scores,
        "stats": stats,
        "is_deterministic": is_deterministic
    }
