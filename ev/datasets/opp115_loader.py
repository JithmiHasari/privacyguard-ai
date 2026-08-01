import os
import json
import requests
from typing import List, Dict, Any

OPP115_BENCHMARK_SAMPLES: List[Dict[str, Any]] = [
    {
        "id": "opp_001_privacy_policy",
        "domain": "acme-corp.com",
        "text": """
        Privacy Policy for Acme Corp
        Information We Collect: We collect personal information such as your name, email address, IP address, and financial details when you purchase services.
        How We Use Your Information: We use your data for marketing, analytics, and service improvement.
        Sharing Your Information: We share your information with third-party service providers, advertising networks, and payment processors.
        Data Retention: We retain your personal data for up to 3 years or as long as necessary for business purposes.
        Your Privacy Rights: You have the right to access, correct, delete your data, and opt-out of targeted marketing.
        Security: We implement SSL encryption and firewalls to protect your information.
        """,
        "ground_truth": {
            "data_collected": "disclosed",
            "purpose": "disclosed",
            "third_party_sharing": "disclosed",
            "retention": "disclosed",
            "user_rights": "disclosed",
            "security": "disclosed",
            "risks": "silent"
        }
    },
    {
        "id": "opp_002_minimal_policy",
        "domain": "minimal-tools.org",
        "text": """
        Privacy Notice
        We do not collect any personal data or use cookies.
        We do not sell, share, or transfer any information to third parties.
        Data Protection: We do not retain any user records on server logs.
        """,
        "ground_truth": {
            "data_collected": "explicitly_denied",
            "purpose": "silent",
            "third_party_sharing": "explicitly_denied",
            "retention": "explicitly_denied",
            "user_rights": "silent",
            "security": "silent",
            "risks": "silent"
        }
    },
    {
        "id": "opp_003_vague_policy",
        "domain": "broad-data.net",
        "text": """
        Terms of Privacy
        We gather information from your device as needed for various business purposes.
        Data may be shared with our affiliates and partners at our discretion from time to time.
        We keep data indefinitely for legal compliance.
        """,
        "ground_truth": {
            "data_collected": "disclosed",
            "purpose": "disclosed",
            "third_party_sharing": "disclosed",
            "retention": "disclosed",
            "user_rights": "silent",
            "security": "silent",
            "risks": "disclosed"
        }
    },
    {
        "id": "opp_004_silent_policy",
        "domain": "barebones-site.io",
        "text": """
        About Us
        Welcome to our website. Read our terms below.
        Contact us at info@example.com for questions.
        """,
        "ground_truth": {
            "data_collected": "silent",
            "purpose": "silent",
            "third_party_sharing": "silent",
            "retention": "silent",
            "user_rights": "silent",
            "security": "silent",
            "risks": "silent"
        }
    }
]

def load_opp115_samples() -> List[Dict[str, Any]]:
    """Returns curated OPP-115 benchmark sample set with ground truth annotations."""
    return OPP115_BENCHMARK_SAMPLES
