/**
 * sites-rules.js — Configuration dynamique et communautaire des règles d'extraction
 * ==================================================================================
 * Gère les sélecteurs de contenu et conditions de contournement pour chaque média.
 * 
 * Priorité de résolution :
 *   1. Surcharges locales de l'utilisateur (localStorage: 'ps_user_sites_rules')
 *   2. Règles distantes synchronisées depuis GitHub (localStorage: 'ps_remote_sites_rules')
 *   3. Règles par défaut embarquées dans l'application (DEFAULT_RULES)
 */
(function(global) {
    'use strict';

    const STORAGE_KEY_USER = 'ps_user_sites_rules';
    const STORAGE_KEY_REMOTE = 'ps_remote_sites_rules';
    const REMOTE_RULES_URL = 'https://raw.githubusercontent.com/muarf/pressscraper/master/www/js/config/sites-rules.json';

    const DEFAULT_PAYWALL_SELECTOR = 'div[id*="paywall"], section[class*="paywall"], div[class*="paywall"], #poool-widget, meta[name="premium"][content="true"], meta[itemprop="isAccessibleForFree"][content="False" i], meta[itemprop="isAccessibleForFree"][content="false" i], div.post-subscribe, div.post__content--faded, article.viewPartial, div#paywall-dynamic, div.previewContent';
    const DEFAULT_CONTENT_SELECTOR = 'article, [itemprop="articleBody"], .article-body, .article';

    const DEFAULT_RULES = {
    "version": 51,
    "description": "Configuration des règles d extraction et de contournement pour Presse Scraper",
    "sites": {
        "lemonde.fr": {
            "name": "Le Monde",
            "contentSelector": ".article__content",
            "paywallSelector": "section.lmd-paywall",
            "paragraphSelector": ".article__paragraph",
            "minParagraphs": 3,
            "europresseKeywords": [
                "monde"
            ]
        },
        "lefigaro.fr": {
            "name": "Le Figaro",
            "contentSelector": "div[data-component=\"fig-content-body\"]",
            "paywallSelector": "div#fig-premium-paywall",
            "paragraphSelector": ".fig-paragraph",
            "minParagraphs": 3,
            "europresseKeywords": [
                "figaro"
            ]
        },
        "leparisien.fr": {
            "name": "Le Parisien",
            "contentSelector": "section#left",
            "paywallSelector": "div.paywall",
            "minTextLength": 800,
            "europresseKeywords": [
                "parisien"
            ]
        },
        "liberation.fr": {
            "name": "Libération",
            "contentSelector": "article[data-datawall-status], article, .article-body, .article__content",
            "paywallSelector": "div#poool-widget, div.post-subscribe",
            "europresseKeywords": [
                "liberation",
                "libération"
            ]
        },
        "lexpress.fr": {
            "name": "L'Express",
            "contentSelector": "article.article__item__free, article, [itemprop='articleBody'], div.article-body",
            "paywallSelector": "div#container-subscribe, .paywall-container, .piano-bottom-bar-container",
            "removeSelector": "div[class^='block_pub'], div[class^='bottom-bar'], div.teads__block, div.ban-bottom, div[class^='placeholder--ban-atf'], .piano-bottom-bar-container, #container-subscribe, .paywall-container, div.topad",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1200,
            "europresseKeywords": [
                "express",
                "l'express"
            ]
        },
        "latribune.fr": {
            "name": "La Tribune",
            "extractLdJson": true,
            "contentSelector": "#js-article-content, div.article-body, article, main",
            "paywallSelector": "#poool-widget, div#poool-widget, div.paywall-container",
            "removeSelector": "#poool-widget, div#poool-widget, div.paywall-container, [class*='AdContainer'], [class*='ad-banner'], div[class*='bg-premium'], [class*='layout-article__andAlso']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1000
        },
        "nouvelobs.com": {
            "name": "Le Nouvel Obs",
            "extractLdJson": true,
            "contentSelector": "section.article-page__body, div.content, article, main",
            "paywallSelector": ".paywall2025, .paywall-body, [class*='paywall2025']",
            "removeSelector": ".paywall2025, .paywall-body, [class*='badge--content-premium'], .flash-offer, .article__share, .advertising, .sidecol, .cmp-disclaimer, .node__media-video, .js-read-in-app-btn, .floating-deeplink",
            "paragraphSelector": "p.node__paragraphe",
            "minParagraphs": 4,
            "minTextLength": 1200,
            "europresseKeywords": [
                "nouvel observateur",
                "nouvel obs",
                "obs"
            ]
        },
        "lepoint.fr": {
            "name": "Le Point",
            "extractLdJson": true,
            "contentSelector": "div.b-article-body, article.b-right-rail__content, .article-content, .article-body, article",
            "paywallSelector": "#poool-widget:not(:empty), .poool-widget:not(:empty), [id^='poool-']:not(:empty), [class^='poool-']:not(:empty)",
            "removeSelector": "#poool-widget, #paywall-sticky, .comments_info-paywall, [class*='advertising'], [class*='ad-banner'], .share-box, .btn-read-app, .art-social, .art-keywords, .art-author-bottom, div[class*='lp-ad']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1000,
            "europresseKeywords": [
                "point"
            ]
        },
        "marianne.net": {
            "name": "Marianne",
            "contentSelector": ".article-body",
            "europresseKeywords": [
                "marianne"
            ]
        },
        "mediapart.fr": {
            "name": "Mediapart",
            "contentSelector": ".content-article"
        },
        "la-croix.com": {
            "name": "La Croix",
            "contentSelector": ".article-body",
            "europresseKeywords": [
                "croix"
            ]
        },
        "lesoir.be": {
            "name": "Le Soir",
            "contentSelector": ".r-content, article.r-article",
            "europresseKeywords": [
                "soir"
            ]
        },
        "lamontagne.fr": {
            "name": "La Montagne (Centre France)",
            "aliases": [
                "lepopulaire.fr",
                "larep.fr",
                "le-pays.fr",
                "leberry.fr",
                "lechorepublicain.fr",
                "lejdc.fr",
                "lyonne.fr",
                "leveil.fr"
            ],
            "contentSelector": "div#content section > div.flex-col"
        },
        "letemps.ch": {
            "name": "Le Temps",
            "contentSelector": "div#article-body-wrapper",
            "europresseKeywords": [
                "temps"
            ]
        },
        "courrierinternational.com": {
            "name": "Courrier International",
            "contentSelector": "div.article-text",
            "europresseKeywords": [
                "courrier"
            ]
        },
        "lesechos.fr": {
            "name": "Les Échos",
            "contentSelector": "div.post-paywall, article, .post-content, div[class*='article-body']",
            "paywallSelector": "div#paywall, div#registerWall, div[class*='paywall']:not(.post-paywall), div[class*='Paywall'], div[class*='registerWall']",
            "removeSelector": "div#paywall, div#registerWall, aside, [class*='recommendation'], [class*='most-read'], [class*='Sticky'], div[class*='paywall']:not(.post-paywall), div[class*='Paywall'], div[class*='registerWall'], [class*='ad-banner'], [class*='advertising']",
            "paragraphSelector": "p",
            "minParagraphs": 4,
            "minTextLength": 1200,
            "europresseKeywords": [
                "echos",
                "les echos",
                "les échos"
            ],
            "aliases": [
                "historia.fr"
            ]
        },
        "challenges.fr": {
            "name": "Challenges",
            "contentSelector": "div.views-article__content, div.views-article__text, div.views-article__page-content, article",
            "removeSelector": "header, nav, .menu-button, [class*='header'], [class*='topbar'], .views-article__sticky-wrapper, .views-article__buttons--desktop, .views-article__buttons--mobile, .views-article-sidebar, .poool-widget, .paywall-article, [class*='ad-placeholder'], [class*='placeholder'], [class*='logora'], div#poool-widget, a[href*='google.com'], [class*='feed-item-carousel']",
            "paragraphSelector": "p",
            "minParagraphs": 4,
            "minTextLength": 1200
        },
        "alternatives-economiques.fr": {
            "name": "Alternatives Économiques",
            "contentSelector": "article.ae-article, article, .article__content, div[class*='article-body']",
            "paywallSelector": "#poool-widget, div[id*='poool']",
            "removeSelector": "aside.ae-article__aside, footer.ae-article__footer, div.article-header__rubriques, div.article-header__buttons, div.dialog-graphique-wrapper, .share-btn, .share-popin, #poool-widget, div[id*='poool']",
            "minParagraphs": 3,
            "minTextLength": 1200
        },
        "charliehebdo.fr": {
            "name": "Charlie Hebdo",
            "contentSelector": "article[id^='post-'], article, div#principal",
            "paywallSelector": "#paywall, .ch-paywall-container, .qiota_hidden",
            "removeSelector": "#paywall, .ch-paywall-container, .qiota_hidden, .share-btn, button[class*='share'], aside, [class*='single_social'], section[data-a_lire_aussi_article], [class*='photoZoom'], .js-swiper-slide, input[name='favorite_post'], label[for^='fav_'], [id^='icon_'], .sr-only",
            "paragraphSelector": "p",
            "minParagraphs": 4,
            "minTextLength": 3000
        },
        "sciencesetavenir.fr": {
            "name": "Sciences et Avenir",
            "contentSelector": "section.content, article, div.corps",
            "paywallSelector": "#poool-widget, .paying, .paywall-article",
            "removeSelector": "p.breadcrumb, div.article-share, #poool-widget, .paying, .m-audio__bar, .article-reactions, .article-tags, [class*='placeholder'], aside, .content-right, div#comments, .commentaires, .article-read-trigger",
            "paragraphSelector": "p",
            "minParagraphs": 4,
            "minTextLength": 1200
        },
        "atlantico.fr": {
            "name": "Atlantico",
            "customUA": "googlebot",
            "contentSelector": "div[class*='print:w-full'], main, div.paywalled-content",
            "paywallSelector": "div.tonos-offer, div.tonos-native-soft-paywall, [class*='tonos']",
            "removeSelector": "[class*='print:hidden'], nav.article-breadcrumb, .ad-slot-outer, .footer-ad, div.footer-ad, .tonos-offer, [class*='tonos']",
            "minParagraphs": 4,
            "minTextLength": 1200
        },
        "lejdd.fr": {
            "name": "Le Journal du Dimanche",
            "unhideSelector": ".premium, .premium-rte",
            "contentSelector": "#js-article-content, main > article, section.content-rte, div[class*='article-body']",
            "removeSelector": "ul.block-share, .block-share, div.readtoo, div#poool-widget, #poool-widget, div#dead-poool, div#taboola, [class*='ads-core-placer'], [class*='lmn-'], article.reco-article-light, article.reco-article, .reco-article-light, .reco-article",
            "paywallSelector": "div#poool-widget, #poool-widget, div[id*='poool']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1200
        },
        "parismatch.com": {
            "name": "Paris Match",
            "unhideSelector": ".premium, .premium-rte, .cnt[data-poool-mode=\"hide\"]",
            "contentSelector": "section.content-rte, main > article, div[class*='article-body'], article",
            "removeSelector": "ul.block-share, .block-share, div.readtoo, div#poool-widget, #poool-widget, div#dead-poool, div#taboola, [class*='ads-core-placer'], [class*='lmn-'], article.reco-article-light, article.reco-article, .reco-article-light, .reco-article, div.BeOpWidget",
            "paywallSelector": "div#poool-widget, #poool-widget, div[id*='poool']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1000,
            "aliases": [
                "public.fr"
            ]
        },
        "sudouest.fr": {
            "name": "Sud Ouest",
            "aliases": [
                "charentelibre.fr",
                "larepubliquedespyrenees.fr"
            ],
            "unhideSelector": ".visible-premium, div.article-body-wrapper",
            "contentSelector": "div.article-content, div.full-content, div.visible-premium, .article-body-wrapper, div.article-body, article",
            "paywallSelector": ".visible-not-premium:not(:empty), #poool-widget:not(:empty)",
            "removeSelector": ".audio-player-body, .audio-player-placeholder, .related-topics, .visible-not-premium, .footer-premium, div.pub, div.ph-easy-subscription, .article-footer, .related-article-premium, div.related-article, .share-box, ul.article-keywords, .article-tags, [class*='related-tags'], [class*='subjects']",
            "customScript": "(function(){ var pwn = document.querySelectorAll(\".visible-not-premium\"); pwn.forEach(function(el){ el.remove(); }); var vp = document.querySelectorAll(\"div.visible-premium\"); vp.forEach(function(el){ el.classList.remove(\"visible-premium\"); }); var fp = document.querySelectorAll(\".footer-premium, div.pub, div.ph-easy-subscription\"); fp.forEach(function(el){ el.remove(); }); })();",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "capital.fr": {
            "name": "Capital",
            "unhideSelector": "#articleWall-paid, .articleWall-paid",
            "contentSelector": "article.article-content, article, div.article-content",
            "removeSelector": "#articleWall-wrapper, .articleWall-wrapper, [class*='articleWallGeneric'], .shareButtons, .ad, [class*='containerAds'], [class*='ads-core-placer'], .linkCard, .article-userActions, #article-googleServices",
            "paywallSelector": "#articleWall-wrapper, .articleWall-wrapper, div[class*='articleWallGeneric']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1200
        },
        "causeur.fr": {
            "name": "Causeur",
            "contentSelector": ".td-post-content, div.td-post-content, article",
            "removeSelector": "[class*='essb_'], .td-module-meta-sharing, [class*='td_block_related_posts'], .td-end-post, #dialog_qiota, [id*='qiota'], .qiota, iframe",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1200
        },
        "le1hebdo.fr": {
            "name": "Le 1 Hebdo",
            "contentSelector": "div.article-container, article, main#main",
            "removeSelector": ".article-top, .article-settings, .latest-newspaper-posts, #all-newspaper, #newspaper-summary, .bloc-partage, .article-time svg, .qiota-wrapper, .qiota-container, [id*='qiota'], .qiota_onboard",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 800
        },
        "60millions-mag.com": {
            "name": "60 Millions de consommateurs",
            "contentSelector": "article.article-news__col-left, article, div[class*='article-news']",
            "paywallSelector": "#poool-widget, div[id*='poool']",
            "removeSelector": "nav.breadcrumb, .article-header__actions, .share-article__wrapper, .accessibility-modal, .article-related, .highlight-box, #poool-widget, div[id*='poool']",
            "minParagraphs": 3,
            "minTextLength": 1000
        },
        "actu.fr": {
            "name": "Actu.fr",
            "contentSelector": "article, .col-1__inner, .ac-article-content",
            "paywallSelector": "#poool-widget:not(:empty), .poool-widget:not(:empty)",
            "removeSelector": "dl.ac-article-tag, .no-print, .ac-article-actions, .ac-article-to-read, [class*='ac-banner-ad'], .inread, [id*='Inread'], #saooti-player, #poool-widget, #poool-before-chapo, .col-2",
            "minParagraphs": 2,
            "minTextLength": 800
        },
        "ladepeche.fr": {
            "name": "Groupe La Dépêche",
            "aliases": [
                "midilibre.fr",
                "lindependant.fr",
                "centrepresseaveyron.fr",
                "petitbleu.fr",
                "nrpyrenees.fr",
                "rugbyrama.fr",
                "journaldemillau.fr"
            ],
            "contentSelector": "div.article-full__body-content, div.article-full__section-1, article.article-full, article",
            "paywallSelector": "div.paywall:not(:empty), div#paywall:not(:empty), .paywall__inner:not(:empty)",
            "removeSelector": "div.paywall, div#paywall, .paywall__inner, .paywall--autoroute-digital-plus, .article-full-nl-promo, div.ad, [class*='ad--'], [class*='ad-banner'], .article-full__section-2, .article-full__section-1--footer, .article-full__childs-container, .article-full__author-container, .article-full__tags, .article-full__share, .article-actions, .no-print, aside, [class*='banner'], .social-share, .reactions, .full-content-social",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1000,
            "europresseKeywords": [
                "depeche",
                "dépêche",
                "la depeche"
            ],
            "aliasKeywords": {
                "midilibre.fr": [
                    "midi libre"
                ],
                "lindependant.fr": [
                    "independant",
                    "indépendant"
                ],
                "rugbyrama.fr": [
                    "rugbyrama"
                ],
                "journaldemillau.fr": [
                    "journal de millau"
                ]
            }
        },
        "leprogres.fr": {
            "name": "Groupe EBRA",
            "aliases": [
                "dna.fr",
                "lalsace.fr",
                "estrepublicain.fr",
                "republicain-lorrain.fr",
                "vosgesmatin.fr",
                "bienpublic.com",
                "lejsl.com",
                "ledauphine.com"
            ],
            "contentSelector": "article:not(.viewPartial), .retrievedBodyContent, .content_element",
            "paywallSelector": "article.viewPartial, div#paywall-dynamic, div#poool-widget, div.previewContent, div.paying",
            "removeSelector": "div#paywall-dynamic, div#poool-widget, div.paying, noscript, #below_article_pubSponso_footer_comments, [id*='pub-outbrain'], .wrapperPub, .sharingBlockContainer, .GFWK_tagsList, .fullDetailActions, .zoneAside, .colStickyWrapperFlex, .GRDC_linkTags, .GRDC_newsletters, aside, .no-print, .flagPaid",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 800,
            "customScript": "(async function() { try { var html = document.documentElement.outerHTML; var m = html.match(/['\"]dimension38['\"]\\s*:\\s*['\"]([^'\"]+)['\"]/); if (!m || !m[1]) return; var key = m[1]; var url = \"{{articleOrigin}}/services/grdc/detail?key=\" + key; var res = await window.fetch(url, { headers: { \"Referer\": \"{{articleUrl}}\" } }); if (!res || !res.ok) return; var json = await res.json(); if (!json || !json.html) return; var article = document.querySelector(\"article.viewPartial, article\"); if (article) { article.classList.remove(\"viewPartial\", \"locked\"); article.classList.add(\"done\"); var preview = document.querySelector(\".previewContent, .non-paywall2\"); if (preview) preview.remove(); var pw = document.querySelectorAll(\"#paywall-dynamic, #poool-widget, .paying, .flagPaid\"); pw.forEach(function(el) { el.remove(); }); if (!article.querySelector(\".retrievedBodyContent\")) { var bodyDiv = document.createElement(\"div\"); bodyDiv.className = \"retrievedBodyContent\"; bodyDiv.innerHTML = json.html; var target = article.querySelector(\".infos\") || article.querySelector(\".chapo\") || article; if (target && target !== article) { target.after(bodyDiv); } else { article.appendChild(bodyDiv); } } } } catch(e) { console.error(\"[EBRA OVERRIDE] Error:\", e); } })();",
            "europresseKeywords": [
                "progres",
                "progrès",
                "le progres",
                "le progrès"
            ],
            "aliasKeywords": {
                "dna.fr": [
                    "dna",
                    "dernières nouvelles d'alsace",
                    "dernieres nouvelles d'alsace"
                ],
                "lalsace.fr": [
                    "l'alsace",
                    "alsace"
                ],
                "estrepublicain.fr": [
                    "est republicain",
                    "est républicain",
                    "l'est republicain"
                ],
                "republicain-lorrain.fr": [
                    "republicain lorrain",
                    "républicain lorrain",
                    "le republicain lorrain"
                ],
                "vosgesmatin.fr": [
                    "vosges matin"
                ],
                "bienpublic.com": [
                    "bien public",
                    "le bien public"
                ],
                "lejsl.com": [
                    "journal de saone et loire",
                    "jsl",
                    "saone et loire"
                ],
                "ledauphine.com": [
                    "dauphine",
                    "dauphiné",
                    "dauphine libere",
                    "dauphiné libéré"
                ]
            }
        },
        "elle.fr": {
            "name": "Elle Magazine",
            "europresseKeywords": [
                "elle",
                "elle magazine"
            ],
            "extractLdJson": true,
            "contentSelector": "article.article, article, .article-body, .js-article",
            "removeSelector": ".share-bar, [class*='share-bar'], .read-in-app, [class*='read-in-app'], [class*='AdMobile'], [class*='ad-'], [class*='bookmark'], .article__widget, .newsletter-box, .tags, aside, .no-print, div[id*='poool']",
            "paywallSelector": "div#poool-widget-content:not(:empty), #poool-widget:not(:empty), div[id*='poool']:not(:empty), div[class*='paywall']:not(:empty)",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 800
        },
        "lalibre.be": {
            "name": "Groupe IPM (La Libre Belgique)",
            "aliases": [
                "dhnet.be",
                "moustique.be",
                "lavenir.net"
            ],
            "europresseKeywords": [
                "libre belgique",
                "la libre belgique",
                "libre"
            ],
            "aliasKeywords": {
                "dhnet.be": [
                    "derniere heure",
                    "dernière heure",
                    "dh"
                ],
                "moustique.be": [
                    "moustique"
                ],
                "lavenir.net": [
                    "l'avenir",
                    "avenir"
                ]
            },
            "unhideSelector": ".is-hidden, .ap-StoryPiano-contentElement",
            "contentSelector": "div.ap-Story-content, article.ap-Story, .article-body, article",
            "paywallSelector": "div.ux-PaywallPianoFallback:not(:empty)",
            "removeSelector": ".ux-PaywallPianoFallback, .ap-AdContainer, [class*='AdContainer'], .ap-GoogleLinks, .ap-StoryNavigation, .ap-Author-share, aside, .no-print",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1000
        },
        "telerama.fr": {
            "name": "Télérama",
            "contentSelector": "article.article__page-content, article, div.article__content",
            "paywallSelector": "section.paywall, div.paywall",
            "paragraphSelector": "article.article__page-content p, article p",
            "minParagraphs": 3,
            "minTextLength": 1000
        },
        "franc-tireur.fr": {
            "name": "Franc-Tireur",
            "extractLdJson": true,
            "contentSelector": "article.layout-grid__main, article.js-article, article.article",
            "removeSelector": ".share-bar, .social-bar, [class*='share-bar'], [class*='social-bar'], article.promoted-article, .promoted-article, div#poool-widget-content, #poool-widget, div[id*='poool']",
            "paywallSelector": "div#poool-widget-content, #poool-widget, div[id*='poool']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 1000
        },
        "letelegramme.fr": {
            "name": "Le Télégramme",
            "contentSelector": "section[data-layout-zone-type='web-elt_layout_content'], div.tlg-col-md-8, div.tlg-article__body, article.tlg-article, div.article-body",
            "paywallSelector": "div.tlg-wall, div.tlg-paywall, div#poool-widget",
            "unhideSelector": "div.tlg-paywalled",
            "removeSelector": "div.tlg-wall, div.tlg-paywall, div#poool-widget, div[id^='pub_'], .tlg-subscription-cta-drawer, #engage-popin, .tlg-sticky-bottom, div.tlg-ad-container, .tlg-newsletter, .flourish-embed, div.tlg-col-md-4",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 600,
            "europresseKeywords": [
                "telegramme"
            ]
        },
        "valeursactuelles.com": {
            "name": "Valeurs Actuelles",
            "contentSelector": "div.post__content, div.article-content, article",
            "paywallSelector": "div.va-paywall",
            "removeSelector": "div.va-paywall, div.subscription-banner, div[class*='paywall']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 600,
            "europresseKeywords": [
                "valeurs actuelles"
            ]
        },
        "lequipe.fr": {
            "name": "L'Équipe",
            "contentSelector": "div.article__body, div.Article__body, article",
            "paywallSelector": "div.Article__paywall, div.article__paywall",
            "removeSelector": "div.Article__paywall, div.article__paywall, .AmPlaceholder, .DfpAm, [class*='AmPlaceholder'], [class*='DfpAm'], .ColeaderWidget, [class*='--relance'], .Article__widget--relance, .Article__paragraph--linkParagraph, .Image__description:empty",
            "unhideSelector": "div.Article__paragraph--limited",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 600,
            "europresseKeywords": [
                "equipe"
            ]
        },
        "lerevenu.com": {
            "name": "Le Revenu",
            "contentSelector": "article, div.article-font-md, div.ck-content, div.article-content",
            "paywallSelector": "div.paywall, div[class*='paywall']",
            "removeSelector": "div.wrapperAd, div.paywall, aside, footer, [aria-label='Partager par mail'], button[data-cy='save-article-button'], [aria-label='Confort de lecture']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "revenu"
            ]
        },
        "science-et-vie.com": {
            "name": "Science & Vie",
            "contentSelector": "div.article-content, section.article__body, div.qiota_reserve",
            "paywallSelector": "div[data-hbdbrk], div.paywall, amp-script.i-amphtml-layout-size-defined",
            "removeSelector": "div[data-hbdbrk]",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 600,
            "europresseKeywords": [
                "science et vie",
                "sciences et vie"
            ]
        },
        "journaldunet.com": {
            "name": "Journal du Net",
            "contentSelector": "div.entry_reg_wall, article.article, div.article-body",
            "paywallSelector": "div.reg_wall, div.paywall",
            "removeSelector": "div.reg_wall, p#firstP, div#inlineRegistrationWrapper",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 600,
            "europresseKeywords": [
                "journal du net",
                "journaldunet"
            ]
        },
        "lavoixdunord.fr": {
            "name": "La Voix du Nord",
            "contentSelector": "article.r-article, div.r-content, div.qiota_reserve",
            "paywallSelector": "r-panel.r-panel--paywall, r-panel.r-paywall--header",
            "removeSelector": "r-panel.r-panel--paywall, r-panel.r-paywall--header, r-mini-panel.r-mini-panel--froomle, div.r-paywall, r-pub, [class*='r-pub'], r-container.r-container-share, a.r-btn--google, r-btn--share, .pane-inread-digiteka, aside.r-pub--sticky",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 500,
            "aliases": [
                "aisnenouvelle.fr",
                "courrier-picard.fr",
                "lardennais.fr",
                "lemessager.fr",
                "lest-eclair.fr",
                "liberation-champagne.fr",
                "lunion.fr",
                "nordlittoral.fr",
                "paris-normandie.fr",
                "sudinfo.be",
                "lesoir.be"
            ],
            "europresseKeywords": [
                "voix du nord"
            ]
        },
        "lopinion.fr": {
            "name": "L'Opinion",
            "contentSelector": "div.Page-body.Article, div.Article-content, div.Article-body, div.mainBody",
            "paywallSelector": "div.paywall-premium, div.Article-abonne",
            "removeSelector": "header, .Page-header, .Header, .Header-navigation, .Header-navigationSuperHeader, .Header-search, .SocialGroup, .Article-social, .PagePopup_share, .AuteurTeaser-socials, .AuteurTeaser-socialLink, div[class^='ad-'], div.ResponsiveAd, div.Article-abonne, .p_menuburger, .app_menu_article, .Tools-icon, .Header-logo, aside, footer, bsp-listcarousel, bsp-piano-container, .OneColumnContainer, .Readmore, .read-more, .GridPanel, .Article-tags, .TagsList, .logora_synthese, [class*='sur-le-meme'], [class*='meme-theme'], [class*='lire-aussi']",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 500,
            "europresseKeywords": [
                "opinion"
            ]
        },
        "lecanardenchaine.fr": {
            "name": "Le Canard enchaîné",
            "customUA": "googlebot",
            "contentSelector": "div.article__core, div.editorial, article.article",
            "paywallSelector": "div.p3-element.p3-row.contour, div.p3-row-content, h2.p3-block-title, div[class*='p3-']",
            "removeSelector": "div.p3-element.p3-row.contour, .share-bar, .social-bar, aside, footer, .subscription-block, div.share, div[class*='share'], .icon, svg",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "canard enchaine"
            ]
        },
        "revue21.fr": {
            "name": "Revue XXI",
            "contentSelector": "div.single-post-content, div.content-wrapper, article, div.entry-content, div.article__content, div.post-content",
            "paywallSelector": "div#qiota_reserve, div[id*='qiota'], div.paywall",
            "removeSelector": "div#qiota_reserve, div[id*='qiota'], div.paywall, aside, footer, .popup, .single-footer-contributeurs, .single-footer-next, .single-footer-portfolio, .single-offrir-share, .single-gift-notice",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "revue xxi",
                "xxi"
            ]
        },
        "lenouveleconomiste.fr": {
            "name": "Le Nouvel Économiste",
            "customUA": "googlebot",
            "contentSelector": "article, div.article-content, div.entry-content, div.post-content",
            "paywallSelector": "div.paywall-card, div.paywall-content, div.paywall, div[class*='paywall']",
            "removeSelector": "aside, footer, div.paywall-card, div.share-box, [class*='share']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "nouvel economiste"
            ]
        },
        "lecourrierdesstrateges.fr": {
            "name": "Le Courrier des Stratèges",
            "contentSelector": "main.post-main, div.post-body.prose, article.post, div.content-inner, div.gh-content",
            "paywallSelector": "div.jpw-truncate-btn, div.paywall, div[class*='paywall']",
            "removeSelector": "aside, footer, [class*='share'], div.sharedaddy, div.jpw-truncate-btn, .post-card, article.post-card, section.post-feed, section.related-posts, .kg-cta-card, .kg-cta-content, div[class*='cta'], .gh-signup, .cds-banner",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "courrier des strateges"
            ]
        },
        "disclose.ngo": {
            "name": "Disclose",
            "contentSelector": "article, div.article, div.wrap_content, div.post",
            "removeSelector": "aside, footer, [class*='share'], .newsletter-box",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500
        },
        "blast-info.fr": {
            "name": "Blast",
            "contentSelector": "article, div.content-min-height, main, div.article-body",
            "removeSelector": "aside, footer, [class*='share'], .donation-banner",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500
        },
        "basta.media": {
            "name": "Basta!",
            "contentSelector": "div.c-content, div.c-resume-content, article, div.article-body",
            "removeSelector": "aside, footer, [class*='share'], .o-content-logo, .c-content-footer-authors, .c-cartouche-social, .c-cartouche-actions, [class*='cartouche-social']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500
        },
        "streetpress.com": {
            "name": "StreetPress",
            "contentSelector": "div.article-container, div.articleWithMedia, article",
            "removeSelector": "aside, footer, [class*='share']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500
        },
        "mediacites.fr": {
            "name": "Médiacités",
            "contentSelector": "div.post__content, div.tdw-content, article",
            "paywallSelector": "div.paywall, div[class*='paywall']",
            "removeSelector": "aside, footer, [class*='share']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "mediacites"
            ]
        },
        "marsactu.fr": {
            "name": "Marsactu",
            "contentSelector": "div.td-ss-main-content, article.post, article",
            "paywallSelector": "div.paywall, div#poool-widget",
            "removeSelector": "aside, footer, [class*='share'], div#poool-widget",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "marsactu"
            ]
        },
        "usinenouvelle.com": {
            "name": "L'Usine Nouvelle",
            "contentSelector": "article.b-article-body, article, div.article-body, div.article-content, div.content",
            "paywallSelector": "div#poool-widget:not(:empty), div.paywall:not(:empty)",
            "removeSelector": "div#poool-widget, div.paywall, aside, footer, [class*='share']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "aliases": [
                "usine-digitale.fr"
            ],
            "europresseKeywords": [
                "usine nouvelle"
            ]
        },
        "pourlascience.fr": {
            "name": "Pour la Science",
            "contentSelector": "div.wrap.article, div.article.basic, div#article, article",
            "paywallSelector": "div#qiota_reserve:not(:empty), div.qiota_reserve:not(:empty)",
            "removeSelector": "aside, footer, .block.same-subject, div#dialog_qiota_auth, #dialog_qiota_auth, div.qiota_reserve, [class*='social'], ul.social, [href*='facebook'], [href*='twitter'], [href*='linkedin'], div[class*='google']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "aliases": [
                "cerveauetpsycho.fr"
            ],
            "europresseKeywords": [
                "pour la science",
                "sciences et avenir"
            ]
        },
        "humanite.fr": {
            "name": "L'Humanité",
            "contentSelector": "article, div.article-body, div.article-content",
            "paywallSelector": "div.paywall, div#poool-widget, div[class*='paywall']",
            "removeSelector": "aside, footer, [class*='share'], div#poool-widget, div.paywall",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "humanite"
            ]
        },
        "monde-diplomatique.fr": {
            "name": "Le Monde diplomatique",
            "contentSelector": "div.contenu-principal, article, div.texte, div.article-body",
            "paywallSelector": "div.paywall, div[class*='paywall']",
            "removeSelector": "aside, footer, [class*='share']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "monde diplomatique"
            ]
        },
        "lesjours.fr": {
            "name": "Les Jours",
            "contentSelector": "div.episode-article, div.episode-body, article, div.post-content",
            "paywallSelector": "meta[itemprop='isAccessibleForFree'][content='False' i], meta[itemprop='isAccessibleForFree'][content='false'], div.paywall, div.locked-episode, [data-content-name*='Paywall'], div.episode-show-ending, a[href*='/abonnement/']",
            "removeSelector": "aside, footer, [class*='share'], .epbp-list",
            "paragraphSelector": "p",
            "minParagraphs": 4,
            "minTextLength": 1000,
            "europresseKeywords": [
                "les jours",
                "lesjours"
            ]
        },
        "lalettre.fr": {
            "name": "La Lettre",
            "aliases": [
                "intelligenceonline.fr",
                "africaintelligence.fr",
                "glitz.paris"
            ],
            "contentSelector": "article, div.article-body, div.article__content",
            "paywallSelector": "div.paywall, div.article-locked, div[class*='paywall']",
            "removeSelector": "aside, footer, [class*='share']",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "la lettre",
                "lalettre"
            ]
        },
        "politis.fr": {
            "name": "Politis",
            "contentSelector": "main#main, div.the_content, div.content-area, article",
            "paywallSelector": "div.paywall, div#poool-widget, div[class*='paywall']",
            "removeSelector": "header, aside, footer, nav, [class*='share'], .partage_sociaux, .bloc_left, .bloc_right, .section_plus_articles, .section_don_politis, .gt_dossier, .gt_sujet, .gt_newsletter, div#poool-widget, div.paywall",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "europresseKeywords": [
                "politis"
            ]
        },
        "nicematin.com": {
            "name": "Nice-Matin",
            "aliases": [
                "varmatin.com",
                "monacomatin.mc"
            ],
            "unhideSelector": "div.paywall-abo, div.article-blocks-deferred",
            "contentSelector": "div.paywall-abo, div.article-blocks-deferred, div#nvm-content article, article",
            "paywallSelector": "div.qiota:not(:empty), div.modal:not(:empty)",
            "removeSelector": ".ad-slot-container, .ads-placeholder-banner, .article-ads-sticky, #article-related-root, #nm-cookies-wall, .tag-premium, div.qiota, .modal, aside, div[id*='banniere'], .ads-placeholder-column",
            "customScript": "(function(){ var q = document.querySelectorAll(\".qiota, div[id*=\"qiota\"], #nm-cookies-wall\"); q.forEach(function(el){ el.remove(); }); var pwa = document.querySelectorAll(\".paywall-abo\"); pwa.forEach(function(el){ el.style.display = \"block\"; el.style.visibility = \"visible\"; el.classList.remove(\"paywall-abo\", \"qiota_reserve\"); }); })();",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 800,
            "canonicalDomain": "www.nicematin.com"
        },
        "macg.co": {
            "name": "MacGeneration",
            "aliases": [
                "igen.fr",
                "watchgeneration.fr"
            ],
            "contentSelector": "div.news-body, article",
            "removeSelector": "section.border-club, div.border-club, div[class*='club'], .ad, aside",
            "paywallSelector": "section.border-club, div.border-club",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "autohebdo.fr": {
            "name": "AutoHebdo",
            "contentSelector": "div.editor, div.article-content, article",
            "removeSelector": "div.box-info.yellow, div.ad, aside",
            "paywallSelector": "div.box-info.yellow",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "autoplus.fr": {
            "name": "Auto Plus",
            "contentSelector": "div.article-content, article",
            "removeSelector": "div.placeholder-pub_dfp, div[id*='poool'], div.ad, aside",
            "paywallSelector": "div[id*='poool'], .paywall",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "connaissancedesarts.com": {
            "name": "Connaissance des Arts",
            "contentSelector": "article, main, div.article-content",
            "removeSelector": "div[class*='banniere'], div[id*='poool'], div.qiota, aside, .ad",
            "paywallSelector": "div[id*='poool'], div.qiota, .paywall",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "legrandcontinent.eu": {
            "name": "Le Grand Continent",
            "unhideSelector": "body.paywall, body.pw, body.softwall",
            "contentSelector": "article, div.post-content, div.entry-content, main",
            "removeSelector": "div#fix-pw, div.disposableBanner, aside, .ad",
            "paywallSelector": "div#fix-pw, body.paywall",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500,
            "customScript": "(function() { document.body.classList.remove('paywall', 'pw', 'softwall'); var b = document.querySelectorAll('#fix-pw, .disposableBanner'); b.forEach(function(el) { el.remove(); }); })();"
        },
        "aoc.media": {
            "name": "AOC Media",
            "contentSelector": "div.premium-article, article, main",
            "removeSelector": "section.article-payant, div#poool-widget, #poool-widget, aside, .ad",
            "paywallSelector": "section.article-payant, div#poool-widget",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400,
            "customScript": "(function() { var p = document.querySelectorAll('section.article-payant, #poool-widget'); p.forEach(function(el) { el.remove(); }); var a = document.querySelector('div.premium-article'); if (a) a.style.display = 'block'; })();"
        },
        "philomag.com": {
            "name": "Philosophie Magazine",
            "contentSelector": "main, div.paywall-content, article",
            "removeSelector": "div.qiota, div.ad, aside",
            "paywallSelector": "div.paywall-content.locked, div.qiota",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "philonomist.com": {
            "name": "Philonomist",
            "contentSelector": "div.main-body, article, main",
            "removeSelector": "div.content-bandeau, div#poool-widget, aside, .ad",
            "paywallSelector": "div.content-bandeau, div#poool-widget",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "esprit.presse.fr": {
            "name": "Revue Esprit",
            "contentSelector": "article, main, div.article-content",
            "removeSelector": "div#poool-widget, div.poool, aside, .ad",
            "paywallSelector": "div#poool-widget, div.poool",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "revueconflits.com": {
            "name": "Revue Conflits",
            "contentSelector": "div.et_pb_post_content, article, div.entry-content",
            "removeSelector": "div#poool-widget, div.poool, aside, .ad",
            "paywallSelector": "div#poool-widget, div.poool",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "reforme.net": {
            "name": "Réforme",
            "contentSelector": "div.elementor-widget-theme-post-content, main, article",
            "removeSelector": "div.free-access-banner, aside, .ad",
            "paywallSelector": "div.free-access-banner",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "loeildelaphotographie.com": {
            "name": "L'Œil de la Photographie",
            "unhideSelector": ".paywall",
            "contentSelector": "article, main, div.post-content, div.article-content",
            "removeSelector": ".membership-promo-container, .login_form_litle, .premium-pic-box, aside, .ad",
            "paywallSelector": ".membership-promo-container",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 300,
            "customScript": "(function() { var pw = document.querySelector('.paywall'); if (pw) pw.classList.remove('paywall'); var imgs = document.querySelectorAll('img[style*=\"blur\"]'); imgs.forEach(function(img) { img.removeAttribute('style'); }); var b = document.querySelectorAll('.membership-promo-container, .login_form_litle, .premium-pic-box'); b.forEach(function(el) { el.remove(); }); })();"
        },
        "pourleco.com": {
            "name": "Pour l'Éco",
            "contentSelector": "div[class*='article-'], article, main",
            "removeSelector": "div[data-pleco-poool^='paywall'], div[data-pleco-transition='fade'], aside, .ad",
            "paywallSelector": "div[data-pleco-poool^='paywall']",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400,
            "customScript": "(function() { var pw = document.querySelectorAll('div[data-pleco-poool^=\"paywall\"], div[data-pleco-transition=\"fade\"]'); pw.forEach(function(el) { el.remove(); }); var art = document.querySelector('div[class*=\"article-\"][style]'); if (art) art.removeAttribute('style'); })();"
        },
        "lequotidiendumedecin.fr": {
            "name": "Le Quotidien du Médecin",
            "aliases": [
                "lequotidiendupharmacien.fr"
            ],
            "contentSelector": "div.field--name-body, article, main",
            "removeSelector": "div#poool-widget, div.poool, aside, .ad",
            "paywallSelector": "div#poool-widget, div.poool",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "lemagit.fr": {
            "name": "LeMagIT",
            "unhideSelector": "div.paywall",
            "contentSelector": "section#content-body, article, main",
            "removeSelector": "p#firstP, div#inlineRegistrationWrapper, aside, .ad",
            "paywallSelector": "div#inlineRegistrationWrapper, div.paywall",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400,
            "customScript": "(function() { var pw = document.querySelector('div.paywall'); if (pw) pw.classList.remove('paywall'); var b = document.querySelectorAll('p#firstP, div#inlineRegistrationWrapper'); b.forEach(function(el) { el.remove(); }); })();"
        },
        "lamanchelibre.fr": {
            "name": "La Manche Libre",
            "contentSelector": "div.article_txt, article, main",
            "removeSelector": "div#paywall_ctn, div.class_pub, div#tbl-next-up, div#marketing, aside, .ad",
            "paywallSelector": "div#paywall_ctn",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "cosmopolitan.fr": {
            "name": "Cosmopolitan",
            "contentSelector": "article, div.article-content, main",
            "removeSelector": "div.qiota, aside, .ad",
            "paywallSelector": "div.qiota",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "ouest-france.fr": {
            "name": "Ouest-France",
            "contentSelector": "div.contenu, article.article, div.article-corps, article",
            "removeSelector": "div.mur, div#pub_megabanner, div.pub, div.feed-taboola, div[id^='pub_pave_article'], aside, .ad",
            "paywallSelector": "div.mur",
            "paragraphSelector": "p",
            "minParagraphs": 3,
            "minTextLength": 500
        },
        "lecho.be": {
            "name": "L'Écho",
            "aliases": [
                "investisseur.lecho.be"
            ],
            "contentSelector": "div[class*='_articleBodyCenter'], article, main",
            "removeSelector": "div[class*='_paywallContainer'], aside, .ad",
            "paywallSelector": "div[class*='_paywallContainer']",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        },
        "arcinfo.ch": {
            "name": "ArcInfo (ESH Médias)",
            "aliases": [
                "lacote.ch",
                "lenordvaudois.ch",
                "lenouvelliste.ch"
            ],
            "contentSelector": "article, main, div.article-content",
            "removeSelector": "section#paywall-articles, div.component-paywall, aside, .ad",
            "paywallSelector": "section#paywall-articles, div.component-paywall",
            "paragraphSelector": "p",
            "minParagraphs": 2,
            "minTextLength": 400
        }
    }
};

    function safeJsonParse(val, fallback) {
        if (!val) return fallback;
        try { return JSON.parse(val); } catch (e) { return fallback; }
    }

    function getUserRules() {
        return safeJsonParse(localStorage.getItem(STORAGE_KEY_USER), {});
    }

    function getRemoteRules() {
        const cached = safeJsonParse(localStorage.getItem(STORAGE_KEY_REMOTE), null);
        if (cached && (!cached.version || cached.version < DEFAULT_RULES.version)) {
            try { localStorage.removeItem(STORAGE_KEY_REMOTE); } catch(_) {}
            return null;
        }
        return cached;
    }

    /**
     * Retourne la liste fusionnée de toutes les règles (défaut < distant < utilisateur)
     */
    function getAllRules() {
        const remote = getRemoteRules();
        const merged = {};
        for (const [k, v] of Object.entries(DEFAULT_RULES.sites || {})) {
            merged[k] = { ...v };
        }
        if (remote && remote.sites) {
            for (const [k, v] of Object.entries(remote.sites)) {
                merged[k] = { ...(merged[k] || {}), ...v };
            }
        }
        const userSites = getUserRules();
        for (const [k, v] of Object.entries(userSites)) {
            merged[k] = { ...(merged[k] || {}), ...v };
        }
        return merged;
    }

    /**
     * Recherche la règle appropriée pour un nom de domaine donné (ex: 'www.lemonde.fr' -> 'lemonde.fr')
     */
    function getRuleForDomain(hostname) {
        if (!hostname) return null;
        const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
        const all = getAllRules();

        // 1. Correspondance directe ou suffixe de domaine
        for (const [domainKey, rule] of Object.entries(all)) {
            if (cleanHost === domainKey || cleanHost.endsWith('.' + domainKey)) {
                return { domain: domainKey, ...rule };
            }
            // Vérification des alias (ex: lamontagne.fr regroupe lepopulaire, larep...)
            if (rule.aliases && Array.isArray(rule.aliases)) {
                for (const alias of rule.aliases) {
                    if (cleanHost === alias || cleanHost.endsWith('.' + alias)) {
                        const kw = (rule.aliasKeywords && rule.aliasKeywords[alias]) || rule.europresseKeywords;
                        return { domain: domainKey, alias, ...rule, europresseKeywords: kw };
                    }
                }
            }
        }

        return null;
    }

    /**
     * Évalue si le contournement/l'extraction est terminée avec succès pour un document donné
     */
    function checkBypassSuccess(rule, iframeDoc, textLength, pendingAsync) {
        if (!iframeDoc) return false;
        if ((pendingAsync || 0) > 0) return false;

        const effectivePaywallSelector = rule?.paywallSelector || DEFAULT_PAYWALL_SELECTOR;
        const hasPaywall = iframeDoc.querySelector(effectivePaywallSelector);
        const paywallGone = !hasPaywall;

        // Condition par nombre de paragraphes et longueur minimale
        if (rule?.paragraphSelector && rule?.minParagraphs) {
            const effectiveContentSelector = rule?.contentSelector || DEFAULT_CONTENT_SELECTOR;
            const contentEl = iframeDoc.querySelector(effectiveContentSelector) || iframeDoc.body;
            const paragraphs = contentEl.querySelectorAll(rule.paragraphSelector).length;
            if (paragraphs < rule.minParagraphs) return false;
            if (rule.minTextLength && textLength < rule.minTextLength) return false;
            return paywallGone;
        }

        // Condition par longueur minimale de texte
        if (rule?.minTextLength) {
            return textLength >= rule.minTextLength && paywallGone;
        }

        // Condition générique par défaut
        return paywallGone && textLength > 600;
    }

    /**
     * Enregistre ou met à jour une règle personnalisée locale
     */
    function setUserRule(domain, ruleObj) {
        if (!domain) return false;
        const cleanDomain = domain.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
        const userRules = getUserRules();
        userRules[cleanDomain] = {
            name: ruleObj.name || cleanDomain,
            contentSelector: ruleObj.contentSelector || DEFAULT_CONTENT_SELECTOR,
            paywallSelector: ruleObj.paywallSelector || '',
            minParagraphs: ruleObj.minParagraphs || undefined,
            minTextLength: ruleObj.minTextLength || undefined,
            updatedAt: Date.now()
        };
        localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(userRules));
        return true;
    }

    /**
     * Supprime une règle personnalisée locale
     */
    function removeUserRule(domain) {
        const cleanDomain = domain.toLowerCase().trim();
        const userRules = getUserRules();
        if (userRules[cleanDomain]) {
            delete userRules[cleanDomain];
            localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(userRules));
            return true;
        }
        return false;
    }

    /**
     * Synchronise les règles depuis GitHub Raw en arrière-plan
     */
    async function syncFromRemote() {
        try {
            console.log('[SitesRules] Vérification des règles distantes...');
            const res = await fetch(REMOTE_RULES_URL, { cache: 'no-cache' });
            if (!res.ok) {
                console.warn('[SitesRules] Échec récupération règles distantes (HTTP ' + res.status + ')');
                return false;
            }
            const data = await res.json();
            if (data && data.sites && typeof data.sites === 'object') {
                let currentVersion = DEFAULT_RULES.version || 0;
                try {
                    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY_REMOTE) || 'null');
                    if (stored && stored.version && stored.version > currentVersion) {
                        currentVersion = stored.version;
                    }
                } catch(_) {}

                const remoteVersion = data.version || 0;
                if (remoteVersion > currentVersion) {
                    localStorage.setItem(STORAGE_KEY_REMOTE, JSON.stringify(data));
                    console.log('[SitesRules] Règles distantes mises à jour :', Object.keys(data.sites).length, 'sites (v' + remoteVersion + ').');
                    return true;
                } else if (remoteVersion < (DEFAULT_RULES.version || 0)) {
                    console.log('[SitesRules] Règles distantes (v' + remoteVersion + ') inférieures aux règles embarquées (v' + DEFAULT_RULES.version + '), conservation des règles embarquées.');
                    try { localStorage.removeItem(STORAGE_KEY_REMOTE); } catch(_) {}
                } else {
                    console.log('[SitesRules] Règles déjà à jour (v' + currentVersion + ').');
                }
            }
        } catch (e) {
            console.warn('[SitesRules] Erreur de synchronisation distante :', e.message);
        }
        return false;
    }

    global.SitesRules = {
        getRuleForDomain,
        getAllRules,
        getUserRules,
        setUserRule,
        removeUserRule,
        checkBypassSuccess,
        syncFromRemote,
        DEFAULT_CONTENT_SELECTOR,
        DEFAULT_PAYWALL_SELECTOR,
        DEFAULT_RULES
    };

})(window);
