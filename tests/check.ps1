$ErrorActionPreference='Stop'
Add-Type -Path "$PSScriptRoot/../src/Rules.cs"
function Assert-Rejected($old,$new,$current) {
    try { [void][DraftAssistant.Rules]::Validate($old,$new,$current) }
    catch { if ($_.Exception.GetBaseException() -is [InvalidOperationException]) { return }; throw }
    throw 'Unexpected write allowed'
}
Assert-Rejected 'one' 'new' 'changed'
Assert-Rejected 'one' "new`nline" 'one'
Assert-Rejected 'one' ' ' 'one'
Assert-Rejected 'one' "a`ab" 'one'
if ([DraftAssistant.Rules]::Validate("a`rb","c`r`nd","a`rb") -cne "c`rd") { throw 'CRLF' }
if (![DraftAssistant.Rules]::Prompt('setting.orig.json','short').Contains('setting.orig.json')) { throw 'Prompt' }
Write-Host '6 checks passed'
