#Requires -Version 7.0
# Only -Apply changes shortcuts or switches the local installation. Never run in CI.
[CmdletBinding()]
param([switch]$Apply, [switch]$StageOnly)
$ErrorActionPreference = 'Stop'
if ($StageOnly -and !$Apply) { throw '-StageOnly 仅可配合 -Apply 使用。' }
if (!$IsWindows -or $env:VIBETOOL_HOME -or $env:VIBETOOL_DB -or $env:ELECTRON_RUN_AS_NODE) {
  throw '请从正常的 Windows 桌面环境执行，不能用测试工作区验收本机入口。'
}
$root = Split-Path -LiteralPath $PSScriptRoot
$version = (Get-Content -Raw -LiteralPath "$root\package.json" | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw '请检查应用版本。' }
$arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
$release = Join-Path $root 'release'
$name = "VibeTool-win32-$arch"
$target = "$release\$version\$name"
$stable = "$release\$name"
$exe = "$stable\VibeTool.exe"
$runtime = "$env:APPDATA\VibeTool\runtime.json"
$links = [ordered]@{
  Desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'VibeTool.lnk'
  StartMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'VibeTool.lnk'
  Taskbar = "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\VibeTool.lnk"
}
$wsh = New-Object -ComObject WScript.Shell
$shell = New-Object -ComObject Shell.Application
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$out = "$release\entry-checks\$version-$stamp"
$report = [ordered]@{version=$version; apply=$Apply.IsPresent; stageOnly=$StageOnly.IsPresent; target=$target; stable=$stable; links=$links; passed=$false}
function Assert-VibeToolEntry($ok, [string]$message) { if (!$ok) { throw $message } }

function Test-VibeToolIndex {
  # Inspect the existing pin and Explorer's resolved targets without writing the registry.
  $apps = @($shell.NameSpace('shell:AppsFolder').Items() | Where-Object Name -eq 'VibeTool')
  if (!$apps.Count) { return $false }
  foreach ($app in $apps) {
    if ($app.ExtendedProperty('System.Link.TargetParsingPath') -ne $exe) { return $false }
  }
  $pin = $shell.NameSpace((Split-Path -LiteralPath $links.Taskbar)).ParseName('VibeTool.lnk')
  if (!$pin -or $pin.GetLink.Path -ne $exe) { return $false }
  $cache = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Taskband'
  $indexes = @{}
  foreach ($field in 'Favorites','FavoritesResolve') {
    $bytes = $cache.$field
    if (!$bytes) { continue }
    foreach ($offset in 0,1) {
      $text = [Text.Encoding]::Unicode.GetString($bytes,$offset,$bytes.Length-$offset)
      # Explorer can store an AppUserModelID instead of an executable after resolving the Start link.
      if ($text.Contains('VibeTool.lnk') -and $text.Contains('electron.app.VibeTool') -and
          'electron.app.VibeTool' -in $apps.Path) { $indexes[$field] = 'electron.app.VibeTool' }
      foreach ($match in [regex]::Matches($text,'(?i)[a-z]:\\[^\x00-\x1f:*?"<>|]{1,1024}\\VibeTool\.exe')) {
        if ($match.Value -ne $exe) { return $false }
        $indexes[$field] = $match.Value
      }
    }
    if (!$indexes[$field]) { return $false }
  }
  $report.pinnedTargets = $indexes
  return $indexes.Count -gt 0
}

function Test-VibeToolRuntime {
  if (!(Test-Path -LiteralPath $runtime)) { return $false }
  $info = Get-Content -Raw -LiteralPath $runtime | ConvertFrom-Json
  $process = Get-Process -Id $info.pid -ErrorAction SilentlyContinue
  if (!$process -or $info.version -ne $version -or $process.Path -notin @($exe,"$target\VibeTool.exe") -or
      $info.origin -notmatch '^http://127\.0\.0\.1:\d+$') { return $false }
  try {
    $response = Invoke-WebRequest -Uri $info.origin -NoProxy -MaximumRedirection 0 -TimeoutSec 3
    if ($response.StatusCode -ne 200 -or $response.Content -notmatch '<title>VibeTool</title>') { return $false }
    $report.runtime = @{version=$info.version; process=$process.Id; executable=$process.Path}
    return $true
  } catch { return $false }
}

