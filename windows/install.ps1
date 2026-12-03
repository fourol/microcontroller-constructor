$ErrorActionPreference = 'Stop'
try {
    $source = Split-Path $PSScriptRoot -Parent
    $target = Join-Path $env:LOCALAPPDATA 'KS54-Constructor'
    $files = @('index.html','app.js','style.css','theme.js','learning.js','assignments.js','reference-theme.css','logo.png','START-SERVER.cmd','UPDATE-WINDOWS.cmd','windows/server.ps1','windows/update.ps1')
    foreach ($file in $files) {
        if (-not (Test-Path (Join-Path $source $file))) { throw "Missing file: $file. Extract the whole ZIP before installing." }
    }
    New-Item -ItemType Directory -Force (Join-Path $target 'windows') | Out-Null
    foreach ($file in $files) {
        $from = Join-Path $source $file
        $to = Join-Path $target $file
        if ([IO.Path]::GetFullPath($from) -ne [IO.Path]::GetFullPath($to)) { Copy-Item -LiteralPath $from -Destination $to -Force }
    }
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'KS54 LAN Server.lnk'))
    $shortcut.TargetPath = Join-Path $target 'START-SERVER.cmd'
    $shortcut.WorkingDirectory = $target
    $shortcut.Description = 'Start the KS54 classroom server on port 8080'
    $shortcut.Save()
    $updateShortcut = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'KS54 Update.lnk'))
    $updateShortcut.TargetPath = Join-Path $target 'UPDATE-WINDOWS.cmd'
    $updateShortcut.WorkingDirectory = $target
    $updateShortcut.Save()
    Write-Host "Installed: $target" -ForegroundColor Green
    Write-Host 'Desktop shortcut created. Start it to run the server (administrator confirmation required).'
    Read-Host 'Press Enter to finish'
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; Read-Host 'Press Enter to close'; exit 1 }
