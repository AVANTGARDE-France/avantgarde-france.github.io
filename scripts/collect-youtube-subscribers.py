#!/usr/bin/env python3
"""Read the public subscriber label exposed by a YouTube channel page.

No API key, account, cookie or third-party service. YouTube may round the
public subscriber label; the script preserves both its text and parsed value.
"""
import json, re, sys, urllib.request
from datetime import datetime, timezone

def collect(url):
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
    })
    with urllib.request.urlopen(req, timeout=25) as response:
        html = response.read().decode("utf-8", "replace")
    patterns = [
        r'"subscriberCountText"\s*:\s*\{\s*"simpleText"\s*:\s*"([^"]+)"',
        r'"subscriberCountText"\s*:\s*\{[^}]*"runs"\s*:\s*\[\s*\{\s*"text"\s*:\s*"([^"]+)"',
        r'"label"\s*:\s*"([0-9.,]+\s*[KMB]?\s+subscribers)"'
    ]
    label = None
    for pattern in patterns:
        match = re.search(pattern, html, re.I)
        if match:
            label = match.group(1)
            break
    if not label:
        raise RuntimeError("Compteur abonnés absent du HTML public (page modifiée, bloquée ou donnée masquée).")
    number = re.search(r'([0-9][0-9,.]*)\s*([KMB]?)', label, re.I)
    if not number:
        raise RuntimeError("Format du compteur YouTube non reconnu: " + label)
    value = float(number.group(1).replace(",", ""))
    suffix = number.group(2).upper()
    value *= {"": 1, "K": 1_000, "M": 1_000_000, "B": 1_000_000_000}[suffix]
    return {"network":"youtube","url":url,"subscribers_label":label,
            "subscribers_display_value":int(value),
            "precision":"rounded_label_from_public_page",
            "collected_at":datetime.now(timezone.utc).isoformat()}

if __name__ == "__main__":
    try:
        print(json.dumps(collect(sys.argv[1]), ensure_ascii=False, indent=2))
    except Exception as exc:
        print(json.dumps({"network":"youtube","error":str(exc)}), file=sys.stderr)
        sys.exit(1)
