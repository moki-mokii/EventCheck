$ErrorActionPreference = 'Stop'
$envPath = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
$key = Read-Host 'DeepSeek API key' -AsSecureString
$buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
try {
    $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer).Trim()
    if ($value -notmatch '^sk-[A-Za-z0-9_-]+$') { throw 'Enter a DeepSeek key starting with sk-.' }
    $lines = @(if (Test-Path -LiteralPath $envPath) {
        Get-Content -LiteralPath $envPath | Where-Object { $_ -notmatch '^\s*(export\s+)?DEEPSEEK_API_KEY\s*=' }
    })
    $lines += "DEEPSEEK_API_KEY=$value"
    [IO.File]::WriteAllLines($envPath, [string[]]$lines)
    Write-Host 'Saved the local key. Restart EventCheck to load it.'
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer)
    $value = $null
    $key.Dispose()
}
