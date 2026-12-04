"""Shared constants and helpers for the Boxer reference-application tools.

Our code (this folder) only downloads, converts, serves and validates. The Boxer
application itself is third-party software (MIT License, UW Graphics Group) and is
never modified or committed: it is installed into the gitignored LOCAL_DIR.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

# ---- Locations (all relative to this file; no personal paths) ----------------------------
TOOLS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TOOLS_DIR.parent.parent
EXPORTS_DIR = REPO_ROOT / "exports"
LOCAL_DIR = TOOLS_DIR / "local"          # gitignored: everything generated or downloaded
SITE_DIR = LOCAL_DIR / "site"             # the only directory the Boxer server serves
DOWNLOAD_DIR = LOCAL_DIR / "downloads"    # cached upstream archive
UPSTREAM_MARKER = "BOXER_UPSTREAM.json"   # written into SITE_DIR; also identifies our server

DATASETS = ["fmnist_natural", "mnist_diagnostic"]
CLASSIFIER_COLUMNS = {"predA": "ModelA_CNN", "predB": "ModelB_MLP"}
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765

# ---- Pinned upstream revision ---------------------------------------------------------------
# Official prebuilt distribution: the gh-pages branch of uwgraphics/BoxerRelease, which the
# repository's GitHub Actions workflow deploys from master. Commit 6fdb1e0 is the build of master
# commit a8387d8 (April 2022, "main Boxer repo", includes discrete + continuous features).
UPSTREAM = {
    "repository": "https://github.com/uwgraphics/BoxerRelease",
    "branch": "gh-pages",
    "build_commit": "6fdb1e093bc5e73c6f5a13a6f1c63c1c9b532244",
    "source_commit": "a8387d8770a21cc1e12082254b1a0c0e647cbf87",
    "license": "MIT (Copyright (c) 2021 UW Graphics Group)",
    "paper": "Gleicher, M., Barve, A., Yu, X., and Heimerl, F. (2020). Boxer: Interactive "
             "Comparison of Classifier Results. Computer Graphics Forum, 39(3), 181-193. "
             "https://doi.org/10.1111/cgf.13972",
}
ARCHIVE_URL = f"https://codeload.github.com/uwgraphics/BoxerRelease/tar.gz/{UPSTREAM['build_commit']}"
# The build branch has no LICENSE/README; take them from the source commit it was built from.
SOURCE_FILES = {
    "BOXER_LICENSE": (f"https://raw.githubusercontent.com/uwgraphics/BoxerRelease/{UPSTREAM['source_commit']}/LICENSE",
                      "cc8d971033eb4765ec798e15f0cebe53e2c848a08d56e9f482a12a25bbbc2869"),
    "BOXER_README.md": (f"https://raw.githubusercontent.com/uwgraphics/BoxerRelease/{UPSTREAM['source_commit']}/README.md",
                        "8016817cd36a07310306d0704c63438c6b1bcf1a66b3d5073abeb2fa777bf9a5"),
}
# SHA-256 of every file in the verified build (the exact files tested in the feasibility study).
BUILD_FILES = {
    ".nojekyll": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "css/app.f6fa4bf5.css": "e9135f5d9d76cc9367efc7848258d4cdf2e50233ea2779ece6457959ec203541",
    "css/chunk-vendors.6c9107e4.css": "2dd49054d4066119f2c07eb0e95f3a61166881bb4e4422d857c86830e04d79d1",
    "favicon.ico": "c1209882f16bd48bb22a16e4bbeb25ff5d642718db72487080a263c5755d070d",
    "index.html": "4d58348380888b3f97c0e5376efbdb3f5923e1c7ea8f0817ed7fb39208e4483a",
    "js/app.1fd2a12e.js": "3687a12ae50d5438446c19b405630c310e9bf055b978e05668ec46a655058053",
    "js/app.1fd2a12e.js.map": "0f1b91515928287aee143e7c4c355e20b1c0382d4b2475320b34ca253716eb5a",
    "js/chunk-vendors.b1062964.js": "11548f85e2ec56be9464809a7788e5915ab6e4c7d9fe308adc92557d55b252d0",
    "js/chunk-vendors.b1062964.js.map": "43e5e2fd537efadd3079aa3cb153f31f508d9e73722b8d6aa79b5de7874abdcf",
    "reset.css": "df55600ed02a57c48f77686b7a013fc66d2edec086d63c5979d939cee53f961b",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_json(path: Path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def boxer_installed() -> bool:
    """True if the pinned build is present in SITE_DIR and every file matches its hash."""
    marker = SITE_DIR / UPSTREAM_MARKER
    if not marker.is_file():
        return False
    try:
        if read_json(marker).get("build_commit") != UPSTREAM["build_commit"]:
            return False
    except (ValueError, OSError):
        return False
    return all((SITE_DIR / rel).is_file() and sha256_file(SITE_DIR / rel) == digest
               for rel, digest in BUILD_FILES.items())


def dataset_url(dataset: str, host: str = DEFAULT_HOST, port: int = DEFAULT_PORT) -> str:
    return f"http://{host}:{port}/data/{dataset}/"


def fail(msg: str, code: int = 1):
    print(f"\n✗ {msg}", file=sys.stderr)
    sys.exit(code)
