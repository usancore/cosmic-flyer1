#[tauri::command]
fn app_info() -> String {
    "Cosmic Flyer v1.0 - Andromeda 2027 | Creado por Teite Studio Interactive".into()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![app_info])
        .run(tauri::generate_context!())
        .expect("error while running Cosmic Flyer v1.0 - Andromeda 2027");
}