function Invoke-VibeToolProbe([string]$key) {
  $link = $wsh.CreateShortcut($links[$key])
  Assert-VibeToolEntry ($link.TargetPath -eq $exe -and !$link.Arguments -and $link.WorkingDirectory -eq $stable -and
    $link.IconLocation -eq "$exe,0") "$key 目标、参数、工作目录或图标不一致。"
  $previous = $env:VIBETOOL_ENTRY_RESULT
  try {
    $env:ELECTRON_RUN_AS_NODE = '1'
    $env:VIBETOOL_ENTRY_RESULT = "$out\$key.json"
    $probe = Start-Process -FilePath $links[$key] -ArgumentList ('"' + $PSScriptRoot + '\windows-probe.cjs"') -WindowStyle Hidden -PassThru
    Assert-VibeToolEntry ($probe -and $probe.WaitForExit(10000) -and $probe.ExitCode -eq 0) "$key 探针启动失败。"
    $result = Get-Content -LiteralPath $env:VIBETOOL_ENTRY_RESULT -Raw | ConvertFrom-Json
    Assert-VibeToolEntry ($result.productName -eq 'VibeTool' -and $result.version -eq $version -and
      $result.executable -eq "$target\VibeTool.exe") "$key 实际启动了其他版本。"
    $report[$key] = $result
    Write-Host "$key => $($result.executable)"
  } finally {
    $env:ELECTRON_RUN_AS_NODE = $null
    $env:VIBETOOL_ENTRY_RESULT = $previous
  }
}

