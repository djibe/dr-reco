import { invoke } from '@tauri-apps/api/core'
import { notify } from '../notify.js'
import { icon, statusIcon } from '../icons.js'
import requirements from '../../requirements.json'

const CRYPTOLIB_VERSION = requirements.amelipro.cryptolib.minVersion
const CRYPTOLIB_MSI     = `CryptolibCPS-${CRYPTOLIB_VERSION}_x64.msi`
const CRYPTOLIB_URL     = requirements.amelipro.cryptolib.downloadUrlTemplate.replace('{version}', CRYPTOLIB_VERSION)

export function renderAmelipro(container, navigate) {
  container.innerHTML = `
    <div class="dr-nav-card">
      <button class="btn-dr-subtle mb-3" id="back-btn">${icon('chevronLeft')} Accueil</button>

      <div class="dr-page-header">
        <svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="var(--dr-primary)"><path d="M420-360h120l-23-129q20-10 31.5-29t11.5-42q0-33-23.5-56.5T480-640q-33 0-56.5 23.5T400-560q0 23 11.5 42t31.5 29l-23 129Zm60 280q-139-35-229.5-159.5T160-516v-244l320-120 320 120v244q0 152-90.5 276.5T480-80Zm0-84q104-33 172-132t68-220v-189l-240-90-240 90v189q0 121 68 220t172 132Zm0-316Z"/></svg>
        <h2>Outils Amelipro</h2>
      </div>
      <p>Vérification pour l’utilisation de la carte Vitale et d’Amelipro</p>

      <button class="btn-dr-primary mt-5" id="launch-btn" style="width: fit-content">${icon('play')} Lancer l’analyse</button>

      <div class="dr-checks" id="checks-list"></div>
      <div class="dr-repairs" id="footer-area" style="margin-top:1.25rem"></div>
    </div>
  `

  container.querySelector('#back-btn').onclick = () => navigate('welcome')

  const launchBtn  = container.querySelector('#launch-btn')
  const checksList = container.querySelector('#checks-list')
  const footer     = container.querySelector('#footer-area')

  launchBtn.addEventListener('click', async () => {
    launchBtn.disabled = true
    launchBtn.innerHTML = '<span class="dr-spinner"></span> Vérification en cours…'
    checksList.innerHTML = ''
    footer.innerHTML = ''

    let cryptolibOutdated      = false
    let scardNotAuto           = false
    let extensionMissingBrowser = null
    let detectedBrowser        = null
    let browserOutdated        = false
    let browserSlugForUpdate   = null
    let cnamOutdated           = false
    let bluetoothAvailable     = false
    let bluetoothDisabled      = false

    // ── Cryptolib CPS ─────────────────────────────────────────────────────────
    const item = addCheck(checksList, 'Cryptolib CPS', 'Lecture du registre Windows…')
    try {
      const r = await invoke('check_cryptolib_version')
      cryptolibOutdated = !r.is_ok && !r.not_found
      const color = r.is_ok ? 'success' : (r.not_found ? 'danger' : 'warning')
      const statusGlyph = r.is_ok ? statusIcon('success') : (r.not_found ? statusIcon('error') : statusIcon('warning'))
      const badge = r.is_ok
        ? { text: 'OK',                  color: 'success' }
        : r.not_found
          ? { text: 'Non installé',        color: 'danger'  }
          : { text: 'Mise à jour requise', color: 'warning' }
      setCheck(item, color, statusGlyph, 'Cryptolib CPS', r.detail, badge)
    } catch (e) {
      setCheck(item, 'error', statusIcon('error'), 'Cryptolib CPS', 'Erreur : ' + e, { text: 'Erreur', color: 'danger' })
    }

    // ── Services CNAM ─────────────────────────────────────────────────────────
    const cnamItem = addCheck(checksList, 'Services CNAM (SrvSvCnam)', 'Lecture du registre Windows…')
    try {
      const r = await invoke('check_services_cnam')
      cnamOutdated = !r.is_ok
      const color = r.is_ok ? 'success' : (r.not_found ? 'danger' : 'warning')
      const statusGlyph = r.is_ok ? statusIcon('success') : (r.not_found ? statusIcon('error') : statusIcon('warning'))
      const badge = r.is_ok
        ? { text: 'OK',            color: 'success' }
        : r.not_found
          ? { text: 'Non installé',        color: 'danger'  }
          : { text: 'Mise à jour requise', color: 'warning' }
      setCheck(cnamItem, color, statusGlyph, 'Services CNAM (SrvSvCnam)', r.detail, badge)
    } catch (e) {
      setCheck(cnamItem, 'warning', statusIcon('warning'), 'Services CNAM (SrvSvCnam)',
        `La vérification n'a pas pu être lancée : ${e}`,
        { text: 'Indisponible', color: 'warning' })
    }

    // ── Apicrypt: registry declaration ────────────────────────────────────────
    const apiRegItem = addCheck(checksList, 'Apicrypt détecté', 'Lecture du registre Windows…')
    try {
      const r = await invoke('check_apicrypt_registry')
      setCheck(apiRegItem, r.is_ok ? 'success' : 'info', r.is_ok ? statusIcon('success') : statusIcon('info'),
        'Apicrypt détecté', r.detail,
        r.is_ok ? { text: 'Détecté', color: 'success' } : { text: 'Non installé', color: 'subtle' })
    } catch (e) {
      setCheck(apiRegItem, 'warning', statusIcon('warning'), 'Apicrypt détecté',
        `La vérification n'a pas pu être lancée : ${e}`,
        { text: 'Indisponible', color: 'warning' })
    }

    // ── Apicrypt: declared executable presence ────────────────────────────────
    const apiExeItem = addCheck(checksList, 'Apicrypt disponible', 'Recherche du programme Apicrypt…')
    try {
      const r = await invoke('check_apicrypt_executable')
      setCheck(apiExeItem, r.is_ok ? 'success' : 'info', r.is_ok ? statusIcon('success') : statusIcon('info'),
        'Apicrypt disponible', r.detail,
        r.is_ok ? { text: 'Disponible', color: 'success' } : { text: 'Non installé', color: 'subtle' })
    } catch (e) {
      setCheck(apiExeItem, 'warning', statusIcon('warning'), 'Apicrypt disponible',
        `La vérification n'a pas pu être lancée : ${e}`,
        { text: 'Indisponible', color: 'warning' })
    }

    // ── Lecteur de carte à puce ───────────────────────────────────────────────
    const scItem = addCheck(checksList, 'Lecteur de carte à puce', 'Recherche de périphériques connectés…')
    try {
      const r = await invoke('check_smartcard_reader')
      if (r.ps_unavailable) {
        setCheck(scItem, 'warning', statusIcon('warning'), 'Lecteur de carte à puce',
          r.detail, { text: 'PowerShell indisponible', color: 'warning' })
      } else {
        setCheck(scItem, r.is_ok ? 'success' : 'error', r.is_ok ? statusIcon('success') : statusIcon('error'),
          'Lecteur de carte à puce', r.detail,
          r.is_ok ? { text: 'OK', color: 'success' } : { text: 'Non détecté', color: 'danger' })
      }
    } catch (e) {
      setCheck(scItem, 'warning', statusIcon('warning'), 'Lecteur de carte à puce',
        `La détection n'a pas pu être lancée : ${e}`,
        { text: 'Erreur', color: 'warning' })
    }

    // ── Service Carte à puce (SCardSvr) ───────────────────────────────────────
    const scardItem = addCheck(checksList, 'Service Carte à puce (SCardSvr)', 'Vérification du service Windows…')
    try {
      const r = await invoke('check_scard_service')
      if (r.not_found) {
        setCheck(scardItem, 'error', statusIcon('error'), 'Service Carte à puce (SCardSvr)',
          r.detail, { text: 'Introuvable', color: 'danger' })
      } else if (r.ps_unavailable) {
        setCheck(scardItem, 'warning', statusIcon('warning'), 'Service Carte à puce (SCardSvr)',
          r.detail, { text: 'Indisponible', color: 'warning' })
      } else {
        scardNotAuto = !r.is_ok
        setCheck(scardItem, r.is_ok ? 'success' : 'warning', r.is_ok ? statusIcon('success') : statusIcon('warning'),
          'Service Carte à puce (SCardSvr)', r.detail,
          r.is_ok ? { text: 'OK', color: 'success' } : { text: 'Démarrage manuel', color: 'warning' })
      }
    } catch (e) {
      setCheck(scardItem, 'warning', statusIcon('warning'), 'Service Carte à puce (SCardSvr)',
        `La vérification n'a pas pu être lancée : ${e}`,
        { text: 'Indisponible', color: 'warning' })
    }

    // ── Navigateur & extension Carte Vitale ───────────────────────────────────
    const brItem = addCheck(checksList, 'Navigateur & extension Carte Vitale', 'Détection du navigateur par défaut…')
    try {
      const r = await invoke('check_browser_and_extension')
      if (r.ps_unavailable) {
        setCheck(brItem, 'warning', statusIcon('warning'), 'Navigateur & extension Carte Vitale',
          r.detail, { text: 'PowerShell indisponible', color: 'warning' })
      } else if (!r.extension_checked) {
        detectedBrowser = r.browser
        const statusGlyph = r.browser === 'unknown' ? statusIcon('error') : statusIcon('warning')
        const status = r.browser === 'unknown' ? 'error' : 'warning'
        const badge  = r.browser === 'unknown'
          ? { text: 'Navigateur inconnu', color: 'danger' }
          : { text: r.browser_label, color: 'warning' }
        setCheck(brItem, status, statusGlyph, 'Navigateur & extension Carte Vitale', r.detail, badge)
      } else if (r.extension_found) {
        detectedBrowser = r.browser
        setCheck(brItem, 'success', statusIcon('success'), 'Navigateur & extension Carte Vitale',
          r.detail, { text: 'OK', color: 'success' })
      } else {
        detectedBrowser = r.browser
        extensionMissingBrowser = r.browser
        setCheck(brItem, 'error', statusIcon('error'), 'Navigateur & extension Carte Vitale',
          r.detail, { text: 'Extension manquante', color: 'danger' })
      }
    } catch (e) {
      setCheck(brItem, 'warning', statusIcon('warning'), 'Navigateur & extension Carte Vitale',
        `La vérification n'a pas pu être lancée : ${e}`,
        { text: 'Indisponible', color: 'warning' })
    }

    // ── Version du navigateur par défaut ──────────────────────────────────────
    if (detectedBrowser === 'chrome' || detectedBrowser === 'firefox' || detectedBrowser === 'edge') {
      const browserDisplayName = detectedBrowser === 'chrome' ? 'Google Chrome'
        : detectedBrowser === 'firefox' ? 'Mozilla Firefox' : 'Microsoft Edge'
      const vbrItem = addCheck(checksList, `Version de ${browserDisplayName}`, 'Lecture de la version installée…')
      try {
        const r = await invoke('check_browser_version', { browser: detectedBrowser })
        if (!r.is_ok && r.installed !== '') {
          browserOutdated = true
          browserSlugForUpdate = detectedBrowser
        }
        const statusGlyph = r.is_ok ? statusIcon('success') : statusIcon('warning')
        const badge = r.is_ok
          ? { text: `OK`, color: 'success' }
          : r.installed === ''
            ? { text: 'Non détecté', color: 'warning' }
            : { text: 'Mise à jour requise', color: 'warning' }
        setCheck(vbrItem, r.is_ok ? 'success' : 'warning', statusGlyph,
          `Version de ${r.browser_label}`, r.detail, badge)
      } catch (e) {
        setCheck(vbrItem, 'warning', statusIcon('warning'), 'Version du navigateur',
          `La vérification de version n’a pas pu être lancée : ${e}`,
          { text: 'Indisponible', color: 'warning' })
      }
    }

    // ── Bluetooth (Quick Share) ───────────────────────────────────────────────
    const btItem = addCheck(checksList, 'Bluetooth (Quick Share)', 'Recherche d’un adaptateur Bluetooth…')
    try {
      const r = await invoke('check_bluetooth_adapter')
      if (r.ps_unavailable) {
        setCheck(btItem, 'warning', statusIcon('warning'), 'Bluetooth (Quick Share)',
          r.detail, { text: 'Indisponible', color: 'warning' })
      } else if (r.not_found) {
        setCheck(btItem, 'info', statusIcon('info'), 'Bluetooth (Quick Share)',
          r.detail, { text: 'Non détecté', color: 'subtle' })
      } else if (r.is_ok) {
        bluetoothAvailable = true
        setCheck(btItem, 'success', statusIcon('success'), 'Bluetooth (Quick Share)',
          r.detail, { text: 'Disponible', color: 'success' })
      } else {
        bluetoothAvailable = true
        bluetoothDisabled = true
        setCheck(btItem, 'warning', statusIcon('warning'), 'Bluetooth (Quick Share)',
          r.detail, { text: 'Désactivé', color: 'warning' })
      }
    } catch (e) {
      setCheck(btItem, 'warning', statusIcon('warning'), 'Bluetooth (Quick Share)',
        `La détection n'a pas pu être lancée : ${e}`,
        { text: 'Indisponible', color: 'warning' })
    }

    // ── USB : les 3 réglages d'alimentation sont appliqués automatiquement ─────
    // (séquentiellement : chaque commande backend réactive le plan d'alimentation)
    const usbSettings = [
      { cmd: 'disable_usb_hub_timeout', icon: icon('clock'), label: 'Délai de mise en veille des hubs USB',
        action: 'Désactiver le délai de mise en veille des hubs USB',
        plan: 'powercfg /SETACVALUEINDEX + /SETDCVALUEINDEX → 0 ms puis /SETACTIVE',
        badge: 'OK', successBtn: 'Délai des hubs USB désactivé' },
      { cmd: 'disable_usb_suspend', icon: icon('plug'), label: 'Mise en veille sélective USB',
        action: 'Désactiver la mise en veille sélective USB',
        plan: 'powercfg /SETACVALUEINDEX + /SETDCVALUEINDEX → 0 puis /SETACTIVE',
        badge: 'OK', successBtn: 'Mise en veille USB désactivée' },
      { cmd: 'disable_usb3_lpm', icon: icon('flash'), label: 'Gestion de l’alimentation de la liaison USB 3',
        action: 'Désactiver la gestion de l’alimentation USB 3',
        plan: 'powercfg /SETACVALUEINDEX + /SETDCVALUEINDEX → 0 (Off) puis /SETACTIVE',
        badge: 'OK', successBtn: 'Alimentation USB 3 désactivée' },
    ]
    const usbFailed = []
    for (const s of usbSettings) {
      const card = addCheck(checksList, s.label, 'Application du réglage d’alimentation…')
      try {
        const r = await invoke(s.cmd)
        if (r.ps_unavailable) {
          usbFailed.push(s)
          setCheck(card, 'warning', statusIcon('warning'), s.label,
            r.detail, { text: 'Indisponible', color: 'warning' })
        } else if (r.admin_required) {
          setCheck(card, 'warning', statusIcon('warning'), s.label,
            r.detail, { text: 'Admin requis', color: 'warning' })
        } else if (r.is_ok) {
          setCheck(card, 'success', statusIcon('success'), s.label,
            r.detail, { text: s.badge, color: 'success' })
        } else {
          usbFailed.push(s)
          setCheck(card, 'warning', statusIcon('warning'), s.label,
            r.detail, { text: 'Échec', color: 'warning' })
        }
      } catch (e) {
        usbFailed.push(s)
        setCheck(card, 'warning', statusIcon('warning'), s.label,
          `Le réglage n'a pas pu être appliqué : ${e}`,
          { text: 'Indisponible', color: 'warning' })
      }
    }

    // ── Done ──────────────────────────────────────────────────────────────────
    launchBtn.disabled = false
    launchBtn.innerHTML = `${icon('arrowClockwise')} Relancer l’analyse`

    const issueCount = [cryptolibOutdated, cnamOutdated, extensionMissingBrowser, browserOutdated, scardNotAuto].filter(Boolean).length
    if (issueCount === 0) {
      notify('Dr Reco — AmeliPro', 'Vérification terminée — Aucun problème détecté.')
    } else {
      notify('Dr Reco — AmeliPro', `Vérification terminée — ${issueCount} problème${issueCount > 1 ? 's' : ''} détecté${issueCount > 1 ? 's' : ''}.`)
    }

    if (cryptolibOutdated)                     addDownloadBlock(footer, { icon: icon('box'), label: 'Mettre à jour Cryptolib CPS',          cmd: `${CRYPTOLIB_MSI} — esante.gouv.fr`,                url: CRYPTOLIB_URL,  btnLabel: `${icon('download')} Télécharger Cryptolib CPS ${CRYPTOLIB_VERSION}`, successMsg: 'Le téléchargement a été ouvert dans le navigateur. Installer le fichier .msi une fois téléchargé.' })
    if (cnamOutdated)                          addDownloadBlock(footer, { icon: icon('box'), label: 'Mettre à jour les Services CNAM',       cmd: 'espacepro.ameli.fr — Section Aide',                           url: CNAM_URL,       btnLabel: `${icon('download')} Télécharger les Services CNAM`,  successMsg: 'La page de téléchargement AmeliPro a été ouverte dans le navigateur.' })
    if (extensionMissingBrowser)               addExtensionDownloadBlock(footer, extensionMissingBrowser)
    if (browserOutdated && browserSlugForUpdate) addBrowserUpdateBlock(footer, browserSlugForUpdate)
    for (const s of usbFailed) addUsbRetryBlock(footer, s)
    if (scardNotAuto)                          addScardAutostartBlock(footer)
    if (bluetoothAvailable)                    addQuickShareBlock(footer, bluetoothDisabled)

    const homeBtn = document.createElement('button')
    homeBtn.className = 'btn-dr-secondary mt-3'
    homeBtn.innerHTML = `${icon('home')} Retour à l’accueil`
    homeBtn.onclick = () => navigate('welcome')
    footer.appendChild(homeBtn)
  })
}

