param([string]$KeyDir,[ValidateSet('seal','open')][string]$Operation,[ValidateSet('A','B')][string]$Site,[ValidateSet('course')][string]$Project)
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
function RSAKey([string]$name,[bool]$create) {
    $rsa=[Security.Cryptography.RSACryptoServiceProvider]::new(3072)
    if (-not (Test-Path Variable:IsWindows) -or $IsWindows) { $rsa.PersistKeyInCsp=$false }
    $path=[IO.Path]::Combine($KeyDir,$name+'.xml')
    if ([IO.File]::Exists($path)) {$rsa.FromXmlString([IO.File]::ReadAllText($path))}
    elseif ($create) {
        [IO.Directory]::CreateDirectory($KeyDir) | Out-Null
        $tmp=$path+'.'+[Guid]::NewGuid().ToString('N')
        [IO.File]::WriteAllText($tmp,$rsa.ToXmlString($true))
        [IO.File]::Move($tmp,$path)
    } else {throw 'Unknown issuer/recipient'}
    return $rsa
}
function B64([byte[]]$raw) { return [Convert]::ToBase64String($raw) }
function Un64([string]$b) { return ,([Convert]::FromBase64String($b)) }
function SignedBytes($obj) {
    $str="ad-exchange/1:$Site`:$Project`:"+$obj.wrapped+':'+$obj.iv+':'+$obj.ciphertext
    return ,([Text.Encoding]::ASCII.GetBytes($str))
}
$siteKey=RSAKey ('issuer-'+$Site) ($Operation -eq 'seal')
$recipient=RSAKey ('recipient-'+$Project) ($Operation -eq 'seal')
$aes=[Security.Cryptography.Aes]::Create()
$aes.KeySize=256
$aes.Mode='CBC'
$aes.Padding='PKCS7'
$content=[Console]::In.ReadToEnd()
if ($Operation -eq 'seal') {
    $bytes=[Text.Encoding]::UTF8.GetBytes($content)
    $enc=$aes.CreateEncryptor();$ct=$enc.TransformFinalBlock($bytes,0,$bytes.Length)
    $obj=[ordered]@{wrapped=(B64 ($recipient.Encrypt($aes.Key,$true)));iv=(B64 $aes.IV);ciphertext=(B64 $ct)}
    $obj.signature=B64 ($siteKey.SignData((SignedBytes $obj),'SHA256'))
    [Console]::Write(($obj | ConvertTo-Json -Compress))
} else {
    $obj=$content | ConvertFrom-Json
    if (-not $siteKey.VerifyData((SignedBytes $obj),'SHA256',(Un64 $obj.signature))) {throw 'Signature mismatch'}
    $aes.Key=$recipient.Decrypt((Un64 $obj.wrapped),$true);$aes.IV=Un64 $obj.iv
    $ct=Un64 $obj.ciphertext;$dec=$aes.CreateDecryptor()
    $bytes=$dec.TransformFinalBlock($ct,0,$ct.Length)
    [Console]::Write([Text.Encoding]::UTF8.GetString($bytes))
}
$aes.Dispose();$siteKey.Dispose();$recipient.Dispose()

