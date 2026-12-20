import base64
import json
from pathlib import Path
import subprocess
import tempfile
import tomllib


def verify(package, public_key, version):
    signature = Path(f"{package}.sig").read_text().strip()
    decoded = base64.b64decode(signature, validate=True).decode()
    with tempfile.NamedTemporaryFile(mode="w") as signature_file:
        signature_file.write(decoded)
        signature_file.flush()
        subprocess.run(
            ["minisign", "-V", "-P", public_key, "-m", package, "-x", signature_file.name],
            check=True,
        )
    if f"version:{version}" not in decoded.splitlines()[2].split("\t"):
        raise ValueError(f"Wrong signed version for {package}")
    return signature


def create_manifest():
    version = tomllib.loads(Path("src-tauri/Cargo.toml").read_text())["package"]["version"]
    config = json.loads(Path("src-tauri/tauri.conf.json").read_text())
    updater = config["plugins"]["updater"]
    public_key = base64.b64decode(updater["pubkey"]).decode().splitlines()[1]
    base = updater["endpoints"][0].removesuffix("latest/download/latest.json")
    packages = Path("packages")
    name = f"Notolith-{version}"
    for architecture in ["aarch64", "x64"]:
        if not (packages / f"{name}-{architecture}.dmg").stat().st_size:
            raise ValueError("Empty disk image")
    platforms = {}
    for platform, suffix in {
        "linux-x86_64": "x64.AppImage",
        "windows-x86_64": "x64-setup.exe",
        "darwin-aarch64": "aarch64.app.tar.gz",
        "darwin-x86_64": "x64.app.tar.gz",
    }.items():
        package = packages / f"{name}-{suffix}"
        platforms[platform] = {
            "url": f"{base}download/v{version}/{package.name}",
            "signature": verify(package, public_key, version),
        }
    manifest = {"version": version, "platforms": platforms}
    (packages / "latest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    create_manifest()
