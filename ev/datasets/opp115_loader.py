"""Loader for the locally installed OPP-115 privacy-policy corpus.

Ground truth is derived from the corpus' consolidated (threshold-0.5) human
annotations.  OPP-115 labels the presence of data practices, not the exact
disclosed/explicitly_denied/silent status used by PrivacyGuard; this loader
therefore uses ``disclosed`` for an annotated practice and ``silent`` otherwise.
"""

import csv
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Dict, List


DATASET_ROOT = Path(__file__).parent / "opp115_real" / "OPP-115"
ANNOTATIONS_DIR = DATASET_ROOT / "consolidation" / "threshold-0.5-overlap-similarity"
POLICIES_DIR = DATASET_ROOT / "original_policies"

# OPP-115 does not have a label equivalent to PrivacyGuard's ``risks`` field.
OPP115_CATEGORY_MAP = {
    "first_party_collection_use": {"First Party Collection/Use"},
    "third_party_sharing_collection": {"Third Party Sharing/Collection"},
    "user_choice_control": {"User Choice/Control"},
    "user_access_edit_deletion": {"User Access, Edit and Deletion"},
    "data_retention": {"Data Retention"},
    "data_security": {"Data Security"},
    "international_specific_audiences": {"International and Specific Audiences"},
    "other": {"Other"},
    "policy_change": {"Policy Change"},
    "do_not_track": {"Do Not Track"},
}


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: List[str] = []
        self._ignored_depth = 0

    def handle_starttag(self, tag: str, attrs: List[tuple[str, str | None]]) -> None:
        if tag.lower() in {"script", "style", "noscript", "template", "svg"}:
            self._ignored_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style", "noscript", "template", "svg"} and self._ignored_depth:
            self._ignored_depth -= 1

    def handle_data(self, data: str) -> None:
        if not self._ignored_depth:
            self.parts.append(data)


def _html_to_text(path: Path) -> str:
    parser = _TextExtractor()
    parser.feed(path.read_text(encoding="utf-8", errors="ignore"))
    return re.sub(r"\s+", " ", " ".join(parser.parts)).strip()


def _policy_id(path: Path) -> str:
    return path.name.split("_", 1)[0]


def load_opp115_samples(limit: int | None = None) -> List[Dict[str, Any]]:
    """Load real OPP-115 policies with consolidated human-label ground truth."""
    if not ANNOTATIONS_DIR.is_dir() or not POLICIES_DIR.is_dir():
        raise FileNotFoundError(
            "OPP-115 is not installed. Expected corpus at "
            f"{DATASET_ROOT}. Download/extract the official corpus before running this test."
        )

    policies_by_id = {_policy_id(path): path for path in POLICIES_DIR.glob("*.html")}
    samples: List[Dict[str, Any]] = []

    for annotation_path in sorted(ANNOTATIONS_DIR.glob("*.csv")):
        policy_path = policies_by_id.get(_policy_id(annotation_path))
        if policy_path is None:
            continue

        labels = set()
        with annotation_path.open(encoding="utf-8", newline="") as handle:
            for row in csv.reader(handle):
                if len(row) > 5:
                    labels.add(row[5])

        ground_truth = {
            category: "disclosed" if labels.intersection(opp115_labels) else "silent"
            for category, opp115_labels in OPP115_CATEGORY_MAP.items()
        }
        samples.append({
            "id": annotation_path.stem,
            "domain": policy_path.stem.split("_", 1)[-1],
            "text": _html_to_text(policy_path),
            "ground_truth": ground_truth,
        })

        if limit is not None and len(samples) >= limit:
            break

    return samples
