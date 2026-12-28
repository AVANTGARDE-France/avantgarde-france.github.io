#!/usr/bin/env python3
"""Collecte des audiences publiques et écriture sûre dans Supabase."""
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from pathlib import Path
from datetime import datetime, timezone

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
BATCH_SIZE = int(os.getenv("AUDIENCE_BATCH_SIZE", "100"))
FB_SCRIPT = os.getenv("FB_SCRIPT", "/tmp/facebook-pages-scraper/playwright_scraper.py")
TT_SCRIPT = os.getenv("TT_SCRIPT", "/tmp/tiktok-profile-scraper/playwright_scraper.py")
FB_PYTHON = os.getenv("FB_PYTHON", sys.executable)
TT_PYTHON = os.getenv("TT_PYTHON", sys.executable)
SOCIALFETCH = os.getenv("SOCIALFETCH", "/tmp/socialfetch/socialfetch")
X_ACTIONS_SCRIPT = os.getenv("X_ACTIONS_SCRIPT", "/tmp/xactions-runtime/collect-x-audience.mjs")
YOUTUBE_SCRIPT = os.getenv("YOUTUBE_SCRIPT", str(Path(__file__).with_name("collect-youtube-subscribers.py")))

def http_json(url, method="GET", body=None, timeout=30):
    data = None if body is None else json.dumps(body).encode()
    headers = {"apikey": SERVICE_KEY, "Authorization": "Bearer " + SERVICE_KEY,
               "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as response:
        raw = response.read().decode("utf-8")
        return json.loads(raw) if raw else None

def count_profiles():
    url = SUPABASE_URL + "/rest/v1/profiles?select=id&limit=1"
    req = urllib.request.Request(url, headers={
        "apikey": SERVICE_KEY,
        "Authorization": "Bearer " + SERVICE_KEY,
        "Prefer": "count=exact",
    })
    with urllib.request.urlopen(req, timeout=30) as response:
        content_range = response.headers.get("Content-Range", "")
    match = re.search(r"/(\d+)$", content_range)
    if not match:
        raise RuntimeError("Impossible de déterminer le nombre de profils Supabase.")
    return int(match.group(1))

def parse_number(value):
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return round(value) if value >= 0 else None
    s = str(value).strip().replace("\u202f", "").replace("\xa0", "").replace(" ", "")
    s = s.replace(",", ".")
    m = re.fullmatch(r"(\d+(?:\.\d+)?)([kKmMbB])?", s)
    if not m:
        return None
    n = float(m.group(1))
    n *= {"k": 1_000, "m": 1_000_000, "b": 1_000_000_000}.get((m.group(2) or "").lower(), 1)
    return round(n)

def run_json(args, timeout=90):
    p = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
    if p.returncode:
        raise RuntimeError((p.stderr or p.stdout or f"exit {p.returncode}")[-600:])
    return json.loads(p.stdout)

def collect_facebook(url, profile_id):
    out = f"/tmp/fb-{profile_id}.json"
    proc = subprocess.run([FB_PYTHON, FB_SCRIPT, "--url", url, "--out", out,
                           "--max-results", "1", "--delay-between-pages", "0"],
                          capture_output=True, text=True, timeout=180)
    if proc.returncode:
        raise RuntimeError((proc.stderr or proc.stdout or f"exit {proc.returncode}")[-600:])
    rows = json.loads(Path(out).read_text())
    if isinstance(rows, dict):
        rows = [rows]
    for row in rows:
        if row.get("category") in (None, "page", "profile"):
            n = parse_number(row.get("followers"))
            if n is not None:
                return n
    raise RuntimeError("aucun compteur followers exploitable dans le résultat Facebook")

def collect_tiktok(url, profile_id):
    prefix = f"/tmp/tt-{profile_id}"
    proc = subprocess.run([TT_PYTHON, TT_SCRIPT, "--url", url, "--out", prefix,
                           "--format", "json", "--concurrency", "1"],
                          capture_output=True, text=True, timeout=120)
    if proc.returncode:
        raise RuntimeError((proc.stderr or proc.stdout or f"exit {proc.returncode}")[-600:])
    out = Path(prefix + ".json")
    if not out.exists():
        raise RuntimeError("fichier JSON TikTok absent")
    rows = json.loads(out.read_text())
    if isinstance(rows, dict):
        rows = [rows]
    for row in rows:
        n = parse_number(row.get("follower_count"))
        if n is not None:
            return n
    raise RuntimeError("aucun compteur follower_count exploitable dans le résultat TikTok")

def collect_xactions(url):
    handle = username_from_url(url)
    if not handle:
        raise RuntimeError("URL X non reconnue")
    proc = subprocess.run(["node", X_ACTIONS_SCRIPT, handle],
                          capture_output=True, text=True, timeout=90)
    if proc.returncode:
        raise RuntimeError((proc.stderr or proc.stdout or f"exit {proc.returncode}")[-600:])
    try:
        result = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError("réponse JSON XActions invalide") from exc
    if str(result.get("username", "")).lower() != handle.lower():
        raise RuntimeError("XActions a retourné un autre profil")
    followers = parse_number(result.get("followersCount"))
    if followers is None:
        raise RuntimeError("followersCount absent ou invalide dans XActions")
    return followers

def username_from_url(url):
    if not url:
        return None
    match = re.search(r"(?:x\.com|twitter\.com)/@?([^/?#]+)", str(url).strip().rstrip("/"), re.I)
    return match.group(1) if match else None

def collect_youtube(url):
    # yt-dlp expose directement channel_follower_count sur les pages de chaîne.
    proc = subprocess.run(
        [sys.executable, "-m", "yt_dlp", "--dump-single-json", "--skip-download",
         "--no-warnings", "--playlist-items", "1", url],
        capture_output=True, text=True, timeout=120
    )
    if proc.returncode == 0:
        try:
            data = json.loads(proc.stdout)
            candidates = [data] + (data.get("entries") or [])
            for item in candidates:
                if not isinstance(item, dict):
                    continue
                for key in ("channel_follower_count", "subscriber_count", "followers"):
                    n = parse_number(item.get(key))
                    if n is not None:
                        return n
        except (json.JSONDecodeError, TypeError):
            pass

    # Repli sur le collecteur HTML public déjà présent dans le dépôt.
    result = run_json([sys.executable, YOUTUBE_SCRIPT, url], timeout=60)
    if result.get("error"):
        raise RuntimeError(str(result["error"]))
    n = parse_number(result.get("subscribers_display_value"))
    if n is not None:
        return n
    raise RuntimeError("compteur d'abonnés absent des métadonnées yt-dlp et de la page publique YouTube")

def collect_instagram(url):
    m = re.search(r"instagram\.com/([A-Za-z0-9._]+)/?", url or "", re.I)
    if not m:
        raise RuntimeError("URL Instagram non reconnue")
    badge = "https://socialapis.io/badge/instagram/" + urllib.parse.quote(m.group(1)) + ".svg"
    req = urllib.request.Request(badge, headers={"User-Agent": "Avant-garde-Audience/2.0", "Accept": "image/svg+xml"})
    with urllib.request.urlopen(req, timeout=35) as response:
        if response.status != 200:
            raise RuntimeError(f"badge Instagram HTTP {response.status}")
        svg = response.read().decode("utf-8", "replace")
    if "<svg" not in svg.lower():
        raise RuntimeError("réponse badge Instagram non-SVG")
    texts = re.findall(r"<text\b[^>]*>(.*?)</text>", svg, re.I | re.S)
    plain = " ".join(re.sub(r"<[^>]+>", "", x) for x in texts)
    plain = plain.replace("&amp;", "&").replace("&#x2B;", "+")
    matches = re.findall(r"(?<![\w.])(\d+(?:[.,]\d+)?\s*[KMBkmb]?)(?!\w)", plain)
    values = [parse_number(x) for x in matches]
    values = [x for x in values if x is not None]
    if not values:
        raise RuntimeError("aucun compteur lisible dans le badge Instagram")
    return max(values)

def log(label, fn, url):
    if not url or not str(url).strip():
        print(f"  ABSENT {label}: aucun lien configuré → 0")
        return None
    try:
        n = fn(url)
        print(f"  OK {label}: {n}")
        return n
    except Exception as exc:
        print(f"  ÉCHEC {label}: {str(exc)[:300]} → compteur remis à 0")
        return None

def main():
    select = ",".join(["id","facebook_url","instagram_url","x_url","youtube_url","tiktok_url",
        "facebook_audience","instagram_audience","x_audience","youtube_audience","tiktok_audience"])
    total_profiles = count_profiles()
    run_number = max(1, int(os.getenv("GITHUB_RUN_NUMBER", "1")))
    offset = ((run_number - 1) * BATCH_SIZE) % total_profiles if total_profiles else 0
    query = "/rest/v1/profiles?select=" + urllib.parse.quote(select, safe=",")
    query += "&order=id.asc&limit=" + str(BATCH_SIZE) + "&offset=" + str(offset)
    profiles = http_json(SUPABASE_URL + query)
    print(f"Profils: {total_profiles} | lot: {len(profiles)} | décalage: {offset} | exécution: {run_number}")
    updated = errors = successes = 0

    for p in profiles:
        pid = p["id"]
        print(f"\nProfil {pid}")
        values = {k: p.get(k) for k in ("facebook_audience","instagram_audience","x_audience","youtube_audience","tiktok_audience")}
        results = {
            "facebook_audience": log("Facebook", lambda u: collect_facebook(u, pid), p.get("facebook_url")),
            "instagram_audience": log("Instagram", collect_instagram, p.get("instagram_url")),
            "x_audience": log("X", collect_xactions, p.get("x_url")),
            "youtube_audience": log("YouTube", collect_youtube, p.get("youtube_url")),
            "tiktok_audience": log("TikTok", lambda u: collect_tiktok(u, pid), p.get("tiktok_url")),
        }
        # Une collecte absente ou en échec vaut explicitement 0 :
        # ne jamais conserver silencieusement une ancienne audience.
        for key, value in results.items():
            if value is None:
                values[key] = 0
                if p.get(key) is not None:
                    errors += 1
            else:
                values[key] = value
                successes += 1

        candidates = [(v, k.replace("_audience","")) for k,v in values.items() if isinstance(v, int) and v >= 0]
        max_value, max_network = max(candidates, default=(None, None))
        payload = {
            "p_profile_id": pid,
            "p_facebook_audience": values["facebook_audience"],
            "p_instagram_audience": values["instagram_audience"],
            "p_x_audience": values["x_audience"],
            "p_youtube_audience": values["youtube_audience"],
            "p_tiktok_audience": values["tiktok_audience"],
            "p_audience_max": max_value,
            "p_audience_reseau": max_network,
            "p_audience_updated_at": datetime.now(timezone.utc).isoformat(),
        }
        try:
            http_json(SUPABASE_URL + "/rest/v1/rpc/update_profile_audiences", "POST", payload)
            updated += 1
            print(f"  ÉCRITURE OK — maximum {max_value} ({max_network})")
        except Exception as exc:
            errors += 1
            print(f"  ERREUR ÉCRITURE SUPABASE: {str(exc)[:400]}")

    print(f"\nBILAN: {updated} profil(s) actualisé(s), {successes} compteurs collectés, {errors} profil(s) sans résultat ou en erreur.")
    if profiles and updated == 0:
        raise SystemExit("Aucun profil actualisé: vérifier les logs des collecteurs.")

if __name__ == "__main__":
    main()
