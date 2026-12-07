/**
 * Эталонный Cookie Consent Manager (152-ФЗ РФ)
 * - Три равнозначные кнопки: «Принять все», «Необходимое», «Отказаться».
 * - Аналитические и рекламные скрипты НЕ запускаются до активного согласия (Prior Consent).
 * - При отказе или выборе «Необходимое» не-технические cookie очищаются.
 * - Текст баннера описывает только cookie (отдельно от согласия на ПДн в формах).
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'site_cookie_consent_v1';
  const CONSENT_EXPIRY_DAYS = 180;

  const DEFAULT_CONSENT = {
    necessary: true,
    analytics: false,
    marketing: false,
    widgets: false,
    timestamp: null,
    expiresAt: null
  };

  function getStoredConsent() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.expiresAt || Date.now() > data.expiresAt) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return data;
    } catch {
      return null;
    }
  }

  function clearNonEssentialCookies() {
    const prefixes = ['_ym_', 'yandexuid', 'yabs-sid', 'remix', '_ga', '_gid'];
    document.cookie.split(';').forEach(function (c) {
      const name = c.split('=')[0].trim();
      if (prefixes.some(function (p) { return name.indexOf(p) === 0; })) {
        document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      }
    });
  }

  function loadAnalyticsScripts() {
    if (window._ym_loaded) return;
    const YM_COUNTER_ID = window.YM_COUNTER_ID || 0;
    if (!YM_COUNTER_ID) return;

    window._ym_loaded = true;
    (function (m, e, t, r, i, k, a) {
      m[i] = m[i] || function () { (m[i].a = m[i].a || []).push(arguments); };
      m[i].l = 1 * new Date();
      for (var j = 0; j < document.scripts.length; j++) {
        if (document.scripts[j].src === r) return;
      }
      k = e.createElement(t);
      a = e.getElementsByTagName(t)[0];
      k.async = 1;
      k.src = r;
      a.parentNode.insertBefore(k, a);
    })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js', 'ym');

    window.ym(YM_COUNTER_ID, 'init', {
      clickmap: true,
      trackLinks: true,
      accurateTrackBounce: true,
      webvisor: true
    });
  }

  function loadMarketingScripts() {
    if (window._marketing_loaded) return;
    const VK_PIXEL_ID = window.VK_PIXEL_ID || '';
    if (!VK_PIXEL_ID) return;

    window._marketing_loaded = true;
    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.async = true;
    script.src = 'https://vk.com/js/api/openapi.js?169';
    script.onload = function () {
      if (window.VK && window.VK.Retargeting) {
        window.VK.Retargeting.Init(VK_PIXEL_ID);
        window.VK.Retargeting.Hit();
      }
    };
    document.head.appendChild(script);
  }

  function applyConsent(consent) {
    if (consent.analytics) {
      loadAnalyticsScripts();
    } else {
      const counterId = window.YM_COUNTER_ID || 0;
      if (counterId) {
        window['yaCounter' + counterId] = null;
      }
      clearNonEssentialCookies();
    }

    if (consent.marketing) {
      loadMarketingScripts();
    }
  }

  function saveConsent(consent) {
    const now = new Date();
    const payload = {
      necessary: true,
      analytics: Boolean(consent.analytics),
      marketing: Boolean(consent.marketing),
      widgets: Boolean(consent.widgets),
      timestamp: now.toISOString(),
      expiresAt: now.getTime() + CONSENT_EXPIRY_DAYS * 24 * 60 * 60 * 1000
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }

    applyConsent(payload);
    hideBanner();
    hideSettingsModal();
    window.dispatchEvent(new CustomEvent('cookie_consent_updated', { detail: payload }));
  }

  function createBannerHTML() {
    const policyUrl = window.COOKIE_POLICY_URL || 'privacy.html#cookies';
    const banner = document.createElement('aside');
    banner.id = 'cookie-consent-banner';
    banner.className = 'cookie-banner';
    banner.setAttribute('aria-label', 'Настройки файлов cookie');
    banner.hidden = true;
    banner.innerHTML = `
      <div class="cookie-inner">
        <p>
          Этот сайт использует файлы cookie: технические нужны для работы форм, а аналитические и рекламные (Метрика, пиксель ВК)
          запускаются только с вашего согласия. При отказе они полностью блокируются.
          Подробнее в <a href="${policyUrl}" target="_blank" rel="noopener">разделе о cookie</a>.
        </p>
        <div class="cookie-actions">
          <button type="button" class="btn btn-primary btn-sm" id="cookie-accept-all">Принять все</button>
          <button type="button" class="btn btn-soft btn-sm" id="cookie-necessary-only">Необходимое</button>
          <button type="button" class="btn btn-ghost btn-sm" id="cookie-decline-all">Отказаться</button>
        </div>
      </div>
    `;
    document.body.appendChild(banner);

    document.getElementById('cookie-accept-all').addEventListener('click', function () {
      saveConsent({ analytics: true, marketing: true, widgets: true });
    });

    document.getElementById('cookie-necessary-only').addEventListener('click', function () {
      saveConsent({ analytics: false, marketing: false, widgets: false });
    });

    document.getElementById('cookie-decline-all').addEventListener('click', function () {
      saveConsent({ analytics: false, marketing: false, widgets: false });
    });
  }

  function createModalHTML() {
    const modal = document.createElement('dialog');
    modal.id = 'cookie-settings-modal';
    modal.className = 'modal-dialog';
    modal.setAttribute('closedby', 'any');
    modal.setAttribute('aria-labelledby', 'cookie-modal-title');
    modal.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <h1 id="cookie-modal-title">Настройки файлов cookie</h1>
          <form method="dialog">
            <button type="submit" value="close" class="modal-close" aria-label="Закрыть окно">✕</button>
          </form>
        </div>
        <p class="modal-desc">При отказе аналитические и маркетинговые скрипты не запускаются.</p>
        <div class="cookie-categories">
          <div class="cookie-cat-item">
            <strong>Строго необходимые cookie</strong>
            <p>Обеспечивают работу форм и защиту от CSRF-атак. Всегда активны.</p>
          </div>
          <label class="consent-item" for="cookie-toggle-analytics">
            <input type="checkbox" id="cookie-toggle-analytics">
            <span><strong>Аналитические cookie</strong> - обезличенная статистика посещений (Яндекс.Метрика).</span>
          </label>
          <label class="consent-item" for="cookie-toggle-marketing">
            <input type="checkbox" id="cookie-toggle-marketing">
            <span><strong>Маркетинговые cookie</strong> - оценка эффективности рекламы (пиксель ВК).</span>
          </label>
        </div>
        <div class="cookie-modal-actions">
          <button type="button" class="btn btn-primary btn-sm" id="cookie-save-settings">Сохранить выбор</button>
          <button type="button" class="btn btn-soft btn-sm" id="cookie-modal-decline">Отказаться от лишнего</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('cookie-save-settings').addEventListener('click', function () {
      saveConsent({
        analytics: document.getElementById('cookie-toggle-analytics').checked,
        marketing: document.getElementById('cookie-toggle-marketing').checked,
        widgets: false
      });
    });

    document.getElementById('cookie-modal-decline').addEventListener('click', function () {
      saveConsent({ analytics: false, marketing: false, widgets: false });
    });
  }

  function showBanner() {
    const banner = document.getElementById('cookie-consent-banner');
    if (banner) banner.hidden = false;
  }

  function hideBanner() {
    const banner = document.getElementById('cookie-consent-banner');
    if (banner) banner.hidden = true;
  }

  function showSettingsModal() {
    const current = getStoredConsent() || DEFAULT_CONSENT;
    const analyticsEl = document.getElementById('cookie-toggle-analytics');
    const marketingEl = document.getElementById('cookie-toggle-marketing');
    if (analyticsEl) analyticsEl.checked = Boolean(current.analytics);
    if (marketingEl) marketingEl.checked = Boolean(current.marketing);

    const modal = document.getElementById('cookie-settings-modal');
    if (modal && typeof modal.showModal === 'function') {
      modal.showModal();
    }
  }

  function hideSettingsModal() {
    const modal = document.getElementById('cookie-settings-modal');
    if (modal && modal.open) {
      modal.close();
    }
  }

  function bindFooterTriggers() {
    document.querySelectorAll('.js-cookie-settings-trigger, [href="#cookie-settings"]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        showSettingsModal();
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    createBannerHTML();
    createModalHTML();
    bindFooterTriggers();

    const stored = getStoredConsent();
    if (!stored) {
      clearNonEssentialCookies();
      showBanner();
    } else {
      hideBanner();
      applyConsent(stored);
    }
  });

  window.CookieConsentManager = {
    openSettings: showSettingsModal,
    getConsent: getStoredConsent
  };
})();
