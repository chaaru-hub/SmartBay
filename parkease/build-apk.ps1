# Builds the full ParkFlow app (customer booking + admin portal) as an installable APK: parkease\ParkFlow.apk
# Needs: Node.js, and Android Studio (for the Android SDK + its bundled Java).
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:PATH = "C:\Program Files\nodejs;$env:PATH"

# 1. Android SDK
$sdk = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $sdk) {
  Write-Host "Android SDK not found." -ForegroundColor Red
  Write-Host "Install Android Studio from https://developer.android.com/studio, open it once and finish the setup wizard, then run this again."
  exit 1
}
$env:ANDROID_HOME = $sdk
Set-Content -Path "android\local.properties" -Value ("sdk.dir=" + ($sdk -replace '\\', '\\')) -Encoding ascii

# 2. Java: prefer the JDK that ships with Android Studio (Gradle may not support the newest Java yet)
$jbr = @("C:\Program Files\Android\Android Studio\jbr", "$env:LOCALAPPDATA\Programs\Android Studio\jbr") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($jbr) { $env:JAVA_HOME = $jbr; $env:PATH = "$jbr\bin;$env:PATH" }

# 3. Web app -> Android project
npm.cmd run build
if ($LASTEXITCODE) { exit $LASTEXITCODE }
# the website's download copy of the APK must not be packed inside the APK itself
Remove-Item -Recurse -Force "dist\downloads" -ErrorAction SilentlyContinue
npx.cmd cap sync android
if ($LASTEXITCODE) { exit $LASTEXITCODE }

# 4. Gradle build (debug APK: installs directly, no Play Store signing needed)
Push-Location android
.\gradlew.bat assembleDebug
$code = $LASTEXITCODE
Pop-Location
if ($code) { exit $code }

Copy-Item "android\app\build\outputs\apk\debug\app-debug.apk" "ParkFlow.apk" -Force
# the website's "Download for Android" buttons serve this copy
New-Item -ItemType Directory -Force "public\downloads" | Out-Null
Copy-Item "ParkFlow.apk" "public\downloads\ParkFlow.apk" -Force
Write-Host ""
Write-Host "Done: $PSScriptRoot\ParkFlow.apk" -ForegroundColor Green
Write-Host "Copy it to the phone (USB, Google Drive, WhatsApp to yourself...) and tap it to install."
