# BaseGOS71 WEB - change le code de l'espace formateur.
# Le code n'est jamais ecrit dans le site : seule son empreinte SHA-256 est placee dans js\app.js
# Le code est demande ici, masque, et reste sur ce PC.
# -Code : reserve aux essais automatiques ; sinon le code est saisi au clavier (masque).
param([string]$Code = "", [switch]$SansEnregistrer)
$ErrorActionPreference = "Stop"
$racine = Split-Path -Parent $PSScriptRoot
$app = Join-Path $racine "js\app.js"
$idx = Join-Path $racine "index.html"
$u8 = New-Object System.Text.UTF8Encoding($false)

function Lire-Secret([string]$invite) {
  $s = Read-Host $invite -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
function Empreinte([string]$texte) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $oct = $sha.ComputeHash($u8.GetBytes($texte))
  return (($oct | ForEach-Object { $_.ToString("x2") }) -join "")
}

Write-Host ""
Write-Host "  Nouveau code formateur de BaseGOS71 WEB (aucune autre application n est touchee)."
Write-Host "  10 a 40 caracteres : lettres, chiffres, tiret, espace. Pas d'accents."
Write-Host ""
if ($Code -eq "") {
  $c1 = Lire-Secret "  Nouveau code"
  $c2 = Lire-Secret "  Retapez-le   "
  if ($c1 -ne $c2) { throw "Les deux saisies sont differentes. Rien n'a ete modifie." }
  $Code = $c1
}
$Code = $Code.Trim()
if ($Code -notmatch '^[A-Za-z0-9 \-]{10,40}$') { throw "Code refuse : 10 a 40 caracteres, lettres/chiffres/tiret/espace uniquement. Rien n'a ete modifie." }

$hash = Empreinte $Code.ToUpperInvariant()      # le site compare sha256(saisie.trim().toUpperCase())
$js = [IO.File]::ReadAllText($app, $u8)
$motif = '(const EMPREINTE_CODE = ")[0-9a-f]{64}(")'
if ($js -notmatch $motif) { throw "Ligne EMPREINTE_CODE introuvable dans js\app.js. Rien n'a ete modifie." }
if ($js -match ('EMPREINTE_CODE = "' + $hash + '"')) { throw "Ce code est deja le code de BaseGOS71 WEB. Rien n'a ete modifie." }
$js = [regex]::Replace($js, $motif, '${1}' + $hash + '${2}')
[IO.File]::WriteAllText($app, $js, $u8)

$html = [IO.File]::ReadAllText($idx, $u8)
$html = [regex]::Replace($html, 'js/app\.js\?v=(\d+)', { param($m) 'js/app.js?v=' + ([int]$m.Groups[1].Value + 1) })
[IO.File]::WriteAllText($idx, $html, $u8)

Write-Host ""
Write-Host "  OK : js\app.js contient la nouvelle empreinte, index.html a une nouvelle version de app.js."
if (-not $SansEnregistrer) {
  $rep = Read-Host "  Noter le code dans 'code formateur.txt' sur ce PC (fichier jamais envoye a GitHub) ? (O/N)"
  if ($rep -match '^[oOyY]') {
    [IO.File]::WriteAllText((Join-Path $racine "code formateur.txt"), "Code formateur BaseGOS71 WEB :`r`n$Code`r`n", $u8)
    Write-Host "  Code note dans : $racine\code formateur.txt"
  }
}
Write-Host ""
Write-Host "  PROCHAINE ETAPE : double-cliquez sur 'Publier sur GitHub.bat' pour mettre le changement en ligne."
