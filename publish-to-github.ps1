$ErrorActionPreference = "Stop"
$repo = "https://github.com/bhavik25-cpu/multi-document-intelligence-workbench.git"
$source = (Get-Location).Path
$target = Join-Path (Split-Path $source -Parent) "github-upload"

if (Test-Path $target) { throw "Target folder already exists: $target" }
git clone $repo $target
if ($LASTEXITCODE -ne 0) { throw "git clone failed" }
robocopy $source $target /E /XD .git node_modules /XF .env
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }
Push-Location $target
try {
  git add .
  git commit -m "Add complete Multi-Document Intelligence Workbench"
  if ($LASTEXITCODE -ne 0) { throw "git commit failed or there is nothing to commit" }
  git push origin main
  if ($LASTEXITCODE -ne 0) { throw "git push failed" }
} finally { Pop-Location }