// ── Shared helpers ────────────────────────────────────────────────────────────

function badgeHtml({ text, color }) {
  const cls = color === 'success' ? 'dr-badge-success'
            : color === 'warning' ? 'dr-badge-warning'
            : color === 'danger'  ? 'dr-badge-danger'
            : color === 'info'    ? 'dr-badge-info'
            : 'dr-badge-subtle'
  return `<span class="dr-badge ${cls}">${text}</span>`
}

function addCheck(list, label, detail) {
  const item = document.createElement('div')
  item.className = 'dr-check status-running fade-up'
  item.innerHTML = `
    <div class="dr-check-icon"><span class="dr-spinner"></span></div>
    <div class="dr-check-body">
      <div class="dr-check-label">${label}</div>
      <div class="dr-check-detail">${detail}</div>
    </div>`
  list.appendChild(item)
  return item
}

function setCheck(item, status, glyph, label, detail, badge) {
  item.className = `dr-check status-${status}`
  item.innerHTML = `
    <div class="dr-check-icon">${glyph}</div>
    <div class="dr-check-body">
      <div class="dr-check-label">${label} ${badge ? badgeHtml(badge) : ''}</div>
      <div class="dr-check-detail">${detail}</div>
    </div>`
}

function makeRepairBlock(area, { icon, label, cmd }, prepend = false) {
  const block = document.createElement('div')
  block.className = 'dr-repair fade-up'
  block.innerHTML = `
    <div class="dr-repair-info">
      <span class="dr-repair-icon">${icon}</span>
      <div>
        <div class="dr-repair-label">${label}</div>
        <div class="dr-repair-cmd">${cmd}</div>
      </div>
    </div>
    <button class="btn-dr-primary repair-btn">${icon} ${label}</button>
    <div class="dr-repair-result hidden"></div>
  `
  if (prepend) area.insertBefore(block, area.firstChild)
  else area.appendChild(block)
  return block
}

