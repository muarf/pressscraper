/**
 * publications.js — Résolution des mots-clés Europresse
 * ======================================================
 * Fournit les mots-clés de publication pour la recherche d'articles sur Europresse.
 * Les règles et mots-clés sont désormais centralisés dans sites-rules.js / sites-rules.json
 * via la propriété `europresseKeywords`.
 */
(function(global) {
    'use strict';

    function getKeywordsForUrl(url) {
        if (!url || !url.startsWith('http')) return null;
        try {
            const hostname = new URL(url).hostname.toLowerCase();
            const SitesRules = global.SitesRules || (typeof window !== 'undefined' ? window.SitesRules : null);
            if (SitesRules && typeof SitesRules.getRuleForDomain === 'function') {
                const rule = SitesRules.getRuleForDomain(hostname);
                if (rule && rule.europresseKeywords && Array.isArray(rule.europresseKeywords) && rule.europresseKeywords.length > 0) {
                    return rule.europresseKeywords;
                }
            }
        } catch (e) {
            console.warn('[PublicationMapping] getKeywordsForUrl error:', e);
        }
        return null;
    }

    global.PublicationMapping = {
        getKeywordsForUrl
    };
})(typeof window !== 'undefined' ? window : global);
