param(
  [ValidateSet('Menu','Start','Stop','Restart')][string]$Action='Menu'
)

$ErrorActionPreference='Stop'
$atlasRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$atlasServer=Join-Path $atlasRoot 'server\server.mjs'
$atlasPreviewServer=Join-Path $atlasRoot 'mobile\serve.mjs'
$atlasPort=8787
$atlasPreviewPort=8790
$atlasUrl="http://127.0.0.1:$atlasPort/"

function Get-AtlasListener {
  Get-NetTCPConnection -LocalPort $atlasPort -State Listen -ErrorAction SilentlyContinue
}

function Get-PreviewListener {
  Get-NetTCPConnection -LocalPort $atlasPreviewPort -State Listen -ErrorAction SilentlyContinue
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

function Get-PreviewProcess {
  $listeners=@(Get-PreviewListener)
  if(-not $listeners.Count){return}
  $ownerId=[int]$listeners[0].OwningProcess
  if(-not $ownerId){return}
  $process=Get-CimInstance Win32_Process -Filter ('ProcessId='+$ownerId)
  $entry=[Regex]::Escape($atlasPreviewServer)
  if($process -and $process.Name -ieq 'node.exe' -and $process.CommandLine -match ('(?:^|\s)"?'+$entry+'"?($|\s)')){
    return $process
  }
}

function Get-LanAddresses {
  $physical=@{}
  foreach($adapter in @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue)){
    $physical[[int]$adapter.ifIndex]=$true
  }
  $metrics=@{}
  foreach($iface in @(Get-NetIPInterface -AddressFamily IPv4 -ErrorAction SilentlyContinue)){
    $metrics[[int]$iface.InterfaceIndex]=[int]$iface.InterfaceMetric
  }
  $gateways=@{}
  foreach($route in @(Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue)){
    if($route.NextHop -eq '0.0.0.0'){continue}
    $id=[int]$route.InterfaceIndex
    $metric=[int]$route.RouteMetric
    if(-not $gateways.ContainsKey($id) -or $metric -lt $gateways[$id]){$gateways[$id]=$metric}
  }
  Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and -not $_.SkipAsSource } |
    Sort-Object @{Expression={
      $id=[int]$_.InterfaceIndex
      if($physical.ContainsKey($id)){
        if($gateways.ContainsKey($id)){0}else{1}
      }elseif($gateways.ContainsKey($id)){2}else{3}
    }},@{Expression={
      $id=[int]$_.InterfaceIndex
      $metric=if($metrics.ContainsKey($id)){$metrics[$id]}else{65535}
      $metric+[int]$gateways[$id]
    }},InterfaceIndex,IPAddress
}

function Get-NodePath {
  $node=(Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue).Source
  if(-not $node){throw 'Install Node.js 22 or newer and add it to PATH.'}
  return $node
}

function Show-PreviewAddresses {
  $lan=@(Get-LanAddresses)
  if(-not $lan.Count){
    Write-Host "  LAN preview is running on port $atlasPreviewPort, but no LAN IPv4 address was found."
    return
  }
  Write-Host '  Open one of these addresses on your phone on the same trusted network:'
  foreach($address in $lan){
    Write-Host ('    http://{0}:{1}/  ({2})' -f $address.IPAddress,$atlasPreviewPort,$address.InterfaceAlias)
  }
  $first=$lan[0]
  $url=('http://{0}:{1}/' -f $first.IPAddress,$atlasPreviewPort)
  Write-Host '  Scan with your phone camera:'
  $node=Get-NodePath
  $qrJson=& $node (Join-Path $atlasRoot 'tools\preview-qr.mjs') $url
  if($LASTEXITCODE -ne 0){throw 'Could not generate the LAN QR code.'}
  foreach($line in ($qrJson | ConvertFrom-Json)){
    Write-Host $line -ForegroundColor Black -BackgroundColor White
  }
}

function Start-Desktop($atlasNode) {
  if(Get-AtlasProcess){
    Write-Host "Calendar Atlas is already running: $atlasUrl"
    return
  }
  if(Get-AtlasListener){throw 'Port 8787 is occupied. Close that service before starting this copy of Calendar Atlas.'}
  $portBefore=$env:PORT
  try{
    $env:PORT=[string]$atlasPort
    $atlasChild=Start-Process -FilePath $atlasNode -ArgumentList ('"'+$atlasServer+'"') -WorkingDirectory $atlasRoot -WindowStyle Hidden -PassThru
  }finally{$env:PORT=$portBefore}
  $atlasDeadline=[DateTime]::UtcNow.AddSeconds(12)
  while(-not(Get-AtlasProcess)){
    $atlasChild.Refresh()
    if($atlasChild.HasExited -or [DateTime]::UtcNow -gt $atlasDeadline){
      throw 'Calendar Atlas did not start. Run npm start in this project to see the server output.'
    }
    Start-Sleep -Milliseconds 200
  }
  Start-Process $atlasUrl
  Write-Host "Calendar Atlas is ready: $atlasUrl"
}

