# Inicia o LakeHub em modo desenvolvimento (Tauri v2 + Vite com recarga automática)
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$mingwBin = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages") -Filter "gcc.exe" -Recurse -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty DirectoryName

if ($cargoBin -and (Test-Path $cargoBin)) {
    $env:Path = "$cargoBin;$env:Path"
}
if ($mingwBin -and (Test-Path $mingwBin)) {
    $env:Path = "$mingwBin;$env:Path"
}

npm run tauri dev
