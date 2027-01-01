$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$project = Split-Path -Parent $PSScriptRoot
$releaseRoot = Split-Path -Parent $project
$dist = Join-Path $project 'dist\ClassToolbox'
$build = Join-Path $project 'build'
$stageRoot = Join-Path $build 'release-stage'
$version = '1.2.0'
$screenshots = @('dashboard.png', 'widget.png', 'settings.png', 'onboarding.png', 'dashboard-dark.png', 'settings-dark.png', 'weather-search.png', 'schedule-bar.png', 'schedule-bar-dark.png')
$folderName = "班级工具箱-v$version"
$stage = Join-Path $stageRoot $folderName
$zipPath = Join-Path $releaseRoot "$folderName.zip"

$exe = Join-Path $dist '班级工具箱.exe'
if (-not (Test-Path $exe)) { throw "还没有构建桌面版，请先执行 tools\build.ps1：$exe" }

$utf8Bom = New-Object System.Text.UTF8Encoding($true)
function Write-Utf8Bom([string]$Path, [string]$Text) {
    $parent = Split-Path -Parent $Path
    if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
    [System.IO.File]::WriteAllText($Path, $Text, $utf8Bom)
}

Write-Host '[1/5] 准备发布内容...'
if (Test-Path $stageRoot) { Remove-Item -LiteralPath $stageRoot -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stage, (Join-Path $stage 'screenshots') | Out-Null

Copy-Item -LiteralPath $exe -Destination (Join-Path $stage '班级工具箱.exe') -Force
Copy-Item -LiteralPath (Join-Path $dist '网页版') -Destination (Join-Path $stage '网页版') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $dist '第三方声明') -Destination (Join-Path $stage '第三方声明') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $project 'third_party\AreaCity-LICENSE.txt') -Destination (Join-Path $stage '第三方声明\AreaCity-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $project 'third_party\AreaCity-NOTICE.txt') -Destination (Join-Path $stage '第三方声明\AreaCity-NOTICE.txt') -Force
Copy-Item -LiteralPath (Join-Path $project 'LICENSE') -Destination (Join-Path $stage 'LICENSE') -Force
Copy-Item -LiteralPath (Join-Path $project 'THIRD-PARTY-NOTICES.txt') -Destination (Join-Path $stage '第三方声明\THIRD-PARTY-NOTICES.txt') -Force

foreach ($shot in $screenshots) {
    $source = Join-Path $project "screenshots\$shot"
    if (-not (Test-Path $source)) { throw "缺少截图：$source" }
    Copy-Item -LiteralPath $source -Destination (Join-Path $stage "screenshots\$shot") -Force
}

$usageText = [System.IO.File]::ReadAllText((Join-Path $project '使用说明.txt'), [System.Text.Encoding]::UTF8)
Write-Utf8Bom (Join-Path $stage '使用说明.txt') $usageText
$noticesText = [System.IO.File]::ReadAllText((Join-Path $project 'THIRD-PARTY-NOTICES.txt'), [System.Text.Encoding]::UTF8)
Write-Utf8Bom (Join-Path $stage '第三方声明\THIRD-PARTY-NOTICES.txt') $noticesText

$readmeBase = [System.IO.File]::ReadAllText((Join-Path $project 'docs\README-base.md'), [System.Text.Encoding]::UTF8)
Write-Utf8Bom (Join-Path $project 'README.md') $readmeBase
Write-Utf8Bom (Join-Path $stage 'README.md') $readmeBase
Write-Utf8Bom (Join-Path $dist 'README.md') $readmeBase
$distShots = Join-Path $dist 'screenshots'
New-Item -ItemType Directory -Force -Path $distShots | Out-Null
$staleShot = Join-Path $distShots 'weather-county.png'
if (Test-Path -LiteralPath $staleShot) { Remove-Item -LiteralPath $staleShot -Force }
Copy-Item -LiteralPath (Join-Path $project 'third_party\AreaCity-LICENSE.txt') -Destination (Join-Path $dist '第三方声明\AreaCity-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $project 'third_party\AreaCity-NOTICE.txt') -Destination (Join-Path $dist '第三方声明\AreaCity-NOTICE.txt') -Force
foreach ($shot in $screenshots) {
    Copy-Item -LiteralPath (Join-Path $project "screenshots\$shot") -Destination (Join-Path $distShots $shot) -Force
}
Copy-Item -LiteralPath (Join-Path $project '使用说明.txt') -Destination (Join-Path $dist '使用说明.txt') -Force
Copy-Item -LiteralPath (Join-Path $project 'LICENSE') -Destination (Join-Path $dist 'LICENSE') -Force
Copy-Item -LiteralPath (Join-Path $project 'THIRD-PARTY-NOTICES.txt') -Destination (Join-Path (Join-Path $dist '第三方声明') 'THIRD-PARTY-NOTICES.txt') -Force

Write-Host '[2/5] 生成发布 zip...'
if (Test-Path $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$zipStream = [System.IO.File]::Open($zipPath, [System.IO.FileMode]::Create)
$archive = New-Object System.IO.Compression.ZipArchive($zipStream, [System.IO.Compression.ZipArchiveMode]::Create, $false)
try {
    $stagePrefix = $stage.TrimEnd('\') + '\'
    Get-ChildItem -LiteralPath $stage -Recurse -File | ForEach-Object {
        $relative = $_.FullName.Substring($stagePrefix.Length).Replace('\', '/')
        $entryName = "$folderName/$relative"
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
}
finally {
    $archive.Dispose()
    $zipStream.Dispose()
}

Write-Host '[3/5] 复制便于直接打开的发布文件...'
Copy-Item -LiteralPath $exe -Destination (Join-Path $releaseRoot '班级工具箱.exe') -Force
$rootWeb = Join-Path $releaseRoot '网页版'
if (Test-Path $rootWeb) { Remove-Item -LiteralPath $rootWeb -Recurse -Force }
Copy-Item -LiteralPath (Join-Path $dist '网页版') -Destination $rootWeb -Recurse -Force
$rootShots = Join-Path $releaseRoot 'screenshots'
New-Item -ItemType Directory -Force -Path $rootShots | Out-Null
$staleShot = Join-Path $rootShots 'weather-county.png'
if (Test-Path -LiteralPath $staleShot) { Remove-Item -LiteralPath $staleShot -Force }
foreach ($shot in $screenshots) {
    Copy-Item -LiteralPath (Join-Path $project "screenshots\$shot") -Destination (Join-Path $rootShots $shot) -Force
}
Copy-Item -LiteralPath (Join-Path $project 'LICENSE') -Destination (Join-Path $releaseRoot 'LICENSE') -Force
Copy-Item -LiteralPath (Join-Path $project 'THIRD-PARTY-NOTICES.txt') -Destination (Join-Path $releaseRoot 'THIRD-PARTY-NOTICES.txt') -Force
Write-Utf8Bom (Join-Path $releaseRoot '使用说明.txt') $usageText

Write-Host '[4/5] 写入带发布入口的 README...'
$releaseIntro = @"
# 班级工具箱 v1.2.0

> 本次更新：新增**顶部课表**长条模式，可把今日课表显示在屏幕顶部，实时高亮当前课程、进度和下一节；同时将公开截图与示例统一为北京东城区等中性位置。推荐先把压缩包复制到桌面或网盘备份。

## 发布下载

- [班级工具箱-v1.2.0.zip](<./班级工具箱-v1.2.0.zip>) — **推荐**。内含桌面版 exe、网页版、使用说明、README、LICENSE、第三方声明和截图。
- [班级工具箱.exe](<./班级工具箱.exe>) — 单文件桌面版，约 1.4 MB。
- [网页版入口](<./网页版/index.html>) — 浏览器完整看板，不含托盘、挂件、顶部课表和自启。
- [使用说明.txt](<./使用说明.txt>) — 教师日常操作与排错。
- 源码工程位于 ``ClassToolbox/``，构建与测试细节见下方说明。
- 开源仓库：[XrDreams/class-toolbox](https://github.com/XrDreams/class-toolbox)；旧版 ``班级工具箱-v1.0.0.zip``、``班级工具箱-v1.0.1.zip`` 仍保留在同一目录，便于回退。

---

"@
$baseWithoutTitle = $readmeBase -replace '^# 班级工具箱 v1\.2\.0\r?\n+', ''
Write-Utf8Bom (Join-Path $releaseRoot 'README.md') ($releaseIntro + $baseWithoutTitle)

Write-Host '[5/5] 汇总发布结果...'
$zipInfo = Get-Item -LiteralPath $zipPath
$zipHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
$exeInfo = Get-Item -LiteralPath $exe
Write-Host "ZIP：$zipPath（$([math]::Round($zipInfo.Length / 1KB, 1)) KB）"
Write-Host "SHA256：$zipHash"
Write-Host "EXE：$exe（$([math]::Round($exeInfo.Length / 1KB, 1)) KB）"
Write-Host "README：$(Join-Path $releaseRoot 'README.md')"
