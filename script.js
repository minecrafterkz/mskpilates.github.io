(function () {
  'use strict';

  /* 1. Mobile Navigation Drawer */
  const burgerBtn = document.getElementById('burgerBtn');
  const mobileDrawer = document.getElementById('mobileDrawer');

  if (burgerBtn && mobileDrawer) {
    const toggleDrawer = (forceOpen) => {
      const isOpen = typeof forceOpen === 'boolean' ? forceOpen : mobileDrawer.hasAttribute('hidden');
      if (isOpen) {
        mobileDrawer.removeAttribute('hidden');
        burgerBtn.setAttribute('aria-expanded', 'true');
      } else {
        mobileDrawer.setAttribute('hidden', '');
        burgerBtn.setAttribute('aria-expanded', 'false');
      }
    };

    burgerBtn.addEventListener('click', () => toggleDrawer());
    mobileDrawer.querySelectorAll('.drawer-link').forEach((link) => {
      link.addEventListener('click', () => toggleDrawer(false));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !mobileDrawer.hasAttribute('hidden')) {
        toggleDrawer(false);
        burgerBtn.focus();
      }
    });
  }

  /* 2. Accessible Validation & Error Sync (Modern Web Guidance) */
  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.classList.add('visually-hidden');
  document.body.append(announcer);

  let announceTimer;
  let announcedField;
  const announced = new WeakSet();

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };

  const announceError = (el) => {
    const error = document.getElementById(el.dataset.error);
    if (!error) return;
    const label = el.labels && el.labels[0] ? `${spokenText(el.labels[0])}: ` : '';
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = label + spokenText(error);
    }, 500);
  };

  const syncAria = (el, mayAnnounce = false) => {
    if (!el || !el.matches('input, select, textarea')) return;
    let invalid = false;
    try {
      invalid = el.matches(':user-invalid');
    } catch (_) {
      invalid = !el.checkValidity();
    }
    el.setAttribute('aria-invalid', String(invalid));
    linkError(el, invalid);

    if (invalid && mayAnnounce && !announced.has(el)) {
      announced.add(el);
      announceError(el);
    } else if (!invalid) {
      announced.delete(el);
      if (el === announcedField) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  document.querySelectorAll('input, select, textarea').forEach((el) => syncAria(el));
  document.addEventListener('blur', (e) => syncAria(e.target, true), true);
  document.addEventListener('input', (e) => {
    if (e.target.hasAttribute('aria-invalid')) syncAria(e.target);
  });
  document.addEventListener('change', (e) => syncAria(e.target, true), true);
  document.addEventListener(
    'invalid',
    (e) => {
      announced.add(e.target);
      syncAria(e.target);
    },
    true
  );

  /* 3. Phone Mask +7 (___) ___-__-__ */
  const formatPhone = (digits) => {
    let clean = digits.replace(/\D/g, '');
    if (clean.startsWith('8')) clean = '7' + clean.slice(1);
    if (clean && !clean.startsWith('7')) clean = '7' + clean;
    clean = clean.slice(0, 11);

    if (!clean) return '';
    let result = '+7';
    if (clean.length > 1) result += ' (' + clean.slice(1, 4);
    if (clean.length >= 4) result += ')';
    if (clean.length > 4) result += ' ' + clean.slice(4, 7);
    if (clean.length > 7) result += '-' + clean.slice(7, 9);
    if (clean.length > 9) result += '-' + clean.slice(9, 11);
    return result;
  };

  document.querySelectorAll('input[type="tel"]').forEach((input) => {
    input.addEventListener('input', () => {
      const formatted = formatPhone(input.value);
      input.value = formatted;
    });
  });

  /* 4. Calculator Logic */
  const CALC_DATA = {
    ems: {
      label: 'EMS-тренировки',
      prices: { trial: 1690, single: 1800, pack8: 23990 }
    },
    pilates: {
      label: 'Пилатес / Стретчинг / Йога',
      prices: { trial: 1690, single: 1800, pack8: 23990 }
    },
    functional: {
      label: 'Функциональный / Силовой тренинг',
      prices: { trial: 1690, single: 1800, pack8: 23990 }
    },
    boxing: {
      label: 'Бокс',
      prices: { trial: 1690, single: 3590, pack8: 23990 }
    }
  };

  const FORMAT_LABELS = {
    trial: 'Пробная тренировка',
    single: 'Разовое занятие',
    pack8: 'Абонемент (8 занятий)'
  };

  const LPG_PRICE = 1690;
  const state = { dir: 'ems', format: 'trial', lpg: false };

  const dirButtons = document.querySelectorAll('[data-dir]');
  const formatButtons = document.querySelectorAll('[data-format]');
  const lpgToggle = document.getElementById('calcLpgToggle');
  const summaryDir = document.getElementById('summaryDir');
  const summaryFormat = document.getElementById('summaryFormat');
  const summaryLpg = document.getElementById('summaryLpg');
  const summaryTotal = document.getElementById('summaryTotal');
  const summaryPerVisit = document.getElementById('summaryPerVisit');
  const applyCalcBtn = document.getElementById('applyCalcBtn');

  const formatRub = (num) => new Intl.NumberFormat('ru-RU').format(num) + ' ₽';

  const renderCalculator = () => {
    const current = CALC_DATA[state.dir];
    const basePrice = current.prices[state.format];
    const total = basePrice + (state.lpg ? LPG_PRICE : 0);

    dirButtons.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.dir === state.dir));
    formatButtons.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.format === state.format));

    document.querySelectorAll('[data-format-price]').forEach((el) => {
      const fmt = el.dataset.formatPrice;
      el.textContent = 'от ' + formatRub(current.prices[fmt]);
    });

    if (summaryDir) summaryDir.textContent = current.label;
    if (summaryFormat) summaryFormat.textContent = FORMAT_LABELS[state.format];
    if (summaryLpg) summaryLpg.textContent = state.lpg ? 'Включен (+ от 1 690 ₽)' : 'Не выбран';
    if (summaryTotal) summaryTotal.textContent = 'от ' + formatRub(total);

    if (summaryPerVisit) {
      if (state.format === 'pack8') {
        const perVisit = Math.round(basePrice / 8);
        summaryPerVisit.textContent = 'Около ' + formatRub(perVisit) + ' за тренировку при абонементе на 8 визитов';
      } else if (state.format === 'trial') {
        summaryPerVisit.textContent = 'Первое знакомство со студией и тренером';
      } else {
        summaryPerVisit.textContent = 'Разовый визит без привязки к абонементу';
      }
    }
  };

  dirButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.dir = btn.dataset.dir;
      renderCalculator();
    });
  });

  formatButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.format = btn.dataset.format;
      renderCalculator();
    });
  });

  if (lpgToggle) {
    lpgToggle.addEventListener('change', () => {
      state.lpg = lpgToggle.checked;
      renderCalculator();
    });
  }

  document.querySelectorAll('[data-select-calc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.selectCalc;
      if (target === 'lpg') {
        state.lpg = true;
        if (lpgToggle) lpgToggle.checked = true;
      } else if (CALC_DATA[target]) {
        state.dir = target;
      }
      renderCalculator();
      const calcSection = document.getElementById('calculator');
      if (calcSection) calcSection.scrollIntoView({ behavior: 'smooth' });
    });
  });

  const selectedPlanChip = document.getElementById('selectedPlanChip');
  const selectedPlanText = document.getElementById('selectedPlanText');
  const selectedPlanInput = document.getElementById('selectedPlanInput');
  const clearPlanBtn = document.getElementById('clearPlanBtn');

  if (applyCalcBtn) {
    applyCalcBtn.addEventListener('click', () => {
      const planSummary = `${CALC_DATA[state.dir].label} — ${FORMAT_LABELS[state.format]}${state.lpg ? ' + LPG-массаж' : ''} (${summaryTotal ? summaryTotal.textContent : ''})`;
      if (selectedPlanInput) selectedPlanInput.value = planSummary;
      if (selectedPlanText) selectedPlanText.textContent = 'Выбрано: ' + planSummary;
      if (selectedPlanChip) selectedPlanChip.removeAttribute('hidden');

      const bookingSection = document.getElementById('booking-form');
      if (bookingSection) {
        bookingSection.scrollIntoView({ behavior: 'smooth' });
        const nameInput = document.getElementById('bottom-name');
        if (nameInput) setTimeout(() => nameInput.focus(), 400);
      }
    });
  }

  if (clearPlanBtn) {
    clearPlanBtn.addEventListener('click', () => {
      if (selectedPlanInput) selectedPlanInput.value = '';
      if (selectedPlanChip) selectedPlanChip.setAttribute('hidden', '');
    });
  }

  renderCalculator();

  /* 5. Gallery Horizontal Navigation */
  const galleryTrack = document.getElementById('galleryTrack');
  const galleryPrev = document.getElementById('galleryPrev');
  const galleryNext = document.getElementById('galleryNext');

  if (galleryTrack && galleryPrev && galleryNext) {
    galleryPrev.addEventListener('click', () => {
      galleryTrack.scrollBy({ left: -400, behavior: 'smooth' });
    });
    galleryNext.addEventListener('click', () => {
      galleryTrack.scrollBy({ left: 400, behavior: 'smooth' });
    });
  }

  /* 6. CSRF Token & Form Submission (submit-lead.php) */
  let cachedCsrfToken = '';
  const fetchCsrfToken = async () => {
    try {
      const res = await fetch('submit-lead.php?action=token', { credentials: 'same-origin' });
      if (!res.ok) return '';
      const data = await res.json();
      if (data && data.ok && data.csrf_token) {
        cachedCsrfToken = data.csrf_token;
        document.querySelectorAll('input[name="csrf_token"]').forEach((el) => {
          el.value = cachedCsrfToken;
        });
      }
      return cachedCsrfToken;
    } catch (_) {
      return '';
    }
  };

  fetchCsrfToken();

  document.querySelectorAll('[data-lead-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const statusBox = form.querySelector('.form-status');
      const submitBtn = form.querySelector('button[type="submit"]');

      // Native validation check
      if (!form.checkValidity()) {
        const firstInvalid = form.querySelector(':invalid');
        form.querySelectorAll('input, select, textarea').forEach((field) => {
          if (!field.checkValidity()) {
            field.setAttribute('aria-invalid', 'true');
            linkError(field, true);
          }
        });
        if (firstInvalid) firstInvalid.focus();
        if (statusBox) {
          statusBox.className = 'form-status is-error';
          statusBox.textContent = 'Проверьте корректность полей и отметьте обязательные согласия.';
        }
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Отправляем...';
      }
      if (statusBox) {
        statusBox.className = 'form-status';
        statusBox.textContent = '';
      }

      try {
        if (!cachedCsrfToken) {
          await fetchCsrfToken();
        }
        const formData = new FormData(form);
        const serviceVal = formData.get('service') || formData.get('selected_plan') || 'Персональная тренировка';
        formData.set('direction', String(serviceVal));

        const res = await fetch('submit-lead.php', {
          method: 'POST',
          body: formData,
          credentials: 'same-origin'
        });

        const result = await res.json().catch(() => null);
        if (res.ok && result && result.ok) {
          if (statusBox) {
            statusBox.className = 'form-status is-success';
            statusBox.textContent = 'Заявка отправлена! Администратор свяжется с вами в ближайшее время.';
          }
          form.reset();
          if (selectedPlanChip) selectedPlanChip.setAttribute('hidden', '');
          form.querySelectorAll('input, select, textarea').forEach((el) => {
            el.setAttribute('aria-invalid', 'false');
            linkError(el, false);
          });
        } else {
          throw new Error((result && result.error) || 'Не удалось отправить заявку. Позвоните нам по телефону +7 (917) 590-20-20.');
        }
      } catch (err) {
        if (statusBox) {
          statusBox.className = 'form-status is-error';
          statusBox.textContent = err.message || 'Ошибка отправки. Позвоните по номеру +7 (917) 590-20-20.';
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = form.dataset.leadForm === 'hero' ? 'Записаться на пробную' : 'Отправить заявку';
        }
      }
    });
  });
})();
