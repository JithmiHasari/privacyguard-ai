import requests
from rich.console import Console
from rich.table import Table
from metrics.network_metrics import measure_ping

API_BASE = "http://localhost:3001/api"

BASELINE_CONTROLS = [
    {"url": "https://signal.org", "expected_risk": "LOW", "type": "Privacy Focused"},
    {"url": "https://duckduckgo.com", "expected_risk": "LOW", "type": "Privacy Focused"},
    {"url": "https://wikipedia.org", "expected_risk": "LOW / MEDIUM", "type": "Non-Profit"},
]

def run_baseline_risk_test(console: Console):
    console.rule("[bold cyan]Baseline Relative Risk Ranking Test[/bold cyan]")
    
    table = Table(title="Control Website Risk Level Assessment", header_style="bold magenta")
    table.add_column("Site URL", justify="left")
    table.add_column("Category", justify="center")
    table.add_column("Expected Risk", justify="center")
    table.add_column("Ping Latency", justify="right")
    table.add_column("Assigned Risk Score", justify="right")
    table.add_column("Assigned Risk Level", justify="center")
    table.add_column("Alignment Status", justify="center")
    
    results = []
    
    for control in BASELINE_CONTROLS:
        url = control["url"]
        ping = measure_ping(url)
        
        try:
            res = requests.post(f"{API_BASE}/scans", json={"url": url}, timeout=10)
            if res.status_code in (200, 201):
                sdata = res.json()
                sid = sdata.get("id") or sdata.get("scanId")
                
                # Wait for completion
                status = "PENDING"
                report_data = None
                while status not in ("COMPLETED", "FAILED"):
                    import time
                    time.sleep(2)
                    st_res = requests.get(f"{API_BASE}/scans/{sid}", timeout=5)
                    if st_res.status_code == 200:
                        status = st_res.json().get("status", status)
                        if status == "COMPLETED":
                            rep_res = requests.get(f"{API_BASE}/scans/{sid}/report", timeout=5)
                            if rep_res.status_code == 200:
                                report_data = rep_res.json()
                
                if report_data:
                    score = float(report_data.get("overallScore", 0.0))
                    risk = report_data.get("overallRisk", "UNKNOWN")
                    
                    is_aligned = risk in control["expected_risk"]
                    badge = "[bold green]ALIGNED[/bold green]" if is_aligned else "[bold yellow]DEVIATION[/bold yellow]"
                    
                    table.add_row(
                        url,
                        control["type"],
                        control["expected_risk"],
                        f"{ping} ms",
                        f"[bold green]{score}[/bold green]",
                        f"[bold yellow]{risk}[/bold yellow]",
                        badge
                    )
                    results.append({"url": url, "score": score, "risk": risk, "aligned": is_aligned})
                else:
                    table.add_row(url, control["type"], control["expected_risk"], f"{ping} ms", "N/A", "FAILED", "[bold red]FAIL[/bold red]")
            else:
                table.add_row(url, control["type"], control["expected_risk"], f"{ping} ms", "N/A", "ERR", "[bold red]FAIL[/bold red]")
        except Exception as e:
            table.add_row(url, control["type"], control["expected_risk"], f"{ping} ms", "N/A", "ERR", f"[bold red]{e}[/bold red]")
            
    console.print(table)
    return results