function Start-Preview($atlasNode) {
  $previewProcess=Get-PreviewProcess
  if($previewProcess){
    Write-Host "Refreshing the LAN preview on port $atlasPreviewPort..."
    Stop-AtlasProcess $previewProcess
  }
  if(Get-PreviewListener){throw "Port $atlasPreviewPort is occupied. Close that service before starting the LAN preview."}
  Write-Host 'Building the mobile preview (no bundled data)...'
  $buildOutput = & $atlasNode (Join-Path $atlasRoot 'tools\build-mobile.mjs') --data-less 2>&1
  if($LASTEXITCODE -ne 0){
    Write-Host ($buildOutput -join [Environment]::NewLine)
    throw 'The mobile preview build failed.'
  }
  $portBefore=$env:PORT
  try{
    $env:PORT=[string]$atlasPreviewPort
    $previewChild=Start-Process -FilePath $atlasNode -ArgumentList ('"'+$atlasPreviewServer+'"') -WorkingDirectory $atlasRoot -WindowStyle Hidden -PassThru
  }finally{$env:PORT=$portBefore}
  $previewDeadline=[DateTime]::UtcNow.AddSeconds(12)
  while(-not(Get-PreviewProcess)){
    $previewChild.Refresh()
    if($previewChild.HasExited -or [DateTime]::UtcNow -gt $previewDeadline){
      throw 'The LAN preview did not start. Run node mobile\serve.mjs to see the output.'
    }
    Start-Sleep -Milliseconds 200
  }
  Write-Host "LAN preview is ready on port $atlasPreviewPort."
  Show-PreviewAddresses
  Write-Host '  The preview runs on the same trusted network and contains no bundled calendar, places or configuration.'
}

function Invoke-Start {
  $atlasNode=Get-NodePath
  Start-Desktop $atlasNode
  Start-Preview $atlasNode
}

function Stop-AtlasProcess($service){
  $process=Get-Process -Id $service.ProcessId -ErrorAction SilentlyContinue
  if(-not $process){return}
  $null=$process.Handle
  Stop-Process -InputObject $process
  if(-not $process.WaitForExit(10000)){
    throw "Process $($service.ProcessId) did not stop within 10 seconds."
  }
}

function Invoke-Stop {
  $desktop=Get-AtlasProcess
  if($desktop){
    Stop-AtlasProcess $desktop
    Write-Host 'Calendar Atlas stopped.'
  }elseif(Get-AtlasListener){
    Write-Host 'Port 8787 is occupied by another process; not stopping it.'
  }else{
    Write-Host 'Calendar Atlas is already stopped.'
  }
  $preview=Get-PreviewProcess
  if($preview){
    Stop-AtlasProcess $preview
    Write-Host 'LAN preview stopped.'
  }elseif(Get-PreviewListener){
    Write-Host "Port $atlasPreviewPort is occupied by another process; not stopping it."
  }else{
    Write-Host 'LAN preview is already stopped.'
  }
}

function Invoke-Restart {
  Invoke-Stop
  Invoke-Start
}

function Invoke-AtlasAction([string]$action) {
  switch($action){
    'Start' {Invoke-Start}
    'Stop' {Invoke-Stop}
    'Restart' {Invoke-Restart}
    default {throw "Unknown action: $action"}
  }
}

if($Action -eq 'Menu'){
  $actions=@{'1'='Start';'2'='Stop';'3'='Restart'}
  $result=@()
  function Show-AtlasMenu {
    Clear-Host
    Write-Host 'Calendar Atlas'
    Write-Host '[1] Start both   [2] Stop both   [3] Restart both   [0] Exit'
    Write-Host ''
  }
  while($true){
    Show-AtlasMenu
    $result | ForEach-Object {
      if($_ -is [System.Management.Automation.InformationRecord]){
        $message=$_.MessageData
        if($null -ne $message.ForegroundColor -and $null -ne $message.BackgroundColor){
          Write-Host $message.Message -ForegroundColor $message.ForegroundColor -BackgroundColor $message.BackgroundColor
        }else{
          Write-Host $message.Message
        }
      }else{
        Write-Host $_
      }
    }
    Write-Host ''
    $choice=Read-Host 'Choose an action'
    if($choice -eq '0'){return}
    if(-not $actions.ContainsKey($choice)){
      $result=@('Select 1, 2, 3 or 0.')
      continue
    }
    Show-AtlasMenu
    Write-Host ($actions[$choice]+' in progress...')
    try{$result=@(Invoke-AtlasAction $actions[$choice] 6>&1)}
    catch{$result=@($_.Exception.Message)}
  }
}else{
  Invoke-AtlasAction $Action
}
