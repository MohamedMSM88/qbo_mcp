Set-Location $PSScriptRoot
Get-Content '.env' | ForEach-Object {
  if ($_ -match '^\s*#' -or $_ -match '^\s*$') {
    return
  }

  $parts = $_ -split '=', 2
  if ($parts.Length -eq 2) {
    $name = $parts[0].Trim()
    $value = $parts[1].Trim().Trim('"')
    [System.Environment]::SetEnvironmentVariable($name, $value, 'Process')
  }
}

node .\src\oauth-local.mjs *>> .\.local\oauth-live.log
