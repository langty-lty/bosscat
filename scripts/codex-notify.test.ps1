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
foreach ($case in @(
    @{ Json = '{"type":"turn_aborted","thread-id":"test","reason":"interrupted"}'; Reason = 'interrupted' },
    @{ Json = '{"type":"turn_aborted","thread-id":"test","payload":{"reason":"cancelled","text":"PRIVATE"}}'; Reason = 'cancelled' },
    @{ Json = '{"type":"turn_aborted","thread-id":"test","reason":"failed","payload":{"reason":"interrupted"}}'; Reason = 'failed' },
    @{ Json = '{"type":"turn_aborted","thread-id":"test","reason":{"text":"PRIVATE"}}'; Reason = $null },
    @{ Json = '{"type":"turn_aborted","thread-id":"test","payload":{"reason":{"text":"PRIVATE"}}}'; Reason = $null }
)) {
    $script:forwarded = $null
    & $adapter -Notification $case.Json
    if ($null -eq $script:forwarded) { throw 'Aborted notification was not forwarded' }
    $body = $script:forwarded.Body | ConvertFrom-Json
    if ($body.reason -ne $case.Reason) { throw 'Cancellation reason was not forwarded safely' }
    if ($script:forwarded.Body -match 'PRIVATE|payload') { throw 'Private abort fields leaked' }
}
$script:forwarded = $null
& $adapter -Notification 'invalid JSON'
if ($null -ne $script:forwarded) { throw 'Invalid JSON was forwarded' }
Write-Output 'Codex notify adapter: cancellation reasons, privacy, port override and invalid-input checks passed.'
