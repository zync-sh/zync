# Mark the stock line editor's input boundary without replacing the user's prompt,
# changing key bindings or sending any input. Profiles load normally before this.
& {
    try {
        if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { return }
        # Windows PowerShell can still discover an exact-name command through
        # module autoloading with ListImported. Require the live function first.
        if (-not (Test-Path -LiteralPath Function:\PSConsoleHostReadLine)) { return }
        $command = Get-Command PSConsoleHostReadLine -ListImported -ErrorAction SilentlyContinue
        if ($null -eq $command -or $command.ModuleName -ne 'PSReadLine') { return }
        # Windows PowerShell can mutate the original FunctionInfo when its
        # global name is replaced. Retain the editor's module before importing ours.
        $editorModule = $command.Module
        Import-Module $editorModule -Global -NoClobber -ErrorAction Stop
        $module = New-Module -Name ZyncPromptBoundary -ScriptBlock {
            $script:firstRead = $true
            $script:hasStatus = @([Microsoft.PowerShell.PSConsoleReadLine].GetMethods() | Where-Object {
                # PSReadLine 2.0 also has a three-argument overload, but its last
                # argument is CancellationToken. A Boolean converts to a cancelled
                # token there, so parameter count alone is not a capability check.
                $_.Name -eq 'ReadLine' -and $_.GetParameters().Count -eq 3 -and
                    ($_.GetParameters()[2].ParameterType -eq [Nullable[bool]] -or
                     $_.GetParameters()[2].ParameterType -eq [bool])
            }).Count -gt 0
            function PSConsoleHostReadLine {
                [System.Diagnostics.DebuggerHidden()]
                param()
                # Match the stock PSReadLine wrapper: capture $? before running anything.
                $lastRunStatus = $?
                Microsoft.PowerShell.Core\Set-StrictMode -Off
                if ($script:firstRead) {
                    $script:firstRead = $false
                    # EncodedCommand adds its own startup pipeline to session history.
                    # Remove that one generated entry before PSReadLine initializes;
                    # existing commands and the user's history file are untouched.
                    try {
                        $startup = Microsoft.PowerShell.Core\Get-History -Count 1 -ErrorAction Stop
                        if ($startup -and $startup.CommandLine.Contains('__ZYNC_PROMPT_NONCE__') -and
                            $startup.CommandLine.Contains('ZyncPromptBoundary')) {
                            Microsoft.PowerShell.Core\Clear-History -Id $startup.Id -ErrorAction Stop
                        }
                    } catch { }
                }
                # Console cursor queries clamp delayed wrapping to the last column.
                # Start input on the next row instead of letting PSReadLine overwrite
                # the final prompt character when the prompt reaches that margin.
                if ([Console]::CursorLeft -eq ([Console]::BufferWidth - 1)) {
                    [Console]::Write("`r`n")
                }
                [Console]::Write("$([char]27)]133;B;zync=__ZYNC_PROMPT_NONCE__$([char]7)")
                try {
                    if ($script:hasStatus) {
                        [Microsoft.PowerShell.PSConsoleReadLine]::ReadLine($host.Runspace, $ExecutionContext, $lastRunStatus)
                    } else {
                        [Microsoft.PowerShell.PSConsoleReadLine]::ReadLine($host.Runspace, $ExecutionContext)
                    }
                } finally {
                    [Console]::Write("$([char]27)]133;C;zync=__ZYNC_PROMPT_NONCE__$([char]7)")
                }
            }
            Export-ModuleMember -Function PSConsoleHostReadLine
        }
        Import-Module $module -Global -ErrorAction Stop
        # Follow PSReadLine's lifetime without removing a subsequently installed
        # user editor. Preserve any cleanup the original module already owns.
        $boundaryFunction = Get-Item -LiteralPath Function:\PSConsoleHostReadLine
        # FunctionInfo is mutable when the function is redefined. Snapshot its
        # original owner and ScriptBlock, rather than retaining a live identity.
        $boundaryOwner = $boundaryFunction.Module
        $boundaryScriptBlock = $boundaryFunction.ScriptBlock
        $previousOnRemove = $editorModule.OnRemove
        $editorModule.OnRemove = {
            try {
                if ($previousOnRemove) { & $previousOnRemove @args }
            } finally {
                $current = Get-Item -LiteralPath Function:\PSConsoleHostReadLine -ErrorAction SilentlyContinue
                if ($current -and $current.Module -eq $boundaryOwner -and
                    [object]::ReferenceEquals($current.ScriptBlock, $boundaryScriptBlock)) {
                    Remove-Item -LiteralPath Function:\PSConsoleHostReadLine -Force
                }
            }
        }.GetNewClosure()
    } catch {
        # Missing/disabled PSReadLine and restricted hosts keep their existing editor.
    }
}
