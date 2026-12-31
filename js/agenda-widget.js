/**
 * HEAD BRAND PARTNER — Widget de Turnero Online (Presencia Local 3 pasos / Home General 4 pasos)
 * - Modo 'presencia-local': saltea selección de motivo (Demo Presencia Local 20 min pre-asignado)
 *   1. Día y hora → 2. Tus datos → 3. Listo
 * - Modo 'general' (Home de la agencia):
 *   1. Motivo → 2. Día y hora → 3. Tus datos → 4. Listo
 * - Bloquea feriados nacionales de Argentina y garantiza anticipación mínima de 2-3 horas
 * - Oculta selector de asesor para tráfico frío (solo visible en links de referidos ?asesor= / ?ref=)
 */

class HbpBookingWidget {
  constructor(rootEl, options = {}) {
    this.root = rootEl;
    this.store = window.hbpAgendaStore;
    this.instanceId = options.instanceId || ('hbpW' + Math.floor(Math.random() * 10000));
    this.mode = options.mode === 'presencia-local' ? 'presencia-local' : 'general';
    this.isPresenciaLocal = this.mode === 'presencia-local';
    this.defaultServiceId = options.defaultServiceId || 'demo-presencia-local';
    this.onStepChange = typeof options.onStepChange === 'function' ? options.onStepChange : null;
    this.onClose = typeof options.onClose === 'function' ? options.onClose : null;

    // Etapas según el modo
    this.stages = this.isPresenciaLocal
      ? ['datetime', 'details', 'confirm']
      : ['service', 'datetime', 'details', 'confirm'];

    this.stepIndex = 0; // índice 0-based en this.stages
    this.selectedServiceId = this.defaultServiceId;

    // Selector de asesor: oculto por defecto para tráfico frío, visible solo con ?asesor= o ?ref=
    const urlParams = new URLSearchParams(window.location.search);
    const paramAdvisor = (urlParams.get('asesor') || '').trim();
    const hasReferralParam = Boolean(paramAdvisor || urlParams.get('ref'));
    this.showAdvisorSelector = Boolean(options.showAdvisorSelector || hasReferralParam);

    const cfg = this.store.getConfig();
    const advisors = Array.isArray(cfg.advisors) && cfg.advisors.length
      ? cfg.advisors
      : ['Primer asesor disponible', 'Emiliano', 'Diego'];
    const matchedAdv = paramAdvisor
      ? advisors.find(a => a.toLowerCase() === paramAdvisor.toLowerCase())
      : null;
    this.selectedAdvisor = matchedAdv || advisors[0] || 'Primer asesor disponible';

    this.selectedDateStr = null;
    this.selectedTimeSlot = null;

    // Datos del formulario (persistentes al volver atrás)
    this.clientName = '';
    this.businessName = '';
    this.clientPhone = '';
    this.clientEmail = '';
    this.socialOrGoogle = '';
    this.touchedFields = {};
    this.attemptedSubmit = false;
    this.isSubmitting = false;
    this.lastCreatedBooking = null;

    this.monthNames = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    this.monthShortUpper = [
      'ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN',
      'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'
    ];
    this.monthShortLower = [
      'ene', 'feb', 'mar', 'abr', 'may', 'jun',
      'jul', 'ago', 'sep', 'oct', 'nov', 'dic'
    ];
    this.dayNamesFull = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    this.dayNamesShortUpper = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
    this.dayNamesShortLower = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

    this.mountShell();
    if (this.getCurrentStage() === 'datetime') {
      this.ensureDefaultAvailableDate();
    }
    this.render();

    // Sincronizar disponibilidad real del servidor PHP y cambios locales entre pestañas
    this.store.syncPublicFromServer().then((ok) => {
      if (ok && this.getCurrentStage() !== 'confirm') {
        if (this.getCurrentStage() === 'datetime') this.ensureDefaultAvailableDate();
        this.render();
      }
    });

    const syncAcrossWidgets = () => {
      if (!this.root || !this.root.isConnected) return;
      const stage = this.getCurrentStage();
      if (stage === 'datetime') {
        this.ensureDefaultAvailableDate();
        this.render();
      } else if (
        stage === 'details'
        && this.selectedDateStr
        && this.selectedTimeSlot
        && this.store.isSlotBooked(this.selectedDateStr, this.selectedTimeSlot)
      ) {
        this.selectedTimeSlot = null;
        this.stepIndex = this.stages.indexOf('datetime');
        this.ensureDefaultAvailableDate();
        this.render();
      }
    };

    window.addEventListener('storage', syncAcrossWidgets);
    window.addEventListener('hbp:agenda-updated', syncAcrossWidgets);
  }

