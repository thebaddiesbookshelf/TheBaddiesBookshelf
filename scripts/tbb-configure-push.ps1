param([Parameter(Mandatory=$true)][ValidatePattern('^[a-z0-9]{20}$')][string]$ProjectRef)
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repo
if(-not (Test-Path 'supabase/functions/tbb-push-dispatch/index.ts')){throw 'Install the Package A update before configuring push.'}
if(-not (Get-Command node -ErrorAction SilentlyContinue)){throw 'Node.js is required for this setup.'}
if(-not (Get-Command npx -ErrorAction SilentlyContinue)){throw 'npm/npx is required for the Supabase CLI.'}
$dir=Join-Path $env:LOCALAPPDATA 'TBB-Push'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$keyfile=Join-Path $dir "$ProjectRef.key"
if(Test-Path -LiteralPath $keyfile){
    $sec=(Get-Content -LiteralPath $keyfile -Raw).Trim() | ConvertTo-SecureString
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try{$keys=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)|ConvertFrom-Json}
    finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
}else{
    $code="const c=require('crypto');const e=c.createECDH('prime256v1');e.generateKeys();const p=e.getPrivateKey();console.log(JSON.stringify({public:e.getPublicKey().toString('base64url'),private:Buffer.concat([Buffer.alloc(32-p.length),p]).toString('base64url'),secret:c.randomBytes(32).toString('hex')}))"
    $raw=& node -e $code
    if($LASTEXITCODE -ne 0){throw 'VAPID key creation failed.'}
    $keys=$raw|ConvertFrom-Json
    $raw|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString|Set-Content -LiteralPath $keyfile
}
if($keys.public -notmatch '^[A-Za-z0-9_-]{87}$' -or $keys.private -notmatch '^[A-Za-z0-9_-]{43}$' -or $keys.secret -notmatch '^[a-f0-9]{64}$'){throw 'Invalid local key material.'}
foreach ($item in @(
    @{Name='TBB_PUSH_VAPID_PUBLIC';Value=$keys.public},
    @{Name='TBB_PUSH_VAPID_PRIVATE';Value=$keys.private},
    @{Name='TBB_PUSH_DISPATCH_SECRET';Value=$keys.secret}
)) {
    Set-Clipboard -Value $item.Value
    $answer = Read-Host ("Save this secret in Supabase: " + $item.Name + ". Then type SAVED")
    if ($answer -ne 'SAVED') {
        throw 'Setup paused. Existing generated keys retained.'
    }
}

& npx.cmd --yes supabase functions deploy tbb-push-dispatch --remote=rmfmdetdykwfxxfzamhj --no-verify-jwt --use-api

if ($LASTEXITCODE -ne 0) {
    throw 'Push deployment failed.'
}
$sql=@'
BEGIN;
UPDATE public.tbb_push_config SET public_key='__KEY__' WHERE id=1;
DO $vault$
DECLARE v uuid;
BEGIN
 SELECT id INTO v FROM vault.secrets WHERE name='tbb_push_dispatch_secret' LIMIT 1;
 IF v IS NULL THEN PERFORM vault.create_secret('__SECRET__','tbb_push_dispatch_secret');
 ELSE PERFORM vault.update_secret(v,'__SECRET__'); END IF;
END $vault$;
SELECT cron.schedule('tbb-remote-push-dispatch','* * * * *',$job$
 SELECT net.http_post(
  url:='https://__PROJECT__.supabase.co/functions/v1/tbb-push-dispatch',
  headers:=jsonb_build_object('Content-Type','application/json','x-tbb-push-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='tbb_push_dispatch_secret' LIMIT 1)),
  body:='{}'::jsonb,timeout_milliseconds:=60000
 );
$job$);
COMMIT;
'@
Set-Clipboard -Value ($sql.Replace('__KEY__',$keys.public).Replace('__SECRET__',$keys.secret).Replace('__PROJECT__',$ProjectRef))
Write-Host 'SUCCESS: Push function deployed. PRIVATE activation SQL copied to clipboard. Paste it directly into your Supabase SQL editor, run it, then clear the clipboard. Do not share the SQL.' -ForegroundColor Green