// ── URL-open blocks (download/link) ───────────────────────────────────────────

const CNAM_URL      = 'https://espacepro.ameli.fr/inscription/#/aide#blocs-2'
const QUICK_SHARE_URL = 'https://www.android.com/intl/fr_fr/quick-share/with-windows-pc/'

function addDownloadBlock(area, { icon: glyph, label, cmd, url, btnLabel, successMsg }, prepend = true) {
  const block = makeRepairBlock(area, { icon: glyph, label, cmd }, prepend)
  const btn    = block.querySelector('.repair-btn')
  const result = block.querySelector('.dr-repair-result')
  btn.innerHTML = btnLabel

  btn.addEventListener('click', async () => {
    btn.disabled = true
    btn.innerHTML = '<span class="dr-spinner"></span> Ouverture…'
    try {
      await invoke('open_url', { url })
      result.className = 'dr-repair-result dr-check status-success fade-up'
      result.innerHTML = `<div class="dr-check-icon">${statusIcon('success')}</div><div class="dr-check-body"><div class="dr-check-detail">${successMsg}</div></div>`
      btn.innerHTML = `${icon('checkCircle')} Ouvert`
    } catch (e) {
      result.className = 'dr-repair-result dr-check status-warning fade-up'
      result.innerHTML = `<div class="dr-check-icon">${statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">Impossible d'ouvrir le lien : ${e}</div></div>`
      btn.disabled = false
      btn.innerHTML = btnLabel
    }
  })
}

