param([string]$Title = '选择音频文件')
Add-Type -AssemblyName System.Windows.Forms
$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Title = $Title
$d.Filter = '音频文件|*.mp3;*.flac;*.wav;*.ogg;*.m4a;*.aac;*.opus|所有文件|*.*'
$d.Multiselect = $true
$d.CheckFileExists = $true
$ok = $d.ShowDialog()
if ($ok -eq [System.Windows.Forms.DialogResult]::OK) {
  $json = ConvertTo-Json @($d.FileNames) -Compress
} else {
  $json = '[]'
}
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Write-Output $json