import numpy as np
from typing import List, Dict, Any

def compute_variance(scores: List[float]) -> Dict[str, float]:
    """Computes statistical variance and standard deviation of score list."""
    if not scores:
        return {"mean": 0.0, "variance": 0.0, "std_dev": 0.0, "min": 0.0, "max": 0.0}
    
    arr = np.array(scores)
    return {
        "mean": float(round(np.mean(arr), 2)),
        "variance": float(round(np.var(arr), 4)),
        "std_dev": float(round(np.std(arr), 4)),
        "min": float(round(np.min(arr), 2)),
        "max": float(round(np.max(arr), 2))
    }

def compute_classification_metrics(true_positives: int, false_positives: int, false_negatives: int) -> Dict[str, float]:
    """Computes Precision, Recall, and F1-Score for policy section classification."""
    precision = true_positives / (true_positives + false_positives) if (true_positives + false_positives) > 0 else 0.0
    recall = true_positives / (true_positives + false_negatives) if (true_positives + false_negatives) > 0 else 0.0
    f1 = (2 * precision * recall) / (precision + recall) if (precision + recall) > 0 else 0.0
    
    return {
        "precision": round(precision * 100.0, 2),
        "recall": round(recall * 100.0, 2),
        "f1_score": round(f1 * 100.0, 2)
    }
