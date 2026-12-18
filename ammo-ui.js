'use strict';

(function () {
  const STORAGE_KEY = 'erd.ammo.brigade5.v1';

  const UNITS = [
    { id: 'hq', name: 'سرية مقر اللواء' },
    { id: 'bn1', name: 'الفوج الأول' },
    { id: 'bn2', name: 'الفوج الثاني' },
    { id: 'bn3', name: 'الفوج الثالث' },
    { id: 'bn4', name: 'الفوج الرابع' },
  ];

  const DEFAULT_WEAPONS = [
    'عتاد بندقية كلاشنكوف',
    'عتاد بندقية VHS',
    'عتاد مسدس 9 ملم',
    'عتاد رشاش متوسط BKC 7.62 ملم',
    'صاروخ قاذفة RBG7 ملم دروع',
    'صاروخ قاذفة RBG7 ملم أشخاص',
    'عتاد قناص 7.62×54 ملم',
    'عتاد COOL 50',
    'عتاد رشاش 12.7 ملم',
    'عتاد رشاش أحادية 14.5 ملم',
    'قنبرة هاون 60 ملم متنوعة',
    'قنبرة هاون 82-81 ملم',
    'صاروخ مدفع SPG9',
    'رمان متنوع',
    'عتاد بمبكشن',
    'عتاد صاروخ مدفع 106',
    'عتاد MK19 40 ملم',
    'عتاد خرطوش',
  ];

  const OP_TYPES = {
    in: { label: 'وارد / إضافة', short: 'إضافة', sign: '+' },
    out: { label: 'منصرف / استهلاك', short: 'صرف', sign: '−' },
    set_actual: { label: 'تحديث الموجود (جرد)', short: 'تعديل موجود', sign: '=' },
    set_std: { label: 'تحديث القياسي', short: 'تعديل قياسي', sign: '≡' },
  };

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function todayISO() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function formatStamp(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()} / ${p(d.getMonth() + 1)} / ${p(d.getDate())}`;
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString('en-US');
  }

  function emptyCells() {
    const cells = {};
    for (const u of UNITS) cells[u.id] = { std: 0, act: 0 };
    return cells;
  }

  function createInitialState() {
    return {
      weapons: DEFAULT_WEAPONS.map((name, idx) => ({
        id: `w${idx + 1}`,
        name,
        cells: emptyCells(),
      })),
      log: [],
      updatedAt: null,
    };
  }

  function sanitizeNumber(v) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || !Array.isArray(raw.weapons) || raw.weapons.length === 0) {
        return createInitialState();
      }
      const weapons = raw.weapons
        .filter((w) => w && typeof w.id === 'string' && typeof w.name === 'string' && w.name.trim())
        .map((w) => {
          const cells = emptyCells();
          if (w.cells && typeof w.cells === 'object') {
            for (const u of UNITS) {
              const src = w.cells[u.id];
              if (src && typeof src === 'object') {
                cells[u.id] = {
                  std: sanitizeNumber(src.std),
                  act: sanitizeNumber(src.act),
                };
              }
            }
          }
          return { id: w.id, name: w.name.trim(), cells };
        });
      const log = Array.isArray(raw.log)
        ? raw.log.filter((item) => item && typeof item.id === 'string' && OP_TYPES[item.type])
        : [];
      return {
        weapons: weapons.length ? weapons : createInitialState().weapons,
        log,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
      };
    } catch {
      return createInitialState();
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  function calcMetrics(std, act) {
    const s = sanitizeNumber(std);
    const a = sanitizeNumber(act);
    const surplus = Math.max(0, a - s);
    const shortage = Math.max(0, s - a);
    const pct = s > 0 ? Math.round((a / s) * 100) : null;
    const pctClass = pct === null ? 'pct-na' : pct >= 90 ? 'pct-hi' : pct >= 60 ? 'pct-mid' : 'pct-low';
    return { std: s, act: a, surplus, shortage, pct, pctClass };
  }

  function weaponTotals(weapon, unitIds) {
    let std = 0;
    let act = 0;
    for (const id of unitIds) {
      std += sanitizeNumber(weapon.cells[id]?.std);
      act += sanitizeNumber(weapon.cells[id]?.act);
    }
    return calcMetrics(std, act);
  }

  function unitTotals(state, unitId) {
    let std = 0;
    let act = 0;
    for (const w of state.weapons) {
      std += sanitizeNumber(w.cells[unitId]?.std);
      act += sanitizeNumber(w.cells[unitId]?.act);
    }
    return calcMetrics(std, act);
  }

  function grandTotals(state, unitIds) {
    let std = 0;
    let act = 0;
    for (const w of state.weapons) {
      for (const id of unitIds) {
        std += sanitizeNumber(w.cells[id]?.std);
        act += sanitizeNumber(w.cells[id]?.act);
      }
    }
    return calcMetrics(std, act);
  }

  let cleanupActive = () => {};

  function icoSvg(name) {
    return `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  }

  window.destroyAmmoBoard = function () {
    cleanupActive();
  };

  window.mountAmmoBoard = function (container, dialog) {
    cleanupActive();
    const state = loadState();
    let unitFilter = 'all';
    let searchQuery = '';
    let showLog = false;
    let flashTarget = null;
    let toastTimer = null;
    let modalOpen = false;
    let editingCell = null;

    const root = document.createElement('div');
    root.className = 'ammoWrap';
    container.append(root);

    function visibleUnits() {
      return unitFilter === 'all' ? UNITS : UNITS.filter((u) => u.id === unitFilter);
    }

    function showToast(msg, isError = false) {
      const el = root.querySelector('.ammoToast');
      if (!el) return;
      clearTimeout(toastTimer);
      el.textContent = msg;
      el.classList.toggle('err', isError);
      el.hidden = false;
      toastTimer = setTimeout(() => {
        el.hidden = true;
      }, 3000);
    }

    function renderSummary(units) {
      const ids = units.map((u) => u.id);
      const tot = grandTotals(state, ids);
      return `
        <div class="ammoKpis">
          <div class="ammoKpi"><span>القياسي</span><strong>${fmtNum(tot.std)}</strong></div>
          <div class="ammoKpi"><span>الموجود</span><strong>${fmtNum(tot.act)}</strong></div>
          <div class="ammoKpi ok"><span>الزيادة</span><strong>${tot.surplus > 0 ? '+' + fmtNum(tot.surplus) : '0'}</strong></div>
          <div class="ammoKpi bad"><span>النقص</span><strong>${tot.shortage > 0 ? '−' + fmtNum(tot.shortage) : '0'}</strong></div>
          <div class="ammoKpi ${tot.pctClass}"><span>نسبة التكامل</span><strong>${tot.pct === null ? '—' : tot.pct + '%'}</strong></div>
        </div>
      `;
    }

    function renderTable() {
      const units = visibleUnits();
      const ids = units.map((u) => u.id);
      const q = searchQuery.trim().toLowerCase();
      const showTotalCol = units.length > 1;

      const filtered = state.weapons
        .map((w, idx) => ({ w, idx }))
        .filter(({ w }) => !q || w.name.toLowerCase().includes(q));

      const unitHeaders = units.map((u) => `<th colspan="5" class="unitHead">${esc(u.name)}</th>`).join('')
        + (showTotalCol ? '<th colspan="5" class="unitHead totalHead">المجموع</th>' : '');

      const subHeaders = units.map(() => `
        <th class="subHead">القياسي</th>
        <th class="subHead">موجود</th>
        <th class="subHead">زيادة</th>
        <th class="subHead">نقص</th>
        <th class="subHead">نسبة التكامل</th>
      `).join('') + (showTotalCol ? `
        <th class="subHead totalSub">القياسي</th>
        <th class="subHead totalSub">موجود</th>
        <th class="subHead totalSub">زيادة</th>
        <th class="subHead totalSub">نقص</th>
        <th class="subHead totalSub">التكامل</th>
      ` : '');

      const rowsHtml = filtered.length
        ? filtered.map(({ w, idx }) => {
            const unitCells = units.map((u) => {
              const cell = w.cells[u.id] || { std: 0, act: 0 };
              const m = calcMetrics(cell.std, cell.act);
              const flash = flashTarget && flashTarget.wId === w.id && flashTarget.uId === u.id ? ' flash' : '';
              return `
                <td class="num editable${flash}" data-edit="std" data-wid="${esc(w.id)}" data-uid="${esc(u.id)}" title="انقر لتعديل القياسي">${fmtNum(m.std)}</td>
                <td class="num editable${flash}" data-edit="act" data-wid="${esc(w.id)}" data-uid="${esc(u.id)}" title="انقر لتعديل الموجود">${fmtNum(m.act)}</td>
                <td class="num ${m.surplus > 0 ? 'val-ok' : 'val-zero'}">${m.surplus > 0 ? '+' + fmtNum(m.surplus) : '0'}</td>
                <td class="num ${m.shortage > 0 ? 'val-bad' : 'val-zero'}">${m.shortage > 0 ? '−' + fmtNum(m.shortage) : '0'}</td>
                <td class="num ${m.pctClass}">${m.pct === null ? '—' : m.pct + '%'}</td>
              `;
            }).join('');

            let totalCells = '';
            if (showTotalCol) {
              const wt = weaponTotals(w, ids);
              totalCells = `
                <td class="num totalCell">${fmtNum(wt.std)}</td>
                <td class="num totalCell">${fmtNum(wt.act)}</td>
                <td class="num totalCell ${wt.surplus > 0 ? 'val-ok' : 'val-zero'}">${wt.surplus > 0 ? '+' + fmtNum(wt.surplus) : '0'}</td>
                <td class="num totalCell ${wt.shortage > 0 ? 'val-bad' : 'val-zero'}">${wt.shortage > 0 ? '−' + fmtNum(wt.shortage) : '0'}</td>
                <td class="num totalCell ${wt.pctClass}">${wt.pct === null ? '—' : wt.pct + '%'}</td>
              `;
            }

            return `
              <tr>
                <td class="fixIdx">${idx + 1}</td>
                <td class="fixName">${esc(w.name)}</td>
                ${unitCells}
                ${totalCells}
              </tr>
            `;
          }).join('')
        : `<tr><td colspan="${2 + (units.length + (showTotalCol ? 1 : 0)) * 5}" class="ammoEmpty">ماكو نتائج مطابقة للبحث.</td></tr>`;

      const footUnits = units.map((u) => {
        const ut = unitTotals(state, u.id);
        return `
          <td class="num">${fmtNum(ut.std)}</td>
          <td class="num">${fmtNum(ut.act)}</td>
          <td class="num ${ut.surplus > 0 ? 'val-ok' : 'val-zero'}">${ut.surplus > 0 ? '+' + fmtNum(ut.surplus) : '0'}</td>
          <td class="num ${ut.shortage > 0 ? 'val-bad' : 'val-zero'}">${ut.shortage > 0 ? '−' + fmtNum(ut.shortage) : '0'}</td>
          <td class="num ${ut.pctClass}">${ut.pct === null ? '—' : ut.pct + '%'}</td>
        `;
      }).join('');

      let footGrand = '';
      if (showTotalCol) {
        const gt = grandTotals(state, ids);
        footGrand = `
          <td class="num totalCell">${fmtNum(gt.std)}</td>
          <td class="num totalCell">${fmtNum(gt.act)}</td>
          <td class="num totalCell ${gt.surplus > 0 ? 'val-ok' : 'val-zero'}">${gt.surplus > 0 ? '+' + fmtNum(gt.surplus) : '0'}</td>
          <td class="num totalCell ${gt.shortage > 0 ? 'val-bad' : 'val-zero'}">${gt.shortage > 0 ? '−' + fmtNum(gt.shortage) : '0'}</td>
          <td class="num totalCell ${gt.pctClass}">${gt.pct === null ? '—' : gt.pct + '%'}</td>
        `;
      }

      return `
        <div class="ammoScroll">
          <table class="ammoTable">
            <thead>
              <tr>
                <th rowspan="2" class="fixIdx headFix">ت</th>
                <th rowspan="2" class="fixName headFix">نوع السلاح</th>
                ${unitHeaders}
              </tr>
              <tr>${subHeaders}</tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
            <tfoot>
              <tr>
                <td class="fixIdx footFix">—</td>
                <td class="fixName footFix">الإجمالي</td>
                ${footUnits}
                ${footGrand}
              </tr>
            </tfoot>
          </table>
        </div>
      `;
    }

    function renderLogPanel() {
      if (!showLog) return '';
      const items = state.log.length
        ? state.log.map((op) => {
            const wName = state.weapons.find((w) => w.id === op.weaponId)?.name || op.weaponName || '—';
            const uName = UNITS.find((u) => u.id === op.unitId)?.name || '—';
            const meta = OP_TYPES[op.type] || { short: op.type, sign: '' };
            return `
              <div class="ammoLogRow">
                <div class="ammoLogMain">
                  <span class="ammoBadge type-${esc(op.type)}">${esc(meta.short)}</span>
                  <strong>${esc(wName)}</strong>
                  <span class="ammoLogUnit">${esc(uName)}</span>
                </div>
                <div class="ammoLogVals">
                  <span>الكمية: <b>${esc(meta.sign)}${fmtNum(op.qty)}</b></span>
                  <span>(${fmtNum(op.prevVal)} ← ${fmtNum(op.nextVal)})</span>
                  <span class="ammoLogDate">${esc(op.date || formatStamp(op.at))}</span>
                  ${op.note ? `<span class="ammoLogNote">${esc(op.note)}</span>` : ''}
                </div>
                <button type="button" class="ammoUndoBtn" data-undo="${esc(op.id)}" title="تراجع وحذف هذه العملية">${icoSvg('rotate-ccw')}<span>تراجع</span></button>
              </div>
            `;
          }).join('')
        : '<div class="ammoEmpty">لا توجد عمليات مسجّلة لحد الآن. اضغط «إضافة عملية» لتسجيل أول حركة.</div>';

      return `
        <div class="ammoLogPanel">
          <div class="ammoLogHead">
            <h3>${icoSvg('clipboard-list')}سجل العمليات (${state.log.length})</h3>
            <button type="button" class="ammoIconBtn" data-action="close-log" aria-label="إغلاق السجل">${icoSvg('x')}</button>
          </div>
          <div class="ammoLogBody">${items}</div>
        </div>
      `;
    }

    function render() {
      const units = visibleUnits();
      const filterChips = [
        `<button type="button" class="ammoChip" data-unit="all" aria-pressed="${unitFilter === 'all'}">الكل (${UNITS.length})</button>`,
        ...UNITS.map((u) => `<button type="button" class="ammoChip" data-unit="${esc(u.id)}" aria-pressed="${unitFilter === u.id}">${esc(u.name)}</button>`),
      ].join('');

      root.innerHTML = `
        <div class="ammoHeader">
          <div class="ammoTitleBlock">
            <div class="ammoBadgeSeal">${icoSvg('boxes')}</div>
            <div>
              <h3 class="ammoBoardTitle">موقف الأعتدة — لواء الرد السريع الخامس</h3>
              <p class="ammoBoardSub">آخر تحديث: <b dir="ltr">${state.updatedAt ? esc(formatDateTime(state.updatedAt)) : 'لم يُحدَّث بعد'}</b></p>
            </div>
          </div>
          <div class="ammoActions">
            <button type="button" class="ammoPrimaryBtn" data-action="open-op">${icoSvg('plus')}<span>إضافة عملية</span></button>
            <button type="button" class="ammoGhostBtn" data-action="toggle-log" aria-pressed="${showLog}">${icoSvg('clipboard-list')}<span>السجل</span><b class="ammoCount">${state.log.length}</b></button>
            <button type="button" class="ammoGhostBtn" data-action="print" title="طباعة الجدول">${icoSvg('file-text')}<span>طباعة</span></button>
          </div>
        </div>

        ${renderSummary(units)}

        <div class="ammoToolbar">
          <div class="ammoFilters" role="group" aria-label="تصفية حسب الوحدة">${filterChips}</div>
          <label class="ammoSearch">
            <input type="search" id="ammoSearchInput" placeholder="ابحث باسم السلاح أو العتاد…" value="${esc(searchQuery)}">
          </label>
        </div>

        ${renderLogPanel()}
        <div class="ammoTableZone">${renderTable()}</div>

        <div class="ammoFoot">
          <span>آخر تحديث: <b dir="ltr">${state.updatedAt ? esc(formatStamp(state.updatedAt)) : '202_ / __ / __'}</b></span>
        </div>

        <div class="ammoToast" role="status" hidden></div>
        <div class="ammoOpOverlay" hidden></div>
      `;

      const searchEl = root.querySelector('#ammoSearchInput');
      if (searchEl) {
        searchEl.oninput = (e) => {
          searchQuery = e.target.value;
          const zone = root.querySelector('.ammoTableZone');
          if (zone) zone.innerHTML = renderTable();
        };
      }

      if (flashTarget) {
        setTimeout(() => {
          flashTarget = null;
        }, 1200);
      }
    }

    function openOpModal(defaults = {}) {
      const overlay = root.querySelector('.ammoOpOverlay');
      if (!overlay) return;
      modalOpen = true;
      let opType = defaults.type || 'in';
      let unitId = defaults.unitId || (unitFilter !== 'all' ? unitFilter : UNITS[0].id);
      let weaponId = defaults.weaponId || state.weapons[0].id;
      let addingNewWeapon = false;

      function computePreview(qtyRaw) {
        const w = state.weapons.find((x) => x.id === weaponId);
        const cur = w ? (w.cells[unitId] || { std: 0, act: 0 }) : { std: 0, act: 0 };
        const qty = sanitizeNumber(qtyRaw);
        let nextStd = cur.std;
        let nextAct = cur.act;
        if (opType === 'in') nextAct = cur.act + qty;
        else if (opType === 'out') nextAct = Math.max(0, cur.act - qty);
        else if (opType === 'set_actual') nextAct = qty;
        else if (opType === 'set_std') nextStd = qty;
        const m = calcMetrics(nextStd, nextAct);
        return { cur, nextStd, nextAct, m };
      }

      function renderOverlay() {
        const weaponOpts = state.weapons
          .map((w, i) => `<option value="${esc(w.id)}" ${w.id === weaponId ? 'selected' : ''}>${i + 1}. ${esc(w.name)}</option>`)
          .join('');
        const unitOpts = UNITS
          .map((u) => `<option value="${esc(u.id)}" ${u.id === unitId ? 'selected' : ''}>${esc(u.name)}</option>`)
          .join('');

        overlay.hidden = false;
        overlay.innerHTML = `
          <form class="ammoOpCard" id="ammoOpForm" autocomplete="off">
            <div class="ammoOpHead">
              <div>
                <h4>${icoSvg('plus')}إضافة عملية جديدة</h4>
                <p>سجّل حركة العتاد وسيُحدَّث الجدول والنسبة تلقائياً</p>
              </div>
              <button type="button" class="ammoIconBtn" data-op-close aria-label="إغلاق">${icoSvg('x')}</button>
            </div>

            <div class="ammoOpTypes" role="group" aria-label="نوع العملية">
              ${Object.entries(OP_TYPES).map(([k, v]) => `
                <button type="button" class="ammoTypeBtn type-${k}" data-op-type="${k}" aria-pressed="${opType === k}">
                  <b>${v.sign}</b><span>${esc(v.label)}</span>
                </button>
              `).join('')}
            </div>

            <div class="ammoFormGrid">
              <label class="ammoField">
                <span>الوحدة</span>
                <select name="unitId" id="opUnit">${unitOpts}</select>
              </label>

              <label class="ammoField">
                <span>التاريخ</span>
                <input type="date" name="date" id="opDate" value="${todayISO()}">
              </label>

              <label class="ammoField span2">
                <div class="ammoFieldTop">
                  <span>نوع السلاح / العتاد</span>
                  <button type="button" class="ammoLinkBtn" id="toggleNewWeapon">${addingNewWeapon ? 'اختيار من القائمة' : '+ إضافة نوع سلاح جديد'}</button>
                </div>
                ${addingNewWeapon
                  ? '<input type="text" name="newWeapon" id="opNewWeapon" maxlength="80" placeholder="مثلاً: عتاد هاون 120 ملم" required>'
                  : `<select name="weaponId" id="opWeapon">${weaponOpts}</select>`
                }
              </label>

              <label class="ammoField">
                <span id="opQtyLabel">${opType === 'set_std' ? 'الكمية القياسية الجديدة' : opType === 'set_actual' ? 'الكمية الموجودة الجديدة' : 'الكمية'}</span>
                <input type="number" name="qty" id="opQty" min="0" step="1" inputmode="numeric" placeholder="0" required>
              </label>

              <label class="ammoField">
                <span>ملاحظة / رقم المستند (اختياري)</span>
                <input type="text" name="note" id="opNote" maxlength="120" placeholder="مثلاً: مستند صرف 142">
              </label>
            </div>

            <div class="ammoPreview" id="opPreview"></div>
            <div class="ammoOpError" id="opError" hidden></div>

            <div class="ammoOpFoot">
              <button type="submit" class="ammoPrimaryBtn">${icoSvg('shield-check')}<span>حفظ العملية</span></button>
              <button type="button" class="ammoGhostBtn" data-op-close>إلغاء</button>
            </div>
          </form>
        `;

        const form = overlay.querySelector('#ammoOpForm');
        const qtyInput = overlay.querySelector('#opQty');
        const previewEl = overlay.querySelector('#opPreview');
        const errEl = overlay.querySelector('#opError');

        function updatePreview() {
          if (addingNewWeapon) {
            const q = sanitizeNumber(qtyInput.value);
            const std = opType === 'set_std' ? q : 0;
            const act = opType === 'in' || opType === 'set_actual' ? q : 0;
            const m = calcMetrics(std, act);
            previewEl.innerHTML = `<span>بعد الحفظ (سلاح جديد):</span> <b>القياسي ${fmtNum(m.std)}</b> · <b>الموجود ${fmtNum(m.act)}</b> · <b>التكامل ${m.pct === null ? '—' : m.pct + '%'}</b>`;
            return;
          }
          const { cur, nextStd, nextAct, m } = computePreview(qtyInput.value);
          if (opType === 'set_std') {
            previewEl.innerHTML = `<span>القياسي:</span> ${fmtNum(cur.std)} ← <b>${fmtNum(nextStd)}</b> · <span>الموجود:</span> <b>${fmtNum(nextAct)}</b> · <span class="${m.pctClass}">التكامل: ${m.pct === null ? '—' : m.pct + '%'}</span>`;
          } else {
            previewEl.innerHTML = `<span>القياسي:</span> <b>${fmtNum(nextStd)}</b> · <span>الموجود:</span> ${fmtNum(cur.act)} ← <b>${fmtNum(nextAct)}</b> · <span class="${m.pctClass}">التكامل: ${m.pct === null ? '—' : m.pct + '%'}</span>`;
          }
        }

        updatePreview();
        qtyInput.oninput = updatePreview;
        overlay.querySelector('#opUnit').onchange = (e) => {
          unitId = e.target.value;
          updatePreview();
        };
        const wpSel = overlay.querySelector('#opWeapon');
        if (wpSel) {
          wpSel.onchange = (e) => {
            weaponId = e.target.value;
            updatePreview();
          };
        }
        overlay.querySelector('#toggleNewWeapon').onclick = () => {
          addingNewWeapon = !addingNewWeapon;
          renderOverlay();
          const target = overlay.querySelector(addingNewWeapon ? '#opNewWeapon' : '#opQty');
          target?.focus();
        };
        overlay.querySelectorAll('[data-op-type]').forEach((btn) => {
          btn.onclick = () => {
            opType = btn.dataset.opType;
            overlay.querySelectorAll('[data-op-type]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.opType === opType)));
            const lbl = overlay.querySelector('#opQtyLabel');
            if (lbl) lbl.textContent = opType === 'set_std' ? 'الكمية القياسية الجديدة' : opType === 'set_actual' ? 'الكمية الموجودة الجديدة' : 'الكمية';
            updatePreview();
          };
        });
        overlay.querySelectorAll('[data-op-close]').forEach((btn) => {
          btn.onclick = closeOpModal;
        });

        form.onsubmit = (e) => {
          e.preventDefault();
          errEl.hidden = true;
          const rawQty = qtyInput.value.trim();
          if (rawQty === '' || Number.isNaN(Number(rawQty)) || Number(rawQty) < 0) {
            errEl.textContent = 'يرجى إدخال كمية صحيحة (0 أو أكثر).';
            errEl.hidden = false;
            qtyInput.focus();
            return;
          }
          const qty = sanitizeNumber(rawQty);
          const date = overlay.querySelector('#opDate').value || todayISO();
          const note = overlay.querySelector('#opNote').value.trim();

          let targetWeapon;
          if (addingNewWeapon) {
            const newName = overlay.querySelector('#opNewWeapon').value.trim();
            if (!newName) {
              errEl.textContent = 'اكتب اسم السلاح أو العتاد الجديد.';
              errEl.hidden = false;
              return;
            }
            targetWeapon = {
              id: 'w_' + Date.now().toString(36),
              name: newName,
              cells: emptyCells(),
            };
            state.weapons.push(targetWeapon);
            weaponId = targetWeapon.id;
          } else {
            targetWeapon = state.weapons.find((w) => w.id === weaponId);
          }

          if (!targetWeapon) return;
          const cell = targetWeapon.cells[unitId] || (targetWeapon.cells[unitId] = { std: 0, act: 0 });
          const field = opType === 'set_std' ? 'std' : 'act';
          const prevVal = sanitizeNumber(cell[field]);
          let nextVal = prevVal;
          if (opType === 'in') nextVal = prevVal + qty;
          else if (opType === 'out') {
            if (qty > prevVal) {
              errEl.textContent = `الموجود الحالي (${fmtNum(prevVal)}) أقل من الكمية المصروفة (${fmtNum(qty)}).`;
              errEl.hidden = false;
              return;
            }
            nextVal = prevVal - qty;
          } else if (opType === 'set_actual' || opType === 'set_std') {
            nextVal = qty;
          }

          cell[field] = nextVal;
          const nowISO = new Date().toISOString();
          state.updatedAt = nowISO;
          state.log.unshift({
            id: 'op_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
            at: nowISO,
            date,
            unitId,
            weaponId: targetWeapon.id,
            weaponName: targetWeapon.name,
            type: opType,
            field,
            qty,
            prevVal,
            nextVal,
            note,
          });
          if (state.log.length > 200) state.log.length = 200;

          const ok = saveState(state);
          flashTarget = { wId: targetWeapon.id, uId: unitId };
          closeOpModal();
          render();
          showToast(ok ? 'تم حفظ العملية وتحديث الجدول' : 'تم التحديث (تعذّر الحفظ بالمتصفّح)', !ok);
        };

        overlay.onclick = (e) => {
          if (e.target === overlay) closeOpModal();
        };
      }

      renderOverlay();
      overlay.querySelector('#opQty')?.focus();
    }

    function closeOpModal() {
      modalOpen = false;
      const overlay = root.querySelector('.ammoOpOverlay');
      if (overlay) {
        overlay.hidden = true;
        overlay.innerHTML = '';
      }
    }

    function startInlineEdit(td) {
      if (editingCell) return;
      const field = td.dataset.edit;
      const wId = td.dataset.wid;
      const uId = td.dataset.uid;
      const weapon = state.weapons.find((w) => w.id === wId);
      if (!weapon) return;
      const cell = weapon.cells[uId] || (weapon.cells[uId] = { std: 0, act: 0 });
      const prevVal = sanitizeNumber(cell[field]);

      editingCell = td;
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.step = '1';
      input.inputMode = 'numeric';
      input.className = 'ammoCellInput';
      input.value = String(prevVal);
      td.innerHTML = '';
      td.append(input);
      input.focus();
      input.select();

      let done = false;
      function finish(commit) {
        if (done) return;
        done = true;
        editingCell = null;
        if (!commit) {
          render();
          return;
        }
        const nextVal = sanitizeNumber(input.value);
        if (nextVal !== prevVal) {
          cell[field] = nextVal;
          const nowISO = new Date().toISOString();
          state.updatedAt = nowISO;
          state.log.unshift({
            id: 'op_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
            at: nowISO,
            date: todayISO(),
            unitId: uId,
            weaponId: wId,
            weaponName: weapon.name,
            type: field === 'std' ? 'set_std' : 'set_actual',
            field,
            qty: nextVal,
            prevVal,
            nextVal,
            note: 'تعديل مباشر',
          });
          if (state.log.length > 200) state.log.length = 200;
          saveState(state);
          flashTarget = { wId, uId };
          render();
          showToast('تم تحديث القيمة');
        } else {
          render();
        }
      }

      input.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        }
      };
      input.onblur = () => finish(true);
    }

    function onRootClick(e) {
      const btn = e.target.closest('button');
      if (btn) {
        const act = btn.dataset.action;
        if (act === 'open-op') return openOpModal();
        if (act === 'toggle-log') {
          showLog = !showLog;
          render();
          return;
        }
        if (act === 'close-log') {
          showLog = false;
          render();
          return;
        }
        if (act === 'print') {
          window.print();
          return;
        }
        if (btn.dataset.unit) {
          unitFilter = btn.dataset.unit;
          render();
          return;
        }
        if (btn.dataset.undo) {
          const opId = btn.dataset.undo;
          const idx = state.log.findIndex((o) => o.id === opId);
          if (idx === -1) return;
          const op = state.log[idx];
          const w = state.weapons.find((x) => x.id === op.weaponId);
          if (w && w.cells[op.unitId]) {
            const field = op.field || (op.type === 'set_std' ? 'std' : 'act');
            w.cells[op.unitId][field] = sanitizeNumber(op.prevVal);
          }
          state.log.splice(idx, 1);
          state.updatedAt = state.log[0]?.at || null;
          saveState(state);
          flashTarget = { wId: op.weaponId, uId: op.unitId };
          render();
          showToast('تم التراجع عن العملية');
          return;
        }
      }

      const td = e.target.closest('td.editable');
      if (td && !modalOpen) {
        startInlineEdit(td);
      }
    }

    function onDialogCancel(e) {
      if (modalOpen) {
        e.preventDefault();
        closeOpModal();
      } else if (showLog) {
        e.preventDefault();
        showLog = false;
        render();
      }
    }

    root.addEventListener('click', onRootClick);
    dialog.addEventListener('cancel', onDialogCancel);

    cleanupActive = () => {
      clearTimeout(toastTimer);
      root.removeEventListener('click', onRootClick);
      dialog.removeEventListener('cancel', onDialogCancel);
      root.remove();
      cleanupActive = () => {};
    };

    render();
  };
})();
