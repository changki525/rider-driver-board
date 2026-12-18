/* 🚗 오늘의 운전자·라이더 보드 — 렌더링, 카테고리 필터, 실수익 계산기 */
(() => {
  'use strict';

  const CATEGORY_ALL = '전체';
  const STORAGE_KEY = 'rider-driver-board:calc:v1';

  const SUMMARY_ICONS = {
    ice: '❄️',
    snow: '🌨️',
    rain: '🌧️',
    cold: '🔋',
    heat: '🥵',
    wind: '💨',
    good: '✅',
  };

  const DEFAULTS = {
    mode: 'unit',
    count: 20,
    unitPrice: 3500,
    revenue: 70000,
    distance: 60,
    efficiency: 15,
    fuelPrice: 1650,
  };

  const CALC_FIELDS = {
    count: 'calc-count',
    unitPrice: 'calc-unit-price',
    revenue: 'calc-revenue',
    distance: 'calc-distance',
    efficiency: 'calc-efficiency',
    fuelPrice: 'calc-fuel-price',
  };

  const state = {
    daily: null,
    deals: null,
    activeCategory: CATEGORY_ALL,
    calcMode: DEFAULTS.mode,
  };

  const $ = (selector, root = document) => root.querySelector(selector);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtTempNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '-';
    return n.toFixed(1);
  }

  function fmtSpeed(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '-';
    return String(Math.round(n));
  }

  function fmtWon(value) {
    if (!Number.isFinite(value)) return '-';
    const rounded = Math.round(value);
    const sign = rounded < 0 ? '-' : '';
    return `${sign}${Math.abs(rounded).toLocaleString('ko-KR')}원`;
  }

  function fetchJson(url) {
    const separator = url.includes('?') ? '&' : '?';
    return fetch(`${url}${separator}_=${Date.now()}`, { cache: 'no-store' }).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
      return res.json();
    });
  }

  /* ---------- 날씨 ---------- */

  function renderDaily(daily) {
    const dateBadge = $('#date-badge');
    if (dateBadge) {
      dateBadge.textContent = `📅 ${daily.date_label || daily.date || '오늘'}`;
      dateBadge.dataset.loaded = '1';
    }

    const updateBadge = $('#update-badge');
    if (updateBadge) {
      const stamp = daily.generated_at_kst ? `최근 갱신 ${daily.generated_at_kst} · ` : '';
      updateBadge.textContent = `🔄 ${stamp}매일 06:00 KST 자동 업데이트`;
    }

    const note = $('#weather-note');
    if (note) {
      const parts = [];
      if (daily.source) parts.push(`날씨 데이터: ${daily.source}`);
      if (daily.date_label) parts.push(`${daily.date_label} 기준`);
      if (daily.generated_at_kst) parts.push(`기준 시각 ${daily.generated_at_kst}`);
      note.textContent = parts.join(' · ');
    }

    const summary = daily.summary || {};
    const banner = $('#summary-banner');
    if (banner) {
      banner.classList.remove('level-danger', 'level-warn', 'level-good');
      banner.classList.add(`level-${summary.level || 'good'}`);
      const icon = $('.summary-icon', banner);
      if (icon) icon.textContent = SUMMARY_ICONS[summary.rule] || '🌡️';
      const headline = $('.summary-headline', banner);
      if (headline) headline.textContent = summary.headline || '오늘의 주행 컨디션';
      const tip = $('.summary-tip', banner);
      if (tip) tip.textContent = summary.tip || '';
    }

    const grid = $('#city-grid');
    if (!grid) return;
    grid.textContent = '';

    const cities = Array.isArray(daily.cities) ? daily.cities : [];
    if (!cities.length) {
      grid.appendChild(el('p', 'empty-note', '도시별 날씨 데이터가 아직 없어요.'));
      return;
    }

    for (const city of cities) {
      const cur = city.current || {};
      const today = city.today || {};
      const card = el('article', `city-card level-${city.level || 'good'}`);

      const head = el('div', 'city-head');
      head.appendChild(el('h3', 'city-name', city.name || ''));
      const nowWeather = [cur.weather_icon, cur.weather_text].filter(Boolean).join(' ');
      head.appendChild(el('span', 'city-now-weather', nowWeather || ''));
      card.appendChild(head);

      const tempRow = el('div', 'city-temp-row');
      tempRow.appendChild(el('span', 'city-temp', `${fmtTempNumber(cur.temperature)}°C`));
      const feelsParts = [];
      if (Number.isFinite(Number(cur.apparent_temperature))) {
        feelsParts.push(`체감 ${fmtTempNumber(cur.apparent_temperature)}°C`);
      }
      if (Number.isFinite(Number(cur.wind_speed))) {
        feelsParts.push(`바람 ${fmtSpeed(cur.wind_speed)}km/h`);
      }
      tempRow.appendChild(el('span', 'city-feels', feelsParts.join(' · ')));
      card.appendChild(tempRow);

      const stats = el('dl', 'city-stats');
      const statItems = [
        ['최저', `${fmtTempNumber(today.temp_min)}°C`],
        ['최고', `${fmtTempNumber(today.temp_max)}°C`],
        [
          '강수확률',
          `${Number.isFinite(Number(today.precipitation_probability_max))
            ? Math.round(Number(today.precipitation_probability_max))
            : 0}%`,
        ],
      ];
      for (const [label, value] of statItems) {
        const wrap = el('div');
        wrap.appendChild(el('dt', null, label));
        wrap.appendChild(el('dd', null, value));
        stats.appendChild(wrap);
      }
      card.appendChild(stats);

      const tip = el('p', 'city-tip');
      tip.appendChild(el('strong', null, city.headline || ''));
      tip.appendChild(document.createTextNode(city.tip || ''));
      card.appendChild(tip);

      grid.appendChild(card);
    }
  }

  function renderDailyError() {
    const banner = $('#summary-banner');
    if (banner) {
      banner.classList.remove('level-danger', 'level-warn', 'level-good');
      banner.classList.add('level-warn');
      const icon = $('.summary-icon', banner);
      if (icon) icon.textContent = '⚠️';
      const headline = $('.summary-headline', banner);
      if (headline) headline.textContent = '날씨 데이터를 불러오지 못했어요';
      const tip = $('.summary-tip', banner);
      if (tip) tip.textContent = '잠시 후 새로고침해 주세요. 데이터는 매일 06:00 KST에 자동 갱신됩니다.';
    }
    const dateBadge = $('#date-badge');
    if (dateBadge && !dateBadge.dataset.loaded) {
      dateBadge.textContent = '📅 날짜 확인 불가';
    }
    const grid = $('#city-grid');
    if (grid) {
      grid.textContent = '';
      grid.appendChild(el('p', 'empty-note', '날씨 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'));
    }
  }

  /* ---------- 핫딜 ---------- */

  function renderDealFilters(categories) {
    const bar = $('#deal-filters');
    if (!bar) return;
    bar.textContent = '';

    for (const category of categories) {
      const isActive = category === state.activeCategory;
      const btn = el('button', `filter-chip${isActive ? ' is-active' : ''}`, category);
      btn.type = 'button';
      btn.dataset.category = category;
      btn.setAttribute('aria-pressed', String(isActive));
      btn.addEventListener('click', () => {
        if (state.activeCategory === category) return;
        state.activeCategory = category;
        renderDealFilters(categories);
        renderDeals();
      });
      bar.appendChild(btn);
    }
  }

  function renderDeals() {
    const grid = $('#deal-grid');
    if (!grid) return;
    grid.textContent = '';

    const items = state.deals && Array.isArray(state.deals.items) ? state.deals.items : [];
    const filtered =
      state.activeCategory === CATEGORY_ALL
        ? items
        : items.filter((item) => item.tag === state.activeCategory);

    if (!filtered.length) {
      grid.appendChild(el('p', 'empty-note', '이 카테고리의 상품은 아직 준비 중이에요.'));
      return;
    }

    for (const item of filtered) {
      const card = el('article', 'deal-card');

      const top = el('div', 'deal-top');
      const tag = el('span', 'deal-tag', item.tag || '');
      tag.dataset.tag = item.tag || '';
      top.appendChild(tag);
      top.appendChild(el('span', 'deal-emoji', item.emoji || '🛒'));
      card.appendChild(top);

      card.appendChild(el('h3', 'deal-title', item.title || ''));

      const priceRow = el('div', 'deal-price-row');
      priceRow.appendChild(el('strong', 'deal-price', item.price || ''));
      if (item.badge) priceRow.appendChild(el('span', 'deal-badge', item.badge));
      card.appendChild(priceRow);

      const link = el('a', 'deal-link');
      link.href = item.url || '#';
      link.target = '_blank';
      link.rel = 'noopener noreferrer sponsored';
      link.appendChild(document.createTextNode('쿠팡에서 확인하기'));
      const arrow = el('span', 'deal-link-arrow', '↗');
      arrow.setAttribute('aria-hidden', 'true');
      link.appendChild(arrow);
      card.appendChild(link);

      grid.appendChild(card);
    }
  }

  function renderDealsData(deals) {
    state.deals = deals;

    const itemTags = [...new Set((deals.items || []).map((item) => item.tag).filter(Boolean))];
    const categories =
      Array.isArray(deals.categories) && deals.categories.length
        ? deals.categories
        : [CATEGORY_ALL, ...itemTags];

    if (!categories.includes(state.activeCategory)) state.activeCategory = CATEGORY_ALL;

    renderDealFilters(categories);
    renderDeals();
  }

  function renderDealsError() {
    const grid = $('#deal-grid');
    if (!grid) return;
    grid.textContent = '';
    grid.appendChild(el('p', 'empty-note', '핫딜 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'));
  }

  /* ---------- 유류비·배달 실수익 계산기 ---------- */

  function readNumber(id) {
    const input = document.getElementById(id);
    if (!input) return 0;
    const value = Number(String(input.value).replace(/,/g, ''));
    if (!Number.isFinite(value) || value < 0) return 0;
    return value;
  }

  function computeCalc() {
    const mode = state.calcMode;
    const count = readNumber(CALC_FIELDS.count);
    const unitPrice = readNumber(CALC_FIELDS.unitPrice);
    const directRevenue = readNumber(CALC_FIELDS.revenue);
    const distance = readNumber(CALC_FIELDS.distance);
    const efficiency = readNumber(CALC_FIELDS.efficiency);
    const fuelPrice = readNumber(CALC_FIELDS.fuelPrice);

    const revenue = mode === 'unit' ? count * unitPrice : directRevenue;
    const liters = efficiency > 0 ? distance / efficiency : 0;
    const fuelCost = fuelPrice > 0 ? liters * fuelPrice : 0;
    const net = revenue - fuelCost;
    const perDelivery = mode === 'unit' && count > 0 ? net / count : null;
    const ratio = revenue > 0 ? (fuelCost / revenue) * 100 : null;

    return { mode, count, revenue, liters, fuelCost, net, perDelivery, ratio };
  }

  function renderCalc() {
    const result = computeCalc();

    const netEl = $('#result-net');
    if (netEl) {
      netEl.textContent = fmtWon(result.net);
      netEl.classList.toggle('is-negative', result.net < 0);
    }
    const revenueEl = $('#result-revenue');
    if (revenueEl) revenueEl.textContent = fmtWon(result.revenue);
    const fuelEl = $('#result-fuel');
    if (fuelEl) fuelEl.textContent = fmtWon(result.fuelCost);
    const perDeliveryEl = $('#result-per-delivery');
    if (perDeliveryEl) {
      perDeliveryEl.textContent = result.perDelivery === null ? '—' : fmtWon(result.perDelivery);
    }
    const ratioEl = $('#result-ratio');
    if (ratioEl) ratioEl.textContent = result.ratio === null ? '—' : `${result.ratio.toFixed(1)}%`;

    const subEl = $('#result-sub');
    if (subEl) {
      if (result.mode === 'unit' && result.count > 0) {
        subEl.textContent = `총 매출 ${fmtWon(result.revenue)} − 유류비 ${fmtWon(
          result.fuelCost
        )} · ${Math.round(result.count)}건 기준`;
      } else if (result.liters > 0) {
        subEl.textContent = `총 매출 ${fmtWon(result.revenue)} − 유류비 ${fmtWon(
          result.fuelCost
        )} (약 ${result.liters.toFixed(1)}L)`;
      } else {
        subEl.textContent = '매출에서 유류비를 뺀 금액';
      }
    }
  }

  function applyCalcModeUI() {
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      const active = btn.dataset.mode === state.calcMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-mode-field]').forEach((field) => {
      field.hidden = field.dataset.modeField !== state.calcMode;
    });
  }

  function loadCalcState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      const merged = { ...DEFAULTS };
      if (parsed && typeof parsed === 'object') {
        if (parsed.mode === 'unit' || parsed.mode === 'total') merged.mode = parsed.mode;
        for (const key of Object.keys(DEFAULTS)) {
          if (key === 'mode') continue;
          const value = Number(parsed[key]);
          if (Number.isFinite(value) && value >= 0) merged[key] = value;
        }
      }
      return merged;
    } catch (error) {
      return { ...DEFAULTS };
    }
  }

  function saveCalcState() {
    try {
      const data = {
        mode: state.calcMode,
        count: readNumber(CALC_FIELDS.count),
        unitPrice: readNumber(CALC_FIELDS.unitPrice),
        revenue: readNumber(CALC_FIELDS.revenue),
        distance: readNumber(CALC_FIELDS.distance),
        efficiency: readNumber(CALC_FIELDS.efficiency),
        fuelPrice: readNumber(CALC_FIELDS.fuelPrice),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      /* 저장소를 쓸 수 없어도 계산은 계속 동작한다 */
    }
  }

  function initCalculator() {
    const saved = loadCalcState();
    state.calcMode = saved.mode;

    for (const [key, id] of Object.entries(CALC_FIELDS)) {
      const input = document.getElementById(id);
      if (input) input.value = String(saved[key]);
    }
    applyCalcModeUI();

    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.mode;
        if (next !== 'unit' && next !== 'total') return;
        if (next === state.calcMode) return;

        // 건수 × 단가 모드에서 총 매출 모드로 넘어갈 때 현재 매출을 미리 채워 준다.
        if (next === 'total') {
          const revenueInput = document.getElementById(CALC_FIELDS.revenue);
          if (revenueInput) {
            const count = readNumber(CALC_FIELDS.count);
            const unitPrice = readNumber(CALC_FIELDS.unitPrice);
            revenueInput.value = String(Math.round(count * unitPrice));
          }
        }

        state.calcMode = next;
        applyCalcModeUI();
        renderCalc();
        saveCalcState();
      });
    });

    document.querySelectorAll('.calc-card input[type="number"]').forEach((input) => {
      input.addEventListener('input', () => {
        renderCalc();
        saveCalcState();
      });
    });

    const resetBtn = $('#calc-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.calcMode = DEFAULTS.mode;
        for (const [key, id] of Object.entries(CALC_FIELDS)) {
          const input = document.getElementById(id);
          if (input) input.value = String(DEFAULTS[key]);
        }
        applyCalcModeUI();
        renderCalc();
        saveCalcState();
      });
    }

    renderCalc();
  }

  /* ---------- 부트 ---------- */

  function init() {
    initCalculator();

    const dailyPromise = fetchJson('./data/daily.json')
      .then((data) => {
        state.daily = data;
        renderDaily(data);
      })
      .catch((error) => {
        console.error('daily.json load failed', error);
        renderDailyError();
      });

    const dealsPromise = fetchJson('./data/deals.json')
      .then((data) => renderDealsData(data))
      .catch((error) => {
        console.error('deals.json load failed', error);
        renderDealsError();
      });

    Promise.allSettled([dailyPromise, dealsPromise]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
