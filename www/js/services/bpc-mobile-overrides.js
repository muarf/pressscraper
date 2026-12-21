/**
 * BPC Mobile Overrides (Adapter)
 * ==============================
 * Ce service fait le pont entre le moteur BPC et la configuration centralisée
 * dans sites-rules.js / sites-rules.json.
 *
 * TOUS les scripts spécifiques et mots-clés sont désormais définis directement
 * dans la configuration des sites (propriété `customScript`).
 */
(function(global) {
    'use strict';

    global.BpcMobileOverrides = {
        /**
         * Retourne le script IIFE à injecter dans l'iframe BPC pour une URL donnée,
         * en consultant la règle du site dans SitesRules (`customScript`).
         * @param {string} articleUrl  URL complète de l'article
         * @returns {string|null}
         */
        getOverrideScript: function(articleUrl) {
            try {
                if (!articleUrl) return null;
                var parsed = new URL(articleUrl);
                var hostname = parsed.hostname.toLowerCase();
                var SitesRules = global.SitesRules || (typeof window !== 'undefined' ? window.SitesRules : null);
                var siteRule = SitesRules ? SitesRules.getRuleForDomain(hostname) : null;
                if (!siteRule || !siteRule.customScript) return null;

                if (typeof siteRule.customScript === 'function') {
                    return siteRule.customScript(articleUrl, parsed.pathname, parsed.origin);
                } else if (typeof siteRule.customScript === 'string') {
                    return siteRule.customScript
                        .replace(/\{\{articleUrl\}\}/g, articleUrl)
                        .replace(/\{\{articlePath\}\}/g, parsed.pathname)
                        .replace(/\{\{articleOrigin\}\}/g, parsed.origin);
                }
                return null;
            } catch(e) {
                console.error('[BpcMobileOverrides] getOverrideScript error:', e);
                return null;
            }
        },

        /**
         * Retourne le User-Agent personnalisé configuré dans la règle du site.
         * @param {string} articleUrl
         * @param {Object} siteConfig
         * @param {string} defaultUA
         * @returns {string}
         */
        getCustomUA: function(articleUrl, siteConfig, defaultUA) {
            try {
                var hostname = new URL(articleUrl).hostname.toLowerCase();
                var SitesRules = global.SitesRules || (typeof window !== 'undefined' ? window.SitesRules : null);
                var siteRule = SitesRules ? SitesRules.getRuleForDomain(hostname) : null;
                var uaType = siteRule?.customUA || siteConfig?.customUA || siteConfig?.useragent;
                if (uaType === 'googlebot') {
                    return 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
                } else if (uaType === 'bingbot') {
                    return 'Mozilla/5.0 (compatible; Bingbot/2.0; +http://www.bing.com/bingbot.htm)';
                } else if (uaType === 'facebookbot') {
                    return 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_voiced.html)';
                } else if (uaType && typeof uaType === 'string' && uaType.startsWith('Mozilla')) {
                    return uaType;
                } else if (siteConfig?.useragent_custom) {
                    return siteConfig.useragent_custom;
                }
            } catch(e) {}
            return defaultUA;
        }
    };

})(typeof window !== 'undefined' ? window : global);
