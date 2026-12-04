#!/usr/bin/env python3
"""One-command setup of the original Boxer as a local reference application.

    python3 tools/boxer/setup_boxer.py                 # install / update, convert, validate
    python3 tools/boxer/setup_boxer.py --archive FILE  # use a pre-downloaded upstream .tar.gz
    python3 tools/boxer/setup_boxer.py --force         # reinstall Boxer and regenerate all data

Steps (each skipped when already up to date, so rerunning is cheap):
  1. Check dependencies (Python >= 3.8, Pillow) and the frozen exports.
  2. Download the pinned official prebuilt Boxer (BoxerRelease, gh-pages @ 6fdb1e0) and verify
     every file against its SHA-256; add the upstream LICENSE and README from the source commit.
  3. Convert both datasets (tools/boxer/convert_data.py) when their source hashes changed.
  4. Validate the converted files against the frozen JSON (tools/boxer/validate_boxer.py).

Everything is written to tools/boxer/local/ (gitignored). Nothing global is changed.
"""
from __future__ import annotations

import argparse
import io
import json
import shutil
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from boxer_common import (ARCHIVE_URL, BUILD_FILES, DATASETS, DOWNLOAD_DIR, LOCAL_DIR,  # noqa: E402
                          SITE_DIR, SOURCE_FILES, UPSTREAM, UPSTREAM_MARKER, boxer_installed,
                          dataset_url, fail, sha256_bytes, sha256_file)

USER_AGENT = "ssdm-boxer-setup/1.0"   # generic client name; no personal information


def check_dependencies():
    print("1. Checking dependencies")
    if sys.version_info < (3, 8):
        fail(f"Python 3.8 or newer is required (found {sys.version.split()[0]}).")
    try:
        import PIL  # noqa: F401
    except ImportError:
        fail("Pillow is missing. Install the project requirements: pip install -r requirements.txt")
    print(f"  ✓ Python {sys.version.split()[0]}, Pillow {__import__('PIL').__version__}")


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.read()
    except OSError as e:   # URLError, timeouts, DNS failures
        fail(f"Could not download {url}\n  ({e})\n  Check your internet connection, or pass --archive with a "
             f"copy of the upstream archive (see tools/boxer/README.md).")


def install_boxer(archive: Path | None, force: bool):
    print("2. Original Boxer application (official prebuilt distribution)")
    if not force and boxer_installed():
        print(f"  ✓ already installed: {UPSTREAM['repository']} @ {UPSTREAM['build_commit'][:7]} "
              f"(all {len(BUILD_FILES)} files verified)")
        return

    cached = DOWNLOAD_DIR / f"BoxerRelease-{UPSTREAM['build_commit']}.tar.gz"
    if archive:
        data = Path(archive).read_bytes()
        print(f"  … using local archive {archive}")
    elif cached.is_file() and not force:
        data = cached.read_bytes()
        print("  … using cached download")
    else:
        print(f"  … downloading {ARCHIVE_URL}", flush=True)
        data = fetch(ARCHIVE_URL)
        DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
        cached.write_bytes(data)

    # Extract to a temporary directory and verify before touching SITE_DIR.
    with tempfile.TemporaryDirectory(dir=LOCAL_DIR) as tmp:
        tmp = Path(tmp)
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
            members = []
            for m in tar.getmembers():
                parts = Path(m.name).parts
                if len(parts) < 2 or not m.isfile():
                    continue
                rel = Path(*parts[1:])            # strip the archive's top-level folder
                if rel.is_absolute() or ".." in rel.parts:
                    fail(f"Unsafe path in archive: {m.name}")
                members.append((m, rel))
            found = {rel.as_posix() for _, rel in members}
            if found != set(BUILD_FILES):
                fail("The archive does not contain exactly the pinned Boxer build.\n"
                     f"  missing: {sorted(set(BUILD_FILES) - found)}\n  unexpected: {sorted(found - set(BUILD_FILES))}")
            for m, rel in members:
                blob = tar.extractfile(m).read()
                if sha256_bytes(blob) != BUILD_FILES[rel.as_posix()]:
                    fail(f"Checksum mismatch for {rel}: this is not the verified Boxer build.")
                out = tmp / rel
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_bytes(blob)

        extras = {}
        for name, (url, digest) in SOURCE_FILES.items():
            cached_extra = DOWNLOAD_DIR / name
            blob = cached_extra.read_bytes() if cached_extra.is_file() and not force else fetch(url)
            if sha256_bytes(blob) != digest:
                fail(f"Checksum mismatch for upstream {name}.")
            DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
            (DOWNLOAD_DIR / name).write_bytes(blob)
            extras[name] = blob

        # Replace only Boxer's own files; converted data in SITE_DIR/data and /img is kept.
        SITE_DIR.mkdir(parents=True, exist_ok=True)
        for rel in BUILD_FILES:
            (SITE_DIR / rel).unlink(missing_ok=True)
        for d in ("css", "js"):
            shutil.rmtree(SITE_DIR / d, ignore_errors=True)
        for rel in BUILD_FILES:
            dest = SITE_DIR / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(tmp / rel, dest)
    for name, blob in extras.items():
        (SITE_DIR / name).write_bytes(blob)
    marker = dict(UPSTREAM, app="same-score-different-mistakes Boxer reference application",
                  served_dir=str(SITE_DIR), files=BUILD_FILES,
                  note="Unmodified third-party build. Installed by tools/boxer/setup_boxer.py; not tracked by Git.")
    (SITE_DIR / UPSTREAM_MARKER).write_text(json.dumps(marker, indent=2), encoding="utf-8")
    if not boxer_installed():
        fail("Installed files failed verification.")
    print(f"  ✓ installed {UPSTREAM['repository']} @ {UPSTREAM['build_commit'][:7]} "
          f"(built from {UPSTREAM['source_commit'][:7]}); {len(BUILD_FILES)} files verified; "
          f"upstream LICENSE and README kept as BOXER_LICENSE, BOXER_README.md")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--archive", type=Path, help="pre-downloaded upstream archive (.tar.gz of the pinned commit)")
    ap.add_argument("--force", action="store_true", help="reinstall Boxer and regenerate all converted data")
    ap.add_argument("--skip-validate", action="store_true", help="skip the data validation step")
    args = ap.parse_args()

    print("Setting up the original Boxer as a local reference application\n")
    check_dependencies()
    LOCAL_DIR.mkdir(parents=True, exist_ok=True)
    install_boxer(args.archive, args.force)

    print("3. Converting the frozen exports")
    import convert_data
    convert_data.ensure(force=args.force)

    if not args.skip_validate:
        print("4. Validating the converted data against the frozen JSON")
        import validate_boxer
        if not validate_boxer.validate_all(verbose=False):
            fail("Validation failed (details above).")

    print("\n✓ Boxer is ready.\n\nNext steps:")
    print("  python3 tools/boxer/serve_boxer.py          # http://127.0.0.1:8765/")
    print("  then, in Boxer, click + (top left) → 'Enter Custom Dataset URL' → Load:")
    for ds in DATASETS:
        print(f"    {dataset_url(ds)}")
    print("  The dashboard's 'Open Boxer ↗' entry shows the same URLs for the selected dataset.")


if __name__ == "__main__":
    main()
