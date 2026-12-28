"""The site with made-up people, kept in memory only, for recording the walkthrough: python server.py PORT"""
import os
import secrets
import sys
from pathlib import Path

# Demo mode is off, so the video shows the same screens as the real site.
os.environ.update(MONGO_URL="memory", DEMO_MODE="false", SECRET_KEY=secrets.token_hex(32))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

import uvicorn  # noqa: E402

from app.main import app  # noqa: E402
from app.seed import seed_demo  # noqa: E402

seed_demo()
uvicorn.run(app, port=int(sys.argv[1]), log_level="warning")
