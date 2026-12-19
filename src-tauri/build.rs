use std::{env, fs, path::Path};

fn stage_codex() {
    let target = env::var("TARGET").unwrap();
    let architecture = match env::var("CARGO_CFG_TARGET_ARCH").unwrap().as_str() {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        other => panic!("Unsupported Codex architecture: {other}"),
    };
    let (platform, extension) = match env::var("CARGO_CFG_TARGET_OS").unwrap().as_str() {
        "macos" => ("darwin", ""),
        "windows" => ("win32", ".exe"),
        "linux" => ("linux", ""),
        other => panic!("Unsupported Codex platform: {other}"),
    };
    let package = Path::new("../node_modules/@openai/codex")
        .canonicalize()
        .expect("Run pnpm install before building Notolith");
    let vendor_target = target
        .replace("linux-gnu", "linux-musl")
        .replace("windows-gnu", "windows-msvc");
    let binaries = package
        .with_file_name(format!("codex-{platform}-{architecture}"))
        .join("vendor")
        .join(vendor_target)
        .join("bin");
    println!("cargo:rerun-if-changed=../pnpm-lock.yaml");
    fs::create_dir_all("target/sidecars").unwrap();
    for name in ["codex", "codex-code-mode-host"] {
        let binary = binaries.join(format!("{name}{extension}"));
        println!("cargo:rerun-if-changed={}", binary.display());
        let destination = if platform == "linux" {
            copy_linux_runtime(&binary, name);
            format!("target/sidecars/{name}")
        } else {
            format!("target/sidecars/{name}-{target}{extension}")
        };
        fs::copy(&binary, destination)
            .unwrap_or_else(|error| panic!("Cannot bundle {}: {error}", binary.display()));
    }
}

// linuxdeploy patches ELF files in usr/bin and usr/lib, breaking static musl binaries.
// The AppImage uses usr/share. Unbundled builds need both files beside Notolith.
fn copy_linux_runtime(binary: &Path, name: &str) {
    let output = env::var_os("OUT_DIR").unwrap();
    let directory = Path::new(&output)
        .ancestors()
        .find(|path| path.ends_with("build"))
        .and_then(Path::parent)
        .expect("Missing Cargo build directory");
    fs::copy(binary, directory.join(name)).unwrap();
}

fn stage_client(name: &str) {
    let script = format!("../scripts/stage-{name}.mjs");
    println!("cargo:rerun-if-changed={script}");
    let status = std::process::Command::new("node")
        .arg(script)
        .status()
        .expect("Install Node.js to stage the assistant clients");
    assert!(status.success(), "Failed to stage {name}");
}

fn main() {
    println!("cargo:rerun-if-changed=../scripts/stage-archive.mjs");
    println!("cargo:rerun-if-env-changed=NOTOLITH_ARCHIVE_DIR");
    stage_client("vibe");
    stage_client("ant");
    if env::var("CARGO_CFG_TARGET_OS").unwrap() == "linux" {
        let ant = Path::new("target/sidecars/ant");
        println!("cargo:rerun-if-changed={}", ant.display());
        copy_linux_runtime(ant, "ant");
    }
    stage_codex();
    tauri_build::build()
}
