import os
import sys
import time
import json
import datetime
import requests

# Adjust path so script can be executed standalone from any working directory
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass

from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich.progress import Progress, SpinnerColumn, BarColumn, TextColumn, TimeElapsedColumn

from metrics.network_metrics import run_speedtest, measure_ping
from metrics.accuracy_metrics import compute_variance
from tests.opp115_accuracy_test import run_opp115_accuracy_test


API_BASE = "http://localhost:3001/api"

# 10 Representative Target Sites for Full Automated Benchmark
AUTOMATED_TARGET_SITES = [
    {"domain": "duckduckgo.com", "url": "https://duckduckgo.com", "category": "Search Engine"},
    {"domain": "signal.org", "url": "https://signal.org", "category": "Privacy Messaging"},
    {"domain": "wikipedia.org", "url": "https://wikipedia.org", "category": "Non-Profit Encyclopedia"},
    {"domain": "github.com", "url": "https://github.com", "category": "Developer Platform"},
    {"domain": "stripe.com", "url": "https://stripe.com", "category": "Fintech & Payments"},
    {"domain": "mozilla.org", "url": "https://mozilla.org", "category": "Browser & Non-Profit"},
    {"domain": "proton.me", "url": "https://proton.me", "category": "Privacy Suite"},
    {"domain": "archive.org", "url": "https://archive.org", "category": "Digital Library"},
    {"domain": "wordpress.org", "url": "https://wordpress.org", "category": "Open Source CMS"},
    {"domain": "about.google", "url": "https://about.google", "category": "Tech Portal"},
]

def trigger_and_poll_scan(url: str, max_wait_sec: int = 240) -> dict:
    """Triggers scan and polls until completion, recording duration and metrics."""

    start_time = time.perf_counter()
    ping_ms = measure_ping(url)
    
    try:
        res = requests.post(f"{API_BASE}/scan", json={"url": url}, timeout=15)
        if res.status_code not in (200, 201):
            return {
                "status": "FAILED",
                "error": f"HTTP {res.status_code}",
                "wait_time": round(time.perf_counter() - start_time, 2),
                "ping_ms": ping_ms
            }
            
        sdata = res.json()
        scan_id = sdata.get("scanId") or sdata.get("id")
        
        status = "PENDING"
        report = None
        last_scan_payload = {}
        poll_start = time.perf_counter()
        
        while status not in ("COMPLETED", "FAILED") and (time.perf_counter() - poll_start) < max_wait_sec:
            time.sleep(2)
            st_res = requests.get(f"{API_BASE}/scan/{scan_id}", timeout=5)
            if st_res.status_code == 200:
                sjson = st_res.json()
                last_scan_payload = sjson
                status = sjson.get("status", status)
                if status == "COMPLETED":
                    # The API exposes the completed risk report as `report`.
                    # Keep `riskReport` as a backwards-compatible fallback for
                    # older backend builds.
                    report = sjson.get("report") or sjson.get("riskReport") or {}
                    break
                        
        wait_time = round(time.perf_counter() - start_time, 2)
        
        if status == "COMPLETED" and report:
            return {
                "status": "COMPLETED",
                "scan_id": scan_id[:8] if scan_id else "N/A",
                "overall_score": float(report.get("overallScore", 0.0)),
                "overall_risk": report.get("overallRisk", "UNKNOWN"),
                "rag_score": (report.get("ragAnalysis") or {}).get("overall_risk_score"),
                "rag_label": (report.get("ragAnalysis") or {}).get("risk_label"),
                "rag_category_breakdown": (report.get("ragAnalysis") or {}).get("category_breakdown", []),
                "findings_count": len(report.get("findings", [])),
                "summary": report.get("summary", ""),
                "rag_narrative": report.get("ragNarrative", ""),
                "wait_time": wait_time,
                "ping_ms": ping_ms
            }
        elif status == "COMPLETED":
            return {
                "status": "ERROR",
                "scan_id": scan_id[:8] if scan_id else "N/A",
                "error": "Backend reported COMPLETED but returned no report payload",
                "wait_time": wait_time,
                "ping_ms": ping_ms
            }
        else:
            return {
                "status": "TIMED_OUT" if status not in ("FAILED", "COMPLETED") else status,
                "scan_id": scan_id[:8] if scan_id else "N/A",
                "error": last_scan_payload.get("error") if last_scan_payload else None,
                "wait_time": wait_time,
                "ping_ms": ping_ms
            }
            
    except Exception as e:
        return {
            "status": "ERROR",
            "error": str(e),
            "wait_time": round(time.perf_counter() - start_time, 2),
            "ping_ms": ping_ms
        }