// ── Quick Share suggestion block ─────────────────────────────────────────────

function addQuickShareBlock(area, bluetoothDisabled = false) {
  addDownloadBlock(area, {
    icon: icon('phone'),
    label: 'Échanger des documents avec un patient (Quick Share)',
    cmd: bluetoothDisabled
      ? 'Activer le Bluetooth dans les paramètres Windows, puis installer Quick Share'
      : 'android.com — Application Quick Share pour Windows',
    url: QUICK_SHARE_URL,
    btnLabel: `${icon('download')} Obtenir Quick Share`,
    successMsg: 'La page de téléchargement de Quick Share a été ouverte dans le navigateur. Installer l’application sur ce PC, puis la connecter au smartphone Android du patient.'
  }, false)
}

// ── Extension download block ──────────────────────────────────────────────────

const EXTENSION_URLS = {
  chrome:  'https://chromewebstore.google.com/detail/lecture-carte-vitale/kpjpglcbcgnblkigbedgaoegjbifejka?hl=fr',
  firefox: 'https://addons.mozilla.org/fr/firefox/addon/lecture-carte-vitale/',
  edge:    'https://chromewebstore.google.com/detail/lecture-carte-vitale/kpjpglcbcgnblkigbedgaoegjbifejka',
}

function addExtensionDownloadBlock(area, browser) {
  const url         = EXTENSION_URLS[browser]
  const browserName = browser === 'chrome' ? 'Google Chrome' : browser === 'firefox' ? 'Mozilla Firefox' : 'Microsoft Edge'
  const store       = browser === 'firefox' ? 'Firefox Add-ons' : 'Chrome Web Store'
  addDownloadBlock(area, {
    icon: icon('puzzle'), label: 'Installer l’extension Lecture Carte Vitale',
    cmd: `${store} — ${browserName}`, url,
    btnLabel: `${icon('puzzle')} Installer l’extension`,
    successMsg: `La page ${store} a été ouverte dans le navigateur. Cliquer sur "Ajouter" pour installer l'extension.`
  })
}

