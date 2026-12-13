"""Build or validate the manifest for the current Academy browser run."""
import argparse
import hashlib
import json
from pathlib import Path
import re


def describe_run(directory: Path, commit: str) -> dict:
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Expected the full checked-out Git commit SHA")
    for name in ("after", "journey", "prepaid"):
        receipt = json.loads((directory / name / "receipt.json").read_text())
        if receipt.get("sourceCommit") != commit:
            raise ValueError(f"{name} receipt belongs to a different commit")
        if not any((directory / name).glob("*.png")):
            raise ValueError(f"{name} screenshots are missing")
    if (directory / "before").exists():
        raise ValueError("Historical snapshots do not belong in a current-run archive")
    files = []
    for path in sorted(directory.rglob("*")):
        if path.is_symlink():
            raise ValueError(f"Unexpected evidence symlink: {path}")
        if not path.is_file() or path == directory / "artifact-manifest.json":
            continue
        with path.open("rb") as artifact:
            digest = hashlib.file_digest(artifact, "sha256").hexdigest()
        files.append({"path": path.relative_to(directory).as_posix(),
                      "bytes": path.stat().st_size, "sha256": digest})
    return {"sourceCommit": commit, "files": files}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("commit")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    manifest = args.directory / "artifact-manifest.json"
    current = describe_run(args.directory, args.commit)
    if args.check:
        if json.loads(manifest.read_text()) != current:
            parser.error("Evidence file list, byte lengths or hashes changed")
    else:
        manifest.write_text(json.dumps(current, indent=2) + "\n")
    print(f"{len(current['files'])} Academy browser evidence files for {args.commit}")


if __name__ == "__main__":
    main()
