# CreatorPulse 一键打包发布脚本（生成可直接上传 Chrome Web Store / Edge Add-ons 的 ZIP 包）
# 用法：powershell -ExecutionPolicy Bypass -File .\package-release.ps1

$ErrorActionPreference = 'Stop'

$rootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifestPath = Join-Path $rootDir 'manifest.json'
if (-not (Test-Path $manifestPath)) {
    throw "未找到 manifest.json：$manifestPath"
}

$manifest = Get-Content -Raw -Encoding UTF8 $manifestPath | ConvertFrom-Json
$version = $manifest.version
if (-not $version) { $version = '1.0.0' }

$distDir = Join-Path $rootDir 'dist'
New-Item -ItemType Directory -Force -Path $distDir | Out-Null

$zipName = "creator-pulse-extension-v$version.zip"
$zipPath = Join-Path $distDir $zipName
if (Test-Path $zipPath) {
    Remove-Item -Force $zipPath
}

# 仅打包扩展运行必需的文件和目录（自动排除 store/、dist/、README.md、PRIVACY.md、脚本与隐藏文件）
$includeItems = @(
    'manifest.json',
    'background.js',
    '_locales',
    'shared',
    'content',
    'popup',
    'dashboard',
    'icons',
    'assets'
)

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
$packedFiles = New-Object System.Collections.Generic.List[string]

try {
    foreach ($item in $includeItems) {
        $fullPath = Join-Path $rootDir $item
        if (-not (Test-Path $fullPath)) { continue }

        if ((Get-Item $fullPath) -is [System.IO.DirectoryInfo]) {
            $files = Get-ChildItem -Path $fullPath -Recurse -File | Where-Object {
                $_.Name -notlike '.*' -and $_.Extension -ne '.map'
            }
            foreach ($f in $files) {
                $relPath = $f.FullName.Substring($rootDir.Length + 1).Replace('\', '/')
                [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $relPath, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
                $packedFiles.Add($relPath)
            }
        } else {
            $relPath = $item.Replace('\', '/')
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $fullPath, $relPath, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
            $packedFiles.Add($relPath)
        }
    }
} finally {
    $zip.Dispose()
}

$zipSizeKB = [Math]::Round((Get-Item $zipPath).Length / 1024, 1)
Write-Host ""
Write-Host "打包完成：$zipPath ($zipSizeKB KB)" -ForegroundColor Green
Write-Host "共包含 $($packedFiles.Count) 个文件：" -ForegroundColor Cyan
$packedFiles | ForEach-Object { Write-Host "  - $_" }