  getCurrentStage() {
    return this.stages[this.stepIndex] || this.stages[0];
  }

  getTotalSteps() {
    return this.stages.length;
  }

  get step() {
    return this.stepIndex + 1;
  }

  set step(val) {
    const idx = Math.max(0, Math.min(this.stages.length - 1, Number(val) - 1));
    this.stepIndex = idx;
  }

  resetToStart() {
    this.stepIndex = 0;
    this.selectedTimeSlot = null;
    this.attemptedSubmit = false;
    this.touchedFields = {};
    this.lastCreatedBooking = null;
    if (this.getCurrentStage() === 'datetime') {
      this.ensureDefaultAvailableDate();
    }
    this.render();
  }

  resetToStep(stepNum = 1) {
    this.step = stepNum;
    if (this.getCurrentStage() === 'datetime') {
      this.ensureDefaultAvailableDate();
    }
    this.render();
  }

  getSelectedService() {
    const active = this.store.getActiveCallTypes();
    if (this.isPresenciaLocal) {
      const demo = active.find(s => s.id === 'demo-presencia-local')
        || this.store.getAllCallTypes().find(s => s.id === 'demo-presencia-local');
      if (demo) return demo;
    }
    return active.find(s => s.id === this.selectedServiceId) || active[0];
  }

  getFreeSlotsForDate(dateStr) {
    const cfg = this.store.getConfig();
    if (this.store.isDateBlocked(dateStr, cfg)) return [];
    const slots = this.store.getTimeSlots(cfg);
    // Garantizar al menos 2-3 horas de anticipación (mínimo 150 min) para armar la propuesta previa
    const minLeadFloor = this.isPresenciaLocal ? 150 : 120;
    return slots.filter(
      t => !this.store.isSlotBooked(dateStr, t)
        && !this.store.isSlotBlocked(dateStr, t, cfg)
        && !this.store.isSlotPast(dateStr, t, minLeadFloor)
    );
  }

  getAvailableDays(horizonDays = null) {
    const cfg = this.store.getConfig();
    const limitDays = horizonDays || Number(cfg.horizonDays) || 30;
    const result = [];
    const now = new Date();
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    for (let i = 0; i < limitDays; i++) {
      const dt = new Date(base);
      dt.setDate(base.getDate() + i);
      const dow = dt.getDay();
      if (!this.store.isWorkingDay(dow, cfg)) continue;

      const dateStr = this.store.formatDateIso(dt);
      if (this.store.isDateBlocked(dateStr, cfg)) continue;
      const freeSlots = this.getFreeSlotsForDate(dateStr);
      if (freeSlots.length === 0) continue;

      result.push({
        dateStr,
        monthIndex: dt.getMonth(),
        monthLabelUpper: this.monthShortUpper[dt.getMonth()],
        dayShortUpper: this.dayNamesShortUpper[dow],
        dayNum: dt.getDate(),
        freeSlots
      });
    }
    return result;
  }

  ensureDefaultAvailableDate() {
    const days = this.getAvailableDays();
    if (days.length === 0) {
      this.selectedDateStr = null;
      this.selectedTimeSlot = null;
      return days;
    }
    const existing = days.find(d => d.dateStr === this.selectedDateStr);
    if (!existing) {
      this.selectedDateStr = days[0].dateStr;
      this.selectedTimeSlot = null;
    } else if (this.selectedTimeSlot && !existing.freeSlots.includes(this.selectedTimeSlot)) {
      this.selectedTimeSlot = null;
    }
    return days;
  }

