param(
    [string[]]$Tasks = @('assembleDebug', 'testDebugUnitTest', 'lintDebug'),
    [string]$DefaultServer = '',
    [string]$GithubRepo = 'pengyuyan29/grade-manager'
)
. (Join-Path $PSScriptRoot 'android-env.ps1')
Push-Location (Join-Path $gradeBuildRoot 'work/android')
try {
    $aapt2 = Join-Path $env:ANDROID_HOME 'build-tools/36.0.0/aapt2.exe'
    $extra = @(
        "-Pgradebook.defaultServer=$DefaultServer",
        "-Pgradebook.githubRepo=$GithubRepo",
        '--console=plain',
        '--no-daemon'
    )
    if (Test-Path -LiteralPath $aapt2) { $extra += "-Pandroid.aapt2FromMavenOverride=$aapt2" }
    if ($gradeGradle) { & $gradeGradle @Tasks @extra }
    else { & .\gradlew.bat @Tasks @extra }
    if ($LASTEXITCODE -ne 0) { throw "Android build failed ($LASTEXITCODE)" }
    $apk = Join-Path $gradeRoot 'work/android/app/build/outputs/apk/debug/app-debug.apk'
    if (Test-Path -LiteralPath $apk) {
        $delivery = Join-Path $gradeRoot 'dist/android'
        New-Item -ItemType Directory -Force -Path $delivery | Out-Null
        $outApk = Join-Path $delivery 'gradebook-1.1.0.apk'
        Copy-Item -LiteralPath $apk -Destination $outApk -Force
        Get-FileHash -LiteralPath $outApk -Algorithm SHA256
    }
} finally { Pop-Location }
