<#
.SYNOPSIS
从唯一版本源（work/android/version.properties 与 work/public/downloads/android-latest.json）
自动同步全仓库所有版本号、APK 文件名、体积、SHA-256 与更新日志展示，杜绝任何页面停留在旧版本。
#>
param(
    [string]$GithubRepo = 'pengyuyan29/grade-manager'
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$utf8NoBom = [Text.UTF8Encoding]::new($false)

function Read-Utf8([string]$path) {
    return [IO.File]::ReadAllText($path, [Text.UTF8Encoding]::new($false))
}
function Write-Utf8([string]$path, [string]$content) {
    if ((Test-Path -LiteralPath $path) -and ((Read-Utf8 $path) -eq $content)) { return }
    for ($attempt = 1; $attempt -le 4; $attempt++) {
        try {
            [IO.File]::WriteAllText($path, $content, $utf8NoBom)
            return
        } catch [IO.IOException] {
            if ($attempt -eq 4) { throw }
            Start-Sleep -Milliseconds (200 * $attempt)
        }
    }
}
function Escape-Html([string]$text) {
    return $text.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;').Replace('"', '&quot;')
}
function Format-SizeMb([long]$bytes) {
    if ($bytes -le 0) { return '读取中…' }
    if ($bytes -ge 1MB) { return ("{0:F1} MB" -f ($bytes / 1MB)) }
    return ("{0} KB" -f [math]::Round($bytes / 1KB))
}

# 1. 读取唯一版本源
$versionPropsPath = Join-Path $root 'work/android/version.properties'
$manifestPath = Join-Path $root 'work/public/downloads/android-latest.json'
if (-not (Test-Path -LiteralPath $versionPropsPath)) { throw "Missing $versionPropsPath" }
if (-not (Test-Path -LiteralPath $manifestPath)) { throw "Missing $manifestPath" }

$versionName = ''
$versionCode = 0
foreach ($line in Get-Content -LiteralPath $versionPropsPath -Encoding UTF8) {
    if ($line -match '^\s*VERSION_NAME\s*=\s*(.+)\s*$') { $versionName = $Matches[1].Trim() }
    if ($line -match '^\s*VERSION_CODE\s*=\s*(\d+)\s*$') { $versionCode = [int]$Matches[1] }
}
if (-not $versionName -or $versionCode -le 0) { throw "Invalid version.properties" }

$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$fileName = "gradebook-$versionName.apk"
$releasedAt = if ($manifest.releasedAt) { [string]$manifest.releasedAt } else { (Get-Date).ToString('yyyy-MM-dd') }
$sha256 = [string]$manifest.sha256
$sizeBytes = [long]$manifest.sizeBytes
$sizeText = Format-SizeMb $sizeBytes
$changelog = @($manifest.changelog | Where-Object { $_ })

# 若本机 dist/android/gradebook-<ver>.apk 存在，校验并与 manifest 保持一致
$apkPath = Join-Path $root "dist/android/$fileName"
if (Test-Path -LiteralPath $apkPath) {
    $actualSha = (Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash.ToUpper()
    $actualSize = (Get-Item -LiteralPath $apkPath).Length
    if ($sha256 -ne $actualSha -or $sizeBytes -ne $actualSize -or $manifest.versionName -ne $versionName -or [int]$manifest.versionCode -ne $versionCode) {
        $manifest.versionName = $versionName
        $manifest.versionCode = $versionCode
        $manifest.fileName = $fileName
        $manifest.downloadUrl = "/downloads/$fileName"
        $manifest.fallbackDownloadUrl = "https://github.com/$GithubRepo/releases/download/v$versionName/$fileName"
        $manifest.sha256 = $actualSha
        $manifest.sizeBytes = $actualSize
        $manifest.releasedAt = $releasedAt
        Write-Utf8 $manifestPath (($manifest | ConvertTo-Json -Depth 6) + "`n")
        $sha256 = $actualSha
        $sizeBytes = $actualSize
        $sizeText = Format-SizeMb $sizeBytes
    }
}

$ghDownloadUrl = "https://github.com/$GithubRepo/releases/download/v$versionName/$fileName"
$changelogLis = ($changelog | ForEach-Object { "            <li>$(Escape-Html $_)</li>" }) -join "`n"

# 2. 同步 work/package.json
$pkgPath = Join-Path $root 'work/package.json'
$pkgRaw = Read-Utf8 $pkgPath
$pkgNew = [regex]::Replace($pkgRaw, '("version"\s*:\s*")[^"]+(")', "`${1}$versionName`${2}", 1)
if ($pkgNew -ne $pkgRaw) { Write-Utf8 $pkgPath $pkgNew }

# 3. 同步 work/lib/app-release.js 兜底默认值
$appRelPath = Join-Path $root 'work/lib/app-release.js'
$appRelRaw = Read-Utf8 $appRelPath
$appRelNew = [regex]::Replace($appRelRaw, "(const versionName = String\(raw\.versionName \|\| ')[^']+('\)\.trim\(\);)", "`${1}$versionName`${2}", 1)
$appRelNew = [regex]::Replace($appRelNew, "(\?\s*Number\(raw\.versionCode\)\s*:\s*)\d+(;)", "`${1}$versionCode`${2}", 1)
if ($appRelNew -ne $appRelRaw) { Write-Utf8 $appRelPath $appRelNew }

# 4. 同步服务端展示下载页 work/public/app.html
$appHtmlPath = Join-Path $root 'work/public/app.html'
$appHtml = Read-Utf8 $appHtmlPath
$appHtml = [regex]::Replace($appHtml, '成绩册 Android 客户端 v[0-9]+\.[0-9]+\.[0-9]+', "成绩册 Android 客户端 v$versionName")
$appHtml = [regex]::Replace($appHtml, '/downloads/gradebook-[0-9]+\.[0-9]+\.[0-9]+\.apk', "/downloads/$fileName")
$appHtml = [regex]::Replace($appHtml, '(<em id="navVer">)v[0-9]+\.[0-9]+\.[0-9]+(</em>)', "`${1}v$versionName`${2}")
$appHtml = [regex]::Replace($appHtml, '(<span id="heroVersionTag">)v[0-9]+\.[0-9]+\.[0-9]+ 正式版(</span>)', "`${1}v$versionName 正式版`${2}")
$appHtml = [regex]::Replace($appHtml, '(<span id="heroDateTag">)[0-9-]+(</span>)', "`${1}$releasedAt`${2}")
$appHtml = [regex]::Replace($appHtml, '(<small id="heroDownloadMeta">)[^<]+(</small>)', "`${1}v$versionName (Build $versionCode) · $sizeText · 本机优先 · GitHub 兜底`${2}")
$appHtml = [regex]::Replace($appHtml, '(<dd id="specVersion">)[^<]+(</dd>)', "`${1}v$versionName ($versionCode)`${2}")
$appHtml = [regex]::Replace($appHtml, '(<dd id="specSize">)[^<]+(</dd>)', "`${1}$sizeText`${2}")
$appHtml = [regex]::Replace($appHtml, '(<span id="changelogVersion">)v[0-9]+\.[0-9]+\.[0-9]+(</span>)', "`${1}v$versionName`${2}")
if ($changelogLis) {
    $appHtml = [regex]::Replace($appHtml, '(<ul class="changelog-list" id="changelogList">)[\s\S]*?(</ul>)', "`${1}`n$changelogLis`n          `${2}")
}
if ($sha256) {
    $appHtml = [regex]::Replace($appHtml, '(<code id="sha256Text">)[^<]+(</code>)', "`${1}$sha256`${2}")
}
$appHtml = [regex]::Replace($appHtml, '(<code id="installFileName">)gradebook-[0-9]+\.[0-9]+\.[0-9]+\.apk(</code>)', "`${1}$fileName`${2}")
Write-Utf8 $appHtmlPath $appHtml

# 5. 同步 GitHub Pages 展示下载页 site/index.html 与 site/app.js
$siteHtmlPath = Join-Path $root 'site/index.html'
if (Test-Path -LiteralPath $siteHtmlPath) {
    $siteHtml = Read-Utf8 $siteHtmlPath
    $siteHtml = [regex]::Replace($siteHtml, "https://github\.com/$([regex]::Escape($GithubRepo))/releases/download/v[0-9]+\.[0-9]+\.[0-9]+/gradebook-[0-9]+\.[0-9]+\.[0-9]+\.apk", $ghDownloadUrl)
    $siteHtml = [regex]::Replace($siteHtml, '(<em id="navVer">)v[0-9]+\.[0-9]+\.[0-9]+(</em>)', "`${1}v$versionName`${2}")
    $siteHtml = [regex]::Replace($siteHtml, '(<span id="heroVersionTag">)v[0-9]+\.[0-9]+\.[0-9]+ 正式版(</span>)', "`${1}v$versionName 正式版`${2}")
    $siteHtml = [regex]::Replace($siteHtml, '(<span id="heroDateTag">)[0-9-]+(</span>)', "`${1}$releasedAt`${2}")
    $siteHtml = [regex]::Replace($siteHtml, '(<small id="heroDownloadMeta">)[^<]+(</small>)', "`${1}v$versionName (Build $versionCode) · $sizeText · 无内置私有地址`${2}")
    $siteHtml = [regex]::Replace($siteHtml, '(<dd id="specVersion">)[^<]+(</dd>)', "`${1}v$versionName ($versionCode)`${2}")
    $siteHtml = [regex]::Replace($siteHtml, '(<dd id="specSize">)[^<]+(</dd>)', "`${1}$sizeText`${2}")
    $siteHtml = [regex]::Replace($siteHtml, '(<span id="changelogVersion">)v[0-9]+\.[0-9]+\.[0-9]+(</span>)', "`${1}v$versionName`${2}")
    if ($changelogLis) {
        $siteHtml = [regex]::Replace($siteHtml, '(<ul class="changelog-list" id="changelogList">)[\s\S]*?(</ul>)', "`${1}`n$changelogLis`n          `${2}")
    }
    if ($sha256) {
        $siteHtml = [regex]::Replace($siteHtml, '(<code id="sha256Text">)[^<]+(</code>)', "`${1}$sha256`${2}")
    }
    $siteHtml = [regex]::Replace($siteHtml, '(<code id="installFileName">)gradebook-[0-9]+\.[0-9]+\.[0-9]+\.apk(</code>)', "`${1}$fileName`${2}")
    Write-Utf8 $siteHtmlPath $siteHtml
}

$siteJsPath = Join-Path $root 'site/app.js'
if (Test-Path -LiteralPath $siteJsPath) {
    $siteJs = Read-Utf8 $siteJsPath
    $siteJs = [regex]::Replace($siteJs, "(const tag = String\(rel\.tag_name \|\| ')v[0-9]+\.[0-9]+\.[0-9]+('\)\.trim\(\);)", "`${1}v$versionName`${2}")
    $siteJs = [regex]::Replace($siteJs, "(const buildCode = codeMatch \? codeMatch\[1\] : ')[0-9]+(';)", "`${1}$versionCode`${2}")
    $siteJs = [regex]::Replace($siteJs, "(const sizeText = apk \? formatBytes\(apk\.size\) : ')[^']+(';)", "`${1}$sizeText`${2}")
    Write-Utf8 $siteJsPath $siteJs
}

# 6. 同步网页主程序 work/public/js/app.js 中的客户端下载入口版本号
$webAppJsPath = Join-Path $root 'work/public/js/app.js'
if (Test-Path -LiteralPath $webAppJsPath) {
    $webAppJs = Read-Utf8 $webAppJsPath
    $webAppJs = [regex]::Replace($webAppJs, '(<small>)v[0-9]+\.[0-9]+\.[0-9]+( · 手机/平板自适应 · 自动检测更新</small>)', "`${1}v$versionName`${2}")
    $webAppJs = [regex]::Replace($webAppJs, '(<small>)v[0-9]+\.[0-9]+\.[0-9]+( 展示与安装</small>)', "`${1}v$versionName`${2}")
    $webAppJs = [regex]::Replace($webAppJs, 'v[0-9]+\.[0-9]+\.[0-9]+ 正式版 · 支持手机与平板双端', "v$versionName 正式版 · 支持手机与平板双端")
    $webAppJs = [regex]::Replace($webAppJs, "(sysUpdate\.currentVersion\) \|\| ')[0-9]+\.[0-9]+\.[0-9]+(')", "`${1}$versionName`${2}")
    Write-Utf8 $webAppJsPath $webAppJs
}

# 下载接口缺少字段时，页面使用本次构建的版本和路径。
$downloadJsPath = Join-Path $root 'work/public/js/app-download.js'
$downloadJs = Read-Utf8 $downloadJsPath
$downloadJs = [regex]::Replace($downloadJs, "(info\.versionName \|\| ')[^']+(')", "`${1}$versionName`${2}")
$downloadJs = [regex]::Replace($downloadJs, '(info\.versionCode \|\| )\d+', "`${1}$versionCode")
$downloadJs = [regex]::Replace($downloadJs, '/downloads/gradebook-[0-9]+\.[0-9]+\.[0-9]+\.apk', "/downloads/$fileName")
Write-Utf8 $downloadJsPath $downloadJs

# 7. 同步 README.md 中示例安装包文件名
$readmePath = Join-Path $root 'README.md'
if (Test-Path -LiteralPath $readmePath) {
    $readme = Read-Utf8 $readmePath
    $readme = [regex]::Replace($readme, 'gradebook-[0-9]+\.[0-9]+\.[0-9]+\.apk', $fileName)
    Write-Utf8 $readmePath $readme
}

$androidReadmePath = Join-Path $root 'work/android/README.md'
$androidReadme = Read-Utf8 $androidReadmePath
$androidReadme = [regex]::Replace($androidReadme, '(# 成绩册 · Android \(v)[0-9]+\.[0-9]+\.[0-9]+(\))', "`${1}$versionName`${2}")
$androidReadme = [regex]::Replace($androidReadme, 'gradebook-[0-9]+\.[0-9]+\.[0-9]+\.apk', $fileName)
Write-Utf8 $androidReadmePath $androidReadme

Write-Host "Synced all pages & metadata to v$versionName (versionCode=$versionCode, size=$sizeText)." -ForegroundColor Green
