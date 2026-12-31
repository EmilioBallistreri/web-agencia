/**
 * HEAD BRAND PARTNER — Widget de Turnero de Llamadas en 4 Pasos (Estilo Vadón)
 * Reutilizable tanto embebido en página (presencia-local.html) como dentro de #agendaModal.
 * Pasos: 1. Motivo (20–30 min) → 2. Día y horario → 3. Tus datos → 4. Confirmación
 */

class HbpBookingWidget {
  constructor(rootEl, options = {}) {
    this.root = rootEl;
    this.store = window.hbpAgendaStore;
    this.instanceId = options.instanceId || ('hbpW' + Math.floor(Math.random() * 10000));
    this.defaultServiceId = options.defaultServiceId || 'demo-presencia-local';

    this.step = 1;
    this.selectedServiceId = this.defaultServiceId;
    const cfg = this.store.getConfig();
    this.selectedAdvisor = (cfg.advisors && cfg.advisors[0]) || 'Primer asesor disponible';
    this.selectedDateStr = null;
    this.selectedTimeSlot = null;

    // Paso 3 (persistente al volver atrás)
    this.clientName = '';
    this.businessName = '';
    this.clientPhone = '';
    this.clientEmail = '';
    this.googleProfile = '';
    this.instagram = '';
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
    this.render();

    // Sincronizar disponibilidad real del servidor PHP y cambios locales entre pestañas
    this.store.syncPublicFromServer().then((ok) => {
      if (ok && this.step !== 4) {
        if (this.step === 2) this.ensureDefaultAvailableDate();
        this.render();
      }
    });

    window.addEventListener('storage', () => {
      if (this.step === 2) {
        this.ensureDefaultAvailableDate();
        this.render();
      } else if (this.step === 3 && this.selectedDateStr && this.selectedTimeSlot && this.store.isSlotBooked(this.selectedDateStr, this.selectedTimeSlot)) {
        this.selectedTimeSlot = null;
        this.step = 2;
        this.ensureDefaultAvailableDate();
        this.render();
      }
    });
  }

  resetToStep(stepNum = 1) {
    this.step = stepNum;
    if (stepNum === 2) this.ensureDefaultAvailableDate();
    this.render();
  }

  getSelectedService() {
    const active = this.store.getActiveCallTypes();
    return active.find(s => s.id === this.selectedServiceId) || active[0];
  }

