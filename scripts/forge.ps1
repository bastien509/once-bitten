# Runs the Forge CLI with the portable Node 24 (the Forge CLI needs a newer Node than this PC's default).
# Usage: .\scripts\forge.ps1 <forge arguments>
$node24 = 'C:\Users\admin\ai2pro\tools\node24'
$env:Path = "$node24;$env:Path"
Set-Location (Split-Path -Parent $PSScriptRoot)
& "$node24\forge.cmd" @args
exit $LASTEXITCODE
