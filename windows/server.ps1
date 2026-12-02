param([int]$Port = 8080)
$ErrorActionPreference = 'Stop'
if ($Port -lt 1024 -or $Port -gt 65535) { throw 'Port must be between 1024 and 65535.' }
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Port $Port"
    exit
}
$root = Split-Path $PSScriptRoot -Parent
$rule = "KS54-Constructor-$Port"
$listener = $null
$addedRule = $false
try {
    # Serve only the application's public files, never arbitrary local paths.
    $files = @('index.html','app.js','style.css','theme.js','learning.js','assignments.js','reference-theme.css','logo.png')
    $assets = New-Object 'System.Collections.Generic.Dictionary[string,byte[]]'
    foreach ($file in $files) { $assets.Add('/' + $file, [IO.File]::ReadAllBytes((Join-Path $root $file))) }
    Add-Type -TypeDefinition @'
using System;
using System.Net;
using System.Collections.Generic;
using System.Threading;
public static class KS54Server {
    public static void Serve(HttpListenerContext context, Dictionary<string, byte[]> assets) {
        ThreadPool.QueueUserWorkItem(_ => {
            try {
                var request = context.Request;
                var response = context.Response;
                if (request.HttpMethod != "GET" && request.HttpMethod != "HEAD") {
                    response.StatusCode = 405; response.Headers["Allow"] = "GET, HEAD"; return;
                }
                string path = request.Url.AbsolutePath;
                if (path == "/") path = "/index.html";
                byte[] data;
                if (!assets.TryGetValue(path, out data)) { response.StatusCode = 404; return; }
                response.ContentType = path.EndsWith(".html") ? "text/html; charset=utf-8" :
                    path.EndsWith(".css") ? "text/css; charset=utf-8" :
                    path.EndsWith(".js") ? "application/javascript; charset=utf-8" : "image/png";
                response.Headers["X-Content-Type-Options"] = "nosniff";
                response.Headers["Cache-Control"] = "no-cache";
                response.ContentLength64 = data.Length;
                if (request.HttpMethod == "GET") response.OutputStream.Write(data, 0, data.Length);
            } catch (Exception) { /* A disconnected browser must not stop the server. */ }
            finally { context.Response.Close(); }
        });
    }
}
'@
    $listener = New-Object System.Net.HttpListener
    $listener.Prefixes.Add("http://+:$Port/")
    $listener.Start()
    if (-not (Get-NetFirewallRule -Name $rule -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -Name $rule -DisplayName "KS54 Constructor LAN ($Port)" -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -RemoteAddress LocalSubnet -Profile Private,Domain | Out-Null
        $addedRule = $true
    }
    Write-Host "KS54 server running. Keep this window open. Ctrl+C stops the server." -ForegroundColor Green
    Write-Host "On this PC: http://localhost:$Port/"
    Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.IPAddress -notlike '169.254.*' } | ForEach-Object { Write-Host "LAN address: http://$($_.IPAddress):$Port/" -ForegroundColor Cyan }
    Write-Host 'Other PCs must be on the same LAN. Firewall access is limited to Private/Domain networks.'
    Start-Process "http://localhost:$Port/"
    while ($listener.IsListening) {
        $pending = $listener.GetContextAsync()
        while (-not $pending.Wait(250)) { }
        [KS54Server]::Serve($pending.Result, $assets)
    }
} catch {
    Write-Host "Server failed: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'Check administrator access, firewall policy, and whether port 8080 is already in use.'
    Read-Host 'Press Enter to close'
} finally {
    if ($listener) { $listener.Close() }
    if ($addedRule) { Remove-NetFirewallRule -Name $rule -ErrorAction SilentlyContinue }
}
