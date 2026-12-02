$ErrorActionPreference = "Stop"
$env:CARGO_HOME = "E:\_RUST\cargo"
$env:RUSTUP_HOME = "E:\_RUST\rustup"

$vsWhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$hasMsvc = $false
if (Test-Path $vsWhere) {
    $vsPath = & $vsWhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($vsPath) { $hasMsvc = $true }
}

if ($hasMsvc -and (Test-Path "E:\_RUST\rustup\toolchains\stable-x86_64-pc-windows-msvc\bin\cargo.exe")) {
    Write-Host "Building standalone single-file EXE using MSVC toolchain..."
    $rustBin = "E:\_RUST\rustup\toolchains\stable-x86_64-pc-windows-msvc\bin"
    $env:PATH = "$rustBin;$env:PATH"
    pnpm tauri build --no-bundle --target x86_64-pc-windows-msvc
} else {
    Write-Host "Building using GNU toolchain..."
    $rustBin = "E:\_RUST\rustup\toolchains\stable-x86_64-pc-windows-gnu\bin"
    $mingwPkg = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Directory -Filter "BrechtSanders.WinLibs*" -ErrorAction SilentlyContinue | Select-Object -First 1
    $mingwBin = if ($mingwPkg) { Join-Path $mingwPkg.FullName "mingw64\bin" } else { "" }
    if ($mingwBin -and (Test-Path $mingwBin)) {
        $env:PATH = "$rustBin;$mingwBin;$env:PATH"
    } else {
        $env:PATH = "$rustBin;$env:PATH"
    }
    pnpm tauri build --no-bundle
}
