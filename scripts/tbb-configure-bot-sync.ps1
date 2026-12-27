param(
 [ValidateSet('Configure','CopyFairy','CopyArchivist')][string]$Action='Configure',
 [ValidatePattern('^[a-z0-9]{20}$')][string]$ProjectRef='rmfmdetdykwfxxfzamhj'
)
$ErrorActionPreference='Stop'
$dir=Join-Path $env:LOCALAPPDATA 'TBB-BotSync'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$keyfile=Join-Path $dir "$ProjectRef.key"
if(Test-Path -LiteralPath $keyfile){
 $secure=(Get-Content -LiteralPath $keyfile -Raw).Trim() | ConvertTo-SecureString
 $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{$keys=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)|ConvertFrom-Json}
 finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
}elseif($Action -eq 'Configure'){
 $answer=Read-Host 'Generate NEW sync secrets? If either bot already has a live sync secret, stop and use its existing secret instead. Type NEW to continue'
 if($answer -ne 'NEW'){throw 'Stopped without changing secrets.'}
 $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
 function New-Key {$bytes=New-Object byte[] 32;$rng.GetBytes($bytes);[BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()}
 try{$keys=[pscustomobject]@{fairy=(New-Key);archivist=(New-Key)}}
 finally{$rng.Dispose()}
 $keys|ConvertTo-Json -Compress|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString|Set-Content -LiteralPath $keyfile
}else{throw 'No locally stored sync keys. Run Configure first.'}
if($keys.fairy -notmatch '^[0-9a-f]{64}$' -or $keys.archivist -notmatch '^[0-9a-f]{64}$' -or $keys.fairy -eq $keys.archivist){throw 'Invalid stored keys.'}
if($Action -eq 'CopyFairy'){Set-Clipboard -Value $keys.fairy;Write-Host 'Book Fairy private secret copied. Paste directly into Northflank; do not send it in chat.';return}
if($Action -eq 'CopyArchivist'){Set-Clipboard -Value $keys.archivist;Write-Host 'Archivist private secret copied. Paste directly into Northflank; do not send it in chat.';return}
$repo=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repo
if(-not (Get-Command npx.cmd -ErrorAction SilentlyContinue)){throw 'Install Node.js/npm first.'}
foreach($fn in @('tbb-discord-rewards-sync','tbb-archivist-sync')){if(-not (Test-Path "supabase/functions/$fn/index.ts")){throw "Missing website function $fn. Install Package B first."}}
$tmp=Join-Path $dir ('secrets-'+[guid]::NewGuid().ToString('N')+'.env')
try{
 [IO.File]::WriteAllText($tmp,("TBB_DISCORD_REWARDS_SECRET="+$keys.fairy+"`nTBB_ARCHIVIST_SECRET="+$keys.archivist+"`n"),[Text.UTF8Encoding]::new($false))
 $env:SUPABASE_YES='true'
 $helpText=(& npx.cmd --yes supabase secrets set --help 2>&1 | Out-String)
 if($LASTEXITCODE -ne 0){throw 'Supabase CLI unavailable.'}
 $target=if($helpText -match '\-\-remote'){ @("--remote=$ProjectRef") } elseif($helpText -match '\-\-project-ref'){@('--project-ref',$ProjectRef)}else{throw 'Cannot identify CLI explicit project flag; no secret changes made.'}
 & npx.cmd --yes supabase secrets set --env-file $tmp @target
 if($LASTEXITCODE -ne 0){throw 'Secret configuration failed. Sign in with npx.cmd --yes supabase login and retry.'}
 $deployHelp=(& npx.cmd --yes supabase functions deploy --help 2>&1 | Out-String)
 if($LASTEXITCODE -ne 0){throw 'Could not inspect deploy flags.'}
 $target=if($deployHelp -match '\-\-remote'){@("--remote=$ProjectRef")}elseif($deployHelp -match '\-\-project-ref'){@('--project-ref',$ProjectRef)}else{throw 'Cannot identify explicit project flag.'}
 $extra=if($deployHelp -match '\-\-use-api'){@('--use-api')}else{@()}
 foreach($fn in @('tbb-discord-rewards-sync','tbb-archivist-sync')){
   & npx.cmd --yes supabase functions deploy $fn @target --no-verify-jwt @extra
   if($LASTEXITCODE -ne 0){throw "Deployment failed for $fn. Retry with the same saved secrets."}
 }
}finally{
 Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue
 Remove-Item Env:SUPABASE_YES -ErrorAction SilentlyContinue
}
Write-Host 'SUCCESS: Both bot sync endpoints deployed. Use CopyFairy and CopyArchivist to copy separate secrets locally into the authorized Northflank services.' -ForegroundColor Green