  getFreeSlotsForDate(dateStr) {
    const cfg = this.store.getConfig();
    if (this.store.isDateBlocked(dateStr, cfg)) return [];
    const slots = this.store.getTimeSlots(cfg);
    return slots.filter(
      t => !this.store.isSlotBooked(dateStr, t)
        && !this.store.isSlotBlocked(dateStr, t, cfg)
        && !this.store.isSlotPast(dateStr, t)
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

  formatDateLongEs(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return `${this.dayNamesFull[dt.getDay()]}, ${d} de ${this.monthNames[m - 1].toLowerCase()}`;
  }

  formatDateCompactEs(dateStr, timeStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const base = `${this.dayNamesShortLower[dt.getDay()]}, ${d} ${this.monthShortLower[m - 1]}`;
    return timeStr ? `${base} · ${timeStr} hs` : base;
  }

  isStep3Valid() {
    const nameOk = this.clientName.trim().length >= 2;
    const bizOk = this.businessName.trim().length >= 2;
    const phoneOk = this.clientPhone.replace(/\D/g, '').length >= 7;
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.clientEmail.trim());
    return nameOk && bizOk && phoneOk && emailOk;
  }

  mountShell() {
    this.root.innerHTML = `
      <div class="hbp-turnero-shell">
        <div class="hbp-stepper-bar">
          <span class="hbp-step-caption" data-el="caption">Paso 1 de 4 · Motivo</span>
          <div class="hbp-stepper-pills" data-el="stepper" role="navigation" aria-label="Pasos de reserva">
            <button type="button" class="hbp-step-pill active" data-step="1"><span class="hbp-snum">1</span><span class="hbp-slbl">Motivo</span></button>
            <button type="button" class="hbp-step-pill" data-step="2" disabled><span class="hbp-snum">2</span><span class="hbp-slbl">Día y hora</span></button>
            <button type="button" class="hbp-step-pill" data-step="3" disabled><span class="hbp-snum">3</span><span class="hbp-slbl">Tus datos</span></button>
            <button type="button" class="hbp-step-pill" data-step="4" disabled><span class="hbp-snum">4</span><span class="hbp-slbl">Listo</span></button>
          </div>
        </div>

        <div class="hbp-turnero-body" data-el="body"></div>

        <div class="hbp-docked-bar" data-el="docked">
          <div class="hbp-docked-summary">
            <div class="hbp-docked-l1" data-el="line1"></div>
            <div class="hbp-docked-l2" data-el="line2"></div>
          </div>
          <div class="hbp-docked-actions">
            <button type="button" class="btn btn-secondary btn-sm hbp-btn-back" data-el="btnBack">‹ Atrás</button>
            <button type="button" class="btn btn-primary btn-sm hbp-btn-next" data-el="btnNext">
              <span data-el="btnNextText">Seguir</span>
              <span data-el="btnNextIcon">›</span>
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
        const target = Number(pill.getAttribute('data-step'));
        if (target < this.step && this.step !== 4) {
          this.step = target;
          this.render();
        }
      });
    });

    this.els.btnBack.addEventListener('click', () => {
      if (this.step > 1 && this.step < 4) {
        this.step -= 1;
        this.render();
      }
    });

    this.els.btnNext.addEventListener('click', () => {
      if (this.step === 1) {
        this.step = 2;
        this.ensureDefaultAvailableDate();
        this.render();
      } else if (this.step === 2) {
        if (!this.selectedDateStr || !this.selectedTimeSlot) return;
        this.step = 3;
        this.render();
      } else if (this.step === 3) {
        if (!this.isStep3Valid() || this.isSubmitting) return;
        this.submitBooking();
      }
    });
  }

  updateChrome() {
    const titles = { 1: 'Motivo', 2: 'Día y horario', 3: 'Tus datos', 4: 'Confirmación' };
    this.els.caption.textContent = `Paso ${this.step} de 4 · ${titles[this.step]}`;

    this.els.stepper.querySelectorAll('.hbp-step-pill').forEach(pill => {
      const n = Number(pill.getAttribute('data-step'));
      const numEl = pill.querySelector('.hbp-snum');
      const done = n < this.step;
      const active = n === this.step;
      pill.classList.toggle('active', active);
      pill.classList.toggle('completed', done);
      pill.disabled = !done || this.step === 4;
      if (numEl) numEl.textContent = done ? '✓' : String(n);
    });

    if (this.step === 4) {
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
    this.els.line1.innerHTML = `<strong>${this.store.escapeHtml(srv.shortName)}</strong> <span class="hbp-sep">·</span> <span>⏱ ${this.store.escapeHtml(srv.duration)}</span> <span class="hbp-sep">·</span> <span class="hbp-free-tag">Gratis</span>`;
    if (this.selectedDateStr && this.selectedTimeSlot) {
      this.els.line2.textContent = `${this.formatDateCompactEs(this.selectedDateStr, this.selectedTimeSlot)} · ${this.selectedAdvisor}`;
    } else {
      const daysLbl = this.store.formatWorkingDaysSummary(cfg);
      this.els.line2.textContent = `${daysLbl} de ${cfg.startHour} a ${cfg.endHour} hs · Paso ${this.step} de 4`;
    }

    this.els.btnBack.style.display = this.step > 1 ? 'inline-flex' : 'none';

    if (this.step === 1) {
      this.els.btnNextText.textContent = 'Elegir día y hora';
      this.els.btnNextIcon.textContent = '›';
      this.els.btnNext.disabled = false;
    } else if (this.step === 2) {
      this.els.btnNextText.textContent = 'Continuar';
      this.els.btnNextIcon.textContent = '›';
      this.els.btnNext.disabled = !(this.selectedDateStr && this.selectedTimeSlot);
    } else if (this.step === 3) {
      this.els.btnNextText.textContent = this.isSubmitting ? 'Agendando...' : 'Confirmar llamada';
      this.els.btnNextIcon.textContent = this.isSubmitting ? '' : '✓';
      this.els.btnNext.disabled = !this.isStep3Valid() || this.isSubmitting;
    }
  }

  render() {
    this.updateChrome();
    const cfg = this.store.getConfig();
    if (cfg.bookingEnabled === false && this.step !== 4) {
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

    if (this.step === 1) this.renderStep1();
    else if (this.step === 2) this.renderStep2();
    else if (this.step === 3) this.renderStep3();
    else this.renderStep4();
  }

  /* -------------------- PASO 1: MOTIVO DE LA LLAMADA (MÁX 30 MIN) -------------------- */
  renderStep1() {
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
        <p>Reuniones ágiles de máximo 30 minutos por Google Meet o llamada. Sin compromiso.</p>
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

  /* -------------------- PASO 2: ASESOR + TIRA DE DÍAS CON LUGAR + HORARIOS 30 MIN -------------------- */
  renderStep2() {
    const prevScroll = this.els.body.querySelector('.hbp-days-strip')?.scrollLeft || 0;
    const days = this.ensureDefaultAvailableDate();
    const cfg = this.store.getConfig();
    const advisors = Array.isArray(cfg.advisors) && cfg.advisors.length ? cfg.advisors : ['Primer asesor disponible', 'Emiliano', 'Diego'];
    if (!advisors.includes(this.selectedAdvisor)) this.selectedAdvisor = advisors[0];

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
      const freeTxt = d.freeSlots.length === 1 ? '1 libre' : `${d.freeSlots.length} libres`;
      return `
        ${divider}
        <button type="button" class="hbp-day-card ${isSel ? 'selected' : ''}" data-pick-day="${d.dateStr}">
          <span class="hbp-day-wk">${d.dayShortUpper}</span>
          <strong class="hbp-day-num">${d.dayNum}</strong>
          <span class="hbp-day-free">${freeTxt}</span>
        </button>
      `;
    }).join('');

    const currentDay = days.find(d => d.dateStr === this.selectedDateStr) || days[0];
    const timesHtml = currentDay.freeSlots.map(t => `
      <button type="button" class="hbp-time-pill ${this.selectedTimeSlot === t ? 'selected' : ''}" data-pick-time="${t}">
        ${t} hs
      </button>
    `).join('');

    this.els.body.innerHTML = `
      <div class="hbp-step2-panel">
        <div class="hbp-sub-block">
          <div class="hbp-subhead">
            <span class="hbp-micro-lbl">ASESOR <span class="hbp-muted">· Equipo HBP</span></span>
          </div>
          <div class="hbp-advisors-row">${advisorsHtml}</div>
        </div>

        <div class="hbp-sub-block">
          <div class="hbp-subhead">
            <span class="hbp-micro-lbl">ELEGÍ EL DÍA <span class="hbp-muted">· solo días con lugar</span></span>
            <div class="hbp-strip-arrows">
              <button type="button" class="hbp-arrow-btn" data-scroll-days="-220" aria-label="Días anteriores">‹</button>
              <button type="button" class="hbp-arrow-btn" data-scroll-days="220" aria-label="Más días">›</button>
            </div>
          </div>
          <div class="hbp-days-strip">${stripHtml}</div>
        </div>

        <div class="hbp-sub-block">
          <div class="hbp-subhead">
            <span class="hbp-micro-lbl">HORARIOS LIBRES <span class="hbp-muted">· ${this.formatDateLongEs(currentDay.dateStr)}</span></span>
            <span class="hbp-slots-badge">${currentDay.freeSlots.length} disponibles</span>
          </div>
          <div class="hbp-times-grid">${timesHtml}</div>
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

  /* -------------------- PASO 3: DATOS DEL CLIENTE + FICHA GOOGLE / IG -------------------- */
  renderStep3() {
    const esc = (s) => this.store.escapeHtml(s);
    const idP = this.instanceId;

    this.els.body.innerHTML = `
      <div class="hbp-step3-panel">
        <div class="hbp-precall-tip">
          ✦ Si nos dejás tu ficha de Google o Instagram, preparamos una propuesta <strong>gratis sin compromiso de tu nueva Web</strong> antes de la llamada.
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="${idP}_name" class="form-label">Tu nombre y apellido *</label>
            <input type="text" id="${idP}_name" class="form-control" placeholder="Ej. Martín López" value="${esc(this.clientName)}" autocomplete="name" required>
          </div>
          <div class="form-group">
            <label for="${idP}_biz" class="form-label">Nombre de tu negocio *</label>
            <input type="text" id="${idP}_biz" class="form-control" placeholder="Ej. Estética Norte" value="${esc(this.businessName)}" required>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="${idP}_phone" class="form-label">Tu WhatsApp *</label>
            <input type="tel" id="${idP}_phone" class="form-control" placeholder="Ej. 351 612-4480 (sin 0 ni 15)" value="${esc(this.clientPhone)}" autocomplete="tel" required>
          </div>
          <div class="form-group">
            <label for="${idP}_email" class="form-label">Tu Email *</label>
            <input type="email" id="${idP}_email" class="form-control" placeholder="tu@negocio.com" value="${esc(this.clientEmail)}" autocomplete="email" required>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="${idP}_google" class="form-label">Ficha de Google / Maps (opcional)</label>
            <input type="text" id="${idP}_google" class="form-control" placeholder="Nombre o link en Google Maps" value="${esc(this.googleProfile)}">
          </div>
          <div class="form-group">
            <label for="${idP}_ig" class="form-label">Instagram (opcional)</label>
            <input type="text" id="${idP}_ig" class="form-control" placeholder="@tunegocio" value="${esc(this.instagram)}">
          </div>
        </div>

        <div class="form-status" data-el="step3Err" role="alert"></div>
      </div>
    `;

    const bind = (suffix, prop) => {
      const el = document.getElementById(`${idP}_${suffix}`);
      el?.addEventListener('input', (e) => {
        this[prop] = e.target.value;
        this.updateChrome();
      });
    };
    bind('name', 'clientName');
    bind('biz', 'businessName');
    bind('phone', 'clientPhone');
    bind('email', 'clientEmail');
    bind('google', 'googleProfile');
    bind('ig', 'instagram');

    if (!this.clientName) {
      setTimeout(() => document.getElementById(`${idP}_name`)?.focus(), 40);
    }
  }

  async submitBooking() {
    if (!this.selectedDateStr || !this.selectedTimeSlot) {
      this.step = 2;
      this.ensureDefaultAvailableDate();
      this.render();
      return;
    }

    const srv = this.getSelectedService();
    this.isSubmitting = true;
    this.updateChrome();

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
        googleProfile: this.googleProfile.trim(),
        instagram: this.instagram.trim(),
        source: 'web',
        status: 'pendiente'
      });

      this.lastCreatedBooking = booking;
      this.isSubmitting = false;
      this.step = 4;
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

  /* -------------------- PASO 4: CONFIRMACIÓN (CÓDIGO + WHATSAPP VERDE + CALENDAR) -------------------- */
  renderStep4() {
    const b = this.lastCreatedBooking;
    if (!b) {
      this.step = 1;
      this.render();
      return;
    }

    const esc = (s) => this.store.escapeHtml(s);
    const waText =
      `¡Hola Head Brand Partner! 👋 Agendé mi llamada desde la web:\n\n` +
      `🔖 *Código:* #${b.id}\n` +
      `🎯 *Motivo:* ${b.serviceName} (${b.durationLabel})\n` +
      `📅 *Día y hora:* ${this.store.formatDateHuman(b.date)} a las ${b.time} hs\n` +
      `👤 *Asesor:* ${b.advisor}\n` +
      `🏢 *Negocio:* ${b.businessName} (${b.clientName})\n` +
      `📍 *Google:* ${b.googleProfile || 'No informado'}\n` +
      `📸 *Instagram:* ${b.instagram || 'No informado'}`;

    const waUrl = `https://wa.me/${window.HBP_AGENDA_BRAND.whatsappRaw}?text=${encodeURIComponent(waText)}`;
    const calUrl = this.store.buildGoogleCalendarUrl(b);

    this.els.body.innerHTML = `
      <div class="hbp-confirm-card">
        <div class="hbp-confirm-check">✓</div>
        <h4>¡Llamada agendada!</h4>
        <p class="hbp-confirm-sub">
          Código de reserva <strong>#${esc(b.id)}</strong>. Tu horario quedó bloqueado en la agenda de Head Brand Partner.
        </p>

        <div class="hbp-confirm-summary">
          <div class="hbp-c-row"><span>Motivo</span><strong>${esc(b.serviceName)} (${esc(b.durationLabel)})</strong></div>
          <div class="hbp-c-row"><span>Día y horario</span><strong class="hbp-gold">${esc(this.store.formatDateHuman(b.date))} · ${esc(b.time)} hs</strong></div>
          <div class="hbp-c-row"><span>Asesor</span><strong>${esc(b.advisor)}</strong></div>
          <div class="hbp-c-row"><span>Negocio</span><strong>${esc(b.businessName)} (${esc(b.clientName)})</strong></div>
        </div>

        <div class="hbp-confirm-actions">
          <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-lg">
            <svg viewBox="0 0 24 24"><path d="M20.52 3.48A11.9 11.9 0 0 0 12.06 0C5.45 0 .09 5.36.09 11.97c0 2.11.55 4.17 1.6 5.99L0 24l6.23-1.63a11.9 11.9 0 0 0 5.83 1.51h.01c6.61 0 11.97-5.36 11.97-11.97 0-3.2-.12-6.22-3.52-8.43zM12.06 21.88h-.01c-1.8 0-3.56-.48-5.1-1.39l-.37-.22-3.79.99 1.01-3.69-.24-.38a9.92 9.92 0 0 1-1.52-5.22c0-5.49 4.47-9.96 9.98-9.96 2.66 0 5.16 1.04 7.04 2.92a9.9 9.9 0 0 1 2.92 7.04c0 5.5-4.47 9.91-9.92 9.91z"/></svg>
            <span>Confirmar por WhatsApp</span>
          </a>
          <a href="${calUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-lg">
            <svg viewBox="0 0 24 24"><path d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"/></svg>
            <span>Guardar en Google Calendar</span>
          </a>
          <button type="button" class="btn btn-secondary btn-sm" data-el="btnBookAnother">
            Agendar otra llamada
          </button>
        </div>
      </div>
    `;

    this.els.body.querySelector('[data-el="btnBookAnother"]')?.addEventListener('click', () => {
      this.step = 1;
      this.selectedDateStr = null;
      this.selectedTimeSlot = null;
      this.lastCreatedBooking = null;
      this.render();
    });
  }
}

window.HbpBookingWidget = HbpBookingWidget;
