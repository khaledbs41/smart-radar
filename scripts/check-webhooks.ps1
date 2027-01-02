param(
[string]$BaseUrl = "https://smart-radar-7fcj.vercel.app/api/carriers/webhook"
)

$ErrorActionPreference = "Stop"

$checks = @(
@{ provider = "ecom_delivery"; token = "wh_d06620ae503c94427e247e76" },
@{ provider = "yalidine";      token = "wh_c80a98a9f0e16d59c8300197" },
@{ provider = "zr_express";    token = "wh_03d4b3f887e71cc256ea5c88" },
@{ provider = "noest";         token = "wh_40ef5321372b53499fc91f77" }
)

$failures = 0

foreach ($c in $checks) {
$uri = "$BaseUrl/$($c.provider)/$($c.token)"
try {
$res = Invoke-RestMethod -Method Get -Uri $uri -TimeoutSec 15
if ($res.ok -and $res.ready) {
  Write-Host ("[OK]   {0,-15} carrier={1}" -f $c.provider, $res.carrierName) -ForegroundColor Green
} else {
  $failures++
  Write-Host ("[WARN] {0,-15} ok={1} ready={2}" -f $c.provider, $res.ok, $res.ready) -ForegroundColor Yellow
}
} catch {
$failures++
$status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { "ERR" }
Write-Host ("[FAIL] {0,-15} status={1}" -f $c.provider, $status) -ForegroundColor Red
}
}

if ($failures -gt 0) {
exit 1
}
