$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$DestDir = Join-Path $RepoRoot "instaladores\windows"
New-Item -ItemType Directory -Force -Path $DestDir | Out-Null

Push-Location $RepoRoot
try {
    if (-not (Get-Command cargo-tauri -ErrorAction SilentlyContinue)) {
        Write-Host "tauri-cli nao encontrado. Instalando tauri-cli v2..."
        cargo install tauri-cli --version "=2.13.1" --locked
    }

    Write-Host "Gerando instaladores Windows (.exe NSIS e .msi WiX)..."
    cargo tauri build

    $NsisDir = Join-Path $RepoRoot "src-tauri\target\release\bundle\nsis"
    $MsiDir = Join-Path $RepoRoot "src-tauri\target\release\bundle\msi"
    $Copied = 0

    if (Test-Path $NsisDir) {
        Get-ChildItem -Path $NsisDir -Filter "*.exe" | ForEach-Object {
            Copy-Item -Path $_.FullName -Destination $DestDir -Force
            Write-Host "Copiado: $($_.Name) -> instaladores\windows\"
            $Copied++
        }
    }

    if (Test-Path $MsiDir) {
        Get-ChildItem -Path $MsiDir -Filter "*.msi" | ForEach-Object {
            Copy-Item -Path $_.FullName -Destination $DestDir -Force
            Write-Host "Copiado: $($_.Name) -> instaladores\windows\"
            $Copied++
        }
    }

    if ($Copied -eq 0) {
        throw "Nenhum instalador Windows (.exe ou .msi) foi encontrado apos o build."
    }

    Write-Host "Total de instaladores Windows copiados: $Copied"
}
finally {
    Pop-Location
}