function Set-VibeToolEntries {
  $old = Get-Item -LiteralPath $stable -Force
  Assert-VibeToolEntry ($old.LinkType -eq 'Junction' -and $old.FullName -eq $stable -and
    $old.LinkTarget -match ('^'+[regex]::Escape($release)+'\\\d+\.\d+\.\d+\\'+$name+'$')) '仅支持已配置的本库版本目录联接，不替换真实安装目录。'
  $report.previous = $old.LinkTarget
  if ($old.LinkTarget -ne $target) {
    $running = @(Get-Process -Name VibeTool -ErrorAction SilentlyContinue)
    if ($running.Count) {
      # Never redirect paths that a running application could use to load more files.
      Assert-VibeToolEntry $StageOnly '后台仍在运行。保存工作、结束录屏和草稿后从托盘正常退出，再执行更新。'
      $oldExe = Join-Path $old.LinkTarget 'VibeTool.exe'
      $info = Get-Content -Raw -LiteralPath $runtime | ConvertFrom-Json
      Assert-VibeToolEntry ($info.pid -in $running.Id -and $info.version -eq (Get-Item -LiteralPath $oldExe).VersionInfo.ProductVersion -and
        !($running | Where-Object { $_.Path -ne $oldExe })) '后台可能依赖共用目录，不能预先切换。'
      $report.pendingRuntime = $info.version
    }
  }
  foreach ($key in $links.Keys) {
    $file = $links[$key]
    $existing = $wsh.CreateShortcut($file)
    Assert-VibeToolEntry ((Split-Path -Leaf $existing.TargetPath) -eq 'VibeTool.exe' -and !$existing.Arguments) "$key 不是标准的 VibeTool 入口，请保留并人工核对。"
    Copy-Item -LiteralPath $file -Destination "$out\$key.lnk.bak"
    Assert-VibeToolEntry ((Get-FileHash -LiteralPath $file).Hash -eq (Get-FileHash -LiteralPath "$out\$key.lnk.bak").Hash) "$key 备份失败。"
  }
  Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class VibeToolEntryNotify {
  [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
  static extern void SHChangeNotify(int evt,uint flags,string path,IntPtr unused);
  public static void Changed(string path) { SHChangeNotify(0x2000,0x1005,path,IntPtr.Zero); }
}
"@
  if ($old.LinkTarget -ne $target) {
    $prev = "$stable.previous-$stamp"
    $next = "$stable.next-$stamp"
    foreach ($path in $stable,$prev,$next) {
      Assert-VibeToolEntry ((Split-Path -LiteralPath ([IO.Path]::GetFullPath($path))) -eq $release) '目录超出 release。'
    }
    $report.rollbackLink = $prev
    $new = New-Item -ItemType Junction -Path $next -Target $target
    Assert-VibeToolEntry ($new.LinkTarget -eq $target -and (Get-Item -LiteralPath "$next\VibeTool.exe").VersionInfo.ProductVersion -eq $version) '暂存联接校验失败。'
    Rename-Item -LiteralPath $stable -NewName (Split-Path -Leaf $prev)
    try { Rename-Item -LiteralPath $next -NewName $name }
    catch {
      if (!(Test-Path -LiteralPath $stable)) { Rename-Item -LiteralPath $prev -NewName $name }
      throw
    }
  }
  foreach ($file in $links.Values) {
    $link = $wsh.CreateShortcut($file)
    $link.TargetPath = $exe
    $link.WorkingDirectory = $stable
    $link.IconLocation = "$exe,0"
    $link.Save()
    [VibeToolEntryNotify]::Changed($file)
  }
}

foreach ($dir in $release,"$release\$version",$target) {
  $item = Get-Item -LiteralPath $dir -Force
  Assert-VibeToolEntry ($item.PSIsContainer -and !$item.LinkType -and $item.FullName -eq $dir) '版本包必须位于真实的 release 目录内。'
}
New-Item -ItemType Directory -Path $out | Out-Null
Write-Host "检查记录 $out"
try {
  $package = Get-Content -Raw -LiteralPath "$target\resources\app\package.json" | ConvertFrom-Json
  $binary = (Get-Item -LiteralPath "$target\VibeTool.exe").VersionInfo
  Assert-VibeToolEntry ($package.version -eq $version -and $binary.ProductVersion -eq $version -and $binary.ProductName -eq 'VibeTool') '程序包与源码版本不一致。'
  foreach ($key in $links.Keys) {
    Assert-VibeToolEntry (Test-Path -LiteralPath $links[$key] -PathType Leaf) "缺少 $key 入口，未擅自固定或新增。"
  }
  foreach ($pair in @(@("$target\vibetool.cmd","$root\desktop\vibetool.cmd"), @("$target\resources\app\bin\vibetool.js","$root\bin\vibetool.js"))) {
    Assert-VibeToolEntry ((Get-FileHash -LiteralPath $pair[0]).Hash -eq (Get-FileHash -LiteralPath $pair[1]).Hash) '命令行文件与本次源码不一致。'
  }
  if ($Apply) { Set-VibeToolEntries }
  $current = Get-Item -LiteralPath $stable -Force
  Assert-VibeToolEntry ($current.LinkType -eq 'Junction' -and $current.LinkTarget -eq $target) "默认安装入口没有指向 $version。"
  $report.defaultApp = (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion
  Assert-VibeToolEntry ($report.defaultApp -eq $version) '默认程序版本错误。'
  foreach ($key in $links.Keys) { Invoke-VibeToolProbe $key }
  $help = & "$stable\vibetool.cmd" help
  Assert-VibeToolEntry ($LASTEXITCODE -eq 0 -and ($help -match 'vibetool quotes') -and ($help -match 'vibetool get-many')) '命令行功能检查失败。'
  $report.cli = $version
  for ($i=0; $i -lt 10; $i++) {
    $report.explorer = Test-VibeToolIndex
    if ($report.explorer) { break }
    Start-Sleep -Milliseconds 500
  }
  Assert-VibeToolEntry $report.explorer '开始菜单或任务栏索引未能确认新版。'
  if ($StageOnly) {
    $report.entriesReady = $true
    throw '磁盘入口已验证，仍待实际后台生效。安全退出旧版后执行 windows:update 和 windows:verify。'
  }
  if ($Apply -and !(Get-Process -Name VibeTool -ErrorAction SilentlyContinue)) {
    # Interactive desktop application, after all probes succeeded.
    Start-Process -FilePath $links.Desktop
  }
  for ($i=0; $i -lt 60; $i++) {
    if (Test-VibeToolRuntime) { break }
    if (!$Apply) { break }
    Start-Sleep -Milliseconds 300
  }
  Assert-VibeToolEntry $report.runtime '入口检查通过，但运行中的桌面后台还未确认新版。请安全重开后执行 windows:verify。'
  $report.passed = $true
  Write-Host "VibeTool $version 全部入口、系统索引和运行中的后台已核对。"
} catch {
  $report.error = $_.Exception.Message
  throw
} finally {
  $report | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 -LiteralPath "$out\result.json"
}
