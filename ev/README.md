# PrivacyGuard AI — Testing & Evaluation Suite (`ev`)

Comprehensive evaluation, benchmarking, and performance diagnostic suite for PrivacyGuard AI.

This module provides interactive CLI controls, progress visualization, statistical variance analysis, network metrics tracking, and OPP-115 benchmark accuracy tests.

---

## 📐 Evaluation Architecture & Methodology

```
                   ┌───────────────────────────────────────────┐
                   │    PRIVACYGUARD AI EVALUATION SUITE       │
                   └─────────────────────┬─────────────────────┘
                                         │
         ┌───────────────────────────────┼───────────────────────────────┐
         ▼                               ▼                               ▼
┌─────────────────┐             ┌─────────────────┐             ┌─────────────────┐
│ DETERMINISM &   │             │ OPP-115 DATASET │             │ BASELINE RISK   │
│ REPEATABILITY   │             │ ACCURACY TEST   │             │ CONTROL TEST    │
└────────┬────────┘             └────────┬────────┘             └────────┬────────┘
         │                               │                               │
         ▼                               ▼                               ▼
   Variance σ²                     Precision/Recall               Relative Ranking
   Score σ = 0.0                      F1-Score %                   Low vs High Risk
   Wait Time (s)                    Category Matrix                 Alignment Badge
   Ping Latency (ms)
```

---

## ⚡ Key Features

1. **Live Scan Determinism & Repeatability Test**:
   - Executes $N$ repeated scans against target websites.
   - Measures exact scan wall-clock waiting time per run.
   - Measures ping latency (ms) to target host before each scan.
   - Calculates **Score Mean**, **Variance ($\sigma^2$)**, and **Standard Deviation ($\sigma$)**.
   - Validates $100\%$ determinism ($\sigma = 0.0$).

2. **OPP-115 Dataset Accuracy Evaluation**:
   - Tests `PolicyAnalyzer` section extractions against ground-truth annotations from Carnegie Mellon University's OPP-115 privacy policy corpus.
   - Measures **Precision**, **Recall**, and **F1-Score**.

3. **Baseline Relative Risk Ranking Test**:
   - Verifies score distributions against low-risk control sites (Signal, DuckDuckGo) vs high-risk commercial tracking sites.

4. **Network & Performance Diagnostics**:
   - Measures real-time internet connection download & upload speeds (Mbps) and target server response ping (ms).

5. **Report Exporter**:
   - Automatically exports formatted evaluation summaries to JSON and Markdown reports in `ev/reports/`.

---

## 🚀 Installation & Setup

Ensure Python 3.10+ is installed on your machine.

```bash
# Navigate to the ev directory
cd ev

# Install required dependencies
pip install -r requirements.txt
```

---

## 💻 Running the Evaluation Console

Start the interactive CLI menu:

```bash
python main.py
```

### Main Menu Options

```text
Select an evaluation option from the menu below:

  [1] Live Scan Determinism & Repeatability Test (Score Variance & Waiting Time)
  [2] OPP-115 Benchmark Dataset Accuracy Evaluation (Precision, Recall, F1-Score)
  [3] Baseline Relative Risk Ranking Test (Control Sites Comparison)
  [4] Run FULL Evaluation Suite & Export Benchmark Reports
  [5] Run System & Network Diagnostics (Ping, Latency, Bandwidth Speed)
  [6] Exit Evaluation Suite
```

---

## 📊 Sample Output Screens

### Determinism Test Output
```text
Determinism Test Results for https://duckduckgo.com
┌───────┬──────────┬───────────┬───────────┬────────────┬──────────────────┐
│ Run # │ Scan ID  │ Ping (ms) │ Wait Time │ Risk Level │ Risk Score (0-100)│
├───────┼──────────┼───────────┼───────────┼────────────┼──────────────────┤
│   1   │ a1b2c3d4 │   12.4 ms │    4.12 s │    LOW     │       18.5       │
│   2   │ e5f6g7h8 │   11.8 ms │    3.98 s │    LOW     │       18.5       │
│   3   │ i9j0k1l2 │   12.1 ms │    4.05 s │    LOW     │       18.5       │
└───────┴──────────┴───────────┴───────────┴────────────┴──────────────────┘

═══ STATISTICAL DETERMINISM SUMMARY ═══
  • Total Scans Executed: 3
  • Average Scan Waiting Time: 4.05s
  • Mean Score: 18.5
  • Variance (σ²): 0.0
  • Standard Deviation (σ): 0.0
  • Result Status: PASS (100% Deterministic)
```

---

## 📁 Directory Layout

```
ev/
├── main.py                     # Rich interactive console app
├── requirements.txt            # Python dependencies (rich, requests, numpy, speedtest-cli)
├── README.md                   # Evaluation suite documentation
├── datasets/
│   └── opp115_loader.py        # OPP-115 ground-truth loader
├── metrics/
│   ├── network_metrics.py      # Ping, latency, bandwidth, & scan wait time metrics
│   └── accuracy_metrics.py     # Variance, std dev, precision, recall, F1 calculation
├── tests/
│   ├── determinism_test.py     # Repeatability & variance test runner
│   ├── opp115_accuracy_test.py # OPP-115 precision/recall/F1 test runner
│   ├── baseline_risk_test.py   # Control site relative risk test runner
│   └── full_evaluation_suite.py# Orchestrator & JSON/Markdown report exporter
└── reports/                    # Generated evaluation benchmark reports
```
