use serde::Serialize;
use std::{
    env, fs,
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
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
pub fn data_root() -> Result<PathBuf> {
    let portable = env::current_exe().ok().and_then(|exe| {
        let folder = exe.parent()?;
        folder
            .join("traceon-portable.flag")
            .is_file()
            .then(|| folder.join("../../data"))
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
    let (dev, precision) = if vram >= 12. {
        ("cuda", if cc >= 8. { "bf16" } else { "fp16" })
    } else if vram > 0. {
        ("cuda", "int4")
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
fn run_uv(app: &AppHandle, uv: &Path, root: &Path, args: &[&str], step: u8) -> Result<()> {
    let mut child = command(uv)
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
    let status = child.wait().map_err(err)?;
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
                run_uv(
                    &app,
                    &uv,
                    &root,
                    &["python", "install", "3.12", "--no-bin"],
                    1,
                )?;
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
            let (torch, vision) = if intel {
                ("torch==2.2.2", "torchvision==0.17.2")
            } else {
                ("torch==2.6.0", "torchvision==0.21.0")
            };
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
                args.push("bitsandbytes==0.45.5")
            }
            if intel {
                args.push("numpy<2")
            }
            run_uv(&app, &uv, &root, &args, 3)?;
            fs::write(root.join("runtime/.traceon-ready"), "1.0.0").map_err(err)
        })();
        state.0.store(false, Ordering::Release);
        result
    })
    .await
    .map_err(err)?
}
