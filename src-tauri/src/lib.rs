use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use serde::{Deserialize, Serialize};
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, Theme, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

/// 与 Electron 版保持一致：超过 8 MB 的文本文件不在编辑器里打开。
const MAX_TEXT_BYTES: u64 = 8 * 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 32 * 1024 * 1024;
const MARKDOWN_EXTENSIONS: [&str; 5] = ["md", "markdown", "mdown", "mkd", "txt"];

#[derive(Default)]
struct PendingPaths(Mutex<Vec<String>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileContent {
    path: String,
    name: String,
    content: String,
    mtime: f64,
}

#[derive(Serialize)]
struct WriteResult {
    mtime: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveResult {
    path: String,
    name: String,
    mtime: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveAsOptions {
    default_name: String,
    content: String,
}

fn file_name(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "未命名.md".to_string())
}

fn mtime_ms(metadata: &std::fs::Metadata) -> f64 {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as f64)
        .unwrap_or(0.0)
}

/// 先写临时文件再 rename，避免写到一半崩溃时留下截断的文档。
fn write_atomic(path: &Path, content: &str) -> std::io::Result<()> {
    let temp_path = path.with_file_name(format!(
        ".{}.{}.tmp",
        path.file_name()
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| "inkdown".to_string()),
        uuid::Uuid::new_v4()
    ));
    let result = (|| {
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
        std::fs::rename(&temp_path, path)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temp_path);
    }
    result
}

fn read_as_file_content(path: &Path) -> Result<FileContent, String> {
    let metadata = std::fs::metadata(path).map_err(|_| format!("找不到文件：{}", path.display()))?;
    if !metadata.is_file() {
        return Err(format!("不是文件：{}", path.display()));
    }
    if metadata.len() > MAX_TEXT_BYTES {
        return Err(format!(
            "文件超过 {} MB，暂不支持在编辑器中打开。",
            MAX_TEXT_BYTES / 1024 / 1024
        ));
    }
    let content = std::fs::read_to_string(path).map_err(|error| format!("读取文件失败：{}", error))?;
    Ok(FileContent {
        path: path.to_string_lossy().to_string(),
        name: file_name(path),
        content,
        mtime: mtime_ms(&metadata),
    })
}

fn is_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| {
            MARKDOWN_EXTENSIONS.contains(&extension.to_ascii_lowercase().as_str())
        })
        .unwrap_or(false)
}

fn markdown_args(args: &[String]) -> Vec<String> {
    args.iter()
        .map(PathBuf::from)
        .filter(|path| path.is_file() && is_markdown(path))
        .map(|path| path.to_string_lossy().to_string())
        .collect()
}

/// 双击文件或再次唤起应用时，前端可能还没挂载，先缓存并广播一次。
fn push_open_paths(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    #[cfg(debug_assertions)]
    eprintln!("广播 open-paths: {paths:?}");
    if let Some(state) = app.try_state::<PendingPaths>() {
        state.0.lock().unwrap().extend(paths.iter().cloned());
    }
    if let Err(error) = app.emit("open-paths", paths) {
        eprintln!("广播 open-paths 失败：{error}");
    }
}

#[tauri::command]
fn read_file(path: String) -> Result<FileContent, String> {
    #[cfg(debug_assertions)]
    eprintln!("read_file: {path}");
    read_as_file_content(Path::new(&path))
}

#[tauri::command]
fn write_file(path: String, content: String, expected: String) -> Option<WriteResult> {
    let target = Path::new(&path);
    let unchanged = std::fs::read_to_string(target)
        .map(|disk| disk == content)
        .unwrap_or(false);
    if !unchanged {
        let disk = std::fs::read_to_string(target).ok()?;
        if disk != expected {
            return None;
        }
        write_atomic(target, &content).ok()?;
    }
    let metadata = std::fs::metadata(target).ok()?;
    Some(WriteResult {
        mtime: mtime_ms(&metadata),
    })
}

#[tauri::command]
async fn open_files(app: AppHandle) -> Result<Vec<FileContent>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("打开 Markdown 文件")
        .add_filter("Markdown", &["md", "markdown", "mdown", "mkd"])
        .add_filter("文本文件", &["txt"])
        .blocking_pick_files();
    let Some(files) = picked else {
        return Ok(Vec::new());
    };
    let mut contents = Vec::new();
    for file in files {
        let path = file.into_path().map_err(|error| error.to_string())?;
        contents.push(read_as_file_content(&path)?);
    }
    Ok(contents)
}

#[tauri::command]
async fn save_as(app: AppHandle, options: SaveAsOptions) -> Result<Option<SaveResult>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title("保存 Markdown 文件")
        .set_file_name(&options.default_name)
        .add_filter("Markdown", &["md"]);
    if let Ok(documents) = app.path().document_dir() {
        dialog = dialog.set_directory(documents);
    }
    let Some(target) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    let mut path = target.into_path().map_err(|error| error.to_string())?;
    if path.extension().is_none() {
        path.set_extension("md");
    }
    write_atomic(&path, &options.content).map_err(|error| format!("保存失败：{error}"))?;
    let metadata = std::fs::metadata(&path).map_err(|error| error.to_string())?;
    Ok(Some(SaveResult {
        path: path.to_string_lossy().to_string(),
        name: file_name(&path),
        mtime: mtime_ms(&metadata),
    }))
}

