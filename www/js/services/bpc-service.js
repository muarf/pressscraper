(function(global) {
    'use strict';

    let bpcSites = null;
    let bpcScript = null;
    let bpcScriptFr = null;

    function evalSitesInWorker(sitesData) {
        return new Promise((resolve, reject) => {
            const worker = new Worker('js/bpc-worker.js');
            worker.onmessage = function(e) {
                worker.terminate();
                if (e.data.success) resolve(e.data.sites);
                else reject(new Error('[BPC] Worker evaluation failed: ' + e.data.error));
            };
            worker.onerror = function(err) {
                worker.terminate();
                reject(new Error('[BPC] Worker error: ' + err.message));
            };
            worker.postMessage({ sitesData });
        });
    }

    async function evalSites(sitesData) {
        try {
            return await evalSitesInWorker(sitesData);
        } catch(wErr) {
            console.warn('[BPC] Worker failed, evaluating directly in main thread:', wErr);
            const chromeStub = { runtime: { getManifest: () => ({ key: 'dummy' }) } };
            const evalFn = new Function('chrome', 'browser', sitesData + '; return defaultSites;');
            return evalFn(chromeStub, chromeStub);
        }
    }

    async function init() {
        try {
            console.log('[BPC] Initializing rules from localStorage...');
            let sitesData = localStorage.getItem('bpc_sites_js');
            if (!sitesData) {
                console.warn('[BPC] Aucune règle BPC en cache. Téléchargement requis par l\'utilisateur.');
                bpcSites = null;
                bpcScript = null;
                bpcScriptFr = null;
                return false;
            }
            bpcSites = await evalSites(sitesData);
            console.log('[BPC] Sites loaded. Domains count:', Object.keys(bpcSites || {}).length);
            bpcScript = localStorage.getItem('bpc_script_js');
            if (!bpcScript) { console.warn('[BPC] contentScript.js manquant'); return false; }
            bpcScriptFr = localStorage.getItem('bpc_script_fr_js');
            if (!bpcScriptFr) { console.warn('[BPC] contentScript_fr.js manquant'); return false; }

            if (window.SitesRules && typeof window.SitesRules.syncFromRemote === 'function') {
                window.SitesRules.syncFromRemote().catch(e => console.warn('[BPC] SitesRules sync failed:', e));
            }
            return true;
        } catch (e) {
            console.error('[BPC] Init failed:', e);
            return false;
        }
    }

    init().catch(e => console.error('[BPC] Auto-init failed:', e));

    function findSiteConfig(hostname) {
        let bpcEntry = null;
        if (bpcSites) {
            for (const key in bpcSites) {
                const site = bpcSites[key];
                if (!site || (!site.domain && !site.group)) continue;
                if (site.domain && (hostname === site.domain || hostname.endsWith('.' + site.domain))) {
                    bpcEntry = { name: key, ...site };
                    break;
                }
                if (site.group && Array.isArray(site.group)) {
                    for (const domain of site.group) {
                        if (hostname === domain || hostname.endsWith('.' + domain)) {
                            bpcEntry = { name: key, ...site, domain };
                            break;
                        }
                    }
                    if (bpcEntry) break;
                }
            }
        }
        if (window.SitesRules) {
            const rule = window.SitesRules.getRuleForDomain(hostname);
            if (rule) {
                return { name: rule.name || hostname, domain: hostname, allow_cookies: 1, ...(bpcEntry || {}) };
            }
        }
        return bpcEntry;
    }

    const BpcService = {
        id: 'bpc',
        name: 'Plugin de lecture',

        /**
         * Re-initialize BPC rules (called after update).
         */
        reinit: init,

        /**
         * Check if BPC rules are installed.
         */
        isInstalled() {
            return !!(bpcSites && bpcScript);
        },

        /**
         * Check if a URL is supported by BPC rules.
         */
        supportsUrl(url) {
            try {
                const hostname = new URL(url).hostname;
                return findSiteConfig(hostname) !== null;
            } catch(e) { return false; }
        },

        /**
         * Bypass paywall and extract article via sandboxed iframe + BPC content scripts.
         */
        async fetchByUrl(url, authHeaders, onProgress) {
            try {
                const urlObj = new URL(url);
                const hostname = urlObj.hostname;
                const siteConfig = findSiteConfig(hostname);
                if (!siteConfig) return null;

                return await runBpcDirectScraping(url, siteConfig, authHeaders, onProgress);
            } catch (e) {
                console.warn('[BPC] Fetch failed:', e);
                return null;
            }
        }
    };

    async function getUA() {
        try {
            if (typeof window.Capacitor !== 'undefined' && window.Capacitor.Plugins?.BnfLogin) {
                const res = await window.Capacitor.Plugins.BnfLogin.getWebViewUserAgent();
                if (res && res.userAgent) return res.userAgent;
            }
        } catch (e) {}
        return 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
    }
    function resolveSrcset(srcset, cleanOrigin) {
        if (!srcset) return srcset;
        return srcset.split(',').map(part => {
            const trimmed = part.trim();
            if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
                return cleanOrigin + trimmed;
            } else if (trimmed.startsWith('//')) {
                return 'https:' + trimmed;
            }
            return trimmed;
        }).join(', ');
    }

    function resolveAllImages(doc, origin) {
        if (!doc || !origin) return;
        try {
            const cleanOrigin = origin.replace(/\/+$/, '');
            const imgs = doc.querySelectorAll('img');
            imgs.forEach(img => {
                // 1. data-src / data-lazy-src -> src
                const dataSrc = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original');
                if (dataSrc && !dataSrc.includes('placeholder')) {
                    const resolvedDataSrc = dataSrc.startsWith('/') ? (cleanOrigin + dataSrc) : (dataSrc.startsWith('//') ? 'https:' + dataSrc : dataSrc);
                    img.setAttribute('src', resolvedDataSrc);
                    img.removeAttribute('data-src');
                    img.removeAttribute('data-lazy-src');
                    img.classList.remove('lazyload');
                }

                // 2. Relative src
                const src = img.getAttribute('src');
                if (src && src.startsWith('/') && !src.startsWith('//')) {
                    img.setAttribute('src', cleanOrigin + src);
                } else if (src && src.startsWith('//')) {
                    img.setAttribute('src', 'https:' + src);
                }

                // 3. srcset
                const srcset = img.getAttribute('srcset');
                if (srcset) {
                    img.setAttribute('srcset', resolveSrcset(srcset, cleanOrigin));
                }
            });

            const sources = doc.querySelectorAll('source');
            sources.forEach(srcEl => {
                const srcset = srcEl.getAttribute('srcset');
                if (srcset) {
                    srcEl.setAttribute('srcset', resolveSrcset(srcset, cleanOrigin));
                }
            });
        } catch (e) {
            console.warn('[BPC] resolveAllImages error:', e);
        }
    }

    function applyUnhideSelector(doc, selector) {
        if (!doc || !selector) return;
        try {
            const elements = doc.querySelectorAll(selector);
            elements.forEach(el => {
                el.removeAttribute('hidden');
                el.style.setProperty('display', 'block', 'important');
                el.style.setProperty('visibility', 'visible', 'important');
                el.style.setProperty('filter', 'none', 'important');
                el.classList.remove('hidden');
                el.classList.remove('is-hidden');
                el.classList.remove('is-preview');
                el.classList.remove('tlg-paywalled');
                el.classList.remove('restricted');
            });
            doc.querySelectorAll('.is-preview, .tlg-paywalled').forEach(p => {
                p.classList.remove('is-preview');
                p.classList.remove('tlg-paywalled');
            });
        } catch (e) {
            console.warn('[BPC] applyUnhideSelector error:', e);
        }
    }

    function extractArticleFromLdJson(doc, targetArticleEl) {
        if (!doc) return false;
        try {
            const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
            const jsonScript = Array.prototype.find.call(scripts, s => {
                const text = s.text || s.textContent || '';
                return text.includes('"articleBody"') || text.includes('"articlebody"');
            });
            if (!jsonScript) return false;
            let json = JSON.parse(jsonScript.text || jsonScript.textContent);
            if (Array.isArray(json)) json = json.find(j => j.articleBody || j.articlebody);
            if (json && json['@graph'] && Array.isArray(json['@graph'])) {
                json = json['@graph'].find(j => j.articleBody || j.articlebody) || json;
            }
            const rawText = json?.articleBody || json?.articlebody;
            if (!rawText || typeof rawText !== 'string' || rawText.length < 300) return false;

            const trimmed = rawText.trim();
            if (trimmed.endsWith('…') || trimmed.endsWith('...')) {
                console.log('[BPC] extractArticleFromLdJson: articleBody ends with ellipsis (truncated paywall teaser), skipping.');
                return false;
            }
            const isFree = json?.isAccessibleForFree;
            if ((isFree === false || isFree === 'False' || isFree === 'false') && rawText.length < 1500) {
                console.log('[BPC] extractArticleFromLdJson: article marked as not free and text is short, skipping.');
                return false;
            }

            let txt = rawText
                .replace(/&rsquo;/g, "'")
                .replace(/&lsquo;/g, "'")
                .replace(/&rdquo;/g, '"')
                .replace(/&ldquo;/g, '"')
                .replace(/&ndash;/g, '–')
                .replace(/&mdash;/g, '—')
                .replace(/&hellip;/g, '…')
                .replace(/&nbsp;/g, ' ')
                .replace(/\s+\?/g, '?');

            txt = txt.replace(/\s+([A-ZÉÈÊËÀÂÎÏÔÛÙÇ\s-]{3,25}\.\s+)/g, '\n\n$1');

            const chunks = txt.split(/\n\n+/);
            const allParagraphs = [];
            chunks.forEach(chunk => {
                if (chunk.length > 500) {
                    const sentences = chunk.match(/[^.!?]+[.!?]+(\s+|$)/g) || [chunk];
                    let currentP = '';
                    sentences.forEach(s => {
                        currentP += s;
                        if (currentP.length >= 350) {
                            allParagraphs.push(currentP.trim());
                            currentP = '';
                        }
                    });
                    if (currentP.trim()) allParagraphs.push(currentP.trim());
                } else if (chunk.trim()) {
                    allParagraphs.push(chunk.trim());
                }
            });

            const formattedHtml = allParagraphs.map(p => `<p style="margin-bottom: 1em; line-height: 1.6;">${p}</p>`).join('');

            const mainArticle = targetArticleEl || doc.querySelector('article') || doc.body;
            let bodyContainer = mainArticle.querySelector('section.article-body') || mainArticle.querySelector('.js-poool-wrapper') || mainArticle.querySelector('.paywall') || mainArticle.querySelector('#js-article-content');
            if (bodyContainer) {
                bodyContainer.innerHTML = formattedHtml;
                bodyContainer.setAttribute('id', 'js-article-content');
                bodyContainer.setAttribute('class', 'article-body');
            } else {
                const div = doc.createElement('div');
                div.id = 'js-article-content';
                div.className = 'article-body';
                div.innerHTML = formattedHtml;
                mainArticle.appendChild(div);
            }
            console.log('[BPC] extractArticleFromLdJson: successfully injected', allParagraphs.length, 'paragraphs');
            return true;
        } catch (e) {
            console.warn('[BPC] extractArticleFromLdJson error:', e);
            return false;
        }
    }

    async function runBpcDirectScraping(articleUrl, siteConfig, authHeaders, onProgress) {
        const initialDomain = new URL(articleUrl).hostname.replace(/^www\./, '');
        let siteRule = window.SitesRules ? window.SitesRules.getRuleForDomain(initialDomain) : null;
        if (siteRule?.canonicalDomain) {
            try {
                const u = new URL(articleUrl);
                const targetHost = siteRule.canonicalDomain.replace(/^www\./, '');
                if (!u.hostname.endsWith(targetHost)) {
                    u.hostname = siteRule.canonicalDomain;
                    articleUrl = u.toString();
                    console.log('[BPC] Canonicalized URL to:', articleUrl);
                }
            } catch (_) {}
        }
        const BnfLogin = window.Capacitor.Plugins.BnfLogin;
        const defaultUA = authHeaders?.['User-Agent'] || await getUA();

        const customUA = window.BpcMobileOverrides && typeof window.BpcMobileOverrides.getCustomUA === 'function'
            ? window.BpcMobileOverrides.getCustomUA(articleUrl, siteConfig, defaultUA)
            : defaultUA;

        const headers = { 'User-Agent': customUA, 'Referer': 'https://www.google.com/' };

        onProgress('Plugin', 'Téléchargement de la page...', 20);

        let pageRes = null;
        let useFallback = false;

        if (BnfLogin) {
            try {
                console.log('[BPC] Attempting direct HTTP fetch...');
                pageRes = await BnfLogin.httpRequest({ url: articleUrl, method: 'GET', headers });
                const rawData = pageRes?.data || '';
                const isChallengePage = rawData.includes('challenges.cloudflare.com') ||
                                       rawData.includes('Just a moment...') ||
                                       rawData.includes('client-challenge') ||
                                       rawData.includes('geo.captcha-delivery.com') ||
                                       rawData.includes('dd-client-challenge');

                if (!pageRes || (pageRes.status !== 200 && pageRes.status !== 304) || isChallengePage) {
                    console.log('[BPC] Direct fetch non-200 or anti-bot challenge detected (status:', pageRes?.status, ', challenge:', isChallengePage, ')');
                    useFallback = true;
                }
            } catch (err) {
                console.warn('[BPC] Direct fetch error:', err);
                useFallback = true;
            }

            if (useFallback && typeof BnfLogin.fetchHtmlViaWebView === 'function') {
                console.log('[BPC] Falling back to WebView-based fetch...');
                onProgress('Plugin', 'Contournement protection (WebView)...', 30);
                try {
                    pageRes = await BnfLogin.fetchHtmlViaWebView({ url: articleUrl, userAgent: customUA });
                } catch (fallbackErr) {
                    console.error('[BPC] WebView fetch failed:', fallbackErr);
                }
            }
        } else {
            const r = await fetch(articleUrl, { headers });
            pageRes = { status: r.status, data: await r.text() };
        }

        if (!pageRes || (pageRes.status !== 200 && pageRes.status !== 304) || !pageRes.data) {
            throw new Error(`HTTP error ${pageRes?.status || 'unknown'}${pageRes?.error ? ' : ' + pageRes.error : ''}`);
        }

        if (window._lastScrapeAttempt) {
            window._lastScrapeAttempt.rawHtml = pageRes.data;
            if (!window._lastScrapeAttempt.fullHtml) {
                window._lastScrapeAttempt.fullHtml = pageRes.data;
                window._lastScrapeAttempt.contentLength = pageRes.data.length;
            }
        }

        onProgress('Plugin', 'Extraction du contenu...', 40);

        const iframe = document.createElement('iframe');
        iframe.style.display = 'none';
        document.body.appendChild(iframe);
        const iframeWindow = iframe.contentWindow;
        const iframeDocument = iframe.contentDocument;

        let sanitizedHtml = pageRes.data.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (match, attrs, content) => {
            if (attrs.includes('application/ld+json') || attrs.includes('application/json')) return match;
            return `<script type="disabled-javascript" ${attrs.replace(/\bsrc=/gi, 'data-src=')}>${content}</script>`;
        });

        iframeDocument.open();
        iframeDocument.write(sanitizedHtml);
        iframeDocument.close();

        const urlObj = new URL(articleUrl);
        const articleDomain = urlObj.hostname;
        const articlePathname = urlObj.pathname;
        const articleOrigin = urlObj.origin;

        const locationProxy = new Proxy(iframeWindow.location, {
            get(target, prop) {
                if (prop === 'hostname') return articleDomain;
                if (prop === 'href') return articleUrl;
                if (prop === 'pathname') return articlePathname;
                if (prop === 'origin') return articleOrigin;
                const val = target[prop];
                return typeof val === 'function' ? val.bind(target) : val;
            }
        });

        const documentProxy = new Proxy(iframeDocument, {
            get(target, prop) {
                if (prop === 'location') return locationProxy;
                if (prop === 'referrer') return 'https://www.google.com/';
                const val = target[prop];
                return typeof val === 'function' ? val.bind(target) : val;
            }
        });

        const windowProxy = new Proxy(iframeWindow, {
            get(target, prop) {
                if (prop === 'location') return locationProxy;
                if (prop === 'document') return documentProxy;
                if (prop === 'window' || prop === 'self' || prop === 'globalThis') return windowProxy;
                const val = target[prop];
                return typeof val === 'function' ? val.bind(target) : val;
            }
        });

        iframeWindow.__windowProxy__ = windowProxy;
        iframeWindow.__documentProxy__ = documentProxy;
        iframeWindow.__locationProxy__ = locationProxy;

        iframeWindow.chrome = {
            runtime: {
                sendMessage: () => {},
                getManifest: () => ({ version: '1.0.0' }),
                onMessage: { addListener: () => {} },
                onMessageExternal: { addListener: () => {} }
            }
        };
        iframeWindow.browser = iframeWindow.chrome;
        iframeWindow.ext_api = iframeWindow.chrome;
        iframeWindow.ext_chromium = true;
        iframeWindow.mobile = true;
        iframeWindow.dompurify_loaded = true;
        iframeWindow.dompurify_options = {
            ADD_TAGS: ['amp-img', 'embed', 'iframe', 'list'],
            ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'itemprop', 'layout', 'target']
        };

        iframeWindow.matchDomain = function(domains, hostname = articleDomain) {
            if (typeof domains === 'string') domains = [domains];
            return domains.find(d => hostname === d || hostname.endsWith('.' + d)) || false;
        };
        iframeWindow.removeDOMElement = function(...elements) { for (let el of elements) if (el) el.remove(); };
        iframeWindow.hideDOMElement = function(...elements) {
            for (let el of elements) if (el) el.style = 'display:none !important;';
        };
        iframeWindow.hideDOMStyle = function(selector, id = 1) {
            let style = iframeDocument.querySelector('head > style#ext' + id);
            if (!style && iframeDocument.head) {
                let sheet = iframeDocument.createElement('style');
                sheet.id = 'ext' + id;
                sheet.innerText = selector + ' {display: none !important;}';
                iframeDocument.head.appendChild(sheet);
            }
        };
        iframeWindow.addStyle = function(css, id = 1) {
            let style = iframeDocument.querySelector('head > style#add' + id);
            if (!style && iframeDocument.head) {
                let sheet = iframeDocument.createElement('style');
                sheet.id = 'add' + id;
                sheet.innerText = css;
                iframeDocument.head.appendChild(sheet);
            }
        };
        iframeWindow.matchKeyJson = function(key, keys) {
            let match = false;
            if (typeof keys === 'string') match = (key === keys);
            else if (Array.isArray(keys)) match = keys.includes(key);
            else if (keys instanceof RegExp) match = keys.test(key);
            return match;
        };
        iframeWindow.findKeyJson = function(json, keys, min_val_len = 0) {
            let source = '';
            if (Array.isArray(json)) {
                for (let elem of json) source = source || iframeWindow.findKeyJson(elem, keys, min_val_len);
            } else if (typeof json === 'object') {
                for (let elem in json) {
                    let json_elem = json[elem];
                    if (typeof json_elem === 'string' && iframeWindow.matchKeyJson(elem, keys)) {
                        if (json_elem.length > min_val_len) return json_elem;
                    } else if (Array.isArray(json_elem) && json_elem.length > 1 && iframeWindow.matchKeyJson(elem, keys)) {
                        return json_elem;
                    } else {
                        source = source || iframeWindow.findKeyJson(json_elem, keys, min_val_len);
                    }
                }
            }
            return source;
        };
        iframeWindow.getNestedKeys = function(obj, key) {
            if (key in obj) return obj[key];
            let keys = key.split('.');
            let value = obj;
            for (let i = 0; i < keys.length; i++) { value = value[keys[i]]; if (value === undefined) break; }
            return value;
        };
        iframeWindow.makeFigure = function(url, caption_text, img_attrib = {}, caption_attrib = {}) {
            let elem = iframeDocument.createElement('figure');
            let img = iframeDocument.createElement('img');
            img.src = url;
            for (let attrib in img_attrib) if (img_attrib[attrib]) img.setAttribute(attrib, img_attrib[attrib]);
            elem.appendChild(img);
            if (caption_text) {
                let caption = iframeDocument.createElement('figcaption');
                for (let attrib in caption_attrib) if (caption_attrib[attrib]) caption.setAttribute(attrib, caption_attrib[attrib]);
                let cap_par = iframeDocument.createElement('p');
                cap_par.innerText = caption_text;
                caption.appendChild(cap_par);
                elem.appendChild(caption);
            }
            return elem;
        };
        iframeWindow.makeLink = function(url, title, style = '') {
            let a_link = iframeDocument.createElement('a');
            a_link.href = url;
            a_link.innerText = title;
            if (style) a_link.style = style;
            return a_link;
        };
        iframeWindow.clearPaywall = function(paywall, paywall_action) {
            if (paywall) {
                if (!paywall_action) iframeWindow.removeDOMElement(...paywall);
                else {
                    for (let elem of paywall) {
                        if (paywall_action.rm_class) elem.classList.remove(paywall_action.rm_class);
                        else if (paywall_action.rm_attrib) elem.removeAttribute(paywall_action.rm_attrib);
                    }
                }
            }
        };
        iframeWindow.randomInt = function(max) { return Math.floor(Math.random() * Math.floor(max)); };
        iframeWindow.parseHtmlEntities = function(encodedString) {
            let parser = new DOMParser();
            let doc = parser.parseFromString('<textarea>' + encodedString + '</textarea>', 'text/html');
            return doc.querySelector('textarea').value;
        };
        iframeWindow.breakText = function(str, headers = false) {
            str = str.replace(/(?:^|[A-Za-z\"\u201c\u201d\)])(\.+|\?|!)(?=[A-Z\u00d6\u0178\u201c\u201d\d][A-Za-z\u00c0-\u00ff\u201c\d]{1,})/gm, "$&\n\n");
            if (headers) str = str.replace(/(([a-z]{2,}|[\"\u201c]))(?=[A-Z](?=[A-Za-z\u00C0-\u00FF]+))/gm, "$&\n\n");
            return str;
        };
        iframeWindow.decode_utf8 = function(str) { return decodeURIComponent(escape(str)); };
        iframeWindow.getArticleJsonScript = function() {
            let scripts = iframeDocument.querySelectorAll('script[type="application/ld+json"]');
            return Array.prototype.find.call(scripts, s => s.text.includes('"articleBody"') || s.text.includes('"articlebody"'));
        };
        iframeWindow.getSourceJsonScript = function(filter, attributes = '') {
            let selector = attributes && attributes !== ':not([src], [type])'
                ? 'script' + attributes
                : 'script:not([src]):not([data-src])';
            let scripts = iframeDocument.querySelectorAll(selector);
            return Array.prototype.find.call(scripts, s => filter.test(s.textContent || s.text || ''));
        };
        iframeWindow.archiveRandomDomain = function() {
            const domains = ['archive.ph', 'archive.is', 'archive.li', 'archive.today', 'archive.md', 'archive.vn'];
            return domains[Math.floor(Math.random() * domains.length)];
        };
        iframeWindow.archiveLink = function(url, text_fail = 'BPC > Try for full article text:\r\n') {
            let a_link = iframeDocument.createElement('a');
            a_link.href = 'https://' + iframeWindow.archiveRandomDomain() + '/' + url;
            a_link.innerText = text_fail + a_link.href;
            a_link.target = '_blank';
            a_link.style = 'color: red; font-weight: bold;';
            return a_link;
        };
        iframeWindow.archiveLink_renew = function(url, text_fail = 'BPC > Renew if incomplete:\r\n') {
            return iframeWindow.archiveLink(url, text_fail);
        };
        iframeWindow.getSelectorLevel = function(selector) {
            if (selector.replace(/,\s+/g, ',').match(/[>\s]+/) && !selector.includes(':has(>'))
                selector = selector.replace(/,\s+/g, ',').split(',').map(x => x.match(/[>\s]+/) ? x + ', ' + x.split(/[>\s]+/).pop() : x).join(', ');
            return selector;
        };
        iframeWindow.header_nofix = function() {};
        iframeWindow.blockJsReferrer = function() {};
        iframeWindow.refreshCurrentTab = function() {};
        iframeWindow.refreshCurrentTab_bg = function() {};

        iframeWindow.pendingAsyncRequests = 0;
        iframeWindow.data_ext_fetch_id = 0;
        iframeWindow.data_ext_fetch = [];

        iframeWindow.getExtFetch = async function(url, json_key = '', options = {}, callback, data_ext_fetch_id = 0, args = []) {
            iframeWindow.pendingAsyncRequests++;
            try {
                console.log('[BPC BRIDGE] getExtFetch:', url);
                const BnfLogin = window.parent.Capacitor?.Plugins?.BnfLogin || window.Capacitor?.Plugins?.BnfLogin;
                let res;
                const reqHeaders = options.headers || {};
                reqHeaders['User-Agent'] = customUA;
                if (BnfLogin) {
                    res = await BnfLogin.httpRequest({ url, method: options.method || 'GET', headers: reqHeaders, body: options.body || null });
                } else {
                    const r = await fetch(url, { method: options.method || 'GET', headers: reqHeaders, body: options.body || null });
                    res = { status: r.status, data: await r.text() };
                }
                if (res && (res.status === 200 || res.status === 201)) {
                    let responseData = res.data;
                    if (json_key) {
                        try { const parsed = JSON.parse(res.data); responseData = iframeWindow.getNestedKeys(parsed, json_key); }
                        catch (e) { console.warn('[BPC BRIDGE] JSON extract error:', e); }
                    }
                    if (callback) callback(url, responseData, ...args);
                } else {
                    if (callback) callback(url, null, ...args);
                }
            } catch (e) { console.error('[BPC BRIDGE] getExtFetch error:', e); if (callback) callback(url, null, ...args); }
            finally { iframeWindow.pendingAsyncRequests--; }
        };

        iframeWindow.replaceDomElementExt = async function(url, proxy, base64, selector, text_fail = '', selector_source = selector, selector_archive = selector) {
            iframeWindow.pendingAsyncRequests++;
            try {
                console.log('[BPC BRIDGE] replaceDomElementExt:', url);
                const BnfLogin = window.parent.Capacitor?.Plugins?.BnfLogin || window.Capacitor?.Plugins?.BnfLogin;
                let res;
                if (BnfLogin) res = await BnfLogin.httpRequest({ url, method: 'GET', headers: { 'User-Agent': customUA } });
                else { const r = await fetch(url); res = { status: r.status, data: await r.text() }; }
                if (res && res.status === 200 && res.data) {
                    let html = res.data;
                    if (base64) { html = iframeWindow.decode_utf8(atob(html)); selector_source = 'body'; }
                    let sanitizedHtml = html;
                    if (iframeWindow.DOMPurify) sanitizedHtml = iframeWindow.DOMPurify.sanitize(html, iframeWindow.dompurify_options);
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(sanitizedHtml, 'text/html');
                    if (iframeWindow.selector_level) selector_source = iframeWindow.getSelectorLevel(selector_source);
                    const articleNew = doc.querySelector(selector_source);
                    const article = iframeDocument.querySelector(selector);
                    if (articleNew && article) {
                        article.parentNode.replaceChild(articleNew, article);
                        if (typeof iframeWindow.func_post === 'function') iframeWindow.func_post();
                    }
                }
            } catch (e) { console.error('[BPC BRIDGE] replaceDomElementExt error:', e); }
            finally { iframeWindow.pendingAsyncRequests--; }
        };

        iframeWindow.getArchive = function(url, paywall_sel, paywall_action = '', selector, text_fail = '', selector_source = selector, selector_archive = selector) {
            let url_archive = 'https://' + iframeWindow.archiveRandomDomain() + '/' + (url.includes('/#/') ? encodeURIComponent(url.split('?')[0]) : url.split(/[#\?]/)[0]);
            let paywall = iframeDocument.querySelectorAll(paywall_sel);
            if (paywall.length && iframeWindow.dompurify_loaded) {
                iframeWindow.clearPaywall(paywall, paywall_action);
                iframeWindow.csDoneOnce = true;
                iframeWindow.replaceDomElementExt(url_archive, true, false, selector, text_fail, selector_source, selector_archive);
            }
        };

        iframeWindow.fetch = async function(resource, init) {
            iframeWindow.pendingAsyncRequests++;
            try {
                let url = (typeof resource === 'string') ? resource : resource.url;
                console.log('[BPC BRIDGE] fetch override intercepted:', url);
                if (url.startsWith('http') && !url.includes(iframeWindow.location.host)) {
                    const BnfLogin = window.parent.Capacitor?.Plugins?.BnfLogin || window.Capacitor?.Plugins?.BnfLogin;
                    if (BnfLogin) {
                        try {
                            let headers = {};
                            if (init && init.headers) {
                                if (init.headers instanceof Headers) init.headers.forEach((value, key) => { headers[key] = value; });
                                else if (typeof init.headers === 'object') headers = init.headers;
                            }
                            headers['User-Agent'] = customUA;
                            let body = null;
                            if (init && init.body) body = init.body;
                            const res = await BnfLogin.httpRequest({ url, method: (init && init.method) || 'GET', headers, body });
                            return { ok: res.status >= 200 && res.status < 300, status: res.status, statusText: 'OK', text: async () => res.data, json: async () => JSON.parse(res.data) };
                        } catch (e) { console.error('[BPC BRIDGE] Fetch redirect failed:', e); throw e; }
                    }
                }
                return window.parent.fetch(resource, init);
            } finally {
                iframeWindow.pendingAsyncRequests--;
            }
        };

        const dompurifyMock = function(x, y = '') { return x; };
        dompurifyMock.sanitize = (x, y = '') => x;
        dompurifyMock.removed = [];
        iframeWindow.DOMPurify = dompurifyMock;


        const bootstrapScript = iframeDocument.createElement('script');
        bootstrapScript.text = `
            (function(window, self, globalThis, document, location) {
                window.csDone = false;
                window.csDoneOnce = false;
                try {
                    ${bpcScript}
                    ${bpcScriptFr}
                    if (typeof cs_default === "function") {
                        console.log("[BPC BRIDGE] Running cs_default()...");
                        cs_default();
                    } else {
                        console.warn("[BPC BRIDGE] cs_default not found");
                    }
                } catch (e) {
                    console.error("[BPC BRIDGE] Error:", e);
                }
            })(window.__windowProxy__, window.__windowProxy__, window.__windowProxy__, window.__documentProxy__, window.__locationProxy__);
        `;

        // bootstrapScript must be appended FIRST so getExtFetch, DOMPurify, etc. are defined
        iframeDocument.head.appendChild(bootstrapScript);

        // Apply a site-specific mobile override if one is registered in bpc-mobile-overrides.js.
        // On mobile, pages are fetched without a user session, so BPC paywall conditions often
        // don't fire (the paywall DOM elements are absent from anonymous page loads).
        // Overrides bypass this by calling the site's native API directly.
        if (typeof window.BpcMobileOverrides !== 'undefined') {
            const mobileOverrideCode = window.BpcMobileOverrides.getOverrideScript(articleUrl);
            if (mobileOverrideCode) {
                console.log('[BPC] Applying mobile override for:', articleDomain);
                const mobileOverrideScript = iframeDocument.createElement('script');
                mobileOverrideScript.text = mobileOverrideCode;
                iframeDocument.head.appendChild(mobileOverrideScript);
            }
        }


        // Piste 1 : Détection explicite des challenges de sécurité (DataDome, Cloudflare, etc.)
        const pageTitleLower = (iframeDocument.title || '').toLowerCase();
        const bodyHtml = iframeDocument.body ? iframeDocument.body.innerHTML : '';
        const isChallenge = pageTitleLower.includes('client-challenge') || 
                            pageTitleLower.includes('captcha') || 
                            pageTitleLower.includes('challenge') ||
                            pageTitleLower.includes('datadome') ||
                            pageTitleLower.includes('cloudflare') ||
                            pageTitleLower.includes('just a moment') ||
                            bodyHtml.includes('dd-client-challenge') ||
                            bodyHtml.includes('challenges.cloudflare.com') ||
                            bodyHtml.includes('sec-cpt');
        if (isChallenge) {
            iframe.remove();
            throw new Error('Challenge de sécurité détecté (DataDome/Cloudflare)');
        }

        onProgress('Plugin', 'Récupération du contenu...', 60);

        const startTime = Date.now();
        const checkInterval = 100;
        const maxWaitTime = 8000;

        siteRule = siteRule || (window.SitesRules ? window.SitesRules.getRuleForDomain(articleDomain) : null);
        const contentSelector = siteRule?.contentSelector || '';
        const paywallSelector = siteRule?.paywallSelector || 'div[id*="paywall"], section[class*="paywall"], div[class*="paywall"], #poool-widget, meta[name="premium"][content="true"], div.post-subscribe, div.post__content--faded';

        const queryFirstSelector = (doc, sel) => {
            if (!sel) return null;
            const parts = sel.split(',').map(s => s.trim()).filter(Boolean);
            for (const part of parts) {
                try {
                    const el = doc.querySelector(part);
                    if (el) return el;
                } catch (_) {}
            }
            return null;
        };

        await new Promise((resolve) => {
            const timer = setInterval(() => {
                const elapsed = Date.now() - startTime;

                if (siteRule?.unhideSelector) {
                    applyUnhideSelector(iframeDocument, siteRule.unhideSelector);
                }
                if (siteRule?.extractLdJson) {
                    extractArticleFromLdJson(iframeDocument);
                }

                let contentEl = queryFirstSelector(iframeDocument, contentSelector);
                if (!contentEl) contentEl = iframeDocument.querySelector('article') || iframeDocument.querySelector('[itemprop="articleBody"]') || iframeDocument.querySelector('.article-body') || iframeDocument.querySelector('.article');
                const textLength = contentEl ? contentEl.textContent.trim().length : 0;
                
                // Track pending BPC async request count (e.g. getExtFetch from Courrier International)
                const pendingAsync = iframeWindow.pendingAsyncRequests || 0;

                let bypassSuccess = false;
                if (window.SitesRules) {
                    bypassSuccess = window.SitesRules.checkBypassSuccess(siteRule, iframeDocument, textLength, pendingAsync);
                } else {
                    const hasPaywall = iframeDocument.querySelector(paywallSelector);
                    bypassSuccess = !hasPaywall && textLength > 800 && pendingAsync === 0;
                }

                if (bypassSuccess || elapsed >= maxWaitTime) { clearInterval(timer); resolve(); }
            }, checkInterval);
        });

        onProgress('Plugin', 'Extraction du texte...', 80);

        if (siteRule?.unhideSelector) {
            applyUnhideSelector(iframeDocument, siteRule.unhideSelector);
        }
        if (siteRule?.extractLdJson) {
            extractArticleFromLdJson(iframeDocument);
        }

        let contentEl = queryFirstSelector(iframeDocument, contentSelector);
        if (!contentEl) contentEl = iframeDocument.querySelector('article') || iframeDocument.querySelector('[itemprop="articleBody"]') || iframeDocument.querySelector('.article-body') || iframeDocument.querySelector('.article') || iframeDocument.body;
        console.log('[BPC DEBUG] contentEl tag:', contentEl?.tagName, 'class:', contentEl?.className, 'len:', contentEl?.innerHTML?.length);

        const textLength = contentEl ? contentEl.textContent.trim().length : 0;
        const pendingAsync = iframeWindow.pendingAsyncRequests || 0;

        // Validation stricte : rejet catégorique si le paywall est encore actif ou si les seuils de qualité ne sont pas atteints
        let isSuccess = false;
        if (window.SitesRules) {
            isSuccess = window.SitesRules.checkBypassSuccess(siteRule, iframeDocument, textLength, pendingAsync);
        } else {
            const hasPaywall = !!iframeDocument.querySelector(paywallSelector);
            isSuccess = !hasPaywall && textLength > 800 && pendingAsync === 0;
        }

        if (!isSuccess) {
            iframe.remove();
            throw new Error('Paywall actif ou contenu insuffisant non débloqué');
        }

        // Nettoyage après validation réussie pour éviter de masquer des éléments paywalls lors du check
        if (siteRule?.removeSelector) {
            try {
                iframeDocument.querySelectorAll(siteRule.removeSelector).forEach(el => el.remove());
            } catch (cleanErr) {
                console.warn('[BPC] Failed to apply removeSelector:', cleanErr);
            }
        }

        // Résolution systématique de toutes les images (relatives et lazyload)
        resolveAllImages(contentEl || iframeDocument, articleOrigin);

        // Nettoyage systématique des éléments parasites (publicités, réseaux sociaux, liens Google, icônes)
        if (contentEl) {
            const universalClutterSelectors = [
                '.share-bar', '.social-bar', '[class*="share-bar"]', '[class*="social-bar"]',
                '[class*="SocialGroup"]', '[class*="SharingGroup"]', '[class*="share-container"]',
                '.r-container-share', '.r-btn--share', '.r-menu--share', '.r-btn--google',
                'a[href*="facebook.com/sharer"]', 'a[href*="twitter.com/intent"]', 'a[href*="linkedin.com/share"]',
                'a[href*="whatsapp://send"]', 'a[href*="api.whatsapp.com"]', 'a[href*="bsky.app/intent"]',
                'a[href*="news.google.com"]', '[class*="googlenews"]', '[class*="google-news"]', '[class*="google-favorite"]',
                'img[src*="google-news"]', 'img[src*="googlenews"]', 'svg[class*="googlenews"]',
                'header.Page-header', '.Header-navigation', '.Header-navigationSuperHeader', '.Header-search',
                '.p_menuburger', '.app_menu_article', '.NavigationItem', '.NavigationSuperHeader',
                'r-pub', 'r-sticky', '.r-pub--sticky', '.r-pub--inread', '[class*="r-pub"]', 'i-pub', 'template',
                'div.wrapperAd', 'div.ResponsiveAd', 'div[id^="div-gpt-ad-"]', 'div[class^="ad-slot-"]',
                'div[id^="pub_"]', 'aside.ad', 'div.ad-container', 'div.ad-wrapper',
                'div[class*="outbrain"]', 'div[class*="taboola"]', '.pane-inread-digiteka', 'aside',
                // Fil d'ariane et icônes orphelines
                '.Breadcrumbs', '[class*="Breadcrumbs"]', 'svg.Breadcrumbs-delimeter',
                '.Article-social', '.PagePopup_share', '.AuteurTeaser-socials', '.AuteurTeaser-socialLink',
                // Blocs "Sur le même thème", "À lire aussi", recommandations
                '.Readmore', '.read-more', '[class*="readmore"]', '[class*="read-more"]',
                'bsp-listcarousel', 'bsp-piano-container', '.OneColumnContainer', '.GridPanel',
                '.TagsList', '.Article-tags', '.logora_synthese', '[class*="meme-theme"]', '[class*="sur-le-meme"]',
                '[class*="lire-aussi"]', '[class*="a-lire"]', '[class*="recommand"]'
            ];
            universalClutterSelectors.forEach(sel => {
                try {
                    contentEl.querySelectorAll(sel).forEach(el => el.remove());
                } catch(_) {}
            });

            // Suppression systématique basée sur le texte des en-têtes parasites ("Sur le même thème", "À lire aussi", etc.)
            try {
                const headingCandidates = contentEl.querySelectorAll('.Block-title, .title, h2, h3, h4, h5, .Readmore-title, strong, span');
                headingCandidates.forEach(heading => {
                    const text = (heading.textContent || '').trim().toLowerCase();
                    if (
                        (text.startsWith('sur le m') && text.includes('th')) ||
                        text.startsWith('a lire aussi') ||
                        text.startsWith('à lire aussi') ||
                        text.startsWith('articles similaires') ||
                        (text.startsWith('dans la m') && text.includes('rubrique')) ||
                        text.startsWith('recommand')
                    ) {
                        const container = heading.closest('bsp-listcarousel, bsp-piano-container, .OneColumnContainer, .Block, .Readmore, aside, section, div');
                        if (container && container !== contentEl && !container.contains(contentEl)) {
                            container.remove();
                        } else {
                            heading.remove();
                        }
                    }
                });
            } catch(cleanErr) {
                console.warn('[BPC] Clutter text clean error:', cleanErr);
            }
        }

        const bpcPageTitle = iframeDocument.querySelector('meta[property="og:title"]')?.getAttribute('content')
            || iframeDocument.querySelector('meta[name="twitter:title"]')?.getAttribute('content')
            || iframeDocument.title || 'Article direct';
        const sourceName = siteConfig.name.split(' (')[0].split(' (+')[0];
        const existingH1 = contentEl ? contentEl.querySelector('h1') : null;
        const titleHeader = existingH1 ? '' : `<h1>${bpcPageTitle}</h1>`;
        const finalHtml = `<style>${window.PRINT_CSS}</style>${titleHeader}${contentEl ? contentEl.innerHTML : ''}`;

        iframe.remove();

        return {
            html: finalHtml,
            title: bpcPageTitle,
            source: sourceName,
            url: articleUrl,
            publishedDate: iframeDocument.querySelector('meta[property="article:published_time"]')?.getAttribute('content') || iframeDocument.querySelector('meta[name="publication_date"]')?.getAttribute('content') || '',
            author: iframeDocument.querySelector('meta[name="author"]')?.getAttribute('content') || iframeDocument.querySelector('meta[property="article:author"]')?.getAttribute('content') || '',
            publication: sourceName,
            serviceUsed: 'BPC'
        };
    }

    global.BpcService = BpcService;

})(window);
