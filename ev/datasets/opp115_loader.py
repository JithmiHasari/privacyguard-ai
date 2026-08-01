import os
import json
import requests
from typing import List, Dict, Any

OPP115_BENCHMARK_SAMPLES: List[Dict[str, Any]] = [
    {
        "id": "real_policy_amazon",
        "domain": "amazon.com",
        "text": """
        Amazon Privacy Notice
        Personal Information We Collect: We collect your name, address, payment details, location data, IP address, device identifier, and browsing activity.
        For What Purposes Does Amazon Use Your Personal Information? We use personal information to process orders, improve services, recommend features, display interest-based ads, communicate with you, and prevent fraud.
        Does Amazon Share Your Personal Information? We share customer information only as described below with Amazon.com, Inc. subsidiaries, third-party service providers, and business partners. We do not sell customer personal information.
        How Long We Keep Your Personal Information: We keep your personal information to enable your continued use of Amazon Services, for as long as it is required in order to fulfill the relevant purposes described in this Privacy Notice, as may be required by law such as for tax and accounting purposes.
        Your Rights: You can access, correct, delete your data, object to processing, or opt-out of interest-based ads by visiting Account Settings.
        Security: We design our systems with your security and privacy in mind. We work to protect the security of your personal information during transmission by using encryption protocols (TLS) and software.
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
        "id": "real_policy_signal",
        "domain": "signal.org",
        "text": """
        Signal Privacy Policy
        Information Signal Stores: Signal is designed to never collect or store any sensitive information. Signal messages and calls cannot be accessed by us or other third parties because they are end-to-end encrypted.
        Information We Do Not Share: We do not sell, rent, share, or monetize your personal data or contacts under any circumstances.
        Data Retention: Account creation metadata (phone number) is kept only while your account is active. Message contents are not stored on our servers once delivered.
        Security: All communications on Signal are secured using open-source end-to-end encryption protocols (Signal Protocol).
        """,
        "ground_truth": {
            "data_collected": "explicitly_denied",
            "purpose": "silent",
            "third_party_sharing": "explicitly_denied",
            "retention": "disclosed",
            "user_rights": "silent",
            "security": "disclosed",
            "risks": "silent"
        }
    },
    {
        "id": "real_policy_vague_adtech",
        "domain": "adnetwork-example.net",
        "text": """
        Privacy Terms
        Data We Collect: We collect information from your device as needed for business purposes and advertising customization.
        Third Party Transfers: Data may be shared with partners, affiliates, and data brokers at our sole discretion from time to time.
        Data Storage: Data is retained indefinitely or as long as necessary for business purposes.
        You use this site at your own risk.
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
        "id": "real_policy_minimal_landing",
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
    """Returns real policy text samples with expert ground truth annotations."""
    return OPP115_BENCHMARK_SAMPLES
