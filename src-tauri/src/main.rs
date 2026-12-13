// BIDORA 데스크톱 셸: 로컬 DB 파일 읽기/쓰기, 내보내기 저장, 탐색기 열기만 담당한다.
// 외부 발송·투찰·결제 기능은 없다. 네트워크는 tauri-plugin-http 로 apis.data.go.kr 만 허용(capabilities).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

/// 여러 창의 저장 요청을 한 줄로 세운다(같은 파일 동시 쓰기 방지)
static WRITE_LOCK: Mutex<()> = Mutex::new(());
static TMP_SEQ: AtomicU64 = AtomicU64::new(0);

/// .bak 으로 옮겨도 되는 정상 본인지(JSON 파싱 가능) — 손상본이 정상 백업을 덮지 않게
fn is_json_file(p: &Path) -> bool {
    fs::read_to_string(p).ok().map_or(false, |t| serde_json::from_str::<serde_json::Value>(&t).is_ok())
}

fn valid_db_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !name.contains("..")
        && (name.ends_with(".json") || name.ends_with(".json.bak"))
}

fn data_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn export_path(app: &AppHandle) -> Result<PathBuf, String> {
    let docs = app.path().document_dir().map_err(|e| e.to_string())?;
    let dir = docs.join("BIDORA").join("내보내기");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// 원자적 쓰기: 같은 폴더의 임시 파일에 쓰고 flush 후 교체
fn atomic_write(target: &Path, text: &str) -> Result<(), String> {
    // 요청마다 고유한 임시 파일(창 여러 개가 같은 tmp 를 쓰지 않게)
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = target.with_extension(format!("{}-{}.tmp", std::process::id(), seq));
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

#[tauri::command]
fn data_dir(app: AppHandle) -> Result<String, String> {
    Ok(data_path(&app)?.to_string_lossy().into_owned())
}

#[tauri::command]
fn db_read(app: AppHandle, name: String) -> Result<Option<String>, String> {
    if !valid_db_name(&name) {
        return Err(format!("허용되지 않는 파일 이름: {name}"));
    }
    let p = data_path(&app)?.join(&name);
    if !p.exists() {
        return Ok(None);
    }
    fs::read_to_string(&p).map(Some).map_err(|e| e.to_string())
}

#[tauri::command]
fn db_write(app: AppHandle, name: String, text: String) -> Result<(), String> {
    if !valid_db_name(&name) || name.ends_with(".bak") {
        return Err(format!("허용되지 않는 파일 이름: {name}"));
    }
    if serde_json::from_str::<serde_json::Value>(&text).is_err() {
        return Err("저장할 내용이 올바른 JSON 이 아닙니다".into());
    }
    let _guard = WRITE_LOCK.lock().map_err(|_| "저장 잠금 오류".to_string())?;
    let dir = data_path(&app)?;
    let p = dir.join(&name);
    if p.exists() && is_json_file(&p) {
        // 직전 정상 본만 .bak 으로 보관(손상본은 백업을 덮지 않음)
        fs::copy(&p, dir.join(format!("{name}.bak"))).map_err(|e| e.to_string())?;
    }
    atomic_write(&p, &text)
}

fn safe_file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { '_' } else { c })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').to_string();
    if trimmed.is_empty() { "내보내기.txt".into() } else { trimmed.chars().take(120).collect() }
}

#[tauri::command]
fn save_export(app: AppHandle, name: String, text: String) -> Result<String, String> {
    let dir = export_path(&app)?;
    let file = safe_file_name(&name);
    let base = Path::new(&file);
    let stem = base.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "내보내기".into());
    let ext = base.extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
    // 기존 파일을 덮어쓰지 않는다
    let mut p = dir.join(&file);
    let mut n = 2;
    while p.exists() {
        p = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    atomic_write(&p, &text)?;
    Ok(p.to_string_lossy().into_owned())
}

#[tauri::command]
fn open_path(app: AppHandle, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let allowed = [data_path(&app)?, export_path(&app)?];
    let canon = p.canonicalize().map_err(|e| e.to_string())?;
    let ok = allowed.iter().any(|a| a.canonicalize().map(|a| canon.starts_with(a)).unwrap_or(false));
    if !ok {
        return Err("BIDORA 데이터·내보내기 폴더만 열 수 있습니다".into());
    }
    let mut cmd = std::process::Command::new("explorer.exe");
    if canon.is_file() {
        cmd.arg(format!("/select,{}", canon.display()));
    } else {
        cmd.arg(&canon);
    }
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![data_dir, db_read, db_write, save_export, open_path])
        .run(tauri::generate_context!())
        .expect("BIDORA 실행 오류");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn db_names() {
        assert!(valid_db_name("bidora-demo.json"));
        assert!(valid_db_name("bidora-live.json.bak"));
        assert!(!valid_db_name("../x.json"));
        assert!(!valid_db_name("a\\b.json"));
        assert!(!valid_db_name("x.txt"));
    }
    #[test]
    fn corrupt_main_is_not_backed_up() {
        let d = std::env::temp_dir().join(format!("bidora-test-{}", std::process::id()));
        fs::create_dir_all(&d).unwrap();
        let good = d.join("g.json");
        let bad = d.join("b.json");
        fs::write(&good, "{\"mode\":\"live\"}").unwrap();
        fs::write(&bad, "{bad").unwrap();
        assert!(is_json_file(&good));
        assert!(!is_json_file(&bad));
        assert!(valid_db_name("bidora-live-corrupt-20261214T0400.json"));
        let t = d.join("t.json");
        atomic_write(&t, "{}").unwrap();
        assert_eq!(fs::read_to_string(&t).unwrap(), "{}");
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn export_names() {
        assert_eq!(safe_file_name("a/b:c.csv"), "a_b_c.csv");
        assert_eq!(safe_file_name("  "), "내보내기.txt");
    }
}
