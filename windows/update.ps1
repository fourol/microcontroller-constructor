$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
try {
    Write-Host "Updating: $root" -ForegroundColor Cyan
    Read-Host 'Stop the server window first (Ctrl+C), then press Enter'
    if (Test-Path (Join-Path $root '.git')) {
        if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Git is not installed. Install Git for Windows to update this clone.' }
        $dirty = & git -C $root status --porcelain
        if ($LASTEXITCODE -ne 0) { throw 'Cannot read repository status.' }
        if ($dirty) { throw 'Local changes found. Commit or save them before updating.' }
        & git -C $root pull --ff-only
        if ($LASTEXITCODE -ne 0) { throw 'git pull failed. No forced reset was performed.' }
    } else {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $temp = Join-Path ([IO.Path]::GetTempPath()) ('KS54-update-' + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory $temp | Out-Null
        $zip = Join-Path $temp 'main.zip'
        Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/fourol/microcontroller-constructor/archive/refs/heads/main.zip' -OutFile $zip
        Expand-Archive -LiteralPath $zip -DestinationPath $temp
        $source = Join-Path $temp 'microcontroller-constructor-main'
        $files = @('index.html','app.js','style.css','theme.js','learning.js','assignments.js','reference-theme.css','logo.png','START-SERVER.cmd','UPDATE-WINDOWS.cmd','windows/server.ps1','windows/update.ps1')
        foreach ($file in $files) {
            if (-not (Test-Path (Join-Path $source $file))) { throw "Incomplete update: $file is missing." }
        }
        $backup = Join-Path $root ('backups\' + [DateTime]::Now.ToString('yyyyMMdd-HHmmss-fff'))
        foreach ($file in $files) {
            $target = Join-Path $root $file
            if (Test-Path $target) {
                $copy = Join-Path $backup $file
                New-Item -ItemType Directory -Force (Split-Path $copy -Parent) | Out-Null
                Copy-Item -LiteralPath $target -Destination $copy
            }
        }
        foreach ($file in $files) { Copy-Item -LiteralPath (Join-Path $source $file) -Destination (Join-Path $root $file) -Force }
        Write-Host "Previous files saved in: $backup"
    }
    Write-Host 'Update complete. Restart START-SERVER.cmd, then press Ctrl+F5 in client browsers.' -ForegroundColor Green
    Read-Host 'Press Enter to close'
} catch { Write-Host "Update failed: $($_.Exception.Message)" -ForegroundColor Red; Read-Host 'Press Enter to close'; exit 1 }
