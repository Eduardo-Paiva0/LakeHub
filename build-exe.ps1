# Gera o executável standalone otimizado do LakeHub (com a interface embutida, sem terminal e sem Vite).
# Copia o LakeHub.exe e a WebView2Loader.dll para a raiz do projeto ao finalizar.
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$mingwBin = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages") -Filter "gcc.exe" -Recurse -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty DirectoryName

if ($cargoBin -and (Test-Path $cargoBin)) {
    $env:Path = "$cargoBin;$env:Path"
}
if ($mingwBin -and (Test-Path $mingwBin)) {
    $env:Path = "$mingwBin;$env:Path"
}

npx tauri build --no-bundle -f custom-protocol -- --offline
if ($LASTEXITCODE -eq 0) {
    Copy-Item "src-tauri\target\release\lakehub.exe" ".\LakeHub.exe" -Force
    if (Test-Path "src-tauri\target\release\WebView2Loader.dll") {
        Copy-Item "src-tauri\target\release\WebView2Loader.dll" ".\WebView2Loader.dll" -Force
    }
    Write-Host "Pronto! LakeHub.exe atualizado na pasta raiz do projeto." -ForegroundColor Green
}
