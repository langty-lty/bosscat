$ErrorActionPreference = 'Stop'
$script:forwarded = $null
function Invoke-RestMethod {
    param($Method, $Uri, $ContentType, $Body, $TimeoutSec)
    $script:forwarded = @{ Uri = $Uri; Body = $Body; Timeout = $TimeoutSec }
}

$adapter = [scriptblock]::Create((Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'codex-notify.ps1')))
& $adapter -Notification '{"type":"agent-turn-complete","thread-id":"test","cwd":"C:/project","input-messages":["PRIVATE PROMPT"],"last-assistant-message":"PRIVATE CODE"}' -Port 19284
if ($null -eq $script:forwarded) { throw 'Notification was not forwarded' }
if ($script:forwarded.Uri -ne 'http://127.0.0.1:19284/hooks/codex') { throw 'Port override failed' }
if ($script:forwarded.Body -match 'PRIVATE|input-messages|last-assistant-message') { throw 'Private fields leaked' }
$body = $script:forwarded.Body | ConvertFrom-Json
if ($body.'thread-id' -ne 'test' -or $body.type -ne 'agent-turn-complete') { throw 'Metadata missing' }
$script:forwarded = $null
& $adapter -Notification 'invalid JSON'
if ($null -ne $script:forwarded) { throw 'Invalid JSON was forwarded' }
Write-Output 'Codex notify adapter: privacy, port override and invalid-input checks passed.'