#[tauri::command]
fn read_image(document: String, src: String) -> Result<String, String> {
    let base = Path::new(&document)
        .parent()
        .ok_or_else(|| "无法定位图片所在目录。".to_string())?;
    let decoded = percent_encoding::percent_decode_str(&src)
        .decode_utf8_lossy()
        .trim_start_matches("./")
        .to_string();
    let path = base.join(decoded);
    let metadata = std::fs::metadata(&path).map_err(|_| format!("找不到图片：{}", path.display()))?;
    if metadata.len() > MAX_IMAGE_BYTES {
        return Err("图片超过 32 MB，无法预览。".to_string());
    }
    let bytes = std::fs::read(&path).map_err(|error| error.to_string())?;
    let mime = match path
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| extension.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("bmp") => "image/bmp",
        Some("avif") => "image/avif",
        _ => "application/octet-stream",
    };
    Ok(format!("data:{mime};base64,{}", BASE64.encode(bytes)))
}

#[tauri::command]
fn show_in_folder(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("找不到文件：{path}"));
    }
    opener::reveal(target).map_err(|error| error.to_string())
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    let allowed = lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("mailto:");
    if !allowed {
        return Err(format!("不支持打开该链接：{url}"));
    }
    opener::open(url).map_err(|error| error.to_string())
}

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.is_absolute() {
        return Err("只能打开绝对路径。".to_string());
    }
    if !target.exists() {
        return Err(format!("找不到文件：{path}"));
    }
    opener::open(target).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_theme(window: WebviewWindow, theme: String) -> Result<(), String> {
    let next = match theme.as_str() {
        "dark" => Some(Theme::Dark),
        "light" => Some(Theme::Light),
        _ => None,
    };
    window.set_theme(next).map_err(|error| error.to_string())
}

#[tauri::command]
fn take_pending_open_paths(state: tauri::State<PendingPaths>) -> Vec<String> {
    let mut paths = state.0.lock().unwrap();
    #[cfg(debug_assertions)]
    eprintln!("前端已挂载，取走 {} 个待打开路径", paths.len());
    std::mem::take(&mut *paths)
}

fn build_menu(app: &tauri::App) -> tauri::Result<()> {
    let new_document = MenuItemBuilder::with_id("file:new", "新建文档")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let open_document = MenuItemBuilder::with_id("file:open", "打开…")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let save_document = MenuItemBuilder::with_id("file:save", "保存")
        .accelerator("CmdOrCtrl+S")
        .build(app)?;
    let save_document_as = MenuItemBuilder::with_id("file:save-as", "另存为…")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let reveal = MenuItemBuilder::with_id("file:show-in-folder", "在 Finder 中显示").build(app)?;
    let reload = MenuItemBuilder::with_id("view:reload", "重新加载")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;

    let file_menu = SubmenuBuilder::new(app, "文件")
        .item(&new_document)
        .item(&open_document)
        .separator()
        .item(&save_document)
        .item(&save_document_as)
        .item(&reveal)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, Some("关闭窗口"))?)
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, "编辑")
        .item(&PredefinedMenuItem::undo(app, Some("撤销"))?)
        .item(&PredefinedMenuItem::redo(app, Some("重做"))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some("剪切"))?)
        .item(&PredefinedMenuItem::copy(app, Some("复制"))?)
        .item(&PredefinedMenuItem::paste(app, Some("粘贴"))?)
        .separator()
        .item(&PredefinedMenuItem::select_all(app, Some("全选"))?)
        .build()?;

    let view_menu = SubmenuBuilder::new(app, "视图").item(&reload).build()?;

    let window_menu = SubmenuBuilder::new(app, "窗口")
        .item(&PredefinedMenuItem::minimize(app, Some("最小化"))?)
        .item(&PredefinedMenuItem::fullscreen(app, Some("全屏"))?)
        .build()?;

    let app_menu = SubmenuBuilder::new(app, "Inkdown Tauri")
        .item(&PredefinedMenuItem::about(
            app,
            Some("关于 Inkdown Tauri"),
            None,
        )?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some("隐藏 Inkdown Tauri"))?)
        .item(&PredefinedMenuItem::hide_others(app, Some("隐藏其他"))?)
        .item(&PredefinedMenuItem::show_all(app, Some("显示全部"))?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, Some("退出 Inkdown Tauri"))?)
        .build()?;

    let menu = MenuBuilder::new(app)
        .item(&app_menu)
        .item(&file_menu)
        .item(&edit_menu)
        .item(&view_menu)
        .item(&window_menu)
        .build()?;
    app.set_menu(menu)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let paths = markdown_args(&argv);
            if paths.is_empty() {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_focus();
                }
            } else {
                push_open_paths(app, paths);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(PendingPaths::default())
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            open_files,
            save_as,
            read_image,
            show_in_folder,
            open_external,
            open_path,
            set_theme,
            take_pending_open_paths
        ])
        .setup(|app| {
            build_menu(app)?;
            let args: Vec<String> = std::env::args().skip(1).collect();
            let paths = markdown_args(&args);
            if !paths.is_empty() {
                if let Some(state) = app.try_state::<PendingPaths>() {
                    state.0.lock().unwrap().extend(paths);
                }
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == "view:reload" {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval("window.location.reload()");
                }
                return;
            }
            let _ = app.emit("menu-action", id.to_string());
        })
        .build(tauri::generate_context!())
        .expect("启动 Inkdown Tauri 失败");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Opened { urls } = event {
            let paths = urls
                .iter()
                .filter_map(|url| url.to_file_path().ok())
                .filter(|path| is_markdown(path))
                .map(|path| path.to_string_lossy().to_string())
                .collect();
            push_open_paths(app_handle, paths);
        }
    });
}
