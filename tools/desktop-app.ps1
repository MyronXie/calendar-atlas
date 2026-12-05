param(
  [ValidateSet('Menu','Start','Stop','Status','Preview')][string]$Action='Menu'
)

$ErrorActionPreference='Stop'
$atlasRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$atlasServer=Join-Path $atlasRoot 'server\server.mjs'
$atlasPort=8787
$atlasUrl="http://127.0.0.1:$atlasPort/"
$atlasInteractive=$false

function Get-AtlasListener {
  Get-NetTCPConnection -LocalPort $atlasPort -State Listen -ErrorAction SilentlyContinue
}

function Get-AtlasProcess {
  $listeners=@(Get-AtlasListener)
  if(-not $listeners.Count){return}
  try{$health=Invoke-RestMethod -Uri ($atlasUrl+'api/health') -TimeoutSec 2}catch{return}
  if($health.app -ne 'calendar-atlas' -or $health.pid -notin $listeners.OwningProcess){return}
  $process=Get-CimInstance Win32_Process -Filter ('ProcessId='+[int]$health.pid)
  $entry=[Regex]::Escape($atlasServer)
  if($process -and $process.Name -ieq 'node.exe' -and $process.CommandLine -match ('(?:^|\s)"?'+$entry+'"?($|\s)')){
    return $process
  }
}

if($Action -eq 'Menu'){
  Write-Host 'Calendar Atlas'
  Write-Host '[1] Open or start   [2] Stop   [3] Status   [4] Mobile LAN preview   [0] Exit'
  switch(Read-Host 'Choose an action'){
    '1' {$Action='Start'}
    '2' {$Action='Stop'}
    '3' {$Action='Status'}
    '4' {$Action='Preview'}
    '0' {return}
    default {throw 'Select 1, 2, 3, 4 or 0.'}
  }
  $atlasInteractive=$true
}

if($Action -eq 'Preview'){
  $previewPort=8790
  if(Get-NetTCPConnection -LocalPort $previewPort -State Listen -ErrorAction SilentlyContinue){
    throw "Port $previewPort is already in use. Stop the previous preview before building again."
  }
  $atlasNode=(Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue).Source
  if(-not $atlasNode){throw 'Install Node.js 22 or newer and add it to PATH.'}
  & $atlasNode (Join-Path $atlasRoot 'tools\build-mobile.mjs') --data-less
  if($LASTEXITCODE -ne 0){throw 'The mobile preview build failed.'}
  Write-Host 'Open one of these addresses on your phone on the same trusted network:'
  Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred | Where-Object {
    $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*'
  } | ForEach-Object {Write-Host ('  http://{0}:{1}/  ({2})' -f $_.IPAddress,$previewPort,$_.InterfaceAlias)}
  Write-Host 'Press Ctrl+C to stop. The preview contains no bundled calendar, places or configuration.'
  $atlasPortBefore=$env:PORT
  try{
    $env:PORT=[string]$previewPort
    & $atlasNode (Join-Path $atlasRoot 'mobile\serve.mjs')
    if($LASTEXITCODE -ne 0){throw 'The mobile preview server stopped with an error.'}
  }finally{$env:PORT=$atlasPortBefore}
  return
}

$atlasProcess=Get-AtlasProcess
switch($Action){
  'Status' {
    if($atlasProcess){Write-Host "Calendar Atlas is running: $atlasUrl"}
    elseif(Get-AtlasListener){Write-Host 'Port 8787 is occupied by another process.'}
    else {Write-Host 'Calendar Atlas is stopped.'}
  }
  'Start' {
    if(-not $atlasProcess){
      if(Get-AtlasListener){throw 'Port 8787 is occupied. Close that service before starting this copy of Calendar Atlas.'}
      $atlasNode=(Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue).Source
      if(-not $atlasNode){throw 'Install Node.js 22 or newer and add it to PATH.'}
      $atlasPortBefore=$env:PORT
      try{
        $env:PORT=[string]$atlasPort
        $atlasChild=Start-Process -FilePath $atlasNode -ArgumentList ('"'+$atlasServer+'"') -WorkingDirectory $atlasRoot -WindowStyle Hidden -PassThru
      }finally{$env:PORT=$atlasPortBefore}
      $atlasDeadline=[DateTime]::UtcNow.AddSeconds(12)
      while(-not(Get-AtlasProcess)){
        $atlasChild.Refresh()
        if($atlasChild.HasExited -or [DateTime]::UtcNow -gt $atlasDeadline){
          throw 'Calendar Atlas did not start. Run npm start in this project to see the server output.'
        }
        Start-Sleep -Milliseconds 200
      }
    }
    Start-Process $atlasUrl
    Write-Host "Calendar Atlas is ready: $atlasUrl"
  }
  'Stop' {
    if($atlasProcess){
      Stop-Process -Id $atlasProcess.ProcessId
      Write-Host 'Calendar Atlas stopped.'
    }elseif(Get-AtlasListener){
      throw 'Port 8787 is occupied by another process. Stop it from the terminal or application that started it.'
    }else{
      Write-Host 'Calendar Atlas is already stopped.'
    }
  }
}
if($atlasInteractive -and $Action -ne 'Start'){[void](Read-Host 'Press Enter to close')}