// ── Browser update block ──────────────────────────────────────────────────────

function addBrowserUpdateBlock(area, browser) {
  const browserName = browser === 'chrome' ? 'Google Chrome' : browser === 'firefox' ? 'Mozilla Firefox' : 'Microsoft Edge'
  const block = makeRepairBlock(area, {
    icon: icon('arrowClockwise'), label: `Mettre à jour ${browserName}`,
    cmd: 'Ouvre la page de mise à jour intégrée du navigateur'
  }, true)

  const btn    = block.querySelector('.repair-btn')
  const result = block.querySelector('.dr-repair-result')

  btn.addEventListener('click', async () => {
    btn.disabled = true
    btn.innerHTML = '<span class="dr-spinner"></span> Ouverture…'
    try {
      const r = await invoke('launch_browser_update', { browser })
      if (r.ps_unavailable) {
        result.className = 'dr-repair-result dr-check status-warning fade-up'
        result.innerHTML = `<div class="dr-check-icon">${statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">${r.detail}</div></div>`
        btn.disabled = false
        btn.innerHTML = `${icon('arrowClockwise')} Réessayer`
      } else {
        result.className = 'dr-repair-result dr-check status-success fade-up'
        result.innerHTML = `<div class="dr-check-icon">${statusIcon('success')}</div><div class="dr-check-body"><div class="dr-check-detail">${r.detail}</div></div>`
        btn.innerHTML = `${icon('checkCircle')} ${browserName} ouvert`
      }
    } catch (e) {
      result.className = 'dr-repair-result dr-check status-warning fade-up'
      result.innerHTML = `<div class="dr-check-icon">${statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">Impossible de lancer la mise à jour : ${e}</div></div>`
      btn.disabled = false
      btn.innerHTML = `${icon('arrowClockwise')} Réessayer`
    }
  })
}

