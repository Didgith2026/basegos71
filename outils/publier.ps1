# Publie le site BaseGOS71 WEB sur GitHub Pages, puis VERIFIE que c'est vraiment en ligne.
#   1. Codes d'acces : lit le contenu copie depuis l'espace formateur (presse-papiers, sinon Telechargements)
#   2. Liste ce qui va partir et demande confirmation
#   3. git add / commit / push
#   4. Suit la construction du site par GitHub
#   5. Controle en ligne, fichier par fichier, que la version publiee est bien la votre
# Options : -SansPublier (essai : ne modifie rien, n'envoie rien)  -Oui (pas de question)
#           -VerifierSeulement (ne publie pas, controle seulement l'etat en ligne)
param(
  [switch]$SansPublier,
  [switch]$Oui,
  [switch]$VerifierSeulement,
  [string]$Telechargements = "",
  [string]$Depot = (Split-Path -Parent $PSScriptRoot),
  [int]$DelaiMax = 300
)
$ErrorActionPreference = "Continue"   # les commandes git ecrivent sur stderr : on controle $LASTEXITCODE nous-memes
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$SITE = "https://didgith2026.github.io/basegos71/"          # à adapter : adresse du site publié (GitHub Pages)
$DEPOT_GH = "Didgith2026/basegos71"                       # à adapter : compte/depot GitHub

function Titre($n, $t) { Write-Host ""; Write-Host ("[{0}/4] {1}" -f $n, $t) -ForegroundColor Cyan }
function Ok($t)   { Write-Host ("  OK  " + $t) -ForegroundColor Green }
function Info($t) { Write-Host ("      " + $t) }
function Avert($t){ Write-Host ("  /!\ " + $t) -ForegroundColor Yellow }

# ---- identifiant git (blob) d'un contenu : permet de comparer sans tenir compte des fins de ligne locales ----
function Get-BlobId([byte[]]$octets) {
  $entete = [Text.Encoding]::ASCII.GetBytes("blob " + $octets.Length + [char]0)
  $tout = New-Object byte[] ($entete.Length + $octets.Length)
  [Array]::Copy($entete, 0, $tout, 0, $entete.Length)
  [Array]::Copy($octets, 0, $tout, $entete.Length, $octets.Length)
  $sha = [Security.Cryptography.SHA1]::Create()
  -join ($sha.ComputeHash($tout) | ForEach-Object { $_.ToString("x2") })
}
# contenu REEL du site en ligne (adresse unique a chaque lecture : aucun cache). $null si absent (404).
function Get-EnLigne([string]$chemin) {
  $url = $SITE + ($chemin -replace " ", "%20") + "?t=" + [DateTime]::Now.Ticks
  try {
    $r = Invoke-WebRequest -Uri $url -UseBasicParsing -ErrorAction Stop -TimeoutSec 25 -Headers @{ "Cache-Control" = "no-cache"; "Pragma" = "no-cache" }
    return ,($r.RawContentStream.ToArray())
  } catch {
    if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return $null }
    return ,"ERREUR"   # 503, delai depasse... : GitHub est en train de publier, on reessaiera au prochain tour
  }
}
function Get-Empreintes([string]$txt) {
  ,@([regex]::Matches($txt, 'h:\s*"([0-9a-f]{64})"') | ForEach-Object { $_.Groups[1].Value })
}
function Get-LignesCodes([string]$txt) {
  ,@([regex]::Matches($txt, '\{\s*h:\s*"[0-9a-f]{64}"[^}]*\}') | ForEach-Object { ($_.Value -replace "\s+", " ").Trim() })
}

