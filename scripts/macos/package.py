"""Assemble a Tauri .app from a cross-build and write a drag-to-install disk image."""

import json
import mmap
import plistlib
import shutil
import struct
import subprocess
import sys
import tarfile
import zlib
from pathlib import Path
from tempfile import TemporaryDirectory

project = Path("src-tauri")
config = json.loads((project / "tauri.conf.json").read_text())
name = config["productName"]


def assemble(app, release, version, minimum):
    contents = app / "Contents"
    binaries = contents / "MacOS"
    resources = contents / "Resources"
    binaries.mkdir(parents=True)
    resources.mkdir()
    executable = binaries / "notolith"
    shutil.copyfile(release / "notolith", executable)
    executable.chmod(0o755)
    shutil.copy2(project / "icons/icon.icns", resources)
    shutil.copytree(project / "licenses", resources / "licenses")
    metadata = {
        "CFBundleDisplayName": name,
        "CFBundleName": name,
        "CFBundleIdentifier": config["identifier"],
        "CFBundleExecutable": "notolith",
        "CFBundleIconFile": "icon.icns",
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": version,
        "CFBundleVersion": version,
        "LSMinimumSystemVersion": minimum,
        "NSHighResolutionCapable": True,
    }
    (contents / "Info.plist").write_bytes(plistlib.dumps(metadata))


def finalize_disk_image(image):
    # dmg-packer v0.1.0 writes the CRC of the uncompressed sectors here.
    # The UDIF data fork checksum covers the compressed bytes on disk.
    with image.open("r+b") as stream, mmap.mmap(stream.fileno(), 0) as disk:
        trailer = disk[-512:]
        if trailer[:4] != b"koly" or struct.unpack_from(">II", trailer, 80) != (2, 32):
            raise ValueError("Expected a UDIF image with a CRC32 data fork checksum")
        offset, size = struct.unpack_from(">QQ", trailer, 24)
        if not size or offset + size > len(disk) - 512:
            raise ValueError("Invalid UDIF data fork")
        with memoryview(disk)[offset : offset + size] as data:
            struct.pack_into(">I", disk, len(disk) - 512 + 88, zlib.crc32(data))


def archive_metadata(entry):
    entry.uid = entry.gid = 0
    entry.uname = entry.gname = ""
    entry.mode &= ~0o022
    return entry


def package(target, output, version, minimum):
    release = project / "target" / target / "release"
    architecture = {"aarch64-apple-darwin": "aarch64", "x86_64-apple-darwin": "x64"}[target]
    basename = f"{name}-{version}-{architecture}"
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as directory:
        app = Path(directory) / f"{name}.app"
        assemble(app, release, version, minimum)
        subprocess.run(["rcodesign", "sign", "--exclude", "Contents/MacOS/*", app], check=True)
        archive = Path(directory) / f"{basename}.app.tar.gz"
        with tarfile.open(archive, "w:gz", compresslevel=6) as updater:
            updater.add(app, arcname=app.name, filter=archive_metadata)
        image = Path(directory) / f"{basename}.dmg"
        subprocess.run(["dmg-packer", "-app", app, "-name", name, "-out", image], check=True)
        finalize_disk_image(image)
        for artifact in (image, archive):
            artifact.replace(output / artifact.name)
            print(f"Built {output / artifact.name}")


if __name__ == "__main__":
    package(sys.argv[1], Path(sys.argv[2]), sys.argv[3], sys.argv[4])
