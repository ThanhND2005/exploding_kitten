use std::{env, fmt::Write, fs, path::Path};

fn embed(dir: &Path, code: &mut String) {
    for file in fs::read_dir(dir).unwrap() {
        let path = file.unwrap().path();
        if path.is_dir() {
            embed(&path, code);
            continue;
        }
        let mime = match path.extension().and_then(|s| s.to_str()) {
            Some("html") => "text/html; charset=utf-8",
            Some("css") => "text/css",
            Some("js") => "text/javascript",
            Some("svg") => "image/svg+xml",
            Some("webp") => "image/webp",
            Some("ttf") => "font/ttf",
            Some("wav") => "audio/wav",
            Some("txt") => "text/plain; charset=utf-8",
            _ => continue,
        };
        let url = format!("/{}", path.strip_prefix("dist").unwrap().display()).replace('\\', "/");
        let source = path.canonicalize().unwrap();
        writeln!(code, "{url:?} => ({mime:?}, include_bytes!({source:?})),").unwrap();
    }
}

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    if env::var_os("CARGO_FEATURE_PORTABLE").is_none() {
        return;
    }
    println!("cargo:rerun-if-changed=dist");
    assert!(
        Path::new("dist/index.html").exists(),
        "Run npm run build first"
    );
    let mut code = String::from("match path {\n");
    embed(Path::new("dist"), &mut code);
    code.push_str("_ => return StatusCode::NOT_FOUND.into_response(),\n}");
    let out = env::var_os("OUT_DIR").unwrap();
    fs::write(Path::new(&out).join("assets.rs"), code).unwrap();
}
