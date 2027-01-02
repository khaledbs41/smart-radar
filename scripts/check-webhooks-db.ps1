param([string]$BaseUrl = "https://smart-radar-7fcj.vercel.app/api/carriers/webhook")
$ErrorActionPreference = "Stop"
$js = @'
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
(async () => {
  const rows = await p.carrierConfig.findMany({
    where: { enabled: true, webhookToken: { not: null } },
    select: { merchantId: true, carrierKey: true, webhookToken: true }
  });
  console.log(JSON.stringify(rows));
  await p.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
'@
$raw = $js | node -
$configs = $raw | ConvertFrom-Json
if (-not $configs) { Write-Host "[WARN] No enabled carrier configs found." -ForegroundColor Yellow; exit 0 }
$failures = 0
foreach ($cfg in $configs) {
  $uri = "$BaseUrl/$($cfg.carrierKey)/$($cfg.webhookToken)"
  try {
    $res = Invoke-RestMethod -Method Get -Uri $uri -TimeoutSec 15
    if ($res.ok -and $res.ready) { Write-Host ("[OK]   {0,-15} merchant={1}" -f $cfg.carrierKey, $cfg.merchantId) -ForegroundColor Green }
    else { $failures++; Write-Host ("[WARN] {0,-15} merchant={1}" -f $cfg.carrierKey, $cfg.merchantId) -ForegroundColor Yellow }
  } catch {
    $failures++; $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { "ERR" }
    Write-Host ("[FAIL] {0,-15} merchant={1} status={2}" -f $cfg.carrierKey, $cfg.merchantId, $code) -ForegroundColor Red
  }
}
if ($failures -gt 0) { exit 1 }
