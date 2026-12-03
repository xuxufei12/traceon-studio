use crate::runtime::{command, data_root, err, python, resources, Result};
use serde::Serialize;
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::{SocketAddr, TcpStream},
    path::{Path, PathBuf},
    process::{Child, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

#[derive(Clone, Serialize)]
pub struct Session {
    pub port: u16,
    token: String,
}
struct Process {
    child: Child,
    session: Session,
}
impl Drop for Process {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
#[derive(Default)]
pub struct Service(Mutex<Option<Process>>, AtomicBool);

fn open_log(root: &Path) -> Result<(std::fs::File, PathBuf)> {
    let main = root.join("sidecar.log");
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        opts.share_mode(0x01 | 0x02 | 0x04); // FILE_SHARE_READ | WRITE | DELETE
    }
    match opts.open(&main) {
        Ok(file) => Ok((file, main)),
        Err(e) if matches!(e.raw_os_error(), Some(32 | 33)) => {
            let time = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(err)?
                .as_millis();
            let path = root.join(format!("sidecar-{time}-{}.log", uuid::Uuid::new_v4()));
            Ok((opts.create_new(true).open(&path).map_err(err)?, path))
        }
        Err(e) => Err(err(e)),
    }
}

fn health(session: &Session) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], session.port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_secs(2)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(20)));
    if write!(stream,"GET /health HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer {}\r\nConnection: close\r\n\r\n",session.token).is_err() {return false}
    let mut data = String::new();
    stream.read_to_string(&mut data).is_ok() && data.starts_with("HTTP/1.1 200")
}
#[tauri::command]
pub async fn start_sidecar(app: AppHandle) -> Result<Session> {
    tauri::async_runtime::spawn_blocking(move || {
        let service = app.state::<Service>();
        let mut state = service.0.lock().map_err(err)?;
        if service.1.load(Ordering::Acquire) {
            return Err("工作台正在退出".into());
        }
        if let Some(p) = state.as_mut() {
            if p.child.try_wait().map_err(err)?.is_none() && health(&p.session) {
                return Ok(p.session.clone());
            }
        }
        state.take();
        let root = data_root()?;
        let executable = python(&root);
        if !executable.is_file() {
            return Err("请先初始化本地推理运行时。".into());
        }
        let dir = resources(&app)?.join("sidecar");
        let token = uuid::Uuid::new_v4().simple().to_string();
        let mut cmd = command(executable);
        cmd.arg("-u")
            .arg(dir.join("server.py"))
            .arg("--parent")
            .arg(std::process::id().to_string())
            .env("TRACEON_SESSION", &token)
            .env("TRACEON_DATA_DIR", &root)
            .env("PYTHONUTF8", "1")
            .env("HF_HOME", root.join("cache/huggingface"))
            .env("PYTHONDONTWRITEBYTECODE", "1")
            .env_remove("PYTHONPATH")
            .env("HF_HUB_DISABLE_TELEMETRY", "1");
        if !cfg!(debug_assertions) {
            cmd.env_remove("TRACEON_DEV_MOCK");
        }
        let (log, log_path) = open_log(&root)?;
        let mut child = cmd
            .stdout(Stdio::piped())
            .stderr(log)
            .spawn()
            .map_err(err)?;
        let stdout = child.stdout.take().ok_or("Sidecar stdout")?;
        let (tx, rx) = mpsc::sync_channel(1);
        std::thread::spawn(move || {
            for line in BufReader::new(stdout)
                .lines()
                .map_while(std::result::Result::ok)
            {
                if let Some(port) = line
                    .strip_prefix("READY port=")
                    .and_then(|s| s.parse::<u16>().ok())
                {
                    let _ = tx.try_send(port);
                }
            }
        });
        let mut proc = Process {
            child,
            session: Session { port: 0, token },
        };
        let deadline = Instant::now() + Duration::from_secs(90);
        proc.session.port = loop {
            if service.1.load(Ordering::Acquire) {
                return Err("工作台正在退出".into());
            }
            match rx.recv_timeout(Duration::from_millis(120)) {
                Ok(port) => break port,
                Err(mpsc::RecvTimeoutError::Timeout)
                    if Instant::now() < deadline
                        && proc.child.try_wait().map_err(err)?.is_none() =>
                {
                    continue
                }
                _ => return Err(format!("推理服务启动失败，日志位于 {}", log_path.display())),
            }
        };
        if !health(&proc.session) {
            return Err("本地推理服务未通过健康检查。".into());
        }
        let info = proc.session.clone();
        *state = Some(proc);
        Ok(info)
    })
    .await
    .map_err(err)?
}
pub fn shutdown(app: &AppHandle) {
    let service = app.state::<Service>();
    service.1.store(true, Ordering::Release);
    if let Ok(mut process) = service.0.lock() {
        process.take();
    };
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::os::windows::fs::OpenOptionsExt;

    #[test]
    fn exclusively_locked_log_does_not_block_a_new_service() {
        let dir = std::env::temp_dir().join(format!("traceon-log-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&dir).unwrap();
        let primary = dir.join("sidecar.log");
        let exclusive = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .share_mode(0)
            .open(&primary)
            .unwrap();
        let (mut alternate, path) = open_log(&dir).unwrap();
        assert_ne!(path, primary);
        alternate.write_all(b"new session").unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"new session");
        drop(alternate);
        drop(exclusive);
        assert_eq!(open_log(&dir).unwrap().1, primary);
        std::fs::remove_file(&path).unwrap();
        std::fs::remove_file(&primary).unwrap();
        std::fs::remove_dir(&dir).unwrap();
    }
}
