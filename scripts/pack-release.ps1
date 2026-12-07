# 干净发布包（clean release）——只打包静态平台本体，排除开发/审计产物与客户资料
# 用法： powershell -ExecutionPolicy Bypass -File scripts/pack-release.ps1
# 输出： release/evse-platform-<yyyyMMdd-HHmm>.zip
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$stage = Join-Path $root ("release\_stage-" + $stamp)
$outDir = Join-Path $root 'release'
New-Item -ItemType Directory -Force -Path $stage | Out-Null
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

# 仅纳入静态平台本体（显式白名单，避免误打包 .git/out_audit/nssm/截图/规格转储）
$files = @(
  'index.html', 'package.json', 'README.md', 'proxy.js', 'evse-worker.js'
)
$js = Get-ChildItem -Path $root -Filter 'evse-*.js' -File | Select-Object -ExpandProperty Name
$files += $js
foreach ($f in $files) {
  $p = Join-Path $root $f
  if (Test-Path $p) { Copy-Item $p $stage -Force }
}
# 可选文档目录（只带产品文档，不带 out_audit 规格转储）
foreach ($d in 'docs', 'scripts') {
  $p = Join-Path $root $d
  if (Test-Path $p) { Copy-Item $p $stage -Recurse -Force }
}

$zip = Join-Path $outDir ("evse-platform-" + $stamp + ".zip")
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force
Remove-Item $stage -Recurse -Force
Write-Host ("release written: " + $zip)
Write-Host "已排除：.git / out_audit / out_mwess / nssm / 截图(jietu,liantong,shengcheng) / 规格文本(_pdf_*, _docx_*) / _search.py / *.docx / *.pdf"
