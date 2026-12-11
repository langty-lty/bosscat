param(
    [Parameter(Mandatory = $true)][string]$Notification,
    [int]$Port = 19283
)

# Codex appends its notification JSON as one argument. Forward only metadata.
try {
    $event = $Notification | ConvertFrom-Json
    $metadata = @{
        type = $event.type
        'thread-id' = $event.'thread-id'
        cwd = $event.cwd
    } | ConvertTo-Json -Compress
    Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$Port/hooks/codex" -ContentType 'application/json' -Body $metadata -TimeoutSec 2 | Out-Null
} catch {
    # A closed companion must never interrupt an agent turn.
}
