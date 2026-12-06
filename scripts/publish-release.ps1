<#
.SYNOPSIS
成绩管理系统 & 成绩册 Android 端「一键全链路自动发布」脚本（持久化发版流水线）：
  1. 可选构建正式固定签名 Release APK（含证书指纹防呆校验）
  2. 自动同步全仓库版本、服务端 /app 页面、GitHub Pages (site/)、README 与 android-latest.json
  3. 执行 Node.js 全量测试
  4. 自动提交并推送代码与 v<ver> Tag 至 GitHub（触发 GitHub Pages 自动部署）
  5. 自动创建/更新 GitHub Release 并上传签名 APK（含 SHA-256、versionCode 与更新日志）
  6. 若本机存在私有部署脚本 scripts/release_local.py，自动发布代码并同步 APK 到生产服务器，随后实时核验线上版本接口
#>
param(
    [switch]$Build,
    [switch]$SkipTests,
    [switch]$SkipGitPush,
    [switch]$SkipGitHubRelease,
    [switch]$SkipServer,
    [string]$GithubRepo = 'pengyuyan29/grade-manager',
    [string]$CommitMessage = ''
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

Push-Location $root
try {
    # 1. 可选先执行正式签名构建
    if ($Build) {
        Write-Host "`n[1/6] 构建正式固定签名 Release APK..." -ForegroundColor Cyan
        & (Join-Path $PSScriptRoot 'build-android.ps1') -Variant Release -GithubRepo $GithubRepo -UpdateManifest
        if ($LASTEXITCODE -ne 0) { throw 'Android Release build failed' }
    }

    # 读取唯一版本源
    $versionPropsPath = Join-Path $root 'work/android/version.properties'
    $versionName = ''
    $versionCode = 0
    foreach ($line in Get-Content -LiteralPath $versionPropsPath -Encoding UTF8) {
        if ($line -match '^\s*VERSION_NAME\s*=\s*(.+)\s*$') { $versionName = $Matches[1].Trim() }
        if ($line -match '^\s*VERSION_CODE\s*=\s*(\d+)\s*$') { $versionCode = [int]$Matches[1] }
    }
    if (-not $versionName -or $versionCode -le 0) { throw 'Invalid work/android/version.properties' }
    $tag = "v$versionName"
    $fileName = "gradebook-$versionName.apk"
    $apkPath = Join-Path $root "dist/android/$fileName"
    if (-not (Test-Path -LiteralPath $apkPath)) {
        throw "找不到目标安装包 $apkPath。请加 -Build 参数重新构建，或先执行 .\scripts\build-android.ps1 -Variant Release -UpdateManifest"
    }

    # 校验固定证书指纹（永不发错签名包）
    . (Join-Path $PSScriptRoot 'android-env.ps1')
    $apksigner = Join-Path $env:ANDROID_HOME 'build-tools/36.0.0/apksigner.bat'
    $certSha = ''
    if (Test-Path -LiteralPath $apksigner) {
        $verifyOut = & $apksigner verify --print-certs $apkPath
        if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed!' }
        $shaMatch = ($verifyOut | Select-String 'Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F]{64})' | Select-Object -First 1)
        if ($shaMatch) { $certSha = $shaMatch.Matches[0].Groups[1].Value.ToLower() }
        $expectedPath = Join-Path $root 'work/android/signing/expected-cert-sha256.txt'
        if (Test-Path -LiteralPath $expectedPath) {
            $expectedSha = ([IO.File]::ReadAllText($expectedPath) -replace '[^0-9a-fA-F]', '').ToLower()
            if ($expectedSha -and $certSha -ne $expectedSha) {
                throw "证书指纹不匹配！预期 [$expectedSha]，实际 [$certSha]，中止发布。"
            }
        }
    }

    # 2. 全仓库版本、网页 /app、GitHub Pages (site/)、README 同步
    Write-Host "`n[2/6] 同步全仓库版本元数据与展示下载页至 $tag..." -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot 'sync-version.ps1') -GithubRepo $GithubRepo
    if ($LASTEXITCODE -ne 0) { throw 'sync-version.ps1 failed' }

    $manifestPath = Join-Path $root 'work/public/downloads/android-latest.json'
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $apkSha256 = [string]$manifest.sha256
    $sizeBytes = [long]$manifest.sizeBytes
    $sizeMb = "{0:F2} MB" -f ($sizeBytes / 1MB)

    # 3. 全量 Node.js 自动化测试
    if (-not $SkipTests) {
        Write-Host "`n[3/6] 运行服务端与前端自动化测试..." -ForegroundColor Cyan
        Push-Location (Join-Path $root 'work')
        try {
            & node --test
            if ($LASTEXITCODE -ne 0) { throw 'Node.js tests failed' }
        } finally { Pop-Location }
    }

    # 4. 提交并推送代码 + Tag 到 GitHub（自动触发 GitHub Pages 重新部署）
    if (-not $SkipGitPush) {
        Write-Host "`n[4/6] 提交并推送代码与标签 $tag 至 GitHub..." -ForegroundColor Cyan
        # 严禁私钥误提交
        $stagedCheck = & git status --porcelain
        if ($stagedCheck -match 'gradebook-release\.jks|signing\.properties(?!\.example)|\.env\.android\.local') {
            throw '检测到敏感签名或本机环境文件在 Git 追踪列表中，中止提交！'
        }
        if ($stagedCheck) {
            & git add -A
            $msg = if ($CommitMessage) { $CommitMessage } else { "release: $tag" }
            & git commit -m $msg
            if ($LASTEXITCODE -ne 0) { throw 'git commit failed' }
        } else {
            Write-Host '工作区无新增变更，跳过 git commit。'
        }
        & git tag -f -a $tag -m "Release $tag (versionCode=$versionCode)"
        if ($LASTEXITCODE -ne 0) { throw 'git tag failed' }
        & git push origin main
        if ($LASTEXITCODE -ne 0) { throw 'git push origin main failed' }
        & git push origin $tag --force
        if ($LASTEXITCODE -ne 0) { throw "git push origin $tag failed" }
    }

    # 5. 创建或更新 GitHub Release 并上传正式签名 APK
    if (-not $SkipGitHubRelease) {
        Write-Host "`n[5/6] 发布 GitHub Release $tag 并上传 $fileName..." -ForegroundColor Cyan
        $notesLines = @(
            "## 成绩管理系统 & 成绩册 Android 客户端 $tag",
            "",
            "### 更新内容"
        )
        foreach ($line in @($manifest.changelog | Where-Object { $_ })) {
            $notesLines += "- $line"
        }
        $notesLines += @(
            "",
            "### 安装包校验信息",
            "- 文件名：``$fileName``（$sizeMb）",
            "- versionCode: $versionCode",
            "- SHA-256: $apkSha256",
            $(if ($certSha) { "- 正式签名证书 SHA-256: ``$certSha``（后续所有正式版沿用同一固定签名，支持无缝覆盖升级）" } else { "" })
        )
        $notesFile = Join-Path ([IO.Path]::GetTempPath()) "gradebook-release-notes-$versionName.md"
        [IO.File]::WriteAllText($notesFile, ($notesLines -join "`n") + "`n", [Text.UTF8Encoding]::new($false))
        try {
            $exists = $false
            $prevEap = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            & gh release view $tag --repo $GithubRepo 2>&1 | Out-Null
            $viewCode = $LASTEXITCODE
            $ErrorActionPreference = $prevEap
            if ($viewCode -eq 0) { $exists = $true }

            if ($exists) {
                & gh release edit $tag --repo $GithubRepo --title "成绩册 $tag" --notes-file $notesFile
                if ($LASTEXITCODE -ne 0) { throw 'gh release edit failed' }
                & gh release upload $tag $apkPath --repo $GithubRepo --clobber
                if ($LASTEXITCODE -ne 0) { throw 'gh release upload failed' }
            } else {
                & gh release create $tag $apkPath --repo $GithubRepo --title "成绩册 $tag" --notes-file $notesFile --latest
                if ($LASTEXITCODE -ne 0) { throw 'gh release create failed' }
            }
        } finally {
            Remove-Item -LiteralPath $notesFile -Force -ErrorAction SilentlyContinue
        }
    }

    # 6. 自动同步部署到生产服务器（代码 + /app 页面 + 本机高速直出 APK + 在线校验）
    $localDeploy = Join-Path $PSScriptRoot 'release_local.py'
    if (-not $SkipServer -and (Test-Path -LiteralPath $localDeploy)) {
        Write-Host "`n[6/6] 部署代码与安装包至生产服务器并验证线上版本..." -ForegroundColor Cyan
        $stageOut = & python $localDeploy stage
        if ($LASTEXITCODE -ne 0) { throw 'production stage failed' }
        $stageOut | ForEach-Object { Write-Host $_ }
        $relLine = $stageOut | Where-Object { $_ -match '"release"\s*:\s*"([^"]+)"' } | Select-Object -Last 1
        if (-not $relLine -or -not ($relLine -match '"release"\s*:\s*"([^"]+)"')) {
            throw 'Unable to parse staged release id from release_local.py output'
        }
        $stageId = $Matches[1]
        & python $localDeploy deploy $stageId
        if ($LASTEXITCODE -ne 0) { throw 'production deploy failed' }
        & python $localDeploy sync-apk $apkPath $manifestPath
        if ($LASTEXITCODE -ne 0) { throw 'production sync-apk failed' }
    } elseif (-not $SkipServer) {
        Write-Host "`n[6/6] 未检测到 scripts/release_local.py，跳过私有服务器自动部署。" -ForegroundColor Yellow
    }

    Write-Host "`n=== 全链路发布完成：$tag (Build $versionCode) ===" -ForegroundColor Green
    Write-Host "GitHub Release : https://github.com/$GithubRepo/releases/tag/$tag"
    Write-Host "GitHub Pages   : https://pengyuyan29.github.io/grade-manager/"
    Write-Host "APK SHA-256    : $apkSha256"
    if ($certSha) { Write-Host "Cert SHA-256   : $certSha" }
} finally { Pop-Location }
