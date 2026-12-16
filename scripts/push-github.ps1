# Creates the public GitHub repo bastien509/shipsure (if missing) and pushes main.
# Uses the GitHub login saved by Git Credential Manager. The token is never printed.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$cred = "protocol=https`nhost=github.com`n`n" | git credential fill
$token = ($cred | Where-Object { $_ -like 'password=*' }) -replace '^password=', ''
if (-not $token) { throw 'No saved GitHub login found. Sign in when Git asks, then run this again.' }
$h = @{ Authorization = "token $token"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'shipsure-setup' }

$body = @{
  name        = 'shipsure'
  description = 'A pre-flight check for every Jira release: Go, Caution or Hold with a 0-100 score, the Jira evidence behind it, and memory of what broke after past releases. Forge app with a Rovo agent. Codegeist 2026.'
  private     = $false
  has_wiki    = $false
} | ConvertTo-Json
try {
  Invoke-RestMethod -Method Post -Uri 'https://api.github.com/user/repos' -Headers $h -Body $body -ContentType 'application/json' | Out-Null
  Write-Host 'Repo created: https://github.com/bastien509/shipsure'
} catch {
  if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 422) {
    # The repo exists: keep its description in step with this script.
    $patch = @{ description = ($body | ConvertFrom-Json).description } | ConvertTo-Json
    Invoke-RestMethod -Method Patch -Uri 'https://api.github.com/repos/bastien509/shipsure' -Headers $h -Body $patch -ContentType 'application/json' | Out-Null
    Write-Host 'Repo already exists, description updated.'
  } else { throw }
}

$topics = @{ names = @('atlassian-forge', 'codegeist', 'jira', 'release-management', 'mcp', 'rovo', 'devops') } | ConvertTo-Json
Invoke-RestMethod -Method Put -Uri 'https://api.github.com/repos/bastien509/shipsure/topics' -Headers $h -Body $topics -ContentType 'application/json' | Out-Null
Write-Host 'Topics set.'
Remove-Variable token, h, cred

if (-not (git remote | Select-String -Quiet '^origin$')) { git remote add origin https://github.com/bastien509/shipsure.git }
git push -u origin main
