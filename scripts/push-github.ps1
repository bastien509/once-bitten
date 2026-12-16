# Creates the public GitHub repo bastien509/once-bitten (if missing) and pushes main.
# Uses the GitHub login saved by Git Credential Manager. The token is never printed.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$cred = "protocol=https`nhost=github.com`n`n" | git credential fill
$token = ($cred | Where-Object { $_ -like 'password=*' }) -replace '^password=', ''
if (-not $token) { throw 'No saved GitHub login found. Sign in when Git asks, then run this again.' }
$h = @{ Authorization = "token $token"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'once-bitten-setup' }

$body = @{
  name        = 'once-bitten'
  description = 'Once Bitten: release memory for Jira. Remembers what broke after your past releases, checks the next one (Go, Caution or Hold, 0-100, with the evidence), and keeps team decisions honest. Forge app with a Rovo agent. Codegeist 2026.'
  private     = $false
  has_wiki    = $false
} | ConvertTo-Json
try {
  Invoke-RestMethod -Method Post -Uri 'https://api.github.com/user/repos' -Headers $h -Body $body -ContentType 'application/json' | Out-Null
  Write-Host 'Repo created: https://github.com/bastien509/once-bitten'
} catch {
  if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 422) {
    # The repo exists: keep its description in step with this script.
    $patch = @{ description = ($body | ConvertFrom-Json).description } | ConvertTo-Json
    Invoke-RestMethod -Method Patch -Uri 'https://api.github.com/repos/bastien509/once-bitten' -Headers $h -Body $patch -ContentType 'application/json' | Out-Null
    Write-Host 'Repo already exists, description updated.'
  } else { throw }
}

$topics = @{ names = @('atlassian-forge', 'codegeist', 'jira', 'release-management', 'rovo', 'rovo-agent', 'devops', 'release-memory') } | ConvertTo-Json
Invoke-RestMethod -Method Put -Uri 'https://api.github.com/repos/bastien509/once-bitten/topics' -Headers $h -Body $topics -ContentType 'application/json' | Out-Null
Write-Host 'Topics set.'
Remove-Variable token, h, cred

if (-not (git remote | Select-String -Quiet '^origin$')) { git remote add origin https://github.com/bastien509/once-bitten.git }
git push -u origin main
