$ErrorActionPreference = "Stop"
$env:CARGO_HOME = "E:\_RUST\cargo"
$env:RUSTUP_HOME = "E:\_RUST\rustup"

$rustBin = "E:\_RUST\rustup\toolchains\stable-x86_64-pc-windows-gnu\bin"
$mingwPkg = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Directory -Filter "BrechtSanders.WinLibs*" -ErrorAction SilentlyContinue | Select-Object -First 1
$mingwBin = if ($mingwPkg) { Join-Path $mingwPkg.FullName "mingw64\bin" } else { "" }

if ($mingwBin -and (Test-Path $mingwBin)) {
    $env:PATH = "$rustBin;$mingwBin;$env:PATH"
} else {
    $env:PATH = "$rustBin;$env:PATH"
}

pnpm tauri build
