// ==UserScript==
// @name         WebCatalog Enhancer
// @namespace    https://github.com/uyuni-saline/webcatalog-enhancer
// @version      2.22.1
// @description  增强Comike及COMITIA Web Catalog的社团信息整理、复制与导出功能
// @author       Saline
// @homepageURL  https://github.com/uyuni-saline/webcatalog-enhancer
// @supportURL   https://github.com/uyuni-saline/webcatalog-enhancer/issues
// @updateURL    https://raw.githubusercontent.com/uyuni-saline/webcatalog-enhancer/main/webcatalog-enhancer.user.js
// @downloadURL  https://raw.githubusercontent.com/uyuni-saline/webcatalog-enhancer/main/webcatalog-enhancer.user.js
// @match        https://classic-webcatalog.circle.ms/User/Favorites*
// @match        https://classic-webcatalog.circle.ms/Circle/*
// @match        https://classic-webcatalog-free.circle.ms/Circle/*
// @match        https://classic-webcatalog.circle.ms/Print*
// @match        https://comitia-webcatalog.net/list*
// @exclude      https://classic-webcatalog.circle.ms/Circle/List*
// @exclude      https://classic-webcatalog-free.circle.ms/Circle/List*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const SELECTORS = {
        favoriteCell: 'td.infotable-left[colspan="3"]',
        memoEditButton: 'a.c-btn.c-btn--blue',
        favoriteMemo: 'span[data-bind*="favMemo"]',
        item: 'div.item'
    };

    const FAVORITE_STORE_BUTTONS = {
        melonbooks: {
            label: 'Melonbooks',
            iconUrl: 'https://docs.circle.ms/parts/comikewebcatalog/onlinebookstore/melonbooks/icon.png'
        },
        booth: {
            label: 'BOOTH',
            iconUrl: 'https://docs.circle.ms/parts/comikewebcatalog/onlinebookstore/booth/icon.png'
        }
    };

    const PRINT_DETAIL_BUTTONS = {
        pixiv: {
            label: 'Pixiv',
            iconUrl: 'https://classic-webcatalog.circle.ms/common/images/common/img_icon_pixiv_on.png'
        },
        x: {
            label: 'X(Twitter)',
            iconUrl: 'https://classic-webcatalog.circle.ms/common/images/common/img_icon_twitter_on.png'
        },
        website: {
            label: '主页',
            iconUrl: 'https://classic-webcatalog.circle.ms/common/images/common/img_icon_myhome_on.png'
        },
        melonbooks: FAVORITE_STORE_BUTTONS.melonbooks,
        booth: FAVORITE_STORE_BUTTONS.booth
    };

    const PRINT_DETAIL_LINK_KEYS = ['pixiv', 'x', 'website', 'melonbooks', 'booth'];

    const ILLEGAL_FILENAME_CHARACTERS = {
        '\\': '＼',
        '/': '／',
        ':': '：',
        '*': '＊',
        '?': '？',
        '"': '＂',
        '<': '＜',
        '>': '＞',
        '|': '｜'
    };

    const WINDOWS_RESERVED_NAMES = new Set([
        'CON', 'PRN', 'AUX', 'NUL',
        ...Array.from({ length: 9 }, (_value, index) => `COM${index + 1}`),
        ...Array.from({ length: 9 }, (_value, index) => `LPT${index + 1}`)
    ]);

    const circleDetailRequests = new Map();

    const SHOW_HALL_NUMBER = false;

    // 每一天分别保存映射，避免不同日期的摊位配置互相影响。
    const HALL_MAPPINGS = {
        day1: {
            東: [
                { hall: '1', letters: 'イウエオカキクケコサシス', ranges: { ア: [1, 39] } },
                { hall: '2', letters: 'セソタチツテトナニヌネノハ', ranges: { ア: [40, 56] } },
                { hall: '3', letters: 'ヒフヘホマミムメモヤユヨ', ranges: { ア: [57, 95] } },
                { hall: '7', letters: 'ABCDEFGHIJKLMNOPQRSTUVW' }
            ],
            西: [
                { hall: '1', letters: 'つてとなにぬねのはひふへほまみむめ' },
                { hall: '2', letters: 'あいうえおかきくけこさしすせそたち' }
            ],
            南: [
                { hall: '1', letters: 'klmnopqrst', ranges: { a: [33, 54] } },
                { hall: '2', letters: 'bcdefghij', ranges: { a: [1, 32] } }
            ]
        },
        day2: {
            東: [
                { hall: '1', letters: 'イウエオカキクケコサシス', ranges: { ア: [1, 39] } },
                { hall: '2', letters: 'セソタチツテトナニヌネノハ', ranges: { ア: [40, 56] } },
                { hall: '3', letters: 'ヒフヘホマミムメモヤユヨ', ranges: { ア: [57, 95] } },
                { hall: '7', letters: 'ABCDEFGHIJKLMPQRSTUVW' }
            ],
            西: [
                { hall: '1', letters: 'つてとなにぬねのはひふへほまみむめ' },
                { hall: '2', letters: 'あいうえおかきくけこさしすせそたち' }
            ],
            南: [
                { hall: '1', letters: 'klmnopqrst', ranges: { a: [33, 54] } },
                { hall: '2', letters: 'bcdefghij', ranges: { a: [1, 32] } }
            ]
        }
    };

    function copyToClipboard(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
        }

        return new Promise((resolve, reject) => {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();

            try {
                if (!document.execCommand('copy')) {
                    throw new Error('document.execCommand("copy") returned false');
                }
                resolve();
            } catch (error) {
                reject(error);
            } finally {
                textarea.remove();
            }
        });
    }

    function createCopyPanel(text, options = {}) {
        const { boxed = true, showFeedback = true } = options;
        const panel = document.createElement('div');
        panel.className = 'wc-enhancer-copy-panel';
        panel.style.backgroundColor = boxed ? 'white' : 'transparent';
        panel.style.padding = boxed ? '10px' : '0';
        panel.style.border = boxed ? '1px solid black' : 'none';
        panel.style.margin = boxed ? '10px 0' : '0';
        panel.style.cursor = 'pointer';
        panel.title = '点击复制';
        panel.textContent = text;

        panel.addEventListener('click', () => {
            copyToClipboard(text)
                .then(() => {
                    if (!showFeedback) return;
                    panel.textContent = `${text} 已复制`;
                    window.setTimeout(() => {
                        panel.textContent = text;
                    }, 1500);
                })
                .catch(error => {
                    console.error('无法复制内容：', error);
                });
        });

        return panel;
    }

    function ensureFavoriteCopyButtons(circleLink, details = {}) {
        const parent = circleLink?.parentElement;
        if (!parent) return null;

        let container = parent.querySelector('.js-wc-enhancer-favorite-copy-buttons');
        if (!container) {
            container = document.createElement('span');
            container.className = 'js-wc-enhancer-favorite-copy-buttons';
            circleLink.insertAdjacentElement('afterend', container);
        }

        const buttonDefinitions = [
            { key: 'placementText', label: '摊位' },
            { key: 'circleName', label: '社团' },
            { key: 'authorName', label: '作者' }
        ];

        buttonDefinitions.forEach(({ key, label }) => {
            const buttonClass = `js-wc-enhancer-copy-${key}`;
            let button = container.querySelector(`button.${buttonClass}`);
            if (!button) {
                button = document.createElement('button');
                button.type = 'button';
                button.className = buttonClass;
                button._wcEnhancerLabel = label;
                Object.assign(button.style, {
                    marginLeft: key === 'placementText' ? '6px' : '4px',
                    padding: '1px 6px',
                    fontSize: '12px',
                    lineHeight: '1.4',
                    cursor: 'pointer',
                    verticalAlign: 'middle'
                });

                button.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();

                    const text = button._wcEnhancerCopyValue || '';
                    if (!text) return;

                    copyToClipboard(text)
                        .then(() => {
                            button.textContent = '已复制';
                            if (button._wcEnhancerResetTimer) {
                                window.clearTimeout(button._wcEnhancerResetTimer);
                            }
                            button._wcEnhancerResetTimer = window.setTimeout(() => {
                                button.textContent = button._wcEnhancerLabel;
                                button._wcEnhancerResetTimer = null;
                            }, 1500);
                        })
                        .catch(error => {
                            console.error(`无法复制${label}信息：`, error);
                        });
                });
                container.appendChild(button);
            }

            const value = details[key] || '';
            button._wcEnhancerCopyValue = value;
            if (!button._wcEnhancerResetTimer) button.textContent = label;
            button.title = value ? `复制${label}：${value}` : `暂无${label}信息`;
            button.setAttribute('aria-label', button.title);
            button.disabled = !value;
            button.style.cursor = value ? 'pointer' : 'default';
        });

        return container;
    }

    function normalizeXUrl(url) {
        try {
            const parsed = new URL(url, location.href);
            if (parsed.hostname === 'twitter.com' || parsed.hostname === 'www.twitter.com') {
                parsed.hostname = 'x.com';
            }
            return parsed.hostname === 'x.com' || parsed.hostname === 'www.x.com'
                ? parsed.href
                : '';
        } catch (_error) {
            return '';
        }
    }

    function extractXUrlFromText(text) {
        const match = text.match(/https:\/\/(?:www\.)?(?:x|twitter)\.com\/[^\s]+/i);
        return match ? normalizeXUrl(match[0]) : '';
    }

    function resolveFavoriteXUrl(memoText, detailXUrl) {
        return extractXUrlFromText(memoText) || normalizeXUrl(detailXUrl);
    }

    function findCircleMemoText(root = document) {
        return root.querySelector(
            '.m-favorite-control [data-bind*="text: favMemo"]'
        )?.textContent.trim() || '';
    }

    function safeFilenameBase(value, maxLength = 180) {
        const normalized = Array.from(String(value || ''), character => {
            const codePoint = character.codePointAt(0);
            if (codePoint >= 0xFF21 && codePoint <= 0xFF3A) {
                return String.fromCodePoint(codePoint - 0xFEE0);
            }
            if (codePoint >= 0xFF41 && codePoint <= 0xFF5A) {
                return String.fromCodePoint(codePoint - 0xFEE0);
            }
            return character;
        }).join('');
        let cleaned = Array.from(normalized, character => {
            if (character.codePointAt(0) < 32) return '';
            return ILLEGAL_FILENAME_CHARACTERS[character] || character;
        }).join('');

        cleaned = cleaned.replace(/\s+/gu, ' ').replace(/^[ .]+|[ .]+$/gu, '');
        if (!cleaned) cleaned = '未命名';
        if (WINDOWS_RESERVED_NAMES.has(cleaned.toUpperCase())) cleaned = `_${cleaned}`;
        return Array.from(cleaned).slice(0, maxLength).join('').replace(/[ .]+$/gu, '');
    }

    function buildCircleAuthor(circleName, authorName) {
        const original = `[${circleName} (${authorName})]`;
        const cleaned = safeFilenameBase(original);
        return {
            original,
            cleaned,
            changed: original !== cleaned
        };
    }

    function normalizePixivUrl(url) {
        try {
            const parsed = new URL(url, location.href);
            return parsed.protocol === 'https:' &&
                (parsed.hostname === 'pixiv.net' || parsed.hostname === 'www.pixiv.net')
                ? parsed.href
                : '';
        } catch (_error) {
            return '';
        }
    }

    function normalizeWebsiteUrl(url, baseUrl = location.href) {
        if (!url || !String(url).trim()) return '';
        try {
            const parsed = new URL(url, baseUrl);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:'
                ? parsed.href
                : '';
        } catch (_error) {
            return '';
        }
    }

    function extractLinkedIcon(root, srcFragment, baseUrl, fallbackLabel) {
        const icon = root.querySelector(`img[src*="${srcFragment}"]`);
        const link = icon?.closest('a');
        const url = normalizeWebsiteUrl(link?.getAttribute('href') || '', baseUrl);
        const iconUrl = normalizeWebsiteUrl(icon?.getAttribute('src') || '', baseUrl);

        if (!url || !iconUrl) return null;
        return {
            url,
            iconUrl,
            alt: icon.getAttribute('alt') || fallbackLabel,
            title: icon.getAttribute('title') || fallbackLabel
        };
    }

    function overrideIconLink(icon, url, activateTwitterIcon = false) {
        if (!icon || !url) return;

        const activateIcon = targetIcon => {
            targetIcon.style.cursor = 'pointer';
            if (!activateTwitterIcon) return;

            const src = targetIcon.getAttribute('src') || '';
            if (src.includes('img_icon_twitter_off.png')) {
                targetIcon.setAttribute(
                    'src',
                    src.replace('img_icon_twitter_off.png', 'img_icon_twitter_on.png')
                );
            }
        };

        const existingLink = icon.parentElement?.matches('a.js-wc-enhancer-icon-link')
            ? icon.parentElement
            : null;
        if (existingLink) {
            existingLink.href = url;
            activateIcon(icon);
            return;
        }

        // 克隆并替换原链接，移除网站原有的Knockout点击监听。
        const linkedIcon = icon.cloneNode(true);
        linkedIcon.removeAttribute('data-bind');
        activateIcon(linkedIcon);

        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'js-wc-enhancer-icon-link';

        const originalLink = icon.parentElement?.matches('a') ? icon.parentElement : null;
        if (originalLink) {
            originalLink.replaceWith(link);
        } else {
            icon.replaceWith(link);
        }
        link.appendChild(linkedIcon);
    }

    function extractCircleLinks(detailDocument, circleUrl) {
        const xIcon = detailDocument.querySelector(
            'img[alt="X(Twitter)"][src*="img_icon_twitter_"]'
        );
        const pixivIcon = detailDocument.querySelector(
            'img[alt="pixiv"][src*="img_icon_pixiv_on.png"]'
        );
        const websiteIcon = detailDocument.querySelector(
            'img[src*="img_icon_myhome_on.png"]'
        );
        const melonbooks = extractLinkedIcon(
            detailDocument,
            'onlinebookstore/melonbooks/icon.png',
            circleUrl,
            'Melonbooks'
        );
        const booth = extractLinkedIcon(
            detailDocument,
            'onlinebookstore/booth/icon.png',
            circleUrl,
            'BOOTH'
        );

        return {
            x: normalizeXUrl(
                xIcon?.closest('a')?.getAttribute('href') || ''
            ) || extractXUrlFromText(findCircleMemoText(detailDocument)),
            pixiv: normalizePixivUrl(
                pixivIcon?.closest('a')?.getAttribute('href') || ''
            ),
            website: normalizeWebsiteUrl(
                websiteIcon?.closest('a')?.getAttribute('href') || '',
                circleUrl
            ),
            melonbooks,
            booth
        };
    }

    function fetchCircleDetails(circleUrl) {
        if (circleDetailRequests.has(circleUrl)) {
            return circleDetailRequests.get(circleUrl);
        }

        const request = fetch(circleUrl, { credentials: 'same-origin' })
            .then(response => {
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                return response.text();
            })
            .then(html => {
                const detailDocument = new DOMParser().parseFromString(html, 'text/html');
                const circleInfo = extractCircleInfo(detailDocument);
                return {
                    ...extractCircleLinks(detailDocument, circleUrl),
                    circleText: circleInfo.hasPlacement ? circleInfo.spaceInfo : '',
                    placementText: circleInfo.hasPlacement ? circleInfo.text : '',
                    circleName: safeFilenameBase(circleInfo.circleName),
                    authorName: safeFilenameBase(circleInfo.authorName)
                };
            })
            .catch(error => {
                circleDetailRequests.delete(circleUrl);
                throw error;
            });

        circleDetailRequests.set(circleUrl, request);
        return request;
    }

    function removeFavoriteIconButton(icon) {
        if (!icon) return;
        const item = icon.closest('li');
        if (item) {
            item.remove();
        } else {
            icon.remove();
        }
    }

    function ensureFavoriteStoreLink(supportRow, insertionPoint, storeKey, store) {
        const itemClass = `js-wc-enhancer-store-${storeKey}`;
        const buttonInfo = FAVORITE_STORE_BUTTONS[storeKey];
        let item = supportRow?.querySelector(`li.${itemClass}`) || null;

        if (!buttonInfo || !insertionPoint) return insertionPoint;

        if (!item) {
            item = document.createElement('li');
            item.className = itemClass;

            const link = document.createElement('a');
            link.className = 'js-wc-enhancer-icon-link js-wc-enhancer-store-link';
            link.target = '_blank';
            link.rel = 'noopener noreferrer';

            const icon = document.createElement('img');
            link.appendChild(icon);
            item.appendChild(link);
            insertionPoint.insertAdjacentElement('afterend', item);
        }

        const link = item.querySelector('a');
        const icon = item.querySelector('img');
        const hasLink = Boolean(store?.url);

        icon.src = store?.iconUrl || buttonInfo.iconUrl;
        icon.alt = store?.alt || buttonInfo.label;
        icon.title = store?.title || buttonInfo.label;
        icon.style.filter = hasLink ? '' : 'grayscale(100%)';
        icon.style.opacity = hasLink ? '' : '0.45';
        icon.style.cursor = hasLink ? 'pointer' : 'default';
        link.style.cursor = hasLink ? 'pointer' : 'default';

        if (hasLink) {
            link.href = store.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.removeAttribute('aria-disabled');
            link.removeAttribute('tabindex');
        } else {
            link.removeAttribute('href');
            link.removeAttribute('target');
            link.removeAttribute('rel');
            link.setAttribute('aria-disabled', 'true');
            link.tabIndex = -1;
        }
        return item;
    }

    function customizeFavoriteSupportButtons(icons, details) {
        removeFavoriteIconButton(icons.niconico);
        removeFavoriteIconButton(icons.clipstudio);

        let insertionPoint = icons.website?.closest('li') || null;
        insertionPoint = ensureFavoriteStoreLink(
            icons.supportRow,
            insertionPoint,
            'melonbooks',
            details.melonbooks
        );
        ensureFavoriteStoreLink(
            icons.supportRow,
            insertionPoint,
            'booth',
            details.booth
        );
    }

    function initFavoritesPage() {
        let updateScheduled = false;

        function findCircleLink(cell) {
            let row = cell.closest('tr')?.previousElementSibling;

            while (row && !row.matches('tr.webcatalog-circle-list-detail')) {
                row = row.previousElementSibling;
            }

            return row?.querySelector(
                'td.infotable-circlename a[href*="/Circle/"]'
            ) || null;
        }

        function findFavoriteSupportIcons(cell) {
            const supportRow = cell.closest('tr')?.nextElementSibling;
            return {
                supportRow,
                x: supportRow?.querySelector('img.support-list-twitter') || null,
                pixiv: supportRow?.querySelector('img.support-list-pixiv') || null,
                website: supportRow?.querySelector('img.support-list-myhome') || null,
                niconico: supportRow?.querySelector('img.support-list-niconico') || null,
                clipstudio: supportRow?.querySelector('img.support-list-clipstudio') || null
            };
        }

        function applyFavoriteDetails(cell, details) {
            const icons = findFavoriteSupportIcons(cell);
            customizeFavoriteSupportButtons(icons, details);
            overrideIconLink(icons.x, details.x, true);
            overrideIconLink(icons.pixiv, details.pixiv);
            overrideIconLink(icons.website, details.website);

            const circleLink = findCircleLink(cell);
            if (circleLink) {
                if (details.circleText &&
                    circleLink.textContent.trim() !== details.circleText) {
                    circleLink.textContent = details.circleText;
                }
                ensureFavoriteCopyButtons(circleLink, details);
            }
        }

        async function resolveFavoriteDetails(cell) {
            const memo = cell.querySelector(SELECTORS.favoriteMemo);
            const circleUrl = findCircleLink(cell)?.href || '';
            let detailInfo = {
                x: '',
                pixiv: '',
                website: '',
                melonbooks: null,
                booth: null,
                circleText: '',
                placementText: '',
                circleName: '',
                authorName: ''
            };

            try {
                if (circleUrl) detailInfo = await fetchCircleDetails(circleUrl);
            } catch (error) {
                console.error(`无法读取社团详情页：${circleUrl}`, error);
            }

            const resolvedDetails = {
                ...detailInfo,
                x: resolveFavoriteXUrl(memo?.textContent || '', detailInfo.x)
            };
            cell._wcEnhancerDetailInfo = detailInfo;
            cell._wcEnhancerDetails = resolvedDetails;
            applyFavoriteDetails(cell, resolvedDetails);
            cell.dataset.wcEnhancerLinksState = 'done';
        }

        function applyFavoriteLinks() {
            document.querySelectorAll(SELECTORS.favoriteCell).forEach(cell => {
                const memoEditButton = cell.querySelector(SELECTORS.memoEditButton);
                const memo = cell.querySelector(SELECTORS.favoriteMemo);
                if (!memoEditButton || !memo) return;

                if (cell.dataset.wcEnhancerLinksState === 'loading') return;
                if (cell.dataset.wcEnhancerLinksState === 'done') {
                    const detailInfo = cell._wcEnhancerDetailInfo || cell._wcEnhancerDetails || {
                        x: '',
                        pixiv: '',
                        website: '',
                        melonbooks: null,
                        booth: null,
                        circleText: '',
                        placementText: '',
                        circleName: '',
                        authorName: ''
                    };
                    const resolvedDetails = {
                        ...detailInfo,
                        x: resolveFavoriteXUrl(memo.textContent, detailInfo.x)
                    };
                    cell._wcEnhancerDetails = resolvedDetails;
                    applyFavoriteDetails(cell, resolvedDetails);
                    return;
                }

                cell.dataset.wcEnhancerLinksState = 'loading';
                customizeFavoriteSupportButtons(findFavoriteSupportIcons(cell), {
                    melonbooks: null,
                    booth: null
                });
                ensureFavoriteCopyButtons(findCircleLink(cell));
                resolveFavoriteDetails(cell);
            });
        }

        function scheduleUpdate() {
            if (updateScheduled) return;
            updateScheduled = true;
            window.requestAnimationFrame(() => {
                updateScheduled = false;
                applyFavoriteLinks();
            });
        }

        applyFavoriteLinks();
        new MutationObserver(scheduleUpdate).observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true
        });
    }

    function findTableValue(label, root = document) {
        for (const th of root.querySelectorAll('th')) {
            if (th.textContent.includes(label)) {
                return th.nextElementSibling?.textContent.trim() || '';
            }
        }
        return '';
    }

    function parseSpaceName(spaceName) {
        const parts = spaceName.split('曜日 ');
        if (parts.length < 2) {
            return { day: '', space: spaceName.trim() };
        }
        return {
            day: parts[0].trim(),
            space: parts.slice(1).join('曜日 ').trim()
        };
    }

    function getEventDayKey(day) {
        const normalizedDay = String(day || '').normalize('NFKC').trim();
        if (normalizedDay === '土' || normalizedDay === '1日目') return 'day1';
        if (normalizedDay === '日' || normalizedDay === '2日目') return 'day2';
        return '';
    }

    function findHall(day, region, blockLetter, boothNumber) {
        const dayKey = getEventDayKey(day);
        const rules = HALL_MAPPINGS[dayKey]?.[region];
        if (!rules) return '';

        const normalizedLetter = String(blockLetter || '').normalize('NFKC');
        const number = Number(boothNumber);

        for (const rule of rules) {
            if (rule.letters.includes(normalizedLetter)) return rule.hall;

            const range = rule.ranges?.[normalizedLetter];
            if (range && Number.isFinite(number) && number >= range[0] && number <= range[1]) {
                return rule.hall;
            }
        }
        return '';
    }

    function addHallToSpace(day, space) {
        const originalSpace = String(space || '').trim();
        if (!originalSpace) return '';
        if (!SHOW_HALL_NUMBER) {
            return originalSpace.replace(/^((?:[土日]|[12１２]日目)?[東西南])[1237１２３７?？](?=\s*[^\d０-９\s])/u, '$1');
        }

        const normalizedSpace = originalSpace.normalize('NFKC');
        if (/^[東西南](?:[1237]|\?)/u.test(normalizedSpace)) return originalSpace;

        // 数字后面的a/b是桌位侧标，不纳入场馆判断。
        const match = normalizedSpace.match(/^([東西南])\s*([^\d\s]+)\s*(\d+)/u);
        const hall = match ? findHall(day, match[1], match[2], match[3]) : '';
        return originalSpace.replace(/^([東西南])/u, `$1${hall || '?'}`);
    }

    function formatPlacement(spaceName) {
        const { day, space } = parseSpaceName(spaceName);
        const spaceWithHall = addHallToSpace(day, space);
        return {
            day,
            space,
            spaceWithHall,
            text: `${day}${spaceWithHall}`
        };
    }

    function extractCircleInfo(root = document) {
        const title = root.querySelector('meta[property="og:title"]')?.content || '';
        const circleName = title.split(' | ')[0].trim() || '？';
        const spaceName = findTableValue('配置スペース', root);
        const authorName = findTableValue('執筆者名', root) || 'NoName';
        const placement = formatPlacement(spaceName);
        const circleAuthorInfo = buildCircleAuthor(circleName, authorName);

        return {
            ...placement,
            circleName,
            authorName,
            circleAuthor: circleAuthorInfo.cleaned,
            originalCircleAuthor: circleAuthorInfo.original,
            circleAuthorChanged: circleAuthorInfo.changed,
            hasPlacement: Boolean(spaceName),
            spaceInfo: `${placement.text} ${circleAuthorInfo.cleaned}`.trim()
        };
    }

    function createCircleAuthorCopySection(originalText, cleanedText, changed) {
        if (!changed) return createCopyPanel(cleanedText);

        const comparison = document.createElement('div');
        comparison.className = 'js-wc-enhancer-circle-author-comparison';
        Object.assign(comparison.style, {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px'
        });

        const originalPanel = createCopyPanel(originalText);
        originalPanel.title = '点击复制清洗前文本';
        originalPanel.style.marginRight = '0';

        const cleanedPanel = createCopyPanel(cleanedText);
        cleanedPanel.title = '点击复制清洗后文本';
        cleanedPanel.style.color = 'red';
        cleanedPanel.style.marginLeft = '0';

        comparison.appendChild(originalPanel);
        comparison.appendChild(cleanedPanel);
        return comparison;
    }

    function detailCutImages() {
        // 详情页轮播两套卡片。类型 2 对应印刷页，只有册子版时使用类型 1。
        const images = document.querySelectorAll('.m-circletable-cuts img');
        const unique = new Map();
        for (const image of images) {
            const src = image.dataset.original || image.currentSrc || image.getAttribute('src');
            if (src && !unique.has(src)) unique.set(src, image);
        }
        const entries = [...unique];
        const web = entries.filter(([src]) => /\/CachedImage\/\d+\/2\//i.test(src));
        const booklet = entries.filter(([src]) => /\/CachedImage\/\d+\/1\//i.test(src));
        const selected = web.length ? web : booklet.length ? booklet : entries;
        return selected.map(([, image]) => image);
    }

    function readEventCode() {
        // 仅从展会资源目录提取编号，作品介绍可能包含往届编号。
        for (const image of document.querySelectorAll('#mainSection img[src*="imgthm"], #mainSection img[src*="imgdef"]')) {
            const match = image.src.match(/\/(c\d+)img(?:thm|def)\//i);
            if (match) return match[1].toUpperCase();
        }
        return '';
    }

    async function encodeClipboardCut(image, offset) {
        const { blob, ext } = await readCircleCut(image);
        const data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
        return {
            index: offset + 1,
            mimeType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
            encoding: 'base64',
            data
        };
    }

    async function buildCircleClipboardData() {
        const circleId = location.pathname.match(/^\/Circle\/(\d+)(?:\/|$)/i)?.[1]
            || document.querySelector('.webcatalog-circle-list-detail')?.id;
        if (!circleId || !/^\d+$/.test(circleId)) throw new Error('未识别社团 ID');
        const url = new URL(`/Circle/${circleId}`, location.origin).href;
        const info = extractCircleInfo();
        const details = extractCircleLinks(document, url);
        const overlay = document.querySelector('.m-circletable-cuts .circlecut-overlay-favorite');
        const color = overlay?.className.match(/\bfavorite-backgroundcolor-([1-9])\b/)?.[1]
            || document.querySelector('.m-colorbox input[name="favorite-color"]:checked')?.value;
        const images = detailCutImages();
        if (!images.length) throw new Error('未找到社团卡');
        return {
            format: 'webcatalog-enhancer',
            version: 1,
            event: readEventCode(),
            type: 'circle',
            circleId,
            placement: info.text,
            merged: info.spaceInfo,
            circle: info.circleName,
            author: info.authorName,
            memo: findCircleMemoText(),
            color: color ? `color-${color}` : '',
            url,
            links: Object.fromEntries(PRINT_DETAIL_LINK_KEYS.map(key => [key, getDetailLinkUrl(details[key])])),
            cuts: await Promise.all(images.map(encodeClipboardCut))
        };
    }

    function createCircleDataButton() {
        const button = document.createElement('button');
        const label = '复制完整社团数据';
        button.type = 'button';
        button.className = 'js-wc-enhancer-copy-data';
        button.title = '复制 JSON，包含备注、外部链接和 Base64 编码的社团卡原图';
        button.textContent = label;
        button.setAttribute('aria-live', 'polite');
        Object.assign(button.style, {
            width: '100%', padding: '9px', marginBottom: '10px', border: 'none',
            backgroundColor: '#147563', color: 'white', cursor: 'pointer', borderRadius: '4px'
        });
        let resetTimer;
        let pending = '';
        button.addEventListener('click', async () => {
            if (button.disabled) return;
            window.clearTimeout(resetTimer);
            button.disabled = true;
            button.textContent = '正在读取社团卡…';
            let delay = 2500;
            try {
                if (!pending) {
                    const payload = await buildCircleClipboardData();
                    pending = JSON.stringify(payload);
                }
                // 部分浏览器在图片加载完成后需要再次点击才能写入剪贴板。
                await copyToClipboard(pending);
                pending = '';
                button.textContent = '已复制完整社团数据 ✓';
            } catch (error) {
                console.error('复制社团数据失败', error);
                button.textContent = pending ? '剪贴板写入失败，点击重试' : '读取失败，未复制，点击重试';
                delay = pending ? 15000 : 4000;
            } finally {
                button.disabled = false;
                resetTimer = window.setTimeout(() => {
                    pending = '';
                    button.textContent = label;
                }, delay);
            }
        });
        return button;
    }

    function initCirclePage() {
        const target = document.querySelector(SELECTORS.item);
        if (!target) return;
        const existing = target.querySelector('.js-wc-enhancer-circle-info');
        if (existing) {
            if (!existing.querySelector('.js-wc-enhancer-copy-data')) existing.appendChild(createCircleDataButton());
            return;
        }

        const {
            circleAuthor,
            originalCircleAuthor,
            circleAuthorChanged,
            spaceInfo
        } = extractCircleInfo();

        const container = document.createElement('div');
        container.className = 'js-wc-enhancer-circle-info';
        container.appendChild(createCopyPanel(spaceInfo));
        container.appendChild(createCircleAuthorCopySection(
            originalCircleAuthor,
            circleAuthor,
            circleAuthorChanged
        ));

        const twitterIcon = document.querySelector(
            'img[alt="X(Twitter)"][src*="img_icon_twitter_"]'
        );
        const twitterUrl = normalizeXUrl(
            twitterIcon?.closest('a')?.getAttribute('href') || ''
        ) || extractXUrlFromText(findCircleMemoText());
        overrideIconLink(twitterIcon, twitterUrl, true);
        const twitterInfo = `${twitterUrl || 'NoLink'} ${circleAuthor}`;
        container.appendChild(createCopyPanel(twitterInfo));
        container.appendChild(createCircleDataButton());
        target.appendChild(container);
    }

    function getDetailLinkUrl(detail) {
        return typeof detail === 'string' ? detail : detail?.url || '';
    }

    function updatePrintCsvLinks(values, details = {}) {
        const firstLinkColumn = 7;
        PRINT_DETAIL_LINK_KEYS.forEach((key, index) => {
            values[firstLinkColumn + index] = getDetailLinkUrl(details[key]);
        });
    }

    function renderPrintDetailButtons(memoCell, details = {}) {
        if (!memoCell) return;

        let container = memoCell.querySelector('.js-wc-enhancer-print-links');
        if (!container) {
            container = document.createElement('div');
            container.className = 'js-wc-enhancer-print-links';
            Object.assign(container.style, {
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                marginTop: '4px'
            });
            memoCell.appendChild(container);
        }

        PRINT_DETAIL_LINK_KEYS.forEach(key => {
            const buttonInfo = PRINT_DETAIL_BUTTONS[key];
            const detail = details[key];
            const url = getDetailLinkUrl(detail);
            const iconUrl = typeof detail === 'object' && detail?.iconUrl
                ? detail.iconUrl
                : buttonInfo.iconUrl;
            const label = typeof detail === 'object' && detail?.alt
                ? detail.alt
                : buttonInfo.label;
            const linkClass = `js-wc-enhancer-print-link-${key}`;
            let link = container.querySelector(`a.${linkClass}`);

            if (!link) {
                link = document.createElement('a');
                link.className = `js-wc-enhancer-print-link ${linkClass}`;
                Object.assign(link.style, {
                    display: 'inline-flex',
                    lineHeight: '0'
                });

                const icon = document.createElement('img');
                Object.assign(icon.style, {
                    width: '20px',
                    height: '20px',
                    objectFit: 'contain'
                });
                link.appendChild(icon);
                container.appendChild(link);
            }

            const icon = link.querySelector('img');
            icon.src = iconUrl;
            icon.alt = label;
            icon.title = url ? label : `${label}（无链接）`;
            icon.style.filter = url ? '' : 'grayscale(100%)';
            icon.style.opacity = url ? '' : '0.45';
            icon.style.cursor = url ? 'pointer' : 'default';
            link.style.cursor = url ? 'pointer' : 'default';
            link.setAttribute('aria-label', icon.title);

            if (url) {
                link.href = url;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.removeAttribute('aria-disabled');
                link.removeAttribute('tabindex');
            } else {
                link.removeAttribute('href');
                link.removeAttribute('target');
                link.removeAttribute('rel');
                link.setAttribute('aria-disabled', 'true');
                link.tabIndex = -1;
            }
        });
    }

    function extractPrintRow(cell) {
        const placement = cell.querySelector('span.h-text--bold.h-text--center');
        if (!placement) return null;

        const row = cell.closest('tr');
        if (!row) return null;
        const isCompany = !!row.closest('table.booth');
        const memoCell = isCompany ? cell.nextElementSibling : row.querySelector('td.table-column-memo');
        const memo = memoCell?.innerText.trim() || '';
        const colorCell = row.querySelector(isCompany ? '.md-color' : 'td.c-block--large');
        const colorClass = colorCell?.className.match(/favorite-(color-\d+)/)?.[1] || '';
        const contentLines = cell.innerHTML.split(/<br\b[^>]*>/i);
        const decodeHtml = html => {
            const element = document.createElement('div');
            element.innerHTML = html;
            return element.textContent.trim();
        };

        // 企業ブース以空行分隔编号、企业名和出展内容，没有社团作者或详情链接。
        if (isCompany) {
            const digits = placement.textContent.trim().replace(/^(?:企[业業]\s*)+/u, '');
            const number = `企业${digits}`;
            placement.textContent = number;
            const lines = contentLines.slice(1).map(decodeHtml).filter(Boolean);
            const company = lines.shift() || '';
            const description = lines.join('\n');
            const textLine = [number, company && `[${company}]`, lines.join(' ')].filter(Boolean).join(' ');
            return {
                values: [textLine, number, '', '', memo, colorClass, ''],
                companyFields: [company, description],
                textLine,
                memo
            };
        }

        if (contentLines.length < 4) return null;
        const circleAnchor = row.querySelector('a[href^="/Circle/"]');
        const circleLink = circleAnchor
            ? new URL(circleAnchor.getAttribute('href'), location.origin).href
            : '';
        const dayLocation = placement.innerText.trim();
        const dateSpace = formatPlacement(dayLocation).text;
        const circleName = decodeHtml(contentLines[1]) || '？';
        const author = decodeHtml(contentLines[3]) || '？';
        const circleAuthor = buildCircleAuthor(circleName, author).cleaned;
        const textLine = `${dateSpace} ${circleAuthor}`;

        return {
            values: [textLine, dateSpace, circleName, author, memo, colorClass, circleLink],
            textLine,
            memo,
            memoCell,
            circleLink
        };
    }

    const PRINT_CSV_COLUMNS = [
        '合并',
        '摊位',
        '社团',
        '作者',
        '备注',
        '颜色',
        '社团详情',
        'Pixiv',
        'X',
        '主页',
        'Melonbooks',
        'BOOTH'
    ];

    function buildCsv(rows) {
        const escapeCsv = value => `"${String(value).replace(/"/g, '""')}"`;
        const header = [...PRINT_CSV_COLUMNS];
        if (rows.some(row => row.length > header.length)) header.push('企业名称', '出展内容');
        return [header, ...rows].map(row =>
            header.map((_, i) => escapeCsv(row[i] ?? '')).join(',')
        ).join('\r\n');
    }

    function timestamp() {
        const now = new Date();
        const pad = value => String(value).padStart(2, '0');
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_` +
            `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
    }

    function csvBlob(rows) {
        return new Blob(['\uFEFF', buildCsv(rows)], { type: 'text/csv;charset=utf-8' });
    }

    function downloadBlob(blob, name) {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = name;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    // ZIP32 的 STORE 模式：原图已经压缩，不重新编码，也不依赖外部脚本。
    async function makePrintZip(files) {
        if (files.length >= 0xffff) throw new Error('文件过多，请分批导出');
        const table = Uint32Array.from({ length: 256 }, (_, n) => {
            for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
            return n;
        });
        const encoder = new TextEncoder();
        const parts = [];
        const directory = [];
        const now = new Date();
        const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
        const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
        let offset = 0;
        let directorySize = 0;
        for (const { path, blob } of files) {
            const name = encoder.encode(path);
            const size = blob.size;
            if (offset + 30 + name.length + size >= 0xffffffff) {
                throw new Error('文件超过 ZIP32 容量，请分批导出');
            }
            let crc = 0xffffffff;
            for (const byte of new Uint8Array(await blob.arrayBuffer())) {
                crc = (crc >>> 8) ^ table[(crc ^ byte) & 255];
            }
            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true);
            local.setUint16(4, 20, true);
            local.setUint16(6, 0x0800, true); // UTF-8 文件名
            local.setUint16(10, time, true);
            local.setUint16(12, date, true);
            local.setUint32(14, ~crc, true);
            local.setUint32(18, size, true);
            local.setUint32(22, size, true);
            local.setUint16(26, name.length, true);
            parts.push(local, name, blob);

            const entry = new DataView(new ArrayBuffer(46));
            entry.setUint32(0, 0x02014b50, true);
            entry.setUint16(4, 20, true);
            new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
            entry.setUint32(42, offset, true);
            directory.push(entry, name);
            directorySize += entry.byteLength + name.length;
            offset += local.byteLength + name.length + size;
        }
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true);
        end.setUint16(8, files.length, true);
        end.setUint16(10, files.length, true);
        end.setUint32(12, directorySize, true);
        end.setUint32(16, offset, true);
        return new Blob([...parts, ...directory, end], { type: 'application/zip' });
    }

    async function readCircleCut(image) {
        // 未滚动到的图片可能仍显示懒加载占位图。
        const src = image.dataset.original || image.currentSrc || image.getAttribute('src');
        if (!src) throw new Error('缺少图片地址');
        const response = await fetch(new URL(src, document.baseURI), {
            credentials: 'same-origin', signal: AbortSignal.timeout(30000)
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        // CachedImage 返回 application/octet-stream，不能依赖 URL 或 Content-Type。
        const magic = String.fromCharCode(...new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
        let ext;
        if (magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP') ext = 'webp';
        else if (magic.startsWith('\x89PNG\r\n\x1a\n')) ext = 'png';
        else if (magic.startsWith('\xff\xd8\xff')) ext = 'jpg';
        else if (/^GIF8[79]a/.test(magic)) ext = 'gif';
        else if (magic.slice(4, 12) === 'ftypavif') ext = 'avif';
        else throw new Error('未获取到有效图片，请检查登录状态');
        const bitmap = await createImageBitmap(blob);
        bitmap.close();
        return { blob, ext };
    }

    const COMPANY_FILENAME_MAX_BYTES = 150;

    function cutFilename(text, row, index, ext, type) {
        // 保留全角摊位字母。限制 UTF-8 字节数，并通过行号区分重复摊位。
        let base = '';
        const encoder = new TextEncoder();
        const suffix = `_${String(index).padStart(2, '0')}_r${row}.${ext}`;
        const maxBaseBytes = type === 'company'
            ? COMPANY_FILENAME_MAX_BYTES - encoder.encode(suffix).length
            : 210;
        for (const char of text) {
            if (char.codePointAt(0) < 32) continue;
            const next = base + (ILLEGAL_FILENAME_CHARACTERS[char] || char);
            if (encoder.encode(next).length > maxBaseBytes) break;
            base = next;
        }
        return (base.trim() || '未命名') + suffix;
    }

    async function exportPrintBundle(rows, cuts, detailTasks, button) {
        if (!rows.length) throw new Error('没有可导出的摊位');
        const name = `Comike_Info_${timestamp()}`;
        button.textContent = '整理CSV…';
        await Promise.allSettled(detailTasks);
        const csv = csvBlob(rows);
        const csvName = name + '.csv';

        const records = rows.map((values, i) => {
            const record = { row: i + 1, text: values[0], cuts: [] };
            if (values.length > PRINT_CSV_COLUMNS.length) record.type = 'company';
            return record;
        });
        const jobs = cuts.flatMap((list, i) => list.map((image, j) => {
            const cut = { index: j + 1, path: null };
            records[i].cuts.push(cut);
            return { image, record: records[i], cut };
        }));
        let next = 0;
        let done = 0;
        let failed = 0;
        const files = [{ path: csvName, blob: csv }];
        async function worker() {
            while (next < jobs.length) {
                const { image, record, cut } = jobs[next++];
                try {
                    const { blob, ext } = await readCircleCut(image);
                    let fileLabel = record.text;
                    if (record.type === 'company') {
                        const values = rows[record.row - 1];
                        const company = values[PRINT_CSV_COLUMNS.length];
                        fileLabel = company ? `${values[1]} [${company}]` : values[1];
                    }
                    const filename = cutFilename(fileLabel, record.row, cut.index, ext, record.type);
                    cut.path = 'cuts/' + filename;
                    files.push({ path: cut.path, blob });
                } catch (error) {
                    cut.error = error.message;
                    failed++;
                    console.warn('卡片读取失败', record.row, cut.index, error);
                }
                button.textContent = `卡片 ${++done}/${jobs.length}`;
            }
        }
        await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
        button.textContent = '打包ZIP…';
        const manifest = { version: 1, csv: csvName, records };
        files.push({ path: 'manifest.json', blob: new Blob([JSON.stringify(manifest, null, 2)]) });
        const zip = await makePrintZip(files);
        downloadBlob(zip, name + '.zip');
        if (failed) {
            alert(`已收录 ${jobs.length - failed}/${jobs.length} 张卡片，${failed} 张读取失败。详见 ZIP 内的 manifest.json。`);
        }
    }

    function collectPrintStats() {
        const stats = { total: 0, companies: 0, days: new Map(), colors: new Map() };
        const count = (group, key) => group.set(key, (group.get(key) || 0) + 1);
        const dayNames = new Map();
        for (const input of document.querySelectorAll('input[name="TargetDays"]')) {
            const label = input.closest('label')?.textContent.trim() || '';
            const weekday = label.match(/[（(]([月火水木金土日])[）)]/)?.[1];
            if (weekday) dayNames.set(weekday, label);
        }

        for (const table of document.querySelectorAll('table.c-table--list')) {
            const company = table.classList.contains('booth');
            // 使用当届印刷页的实际分区（如 東123），不依赖历史场馆映射。
            const heading = table.rows[0]?.cells[0]?.textContent.normalize('NFKC').trim() || '';
            const tableDay = heading.match(/([月火水木金土日])曜日/)?.[1];
            const tableHall = heading.match(/[東西南]\s*\d+(?![\d/])/u)?.[0].replace(/\s/g, '');
            for (const row of table.rows) {
                if (row.cells.length < 2 || !row.getClientRects().length) continue;
                const placement = row.querySelector('span.h-text--bold.h-text--center, .wc-enhancer-copy-panel');
                if (!placement && !row.querySelector('td.circle-cut, img.img-circlecut')) continue;
                if (getComputedStyle(row).visibility !== 'visible') continue;

                const text = placement?.textContent.normalize('NFKC').trim() || '';
                const day = tableDay || text.match(/^([月火水木金土日])(?:曜日)?\s*(?=[東西南])/)?.[1];
                const dayLabel = day ? dayNames.get(day) || `${day}曜日` : text.match(/^\d+日目/)?.[0];
                const hall = tableHall || text.match(
                    /^(?:[月火水木金土日](?:曜日)?|\d+日目)?\s*([東西南](?:\d+(?=[^\d\s]))?)/
                )?.[1];
                const color = row.querySelector('[class*="favorite-color-"]')?.className
                    .match(/\bfavorite-color-(\d+)\b/)?.[1];

                stats.total++;
                if (company) stats.companies++;
                const key = company ? '企业' : dayLabel || '日期未知';
                if (!stats.days.has(key)) stats.days.set(key, { total: 0, halls: new Map() });
                const group = stats.days.get(key);
                group.total++;
                if (!company) count(group.halls, hall || '场馆未知');
                count(stats.colors, color || '未标色');
            }
        }
        return stats;
    }

    function initPrintStats() {
        if (document.querySelector('.wc-print-stats')) return;
        const panel = document.createElement('details');
        panel.className = 'wc-print-stats';
        panel.open = true;
        const summary = document.createElement('summary');
        summary.title = '展开或收起统计，双卡社团按一条记录计算';
        const body = document.createElement('div');
        panel.append(summary, body);
        const style = document.createElement('style');
        style.textContent = `
            .wc-print-stats {
                position: fixed; top: 10px; left: 10px; z-index: 9999;
                width: min(268px, 100vw - 145px); max-height: calc(100vh - 20px);
                overflow: auto; border: 1px solid #ccd9df; border-radius: 8px;
                background: white; color: #233746; box-shadow: 0 2px 10px #1232;
                font: 13px/1.5 system-ui, sans-serif; font-variant-numeric: tabular-nums;
            }
            .wc-print-stats summary {
                padding: 9px 12px; cursor: pointer; background: #147563; color: white;
                font-weight: 600; display: list-item;
            }
            .wc-print-stats section { padding: 7px 12px; border-top: 1px solid #e1e9ed; }
            .wc-print-stats h4 { margin: 0 0 4px; color: #526876; font: bold 12px/1.5 system-ui; }
            .wc-print-stats .wc-stats-day + .wc-stats-day { margin-top: 7px; }
            .wc-print-stats .wc-stats-day > span b { font-weight: 600; }
            .wc-print-stats .wc-stats-halls {
                margin: 3px 0 0 4px; padding-left: 9px; border-left: 2px solid #badbd4;
                color: #526876; font-size: 12px;
            }
            .wc-print-stats .wc-stats-halls, .wc-print-stats .wc-stats-colors {
                display: grid; grid-template-columns: repeat(auto-fit, minmax(min(105px, 100%), 1fr));
                gap: 4px 10px;
            }
            .wc-print-stats span { display: flex; align-items: center; gap: 5px; }
            .wc-print-stats i { flex: none; width: 11px; height: 11px; border-radius: 3px; }
            .wc-print-stats b { flex: 1; overflow-wrap: anywhere; font-weight: normal; }
            @media print { .wc-print-stats { display: none !important; } }
        `;
        document.head.appendChild(style);
        document.body.appendChild(panel);

        function statItem(name, count, color = '') {
            const item = document.createElement('span');
            const label = document.createElement('b');
            label.textContent = name;
            if (color) {
                const swatch = document.createElement('i');
                swatch.className = `favorite-color-${color}`;
                item.appendChild(swatch);
            }
            const value = document.createElement('strong');
            value.textContent = String(count);
            item.append(label, value);
            return item;
        }

        function statSection(title) {
            const section = document.createElement('section');
            const heading = document.createElement('h4');
            heading.textContent = title;
            section.appendChild(heading);
            body.appendChild(section);
            return section;
        }

        function refresh() {
            const stats = collectPrintStats();
            summary.textContent = `共 ${stats.total} 条 · 社团 ${stats.total - stats.companies} · 企业 ${stats.companies}`;
            body.replaceChildren();
            if (!stats.total) return;

            const byLabel = ([a], [b]) => a.localeCompare(b, 'ja', { numeric: true });
            const days = statSection('日期');
            for (const [day, group] of [...stats.days].sort(byLabel)) {
                const block = document.createElement('div');
                block.className = 'wc-stats-day';
                block.appendChild(statItem(day, group.total));
                if (group.halls.size) {
                    const halls = document.createElement('div');
                    halls.className = 'wc-stats-halls';
                    for (const [hall, count] of group.halls) {
                        halls.appendChild(statItem(hall, count));
                    }
                    block.appendChild(halls);
                }
                days.appendChild(block);
            }

            const colors = document.createElement('div');
            colors.className = 'wc-stats-colors';
            for (const [key, count] of [...stats.colors].sort(byLabel)) {
                if (/^\d+$/.test(key)) {
                    const name = document.querySelector(`#colorslist .favorite-color-${key} span`)?.textContent.trim();
                    colors.appendChild(statItem(name ? `${key} · ${name}` : `颜色 ${key}`, count, key));
                } else {
                    colors.appendChild(statItem(key, count));
                }
            }
            statSection('颜色').appendChild(colors);
        }

        refresh();
        let scheduled = false;
        const observer = new MutationObserver(changes => {
            if (scheduled || !changes.some(({ target, type }) => {
                if (panel.contains(target)) return false;
                if (target.closest('.js-wc-enhancer-print-links')) return false;
                if (type === 'childList') {
                    return !target.closest('.js-wc-enhancer-export, .js-wc-enhancer-bundle');
                }
                return target.matches('tr, tbody, table, td, .md-color') || !!target.querySelector('table.c-table--list');
            })) return;
            scheduled = true;
            window.requestAnimationFrame(() => {
                scheduled = false;
                refresh();
            });
        });
        observer.observe(document.body, {
            childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'class']
        });
    }

    function initPrintPage() {
        if (document.querySelector('.js-wc-enhancer-export')) {
            initPrintStats();
            return;
        }

        const collectedRows = [];
        const cuts = [];
        const detailTasks = [];
        document.querySelectorAll('td').forEach(cell => {
            const extracted = extractPrintRow(cell);
            if (!extracted) return;

            const memoXUrl = extractXUrlFromText(extracted.memo);
            const initialDetails = { x: memoXUrl };
            const csvValues = [...extracted.values, '', '', '', '', ''];
            collectedRows.push(csvValues);
            const imageSelector = extracted.companyFields ? 'img.img-circlecut' : 'td.circle-cut img.img-circlecut';
            cuts.push(Array.from(cell.closest('tr').querySelectorAll(imageSelector)));
            updatePrintCsvLinks(csvValues, initialDetails);

            if (extracted.companyFields) {
                csvValues.push(...extracted.companyFields);
                // 保留企业编号的加粗样式和原有换行，不插入社团链接占位按钮。
                cell.style.cursor = 'pointer';
                cell.title = '点击复制企业摊位信息';
                cell.addEventListener('click', () => {
                    copyToClipboard(extracted.textLine).catch(error => console.error('无法复制内容：', error));
                });
                return;
            }
            renderPrintDetailButtons(extracted.memoCell, initialDetails);

            if (extracted.circleLink) {
                const detailTask = fetchCircleDetails(extracted.circleLink)
                    .then(details => {
                        const resolvedDetails = {
                            ...details,
                            x: details.x || memoXUrl
                        };
                        updatePrintCsvLinks(csvValues, resolvedDetails);
                        renderPrintDetailButtons(extracted.memoCell, resolvedDetails);
                    })
                    .catch(error => {
                        console.error(`无法读取社团详情页：${extracted.circleLink}`, error);
                    });
                detailTasks.push(detailTask);
            }

            cell.replaceChildren(createCopyPanel(extracted.textLine, {
                boxed: false,
                showFeedback: false
            }));
        });

        const exportButton = document.createElement('button');
        exportButton.type = 'button';
        exportButton.className = 'js-wc-enhancer-export';
        exportButton.textContent = '导出CSV';
        Object.assign(exportButton.style, {
            padding: '10px',
            backgroundColor: '#2196F3',
            color: 'white',
            border: 'none',
            borderRadius: '5px',
            cursor: 'pointer'
        });
        exportButton.addEventListener('click', async () => {
            if (exportButton.disabled) return;

            exportButton.disabled = true;
            exportButton.textContent = '整理CSV…';
            try {
                await Promise.allSettled(detailTasks);
                downloadBlob(csvBlob(collectedRows), `Comike_Info_${timestamp()}.csv`);
            } finally {
                exportButton.disabled = false;
                exportButton.textContent = '导出CSV';
            }
        });
        const bundleButton = exportButton.cloneNode(false);
        bundleButton.className = 'js-wc-enhancer-bundle';
        bundleButton.textContent = '导出ZIP';
        bundleButton.title = '下载包含 CSV、社团及企业卡片原图和 manifest.json 的 ZIP 文件';
        bundleButton.style.backgroundColor = '#147563';
        bundleButton.addEventListener('click', async () => {
            if (bundleButton.disabled) return;
            bundleButton.disabled = true;
            try {
                await exportPrintBundle(collectedRows, cuts, detailTasks, bundleButton);
            } catch (error) {
                alert(`导出未完成：${error.message}`);
            } finally {
                bundleButton.disabled = false;
                bundleButton.textContent = '导出ZIP';
            }
        });
        const controls = document.createElement('div');
        Object.assign(controls.style, {
            position: 'fixed', top: '10px', right: '10px', zIndex: '9999',
            display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end'
        });
        controls.append(exportButton, bundleButton);
        document.body.appendChild(controls);
        initPrintStats();
    }

    function readDirectText(element) {
        if (!element) return '';
        return Array.from(element.childNodes)
            .filter(node => node.nodeType === Node.TEXT_NODE)
            .map(node => node.textContent)
            .join('')
            .trim();
    }

    function initComitiaListPage() {
        const table = document.querySelector('#list_table');
        const tableContainer = document.querySelector('#list_table_div');
        if (!table || !tableContainer) return;

        const style = document.createElement('style');
        style.textContent = `
            body .main-container > .sub-container-1,
            body .main-container > .sub-container-3,
            body .modal-ad {
                display: none !important;
            }
            body .main-container > .sub-container-2 {
                width: 100%;
            }
            @media screen and (orientation: landscape) {
                body .container.main-container {
                    max-width: none;
                    width: 75vw;
                }
            }
            @media screen and (orientation: portrait) {
                body .container.main-container {
                    max-width: 100%;
                    width: 100%;
                }
            }
            #list_table_div {
                overflow-x: auto;
            }
            #list_table_div:not(.cut-list-mode) #list_table {
                table-layout: auto;
            }
            #list_table_div:not(.cut-list-mode) #list_table .list-no,
            #list_table_div:not(.cut-list-mode) #list_table .list-sel,
            #list_table_div:not(.cut-list-mode) #list_table .list-vst,
            #list_table_div:not(.cut-list-mode) #list_table .list-sp,
            #list_table_div:not(.cut-list-mode) #list_table .list-link,
            #list_table_div:not(.cut-list-mode) #list_table .list-genre,
            #list_table_div:not(.cut-list-mode) #list_table .list-name,
            #list_table_div:not(.cut-list-mode) #list_table .wc-comitia-author {
                width: 1%;
                white-space: nowrap;
            }
            #list_table_div:not(.cut-list-mode) #list_table .list-pri {
                max-width: 2rem;
                min-width: 2rem;
                width: 2rem;
            }
            #list_table_div:not(.cut-list-mode) #list_table .list-sp {
                min-width: 5.75rem;
            }
            #list_table_div:not(.cut-list-mode) #list_table td.list-name > a,
            #list_table_div:not(.cut-list-mode) #list_table .wc-comitia-author-text {
                display: block;
                max-width: 14rem;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            #list_table_div:not(.cut-list-mode) #list_table th.max-layout-only,
            #list_table_div:not(.cut-list-mode) #list_table td.max-layout-only,
            #list_table_div:not(.cut-list-mode) #list_table th.desktop-only,
            #list_table_div:not(.cut-list-mode) #list_table td.desktop-only,
            #list_table_div:not(.cut-list-mode) #list_table th.mobile-hide {
                display: table-cell !important;
            }
            #list_table_div:not(.cut-list-mode) #list_table th.list-info:not(.cut-list-view),
            #list_table_div:not(.cut-list-mode) #list_table td.list-info {
                display: table-cell !important;
                min-width: 12rem;
            }
            #list_table_div:not(.cut-list-mode) #list_table .cut-list-view,
            #list_table_div:not(.cut-list-mode) #list_table td.list-cut {
                display: none !important;
            }
            #list_table .wc-comitia-copy-button {
                appearance: none;
                background: white;
                border: 1px solid #b5b5b5;
                border-radius: 3px;
                box-shadow: 0 1px 2px rgb(0 0 0 / 15%);
                color: #222;
                cursor: pointer;
                font-size: 0.75rem;
                line-height: 1.4;
                padding: 0.15rem 0.4rem;
                vertical-align: middle;
                white-space: nowrap;
            }
            #list_table .wc-comitia-copy-button:hover {
                background: #f2f2f2;
            }
            #list_table .wc-comitia-copy-button:focus-visible {
                outline: 2px solid #222;
                outline-offset: 1px;
            }
        `;
        document.head.appendChild(style);

        function ensureListHeader() {
            const headerRow = table.querySelector('tr.circle-root:not(.list-row)');
            const nameHeader = headerRow?.querySelector('th.list-name');
            if (!nameHeader) return;

            if (nameHeader.textContent !== 'サークル名') {
                nameHeader.textContent = 'サークル名';
            }
            if (headerRow.querySelector('th.wc-comitia-author')) return;

            const authorHeader = document.createElement('th');
            authorHeader.className = 'wc-comitia-author cut-list-hide';
            authorHeader.textContent = '作者';
            nameHeader.insertAdjacentElement('afterend', authorHeader);
        }

        function ensureCopyButton(container, className) {
            let button = container.querySelector(`.${className}`);
            if (!button) {
                button = document.createElement('button');
                button.type = 'button';
                button.className = `wc-comitia-copy-button ${className}`;
                button.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();

                    const value = button._wcEnhancerCopyValue || '';
                    if (!value) return;
                    copyToClipboard(value).catch(error => {
                        console.error('无法复制COMITIA社团信息：', error);
                    });
                });
                container.appendChild(button);
            }
            return button;
        }

        function configureCopyButton(button, buttonText, copyText) {
            if (button.textContent !== buttonText) {
                button.textContent = buttonText;
            }
            button._wcEnhancerCopyValue = copyText;
            button.title = `复制：${copyText}`;
            button.setAttribute('aria-label', button.title);
            button.disabled = !copyText;
        }

        function ensureListCopyButton(row, spaceCell, placement, copyText) {
            const button = ensureCopyButton(
                spaceCell,
                'wc-comitia-list-copy-button'
            );
            Array.from(spaceCell.childNodes)
                .filter(node => node.nodeType === Node.TEXT_NODE)
                .forEach(node => node.remove());
            configureCopyButton(button, `${placement}📋`, copyText);
            spaceCell.dataset.wcEnhancerPlacement = placement;
            row.dataset.wcEnhancerCopyText = copyText;
        }

        function readRowInfo(row) {
            const spaceCell = row.querySelector('td.list-sp');
            const nameCell = row.querySelector('td.list-name');
            if (!spaceCell || !nameCell) return null;

            const placement = readDirectText(spaceCell) ||
                spaceCell.dataset.wcEnhancerPlacement || '';
            const nameElement = nameCell.querySelector('.circle-chk-name');
            if (!nameElement) return null;

            const authorName = row.querySelector('.list-info .circle-chk-pn')?.textContent.trim() || '';
            const circleName = nameElement.dataset.wcEnhancerCircleName ||
                nameElement.textContent.trim();
            if (nameElement.textContent.trim() !== circleName) {
                nameElement.textContent = circleName;
            }
            delete nameElement.dataset.wcEnhancerCircleName;
            delete nameElement.dataset.wcEnhancerCombinedName;
            nameCell.title = circleName;

            const circleAuthor = buildCircleAuthor(circleName, authorName).cleaned;
            return {
                authorName,
                circleName,
                copyText: placement ? `${placement} ${circleAuthor}` : circleAuthor,
                nameCell,
                placement,
                spaceCell
            };
        }

        function enhanceListRow(row, info) {
            let authorCell = row.querySelector('td.wc-comitia-author');
            if (!authorCell) {
                authorCell = document.createElement('td');
                authorCell.className = 'wc-comitia-author cut-list-hide';
                info.nameCell.insertAdjacentElement('afterend', authorCell);
            }
            let authorText = authorCell.querySelector('.wc-comitia-author-text');
            if (!authorText) {
                authorText = document.createElement('span');
                authorText.className = 'wc-comitia-author-text';
                authorCell.appendChild(authorText);
            }
            if (authorText.textContent !== info.authorName) {
                authorText.textContent = info.authorName;
            }
            authorCell.title = info.authorName;

            ensureListCopyButton(
                row,
                info.spaceCell,
                info.placement,
                info.copyText
            );
        }

        function enhanceCutRow(row, info) {
            const linkRow = Array.from(
                row.querySelectorAll('.list-info .cut-info-row')
            ).find(candidate => candidate.querySelector('.cut-info-label')
                ?.textContent.trim() === 'リンク');
            const buttonGroup = linkRow?.querySelector('.btn-group');
            if (!buttonGroup) return;

            const button = ensureCopyButton(
                buttonGroup,
                'wc-comitia-cut-copy-button'
            );
            configureCopyButton(button, '📋', info.copyText);
            row.dataset.wcEnhancerCopyText = info.copyText;
        }

        let updateScheduled = false;
        function enhanceList() {
            const cutMode = tableContainer.classList.contains('cut-list-mode');
            if (!cutMode) ensureListHeader();
            table.querySelectorAll('tr.circle-root.list-row').forEach(row => {
                const info = readRowInfo(row);
                if (!info) return;
                if (cutMode) {
                    enhanceCutRow(row, info);
                } else {
                    enhanceListRow(row, info);
                }
            });
        }
        function scheduleUpdate() {
            if (updateScheduled) return;
            updateScheduled = true;
            window.requestAnimationFrame(() => {
                updateScheduled = false;
                enhanceList();
            });
        }

        enhanceList();
        new MutationObserver(scheduleUpdate).observe(table, {
            childList: true,
            subtree: true,
            characterData: true
        });
        new MutationObserver(scheduleUpdate).observe(tableContainer, {
            attributes: true,
            attributeFilter: ['class']
        });
    }

    const path = location.pathname;
    if (location.hostname === 'comitia-webcatalog.net' &&
        (path === '/list' || path.startsWith('/list/'))) {
        initComitiaListPage();
    } else if (path.startsWith('/User/Favorites')) {
        initFavoritesPage();
    } else if (path === '/Print' || path.startsWith('/Print/')) {
        if (document.readyState === 'complete') {
            initPrintPage();
        } else {
            window.addEventListener('load', initPrintPage, { once: true });
        }
    } else if (path.startsWith('/Circle/') && !path.startsWith('/Circle/List')) {
        initCirclePage();
    }
})();
