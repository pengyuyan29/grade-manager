param([string]$Serial = 'emulator-5580', [string[]]$Layouts = @())
. (Join-Path $PSScriptRoot 'android-env.ps1')
$gradeAdb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
$gradeEvidence = Join-Path $gradeRoot 'docs/android-preview/appearance-tests'
New-Item -ItemType Directory -Force -Path $gradeEvidence | Out-Null
& $gradeAdb -s $Serial install -r (Join-Path $gradeRoot 'work/android/app/build/outputs/apk/debug/app-debug.apk')
if ($LASTEXITCODE -ne 0) { throw 'Unable to install app' }
& $gradeAdb -s $Serial install -r (Join-Path $gradeRoot 'work/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk')
if ($LASTEXITCODE -ne 0) { throw 'Unable to install tests' }
$gradeCases = @(
    @{ Name='compact'; Size='1080x2400'; Density='420'; Scale='1.0'; Test='cn.gradebook.app.AppearanceLayoutTest' },
    @{ Name='expanded-landscape'; Size='2400x1600'; Density='240'; Scale='1.0'; Test='cn.gradebook.app.AppearanceLayoutTest' },
    @{ Name='expanded-portrait'; Size='1600x2400'; Density='240'; Scale='1.0'; Test='cn.gradebook.app.AppearanceLayoutTest#navigationAndResponsivePages' },
    @{ Name='medium'; Size='1200x2000'; Density='280'; Scale='1.0'; Test='cn.gradebook.app.AppearanceLayoutTest#navigationAndResponsivePages' },
    @{ Name='medium-large-font'; Size='1600x2400'; Density='240'; Scale='1.6'; Test='cn.gradebook.app.AppearanceLayoutTest#navigationAndResponsivePages' }
)
$gradeFailures = @()
try {
    foreach ($case in $gradeCases) {
        if ($Layouts.Count -and $case.Name -notin $Layouts) { continue }
        & $gradeAdb -s $Serial shell am force-stop cn.gradebook.app
        & $gradeAdb -s $Serial shell wm size $case.Size
        & $gradeAdb -s $Serial shell wm density $case.Density
        & $gradeAdb -s $Serial shell settings put system font_scale $case.Scale
        $result = & $gradeAdb -s $Serial shell am instrument -w -e class $case.Test -e layout $case.Name cn.gradebook.app.test/androidx.test.runner.AndroidJUnitRunner 2>&1
        $result | Set-Content -LiteralPath (Join-Path $gradeEvidence ($case.Name + '.txt')) -Encoding utf8
        $result | Select-Object -Last 12
        if (($result -join "`n") -notmatch 'OK \(\d+ tests?\)') { $gradeFailures += $case.Name }
    }
} finally {
    & $gradeAdb -s $Serial shell settings put system font_scale 1.0
    & $gradeAdb -s $Serial shell wm size reset
    & $gradeAdb -s $Serial shell wm density reset
    & $gradeAdb -s $Serial pull /sdcard/Android/data/cn.gradebook.app/files/screenshots (Join-Path $gradeRoot 'docs/android-preview/')
}
if ($gradeFailures.Count) { throw "Appearance checks failed: $($gradeFailures -join ', ')" }
Write-Output 'Passed requested window/font configurations.'
