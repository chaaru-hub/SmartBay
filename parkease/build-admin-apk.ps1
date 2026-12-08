# Builds the separate admin-only app as an installable APK: parkease\ParkFlow-Admin.apk
#   - only the admin portal + gate scanner (no customer pages), amber icon, name "ParkFlow Admin"
#   - its own app id (com.parkflow.admin), so it installs NEXT TO the customer ParkFlow app
#   - uses its own Android project (admin-apk\) and web build (dist-admin\)
# Needs: Node.js, and Android Studio (for the Android SDK + its bundled Java).
# Also copied to public\downloads\ so the admin sign-in page can offer it as a QR code.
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
Set-Content -Path "admin-apk\local.properties" -Value ("sdk.dir=" + ($sdk -replace '\\', '\\')) -Encoding ascii

# 2. Java: prefer the JDK that ships with Android Studio
$jbr = @("C:\Program Files\Android\Android Studio\jbr", "$env:LOCALAPPDATA\Programs\Android Studio\jbr") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($jbr) { $env:JAVA_HOME = $jbr; $env:PATH = "$jbr\bin;$env:PATH" }

# 3. Admin-only web app -> dist-admin
npm.cmd run build:admin
if ($LASTEXITCODE) { exit $LASTEXITCODE }
Remove-Item -Recurse -Force "dist-admin\downloads" -ErrorAction SilentlyContinue

# 4. Copy it into admin-apk. Capacitor only reads capacitor.config.json, so swap in the
#    admin settings for this step and always put the customer settings back afterwards.
Copy-Item "capacitor.config.json" "capacitor.config.customer.bak" -Force
try {
  $adminConfig = @'
{
  "appId": "com.parkflow.admin",
  "appName": "ParkFlow Admin",
  "webDir": "dist-admin",
  "backgroundColor": "#000000",
  "android": {
    "path": "admin-apk",
    "backgroundColor": "#000000"
  }
}
'@
  # plain UTF-8 without a BOM (PowerShell 5's -Encoding utf8 adds one, which JSON readers reject)
  [IO.File]::WriteAllText((Join-Path $PSScriptRoot "capacitor.config.json"), $adminConfig, (New-Object Text.UTF8Encoding $false))
  npx.cmd cap sync android
  $sync = $LASTEXITCODE
} finally {
  Move-Item "capacitor.config.customer.bak" "capacitor.config.json" -Force
}
if ($sync) { exit $sync }

# 5. Gradle build (debug APK: installs directly, no Play Store signing needed)
Push-Location admin-apk
.\gradlew.bat assembleDebug
$code = $LASTEXITCODE
Pop-Location
if ($code) { exit $code }

Copy-Item "admin-apk\app\build\outputs\apk\debug\app-debug.apk" "ParkFlow-Admin.apk" -Force
# the admin sign-in page's "Get the admin app" QR serves this copy
New-Item -ItemType Directory -Force "public\downloads" | Out-Null
Copy-Item "ParkFlow-Admin.apk" "public\downloads\ParkFlow-Admin.apk" -Force
Write-Host ""
Write-Host "Done: $PSScriptRoot\ParkFlow-Admin.apk" -ForegroundColor Green
Write-Host "Install it only on staff phones. It sits next to the customer ParkFlow app."
