"""Check the local build, the tag's package digest and the signed GitHub draft."""

import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import time
import tomllib

version = tomllib.loads(Path("src-tauri/Cargo.toml").read_text())["package"]["version"]
if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
    sys.exit("Expected a stable Cargo version")

tag = f"v{version}"
name = f"Notolith-{version}"
architectures = {"aarch64": 0x0100000C, "x64": 0x01000007}
installers = {f"{name}-x64.AppImage": "appimage", f"{name}-x64-setup.exe": "nsis"}
for architecture in architectures:
    installers[f"{name}-{architecture}.dmg"] = "dmg"
    installers[f"{name}-{architecture}.app.tar.gz"] = "dmg"
updates = {filename for filename in installers if not filename.endswith(".dmg")}
signed_files = set(installers) | {f"{filename}.sig" for filename in updates} | {"latest.json"}


def checksums(directory, filenames):
    result = {}
    for filename in filenames:
        path = directory / filename
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            sys.exit(f"Missing or invalid file: {path}")
        with path.open("rb") as stream:
            result[filename] = "sha256:" + hashlib.file_digest(stream, "sha256").hexdigest()
    return result


def package_digest(hashes):
    inventory = {filename: hashes[filename] for filename in installers}
    return hashlib.sha256(json.dumps(inventory, sort_keys=True).encode()).hexdigest()


def check_mac(directory, architecture, seven_zip):
    archive = directory / f"{name}-{architecture}.app.tar.gz"
    image = directory / f"{name}-{architecture}.dmg"
    contents = "Notolith.app/Contents"
    with tarfile.open(archive, "r:gz") as updater:
        metadata = plistlib.loads(updater.extractfile(f"{contents}/Info.plist").read())
        executable = updater.getmember(f"{contents}/MacOS/notolith")
        binary = updater.extractfile(executable).read()
        if (
            metadata["CFBundleIdentifier"] != "com.entreprenr.notolith"
            or metadata["CFBundleShortVersionString"] != version
            or metadata["CFBundleExecutable"] != "notolith"
            or not executable.mode & 0o111
            or struct.unpack_from("<II", binary) != (0xFEEDFACF, architectures[architecture])
            or not updater.getmember(f"{contents}/_CodeSignature/CodeResources").size
        ):
            sys.exit(f"Invalid Mac update: {archive}")
        installed = subprocess.check_output([seven_zip, "x", "-so", image, f"Notolith/{executable.name}"])
        if binary != installed:
            sys.exit(f"The disk image and update contain different executables: {image}")


def check_installer(path, seven_zip):
    subprocess.run([seven_zip, "t", path], check=True, stdout=subprocess.DEVNULL)
    if path.suffix == ".dmg":
        return
    required = {"AppRun", "usr/bin/notolith"} if path.suffix == ".AppImage" else {
        "notolith.exe", "WebView2Loader.dll"
    }
    listing = subprocess.check_output([seven_zip, "l", "-slt", path], text=True)
    files = set(re.findall(r"^Path = (.+)$", listing, re.MULTILINE))
    if not required <= files:
        sys.exit(f"Missing {required - files} in {path}")


def stage(directory):
    seven_zip = shutil.which("7z") or shutil.which("7zz")
    if not seven_zip:
        sys.exit("Install 7-Zip to check release packages")
    for filename, folder in installers.items():
        source = Path("src-tauri/target/release/bundle") / folder / filename
        if source.is_symlink() or not source.is_file():
            sys.exit(f"Missing build: {source}")
        path = directory / filename
        shutil.copyfile(source, path)
        print(f"Checking {filename}", file=sys.stderr)
        if not filename.endswith(".app.tar.gz"):
            check_installer(path, seven_zip)
    for architecture in architectures:
        check_mac(directory, architecture, seven_zip)
    return package_digest(checksums(directory, installers))


def draft():
    repository = os.environ["GH_REPO"]
    query = f'.[] | select(.tag_name == "{tag}")'
    response = subprocess.check_output(
        ["gh", "api", "--paginate", f"repos/{repository}/releases", "--jq", query]
    )
    if not response.strip():
        return None
    release = json.loads(response)
    if not release["draft"] or release["prerelease"]:
        sys.exit(f"Expected an unpublished stable draft for {tag}")
    assets = release["assets"]
    if any(asset["name"] not in signed_files for asset in assets):
        sys.exit("Unexpected files in release draft")
    return {
        asset["name"]: asset["digest"]
        for asset in assets if asset["state"] == "uploaded" and asset["size"] > 0
    }


def download(directory, expected):
    # The tag starts Actions while the local uploader is still transferring packages.
    for _ in range(120):
        remote = draft()
        if remote and installers.keys() <= remote.keys():
            break
        time.sleep(5)
    else:
        sys.exit(f"Timed out waiting for the six packages for {tag}")
    if package_digest(remote) != expected:
        sys.exit("GitHub draft differs from the tagged packages")
    patterns = [argument for filename in installers for argument in ("--pattern", filename)]
    subprocess.run(["gh", "release", "download", tag, "--dir", directory, *patterns], check=True)
    if package_digest(checksums(directory, installers)) != expected:
        sys.exit("Downloaded packages differ from the tagged packages")


def check_draft(directory, expected):
    remote = draft()
    if not remote or remote.keys() != signed_files:
        sys.exit(f"Incomplete signed draft for {tag}")
    if expected and package_digest(remote) != expected:
        sys.exit("Draft no longer matches the tagged packages")
    if directory and checksums(directory, signed_files) != remote:
        sys.exit("Uploaded files differ from the verified packages")


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["stage", folder]:
            print(stage(Path(folder)))
        case ["download", digest]:
            download(Path("packages"), digest)
        case ["check-upload"]:
            check_draft(Path("packages"), os.getenv("PACKAGE_DIGEST"))
        case ["check-draft", digest]:
            check_draft(None, digest)
        case _:
            sys.exit("Expected stage, download, check-upload or check-draft")
