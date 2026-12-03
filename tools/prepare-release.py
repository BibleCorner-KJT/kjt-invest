#!/usr/bin/env python3
"""Stage an update manifest only after all four release packages exist.
Does not publish or modify the live update channel.
Usage: python3 tools/prepare-release.py VERSION PACKAGE_DIR NOTES_FILE
Package filenames match the existing releases branch.
"""
import hashlib
import json
import pathlib
import re
import sys

def main():
    version, directory, notes_file = sys.argv[1:]
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)+", version):
        raise SystemExit("Invalid stable version")
    root = pathlib.Path(directory)
    notes = pathlib.Path(notes_file).read_text(encoding="utf-8").strip()
    if not notes:
        raise SystemExit("Release notes required")
    base = "https://raw.githubusercontent.com/BibleCorner-KJT/kjt-invest/releases/"
    names = {
        "android": "kjt-invest-android.apk",
        "x86_64": "kjt-invest-linux.flatpak",
        "aarch64": "kjt-invest-linux-arm.flatpak",
        "zip": "kjt-invest-linux.zip",
    }
    packages = {}
    checksums = []
    for target, name in names.items():
        path = root / name
        if not path.is_file() or path.is_symlink() or not path.stat().st_size:
            raise SystemExit("Missing or invalid package: " + name)
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        packages[target] = {"url": base + name, "sha256": digest}
        checksums.append(f"{digest}  {name}")
    manifest = {
        "android": {"version": version, **packages["android"], "notes": notes},
        "linux": {"version": version,
                  "page": "https://github.com/BibleCorner-KJT/kjt-invest/tree/releases",
                  "notes": notes,
                  **{k: packages[k] for k in ("x86_64", "aarch64", "zip")}},
    }
    (root / "SHA256SUMS.txt").write_text("\n".join(checksums) + "\n", encoding="utf-8")
    (root / "latest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print("Manifest staged; signatures, versions and runtime tests must be verified before publication.")

if __name__ == "__main__":
    main()
