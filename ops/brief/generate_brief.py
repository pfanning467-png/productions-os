"""
Render the Morning Ops Brief with ElevenLabs text-to-speech.

    export ELEVENLABS_API_KEY=...        # never commit this
    python ops/brief/generate_brief.py

Calls the text-to-speech "with-timestamps" endpoint, which returns the audio plus
character-level timing. The dashboard turns that timing into word-by-word transcript
highlighting. Output goes to web/public/brief/ and is committed, so the public site
plays the brief without ever holding an API key.
"""
from __future__ import annotations

import base64
import json
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web" / "public" / "brief"
SCRIPT = (Path(__file__).parent / "script.txt").read_text(encoding="utf-8").strip()

VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID", "onwK4e9ZLuTAKqWW03F9")   # premade "Daniel – Steady Broadcaster"
MODEL_ID = os.environ.get("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2")


def render(api_key: str) -> dict:
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE_ID}/with-timestamps?output_format=mp3_44100_128"
    body = {
        "text": SCRIPT,
        "model_id": MODEL_ID,
        "voice_settings": {"stability": 0.5, "similarity_boost": 0.75, "style": 0.15, "use_speaker_boost": True},
    }
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST", headers={
        "xi-api-key": api_key, "Content-Type": "application/json", "Accept": "application/json",
    })
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def main() -> None:
    key = os.environ.get("ELEVENLABS_API_KEY")
    if not key:
        sys.exit("Set ELEVENLABS_API_KEY first (Profile → API keys on elevenlabs.io).")
    res = render(key)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "morning-brief.mp3").write_bytes(base64.b64decode(res["audio_base64"]))
    alignment = res.get("alignment") or res.get("normalized_alignment")
    (OUT / "alignment.json").write_text(json.dumps(alignment), encoding="utf-8")
    secs = alignment["character_end_times_seconds"][-1]
    print(f"Wrote {OUT / 'morning-brief.mp3'} ({secs:.1f}s) and alignment.json")


if __name__ == "__main__":
    main()