// ── USB power setting retry block (only shown when auto-apply failed) ─────────

function addUsbRetryBlock(area, { cmd, icon: glyph, action, plan, successBtn }) {
  const block = makeRepairBlock(area, {
    icon: glyph, label: action, cmd: plan
  }, true)

  const btn    = block.querySelector('.repair-btn')
  const result = block.querySelector('.dr-repair-result')

  btn.addEventListener('click', async () => {
    btn.disabled = true
    btn.innerHTML = '<span class="dr-spinner"></span> Application en cours…'
    result.className = 'dr-repair-result dr-check status-running fade-up'
    result.innerHTML = `<div class="dr-check-icon">${icon('arrowClockwise')}</div><div class="dr-check-body"><div class="dr-check-detail">Modification du plan d'alimentation…</div></div>`
    try {
      const r = await invoke(cmd)
      if (r.ps_unavailable) {
        result.className = 'dr-repair-result dr-check status-warning fade-up'
        result.innerHTML = `<div class="dr-check-icon">${statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">${r.detail}</div></div>`
        btn.disabled = false
        btn.innerHTML = `${glyph} Réessayer`
      } else {
        result.className = `dr-repair-result dr-check status-${r.is_ok ? 'success' : 'warning'} fade-up`
        result.innerHTML = `<div class="dr-check-icon">${r.is_ok ? statusIcon('success') : statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">${r.detail}</div></div>`
        btn.innerHTML = r.is_ok ? `${icon('checkCircle')} ${successBtn}` : `${icon('warning')} Modification avec avertissements`
        if (!r.is_ok) {
          btn.disabled = false
        }
      }
    } catch (e) {
      result.className = 'dr-repair-result dr-check status-warning fade-up'
      result.innerHTML = `<div class="dr-check-icon">${statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">La modification n'a pas pu être appliquée : ${e}</div></div>`
      btn.disabled = false
      btn.innerHTML = `${glyph} Réessayer`
    }
  })
}

