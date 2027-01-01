$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root 'src'
$desktop = Join-Path $root 'desktop'
$web = Join-Path $root 'web'
$build = Join-Path $root 'build'
$dist = Join-Path $root 'dist\ClassToolbox'
$sdk = Join-Path $root 'vendor\webview2\sdk'

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw "未找到 .NET Framework 编译器：$csc" }

$coreDll = Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.Core.dll'
$winFormsDll = Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.WinForms.dll'
$loaderDll = Join-Path $sdk 'runtimes\win-x64\native\WebView2Loader.dll'
foreach ($required in @($coreDll, $winFormsDll, $loaderDll, (Join-Path $sdk 'LICENSE.txt'))) {
    if (-not (Test-Path $required)) { throw "缺少构建依赖：$required。请重新执行依赖下载步骤。" }
}

New-Item -ItemType Directory -Force -Path $web, $build, $dist | Out-Null

Write-Host '[1/4] 同步网页版文件...'
if (Test-Path $web) { Remove-Item -LiteralPath $web -Recurse -Force }
Copy-Item -LiteralPath $src -Destination $web -Recurse -Force

Write-Host '[2/4] 生成内嵌网页资源包...'
$webZip = Join-Path $build 'ClassToolbox.Web.zip'
if (Test-Path $webZip) { Remove-Item -LiteralPath $webZip -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($web, $webZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)

Write-Host '[3/4] 编译桌面宿主（单文件，内嵌 WebView2 与网页资源）...'
$fw = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$references = @(
    (Join-Path $fw 'System.dll'),
    (Join-Path $fw 'System.Core.dll'),
    (Join-Path $fw 'System.Drawing.dll'),
    (Join-Path $fw 'System.Windows.Forms.dll'),
    (Join-Path $fw 'System.Web.Extensions.dll'),
    (Join-Path $fw 'System.IO.Compression.dll')
)
$sources = @(
    (Join-Path $desktop 'Program.cs'),
    (Join-Path $desktop 'HostConfig.cs'),
    (Join-Path $desktop 'Native.cs'),
    (Join-Path $desktop 'HostForm.cs'),
    (Join-Path $desktop 'AssemblyInfo.cs')
)
$exe = Join-Path $dist '班级工具箱.exe'
$icon = Join-Path $desktop 'app.ico'
$manifest = Join-Path $desktop 'app.manifest'
$arguments = @(
    '/nologo',
    '/target:winexe',
    '/platform:x64',
    '/optimize+',
    '/debug-',
    "/out:$exe",
    "/win32icon:$icon",
    "/win32manifest:$manifest",
    "/resource:$icon,ClassToolbox.Resources.app.ico",
    "/resource:$webZip,ClassToolbox.Resources.Web.zip",
    "/resource:$coreDll,ClassToolbox.Resources.WebView2.Core.dll",
    "/resource:$winFormsDll,ClassToolbox.Resources.WebView2.WinForms.dll",
    "/resource:$loaderDll,ClassToolbox.Resources.WebView2Loader.dll"
)
foreach ($reference in $references) { $arguments += "/reference:$reference" }
$arguments += "/reference:$coreDll"
$arguments += "/reference:$winFormsDll"
$arguments += $sources

$compileLog = Join-Path $build 'compile.log'
$compileOutput = & $csc @arguments 2>&1
$compileExit = $LASTEXITCODE
$compileOutput | Set-Content -LiteralPath $compileLog -Encoding UTF8
if ($compileExit -ne 0) {
    $compileOutput | ForEach-Object { Write-Host $_ }
    throw "编译失败（csc 退出码 $compileExit），详见 $compileLog"
}
Set-Content -LiteralPath $compileLog -Value 'build succeeded' -Encoding UTF8
if (-not (Test-Path $exe)) { throw '编译完成但未生成 exe。' }

Write-Host '[4/4] 收集网页版与第三方声明...'
$webOut = Join-Path $dist '网页版'
if (Test-Path $webOut) { Remove-Item -LiteralPath $webOut -Recurse -Force }
Copy-Item -LiteralPath $web -Destination $webOut -Recurse -Force
$notices = Join-Path $dist '第三方声明'
New-Item -ItemType Directory -Force -Path $notices | Out-Null
Copy-Item -LiteralPath (Join-Path $sdk 'LICENSE.txt') -Destination (Join-Path $notices 'Microsoft.Web.WebView2.LICENSE.txt') -Force

$size = [math]::Round((Get-Item -LiteralPath $exe).Length / 1KB, 1)
Write-Host "构建完成：$exe（$size KB）"
Write-Host "网页版：$webOut"
