fn main() {
    let mut attrs = tauri_build::Attributes::new();
    // Release builds ask for administrator (PawnIO needs it for fan control).
    // Debug builds stay unelevated so `tauri dev` works from a normal terminal.
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        attrs = attrs.windows_attributes(
            tauri_build::WindowsAttributes::new().app_manifest(include_str!("app.manifest")),
        );
    }
    println!("cargo:rerun-if-changed=app.manifest");
    tauri_build::try_build(attrs).expect("failed to run tauri build script");
}
