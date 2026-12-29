#requires -Version 7.4
# Pull a completed snapshot over pinned SSH. Plaintext stays in memory unless explicitly restored.
[CmdletBinding(DefaultParameterSetName='Pull')]
param(
  [Parameter(Mandatory,ParameterSetName='Pull')][string]$Destination,
  [Parameter(Mandatory,ParameterSetName='Pull')][string]$IdentityFile,
  [Parameter(Mandatory,ParameterSetName='Pull')][string]$KnownHosts,
  [Parameter(ParameterSetName='Pull')][string]$Folder=(Join-Path $env:LOCALAPPDATA 'GrayArchive\Backups'),
  [Parameter(Mandatory,ParameterSetName='Restore')][string]$Archive,
  [Parameter(Mandatory,ParameterSetName='Restore')][string]$RestoreTo
)
$ErrorActionPreference='Stop'
if(!$IsWindows){throw 'Requires Windows DPAPI'}
$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
function Write-NewFile([string]$Path,[byte[]]$Data){
  $stream=[IO.File]::Open($Path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try{$stream.Write($Data);$stream.Flush($true)}finally{$stream.Dispose()}
}
if($PSCmdlet.ParameterSetName -eq 'Restore'){
  $plain=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($Archive),$null,$scope)
  try{Write-NewFile $RestoreTo $plain}finally{[Array]::Clear($plain)}
  return
}
if($Destination -notmatch '^[a-zA-Z0-9_][a-zA-Z0-9_.@-]+$'){throw 'Invalid SSH host'}
$ssh=[Diagnostics.ProcessStartInfo]::new('ssh.exe')
$ssh.UseShellExecute=$false;$ssh.RedirectStandardOutput=$true;$ssh.CreateNoWindow=$true
$remote='set -eu
cd /opt/gray-blog/current
GRAY_BACKUPS=/var/backups/gray-blog node tools/rotate-backups.cjs status >/dev/null
cd /var/backups/gray-blog/auto
file=$(ls -1 auto-*.sqlite | sort | tail -1)
test -f "$file"
test ! -L "$file"
test "$(stat -c %s "$file")" -le 134217728
sha256sum "$file"
cat "$file"'
foreach($arg in @('-T','-o','BatchMode=yes','-o','ConnectTimeout=10','-o','StrictHostKeyChecking=yes','-o',('UserKnownHostsFile="'+(Resolve-Path -LiteralPath $KnownHosts).Path+'"'),'-o','IdentitiesOnly=yes','-i',(Resolve-Path -LiteralPath $IdentityFile).Path,$Destination,$remote.Replace("`r",''))){$ssh.ArgumentList.Add($arg)}
$process=[Diagnostics.Process]::Start($ssh);$bytes=[IO.MemoryStream]::new()
try{
  $copy=$process.StandardOutput.BaseStream.CopyToAsync($bytes)
  if(!$process.WaitForExit(120000)){$process.Kill();throw 'Transfer timeout'}
  $copy.GetAwaiter().GetResult() | Out-Null
  if($process.ExitCode -ne 0){throw 'Transfer failed'}
  $bytes.Position=0;$header=''
  while(($c=$bytes.ReadByte()) -ne 10){if($c -lt 0 -or $header.Length -gt 128){throw 'Invalid snapshot header'};$header+=[char]$c}
  if($header -cnotmatch '^([a-f0-9]{64})  (auto-\d{13}-[A-Za-z0-9]{6}\.sqlite)$'){throw 'Invalid snapshot manifest'}
  $hash=$Matches[1];$name=$Matches[2];$plain=[byte[]]::new($bytes.Length-$bytes.Position);$bytes.ReadExactly($plain)
  if([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($plain)) -ne $hash){throw 'Transfer checksum mismatch'}
  $dir=[IO.Directory]::CreateDirectory($Folder).FullName;$target=Join-Path $dir "$name.dpapi"
  if(![IO.File]::Exists($target)){
    $encrypted=[Security.Cryptography.ProtectedData]::Protect($plain,$null,$scope)
    $temp=Join-Path $dir ([guid]::NewGuid().ToString()+'.partial')
    Write-NewFile $temp $encrypted
    [IO.File]::Move($temp,$target)
  }
  $test=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($target),$null,$scope)
  if([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($test)) -ne $hash){throw 'Local restore check failed'}
  Write-Output $target
}finally{
  if($plain){[Array]::Clear($plain)};if($test){[Array]::Clear($test)}
  [Array]::Clear($bytes.GetBuffer());$bytes.Dispose();$process.Dispose()
}
