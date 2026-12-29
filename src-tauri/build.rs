fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "play_alarm",
                "send_notification",
                "save_backup_file",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