// ── Smart Card service autostart block ────────────────────────────────────────

function addScardAutostartBlock(area) {
  const block = makeRepairBlock(area, {
    icon: icon('card'), label: 'Activer le démarrage automatique du service Carte à puce',
    cmd: 'Set-Service SCardSvr -StartupType Automatic + Start-Service'
  }, true)

  const btn    = block.querySelector('.repair-btn')
  const result = block.querySelector('.dr-repair-result')

  btn.addEventListener('click', async () => {
    btn.disabled = true
    btn.innerHTML = '<span class="dr-spinner"></span> Application en cours…'
    result.className = 'dr-repair-result dr-check status-running fade-up'
    result.innerHTML = `<div class="dr-check-icon">${icon('arrowClockwise')}</div><div class="dr-check-body"><div class="dr-check-detail">Configuration du service SCardSvr…</div></div>`
    try {
      const r = await invoke('enable_scard_autostart')
      if (r.ps_unavailable) {
        result.className = 'dr-repair-result dr-check status-warning fade-up'
        result.innerHTML = `<div class="dr-check-icon">${statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">${r.detail}</div></div>`
        btn.disabled = false
        btn.innerHTML = `${icon('card')} Réessayer`
      } else {
        result.className = `dr-repair-result dr-check status-${r.is_ok ? 'success' : 'warning'} fade-up`
        result.innerHTML = `<div class="dr-check-icon">${r.is_ok ? statusIcon('success') : statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">${r.detail}</div></div>`
        btn.innerHTML = r.is_ok ? `${icon('checkCircle')} Démarrage automatique activé` : `${icon('warning')} Modification avec avertissements`
      }
    } catch (e) {
      result.className = 'dr-repair-result dr-check status-warning fade-up'
      result.innerHTML = `<div class="dr-check-icon">${statusIcon('warning')}</div><div class="dr-check-body"><div class="dr-check-detail">La modification n'a pas pu être appliquée : ${e}</div></div>`
      btn.disabled = false
      btn.innerHTML = `${icon('card')} Réessayer`
    }
  })
}
