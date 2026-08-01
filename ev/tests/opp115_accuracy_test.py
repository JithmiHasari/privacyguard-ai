import sys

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

def classify_policy_section_rules(text: str, category: str) -> str:
    norm = text.lower()
    
    keywords = {
        "data_collected": ["collect", "gather", "information we collect", "personal data", "email", "ip address"],
        "purpose": ["use your information", "purpose", "marketing", "analytics", "service improvement"],
        "third_party_sharing": ["share", "disclose", "third-party", "partners", "vendors", "sell"],
        "retention": ["retain", "keep", "store", "years", "months", "duration"],
        "user_rights": ["rights", "access", "delete", "correct", "opt-out", "gdpr", "ccpa"],
        "security": ["security", "protect", "ssl", "encryption", "firewall", "safeguard"],
        "risks": ["risk", "at your own risk", "indefinitely", "broad consent"]
    }
    
    denials = {
        "data_collected": ["do not collect", "never collect"],
        "third_party_sharing": ["do not share", "do not sell", "never sell"],
        "retention": ["do not retain", "immediately deleted"]
    }
    
    for d in denials.get(category, []):
        if d in norm:
            return "explicitly_denied"
            
    for kw in keywords.get(category, []):
        if kw in norm:
            return "disclosed"
            
    return "silent"

def run_opp115_accuracy_test(console: Console):
    console.rule("[bold cyan]OPP-115 Dataset Accuracy Evaluation (Precision, Recall, F1)[/bold cyan]")
    
    samples = load_opp115_samples()
    console.print(f"[bold yellow]Loaded {len(samples)} OPP-115 Annotated Samples[/bold yellow]\n")
    
    tp = 0
    fp = 0
    fn = 0
    
    categories = ["data_collected", "purpose", "third_party_sharing", "retention", "user_rights", "security", "risks"]
    category_stats = {c: {"tp": 0, "fp": 0, "fn": 0} for c in categories}
    
    table = Table(title="OPP-115 Sample Category Extractions", header_style="bold magenta")
    table.add_column("Sample ID", justify="center")
    table.add_column("Category", justify="left")
    table.add_column("Expected Ground Truth", justify="center")
    table.add_column("Predicted Class", justify="center")
    table.add_column("Match Status", justify="center")
    
    for sample in samples:
        text = sample["text"]
        gt = sample["ground_truth"]
        
        for cat in categories:
            expected = gt.get(cat, "silent")
            predicted = classify_policy_section_rules(text, cat)
            
            is_match = expected == predicted
            match_badge = "[bold green]MATCH[/bold green]" if is_match else "[bold red]MISMATCH[/bold red]"
            
            if predicted != "silent" and is_match:
                tp += 1
                category_stats[cat]["tp"] += 1
            elif predicted != "silent" and not is_match:
                fp += 1
                category_stats[cat]["fp"] += 1
            elif predicted == "silent" and expected != "silent":
                fn += 1
                category_stats[cat]["fn"] += 1
            elif predicted == "silent" and expected == "silent":
                tp += 1
                category_stats[cat]["tp"] += 1
            
            table.add_row(
                sample["id"],
                cat,
                expected,
                predicted,
                match_badge
            )
            
    console.print(table)
    
    overall_metrics = compute_classification_metrics(tp, fp, fn)
    
    console.print("\n[bold white]=== OPP-115 CLASSIFICATION BENCHMARK ACCURACY METRICS ===[/bold white]")
    console.print(f"  • True Positives (TP):  [cyan]{tp}[/cyan]")
    console.print(f"  • False Positives (FP): [cyan]{fp}[/cyan]")
    console.print(f"  • False Negatives (FN): [cyan]{fn}[/cyan]")
    console.print(f"  • [bold yellow]PRECISION:[/bold yellow]        [bold green]{overall_metrics['precision']}%[/bold green]")
    console.print(f"  • [bold yellow]RECALL:[/bold yellow]           [bold green]{overall_metrics['recall']}%[/bold green]")
    console.print(f"  • [bold yellow]F1-SCORE:[/bold yellow]         [bold green]{overall_metrics['f1_score']}%[/bold green]\n")
    
    return {
        "total_samples": len(samples),
        "metrics": overall_metrics,
        "category_stats": category_stats
    }