try {
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
  Set-Location $Depot
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw "git est introuvable sur ce PC." }
  git rev-parse --is-inside-work-tree *> $null
  if ($LASTEXITCODE -ne 0) { throw "Ce dossier n'est pas un depot git : $Depot" }
  $branche = (git rev-parse --abbrev-ref HEAD).Trim()
  if ($branche -ne "main") { Avert "Vous etes sur la branche '$branche' et non 'main' : GitHub Pages publie 'main'." }

  # ======================= 1. Codes d'acces =======================
  Titre 1 "Codes d'accès"
  $cible = Join-Path $Depot "js\acces.js"
  $actuel = if (Test-Path $cible) { [IO.File]::ReadAllText($cible, [Text.Encoding]::UTF8) } else { "" }
  $nouveau = $null; $origine = ""
  if (-not $VerifierSeulement) {
    $motif = "window\.ACCES\s*=\s*\{[\s\S]*codes:\s*\["
    $clip = Get-Clipboard -Raw -ErrorAction SilentlyContinue
    if ($clip -and $clip -match $motif) { $nouveau = $clip; $origine = "presse-papiers (bouton « Copier le contenu »)" }
    if (-not $nouveau) {
      if (-not $Telechargements) { $Telechargements = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path }
      $f = Get-ChildItem -Path $Telechargements -File -ErrorAction SilentlyContinue |
           Where-Object { $_.Name -match '^acces.*\.(js|txt)$' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if ($f) {
        $c = Get-Content -Raw -Encoding UTF8 $f.FullName
        if ($c -match $motif) { $nouveau = $c; $origine = "fichier $($f.Name) (dossier Téléchargements)" }
      }
    }
  }
  $ecrireAcces = $false
  if ($nouveau) {
    $nouveau = ($nouveau.Trim() -replace "`r`n", "`n") + "`n"
    $avant = Get-Empreintes $actuel; $apres = Get-Empreintes $nouveau
    if (($apres | Sort-Object -Unique).Count -ne $apres.Count) { throw "Le contenu copié contient le même code deux fois : publication annulée." }
    $lignesAvant = (Get-LignesCodes $actuel) -join "|"; $lignesApres = (Get-LignesCodes $nouveau) -join "|"
    if ($lignesAvant -eq $lignesApres) {
      Ok "Le contenu copié ($origine) est identique aux codes déjà enregistrés : rien à changer ici."
    } else {
      $ajoutes = @($apres | Where-Object { $avant -notcontains $_ }); $retires = @($avant | Where-Object { $apres -notcontains $_ })
      Info "Source : $origine"
      Info ("Codes avant : {0}   après : {1}   (+{2} ajouté(s), -{3} retiré(s))" -f $avant.Count, $apres.Count, $ajoutes.Count, $retires.Count)
      if ($nouveau -match "le (\d\d/\d\d/\d{4})") {
        if ($Matches[1] -ne (Get-Date -Format "dd/MM/yyyy")) { Avert "Ce contenu a été copié le $($Matches[1]), pas aujourd'hui : est-ce bien le dernier ?" }
      }
      if ($apres.Count -eq 0) { Avert "AUCUN code après publication : l'accès à la formation sera LIBRE pour tout le monde." }
      $ecrireAcces = $true
    }
  } elseif (-not $VerifierSeulement) {
    Info "Aucun nouveau contenu de codes détecté (rien dans le presse-papiers ni dans Téléchargements) : les codes ne changent pas."
    Info "Pour changer les codes : Espace formateur > Codes d'accès > « Copier le contenu », puis relancez ce fichier."
  }

  # ======================= 2. Ce qui va partir =======================
  Titre 2 "Ce qui va être publié"
  $null = git fetch origin 2>&1
  $distantEnAvance = [int](git rev-list --count "HEAD..origin/main")
  if ($distantEnAvance -gt 0) { throw "GitHub contient $distantEnAvance modification(s) absente(s) de ce PC. Publication annulée par sécurité : demandez de l'aide avant de continuer." }
  $changes = @(git status --porcelain)
  $nonEnvoyes = [int](git rev-list --count "origin/main..HEAD")
  $lib = @{ "M" = "modifié "; "A" = "ajouté  "; "D" = "supprimé"; "R" = "renommé "; "?" = "nouveau " }
  foreach ($l in $changes) {
    $code = $l.Substring(0, 2).Trim(); $nom = $l.Substring(3)
    $mot = if ($code -eq "??") { $lib["?"] } else { $lib[$code.Substring(0,1)] }
    Info ("{0}  {1}" -f $mot, $nom)
  }
  if ($ecrireAcces -and -not ($changes | Where-Object { $_ -match "js/acces\.js" })) { Info "modifié   js/acces.js  (nouveaux codes)" }
  if ($nonEnvoyes -gt 0) { Info "$nonEnvoyes enregistrement(s) déjà fait(s) sur ce PC mais pas encore envoyé(s) à GitHub." }
  $rien = (-not $changes.Count) -and ($nonEnvoyes -eq 0) -and (-not $ecrireAcces)

  if ($rien -or $VerifierSeulement) {
    Titre 3 "Envoi à GitHub"
    if ($VerifierSeulement) { Info ("Mode vérification seule : rien n'est envoyé." + $(if ($changes.Count -or $nonEnvoyes) { " Les modifications listées ci-dessus restent sur ce PC, pas en ligne." } else { "" })) }
    else { Ok "Rien à envoyer : ce PC et GitHub sont identiques." }
    $aVerifier = @("index.html", "js/acces.js", "js/app.js", "css/style.css") | ForEach-Object { [pscustomobject]@{ Chemin = $_; Attendu = (git rev-parse "HEAD:$_").Trim() } }
    $supprimes = @()
  } else {
    if ($SansPublier) {
      Write-Host ""; Avert "ESSAI (-SansPublier) : rien n'est modifié ni envoyé."; return
    }
    if (-not $Oui) {
      Write-Host ""
      $rep = Read-Host "  Envoyer tout cela sur GitHub maintenant ? (O = oui, N = non)"
      if ($rep -notmatch "^[oOyY]") { Write-Host "  Annulé : rien n'a été envoyé." -ForegroundColor Yellow; return }
    }
    # ======================= 3. Envoi =======================
    Titre 3 "Envoi à GitHub"
    if ($ecrireAcces) {
      [IO.File]::WriteAllText($cible, $nouveau, (New-Object Text.UTF8Encoding $false))
      Ok "js/acces.js écrit."
    }
    git add -A
    $seulCodes = (@(git diff --cached --name-only) -join "") -eq "js/acces.js"
    $msg = if ($seulCodes) { "Codes d'acces mis a jour" } else { "Mise a jour du site " + (Get-Date -Format "yyyy-MM-dd HH:mm") }
    git diff --cached --quiet
    if ($LASTEXITCODE -ne 0) { git commit -q -m $msg; if ($LASTEXITCODE -ne 0) { throw "git commit a échoué." } ; Ok "Enregistré : $msg" }
    $aVerifier = @(); $supprimes = @()
    foreach ($ligne in @(git diff --name-status "origin/main..HEAD")) {
      $p = $ligne -split "`t"; $st = $p[0].Substring(0, 1); $chemin = $p[$p.Count - 1]
      if ($st -eq "D") { $supprimes += $chemin }
      else { $aVerifier += [pscustomobject]@{ Chemin = $chemin; Attendu = (git rev-parse "HEAD:$chemin").Trim() } }
    }
    $sortie = git push 2>&1
    $sortie | ForEach-Object { Info ($_.ToString()) }
    if ($LASTEXITCODE -ne 0) { throw "L'envoi (git push) a échoué : voir le message ci-dessus. Rien n'est en ligne." }
    Ok "Envoyé à GitHub (https://github.com/$DEPOT_GH)."
  }

  # ======================= 4. Mise en ligne et controle =======================
  $envoye = -not ($rien -or $VerifierSeulement)
  Titre 4 $(if ($envoye) { "Attente de la mise en ligne, puis contrôle" } else { "Contrôle de l'état actuel du site en ligne" })
  if ($envoye) { Info "GitHub reconstruit le site : en général 30 à 90 secondes. Contrôle automatique toutes les 5 secondes, ne fermez pas cette fenêtre." }
  $gh = Get-Command gh -ErrorAction SilentlyContinue
  # priorite aux fichiers du site, les images en dernier ; 40 fichiers maximum
  $restants = @($aVerifier | Sort-Object { if ($_.Chemin -match "\.(html|js|css)$") { 0 } else { 1 } } | Select-Object -First 40)
  $nbControles = $restants.Count + $supprimes.Count
  $restSupp = @($supprimes)
  $debut = Get-Date; $ok = $false; $etatGh = ""
  while ($true) {
    $restants = @($restants | Where-Object { $oct = Get-EnLigne $_.Chemin; ($null -eq $oct) -or ($oct -is [string]) -or ((Get-BlobId $oct) -ne $_.Attendu) })
    $restSupp = @($restSupp | Where-Object { $null -ne (Get-EnLigne $_) })
    $ecoule = [int]((Get-Date) - $debut).TotalSeconds
    if ($restants.Count -eq 0 -and $restSupp.Count -eq 0) { $ok = $true; break }
    if ($gh) { try { $etatGh = (gh api "repos/$DEPOT_GH/pages/builds/latest" --jq ".status" 2>$null) } catch { $etatGh = "" } }
    $aff = "  En attente : {0}:{1:00}  |  GitHub : {2}  |  {3} fichier(s) pas encore à jour" -f [int][Math]::Floor($ecoule / 60), ($ecoule % 60), $(if ($etatGh) { $etatGh } else { "?" }), ($restants.Count + $restSupp.Count)
    Write-Host ("`r" + $aff.PadRight(100)) -NoNewline -ForegroundColor DarkYellow
    if ($etatGh -eq "errored") { Write-Host ""; throw "GitHub signale une ERREUR de construction du site (https://github.com/$DEPOT_GH/actions)." }
    if ($ecoule -ge $DelaiMax) { break }
    Start-Sleep -Seconds 5
  }
  Write-Host ("`r" + "".PadRight(100)) -NoNewline
  Write-Host ""
  if ($ok) {
    Write-Host ""
    Write-Host ("  ✔ EN LIGNE ET VÉRIFIÉ à {0} : {1} fichier(s) contrôlé(s), identiques à ceux de ce PC." -f (Get-Date -Format "HH:mm:ss"), $nbControles) -ForegroundColor Green
    Write-Host "    $SITE" -ForegroundColor Green
    if ($envoye) { Write-Host "    Les codes sont relus à chaque visite. Le reste du site peut rester en cache jusqu'à 10 minutes chez un visiteur déjà venu (Ctrl+F5 pour forcer)." }
  } else {
    Write-Host ""
    Avert ("Pas encore visible après {0} secondes. Ce n'est pas forcément une erreur : GitHub peut être lent." -f $DelaiMax)
    Info ("Encore en attente : " + ((@($restants | ForEach-Object { $_.Chemin }) + $restSupp) -join ", "))
    Info "Relancez ce fichier dans quelques minutes : il se contentera de vérifier."
  }
} catch {
  Write-Host ""
  Write-Host "ERREUR : $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