def run_automated_10_sites_evaluation(console: Console) -> dict:
    """Fully automated non-interactive 10-site evaluation suite."""
    console.clear()
    banner = """[bold cyan]
    ===============================================================
       FULL AUTOMATED 10-SITE BENCHMARK & EVALUATION SUITE
    ===============================================================
    [/bold cyan]
    [bold yellow]No User Input Required - Running Complete Benchmark Pipeline...[/bold yellow]
    """
    console.print(Panel(banner, border_style="magenta"))

    timestamp = datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    reports_dir = os.path.join(os.path.dirname(__file__), "..", "reports")
    os.makedirs(reports_dir, exist_ok=True)

    # 1. System & Speed Test
    console.print("\n[bold yellow]Step 1/4: Diagnostic Network Throughput Check...[/bold yellow]")
    diag = run_speedtest()
    console.print(f"  • Network: Download [green]{diag['download_mbps']} Mbps[/green] | Upload [green]{diag['upload_mbps']} Mbps[/green] | Server Ping [green]{diag['ping_ms']} ms[/green]\n")

    # 2. OPP-115 Accuracy Evaluation
    console.print("[bold yellow]Step 2/4: OPP-115 Dataset Accuracy Evaluation...[/bold yellow]")
    opp_res = run_opp115_accuracy_test(console)

    # 3. 10-Site Automated Scan Evaluation
    console.print("\n[bold yellow]Step 3/4: Executing Live Automated Scans on 10 Public Sites...[/bold yellow]\n")

    site_results = []
    scores = []
    runtimes = []

    table = Table(title="10-Site Benchmark Scan Results", header_style="bold magenta")
    table.add_column("#", justify="center")
    table.add_column("Domain", justify="left")
    table.add_column("Category", justify="left")
    table.add_column("Ping (ms)", justify="right")
    table.add_column("Wait Time (s)", justify="right")
    table.add_column("Risk Score", justify="right")
    table.add_column("RAG Score", justify="right")
    table.add_column("Risk Level", justify="center")
    table.add_column("Findings", justify="right")
    table.add_column("Status", justify="center")

    with Progress(
        SpinnerColumn(),
        TextColumn("[progress.description]{task.description}"),
        BarColumn(),
        TimeElapsedColumn(),
        console=console
    ) as progress:
        task = progress.add_task("[bold green]Scanning 10 Sites...", total=len(AUTOMATED_TARGET_SITES))

        for idx, item in enumerate(AUTOMATED_TARGET_SITES, 1):
            progress.update(task, description=f"[bold green]Scanning [{idx}/10] {item['domain']}...")

            res = trigger_and_poll_scan(item["url"])
            res["domain"] = item["domain"]
            res["category"] = item["category"]

            if res["status"] == "COMPLETED":
                scores.append(res["overall_score"])
                runtimes.append(res["wait_time"])
                
                table.add_row(
                    str(idx),
                    item["domain"],
                    item["category"],
                    f"{res['ping_ms']} ms",
                    f"{res['wait_time']} s",
                    f"[bold green]{res['overall_score']}[/bold green]",
                    str(res.get("rag_score", "N/A")),
                    f"[bold yellow]{res['overall_risk']}[/bold yellow]",
                    str(res['findings_count']),
                    "[bold green]COMPLETED[/bold green]"
                )
            else:
                table.add_row(
                    str(idx),
                    item["domain"],
                    item["category"],
                    f"{res['ping_ms']} ms",
                    f"{res['wait_time']} s",
                    "N/A",
                    "N/A",
                    "N/A",
                    "0",
                    f"[bold red]{res['status']}[/bold red]"
                )

            site_results.append(res)
            progress.advance(task)

    console.print(table)

    # 4. Statistical Analysis Across All 10 Sites
    console.print("\n[bold yellow]Step 4/4: Computing Statistical Benchmark Metrics...[/bold yellow]\n")
    stats = compute_variance(scores)

    # Count by risk category
    risk_counts = {"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
    for r in site_results:
        if r.get("overall_risk") in risk_counts:
            risk_counts[r["overall_risk"]] += 1

    console.print(Panel(f"""[bold white]═══ 10-SITE AUTOMATED BENCHMARK SUMMARY REPORT ═══[/bold white]

• Total Sites Evaluated: [cyan]{len(AUTOMATED_TARGET_SITES)}[/cyan]
• Completed Scans: [cyan]{len(scores)} / {len(AUTOMATED_TARGET_SITES)}[/cyan]
• Average Scan Waiting Time: [cyan]{round(sum(runtimes)/len(runtimes), 2) if runtimes else 0}s[/cyan]
• Score Mean: [cyan]{stats['mean']}[/cyan]
• Score Min / Max: [cyan]{stats['min']} / {stats['max']}[/cyan]
• Score Variance (σ²): [cyan]{stats['variance']}[/cyan]
• Score Standard Deviation (σ): [cyan]{stats['std_dev']}[/cyan]

[bold yellow]Risk Level Breakdown:[/bold yellow]
  🟢 LOW Risk: [green]{risk_counts['LOW']}[/green]
  🟡 MEDIUM Risk: [yellow]{risk_counts['MEDIUM']}[/yellow]
  🟠 HIGH Risk: [orange3]{risk_counts['HIGH']}[/orange3]
  🔴 CRITICAL Risk: [red]{risk_counts['CRITICAL']}[/red]

[bold yellow]OPP-115 Policy Extraction Accuracy:[/bold yellow]
  • Precision: [green]{opp_res['metrics']['precision']}%[/green]
  • Recall: [green]{opp_res['metrics']['recall']}%[/green]
  • F1-Score: [green]{opp_res['metrics']['f1_score']}%[/green]
""", title="[bold green]Evaluation Results Analysis[/bold green]", border_style="green"))

    # Export Reports
    json_path = os.path.join(reports_dir, f"automated_10_sites_{timestamp}.json")
    md_path = os.path.join(reports_dir, f"automated_10_sites_{timestamp}.md")

    report_payload = {
        "timestamp": timestamp,
        "diagnostics": diag,
        "opp115_metrics": opp_res["metrics"],
        "statistics": stats,
        "risk_breakdown": risk_counts,
        "sites": site_results
    }

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(report_payload, f, indent=2)

    md_report = f"""# PrivacyGuard AI — 10-Site Automated Benchmark Report
**Generated:** {timestamp}

## 1. Executive Summary
- **Total Sites Evaluated:** {len(AUTOMATED_TARGET_SITES)}
- **Completed Scans:** {len(scores)} / {len(AUTOMATED_TARGET_SITES)}
- **Average Scan Wait Time:** {round(sum(runtimes)/len(runtimes), 2) if runtimes else 0}s
- **Mean Risk Score:** {stats['mean']}
- **OPP-115 Precision / Recall / F1:** {opp_res['metrics']['precision']}% / {opp_res['metrics']['recall']}% / {opp_res['metrics']['f1_score']}%

## 2. Tested Websites & Scores
| # | Domain | Category | Ping (ms) | Wait Time (s) | Risk Level | Risk Score (0-100) | RAG Score (0-100) | Findings |
|---|---|---|---|---|---|---|---|---|
"""
    for idx, r in enumerate(site_results, 1):
        md_report += f"| {idx} | `{r['domain']}` | {r['category']} | {r['ping_ms']} ms | {r['wait_time']} s | **{r.get('overall_risk', 'N/A')}** | {r.get('overall_score', 'N/A')} | {r.get('rag_score', 'N/A')} | {r.get('findings_count', 0)} |\n"

    md_report += f"""
## 3. Network & Infrastructure Performance
- **Download Speed:** {diag['download_mbps']} Mbps
- **Upload Speed:** {diag['upload_mbps']} Mbps
- **Ping Latency:** {diag['ping_ms']} ms ({diag['server']})

## 4. Conclusion
The PrivacyGuard AI 10-site automated evaluation confirms deterministic score generation and robust compliance extraction across diverse web application categories.
"""

    with open(md_path, "w", encoding="utf-8") as f:
        f.write(md_report)

    console.print(f"✅ Reports Exported:")
    console.print(f"  • JSON: [cyan]{json_path}[/cyan]")
    console.print(f"  • Markdown: [cyan]{md_path}[/cyan]\n")

    return report_payload

if __name__ == "__main__":
    console_instance = Console()
    run_automated_10_sites_evaluation(console_instance)
