. (Join-Path $PSScriptRoot 'android-env.ps1')
$gradeAdb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
if ((& $gradeAdb devices) -match 'emulator-5580\s+device') { Write-Output 'Gradebook emulator is already connected on port 5580.'; return }
$gradeCompileSdk = $env:ANDROID_HOME
$gradeRuntime = Join-Path $gradeTools 'android-runtime'
New-Item -ItemType Directory -Force -Path $gradeRuntime | Out-Null
if (-not (Test-Path "$gradeRuntime/emulator/emulator.exe") -or -not (Test-Path "$gradeRuntime/system-images/android-35/google_apis/x86_64/system.img")) {
    Copy-Item -LiteralPath "$gradeCompileSdk/licenses" -Destination $gradeRuntime -Recurse -Force
    & "$gradeCompileSdk/cmdline-tools/latest/bin/sdkmanager.bat" "--sdk_root=$gradeRuntime" 'emulator' 'system-images;android-35;google_apis;x86_64'
    if ($LASTEXITCODE -ne 0) { throw 'Unable to install the project-local Android test runtime.' }
}
foreach ($folder in @('cmdline-tools','platform-tools')) {
    if (-not (Test-Path "$gradeRuntime/$folder")) { New-Item -ItemType Junction -Path "$gradeRuntime/$folder" -Target "$gradeCompileSdk/$folder" | Out-Null }
}
$env:ANDROID_HOME = $gradeRuntime
$env:ANDROID_SDK_ROOT = $gradeRuntime
$env:ANDROID_EMULATOR_HOME = $env:ANDROID_USER_HOME
# 模拟器的 netsim 辅助进程使用 LOCALAPPDATA，单独指向项目目录。
$env:LOCALAPPDATA = Join-Path $gradeTools 'emulator-local-appdata'
New-Item -ItemType Directory -Force -Path (Join-Path $env:LOCALAPPDATA 'Temp') | Out-Null
if (-not (Test-Path "$env:ANDROID_AVD_HOME/Gradebook_API_35.avd/config.ini")) {
    'no' | & "$gradeRuntime/cmdline-tools/latest/bin/avdmanager.bat" create avd --name Gradebook_API_35 --package 'system-images;android-35;google_apis;x86_64' --path "$env:ANDROID_AVD_HOME/Gradebook_API_35.avd" --device pixel_7
    if ($LASTEXITCODE -ne 0) { throw 'Unable to create the project-local AVD.' }
}
$emulatorArgs = @('-avd','Gradebook_API_35','-no-window','-no-audio','-no-boot-anim','-no-snapshot','-gpu','swiftshader','-memory','2048','-cores','2','-port','5580','-camera-back','none','-camera-front','none')
$process = Start-Process -FilePath "$gradeRuntime/emulator/emulator.exe" -ArgumentList $emulatorArgs -WindowStyle Hidden -RedirectStandardOutput "$gradeTools/emulator.log" -RedirectStandardError "$gradeTools/emulator-error.log" -PassThru
$process.Id | Set-Content "$gradeTools/emulator.pid"
Write-Output "Started Gradebook_API_35 (PID $($process.Id)); adb serial emulator-5580."
