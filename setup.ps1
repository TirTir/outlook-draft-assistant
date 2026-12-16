param([switch]$Remove, [switch]$BuildOnly)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$id='DraftAssistant.Connect'
$cls='{0BA42E7A-2817-455F-8EC5-782DA5B444B3}'
$dir=Join-Path $env:LOCALAPPDATA 'OutlookDraftAssistant'
$file=Join-Path $dir 'DraftAssistant.dll'
if (!$BuildOnly -and (Get-Process OUTLOOK -ErrorAction SilentlyContinue)) {
    throw 'Close classic Outlook before installing or removing.'
}
if (!$Remove) {
    $compiler="$env:windir\Microsoft.NET\Framework\v4.0.30319\csc.exe"
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    & $compiler /nologo /target:library /platform:anycpu /codepage:65001 "/out:$file" /r:System.Net.Http.dll /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:Microsoft.CSharp.dll src\Rules.cs src\Addin.cs
    if ($LASTEXITCODE) { throw "Build failed ($LASTEXITCODE)" }
    if ($BuildOnly) { return }
    $name=[Reflection.AssemblyName]::GetAssemblyName($file).FullName
}
$views=@('Registry32')
if ([Environment]::Is64BitOperatingSystem) { $views+='Registry64' }
foreach ($view in $views) {
    $hive=[Microsoft.Win32.RegistryKey]::OpenBaseKey('CurrentUser',$view)
    $class="Software\Classes\CLSID\$cls"
    $prog="Software\Classes\$id"
    $addin="Software\Microsoft\Office\Outlook\Addins\$id"
    try {
        if ($Remove) {
            foreach ($key in @($addin,$prog,$class)) { $hive.DeleteSubKeyTree($key,$false) }
            continue
        }
        function Set-DraftEntry([string]$Path,[hashtable]$Values) {
            $key=$hive.CreateSubKey($Path)
            try { foreach ($k in $Values.Keys) { $key.SetValue($k,$Values[$k]) } }
            finally { $key.Dispose() }
        }
        Set-DraftEntry "$prog\CLSID" @{''=$cls}
        Set-DraftEntry "$class\ProgId" @{''=$id}
        Set-DraftEntry "$class\InprocServer32" @{
            ''='mscoree.dll'
            ThreadingModel='Both'
            Class='DraftAssistant.Connect'
            Assembly=$name
            RuntimeVersion='v4.0.30319'
            CodeBase=([uri]$file).AbsoluteUri
        }
        Set-DraftEntry $addin @{FriendlyName='Outlook Draft Assistant'; Description='Review selected text'; LoadBehavior=3}
    } finally { $hive.Dispose() }
}
if ($Remove) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
    Write-Host 'Removed.'
} else { Write-Host 'Installed. Start classic Outlook.' }
