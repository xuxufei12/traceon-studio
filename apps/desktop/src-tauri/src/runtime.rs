use serde::Serialize;
use std::{
    env, fs,
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager};

pub type Result<T> = std::result::Result<T, String>;
pub fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub fn command(name: impl AsRef<std::ffi::OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(name);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}
fn portable_root(folder: &Path, marker: &str) -> PathBuf {
    let line = marker.trim();
    let path = line
        .strip_prefix("relative=")
        .map(str::trim)
        .or_else(|| (!line.chars().any(char::is_whitespace)).then_some(line))
        .unwrap_or("");
    let rel = Path::new(path);
    if path.is_empty()
        || line.lines().count() != 1
        || path.contains([':', '\0'])
        || path.starts_with(['/', '\\'])
        || rel.has_root()
    {
        return folder.join("data");
    }
    let mut out = folder.to_path_buf();
    for part in rel.components() {
        match part {
            std::path::Component::Normal(s) => out.push(s),
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => (),
            _ => return folder.join("data"),
        }
    }
    out
}
pub fn data_root() -> Result<PathBuf> {
    let portable = env::current_exe().ok().and_then(|exe| {
        let folder = exe.parent()?;
        let flag = folder.join("traceon-portable.flag");
        flag.is_file()
            .then(|| portable_root(folder, &fs::read_to_string(flag).unwrap_or_default()))
    });
    let default_dir = dirs::data_local_dir()
        .ok_or("找不到应用数据目录")?
        .join("TraceOnStudio");
    let configured = fs::read_to_string(default_dir.join("data-location.txt"))
        .ok()
        .map(|s| PathBuf::from(s.trim()))
        .filter(|p| p.is_absolute());
    let path = env::var_os("TRACEON_DATA_DIR")
        .map(PathBuf::from)
        .or(portable)
        .or(configured)
        .unwrap_or(default_dir);
    fs::create_dir_all(&path).map_err(err)?;
    Ok(path)
}
pub fn resources(app: &AppHandle) -> Result<PathBuf> {
    #[cfg(debug_assertions)]
    {
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("resources");
        if src.join("sidecar/server.py").is_file() {
            return Ok(src);
        }
    }
    Ok(app.path().resource_dir().map_err(err)?.join("resources"))
}
pub fn python(root: &Path) -> PathBuf {
    #[cfg(debug_assertions)]
    if let Some(p) = env::var_os("TRACEON_DEV_PYTHON") {
        return PathBuf::from(p);
    }
    root.join(if cfg!(windows) {
        "runtime/Scripts/python.exe"
    } else {
        "runtime/bin/python"
    })
}
#[derive(Serialize)]
pub struct Probe {
    os: String,
    arch: String,
    ram_gb: f64,
    cpu_cores: usize,
    gpu_name: String,
    vram_gb: f64,
    recommended_device: String,
    recommended_precision: String,
    pub runtime_ready: bool,
    data_dir: String,
    can_choose_dir: bool,
    default_max_tokens: u32,
}
fn cuda_precision(vram_gb: f64, compute_capability: f64) -> &'static str {
    if vram_gb >= 11.5 {
        if compute_capability >= 8. {
            "bf16"
        } else {
            "fp16"
        }
    } else if vram_gb >= 9.5 {
        "int8"
    } else {
        "int4"
    }
}
#[tauri::command]
pub fn probe_runtime() -> Result<Probe> {
    let root = data_root()?;
    let mut system = sysinfo::System::new();
    system.refresh_memory();
    let ram = system.total_memory() as f64 / 1073741824.;
    let smi = command("nvidia-smi")
        .args([
            "--query-gpu=name,memory.total,compute_cap",
            "--format=csv,noheader,nounits",
        ])
        .output()
        .ok();
    let row = smi
        .filter(|r| r.status.success())
        .map(|r| String::from_utf8_lossy(&r.stdout).into_owned())
        .unwrap_or_default();
    let mut fields = row.lines().next().unwrap_or("").split(',').map(str::trim);
    let gpu_name = fields.next().unwrap_or("").to_owned();
    let vram = fields
        .next()
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or_default()
        / 1024.;
    let cc = fields
        .next()
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or_default();
    let (dev, precision) = if vram > 0. {
        ("cuda", cuda_precision(vram, cc))
    } else if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        let major = command("sw_vers")
            .arg("-productVersion")
            .output()
            .ok()
            .and_then(|r| {
                String::from_utf8_lossy(&r.stdout)
                    .split('.')
                    .next()?
                    .parse::<u32>()
                    .ok()
            })
            .unwrap_or(13);
        (
            "mps",
            if ram >= 15.9 && major >= 14 {
                "bf16"
            } else {
                "fp16"
            },
        )
    } else {
        (
            "cpu",
            if cfg!(windows) && ram < 24. {
                "bf16"
            } else {
                "fp32"
            },
        )
    };
    let ready = python(&root).is_file()
        && (root.join("runtime/.traceon-ready").is_file()
            || cfg!(debug_assertions) && env::var_os("TRACEON_DEV_PYTHON").is_some());
    Ok(Probe {
        os: env::consts::OS.into(),
        arch: env::consts::ARCH.into(),
        ram_gb: (ram * 10.).round() / 10.,
        cpu_cores: system.physical_core_count().unwrap_or(1),
        gpu_name,
        vram_gb: vram,
        recommended_device: dev.into(),
        recommended_precision: precision.into(),
        runtime_ready: ready,
        default_max_tokens: if dev == "mps" && ram < 15.9 {
            12000
        } else if ram < 15.9 || precision == "int4" {
            16384
        } else {
            30000
        },
        can_choose_dir: !ready
            && env::var_os("TRACEON_DATA_DIR").is_none()
            && !env::current_exe()
                .ok()
                .and_then(|p| {
                    p.parent()
                        .map(|d| d.join("traceon-portable.flag").is_file())
                })
                .unwrap_or(false),
        data_dir: root.to_string_lossy().into_owned(),
    })
}
#[tauri::command]
pub fn set_data_directory(path: PathBuf) -> Result<Probe> {
    if !probe_runtime()?.can_choose_dir || !path.is_absolute() || !path.is_dir() {
        return Err("当前数据目录已固定或所选目录不可用。".into());
    }
    let base = dirs::data_local_dir()
        .ok_or("找不到应用数据目录")?
        .join("TraceOnStudio");
    fs::create_dir_all(&base).map_err(err)?;
    fs::write(
        base.join("data-location.txt"),
        path.to_string_lossy().as_bytes(),
    )
    .map_err(err)?;
    probe_runtime()
}
#[derive(Default)]
pub struct Installer(pub AtomicBool);
fn run_uv(
    app: &AppHandle,
    uv: &Path,
    root: &Path,
    args: &[&str],
    step: u8,
    py_mirror: Option<&str>,
) -> Result<()> {
    let downloading_python = args.first() == Some(&"python");
    let mut cmd = command(uv);
    if downloading_python {
        cmd.env("UV_HTTP_TIMEOUT", "25")
            .env("UV_HTTP_CONNECT_TIMEOUT", "10")
            .env("UV_HTTP_RETRIES", "1");
        if let Some(url) = py_mirror {
            cmd.env("UV_PYTHON_INSTALL_MIRROR", url);
        } else {
            cmd.env_remove("UV_PYTHON_INSTALL_MIRROR");
        }
    }
    let mut child = cmd
        .args(args)
        .env("UV_PYTHON_INSTALL_DIR", root.join("python"))
        .env("UV_CACHE_DIR", root.join("cache/uv"))
        .env("UV_NO_PROGRESS", "1")
        .env("PYTHONUTF8", "1")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(err)?;
    let stdout = child.stdout.take().ok_or("uv stdout")?;
    let stderr = child.stderr.take().ok_or("uv stderr")?;
    let read = |stream: Box<dyn std::io::Read + Send>, handle: AppHandle| {
        std::thread::spawn(move || {
            for line in BufReader::new(stream)
                .lines()
                .map_while(std::result::Result::ok)
            {
                let _ = handle.emit_to(
                    "main",
                    "runtime-log",
                    serde_json::json!({"step":step,"line":line}),
                );
            }
        })
    };
    let a = read(Box::new(stdout), app.clone());
    let b = read(Box::new(stderr), app.clone());
    let status = if downloading_python {
        let deadline = Instant::now() + Duration::from_secs(120);
        loop {
            if let Some(status) = child.try_wait().map_err(err)? {
                break status;
            }
            if Instant::now() >= deadline {
                let _ = child.kill();
                break child.wait().map_err(err)?;
            }
            std::thread::sleep(Duration::from_millis(150));
        }
    } else {
        child.wait().map_err(err)?
    };
    let _ = a.join();
    let _ = b.join();
    if status.success() {
        Ok(())
    } else {
        Err(format!("运行时安装失败（步骤 {step}），请查看安装日志。"))
    }
}
#[tauri::command]
pub async fn install_runtime(app: AppHandle, mirror: String) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Installer>();
        if state.0.swap(true, Ordering::AcqRel) {
            return Err("正在配置运行时".into());
        }
        let result = (|| {
            let root = data_root()?;
            let res = resources(&app)?;
            let uv = res.join(if cfg!(windows) { "uv.exe" } else { "uv" });
            let py = python(&root);
            let idx = match mirror.as_str() {
                "tsinghua" => "https://pypi.tuna.tsinghua.edu.cn/simple",
                "aliyun" => "https://mirrors.aliyun.com/pypi/simple",
                _ => "https://pypi.org/simple",
            };
            if !py.is_file() {
                const PYTHON_MIRROR: &str =
                    "https://mirror.nju.edu.cn/github-release/astral-sh/python-build-standalone";
                let configured = env::var("UV_PYTHON_INSTALL_MIRROR").ok();
                let domestic = matches!(mirror.as_str(), "tsinghua" | "aliyun");
                let url = configured
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .or(domestic.then_some(PYTHON_MIRROR));
                let install = |url| {
                    run_uv(
                        &app,
                        &uv,
                        &root,
                        &["python", "install", "3.12", "--no-bin"],
                        1,
                        url,
                    )
                };
                if let Err(error) = install(url) {
                    if url.is_none() {
                        return Err(format!(
                            "{error} 可切换国内镜像或设置 UV_PYTHON_INSTALL_MIRROR 后重试。"
                        ));
                    }
                    let _ = app.emit_to(
                        "main",
                        "runtime-log",
                        serde_json::json!({
                            "step": 1, "line": "Python 镜像未返回可用版本，正在重试 Astral 官方源。"
                        }),
                    );
                    install(None).map_err(|e| {
                        format!(
                            "{e} 可设置 UV_PYTHON_INSTALL_MIRROR 为可用镜像，或更换网络后重试。"
                        )
                    })?;
                }
                run_uv(
                    &app,
                    &uv,
                    &root,
                    &[
                        "venv",
                        "--managed-python",
                        "--python",
                        "3.12",
                        &root.join("runtime").to_string_lossy(),
                    ],
                    1,
                    None,
                )?;
            }
            let hardware = probe_runtime()?;
            let py = py.to_string_lossy();
            let cuda = cfg!(windows) && hardware.vram_gb > 0.;
            let intel = cfg!(all(target_os = "macos", target_arch = "x86_64"));
            let torch_source = if cuda {
                "https://download.pytorch.org/whl/cu126"
            } else if cfg!(windows) {
                "https://download.pytorch.org/whl/cpu"
            } else {
                idx
            };
            let (torch, vision) = if cuda {
                ("torch==2.6.0+cu126", "torchvision==0.21.0+cu126")
            } else if intel {
                ("torch==2.2.2", "torchvision==0.17.2")
            } else {
                ("torch==2.6.0", "torchvision==0.21.0")
            };
            let ready = root.join("runtime/.traceon-ready");
            if ready.exists() {
                fs::remove_file(&ready).map_err(err)?;
            }
            run_uv(
                &app,
                &uv,
                &root,
                &[
                    "pip",
                    "install",
                    "--python",
                    &py,
                    "--index-url",
                    torch_source,
                    torch,
                    vision,
                ],
                2,
                None,
            )?;
            let req = res.join("sidecar/requirements-base.txt");
            let req = req.to_string_lossy();
            let mut args = vec![
                "pip",
                "install",
                "--python",
                &py,
                "--index-url",
                idx,
                "-r",
                &req,
                torch,
                vision,
            ];
            if cuda {
                // uv prioritizes extra indexes over the default. Search the chosen
                // mirror first, then the official CUDA wheel index for exact pins.
                args.extend([
                    "--extra-index-url",
                    idx,
                    "--extra-index-url",
                    torch_source,
                    "--index-strategy",
                    "unsafe-first-match",
                    "bitsandbytes==0.45.5",
                ])
            }
            if intel {
                args.push("numpy<2")
            }
            run_uv(&app, &uv, &root, &args, 3, None)?;
            if cuda {
                let check = command(py.as_ref())
                    .args([
                        "-c",
                        concat!(
                            "import torch, torchvision; assert torch.cuda.is_available(); ",
                            "assert torch.__version__ == '2.6.0+cu126'; ",
                            "assert torchvision.__version__ == '0.21.0+cu126'"
                        ),
                    ])
                    .output()
                    .map_err(err)?;
                if !check.status.success() {
                    return Err(format!(
                        "CUDA 运行验证失败。请检查 NVIDIA 驱动后重试。{}",
                        String::from_utf8_lossy(&check.stderr)
                    ));
                }
            }
            fs::write(ready, env!("CARGO_PKG_VERSION")).map_err(err)
        })();
        state.0.store(false, Ordering::Release);
        result
    })
    .await
    .map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn portable_paths_are_explicit() {
        let folder = Path::new("project/release/windows-x64");
        for marker in [
            "",
            "Use the project data directory two levels above this executable.",
            "relative=/bad",
            "relative=C:\\bad",
            "relative=..\nrelative=bad",
        ] {
            assert_eq!(portable_root(folder, marker), folder.join("data"));
        }
        assert_eq!(
            portable_root(folder, "relative=./data\r\n"),
            folder.join("data")
        );
        assert_eq!(
            portable_root(folder, "relative=../../data"),
            Path::new("project/data")
        );
    }
    #[test]
    fn cuda_vram_boundaries() {
        for (mb, expected) in [
            (9727., "int4"),
            (9728., "int8"),
            (11264., "int8"),
            (11775., "int8"),
            (11776., "bf16"),
            (12282., "bf16"),
        ] {
            assert_eq!(cuda_precision(mb / 1024., 8.9), expected);
        }
        assert_eq!(cuda_precision(11.5, 7.5), "fp16");
    }
}
