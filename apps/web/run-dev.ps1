Set-Location $PSScriptRoot
$env:NEXT_DISABLE_WEBPACK_CACHE="1"
npx next dev --hostname 127.0.0.1 --port 3000
