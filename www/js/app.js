/**
 * app.js — Logique UI principale, gestion de l'état et navigation — Archive Presse
 *
 * Dépendances (chargées avant ce fichier dans index.html) :
 *   - db.js   → window.DB
 *   - scraper.js → window.Scraper (interne)
 */
(function() {
    'use strict';

    // ===== DEBUG LOG BUFFER =====
    const DEBUG_LOG_MAX = 100;
    const debugLogs = [];

    function addLog(level, args) {
        try {
            const msg = Array.from(args).map(a =>
                typeof a === 'object' ? (a.message || JSON.stringify(a).substring(0, 300)) : String(a)
            ).join(' ');
            const ts = new Date().toLocaleTimeString('fr-FR', { hour12: false });
            debugLogs.unshift('[' + ts + '][' + level + '] ' + msg);
            if (debugLogs.length > DEBUG_LOG_MAX) debugLogs.length = DEBUG_LOG_MAX;
        } catch(_) {}
    }

    // Intercept console methods
    const origLog = console.log.bind(console);
    const origWarn = console.warn.bind(console);
    const origError = console.error.bind(console);
    console.log = (...a) => { addLog('LOG', a); origLog(...a); };
    console.warn = (...a) => { addLog('WARN', a); origWarn(...a); };
    console.error = (...a) => { addLog('ERR', a); origError(...a); };

    window.copyDebugLogs = function() {
        const text = debugLogs.join('\n');
        if (!text) { toast('Aucun log disponible', 'error'); return; }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => toast('Logs copiés !', 'success')).catch(() => fallbackCopy(text));
        } else {
            fallbackCopy(text);
        }
        function fallbackCopy(t) {
            const ta = document.createElement('textarea');
            ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
            document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy'); toast('Logs copiés !', 'success'); } catch(_) { toast('Copie impossible', 'error'); }
            document.body.removeChild(ta);
        }
    };

    // Auto-refresh debug display when settings are open
    let debugRefreshInterval = null;
    function startDebugRefresh() {
        stopDebugRefresh();
        debugRefreshInterval = setInterval(() => {
            const el = document.getElementById('debugLogDisplay');
            if (!el || document.getElementById('settingsScreen').classList.contains('hidden')) {
                stopDebugRefresh();
                return;
            }
            el.textContent = debugLogs.slice(0, 50).join('\n') || '(aucun log)';
        }, 1000);
    }
    function stopDebugRefresh() {
        if (debugRefreshInterval) { clearInterval(debugRefreshInterval); debugRefreshInterval = null; }
    }

    // ===== CONFIG =====
    const STORAGE_KEY = 'presse_scraper_v3';

    // ===== ÉTAT GLOBAL =====
    let state = {
        // Ordre des providers (priorité de scraping)
        providerOrder: ['bpc', 'pressreader', 'cafeyn', 'bnf'],
        // Providers activés/désactivés
        providerEnabled: {
            bnf: true,
            cafeyn: true,
            pressreader: true,
            bpc: true
        },
        bnfUsername: '',
        bnfPassword: '',
        cafeynUsername: '',
        cafeynPassword: '',
        pressReaderCredentials: null,
        bnfCookies: null,
        bnfCookiesHeader: null,
        bnfCookiesExpiry: null,
        cafeynJwt: '',
        cafeynCookies: null,
        cafeynCookiesHeader: null,
        history: [],
        currentArticleId: null,
        sharedText: null,
        directScrapingEnabled: true,
        bpcRulesUpdated: false,
        bpcLastUpdated: '',
        onboardingSkipped: false,
        pressReaderReferer: 'https://mabm.toulouse-metropole.fr/default/presse.aspx?_lg=fr-FR',
        theme: 'dark',
        articleFontSize: 16
    };

    // ===== PERSISTANCE =====
    // Les identifiants (username/password) sont stockés exclusivement via le
    // plugin natif BnfLogin (EncryptedSharedPreferences + Keystore Android).
    // Les données de session (cookies, expiry) et l'historique restent dans
    // localStorage car ils ne constituent pas des secrets long-terme.

    function loadFromLocalStorage() {
        try {
            const s = localStorage.getItem(STORAGE_KEY);
            if (s) {
                const parsed = JSON.parse(s);
                // Migration de l'ancien format (provider unique) vers le nouveau (providerOrder)
                if (parsed.provider && !parsed.providerOrder) {
                    parsed.providerOrder = ['bpc', 'pressreader', 'cafeyn', 'bnf'];
                    parsed.providerEnabled = parsed.providerEnabled || {};
                    // Marquer l'ancien provider comme actif, désactiver les autres
                    const oldProvider = parsed.provider;
                    const providers = ['bpc', 'pressreader', 'cafeyn', 'bnf'];
                    providers.forEach(p => { parsed.providerEnabled[p] = (p === oldProvider); });
                }
                // Migration v2 : réordonner si l'ordre commence encore par 'bnf' (ancienne valeur par défaut)
                if (parsed.providerOrder && parsed.providerOrder[0] === 'bnf') {
                    parsed.providerOrder = ['bpc', 'pressreader', 'cafeyn', 'bnf'];
                    console.log('[MIGRATE] providerOrder réinitialisé à bpc-first');
                }
                // Migration v3 : retirer bnf-proxy de la config (géré automatiquement par l'orchestrateur)
                if (parsed.providerOrder && parsed.providerOrder.includes('bnf-proxy')) {
                    parsed.providerOrder = parsed.providerOrder.filter(p => p !== 'bnf-proxy');
                    delete parsed.providerEnabled['bnf-proxy'];
                    console.log('[MIGRATE] bnf-proxy retiré de la config');
                }
                Object.assign(state, parsed);
            }
        } catch(e) { console.warn('[APP] loadState parse error:', e); }
    }

    function save() {
        // Persister les données non-sensibles dans localStorage
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            providerOrder: state.providerOrder || ['bpc', 'pressreader', 'cafeyn', 'bnf'],
            providerEnabled: state.providerEnabled || {},
            bnfUsername: state.bnfUsername || '',
            bnfPassword: state.bnfPassword || '',
            bnfCookies: state.bnfCookies,
            bnfCookiesHeader: state.bnfCookiesHeader,
            bnfCookiesExpiry: state.bnfCookiesExpiry,
            cafeynUsername: state.cafeynUsername || '',
            cafeynPassword: state.cafeynPassword || '',
            cafeynJwt: state.cafeynJwt || '',
            cafeynCookies: state.cafeynCookies,
            cafeynCookiesHeader: state.cafeynCookiesHeader,
            directScrapingEnabled: state.directScrapingEnabled !== false,
            bpcRulesUpdated: state.bpcRulesUpdated || false,
            bpcLastUpdated: state.bpcLastUpdated || '',
            onboardingSkipped: state.onboardingSkipped || false,
            theme: state.theme || 'dark',
            pressReaderReferer: state.pressReaderReferer || 'https://mabm.toulouse-metropole.fr/default/presse.aspx?_lg=fr-FR',
            history: state.history.map(h => ({
                id: h.id, title: h.title, url: h.url,
                source: h.source || h.site_source || '',
                date: h.date,
                publishedDate: h.publishedDate || '',
                author: h.author || '',
                serviceUsed: h.serviceUsed || ''
            }))
        }));

        // Persister les identifiants de manière sécurisée via les plugins natifs
        if (typeof window.Capacitor !== 'undefined') {
            if (window.Capacitor.Plugins?.BnfLogin) {
                window.Capacitor.Plugins.BnfLogin.saveCredentials({
                    username: state.bnfUsername || '',
                    password: state.bnfPassword || ''
                }).catch(e => console.warn('[CREDS] BnF saveCredentials failed:', e));
            }
            if (window.Capacitor.Plugins?.CafeynLogin) {
                window.Capacitor.Plugins.CafeynLogin.saveCredentials({
                    username: state.cafeynUsername || '',
                    password: state.cafeynPassword || ''
                }).catch(e => console.warn('[CREDS] Cafeyn saveCredentials failed:', e));
            }
        }
    }

    // ===== INIT ASYNCHRONE =====
    async function init() {
        // 1. Charger les données non-sensibles depuis localStorage
        loadFromLocalStorage();

        // 2. Récupérer les identifiants depuis le stockage sécurisé natif
        if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.BnfLogin) {
            try {
                const creds = await window.Capacitor.Plugins.BnfLogin.getCredentials();
                if (creds.username) state.bnfUsername = creds.username;
                if (creds.password) state.bnfPassword = creds.password;

                // Migration : si des identifiants existent encore dans localStorage en clair,
                // les sauvegarder dans le stockage sécurisé puis les effacer de localStorage
                const oldRaw = localStorage.getItem(STORAGE_KEY);
                if (oldRaw) {
                    try {
                        const old = JSON.parse(oldRaw);
                        if ((old.bnfUsername || old.bnfPassword) && !creds.username) {
                            state.bnfUsername = old.bnfUsername || '';
                            state.bnfPassword = old.bnfPassword || '';
                            await window.Capacitor.Plugins.BnfLogin.saveCredentials({
                                username: state.bnfUsername,
                                password: state.bnfPassword
                            });
                            console.log('[CREDS] Migration localStorage → EncryptedSharedPreferences OK');
                        }
                    } catch(e) { console.warn('[CREDS] Cafeyn.getCredentials inner error:', e); }
                }
            } catch(e) {
                console.warn('[CREDS] getCredentials failed, fallback localStorage:', e);
                // Fallback : tenter de lire depuis l’ancienne clé localStorage
                try {
                    const s = localStorage.getItem(STORAGE_KEY);
                    if (s) {
                        const parsed = JSON.parse(s);
                        if (parsed.bnfUsername) state.bnfUsername = parsed.bnfUsername;
                        if (parsed.bnfPassword) state.bnfPassword = parsed.bnfPassword;
                    }
                } catch(e2) { console.warn('[CREDS] localStorage fallback parse error:', e2); }
            }
        } else {
            // Hors contexte natif Android : fallback localStorage (ne devrait pas arriver en prod)
            try {
                const s = localStorage.getItem(STORAGE_KEY);
                if (s) {
                    const parsed = JSON.parse(s);
                    if (parsed.bnfUsername) state.bnfUsername = parsed.bnfUsername;
                    if (parsed.bnfPassword) state.bnfPassword = parsed.bnfPassword;
                }
            } catch(e) { console.warn('[CREDS] localStorage parse error:', e); }
        }

        // 2b. Charger les identifiants Cafeyn depuis le stockage sécurisé
        if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.CafeynLogin) {
            try {
                const creds = await window.Capacitor.Plugins.CafeynLogin.getCredentials();
                if (creds.username) state.cafeynUsername = creds.username;
                if (creds.password) state.cafeynPassword = creds.password;
            } catch(e) {
                console.warn('[CREDS] Cafeyn getCredentials failed:', e);
            }
        }

        // 3. Afficher la version
        window.showAppVersion();

        // 4. Vérifier les mises à jour APK (modale au démarrage) et règles des sites (toast)
        if (typeof window.Updater !== 'undefined' && typeof window.Capacitor !== 'undefined') {
            window.Updater.checkForBetaUpdates(true).then(() => {
                if (window.Updater.state.available) {
                    showUpdatePrompt();
                }
            });
        }
        if (window.SitesRules && typeof window.SitesRules.syncFromRemote === 'function') {
            window.SitesRules.syncFromRemote().then((updated) => {
                if (updated) {
                    let ver = '';
                    try {
                        const stored = JSON.parse(localStorage.getItem('ps_remote_sites_rules') || 'null');
                        if (stored && stored.version) ver = ' (v' + stored.version + ')';
                    } catch(_) {}
                    toast('Règles des sites mises à jour' + ver, 'success');
                    if (typeof updateSitesRulesUI === 'function') updateSitesRulesUI();
                }
            });
        }

        // 5. Décider quel écran afficher
        // Appliquer le thème et la taille de police
        window.setTheme(state.theme || 'dark');
        applyFontSize(state.articleFontSize || 16);

        if ((!state.bnfUsername || !state.bnfPassword) && !state.onboardingSkipped) {
            showOnboarding();
        } else {
            showMainApp();
        }
    }

    init();

    // ===== GESTION DES ÉCRANS =====
    let currentOnboardingSlide = 0;
    const totalOnboardingSlides = 6;

    window.toggleOnboardCafeynFields = function(visible) {
        document.getElementById('onboardCafeynFields').style.display = visible ? 'block' : 'none';
    };

    window.toggleOnboardCafeynAdvanced = function() {
        const el = document.getElementById('onboardCafeynAdvanced');
        el.style.display = el.style.display === 'none' ? 'block' : 'none';
    };

    window.toggleOnboardBnfFields = function(visible) {
        document.getElementById('onboardBnfFields').style.display = visible ? 'block' : 'none';
    };

    window.selectTheme = function(theme) {
        state.theme = theme;
        window.setTheme(theme);
        document.querySelectorAll('.theme-option').forEach(el => {
            const val = el.getAttribute('data-theme-val');
            if (val === theme) {
                el.style.borderColor = 'var(--accent)';
                el.style.boxShadow = '0 0 8px rgba(233,69,96,0.3)';
            } else {
                el.style.borderColor = 'var(--border)';
                el.style.boxShadow = 'none';
            }
        });
    };

    window.onboardInstallBpc = async function() {
        const btn = document.getElementById('onboardBpcInstallBtn');
        const status = document.getElementById('onboardBpcStatus');
        if (!btn || !status) return;
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Installation...';
            status.textContent = 'Téléchargement du plugin...';

        try {
            const BnfLogin = window.Capacitor?.Plugins?.BnfLogin;
            if (typeof window.Capacitor !== 'undefined' && BnfLogin && typeof BnfLogin.downloadAndExtractBpcRules === 'function') {
                const res = await BnfLogin.downloadAndExtractBpcRules();
                if (!res || !res.success) {
                    throw new Error(res?.error || 'Erreur téléchargement');
                }
                localStorage.setItem('bpc_sites_js', res.sites_js);
                localStorage.setItem('bpc_script_js', res.script_js);
                localStorage.setItem('bpc_script_fr_js', res.script_fr_js);
            } else {
                throw new Error("L'installation des règles BPC nécessite l'application mobile.");
            }

            state.bpcRulesUpdated = true;
            state.bpcLastUpdated = new Date().toISOString();
            save();

            if (window.Scraper && typeof window.Scraper.initBpc === 'function') {
                await window.Scraper.initBpc();
            }

            status.textContent = 'Plugin installé avec succès !';
            status.style.color = 'var(--success)';
            btn.innerHTML = '<i class="fas fa-check"></i> Installé';
        } catch(e) {
            console.error('[BPC] Install failed:', e);
            status.textContent = 'Échec: ' + e.message;
            status.style.color = 'var(--accent)';
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-download"></i> Installer le plugin';
        }
    };

    window.goToOnboardingSlide = function(index) {
        if (index < 0 || index >= totalOnboardingSlides) return;
        currentOnboardingSlide = index;
        updateOnboardingSlidesUI();
    };

    window.nextOnboardingSlide = function() {
        if (currentOnboardingSlide < totalOnboardingSlides - 1) {
            currentOnboardingSlide++;
            updateOnboardingSlidesUI();
        }
    };

    window.prevOnboardingSlide = function() {
        if (currentOnboardingSlide > 0) {
            currentOnboardingSlide--;
            updateOnboardingSlidesUI();
        }
    };

    function updateOnboardingSlidesUI() {
        const slides = document.querySelectorAll('.onboarding-slide');
        slides.forEach(s => {
            const idx = parseInt(s.getAttribute('data-slide'), 10);
            if (idx === currentOnboardingSlide) {
                s.classList.add('active');
            } else {
                s.classList.remove('active');
            }
        });

        document.getElementById('onboardingStepInfo').textContent = `Étape ${currentOnboardingSlide + 1} sur ${totalOnboardingSlides}`;

        const dots = document.querySelectorAll('.onboarding-dots .dot');
        dots.forEach((dot, idx) => {
            if (idx === currentOnboardingSlide) {
                dot.classList.add('active');
            } else {
                dot.classList.remove('active');
            }
        });

        const prevBtn = document.getElementById('onboardPrevBtn');
        const nextBtn = document.getElementById('onboardNextBtn');

        if (currentOnboardingSlide === 0) {
            prevBtn.style.visibility = 'hidden';
        } else {
            prevBtn.style.visibility = 'visible';
        }

        if (currentOnboardingSlide === totalOnboardingSlides - 1) {
            nextBtn.style.visibility = 'hidden';
        } else {
            nextBtn.style.visibility = 'visible';
            if (currentOnboardingSlide === totalOnboardingSlides - 2) {
                nextBtn.innerHTML = 'Terminer <i class="fas fa-check"></i>';
            } else {
                nextBtn.innerHTML = 'Suivant <i class="fas fa-chevron-right"></i>';
            }
        }
    }

    function showOnboarding() {
        document.getElementById('onboardingScreen').style.display = 'flex';
        document.getElementById('mainApp').style.display = 'none';

        if (state.bnfUsername) document.getElementById('onboardBnfUser').value = state.bnfUsername;
        if (state.bnfPassword) document.getElementById('onboardBnfPass').value = state.bnfPassword;
        if (state.cafeynUsername) document.getElementById('onboardCafeynUser').value = state.cafeynUsername;
        if (state.cafeynPassword) document.getElementById('onboardCafeynPass').value = state.cafeynPassword;
        if (window.Cafeyn?.cafeynState?.token) {
            document.getElementById('onboardCafeynToken').value = window.Cafeyn.cafeynState.token;
        }

        document.getElementById('onboardDirectToggle').checked = state.directScrapingEnabled !== false;
        document.getElementById('onboardPressreaderToggle').checked = state.providerEnabled.pressreader !== false;
        document.getElementById('onboardCafeynToggle').checked = state.providerEnabled.cafeyn !== false;
        document.getElementById('onboardBnfToggle').checked = state.providerEnabled.bnf !== false;

        // Theme picker
        document.querySelectorAll('.theme-option').forEach(el => {
            const val = el.getAttribute('data-theme-val');
            if (val === state.theme) {
                el.style.borderColor = 'var(--accent)';
                el.style.boxShadow = '0 0 8px rgba(233,69,96,0.3)';
            } else {
                el.style.borderColor = 'var(--border)';
                el.style.boxShadow = 'none';
            }
        });

        // PR referent
        const prRefInput = document.getElementById('onboardPrReferer');
        if (prRefInput) prRefInput.value = state.pressReaderReferer || 'https://mabm.toulouse-metropole.fr/default/presse.aspx?_lg=fr-FR';

        toggleOnboardCafeynFields(state.providerEnabled.cafeyn !== false);
        toggleOnboardBnfFields(state.providerEnabled.bnf !== false);

        currentOnboardingSlide = 0;
        updateOnboardingSlidesUI();
    }

    async function showMainApp() {
        document.getElementById('onboardingScreen').style.display = 'none';
        document.getElementById('mainApp').style.display = 'block';
        updateCookieStatusUI();
        await loadLocalHistory();
        updateSettingsUI();
        if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.BnfLogin) {
            try { await window.Capacitor.Plugins.BnfLogin.requestNotificationPermission(); } catch(e) { console.warn('[APP] requestNotificationPermission failed:', e); }
        }
    }

    window.switchScreen = function(screenId) {
        const mainScreens = ['homeScreen', 'historyScreen', 'settingsScreen'];
        if (mainScreens.includes(screenId)) state.lastActiveScreen = screenId;

        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.querySelectorAll('.nav-btn').forEach(n => n.classList.remove('active'));
        document.getElementById(screenId).classList.add('active');
        document.querySelector(`.nav-btn[data-screen="${screenId}"]`)?.classList.add('active');

        const mainHeader = document.querySelector('header.header');
        const bottomNav = document.querySelector('.bottom-nav');
        if (screenId === 'articleScreen') {
            if (mainHeader) mainHeader.style.display = 'none';
            if (bottomNav) bottomNav.style.display = 'none';
            window.scrollTo(0, 0);
        } else {
            if (mainHeader) mainHeader.style.display = 'flex';
            if (bottomNav) bottomNav.style.display = 'flex';
        }

        if (screenId === 'historyScreen') renderFullHistory();
        if (screenId === 'settingsScreen') { updateSettingsUI(); startDebugRefresh(); } else { stopDebugRefresh(); }
    };

    // ===== ONBOARDING WIZARD LOGIC =====
    window.onboardBnfLogin = async function() {
        const username = document.getElementById('onboardBnfUser').value.trim();
        const password = document.getElementById('onboardBnfPass').value;
        const errorEl = document.getElementById('onboardError');
        const successEl = document.getElementById('onboardSuccess');
        const btn = document.getElementById('onboardLoginBtn');

        if (!username || !password) {
            errorEl.textContent = 'Entrez vos identifiants BnF';
            errorEl.style.display = 'block';
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Connexion...';
        errorEl.style.display = 'none';
        successEl.style.display = 'none';

        try {
            const result = await nativeLogin(username, password);
            if (result.success && result.cookies) {
                state.bnfUsername = username;
                state.bnfPassword = password;
                state.bnfCookies = result.cookies;
                state.bnfCookiesHeader = result.cookieHeader || '';
                state.bnfCookiesExpiry = Date.now() + (2 * 60 * 60 * 1000);
                save();

                successEl.textContent = 'Connexion BnF réussie !';
                successEl.style.display = 'block';
                setTimeout(() => nextOnboardingSlide(), 1000);
            } else {
                errorEl.textContent = result.error || 'Échec de connexion';
                errorEl.style.display = 'block';
            }
        } catch(e) {
            errorEl.textContent = 'Erreur: ' + e.message;
            errorEl.style.display = 'block';
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-key"></i> Tester et enregistrer la connexion';
        }
    };

    window.onboardTestCafeyn = async function() {
        const token = document.getElementById('onboardCafeynToken').value.trim();
        const username = document.getElementById('onboardCafeynUser').value.trim();
        const password = document.getElementById('onboardCafeynPass').value;
        const errorEl = document.getElementById('onboardCafeynError');
        const successEl = document.getElementById('onboardCafeynSuccess');
        const btn = document.getElementById('onboardCafeynTestBtn');

        errorEl.style.display = 'none';
        successEl.style.display = 'none';

        if (token && token.startsWith('eyJ')) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Vérification...';
            try {
                await window.Cafeyn.saveToken(token);
                if (window.Cafeyn.isTokenValid()) {
                    state.cafeynJwt = token;
                    successEl.textContent = 'Token JWT valide !';
                    successEl.style.display = 'block';
                    setTimeout(() => nextOnboardingSlide(), 1000);
                } else {
                    errorEl.textContent = 'Token invalide ou expiré';
                    errorEl.style.display = 'block';
                }
            } catch(e) {
                errorEl.textContent = 'Erreur: ' + e.message;
                errorEl.style.display = 'block';
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-key"></i> Tester et enregistrer la connexion';
            }
            return;
        }

        if (!username || !password) {
            errorEl.textContent = 'Entrez vos identifiants GPSEA ou un token JWT';
            errorEl.style.display = 'block';
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Connexion...';
        try {
            const result = await nativeCafeynLogin(username, password);
            if (result.success && result.jwt) {
                await window.Cafeyn.saveToken(result.jwt);
                state.cafeynUsername = username;
                state.cafeynPassword = password;
                state.cafeynJwt = result.jwt;
                state.cafeynCookies = result.cookies || null;
                state.cafeynCookiesHeader = result.cookieHeader || null;
                save();
                successEl.textContent = 'Connexion Cafeyn réussie !';
                successEl.style.display = 'block';
                setTimeout(() => nextOnboardingSlide(), 1000);
            } else {
                errorEl.textContent = result.error || 'Échec de connexion';
                errorEl.style.display = 'block';
            }
        } catch(e) {
            errorEl.textContent = 'Erreur: ' + e.message;
            errorEl.style.display = 'block';
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-key"></i> Tester et enregistrer la connexion';
        }
    };

    window.finishOnboarding = function() {
        const bpcActive = document.getElementById('onboardDirectToggle').checked;
        const prActive = document.getElementById('onboardPressreaderToggle').checked;
        const cafeynActive = document.getElementById('onboardCafeynToggle').checked;
        const bnfActive = document.getElementById('onboardBnfToggle').checked;

        state.providerEnabled.bpc = bpcActive;
        state.directScrapingEnabled = bpcActive;
        state.providerEnabled.pressreader = prActive;
        state.providerEnabled.cafeyn = cafeynActive;
        state.providerEnabled.bnf = bnfActive;

        // PR referent
        const prRefInput = document.getElementById('onboardPrReferer');
        if (prRefInput && prRefInput.value.trim()) {
            state.pressReaderReferer = prRefInput.value.trim();
        }

        if (cafeynActive) {
            const cafUser = document.getElementById('onboardCafeynUser').value.trim();
            const cafPass = document.getElementById('onboardCafeynPass').value;
            const cafToken = document.getElementById('onboardCafeynToken').value.trim();

            if (cafUser && cafPass) {
                state.cafeynUsername = cafUser;
                state.cafeynPassword = cafPass;
            }
            if (cafToken) {
                if (cafToken.startsWith('eyJ')) {
                    window.Cafeyn.saveToken(cafToken);
                }
            }
        }

        if (bnfActive) {
            const bnfUser = document.getElementById('onboardBnfUser').value.trim();
            const bnfPass = document.getElementById('onboardBnfPass').value;
            if (bnfUser && bnfPass) {
                state.bnfUsername = bnfUser;
                state.bnfPassword = bnfPass;
            }
        }

        state.onboardingSkipped = true;
        save();
        showMainApp();
    };

    window.skipOnboarding = function() {
        state.onboardingSkipped = true;
        save();
        showMainApp();
    };

    // ===== ACCÈS NATIF =====
    async function nativeLogin(username, password) {
        if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.BnfLogin) {
            return await window.Capacitor.Plugins.BnfLogin.login({ username, password });
        }
        return { success: false, error: 'Plugin BnfLogin non disponible (mode navigateur)' };
    }

    async function showNativeNotification(title, body, articleId) {
        if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.BnfLogin) {
            try {
                await window.Capacitor.Plugins.BnfLogin.showNotification({ title, body, articleId: articleId || '' });
            } catch(e) { console.warn('[APP] showNotification failed:', e); }
        }
    }

    // ===== SESSION BnF =====
    function areCookiesValid() {
        if (!state.bnfCookies?.length) return false;
        if (!state.bnfCookiesExpiry) return false;
        return Date.now() < (state.bnfCookiesExpiry - 300000);
    }

    function updateCookieStatusUI() {
        const dot = document.getElementById('cookieDot');
        const text = document.getElementById('cookieText');
        const userDisplay = document.getElementById('bnfUserDisplay');

        if (areCookiesValid()) {
            dot.className = 'dot ok';
            const exp = new Date(state.bnfCookiesExpiry);
            text.textContent = `Session valide (expire ${exp.toLocaleDateString('fr-FR')} ${exp.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})`;
        } else if (state.bnfCookies?.length) {
            dot.className = 'dot expired';
            text.textContent = 'Session expirée';
        } else {
            dot.className = 'dot none';
            text.textContent = 'Non connecté';
        }

        userDisplay.textContent = state.bnfUsername ? `Connecté en tant que : ${state.bnfUsername}` : '';

        const headerDot = document.getElementById('sessionDot');
        if (headerDot) {
            headerDot.className = 'session-dot ' + (areCookiesValid() ? 'ok' : (state.bnfCookies?.length ? 'expired' : 'none'));
        }
    }

    // ===== UI STATUT =====
    function updateStatusUI(phase, message, progress) {
        document.getElementById('statusCard').className = 'status-card visible processing';
        document.getElementById('statusIcon').className = 'fas fa-spinner fa-spin';
        document.getElementById('statusTitle').textContent = message;
        document.getElementById('statusSub').textContent = phase;
        document.getElementById('progressFill').style.width = progress + '%';

        if (window._lastScrapeAttempt) {
            if (!window._lastScrapeAttempt.logs) window._lastScrapeAttempt.logs = [];
            const time = new Date().toTimeString().split(' ')[0];
            window._lastScrapeAttempt.logs.push(`[${time}] [${phase}] ${message} (${progress}%)`);
        }
    }

    // ===== SCRAPING =====
    window.startScraping = async function() {
        const input = document.getElementById('urlInput').value.trim();
        if (!input) { toast('Entrez un lien d\'article ou des mots-clés', 'error'); return; }

        if (!navigator.onLine) {
            toast('Aucune connexion Internet. La récupération nécessite une connexion réseau.', 'error');
            return;
        }

        if (window.Scraper) {
            window.Scraper.lastQuery = null;
        }

        let targetUrlOrQuery = '';
        let fallbackTitle = '';

        const urlMatch = input.match(/(https?:\/\/[^\s]+)/i);
        if (urlMatch) {
            targetUrlOrQuery = urlMatch[0];
            let restText = input.replace(targetUrlOrQuery, '').trim();
            restText = restText.replace(/^["'«"\s:—–-]+|["'»"\s:—–-]+$/g, '').trim();
            if (restText.length > 5) fallbackTitle = restText;
        } else {
            targetUrlOrQuery = input;
        }

        const btn = document.getElementById('scrapeBtn');
        const card = document.getElementById('statusCard');
        const icon = document.getElementById('statusIcon');
        const titleEl = document.getElementById('statusTitle');
        const sub = document.getElementById('statusSub');
        const fill = document.getElementById('progressFill');
        const actions = document.getElementById('actionRow');
        const openBtn = document.getElementById('openArticleBtn');

        btn.disabled = true;
        btn.classList.add('loading');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>...';
        card.className = 'status-card visible processing';
        icon.className = 'fas fa-spinner fa-spin';
        titleEl.textContent = 'Vérification de la session BnF...';
        sub.textContent = '';
        fill.style.width = '5%';
        actions.style.display = 'none';
        openBtn.style.display = 'none';
        const reportBtn = document.getElementById('reportErrorBtn');
        if (reportBtn) reportBtn.style.display = 'none';
        const issueBtn = document.getElementById('reportIssueBtn');
        if (issueBtn) issueBtn.style.display = 'none';
        window._lastScrapeAttempt = { 
            url: targetUrlOrQuery, 
            fallbackTitle, 
            startTime: Date.now(), 
            logs: [] 
        };

        let sessionRetry = false;
        const startTime = Date.now();
        const MAX_SCRAPE_DURATION_MS = 120_000;
        if (window._scrapingInProgress) { console.warn('[SCRAPE] Déjà en cours, ignoré'); return; }
        window._scrapingInProgress = true;
        try {
            while (true) {
                if (Date.now() - startTime > MAX_SCRAPE_DURATION_MS) {
                    throw new Error('Délai de récupération dépassé (120s)');
                }
                updateCookieStatusUI();

                try {
                    // Scraping via le module Scraper
                    const scraped = await window.Scraper.scrapeArticle(targetUrlOrQuery, fallbackTitle, state, updateStatusUI);

                    // Génération PDF
                    updateStatusUI('PDF', 'Génération du PDF local...', 90);

                    const articleId = 'art_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
                    const pdfFileName = articleId + '.pdf';
                    let pdfPath = '';

                    if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.BnfLogin) {
                        try {
                            const pdfRes = await window.Capacitor.Plugins.BnfLogin.printHtmlToPdf({
                                html: scraped.html,
                                filename: pdfFileName
                            });
                            if (pdfRes.success && pdfRes.path) pdfPath = pdfRes.path;
                        } catch(e) {
                            console.warn('[PDF] Generation failed:', e);
                        }
                    }

                    // Sauvegarde en IndexedDB
                    const articleRecord = {
                        id: articleId,
                        url: scraped.url,
                        title: scraped.title,
                        html_content: scraped.html,
                        pdf_path: pdfPath,
                        site_source: scraped.source || '',
                        date: new Date().toISOString(),
                        published_date: scraped.publishedDate || '',
                        author: scraped.author || '',
                        publication: scraped.publication || '',
                        service_used: scraped.serviceUsed || ''
                    };

                    await window.DB.saveArticleToDb(articleRecord);

                    state.history.unshift({
                        id: articleId, title: scraped.title, url: scraped.url,
                        source: scraped.source, date: articleRecord.date,
                        publishedDate: scraped.publishedDate || '',
                        author: scraped.author || '',
                        serviceUsed: scraped.serviceUsed || ''
                    });
                    if (state.history.length > 100) state.history = state.history.slice(0, 100);
                    save();

                    // Stockage des informations pour le signalement éventuel
                    if (window._lastScrapeAttempt) {
                        window._lastScrapeAttempt.scraped = scraped;
                        window._lastScrapeAttempt.contentLength = (scraped.html || '').length;
                        window._lastScrapeAttempt.fullHtml = scraped.html || '';
                        window._lastScrapeAttempt.htmlSnippet = (scraped.html || '').substring(0, 1000);
                    }

                    // UI succès
                    fill.style.width = '100%';
                    card.className = 'status-card visible success';
                    icon.className = 'fas fa-check-circle';
                    titleEl.textContent = '✅ Article téléchargé !';
                    sub.textContent = scraped.title;
                    state.currentArticleId = articleId;
                    actions.style.display = 'flex';
                    openBtn.style.display = 'flex';
                    const issueBtn = document.getElementById('reportIssueBtn');
                    if (issueBtn) {
                        issueBtn.style.display = 'inline-flex';
                        issueBtn.disabled = false;
                        issueBtn.innerHTML = '<i class="fas fa-flag"></i> Signaler';
                    }

                    resetScrapeBtn();
                    toast('✅ Article sauvegardé localement !', 'success');
                    try { navigator.vibrate(400); } catch(_) {}
                    showNativeNotification('📰 Article téléchargé', scraped.title, articleId);
                    renderHistory();
                    openArticleById(articleId);
                    break; // Sortie de la boucle si tout a réussi
                } catch(scrapeErr) {
                    // Si la session BnF a expiré et qu'on n'a pas encore réessayé, on se reconnecte et on boucle
                    if (scrapeErr.message && scrapeErr.message.includes('Session BnF expirée') && !sessionRetry && state.bnfUsername && state.bnfPassword) {
                        console.log('[SCRAPE] Session expired during scrape. Retrying login...');
                        titleEl.textContent = 'Session expirée, reconnexion BnF...';
                        fill.style.width = '15%';
                        
                        const result = await nativeLogin(state.bnfUsername, state.bnfPassword);
                        if (result.success && result.cookies) {
                            state.bnfCookies = result.cookies;
                            state.bnfCookiesHeader = result.cookieHeader || '';
                            state.bnfCookiesExpiry = Date.now() + (2 * 60 * 60 * 1000);
                            save();
                            sessionRetry = true;
                            continue; // Relancer le scraping
                        }
                    }
                    throw scrapeErr; // Lancer l'erreur si c'est un autre problème ou si le retry a déjà été tenté
                }
            }

        } catch(e) {
            console.error('[SCRAPE] Error:', e);

            if (window._lastScrapeAttempt) {
                window._lastScrapeAttempt.error = e.message || String(e);
                window._lastScrapeAttempt.stack = e.stack || '';
                if (!window._lastScrapeAttempt.logs) window._lastScrapeAttempt.logs = [];
                const time = new Date().toTimeString().split(' ')[0];
                window._lastScrapeAttempt.logs.push(`[${time}] [ERROR] ${e.message || e}`);
            }

            // In headless mode, report error to native bridge so the service shows
            // an error notification instead of timing out silently
            if (window._headlessMode && typeof window.HeadlessBridge !== 'undefined') {
                window.HeadlessBridge.showNotification(
                    '❌ Échec du téléchargement',
                    e.message.substring(0, 200),
                    ''
                );
            }

            card.className = 'status-card visible error';
            icon.className = 'fas fa-exclamation-triangle';
            document.getElementById('statusTitle').textContent = 'Erreur';
            document.getElementById('statusSub').textContent = e.message;

            const reportBtn = document.getElementById('reportErrorBtn');
            if (reportBtn) {
                reportBtn.style.display = 'inline-flex';
                reportBtn.disabled = false;
                reportBtn.innerHTML = '<i class="fas fa-flag"></i> Signaler l\'erreur';
            }
            actions.style.display = 'flex';
            openBtn.style.display = 'none';
            
            // Si disponible, pré-remplit l'input avec les mots-clés générés pour modification
            if (window.Scraper && window.Scraper.lastQuery) {
                document.getElementById('urlInput').value = window.Scraper.lastQuery;
            }
            
            resetScrapeBtn();
        } finally {
            window._scrapingInProgress = false;
        }
    };

    function resetScrapeBtn() {
        const btn = document.getElementById('scrapeBtn');
        btn.disabled = false;
        btn.classList.remove('loading');
        btn.innerHTML = '<i class="fas fa-magic"></i> Sauvegarder';
    }

    // ===== SIGNALEMENT ENRICHI (MODALE) =====
    window._activeReportContext = null;

    window.selectReportOption = function(labelEl) {
        if (!labelEl) return;
        const radio = labelEl.querySelector('input[type="radio"]');
        if (radio) radio.checked = true;
        document.querySelectorAll('#reportOptions .report-option').forEach(el => el.classList.remove('active'));
        labelEl.classList.add('active');
    };

    window.openReportModal = async function(ctx = {}) {
        window._activeReportContext = { ...ctx };
        const modal = document.getElementById('reportModal');
        if (!modal) return;

        let url = ctx.url || '';
        let trace = ctx.trace || '';
        let fullHtml = ctx.fullHtml || '';
        let contentLength = ctx.contentLength || 0;
        let selector = ctx.selector || '';

        // Si on est dans le contexte d'un article en base
        let currentArt = null;
        if (state.currentArticleId) {
            try {
                currentArt = await window.DB.getArticleFromDb(state.currentArticleId);
                if (currentArt) {
                    if (!url) url = currentArt.url || '';
                    const artHtml = currentArt.html_content || currentArt.content || currentArt.html || '';
                    if (!fullHtml && artHtml) {
                        fullHtml = artHtml;
                        contentLength = artHtml.length;
                    }
                }
            } catch (_) {}
        }

        // Sinon vérification sur la dernière tentative de scraping
        const attempt = window._lastScrapeAttempt || {};
        if (!url) url = attempt.url || document.getElementById('urlInput')?.value || '';
        if (!fullHtml && attempt.fullHtml) fullHtml = attempt.fullHtml;
        if (!fullHtml && attempt.rawHtml) fullHtml = attempt.rawHtml;
        if (!fullHtml && attempt.htmlSnippet) fullHtml = attempt.htmlSnippet;
        if (!contentLength && attempt.contentLength) contentLength = attempt.contentLength;

        // Construction d'une trace riche
        if (!trace) {
            const traceParts = [];
            if (attempt.logs && attempt.logs.length > 0) {
                traceParts.push(attempt.logs.join('\n'));
            }
            if (attempt.error) {
                traceParts.push('Erreur: ' + attempt.error + (attempt.stack ? '\n' + attempt.stack : ''));
            }
            if (currentArt) {
                traceParts.push(`[ARTICLE] Titre: ${currentArt.title || 'N/A'}`);
                traceParts.push(`[ARTICLE] Source: ${currentArt.site_source || currentArt.publication || 'Presse'}`);
                traceParts.push(`[ARTICLE] Service: ${currentArt.service_used || 'BPC'}`);
                traceParts.push(`[ARTICLE] Longueur: ${(currentArt.html_content || '').length} car.`);
            }
            trace = traceParts.join('\n\n');
        }

        // Détection sélecteur configuré
        if (url && window.SitesRules) {
            try {
                const domain = new URL(url).hostname;
                const rule = window.SitesRules.getRuleForDomain(domain);
                if (rule && rule.contentSelector) selector = rule.contentSelector;
            } catch (_) {}
        }

        window._activeReportContext.url = url;
        window._activeReportContext.trace = trace;
        window._activeReportContext.fullHtml = fullHtml;
        window._activeReportContext.contentLength = contentLength;
        window._activeReportContext.selector = selector;

        // Pré-remplissage de l'UI
        const urlEl = document.getElementById('reportModalUrl');
        if (urlEl) urlEl.textContent = url || 'URL non spécifiée';

        const commentEl = document.getElementById('reportComment');
        if (commentEl) commentEl.value = '';

        const submitBtn = document.getElementById('reportSubmitBtn');
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Envoyer';
        }

        // Sélection par défaut selon l'origine
        const defaultVal = ctx.defaultType || (ctx.source === 'error' ? 'Erreur technique ou blocage' : 'Mise en page dégradée / éléments parasites');
        const radios = document.querySelectorAll('input[name="reportType"]');
        radios.forEach(r => {
            const isMatch = r.value.includes(defaultVal) || defaultVal.includes(r.value);
            r.checked = isMatch;
            const parent = r.closest('.report-option');
            if (parent) {
                if (isMatch) parent.classList.add('active');
                else parent.classList.remove('active');
            }
        });

        modal.style.display = 'flex';
    };

    window.closeReportModal = function() {
        const modal = document.getElementById('reportModal');
        if (modal) modal.style.display = 'none';
        window._activeReportContext = null;
    };

    window.submitReportModal = async function() {
        const ctx = window._activeReportContext || {};
        const selectedRadio = document.querySelector('input[name="reportType"]:checked');
        const reason = selectedRadio ? selectedRadio.value : 'Problème signalé';
        const comment = document.getElementById('reportComment')?.value?.trim() || '';
        const includeTech = document.getElementById('reportIncludeTechData')?.checked !== false;

        const url = ctx.url || document.getElementById('urlInput')?.value || '';
        let domain = '';
        try { domain = new URL(url).hostname; } catch (_) { domain = url; }

        const submitBtn = document.getElementById('reportSubmitBtn');
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi...';
        }

        try {
            if (!window.FeedbackService) throw new Error('Service de feedback non disponible');

            const payload = {
                url: url,
                domain: domain,
                reason: reason,
                comment: comment,
                selector: includeTech ? (ctx.selector || '') : '',
                contentLength: includeTech ? (ctx.contentLength || null) : null,
                trace: includeTech ? (ctx.trace || '') : '',
                fullHtml: includeTech ? (ctx.fullHtml || '') : '',
                htmlSnippet: includeTech ? (ctx.fullHtml ? ctx.fullHtml.substring(0, 1000) : '') : ''
            };

            await window.FeedbackService.reportSiteError(payload);
            toast('Signalement envoyé aux développeurs !', 'success');

            // Mise à jour du bouton d'origine
            if (ctx.triggerBtnId) {
                const btn = document.getElementById(ctx.triggerBtnId);
                if (btn) btn.innerHTML = '<i class="fas fa-check"></i> Signalé';
            }

            closeReportModal();
        } catch (err) {
            console.error('[Feedback] Report failed:', err);
            toast('Échec du signalement : ' + err.message, 'error');
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Réessayer';
            }
        }
    };

    window.reportCurrentScrapeError = function() {
        openReportModal({
            source: 'error',
            triggerBtnId: 'reportErrorBtn',
            defaultType: 'Erreur technique ou blocage'
        });
    };

    window.reportCurrentArticleIssue = function() {
        openReportModal({
            source: 'home_success',
            triggerBtnId: 'reportIssueBtn',
            defaultType: 'Mise en page dégradée / éléments parasites'
        });
    };

    window.reportViewerArticleIssue = function() {
        openReportModal({
            source: 'viewer',
            triggerBtnId: 'viewerReportBtn',
            defaultType: 'Mise en page dégradée / éléments parasites'
        });
    };

    // ===== VISIONNEUSE D'ARTICLE =====
    window.openArticle = async function() {
        if (!state.currentArticleId) return;
        await openArticleById(state.currentArticleId);
    };

    async function openArticleById(articleId) {
        try {
            const article = await window.DB.getArticleFromDb(articleId);
            if (!article) { toast('Article introuvable', 'error'); return; }

            switchScreen('articleScreen');
            document.getElementById('viewerArticleTitle').textContent = article.title || 'Article';
            document.getElementById('articleContent').innerHTML = DOMPurify.sanitize(article.html_content || '<p>Contenu indisponible</p>');
            applyFontSize(state.articleFontSize);
            state.currentArticleId = articleId;

            const viewerReportBtn = document.getElementById('viewerReportBtn');
            if (viewerReportBtn) {
                viewerReportBtn.disabled = false;
                viewerReportBtn.innerHTML = '<i class="fas fa-flag"></i>';
            }

            // Métadonnées
            const metaEl = document.getElementById('articleMeta');
            const parts = [];
            if (article.published_date) parts.push('📅 ' + new Date(article.published_date).toLocaleDateString('fr-FR') + ' ' + new Date(article.published_date).toLocaleTimeString('fr-FR', {hour:'2-digit',minute:'2-digit'}));
            if (article.publication) parts.push('📰 ' + article.publication);
            if (article.author) parts.push('✍️ ' + article.author);
            if (article.service_used) parts.push('🔧 ' + article.service_used);
            if (parts.length) {
                metaEl.innerHTML = parts.join(' &nbsp;|&nbsp; ');
                metaEl.style.display = 'block';
            } else {
                metaEl.style.display = 'none';
            }
        } catch(e) {
            toast('Erreur: ' + e.message, 'error');
        }
    }

    function applyFontSize(size) {
        state.articleFontSize = size;
        document.documentElement.style.setProperty('--article-font-size', size + 'px');
        document.getElementById('fontSizeLabel').textContent = size;
        save();
    }

    window.changeFontSize = function(delta) {
        let size = state.articleFontSize + delta;
        if (size < 10) size = 10;
        if (size > 32) size = 32;
        applyFontSize(size);
    };

    window.closeArticle = function() {
        document.getElementById('articleContent').innerHTML = '';
        switchScreen(state.lastActiveScreen || 'homeScreen');
    };

    window.openPdf = async function() {
        if (!state.currentArticleId) return;
        try {
            const article = await window.DB.getArticleFromDb(state.currentArticleId);
            if (!article || !article.pdf_path) { toast('PDF non disponible', 'error'); return; }
            if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.BnfLogin) {
                const res = await window.Capacitor.Plugins.BnfLogin.openPdfFile({ path: article.pdf_path });
                if (!res.success) toast(res.error || 'Erreur ouverture PDF', 'error');
            } else {
                toast('Ouverture PDF disponible uniquement sur Android', 'error');
            }
        } catch(e) {
            toast('Erreur: ' + e.message, 'error');
        }
    };

    window.shareArticle = async function() {
        const articleId = state.currentArticleId;
        if (!articleId) return;

        const article = await window.DB.getArticleFromDb(articleId);
        if (!article) return;
        const articleTitle = article.title || 'Article';
        const articleUrl = article.url || '';

        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = DOMPurify.sanitize(article.html_content || '');
        tempDiv.querySelectorAll('style').forEach(s => s.remove());
        const plainText = tempDiv.innerText || tempDiv.textContent || '';
        const shareText = plainText || articleTitle;

        if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.Share) {
            try {
                await window.Capacitor.Plugins.Share.share({
                    title: articleTitle,
                    text: shareText,
                    url: articleUrl,
                    dialogTitle: 'Partager l\'article'
                });
            } catch(e) { console.warn('[APP] Capacitor.Share failed:', e); }
        } else if (navigator.share) {
            try { await navigator.share({ title: articleTitle, text: shareText, url: articleUrl }); } catch(e) { console.warn('[APP] navigator.share failed:', e); }
        } else {
            try {
                await navigator.clipboard.writeText(shareText);
                toast('Texte copié !', 'success');
            } catch(e) {
                // fallback
                await navigator.clipboard.writeText(articleUrl);
                toast('Lien copié !', 'success');
            }
        }
    };

    window.copyArticleText = async function() {
        const articleId = state.currentArticleId;
        if (!articleId) return;

        try {
            const article = await window.DB.getArticleFromDb(articleId);
            if (!article) return;

            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = DOMPurify.sanitize(article.html_content || '');
            tempDiv.querySelectorAll('style').forEach(s => s.remove());
            const plainText = tempDiv.innerText || tempDiv.textContent || '';

            await navigator.clipboard.writeText(plainText);
            toast('Article copié dans le presse-papiers !', 'success');
        } catch(e) {
            toast('Erreur lors de la copie : ' + e.message, 'error');
        }
    };

    window.confirmDeleteArticle = async function() {
        const articleId = state.currentArticleId;
        if (!articleId) return;
        if (!confirm('Voulez-vous vraiment supprimer cet article ?')) return;

        try {
            await window.DB.deleteArticleFromDb(articleId);
            const idx = state.history.findIndex(h => h.id === articleId);
            if (idx >= 0) { state.history.splice(idx, 1); save(); }
            toast('Article supprimé', 'success');
            closeArticle();
            renderHistory();
            renderFullHistory();
        } catch(e) {
            toast('Erreur: ' + e.message, 'error');
        }
    };

    window.viewArticle = async function(articleId) {
        state.currentArticleId = articleId;
        await openArticle();
    };

    // ===== HISTORIQUE =====
    async function loadLocalHistory() {
        try {
            const articles = await window.DB.getAllArticlesFromDb();
            const ids = new Set(state.history.map(h => h.id));
            for (const a of articles) {
                if (!ids.has(a.id)) {
                    state.history.push({
                        id: a.id, title: a.title, url: a.url,
                        source: a.site_source || '', date: a.date
                    });
                }
            }
            state.history.sort((a, b) => new Date(b.date) - new Date(a.date));
            save();
            renderHistory();
        } catch(e) {
            console.error('loadLocalHistory failed:', e);
        }
    }

    function renderHistory() {
        const list = document.getElementById('historyList');
        const recent = state.history.slice(0, 5);
        if (!recent.length) {
            list.innerHTML = '<div class="empty"><i class="fas fa-inbox"></i><p>Aucun article</p></div>';
            return;
        }
        list.innerHTML = recent.map(item => `
            <div class="history-item" onclick="viewArticle('${item.id}')">
                <div class="icon pdf"><i class="fas fa-file-pdf"></i></div>
                <div class="info">
                    <div class="title">${escapeHtml(item.title)}</div>
                    <div class="meta">${item.source || ''}${item.serviceUsed ? ' · ' + item.serviceUsed : ''} · ${formatDate(item.date)}</div>
                </div>
                <span class="badge done">OK</span>
            </div>
        `).join('');
    }

    function renderFullHistory() {
        const list = document.getElementById('fullHistoryList');
        if (!state.history.length) {
            list.innerHTML = '<div class="empty"><i class="fas fa-inbox"></i><p>Aucun article</p></div>';
            return;
        }
        list.innerHTML = state.history.map(item => `
            <div class="history-item" onclick="viewArticle('${item.id}')">
                <div class="icon pdf"><i class="fas fa-file-pdf"></i></div>
                <div class="info">
                    <div class="title">${escapeHtml(item.title)}</div>
                    <div class="meta">${item.source || ''}${item.serviceUsed ? ' · ' + item.serviceUsed : ''} · ${formatDate(item.date)}</div>
                </div>
                <span class="badge done">OK</span>
            </div>
        `).join('');
    }

    // ===== PARAMÈTRES =====
    function updateSettingsUI() {
        const themeSelect = document.getElementById('themeSelect');
        if (themeSelect) themeSelect.value = state.theme || 'dark';
        updateProviderUI();
        updateCookieStatusUI();
        updateCafeynStatusUI();
        document.getElementById('cacheCount').textContent = state.history.length;
        
        const toggle = document.getElementById('directScrapingToggle');
        if (toggle) toggle.checked = (state.directScrapingEnabled !== false);
        updateBpcStatusUI();

        // PR referent
        const prRefInput = document.getElementById('settingsPrReferer');
        if (prRefInput) prRefInput.value = state.pressReaderReferer || 'https://mabm.toulouse-metropole.fr/default/presse.aspx?_lg=fr-FR';

        updateSitesRulesUI();
    }

    window.savePrReferer = function() {
        const input = document.getElementById('settingsPrReferer');
        if (!input || !input.value.trim()) {
            toast('Entrez une URL de référent valide', 'error');
            return;
        }
        state.pressReaderReferer = input.value.trim();
        save();
        toast('Référent PressReader enregistré !', 'success');
    };

    function updateBpcStatusUI() {
        const dot = document.getElementById('bpcRulesDot');
        const text = document.getElementById('bpcRulesText');
        if (!dot || !text) return;
        const hasRules = !!localStorage.getItem('bpc_sites_js');
        if (state.bpcRulesUpdated || hasRules) {
            dot.className = 'dot ok';
            let dateStr = '';
            if (state.bpcLastUpdated) {
                try {
                    dateStr = ' (' + new Date(state.bpcLastUpdated).toLocaleDateString() + ')';
                } catch(e) { console.warn('[APP] BPC date parse error:', e); }
            }
            text.textContent = 'Plugin actif' + dateStr;
        } else {
            dot.className = 'dot none';
            text.textContent = 'Non installé';
        }
    }

    window.toggleDirectScraping = function(enabled) {
        state.directScrapingEnabled = enabled;
        save();
    };


    window.updateBpcRules = async function() {
        const btn = document.getElementById('updateBpcBtn');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Téléchargement...';
        }
        if (typeof toast === 'function') {
            toast('Téléchargement du plugin de lecture...', '');
        }

        try {
            const BnfLogin = window.Capacitor?.Plugins?.BnfLogin;
            
            if (typeof window.Capacitor !== 'undefined' && BnfLogin && typeof BnfLogin.downloadAndExtractBpcRules === 'function') {
                const res = await BnfLogin.downloadAndExtractBpcRules();
                if (!res || !res.success) {
                    throw new Error(res?.error || 'Erreur lors du téléchargement ou de l\'extraction');
                }
                
                // Sauvegarde dans localStorage
                localStorage.setItem('bpc_sites_js', res.sites_js);
                localStorage.setItem('bpc_script_js', res.script_js);
                localStorage.setItem('bpc_script_fr_js', res.script_fr_js);
            } else {
                throw new Error("L'installation du plugin nécessite l'application mobile.");
            }

            state.bpcRulesUpdated = true;
            state.bpcLastUpdated = new Date().toISOString();
            save();

            // Re-initialisation du scraper
            if (window.BpcService && typeof window.BpcService.reinit === 'function') {
                await window.BpcService.reinit();
            } else if (window.Scraper && typeof window.Scraper.initBpc === 'function') {
                await window.Scraper.initBpc();
            }

            updateBpcStatusUI();
            if (typeof toast === 'function') {
                toast('Plugin installé avec succès !', 'success');
            }
            return true;
        } catch(e) {
            console.error('[BPC] Update failed:', e);
            if (typeof toast === 'function') {
                toast('Échec: ' + e.message, 'error');
            }
            throw e;
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-sync"></i> Mettre à jour le plugin';
            }
        }
    };

    function updateSitesRulesUI() {
        const badge = document.getElementById('rulesCountBadge');
        if (badge && window.SitesRules) {
            const all = window.SitesRules.getAllRules();
            const user = window.SitesRules.getUserRules();
            const userCount = Object.keys(user).length;
            const totalCount = Object.keys(all).length;
            badge.textContent = `${totalCount} site(s) ${userCount > 0 ? `(${userCount} personnalisé(s))` : ''}`;
        }
        if (window.FeedbackService) {
            const relayInput = document.getElementById('relayUrlInput');
            if (relayInput) relayInput.value = window.FeedbackService.getRelayUrl() || '';
            const admin = window.FeedbackService.getAdminCredentials();
            const tokenInput = document.getElementById('adminTgTokenInput');
            const chatInput = document.getElementById('adminTgChatIdInput');
            if (tokenInput) tokenInput.value = admin.token || '';
            if (chatInput) chatInput.value = admin.chatId || '';
        }
    }

    window.syncSitesRulesUI = async function() {
        if (!window.SitesRules) return;
        toast('Synchronisation des règles depuis GitHub...', '');
        const ok = await window.SitesRules.syncFromRemote();
        if (ok) {
            toast('Règles mises à jour depuis GitHub !', 'success');
            updateSitesRulesUI();
        } else {
            toast('Échec de synchronisation ou règles déjà à jour.', 'warning');
        }
    };

    window.saveFeedbackConfigUI = function() {
        if (!window.FeedbackService) return;
        const relayVal = document.getElementById('relayUrlInput')?.value;
        const tokenVal = document.getElementById('adminTgTokenInput')?.value;
        const chatVal = document.getElementById('adminTgChatIdInput')?.value;
        window.FeedbackService.setRelayUrl(relayVal);
        window.FeedbackService.setAdminCredentials(tokenVal, chatVal);
        toast('Configuration enregistrée en local !', 'success');
    };

    let _lastTestedRuleProposal = null;

    window.testRuleSelectorUI = async function() {
        const domain = document.getElementById('ruleInputDomain')?.value.trim();
        const selector = document.getElementById('ruleInputSelector')?.value.trim();
        const testUrl = document.getElementById('ruleInputTestUrl')?.value.trim();
        const resultEl = document.getElementById('ruleTestResult');
        const proposeBtn = document.getElementById('proposeRuleBtn');

        if (!domain || !selector || !testUrl) {
            toast('Veuillez remplir le domaine, le sélecteur et l\'URL de test', 'warning');
            return;
        }

        resultEl.style.display = 'block';
        resultEl.style.color = 'var(--text-secondary)';
        resultEl.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Test en cours de l\'extraction...';
        proposeBtn.disabled = true;

        try {
            // Enregistrement temporaire de la règle en local pour le test
            window.SitesRules.setUserRule(domain, { contentSelector: selector });
            
            // Lancement du test via fetch ou bridge WebView
            let html = '';
            const BnfLogin = window.Capacitor?.Plugins?.BnfLogin;
            if (typeof window.Capacitor !== 'undefined' && BnfLogin && typeof BnfLogin.fetchHtmlViaWebView === 'function') {
                const res = await BnfLogin.fetchHtmlViaWebView({ url: testUrl });
                html = res?.data || '';
            } else {
                const r = await fetch(testUrl);
                html = await r.text();
            }

            const parser = new DOMParser();
            const doc = parser.parseFromString(html, 'text/html');
            const targetEl = doc.querySelector(selector);
            const textLen = targetEl ? targetEl.textContent.trim().length : 0;

            if (targetEl && textLen > 500) {
                resultEl.style.color = '#2ed573';
                resultEl.innerHTML = `✅ Sélecteur valide ! Extrait : <strong>${textLen} caractères</strong>.`;
                proposeBtn.disabled = false;
                _lastTestedRuleProposal = {
                    domain: domain,
                    contentSelector: selector,
                    testUrl: testUrl,
                    extractedLength: textLen
                };
                toast('Test réussi ! Vous pouvez proposer la règle.', 'success');
            } else {
                resultEl.style.color = '#ff4757';
                resultEl.innerHTML = `❌ Échec : Élément non trouvé ou contenu trop court (${textLen} car.).`;
                proposeBtn.disabled = true;
            }
        } catch(err) {
            resultEl.style.color = '#ff4757';
            resultEl.innerHTML = `❌ Erreur lors du test : ${err.message}`;
            proposeBtn.disabled = true;
        }
    };

    window.submitRuleProposalUI = async function() {
        if (!_lastTestedRuleProposal || !window.FeedbackService) return;
        const proposeBtn = document.getElementById('proposeRuleBtn');
        proposeBtn.disabled = true;
        proposeBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi...';

        try {
            await window.FeedbackService.submitRuleProposal(_lastTestedRuleProposal);
            proposeBtn.innerHTML = '<i class="fas fa-check"></i> Règle envoyée !';
            toast('Proposition envoyée aux développeurs ! Merci.', 'success');
        } catch(err) {
            console.error('[Feedback] Proposal failed:', err);
            proposeBtn.disabled = false;
            proposeBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Réessayer';
            toast('Échec de l\'envoi : ' + err.message, 'error');
        }
    };

    window.setTheme = function(theme) {
        state.theme = theme;
        document.documentElement.setAttribute('data-theme', theme);
        document.querySelector('meta[name="theme-color"]').setAttribute('content', 
            theme === 'dark' ? '#0f0f1a' : theme === 'sand' ? '#f4ead5' : '#f5f5f7');
        save();
    };

    window.reconnectBnf = async function() {
        if (!state.bnfUsername || !state.bnfPassword) { showOnboarding(); return; }
        toast('Reconnexion en cours...', '');
        try {
            const result = await nativeLogin(state.bnfUsername, state.bnfPassword);
            if (result.success && result.cookies) {
                state.bnfCookies = result.cookies;
                state.bnfCookiesHeader = result.cookieHeader || '';
                state.bnfCookiesExpiry = Date.now() + (2 * 60 * 60 * 1000);
                save();
                updateCookieStatusUI();
                toast('Session BnF renouvelée', 'success');
            } else {
                toast(result.error || 'Échec', 'error');
            }
        } catch(e) {
            toast('Erreur: ' + e.message, 'error');
        }
    };

    window.disconnectBnf = function() {
        state.bnfCookies = null;
        state.bnfCookiesHeader = null;
        state.bnfCookiesExpiry = null;
        state.bnfUsername = '';
        state.bnfPassword = '';
        state.onboardingSkipped = false;
        save();

        // Effacer les identifiants du stockage sécurisé natif
        if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.BnfLogin) {
            window.Capacitor.Plugins.BnfLogin.clearCredentials().catch(e =>
                console.warn('[CREDS] clearCredentials failed:', e)
            );
        }

        updateCookieStatusUI();
        toast('Session BnF supprimée', '');
        showOnboarding();
    };

    // ===== GESTION DES FOURNISSEURS ORDONNÉS =====
    const PROVIDER_LABELS = {
        bnf: 'BnF Europresse',
        cafeyn: 'Cafeyn',
        pressreader: 'PressReader',
        bpc: 'Plugin de lecture'
    };

    window.renderProviderOrderList = function() {
        const container = document.getElementById('providerOrderList');
        if (!container) return;
        let html = '';
        state.providerOrder.forEach((key, i) => {
            const enabled = state.providerEnabled[key] !== false;
            const isFirst = i === 0;
            const isLast = i === state.providerOrder.length - 1;
            html += `
                <div class="provider-order-item${enabled ? '' : ' disabled'}">
                    <button class="order-btn toggle-btn" onclick="toggleProvider('${key}')" title="${enabled ? 'Désactiver' : 'Activer'}">
                        <i class="${enabled ? 'fas fa-check-square' : 'far fa-square'}"></i>
                    </button>
                    <span class="provider-name">${PROVIDER_LABELS[key] || key}</span>
                    <div class="order-arrows">
                        <button class="order-btn arrow-btn" onclick="moveProviderUp('${key}')" ${isFirst ? 'disabled' : ''}>
                            <i class="fas fa-chevron-up"></i>
                        </button>
                        <button class="order-btn arrow-btn" onclick="moveProviderDown('${key}')" ${isLast ? 'disabled' : ''}>
                            <i class="fas fa-chevron-down"></i>
                        </button>
                    </div>
                    <button class="order-btn config-btn" onclick="showProviderConfig('${key}')" title="Configurer">
                        <i class="fas fa-cog"></i>
                    </button>
                </div>`;
        });
        container.innerHTML = html;
    };

    window.moveProviderUp = function(key) {
        const idx = state.providerOrder.indexOf(key);
        if (idx <= 0) return;
        [state.providerOrder[idx-1], state.providerOrder[idx]] = [state.providerOrder[idx], state.providerOrder[idx-1]];
        save();
        renderProviderOrderList();
        updateProviderUI();
    };

    window.moveProviderDown = function(key) {
        const idx = state.providerOrder.indexOf(key);
        if (idx === -1 || idx >= state.providerOrder.length - 1) return;
        [state.providerOrder[idx], state.providerOrder[idx+1]] = [state.providerOrder[idx+1], state.providerOrder[idx]];
        save();
        renderProviderOrderList();
        updateProviderUI();
    };

    window.toggleProvider = function(key) {
        if (state.providerEnabled[key] === undefined) state.providerEnabled[key] = true;
        state.providerEnabled[key] = !state.providerEnabled[key];
        save();
        renderProviderOrderList();
        updateProviderUI();
    };

    window.showProviderConfig = function(key) {
        // Cacher tous les panels
        ['bnf', 'cafeyn', 'pressreader', 'bpc'].forEach(k => {
            const el = document.getElementById(k + 'ProviderConfig');
            if (el) el.style.display = 'none';
        });
        // Afficher celui demandé
        const el = document.getElementById(key + 'ProviderConfig');
        if (el) el.style.display = 'block';
        // Scroll
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    function updateProviderUI() {
        renderProviderOrderList();
        // Afficher/masquer les panels de config selon l'état des providers
        ['bnf', 'cafeyn', 'pressreader', 'bpc'].forEach(k => {
            const el = document.getElementById(k + 'ProviderConfig');
            if (el && state.providerEnabled[k] !== false) {
                el.style.display = 'block';
            } else if (el) {
                el.style.display = 'none';
            }
        });
    }

    // ===== CAFEYN =====
    window.reconnectCafeyn = async function() {
        if (!state.cafeynUsername || !state.cafeynPassword) {
            toast('Enregistrez d\'abord vos identifiants ci-dessous', 'error');
            document.getElementById('cafeynUsernameInput')?.focus();
            return;
        }
        toast('Connexion Cafeyn via WebView...', '');
        try {
            const result = await nativeCafeynLogin(state.cafeynUsername, state.cafeynPassword);
            if (result.success && result.jwt) {
                await window.Cafeyn.saveToken(result.jwt);
                state.cafeynCookies = result.cookies || null;
                state.cafeynCookiesHeader = result.cookieHeader || null;
                save();
                updateCafeynStatusUI();
                toast('Session Cafeyn établie !', 'success');
            } else {
                toast(result.error || 'Échec de connexion Cafeyn', 'error');
            }
        } catch(e) {
            toast('Erreur: ' + e.message, 'error');
        }
    };

    window.saveCafeynCredentials = function() {
        const u = document.getElementById('cafeynUsernameInput').value.trim();
        const p = document.getElementById('cafeynPasswordInput').value;
        if (!u || !p) {
            toast('Veuillez remplir l\'identifiant et le mot de passe', 'error');
            return;
        }
        state.cafeynUsername = u;
        state.cafeynPassword = p;
        save();
        updateCafeynStatusUI();
        toast('Identifiants Cafeyn enregistrés !', 'success');
        reconnectCafeyn();
    };

    async function nativeCafeynLogin(username, password) {
        const plugin = window.Capacitor?.Plugins?.CafeynLogin;
        if (!plugin || typeof plugin.login !== 'function') {
            throw new Error("Plugin Cafeyn non disponible. Utilisez l'application mobile.");
        }
        const result = await plugin.login({ username, password });
        return result;
    }

    window.saveCafeynToken = async function() {
        const input = document.getElementById('cafeynTokenInput');
        const token = input.value.trim();
        if (!token) {
            toast('Entrez un token JWT', 'error');
            return;
        }
        if (!token.startsWith('eyJ')) {
            toast('Token invalide (doit commencer par eyJ...)', 'error');
            return;
        }
        await window.Cafeyn.saveToken(token);
        input.value = '';
        updateCafeynStatusUI();
        toast('Token Cafeyn sauvegardé !', 'success');
    };

    window.clearCafeynToken = async function() {
        await window.Cafeyn.clearToken();
        updateCafeynStatusUI();
        toast('Token Cafeyn effacé', '');
    };

    function updateCafeynStatusUI() {
        const dot = document.getElementById('cafeynDot');
        const text = document.getElementById('cafeynText');
        const display = document.getElementById('cafeynUserDisplay');
        
        const uInput = document.getElementById('cafeynUsernameInput');
        const pInput = document.getElementById('cafeynPasswordInput');
        if (uInput && state.cafeynUsername && !uInput.value) uInput.value = state.cafeynUsername;
        if (pInput && state.cafeynPassword && !pInput.value) pInput.value = state.cafeynPassword;

        if (window.Cafeyn.isTokenValid()) {
            dot.className = 'dot ok';
            const exp = new Date(window.Cafeyn.state.tokenExpiry);
            text.textContent = `Session valide (expire ${exp.toLocaleDateString('fr-FR')})`;
            if (display) display.textContent = '👤 ' + (state.cafeynUsername || 'Cafeyn');
        } else if (window.Cafeyn.state.token) {
            dot.className = 'dot expired';
            text.textContent = 'Token expiré';
            if (display) display.textContent = '';
        } else {
            dot.className = 'dot none';
            text.textContent = 'Non connecté';
            if (display) display.textContent = '';
        }
    }

    // ===== AUTO-UPDATE =====
    window.closeUpdateModal = function() {
        const modal = document.getElementById('updateModal');
        if (modal) modal.style.display = 'none';
    };

    window.showUpdatePrompt = function() {
        const latest = window.Updater.state.latestVersion;
        const isBeta = latest.includes('-beta');
        const label = isBeta ? 'Mise à jour bêta disponible' : 'Mise à jour disponible';
        const modal = document.getElementById('updateModal');
        if (modal) {
            const titleEl = document.getElementById('updateModalTitle');
            const bodyEl = document.getElementById('updateModalBody');
            if (titleEl) titleEl.textContent = label;
            if (bodyEl) bodyEl.textContent = `La version ${latest} est disponible sur GitHub. Voulez-vous la télécharger et l'installer maintenant ?`;
            modal.style.display = 'flex';
            return;
        }
        const toastEl = document.getElementById('toast');
        document.getElementById('toastText').innerHTML = `${label} : ${latest} <span style="text-decoration:underline;cursor:pointer;font-weight:700;" onclick="applyUpdate()">Télécharger</span>`;
        toastEl.className = 'toast show';
        clearTimeout(window._toastTimer);
    };

    window.applyUpdate = async function() {
        closeUpdateModal();
        const toastEl = document.getElementById('toast');
        toastEl.classList.remove('show');
        toast('Téléchargement de la mise à jour...', '');
        try {
            await window.Updater.downloadAndInstall();
            toast('Installation en cours...', 'success');
        } catch(e) {
            toast('Échec: ' + e.message, 'error');
        }
    };

    window.manualUpdateCheck = async function() {
        const statusEl = document.getElementById('updateStatusText');
        statusEl.textContent = 'Vérification...';
        try {
            await window.Updater.checkForBetaUpdates(true);
            const latest = window.Updater.state.latestVersion;
            const isBeta = latest.includes('-beta');
            if (window.Updater.state.available) {
                statusEl.textContent = (isBeta ? 'Bêta disponible : ' : 'Mise à jour disponible : ') + latest;
                showUpdatePrompt();
            } else {
                statusEl.textContent = (isBeta ? 'Dernière version bêta : ' : 'Dernière version : ') + latest + ' (à jour)';
            }
        } catch(e) {
            statusEl.textContent = 'Erreur: ' + e.message;
        }
    };

    window.showAppVersion = async function() {
        const el = document.getElementById('appVersionText');
        if (!el) return;
        try {
            const BnfLogin = window.Capacitor?.Plugins?.BnfLogin;
            if (BnfLogin && typeof BnfLogin.getAppVersion === 'function') {
                const res = await BnfLogin.getAppVersion();
                if (res.versionName) { el.textContent = res.versionName; return; }
            }
        } catch(e) { /* ignore */ }
        if (!el.textContent || el.textContent === '1.1.0') {
            el.textContent = '1.1.15';
        }
    };

    window.clearCache = async function() {
        if (!confirm('Supprimer tous les articles sauvegardés ?')) return;
        try { await window.DB.clearAllArticlesFromDb(); } catch(e) { console.warn('[APP] clearAllArticlesFromDb failed:', e); }
        state.history = [];
        save();
        renderHistory();
        renderFullHistory();
        updateSettingsUI();
        toast('Cache vidé', '');
    };

    // ===== CONTENU PARTAGÉ =====
    let lastProcessedIntentText = null;
    let lastProcessedIntentTime = 0;

    window.handleSharedContent = function(text) {
        if (!text) return;
        const now = Date.now();
        if (text === lastProcessedIntentText && (now - lastProcessedIntentTime) < 4000) return;
        lastProcessedIntentText = text;
        lastProcessedIntentTime = now;

        console.log('[SHARE] Processing:', text);
        state.sharedText = text;

        switchScreen('homeScreen');
        const urlInput = document.getElementById('urlInput');
        if (urlInput) {
            urlInput.value = text;
            startScraping();
        }
    };

    document.getElementById('useSharedBtn').addEventListener('click', () => {
        if (state.sharedText) {
            document.getElementById('urlInput').value = state.sharedText;
            document.getElementById('sharedBanner').classList.remove('visible');
            document.getElementById('urlInput').focus();
        }
    });

    // ===== HELPERS UTILITAIRES =====
    function toast(msg, type) {
        type = type || '';
        const el = document.getElementById('toast');
        document.getElementById('toastText').textContent = msg;
        el.className = 'toast ' + type + ' show';
        clearTimeout(window._toastTimer);
        window._toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
    }

    function escapeHtml(s) {
        if (!s) return '';
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function formatDate(d) {
        if (!d) return '';
        const date = new Date(d);
        const now = new Date();
        const diff = (now - date) / 1000;
        if (diff < 60) return 'À l\'instant';
        if (diff < 3600) return Math.floor(diff / 60) + ' min';
        if (diff < 86400) return Math.floor(diff / 3600) + 'h';
        return date.toLocaleDateString('fr-FR');
    }

    window.openExternal = function(url) {
        window.open(url, '_blank');
    };

    // ===== INTÉGRATION ANDROID / CAPACITOR =====
    if (typeof window.Capacitor !== 'undefined') {
        console.log('[INIT] Capacitor detected');

        if (window.Capacitor.Plugins?.IntentForwarder) {
            window.Capacitor.Plugins.IntentForwarder.addListener('intentReceived', (result) => {
                if (result?.data) handleSharedContent(result.data);
            });
            window.Capacitor.Plugins.IntentForwarder.getLastIntent().then((result) => {
                if (result?.data) handleSharedContent(result.data);
            }).catch(() => {});
        }

        window.addEventListener('sharedText', (e) => { if (e.url) handleSharedContent(e.url); });
        window.addEventListener('sharedUrl', (e) => { if (e.url) handleSharedContent(e.url); });

        document.addEventListener('openArticle', (e) => {
            if (e.detail) {
                state.currentArticleId = e.detail;
                openArticleById(e.detail);
            }
        });

        if (window.Capacitor.Plugins?.App) {
            window.Capacitor.Plugins.App.addListener('appStateChange', (stateInfo) => {
                if (stateInfo.isActive && window.Capacitor.Plugins?.IntentForwarder) {
                    window.Capacitor.Plugins.IntentForwarder.getLastIntent().then((result) => {
                        if (result?.data) handleSharedContent(result.data);
                    }).catch(() => {});
                }
            });
        }
    }

})();
