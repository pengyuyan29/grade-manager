param([ValidateSet('Release','Debug')][string]$Variant = 'Release')

. (Join-Path $PSScriptRoot 'android-env.ps1')
if (-not $gradeGradle) { throw '找不到本机 Gradle 9.1.0，请指定 GRADE_GRADLE_BIN。' }
$wrapperCache = [regex]::Match($gradeGradle, '^(.*)[\\/]wrapper[\\/]dists[\\/]')
$lintModule = 'caches/modules-2/files-2.1/com.android.tools.lint/lint-gradle/32.0.1'
if ($wrapperCache.Success -and !(Test-Path (Join-Path $env:GRADLE_USER_HOME $lintModule))) {
    $sharedCache = $wrapperCache.Groups[1].Value
    if (Test-Path (Join-Path $sharedCache $lintModule)) { $env:GRADLE_USER_HOME = $sharedCache }
}
if ($env:GRADLE_RO_DEP_CACHE -and
    [IO.Path]::GetFullPath($env:GRADLE_RO_DEP_CACHE) -eq [IO.Path]::GetFullPath((Join-Path $env:GRADLE_USER_HOME 'caches'))) {
    Remove-Item Env:GRADLE_RO_DEP_CACHE
}
$module = Join-Path $gradeBuildRoot 'work/resume-android'
if ($Variant -eq 'Release') {
    $signDir = Join-Path $gradeRoot '.tools/resume-signing'
    New-Item -ItemType Directory -Force -Path $signDir | Out-Null
    $env:RESUME_STORE_PATH = Join-Path $signDir 'resume-studio.p12'
    $passFile = Join-Path $signDir 'store-password.txt'
    if (!(Test-Path $passFile) -and !(Test-Path $env:RESUME_STORE_PATH)) {
        $secret = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($secret) } finally { $rng.Dispose() }
        [IO.File]::WriteAllText($passFile, [Convert]::ToBase64String($secret))
    }
    $env:RESUME_STORE_PASSWORD = [IO.File]::ReadAllText($passFile).Trim()
    if (!(Test-Path $env:RESUME_STORE_PATH)) {
        & (Join-Path $env:JAVA_HOME 'bin/keytool.exe') -genkeypair -storetype PKCS12 -keystore $env:RESUME_STORE_PATH -storepass:env RESUME_STORE_PASSWORD -keypass:env RESUME_STORE_PASSWORD -alias resumestudio -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Resume Studio'
        if ($LASTEXITCODE) { throw '生成简历编辑器签名失败。' }
    }
}
Push-Location $module
try {
    $buildTools = Join-Path $gradeSdk 'build-tools/36.0.0'
    & $gradeGradle --offline --no-daemon --console=plain "assemble$Variant" "-Pandroid.aapt2FromMavenOverride=$buildTools/aapt2.exe"
    if ($LASTEXITCODE) { throw '构建简历编辑器失败。' }
    $apk = Get-ChildItem "build/outputs/apk/$($Variant.ToLowerInvariant())" -Filter '*.apk' | Where-Object Name -NotLike '*unsigned*' | Select-Object -First 1
    if (!$apk) { throw '未生成已签名的 APK。' }
    & (Join-Path $buildTools 'apksigner.bat') verify --print-certs $apk.FullName
    if ($LASTEXITCODE) { throw 'APK 签名验证失败。' }
    $delivery = Join-Path $gradeRoot 'dist/android'
    New-Item -ItemType Directory -Force $delivery | Out-Null
    $suffix = if ($Variant -eq 'Debug') {'-debug'} else {''}
    $info = Get-Content -Raw -Encoding utf8 'release.json' | ConvertFrom-Json
    $fileName = "resume-studio-pad-$($info.versionName)$suffix.apk"
    $target = Join-Path $delivery $fileName
    Copy-Item -LiteralPath $apk.FullName -Destination $target -Force
    $hash = Get-FileHash -LiteralPath $target
    if ($Variant -eq 'Release') {
        $manifest = [ordered]@{
            versionCode = $info.versionCode; versionName = $info.versionName; notes = $info.notes
            file = $fileName; sha256 = $hash.Hash.ToLowerInvariant(); size = (Get-Item $target).Length
        }
        [IO.File]::WriteAllText((Join-Path $delivery 'resume-latest.json'), ($manifest | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
    }
    $hash
} finally {
    Pop-Location
    Remove-Item Env:RESUME_STORE_PASSWORD -ErrorAction SilentlyContinue
}

