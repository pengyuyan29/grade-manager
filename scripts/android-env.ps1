$ErrorActionPreference = 'Stop'
$gradeRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$gradeBuildRoot = $gradeRoot
# Gradle 的 Windows 测试工作进程需使用 ASCII 参数文件路径；SUBST 仅为本目录增加盘符别名。
if ($gradeRoot -match '[^\x00-\x7F]') {
    $mappedDrive = $null
    $workspaceMarker = Join-Path $gradeRoot '.tools/workspace-root.txt'
    New-Item -ItemType Directory -Force -Path (Join-Path $gradeRoot '.tools') | Out-Null
    [IO.File]::WriteAllText($workspaceMarker, $gradeRoot, [Text.UTF8Encoding]::new($false))
    foreach ($letter in @('G','H','I','J','K','L','M','N')) {
        $marker = "${letter}:\.tools\workspace-root.txt"
        if ((Test-Path -LiteralPath $marker) -and [IO.File]::ReadAllText($marker) -eq $gradeRoot) { $mappedDrive = "${letter}:"; break }
    }
    if (-not $mappedDrive) {
        foreach ($letter in @('G','H','I','J','K','L','M','N')) {
            if (-not (Test-Path "${letter}:\")) { & subst.exe "${letter}:" $gradeRoot; if ($LASTEXITCODE -eq 0) { $mappedDrive = "${letter}:"; break } }
        }
    }
    if (-not $mappedDrive) { throw 'No free drive letter available for the Android build path.' }
    $gradeBuildRoot = "$mappedDrive\"
}
$gradeTools = Join-Path $gradeBuildRoot '.tools'
$sharedRoot = $env:GRADE_TOOLS_ROOT
$sdkCandidates = @(
    $env:GRADE_ANDROID_SDK,
    $(if ($sharedRoot) { Join-Path $sharedRoot '.tools/android-sdk' }),
    $env:ANDROID_HOME,
    (Join-Path $gradeTools 'android-sdk')
)
$gradeSdk = $sdkCandidates | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'platforms/android-36/android.jar')) -and (Test-Path -LiteralPath (Join-Path $_ 'build-tools/36.0.0/aapt2.exe')) } | Select-Object -First 1
if (-not $gradeSdk) { throw 'Android 36 SDK missing. Set GRADE_ANDROID_SDK or ANDROID_HOME.' }
if (-not $env:JAVA_HOME) {
    $jdkCandidates = @(
        $(if ($sharedRoot) { Join-Path $sharedRoot '.tools/jdk' }),
        'C:\Program Files\Java\jdk-21',
        'C:\Program Files\Java\jdk-17'
    )
    $foundJdk = $jdkCandidates | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'bin/java.exe')) } | Select-Object -First 1
    if ($foundJdk) { $env:JAVA_HOME = $foundJdk }
}
$env:ANDROID_HOME = $gradeSdk
$env:ANDROID_SDK_ROOT = $gradeSdk
$env:ANDROID_USER_HOME = Join-Path $gradeTools 'android-home'
$env:ANDROID_AVD_HOME = Join-Path $gradeTools 'avd'
$env:GRADLE_USER_HOME = Join-Path $gradeTools 'gradle-home'
$env:TEMP = Join-Path $gradeTools 'tmp'
$env:TMP = $env:TEMP
$env:npm_config_cache = Join-Path $gradeTools 'npm-cache'
$gradeReadCache = if ($sharedRoot) { Join-Path $sharedRoot 'shared-backend/.build/gradle-home/caches' } else { $null }
if ($gradeReadCache -and (Test-Path -LiteralPath $gradeReadCache)) { $env:GRADLE_RO_DEP_CACHE = $gradeReadCache }
foreach ($folder in @($env:ANDROID_USER_HOME, $env:ANDROID_AVD_HOME, $env:GRADLE_USER_HOME, $env:TEMP)) { New-Item -ItemType Directory -Force -Path $folder | Out-Null }
$env:PATH = "$env:JAVA_HOME\bin;$gradeSdk\platform-tools;$env:PATH"
$gradeGradle = if ($sharedRoot) { Get-ChildItem -LiteralPath "$sharedRoot/shared-backend/.build/gradle-home/wrapper/dists/gradle-9.1.0-all" -Filter gradle.bat -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName } else { $null }
$sdkProperty = 'sdk.dir=' + $gradeSdk.Replace('\','/').Replace(':','\:')
[IO.File]::WriteAllText((Join-Path $gradeRoot 'work/android/local.properties'), $sdkProperty + "`n", [Text.UTF8Encoding]::new($false))
