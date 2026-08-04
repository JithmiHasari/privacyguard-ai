import sys
import requests

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass

from rich.console import Console
from rich.table import Table
from datasets.opp115_loader import load_opp115_samples
from metrics.accuracy_metrics import compute_classification_metrics

API_BASE = "http://localhost:3001/api"

def classify_via_backend_api(text: str) -> dict:
    """
    Calls the REAL Node.js Backend API (POST /api/analyze-policy-text)
    to test the actual TypeScript PolicyAnalyzer service, NOT a Python helper.
    """
    try:
        res = requests.post(f"{API_BASE}/analyze-policy-text", json={"text": text}, timeout=10)
        if res.status_code == 200:
            return res.json().get("opp115StructuredData", {})
    except Exception:
        pass
    return {}

def run_opp115_accuracy_test(console: Console):
    console.rule("[bold cyan]OPP-115 Benchmark Evaluation (Real Backend PolicyAnalyzer API)[/bold cyan]")
    
    samples = load_opp115_samples()
    console.print(f"[bold yellow]Loaded {len(samples)} OPP-115 Annotated Real Policy Samples[/bold yellow]\n")
    console.print("[dim]Testing real Node.js PolicyAnalyzer via HTTP endpoint POST /api/analyze-policy-text...[/dim]\n")
    
    tp = 0
    fp = 0
    fn = 0
    
    categories = ["first_party_collection_use", "third_party_sharing_collection", "user_choice_control", "user_access_edit_deletion", "data_retention", "data_security", "international_specific_audiences", "other", "policy_change", "do_not_track"]
    category_stats = {c: {"tp": 0, "fp": 0, "fn": 0} for c in categories}
    
    table = Table(title="Backend PolicyAnalyzer Extractions vs OPP-115 Ground Truth", header_style="bold magenta")
    table.add_column("Sample ID", justify="center")
    table.add_column("Category", justify="left")
    table.add_column("Expected Ground Truth", justify="center")
    table.add_column("Backend Real Prediction", justify="center")
    table.add_column("Match Status", justify="center")
    
    for sample in samples:
        text = sample["text"]
        gt = sample["ground_truth"]
        structured_data = classify_via_backend_api(text)
        
        for cat in categories:
            expected = gt.get(cat, "silent")
            # OPP-115 tests practice presence. Preserve the backend's richer
            # explicitly_denied status as a positive prediction for this metric.
            predicted = "disclosed" if structured_data.get(cat, {}).get("status", "silent") != "silent" else "silent"
            
            is_match = expected == predicted
            match_badge = "[bold green]MATCH[/bold green]" if is_match else "[bold red]MISMATCH[/bold red]"
            
            # Presence-detection metrics: true negatives are deliberately not
            # counted as true positives, otherwise sparse categories inflate F1.
            if expected != "silent" and predicted != "silent":
                tp += 1
                category_stats[cat]["tp"] += 1
            elif expected == "silent" and predicted != "silent":
                fp += 1
                category_stats[cat]["fp"] += 1
            elif expected != "silent" and predicted == "silent":
                fn += 1
                category_stats[cat]["fn"] += 1
            
            table.add_row(
                sample["id"],
                cat,
                expected,
                predicted,
                match_badge
            )
            
    console.print(table)
    
    overall_metrics = compute_classification_metrics(tp, fp, fn)
    category_metrics = {
        category: compute_classification_metrics(values["tp"], values["fp"], values["fn"])
        for category, values in category_stats.items()
    }
    
    console.print("\n[bold white]=== REAL BACKEND POLICYANALYZER ACCURACY METRICS ===[/bold white]")
    console.print(f"  • True Positives (TP):  [cyan]{tp}[/cyan]")
    console.print(f"  • False Positives (FP): [cyan]{fp}[/cyan]")
    console.print(f"  • False Negatives (FN): [cyan]{fn}[/cyan]")
    console.print(f"  • [bold yellow]PRECISION:[/bold yellow]        [bold green]{overall_metrics['precision']}%[/bold green]")
    console.print(f"  • [bold yellow]RECALL:[/bold yellow]           [bold green]{overall_metrics['recall']}%[/bold green]")
    console.print(f"  • [bold yellow]F1-SCORE:[/bold yellow]         [bold green]{overall_metrics['f1_score']}%[/bold green]\n")
    
    return {
        "total_samples": len(samples),
        "metrics": overall_metrics,
        "category_stats": category_stats,
        "category_metrics": category_metrics,
    }