  formatDateLongEs(dateStr, capitalizeFirst = false) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const raw = `${this.dayNamesFull[dt.getDay()]} ${d} de ${this.monthNames[m - 1].toLowerCase()}`;
    return capitalizeFirst ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
  }

  formatDateCompactEs(dateStr, timeStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const base = `${this.dayNamesShortLower[dt.getDay()]}, ${d} ${this.monthShortLower[m - 1]}`;
    return timeStr ? `${base} · ${timeStr} hs` : base;
  }

  getFieldErrors() {
    const errors = {};
    if (this.clientName.trim().length < 2) {
      errors.name = 'Ingresá tu nombre para agendar.';
    }
    if (this.businessName.trim().length < 2) {
      errors.biz = 'Contanos cómo se llama tu negocio.';
    }
    if (this.clientPhone.replace(/\D/g, '').length < 7) {
      errors.phone = 'Ingresá un número de WhatsApp válido.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.clientEmail.trim())) {
      errors.email = 'Ingresá un email válido para recibir el link.';
    }
    return errors;
  }

  isDetailsValid() {
    return Object.keys(this.getFieldErrors()).length === 0;
  }

  mountShell() {
    const stepLabels = {
      service: 'Motivo',
      datetime: 'Día y hora',
      details: 'Tus datos',
      confirm: 'Listo'
    };

    const pillsHtml = this.stages.map((stage, idx) => `
      <button type="button" class="hbp-step-pill ${idx === 0 ? 'active' : ''}" data-step-idx="${idx}" ${idx > 0 ? 'disabled' : ''}>
        <span class="hbp-snum">${idx + 1}</span>
        <span class="hbp-slbl">${stepLabels[stage]}</span>
      </button>
    `).join('');

    this.root.innerHTML = `
      <div class="hbp-turnero-shell">
        <div class="hbp-stepper-bar">
          <span class="hbp-step-caption" data-el="caption"></span>
          <div class="hbp-stepper-pills" data-el="stepper" role="navigation" aria-label="Pasos de reserva">
            ${pillsHtml}
          </div>
        </div>

        <div class="hbp-turnero-body" data-el="body"></div>

        <div class="hbp-docked-bar" data-el="docked">
          <div class="hbp-docked-summary">
            <div class="hbp-docked-l1" data-el="line1"></div>
            <div class="hbp-docked-l2" data-el="line2"></div>
          </div>
          <div class="hbp-docked-actions">
            <button type="button" class="btn btn-secondary btn-sm hbp-btn-back" data-el="btnBack">← Atrás</button>
            <button type="button" class="btn btn-primary btn-sm hbp-btn-next" data-el="btnNext">
              <span data-el="btnNextText">Continuar</span>
              <span data-el="btnNextIcon">→</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.els = {
      caption: this.root.querySelector('[data-el="caption"]'),
      stepper: this.root.querySelector('[data-el="stepper"]'),
      body: this.root.querySelector('[data-el="body"]'),
      docked: this.root.querySelector('[data-el="docked"]'),
      line1: this.root.querySelector('[data-el="line1"]'),
      line2: this.root.querySelector('[data-el="line2"]'),
      btnBack: this.root.querySelector('[data-el="btnBack"]'),
      btnNext: this.root.querySelector('[data-el="btnNext"]'),
      btnNextText: this.root.querySelector('[data-el="btnNextText"]'),
      btnNextIcon: this.root.querySelector('[data-el="btnNextIcon"]')
    };

    this.els.stepper.querySelectorAll('.hbp-step-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        const targetIdx = Number(pill.getAttribute('data-step-idx'));
        if (targetIdx < this.stepIndex && this.getCurrentStage() !== 'confirm') {
          this.stepIndex = targetIdx;
          if (this.getCurrentStage() === 'datetime') this.ensureDefaultAvailableDate();
          this.render();
        }
      });
    });

    this.els.btnBack.addEventListener('click', () => {
      if (this.stepIndex > 0 && this.getCurrentStage() !== 'confirm') {
        this.stepIndex -= 1;
        if (this.getCurrentStage() === 'datetime') this.ensureDefaultAvailableDate();
        this.render();
      }
    });

    this.els.btnNext.addEventListener('click', () => {
      const stage = this.getCurrentStage();
      if (stage === 'service') {
        this.stepIndex += 1;
        this.ensureDefaultAvailableDate();
        this.render();
      } else if (stage === 'datetime') {
        if (!this.selectedDateStr || !this.selectedTimeSlot) return;
        this.stepIndex += 1;
        this.render();
      } else if (stage === 'details') {
        if (this.isSubmitting) return;
        this.attemptedSubmit = true;
        if (!this.isDetailsValid()) {
          this.syncInlineErrors(true);
          return;
        }
        this.submitBooking();
      }
    });
  }

  updateChrome() {
    const stage = this.getCurrentStage();
    const total = this.getTotalSteps();
    const currentNum = this.stepIndex + 1;
    const stageTitles = {
      service: 'Motivo',
      datetime: 'Día y horario',
      details: 'Tus datos',
      confirm: 'Confirmación'
    };

    this.els.caption.textContent = `Paso ${currentNum} de ${total} · ${stageTitles[stage]}`;

    this.els.stepper.querySelectorAll('.hbp-step-pill').forEach(pill => {
      const idx = Number(pill.getAttribute('data-step-idx'));
      const numEl = pill.querySelector('.hbp-snum');
      const isConfirm = stage === 'confirm';
      const done = isConfirm ? true : idx < this.stepIndex;
      const active = !isConfirm && idx === this.stepIndex;
      pill.classList.toggle('active', active);
      pill.classList.toggle('completed', done);
      pill.disabled = !done || isConfirm;
      if (numEl) numEl.textContent = done ? '✓' : String(idx + 1);
    });

    if (this.onStepChange) {
      this.onStepChange({
        stage,
        step: currentNum,
        total,
        mode: this.mode
      });
    }

    if (stage === 'confirm') {
      this.els.docked.style.display = 'none';
      return;
    }

    const cfg = this.store.getConfig();
    if (cfg.bookingEnabled === false) {
      this.els.docked.style.display = 'none';
      return;
    }

    this.els.docked.style.display = 'flex';

    const srv = this.getSelectedService();
    this.els.line1.innerHTML = `<strong>${this.store.escapeHtml(srv.shortName)}</strong> <span class="hbp-sep">·</span> <span>${this.store.escapeHtml(srv.duration)}</span> <span class="hbp-sep">·</span> <span class="hbp-free-tag">Gratis</span>`;

    if (this.selectedDateStr && this.selectedTimeSlot) {
      const advSuffix = this.showAdvisorSelector ? ` · ${this.selectedAdvisor}` : '';
      this.els.line2.textContent = `${this.formatDateCompactEs(this.selectedDateStr, this.selectedTimeSlot)}${advSuffix}`;
    } else if (stage === 'datetime') {
      this.els.line2.textContent = 'Elegí un horario para continuar';
    } else {
      const daysLbl = this.store.formatWorkingDaysSummary(cfg);
      this.els.line2.textContent = `${daysLbl} de ${cfg.startHour} a ${cfg.endHour} hs · Hora Argentina`;
    }

    this.els.btnBack.style.display = this.stepIndex > 0 ? 'inline-flex' : 'none';

    if (stage === 'service') {
      this.els.btnNextText.textContent = 'Elegir día y hora';
      this.els.btnNextIcon.textContent = '→';
      this.els.btnNext.disabled = false;
    } else if (stage === 'datetime') {
      this.els.btnNextText.textContent = 'Continuar a tus datos';
      this.els.btnNextIcon.textContent = '→';
      this.els.btnNext.disabled = !(this.selectedDateStr && this.selectedTimeSlot);
    } else if (stage === 'details') {
      this.els.btnNextText.textContent = this.isSubmitting
        ? 'Agendando...'
        : (this.isPresenciaLocal ? 'Confirmar mi demo' : 'Confirmar llamada');
      this.els.btnNextIcon.textContent = this.isSubmitting ? '' : '✓';
      this.els.btnNext.disabled = this.isSubmitting;
    }
  }

  render() {
    this.updateChrome();
    const cfg = this.store.getConfig();
    const stage = this.getCurrentStage();

    if (cfg.bookingEnabled === false && stage !== 'confirm') {
      const waUrl = `https://wa.me/${window.HBP_AGENDA_BRAND.whatsappRaw}?text=${encodeURIComponent('¡Hola Head Brand Partner! Quiero coordinar una llamada con el equipo.')}`;
      this.els.body.innerHTML = `
        <div class="hbp-empty-slots">
          <h4 style="margin:0 0 8px;color:#fff;">Agenda online pausada temporalmente</h4>
          <p style="margin:0 0 18px;">${this.store.escapeHtml(cfg.pausedMessage || 'Escribinos directo por WhatsApp para coordinar tu llamada.')}</p>
          <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-lg">
            <svg viewBox="0 0 24 24"><path d="M20.52 3.48A11.9 11.9 0 0 0 12.06 0C5.45 0 .09 5.36.09 11.97c0 2.11.55 4.17 1.6 5.99L0 24l6.23-1.63a11.9 11.9 0 0 0 5.83 1.51h.01c6.61 0 11.97-5.36 11.97-11.97 0-3.2-.12-6.22-3.52-8.43zM12.06 21.88h-.01c-1.8 0-3.56-.48-5.1-1.39l-.37-.22-3.79.99 1.01-3.69-.24-.38a9.92 9.92 0 0 1-1.52-5.22c0-5.49 4.47-9.96 9.98-9.96 2.66 0 5.16 1.04 7.04 2.92a9.9 9.9 0 0 1 2.92 7.04c0 5.5-4.47 9.91-9.92 9.91z"/></svg>
            <span>Coordinar por WhatsApp</span>
          </a>
        </div>
      `;
      return;
    }

    if (stage === 'service') this.renderServiceStep();
    else if (stage === 'datetime') this.renderDateTimeStep();
    else if (stage === 'details') this.renderDetailsStep();
    else this.renderConfirmStep();
  }

  /* -------------------- ETAPA: MOTIVO (SOLO HOME GENERAL) -------------------- */
  renderServiceStep() {
    const activeTypes = this.store.getActiveCallTypes();
    if (!activeTypes.some(s => s.id === this.selectedServiceId) && activeTypes[0]) {
      this.selectedServiceId = activeTypes[0].id;
    }
    const cardsHtml = activeTypes.map(srv => {
      const isSel = srv.id === this.selectedServiceId;
      return `
        <button type="button" class="hbp-service-row ${isSel ? 'selected' : ''}" data-pick-srv="${srv.id}">
          <span class="hbp-check-circle">${isSel ? '✓' : ''}</span>
          <div class="hbp-srv-text">
            <div class="hbp-srv-top">
              <strong>${this.store.escapeHtml(srv.name)}</strong>
              <span class="hbp-srv-tag">${this.store.escapeHtml(srv.tag)}</span>
            </div>
            <p>${this.store.escapeHtml(srv.desc)}</p>
          </div>
          <span class="hbp-srv-dur">⏱ ${this.store.escapeHtml(srv.duration)}</span>
        </button>
      `;
    }).join('');

    this.els.body.innerHTML = `
      <div class="hbp-step-intro">
        <h4>¿Sobre qué querés conversar?</h4>
        <p>Reuniones ágiles de máximo 30 minutos por Google Meet. Sin compromiso.</p>
      </div>
      <div class="hbp-services-list">${cardsHtml}</div>
    `;

    this.els.body.querySelectorAll('[data-pick-srv]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectedServiceId = btn.getAttribute('data-pick-srv');
        this.render();
      });
    });
  }

  /* -------------------- ETAPA: DÍA Y HORARIO (SIN "16 LIBRES", AGRUPADO MAÑANA/TARDE) -------------------- */
  renderDateTimeStep() {
    const prevScroll = this.els.body.querySelector('.hbp-days-strip')?.scrollLeft || 0;
    const days = this.ensureDefaultAvailableDate();
    const cfg = this.store.getConfig();
    const advisors = Array.isArray(cfg.advisors) && cfg.advisors.length
      ? cfg.advisors
      : ['Primer asesor disponible', 'Emiliano', 'Diego'];
    if (!advisors.includes(this.selectedAdvisor)) this.selectedAdvisor = advisors[0];

    let advisorBlockHtml = '';
    if (this.showAdvisorSelector) {
      const advisorsHtml = advisors.map((adv, i) => {
        const label = i === 0 ? 'Cualquiera' : adv;
        const badge = i === 0 ? '✦' : adv.charAt(0).toUpperCase();
        const active = this.selectedAdvisor === adv;
        return `
          <button type="button" class="hbp-advisor-pill ${active ? 'active' : ''}" data-pick-adv="${this.store.escapeHtml(adv)}">
            <span class="hbp-adv-av">${this.store.escapeHtml(badge)}</span>
            <span>${this.store.escapeHtml(label)}</span>
          </button>
        `;
      }).join('');

      advisorBlockHtml = `
        <div class="hbp-sub-block">
          <div class="hbp-subhead">
            <span class="hbp-micro-lbl">ASESOR <span class="hbp-muted">· Equipo HBP</span></span>
          </div>
          <div class="hbp-advisors-row">${advisorsHtml}</div>
        </div>
      `;
    }

    if (days.length === 0) {
      this.els.body.innerHTML = `
        <div class="hbp-empty-slots">
          <p>No quedan horarios disponibles en los próximos días. Escribinos directo por WhatsApp para coordinar.</p>
        </div>
      `;
      return;
    }

    let lastMonth = null;
    const stripHtml = days.map(d => {
      let divider = '';
      if (d.monthIndex !== lastMonth) {
        lastMonth = d.monthIndex;
        divider = `<div class="hbp-month-divider">${d.monthLabelUpper}</div>`;
      }
      const isSel = d.dateStr === this.selectedDateStr;
      return `
        ${divider}
        <button type="button" class="hbp-day-card hbp-day-card-clean ${isSel ? 'selected' : ''}" data-pick-day="${d.dateStr}">
          <span class="hbp-day-wk">${d.dayShortUpper}</span>
          <strong class="hbp-day-num">${d.dayNum}</strong>
        </button>
      `;
    }).join('');

    const currentDay = days.find(d => d.dateStr === this.selectedDateStr) || days[0];
    const morningSlots = currentDay.freeSlots.filter(t => Number(t.split(':')[0]) < 13);
    const afternoonSlots = currentDay.freeSlots.filter(t => Number(t.split(':')[0]) >= 13);

    const renderSlotsGroup = (label, slotsList) => {
      if (!slotsList.length) return '';
      const pills = slotsList.map(t => `
        <button type="button" class="hbp-time-pill ${this.selectedTimeSlot === t ? 'selected' : ''}" data-pick-time="${t}">
          ${t} hs
        </button>
      `).join('');
      return `
        <div class="hbp-time-group">
          <span class="hbp-time-group-label">${label}</span>
          <div class="hbp-times-grid">${pills}</div>
        </div>
      `;
    };

    const workingDaysLabel = this.store.formatWorkingDaysSummary(cfg);
    const daysHint = workingDaysLabel === 'Lun a Vie' ? 'Lunes a viernes' : workingDaysLabel;

    this.els.body.innerHTML = `
      <div class="hbp-step2-panel">
        ${advisorBlockHtml}

        <div class="hbp-sub-block">
          <div class="hbp-subhead hbp-subhead-days">
            <span class="hbp-micro-lbl">ELEGÍ EL DÍA</span>
            <div class="hbp-days-meta-right">
              <span class="hbp-tz-hint">${this.store.escapeHtml(daysHint)} · Hora Argentina</span>
              <div class="hbp-strip-arrows">
                <button type="button" class="hbp-arrow-btn" data-scroll-days="-220" aria-label="Días anteriores">‹</button>
                <button type="button" class="hbp-arrow-btn" data-scroll-days="220" aria-label="Más días">›</button>
              </div>
            </div>
          </div>
          <div class="hbp-days-strip">${stripHtml}</div>
        </div>

        <div class="hbp-sub-block">
          <div class="hbp-subhead">
            <span class="hbp-micro-lbl">HORARIOS DISPONIBLES <span class="hbp-muted">· ${this.formatDateLongEs(currentDay.dateStr)}</span></span>
          </div>
          <div class="hbp-time-groups-wrap">
            ${renderSlotsGroup('Mañana', morningSlots)}
            ${renderSlotsGroup('Tarde', afternoonSlots)}
          </div>
        </div>
      </div>
    `;

    const stripEl = this.els.body.querySelector('.hbp-days-strip');
    if (stripEl && prevScroll > 0) stripEl.scrollLeft = prevScroll;

    this.els.body.querySelectorAll('[data-scroll-days]').forEach(btn => {
      btn.addEventListener('click', () => {
        stripEl?.scrollBy({ left: Number(btn.getAttribute('data-scroll-days')), behavior: 'smooth' });
      });
    });

    this.els.body.querySelectorAll('[data-pick-adv]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectedAdvisor = btn.getAttribute('data-pick-adv');
        this.render();
      });
    });

    this.els.body.querySelectorAll('[data-pick-day]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectedDateStr = btn.getAttribute('data-pick-day');
        this.selectedTimeSlot = null;
        this.render();
      });
    });

    this.els.body.querySelectorAll('[data-pick-time]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectedTimeSlot = btn.getAttribute('data-pick-time');
        this.els.body.querySelectorAll('[data-pick-time]').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        this.updateChrome();
      });
    });
  }

  /* -------------------- ETAPA: TUS DATOS (5 CAMPOS CON MICRO-COPY Y VALIDACIÓN INLINE) -------------------- */
  renderDetailsStep() {
    const esc = (s) => this.store.escapeHtml(s);
    const idP = this.instanceId;

    this.els.body.innerHTML = `
      <div class="hbp-step3-panel">
        <div class="hbp-precall-tip">
          ✦ <strong>Llegamos preparados:</strong> si nos dejás tu Instagram o ficha de Google, armamos gratis una propuesta visual de tu nueva web antes de la llamada.
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="${idP}_name" class="form-label">Tu nombre y apellido *</label>
            <input type="text" id="${idP}_name" class="form-control" placeholder="Ej. Martín López" value="${esc(this.clientName)}" autocomplete="name" required>
            <span class="hbp-field-error" data-err="name" role="alert"></span>
          </div>
          <div class="form-group">
            <label for="${idP}_biz" class="form-label">Nombre de tu negocio *</label>
            <input type="text" id="${idP}_biz" class="form-control" placeholder="Ej. Clima Pro Climatización" value="${esc(this.businessName)}" required>
            <span class="hbp-field-error" data-err="biz" role="alert"></span>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="${idP}_phone" class="form-label">Tu WhatsApp *</label>
            <input type="tel" id="${idP}_phone" class="form-control" placeholder="Ej. 351 612-4480 (sin 0 ni 15)" value="${esc(this.clientPhone)}" autocomplete="tel" required>
            <span class="hbp-field-hint">Te enviamos el recordatorio antes de la demo.</span>
            <span class="hbp-field-error" data-err="phone" role="alert"></span>
          </div>
          <div class="form-group">
            <label for="${idP}_email" class="form-label">Tu Email *</label>
            <input type="email" id="${idP}_email" class="form-control" placeholder="tu@negocio.com" value="${esc(this.clientEmail)}" autocomplete="email" required>
            <span class="hbp-field-hint">Para enviarte el link de Google Meet.</span>
            <span class="hbp-field-error" data-err="email" role="alert"></span>
          </div>
        </div>

        <div class="form-group hbp-full-field">
          <label for="${idP}_social" class="form-label">Instagram o ficha de Google (opcional)</label>
          <input type="text" id="${idP}_social" class="form-control" placeholder="Ej. @tunegocio o link de Google Maps" value="${esc(this.socialOrGoogle)}">
          <span class="hbp-field-hint">Con esto preparamos tu propuesta web gratis.</span>
        </div>

        <div class="form-status" data-el="step3Err" role="alert"></div>
      </div>
    `;

    const bind = (suffix, prop, fieldKey) => {
      const el = document.getElementById(`${idP}_${suffix}`);
      if (!el) return;
      el.addEventListener('input', (e) => {
        this[prop] = e.target.value;
        if (fieldKey) this.syncInlineErrors(false);
        this.updateChrome();
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.els.btnNext?.click();
        }
      });
      if (fieldKey) {
        el.addEventListener('blur', () => {
          this.touchedFields[fieldKey] = true;
          this.syncInlineErrors(false);
        });
      }
    };

    bind('name', 'clientName', 'name');
    bind('biz', 'businessName', 'biz');
    bind('phone', 'clientPhone', 'phone');
    bind('email', 'clientEmail', 'email');
    bind('social', 'socialOrGoogle', null);

    this.syncInlineErrors(false);

    if (!this.clientName) {
      setTimeout(() => document.getElementById(`${idP}_name`)?.focus(), 40);
    }
  }

  syncInlineErrors(focusFirst = false) {
    const errors = this.getFieldErrors();
    const idP = this.instanceId;
    const keys = ['name', 'biz', 'phone', 'email'];
    let focused = false;

    keys.forEach((k) => {
      const errEl = this.els.body.querySelector(`[data-err="${k}"]`);
      const inputEl = document.getElementById(`${idP}_${k}`);
      const show = Boolean(errors[k] && (this.attemptedSubmit || this.touchedFields[k]));
      if (errEl) {
        errEl.textContent = show ? errors[k] : '';
        errEl.classList.toggle('visible', show);
      }
      if (inputEl) {
        inputEl.classList.toggle('is-invalid', show);
        if (focusFirst && show && !focused) {
          inputEl.focus();
          focused = true;
        }
      }
    });
  }

  async submitBooking() {
    if (!this.selectedDateStr || !this.selectedTimeSlot) {
      this.stepIndex = this.stages.indexOf('datetime');
      this.ensureDefaultAvailableDate();
      this.render();
      return;
    }

    const srv = this.getSelectedService();
    this.isSubmitting = true;
    this.updateChrome();

    // Separar inteligentemente el campo unificado entre Instagram y Google Profile para compatibilidad con admin/email
    const rawSocial = this.socialOrGoogle.trim();
    const looksLikeInstagram = rawSocial.startsWith('@') || /instagram\.com/i.test(rawSocial);
    const instagramVal = looksLikeInstagram ? rawSocial : '';
    const googleProfileVal = looksLikeInstagram ? '' : rawSocial;

    try {
      const booking = await this.store.createBooking({
        serviceId: srv.id,
        serviceName: srv.name,
        durationMinutes: srv.durationMinutes,
        durationLabel: srv.duration,
        advisor: this.selectedAdvisor,
        date: this.selectedDateStr,
        time: this.selectedTimeSlot,
        clientName: this.clientName.trim(),
        businessName: this.businessName.trim(),
        clientPhone: this.clientPhone.trim(),
        clientEmail: this.clientEmail.trim(),
        googleProfile: googleProfileVal,
        instagram: instagramVal,
        source: 'web',
        status: 'pendiente'
      });

      this.lastCreatedBooking = booking;
      this.isSubmitting = false;
      this.stepIndex = this.stages.indexOf('confirm');
      this.render();
    } catch (err) {
      this.isSubmitting = false;
      this.updateChrome();
      const errEl = this.els.body.querySelector('[data-el="step3Err"]');
      if (errEl) {
        errEl.textContent = err.message || 'No pudimos agendar ese horario. Probá con otro.';
        errEl.className = 'form-status error';
      }
    }
  }

  /* -------------------- ETAPA: CONFIRMACIÓN (LIMPIA, MEET CLARO, CALENDAR + WA + VOLVER) -------------------- */
  renderConfirmStep() {
    const b = this.lastCreatedBooking;
    if (!b) {
      this.resetToStart();
      return;
    }

    const esc = (s) => this.store.escapeHtml(s);
    const dateLongCap = this.formatDateLongEs(b.date, true);
    const meetingLabel = this.isPresenciaLocal
      ? `Demo Presencia Local (${b.durationLabel} · Gratis)`
      : `${b.serviceName} (${b.durationLabel} · Gratis)`;

    const socialInfo = b.instagram || b.googleProfile || 'No informado';
    const waText =
      `¡Hola Head Brand Partner! 👋 Ya reservé mi reunión desde la web y quiero recibir el link de Google Meet por acá:\n\n` +
      `🔖 *Código:* #${b.id}\n` +
      `🎯 *Reunión:* ${meetingLabel}\n` +
      `📅 *Día y horario:* ${dateLongCap} · ${b.time} hs\n` +
      `🏢 *Negocio:* ${b.businessName} (${b.clientName})\n` +
      `🌐 *Instagram / Google:* ${socialInfo}`;

    const waUrl = `https://wa.me/${window.HBP_AGENDA_BRAND.whatsappRaw}?text=${encodeURIComponent(waText)}`;
    const calUrl = this.store.buildGoogleCalendarUrl(b);
    const confirmTitle = this.isPresenciaLocal
      ? '¡Tu demo ya está reservada!'
      : '¡Tu llamada ya está reservada!';

    const advisorRowHtml = this.showAdvisorSelector
      ? `<div class="hbp-c-row"><span>Asesor</span><strong>${esc(b.advisor)}</strong></div>`
      : '';

    this.els.body.innerHTML = `
      <div class="hbp-confirm-card">
        <div class="hbp-confirm-check" aria-hidden="true">✓</div>
        <h3 class="hbp-confirm-title">${confirmTitle}</h3>
        <p class="hbp-confirm-sub">
          Código de reserva <strong>#${esc(b.id)}</strong>. Te enviamos la invitación y el link de Google Meet a tu email.
        </p>

        <div class="hbp-confirm-summary">
          <div class="hbp-c-row"><span>Reunión</span><strong>${esc(meetingLabel)}</strong></div>
          <div class="hbp-c-row"><span>Día y horario</span><strong class="hbp-gold">${esc(dateLongCap)} · ${esc(b.time)} hs</strong></div>
          <div class="hbp-c-row"><span>Modalidad</span><strong>Google Meet (te enviamos el link 15 min antes)</strong></div>
          ${advisorRowHtml}
          <div class="hbp-c-row"><span>Negocio</span><strong>${esc(b.businessName)} (${esc(b.clientName)})</strong></div>
        </div>

        <div class="hbp-confirm-actions">
          <a href="${esc(calUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-lg">
            <svg viewBox="0 0 24 24"><path d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"/></svg>
            <span>Guardar en Google Calendar</span>
          </a>
          <a href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-lg">
            <svg viewBox="0 0 24 24"><path d="M20.52 3.48A11.9 11.9 0 0 0 12.06 0C5.45 0 .09 5.36.09 11.97c0 2.11.55 4.17 1.6 5.99L0 24l6.23-1.63a11.9 11.9 0 0 0 5.83 1.51h.01c6.61 0 11.97-5.36 11.97-11.97 0-3.2-.12-6.22-3.52-8.43zM12.06 21.88h-.01c-1.8 0-3.56-.48-5.1-1.39l-.37-.22-3.79.99 1.01-3.69-.24-.38a9.92 9.92 0 0 1-1.52-5.22c0-5.49 4.47-9.96 9.98-9.96 2.66 0 5.16 1.04 7.04 2.92a9.9 9.9 0 0 1 2.92 7.04c0 5.5-4.47 9.91-9.92 9.91z"/></svg>
            <span>Recibir el link por WhatsApp</span>
          </a>
        </div>

        <button type="button" class="hbp-back-link" data-el="btnReturnPage">
          Volver a la página
        </button>
      </div>
    `;

    this.els.body.querySelector('[data-el="btnReturnPage"]')?.addEventListener('click', () => {
      if (this.onClose) {
        this.onClose();
      } else {
        this.resetToStart();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }
}

window.HbpBookingWidget = HbpBookingWidget;
