import time
import requests
from rich.console import Console
from rich.table import Table
from metrics.network_metrics import measure_ping

API_BASE = "http://localhost:3001/api"

BASELINE_CONTROLS = [
    {"url": "https://signal.org", "expected_risk": ("LOW",), "type": "Privacy Focused", "group": "low"},
    {"url": "https://duckduckgo.com", "expected_risk": ("LOW", "MEDIUM"), "type": "Privacy Focused", "group": "low"},
    {"url": "https://wikipedia.org", "expected_risk": ("LOW", "MEDIUM"), "type": "Non-Profit", "group": "low"},
    {"url": "https://www.facebook.com", "expected_risk": ("HIGH", "CRITICAL"), "type": "Social Tracking", "group": "high"},
    {"url": "https://www.tiktok.com", "expected_risk": ("HIGH", "CRITICAL"), "type": "Social Tracking", "group": "high"},
    {"url": "https://www.temu.com", "expected_risk": ("HIGH", "CRITICAL"), "type": "Commercial Tracking", "group": "high"},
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
            res = requests.post(f"{API_BASE}/scan", json={"url": url}, timeout=10)
            if res.status_code in (200, 201):
                sdata = res.json()
                sid = sdata.get("scanId") or sdata.get("id")
                
                status = "PENDING"
                report_data = None
                deadline = time.perf_counter() + 240
                last_payload = {}
                while status not in ("COMPLETED", "FAILED") and time.perf_counter() < deadline:
                    time.sleep(2)
                    st_res = requests.get(f"{API_BASE}/scan/{sid}", timeout=5)
                    if st_res.status_code == 200:
                        sjson = st_res.json()
                        last_payload = sjson
                        status = sjson.get("status", status)
                        if status == "COMPLETED":
                            report_data = sjson.get("report") or sjson.get("riskReport")

                
                if report_data:
                    score = float(report_data.get("overallScore", 0.0))
                    risk = report_data.get("overallRisk", "UNKNOWN")
                    
                    is_aligned = risk in control["expected_risk"]
                    badge = "[bold green]ALIGNED[/bold green]" if is_aligned else "[bold yellow]DEVIATION[/bold yellow]"
                    
                    table.add_row(
                        url,
                        control["type"],
                        "/".join(control["expected_risk"]),
                        f"{ping} ms",
                        f"[bold green]{score}[/bold green]",
                        f"[bold yellow]{risk}[/bold yellow]",
                        badge
                    )
                    results.append({"url": url, "score": score, "risk": risk, "aligned": is_aligned, "group": control["group"]})
                else:
                    table.add_row(url, control["type"], "/".join(control["expected_risk"]), f"{ping} ms", "N/A", status, "[bold red]FAIL[/bold red]")
            else:
                table.add_row(url, control["type"], "/".join(control["expected_risk"]), f"{ping} ms", "N/A", "ERR", "[bold red]FAIL[/bold red]")
        except Exception as e:
            table.add_row(url, control["type"], "/".join(control["expected_risk"]), f"{ping} ms", "N/A", "ERR", f"[bold red]{e}[/bold red]")
            
    console.print(table)
    low_scores = [r["score"] for r in results if r.get("group") == "low"]
    high_scores = [r["score"] for r in results if r.get("group") == "high"]
    if low_scores and high_scores:
        low_mean = sum(low_scores) / len(low_scores)
        high_mean = sum(high_scores) / len(high_scores)
        relative_pass = high_mean > low_mean
        console.print(
            f"Relative ranking: low mean={low_mean:.1f}, high mean={high_mean:.1f} — "
            f"{'PASS' if relative_pass else 'FAIL'}"
        )
    else:
        relative_pass = False
    return results
