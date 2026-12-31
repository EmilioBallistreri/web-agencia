/**
 * HEAD BRAND PARTNER — Controlador del Administrador de Agenda (admin-agenda.html)
 * Permite gestionar llamadas (ver, confirmar, reprogramar, cargar manual, liberar, bloquear bloques)
 * y administrar por completo la agenda (días laborables, horarios, pausa al mediodía, feriados,
 * motivos de llamada, pausa online y cambio seguro de clave secreta).
 */

class HbpAgendaAdmin {
  constructor() {
    this.store = window.hbpAgendaStore;
    this.sessionPinKey = 'hbp_admin_session_pin';
    this.adminPin = sessionStorage.getItem(this.sessionPinKey) || '';
    this.selectedDateStr = this.store.getNextWeekdayIso(0);
    const todayDow = new Date().getDay();
    if (this.store.isWorkingDay(todayDow)) {
      this.selectedDateStr = this.store.getTodayIso();
    }
    this.selectedAdvisorFilter = 'todos';
    this.slotViewFilter = 'all';
    this.editingCallTypes = [];

    this.init();
  }

  init() {
    this.setupPasswordToggles();
    this.setupPinGate();
    this.setupTabs();
    this.setupAgendaControls();
    this.setupManualModal();
    this.setupRescheduleModal();
    this.setupHistoryFilters();
    this.setupConfigView();

    const syncAdminView = () => {
      if (this.adminPin) this.refreshAll();
    };
    window.addEventListener('storage', syncAdminView);

    if (this.adminPin) {
      this.tryUnlockWithPin(this.adminPin, true);
    }
  }

  /* ==================== MOSTRAR / OCULTAR CLAVE ==================== */

  setupPasswordToggles() {
    document.querySelectorAll('[data-toggle-pass]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-toggle-pass');
        const input = document.getElementById(targetId);
        if (!input) return;
        const showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        btn.textContent = showing ? '👁' : '🙈';
      });
    });
  }

  /* ==================== ACCESO PRIVADO CON CLAVE SECRETA ==================== */

  setupPinGate() {
    const form = document.getElementById('adminPinForm');
    const input = document.getElementById('adminPinInput');
    const errEl = document.getElementById('adminPinError');

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = (input?.value || '').trim();
      if (!pin) return;
      if (errEl) {
        errEl.textContent = '';
        errEl.className = 'form-status';
      }
      await this.tryUnlockWithPin(pin, false);
    });

    document.getElementById('btnAdminLogout')?.addEventListener('click', () => {
      sessionStorage.removeItem(this.sessionPinKey);
      this.adminPin = '';
      document.getElementById('adminShellHeader').style.display = 'none';
      document.getElementById('adminShellMain').style.display = 'none';
      document.getElementById('adminGateOverlay').style.display = 'flex';
      if (input) {
        input.value = '';
        input.focus();
      }
    });
  }

  async tryUnlockWithPin(pin, silent) {
    const errEl = document.getElementById('adminPinError');
    const res = await this.store.verifyAdminPin(pin);
    if (!res.ok) {
      sessionStorage.removeItem(this.sessionPinKey);
      this.adminPin = '';
      if (!silent && errEl) {
        errEl.textContent = res.message || 'Clave incorrecta.';
        errEl.className = 'form-status error';
      }
      return;
    }

    this.adminPin = pin;
    sessionStorage.setItem(this.sessionPinKey, pin);
    document.getElementById('adminGateOverlay').style.display = 'none';
    document.getElementById('adminShellHeader').style.display = 'block';
    document.getElementById('adminShellMain').style.display = 'block';

    const syncBadge = document.getElementById('adminSyncBadge');
    if (syncBadge) {
      syncBadge.textContent = res.mode === 'server' ? '● En vivo (Servidor)' : '● Modo Local';
    }

    this.refreshAll();
  }

  refreshAll() {
    this.populateAdvisorFilters();
    this.populateManualServices();
    this.renderAgendaDay();
    this.renderHistoryList();
    this.syncConfigUI();
  }

  /* ==================== PESTAÑAS ==================== */

  setupTabs() {
    const tabs = document.querySelectorAll('.admin-tab-btn');
    const views = document.querySelectorAll('.admin-view-section');

    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-admin-view');
        tabs.forEach(t => t.classList.toggle('active', t === tab));
        views.forEach(v => v.classList.toggle('active', v.id === target));
        this.refreshAll();
      });
    });
  }

  /* ==================== CONTROLES DE AGENDA DIARIA ==================== */

  setupAgendaControls() {
    const dateInput = document.getElementById('adminDatePicker');
    if (dateInput) {
      dateInput.value = this.selectedDateStr;
      dateInput.addEventListener('change', (e) => {
        if (e.target.value) {
          this.selectedDateStr = e.target.value;
          this.renderAgendaDay();
        }
      });
    }

    const shiftDay = (delta) => {
      const [y, m, d] = this.selectedDateStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      dt.setDate(dt.getDate() + delta);
      this.selectedDateStr = this.store.formatDateIso(dt);
      if (dateInput) dateInput.value = this.selectedDateStr;
      this.renderAgendaDay();
    };

    document.getElementById('btnPrevDay')?.addEventListener('click', () => shiftDay(-1));
    document.getElementById('btnNextDay')?.addEventListener('click', () => shiftDay(1));
    document.getElementById('btnTodayQuick')?.addEventListener('click', () => {
      this.selectedDateStr = this.store.getTodayIso();
      if (dateInput) dateInput.value = this.selectedDateStr;
      this.renderAgendaDay();
    });

    document.getElementById('adminAdvisorFilter')?.addEventListener('change', (e) => {
      this.selectedAdvisorFilter = e.target.value;
      this.renderAgendaDay();
    });

    document.getElementById('btnRefreshAgenda')?.addEventListener('click', async () => {
      const synced = await this.store.syncAdminFromServer(this.adminPin);
      this.refreshAll();
      this.showToast(synced ? 'Agenda actualizada desde el servidor.' : 'Agenda actualizada.');
    });

    document.querySelectorAll('#agendaSlotFilter .slot-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.slotViewFilter = btn.getAttribute('data-slot-filter');
        document.querySelectorAll('#agendaSlotFilter .slot-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
        this.renderAgendaDay();
      });
    });
  }

  populateAdvisorFilters() {
    const cfg = this.store.getConfig();
    const advisors = (cfg.advisors || ['Primer asesor disponible', 'Emiliano', 'Diego']);
    const named = advisors.filter(a => !a.toLowerCase().includes('primer'));

    ['adminAdvisorFilter', 'histAdvisorFilter'].forEach(selId => {
      const el = document.getElementById(selId);
      if (!el) return;
      const cur = el.value || 'todos';
      el.innerHTML = `<option value="todos">Todos los asesores</option>` +
        named.map(a => `<option value="${this.store.escapeHtml(a)}">${this.store.escapeHtml(a)}</option>`).join('');
      el.value = named.includes(cur) ? cur : 'todos';
    });

    ['manAdvisor', 'resAdvisor'].forEach(selId => {
      const el = document.getElementById(selId);
      if (!el) return;
      const cur = el.value;
      el.innerHTML = advisors.map(a => `<option value="${this.store.escapeHtml(a)}">${this.store.escapeHtml(a)}</option>`).join('');
      if (advisors.includes(cur)) el.value = cur;
    });
  }

  populateManualServices() {
    const srvSel = document.getElementById('manService');
    if (!srvSel) return;
    const types = this.store.getAllCallTypes();
    const cur = srvSel.value;
    srvSel.innerHTML = types.map(s =>
      `<option value="${this.store.escapeHtml(s.id)}">${this.store.escapeHtml(s.shortName || s.name)} (${this.store.escapeHtml(s.duration)})</option>`
    ).join('');
    if (types.some(s => s.id === cur)) srvSel.value = cur;
  }

  renderAgendaDay() {
    const listEl = document.getElementById('adminAgendaList');
    const titleEl = document.getElementById('agendaBoardTitle');
    const alertEl = document.getElementById('adminDayAlert');
    if (!listEl) return;

    const cfg = this.store.getConfig();
    const isToday = this.selectedDateStr === this.store.getTodayIso();
    if (titleEl) {
      titleEl.textContent = isToday
        ? `Hoy · ${this.store.formatDateHuman(this.selectedDateStr)}`
        : `Agenda · ${this.store.formatDateHuman(this.selectedDateStr)}`;
    }

    const [y, m, d] = this.selectedDateStr.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    const isWorking = this.store.isWorkingDay(dow, cfg);
    const dateBlockedReason = this.store.getBlockedDateReason(this.selectedDateStr, cfg);

    if (alertEl) {
      const notices = [];
      if (cfg.bookingEnabled === false) {
        notices.push('⏸ La agenda online está pausada en la web. Podés reactivarla en la pestaña Administrar.');
      }
      if (dateBlockedReason) {
        notices.push(`🚫 Fecha bloqueada en la web (${dateBlockedReason}).`);
      } else if (!isWorking) {
        notices.push('📅 Este día de la semana figura como cerrado para reservas online.');
      }
      if (notices.length > 0) {
        alertEl.textContent = notices.join(' · ');
        alertEl.style.display = 'block';
      } else {
        alertEl.style.display = 'none';
      }
    }

    const slots = this.store.getTimeSlots(cfg);
    const activeTurns = this.store.getActiveBookingsFor(this.selectedDateStr);
    const filteredTurns = this.selectedAdvisorFilter === 'todos'
      ? activeTurns
      : activeTurns.filter(t => t.advisor === this.selectedAdvisorFilter);

    const blockedCount = slots.filter(t => this.store.isSlotBlocked(this.selectedDateStr, t, cfg)).length;
    const doneCount = activeTurns.filter(t => t.status === 'atendido').length;
    const freeCount = Math.max(0, slots.length - activeTurns.length - blockedCount);

    document.getElementById('kpiTotal').textContent = activeTurns.length;
    document.getElementById('kpiFree').textContent = freeCount;
    document.getElementById('kpiDone').textContent = doneCount;

    const esc = (s) => this.store.escapeHtml(s);
    let html = '';

    slots.forEach(timeSlot => {
      const turn = filteredTurns.find(t => t.time === timeSlot);
      const anyTurnAtSlot = activeTurns.find(t => t.time === timeSlot);
      const slotBlocked = this.store.isSlotBlocked(this.selectedDateStr, timeSlot, cfg);
      const blockReason = this.store.getBlockedSlotReason(this.selectedDateStr, timeSlot, cfg);

      if (turn) {
        const srcMeta = window.HBP_BOOKING_SOURCES[turn.source] || window.HBP_BOOKING_SOURCES.web;
        const statusOpts = ['pendiente', 'confirmado', 'atendido', 'no-asistio']
          .map(st => `<option value="${st}" ${turn.status === st ? 'selected' : ''}>${window.HBP_BOOKING_STATUSES[st].label}</option>`)
          .join('');
        const safeId = esc(turn.id);
        const calUrl = this.store.buildGoogleCalendarUrl(turn);

        html += `
          <article class="admin-slot-card booked">
            <div class="asc-head">
              <div class="asc-left-meta">
                <strong class="asc-time">${esc(timeSlot)} hs</strong>
                <span class="asc-dur-pill">${esc(turn.durationLabel || '30 min')}</span>
                <span class="asc-origin ${srcMeta.badgeClass}">${esc(srcMeta.label)}</span>
              </div>
              <select class="asc-status-select st-${esc(turn.status)}" aria-label="Estado" onchange="window.hbpAdmin.changeStatus('${safeId}', this.value)">
                ${statusOpts}
              </select>
            </div>

            <div class="asc-body">
              <div class="asc-client-row">
                <strong>${esc(turn.clientName)}</strong>
                <span class="asc-biz">${esc(turn.businessName)}</span>
              </div>
              <div class="asc-service-row">
                <span>${esc(turn.serviceName)}</span>
                <span>·</span>
                <span>${esc(turn.advisor)}</span>
              </div>
              <div class="asc-contact-chips">
                ${turn.clientPhone ? `<span>📱 ${esc(turn.clientPhone)}</span>` : ''}
                ${turn.clientEmail ? `<span>✉️ ${esc(turn.clientEmail)}</span>` : ''}
                ${turn.googleProfile ? `<span>📍 Google: ${esc(turn.googleProfile)}</span>` : ''}
                ${turn.instagram ? `<span>📸 IG: ${esc(turn.instagram)}</span>` : ''}
              </div>
              ${turn.notes ? `<p class="asc-note">“${esc(turn.notes)}”</p>` : ''}
            </div>

            <div class="asc-actions">
              ${turn.clientPhone ? `<button type="button" class="btn btn-whatsapp btn-sm" onclick="window.hbpAdmin.openClientWhatsApp('${safeId}')">WhatsApp</button>` : ''}
              <a href="${esc(calUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">📅 Calendar</a>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.hbpAdmin.openRescheduleModal('${safeId}')">↻ Reprogramar</button>
              <button type="button" class="btn btn-secondary btn-sm asc-free-btn" onclick="window.hbpAdmin.cancelAndFree('${safeId}')">✕ Liberar</button>
            </div>
          </article>
        `;
      } else if (anyTurnAtSlot && this.selectedAdvisorFilter !== 'todos') {
        return;
      } else if (slotBlocked) {
        if (this.slotViewFilter === 'all' || this.slotViewFilter === 'booked') {
          html += `
            <div class="admin-slot-card blocked-slot">
              <div class="asc-free-left">
                <strong class="asc-time-muted">${esc(timeSlot)} hs</strong>
                <span class="asc-blocked-pill">🔒 Bloqueado${blockReason ? ` · ${esc(blockReason)}` : ''}</span>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.hbpAdmin.toggleSlotBlock('${esc(timeSlot)}')">
                🔓 Desbloquear
              </button>
            </div>
          `;
        }
      } else if (this.slotViewFilter === 'all') {
        html += `
          <div class="admin-slot-card free">
            <div class="asc-free-left">
              <strong class="asc-time-muted">${esc(timeSlot)} hs</strong>
              <span class="asc-free-pill">Libre</span>
            </div>
            <div class="asc-free-actions">
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.hbpAdmin.toggleSlotBlock('${esc(timeSlot)}')" title="Bloquear este horario en la web">
                🔒 Bloquear
              </button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.hbpAdmin.openManualModal('${esc(timeSlot)}')">
                + Cargar llamada
              </button>
            </div>
          </div>
        `;
      }
    });

    listEl.innerHTML = html || `<div class="admin-empty-box">No hay llamadas ni bloques para este filtro.</div>`;
  }

  async toggleSlotBlock(timeSlot) {
    try {
      const nowBlocked = await this.store.toggleBlockedSlot(this.selectedDateStr, timeSlot, 'Bloqueado', this.adminPin);
      this.renderAgendaDay();
      this.showToast(nowBlocked
        ? `Horario ${timeSlot} hs bloqueado en la web.`
        : `Horario ${timeSlot} hs habilitado nuevamente.`);
    } catch (err) {
      this.renderAgendaDay();
      this.showToast(err.message || 'No se pudo actualizar el bloqueo.');
    }
  }

  /* ==================== MODAL CARGA MANUAL ==================== */

  setupManualModal() {
    const modal = document.getElementById('manualBookingModal');
    const form = document.getElementById('manualBookingForm');
    const dateInput = document.getElementById('manDate');
    const timeSel = document.getElementById('manTime');

    this.populateManualServices();

    const syncTimes = (preferred = null) => {
      if (!timeSel) return;
      const dt = dateInput?.value || this.selectedDateStr;
      const slots = this.store.getTimeSlots();
      let firstFree = null;
      timeSel.innerHTML = slots.map(t => {
        const busy = this.store.isSlotBooked(dt, t);
        if (!busy && !firstFree) firstFree = t;
        return `<option value="${t}" ${busy ? 'disabled' : ''}>${t} hs${busy ? ' (Ocupado)' : ''}</option>`;
      }).join('');
      if (preferred && !this.store.isSlotBooked(dt, preferred)) {
        timeSel.value = preferred;
      } else if (firstFree) {
        timeSel.value = firstFree;
      }
    };
    this.syncManualTimes = syncTimes;

    dateInput?.addEventListener('change', () => syncTimes());

    const closeModal = () => {
      modal?.classList.remove('open');
      modal?.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
    };

    document.getElementById('btnOpenManualModal')?.addEventListener('click', () => this.openManualModal(null));
    document.getElementById('btnCloseManualModal')?.addEventListener('click', closeModal);
    document.getElementById('btnCancelManualModal')?.addEventListener('click', closeModal);
    modal?.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal?.classList.contains('open')) closeModal();
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('manualFormError');
      if (errEl) { errEl.textContent = ''; errEl.className = 'form-status'; }

      const date = document.getElementById('manDate').value;
      const time = document.getElementById('manTime').value;
      const clientName = document.getElementById('manClientName').value.trim();
      const businessName = document.getElementById('manBusiness').value.trim();

      if (!date || !time || !clientName || !businessName) {
        if (errEl) {
          errEl.textContent = 'Completá fecha, horario, nombre y negocio.';
          errEl.className = 'form-status error';
        }
        return;
      }

      try {
        await this.store.createBooking({
          source: document.getElementById('manSource').value,
          advisor: document.getElementById('manAdvisor').value,
          serviceId: document.getElementById('manService').value,
          date,
          time,
          clientName,
          businessName,
          clientPhone: document.getElementById('manPhone').value.trim(),
          clientEmail: document.getElementById('manEmail').value.trim(),
          googleProfile: document.getElementById('manGoogle').value.trim(),
          instagram: document.getElementById('manInstagram').value.trim(),
          notes: document.getElementById('manNotes').value.trim(),
          status: 'confirmado'
        }, this.adminPin);

        this.selectedDateStr = date;
        document.getElementById('adminDatePicker').value = date;
        form.reset();
        closeModal();
        this.refreshAll();
        this.showToast(`Llamada cargada (${time} hs) y horario bloqueado en la web.`);
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || 'No se pudo cargar la llamada.';
          errEl.className = 'form-status error';
        }
      }
    });
  }

  openManualModal(prefillTime = null) {
    const modal = document.getElementById('manualBookingModal');
    const dateInput = document.getElementById('manDate');
    const errEl = document.getElementById('manualFormError');
    if (errEl) { errEl.textContent = ''; errEl.className = 'form-status'; }
    if (dateInput) dateInput.value = this.selectedDateStr;
    this.populateAdvisorFilters();
    this.populateManualServices();
    this.syncManualTimes?.(prefillTime);

    modal?.classList.add('open');
    modal?.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    document.getElementById('manClientName')?.focus();
  }

  /* ==================== MODAL REPROGRAMAR LLAMADA ==================== */

  setupRescheduleModal() {
    const modal = document.getElementById('rescheduleModal');
    const form = document.getElementById('rescheduleForm');
    const dateInput = document.getElementById('resDate');
    const timeSel = document.getElementById('resTime');

    const syncResTimes = (bookingId, preferredTime = null) => {
      if (!timeSel) return;
      const dt = dateInput?.value || this.selectedDateStr;
      const slots = this.store.getTimeSlots();
      const bookings = this.store.getBookings();
      let firstFree = null;
      let preferredFree = false;
      timeSel.innerHTML = slots.map(t => {
        const busyByOther = bookings.some(b => b.id !== bookingId && b.date === dt && b.time === t && b.status !== 'cancelado');
        if (!busyByOther && !firstFree) firstFree = t;
        if (!busyByOther && t === preferredTime) preferredFree = true;
        return `<option value="${t}" ${busyByOther ? 'disabled' : ''}>${t} hs${busyByOther ? ' (Ocupado)' : ''}</option>`;
      }).join('');
      if (preferredFree && preferredTime) {
        timeSel.value = preferredTime;
      } else if (firstFree) {
        timeSel.value = firstFree;
      }
    };
    this.syncRescheduleTimes = syncResTimes;

    dateInput?.addEventListener('change', () => {
      syncResTimes(document.getElementById('resBookingId')?.value);
    });

    const closeModal = () => {
      modal?.classList.remove('open');
      modal?.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
    };

    document.getElementById('btnCloseRescheduleModal')?.addEventListener('click', closeModal);
    document.getElementById('btnCancelRescheduleModal')?.addEventListener('click', closeModal);
    modal?.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal?.classList.contains('open')) closeModal();
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('rescheduleFormError');
      if (errEl) { errEl.textContent = ''; errEl.className = 'form-status'; }

      const id = document.getElementById('resBookingId').value;
      const date = document.getElementById('resDate').value;
      const time = document.getElementById('resTime').value;
      const advisor = document.getElementById('resAdvisor').value;
      const notes = document.getElementById('resNotes').value.trim();

      try {
        await this.store.rescheduleBooking(id, { date, time, advisor, notes }, this.adminPin);
        this.selectedDateStr = date;
        document.getElementById('adminDatePicker').value = date;
        closeModal();
        this.refreshAll();
        this.showToast(`Llamada reprogramada para ${this.store.formatDateHuman(date)} a las ${time} hs.`);
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || 'No se pudo reprogramar.';
          errEl.className = 'form-status error';
        }
      }
    });
  }

  openRescheduleModal(bookingId) {
    const turn = this.store.getBookings().find(b => b.id === bookingId);
    if (!turn) return;
    const modal = document.getElementById('rescheduleModal');
    const errEl = document.getElementById('rescheduleFormError');
    if (errEl) { errEl.textContent = ''; errEl.className = 'form-status'; }

    document.getElementById('resBookingId').value = turn.id;
    document.getElementById('rescheduleClientLabel').textContent = `${turn.clientName} · ${turn.businessName}`;
    document.getElementById('resDate').value = turn.date;
    document.getElementById('resNotes').value = turn.notes || '';
    this.populateAdvisorFilters();
    const advEl = document.getElementById('resAdvisor');
    if (advEl && turn.advisor) advEl.value = turn.advisor;
    this.syncRescheduleTimes?.(turn.id, turn.time);

    modal?.classList.add('open');
    modal?.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
  }

  /* ==================== ACCIONES SOBRE LLAMADAS ==================== */

  async changeStatus(id, newStatus) {
    try {
      const updated = await this.store.updateBookingStatus(id, newStatus, this.adminPin);
      if (!updated) return;
      this.refreshAll();
      this.showToast(`${updated.clientName} → ${window.HBP_BOOKING_STATUSES[newStatus].label}`);
    } catch (err) {
      this.refreshAll();
      this.showToast(err.message || 'No se pudo cambiar el estado.');
    }
  }

  async cancelAndFree(id) {
    try {
      const updated = await this.store.updateBookingStatus(id, 'cancelado', this.adminPin);
      if (!updated) return;
      this.refreshAll();
      this.showToast(`Horario ${updated.time} hs liberado en la web.`);
    } catch (err) {
      this.refreshAll();
      this.showToast(err.message || 'No se pudo liberar el horario.');
    }
  }

  openClientWhatsApp(id) {
    const turn = this.store.getBookings().find(b => b.id === id);
    if (!turn || !turn.clientPhone) return;

    const cleanPhone = turn.clientPhone.replace(/\D/g, '').replace(/^0+/, '');
    if (cleanPhone.length < 7) return;
    const fullPhone = cleanPhone.startsWith('54') ? cleanPhone : `549${cleanPhone}`;
    const msg = encodeURIComponent(
      `¡Hola ${turn.clientName}! 👋 Te escribimos de Head Brand Partner para confirmar nuestra llamada:\n\n` +
      `📅 Fecha: ${this.store.formatDateHuman(turn.date)}\n` +
      `⏰ Horario: ${turn.time} hs (${turn.durationLabel || '20 min'})\n` +
      `🎯 Motivo: ${turn.serviceName}\n\n` +
      `¡Nos vemos ahí!`
    );
    window.open(`https://wa.me/${fullPhone}?text=${msg}`, '_blank', 'noopener,noreferrer');
  }

  /* ==================== HISTORIAL ==================== */

  setupHistoryFilters() {
    ['histAdvisorFilter', 'histSourceFilter', 'histStatusFilter', 'histSearchInput'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => this.renderHistoryList());
      document.getElementById(id)?.addEventListener('change', () => this.renderHistoryList());
    });
  }

  renderHistoryList() {
    const listEl = document.getElementById('adminHistoryList');
    if (!listEl) return;

    const advF = document.getElementById('histAdvisorFilter')?.value || 'todos';
    const srcF = document.getElementById('histSourceFilter')?.value || 'todos';
    const stF = document.getElementById('histStatusFilter')?.value || 'todos';
    const q = (document.getElementById('histSearchInput')?.value || '').trim().toLowerCase();

    const filtered = this.store.getBookings()
      .filter(b => {
        if (advF !== 'todos' && b.advisor !== advF) return false;
        if (srcF !== 'todos' && b.source !== srcF) return false;
        if (stF !== 'todos' && b.status !== stF) return false;
        if (q) {
          const hay = `${b.clientName} ${b.businessName} ${b.clientPhone} ${b.clientEmail} ${b.serviceName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="admin-empty-box">No hay llamadas con los filtros aplicados.</div>`;
      return;
    }

    const esc = (s) => this.store.escapeHtml(s);
    listEl.innerHTML = filtered.map(b => {
      const srcMeta = window.HBP_BOOKING_SOURCES[b.source] || window.HBP_BOOKING_SOURCES.web;
      const stMeta = window.HBP_BOOKING_STATUSES[b.status] || window.HBP_BOOKING_STATUSES.pendiente;
      const safeId = esc(b.id);
      return `
        <article class="admin-slot-card booked">
          <div class="asc-head">
            <div class="asc-left-meta">
              <strong class="asc-time">${esc(this.store.formatDateHuman(b.date))} · ${esc(b.time)} hs</strong>
              <span class="asc-origin ${srcMeta.badgeClass}">${esc(srcMeta.label)}</span>
            </div>
            <span class="asc-status-pill ${stMeta.badgeClass}">${esc(stMeta.label)}</span>
          </div>
          <div class="asc-body">
            <div class="asc-client-row">
              <strong>${esc(b.clientName)}</strong>
              <span class="asc-biz">${esc(b.businessName)}</span>
            </div>
            <div class="asc-service-row">
              <span>${esc(b.serviceName)}</span>
              <span>·</span>
              <span>${esc(b.advisor)}</span>
            </div>
            <div class="asc-contact-chips">
              ${b.clientPhone ? `<span>📱 ${esc(b.clientPhone)}</span>` : ''}
              ${b.googleProfile ? `<span>📍 ${esc(b.googleProfile)}</span>` : ''}
              ${b.instagram ? `<span>📸 ${esc(b.instagram)}</span>` : ''}
            </div>
          </div>
          ${b.status !== 'cancelado' ? `
            <div class="asc-actions">
              ${b.clientPhone ? `<button type="button" class="btn btn-whatsapp btn-sm" onclick="window.hbpAdmin.openClientWhatsApp('${safeId}')">WhatsApp</button>` : ''}
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.hbpAdmin.openRescheduleModal('${safeId}')">↻ Reprogramar</button>
              <button type="button" class="btn btn-secondary btn-sm asc-free-btn" onclick="window.hbpAdmin.cancelAndFree('${safeId}')">✕ Liberar</button>
            </div>
          ` : ''}
        </article>
      `;
    }).join('');
  }

  /* ==================== ADMINISTRAR AGENDA (CONFIGURACIÓN COMPLETA) ==================== */

  setupConfigView() {
    // Toggle mensaje de pausa
    document.getElementById('cfgBookingEnabled')?.addEventListener('change', (e) => {
      const wrap = document.getElementById('cfgPausedMsgWrap');
      if (wrap) wrap.style.display = e.target.checked ? 'none' : 'block';
    });

    // Toggle pausa al mediodía
    document.getElementById('cfgBreakEnabled')?.addEventListener('change', (e) => {
      const wrap = document.getElementById('cfgBreakHoursWrap');
      if (wrap) wrap.style.display = e.target.checked ? 'grid' : 'none';
    });

    // Toggle días de la semana
    document.querySelectorAll('#cfgWeekdaysRow .admin-day-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        btn.classList.toggle('active');
      });
    });

    // 1. Guardar disponibilidad, días y horarios
    document.getElementById('btnSaveConfig')?.addEventListener('click', async () => {
      const bookingEnabled = Boolean(document.getElementById('cfgBookingEnabled')?.checked);
      const pausedMessage = (document.getElementById('cfgPausedMessage')?.value || '').trim();
      const startHour = Number(document.getElementById('cfgStartHour')?.value || 9);
      const endHour = Number(document.getElementById('cfgEndHour')?.value || 17);
      const slotMinutes = Number(document.getElementById('cfgSlotMinutes')?.value || 30);
      const rawLeadVal = document.getElementById('cfgMinLeadMinutes')?.value;
      const minLeadMinutes = (rawLeadVal !== undefined && rawLeadVal !== '') ? Number(rawLeadVal) : 180;
      const horizonDays = Number(document.getElementById('cfgHorizonDays')?.value || 30);
      const breakEnabled = Boolean(document.getElementById('cfgBreakEnabled')?.checked);
      const breakStartHour = Number(document.getElementById('cfgBreakStart')?.value || 13);
      const breakEndHour = Number(document.getElementById('cfgBreakEnd')?.value || 14);

      if (endHour <= startHour) {
        this.showToast('La hora de cierre debe ser mayor que la hora de inicio.');
        return;
      }
      if (breakEnabled && breakEndHour <= breakStartHour) {
        this.showToast('La pausa al mediodía debe terminar después de que empieza.');
        return;
      }

      const workingDays = Array.from(document.querySelectorAll('#cfgWeekdaysRow .admin-day-toggle.active'))
        .map(btn => Number(btn.getAttribute('data-dow')))
        .sort((a, b) => a - b);

      if (workingDays.length === 0) {
        this.showToast('Seleccioná al menos un día hábil.');
        return;
      }

      const rawAdv = (document.getElementById('cfgAdvisors')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
      const advisors = ['Primer asesor disponible', ...(rawAdv.length ? rawAdv : ['Emiliano', 'Diego'])];

      try {
        const saved = await this.store.saveConfig({
          bookingEnabled,
          pausedMessage: pausedMessage || this.store.getDefaultConfig().pausedMessage,
          workingDays,
          allowSaturday: workingDays.includes(6),
          startHour,
          endHour,
          breakEnabled,
          breakStartHour,
          breakEndHour,
          slotMinutes,
          minLeadMinutes,
          horizonDays,
          advisors
        }, this.adminPin);

        this.refreshAll();
        this.showToast(`Agenda actualizada: ${this.store.formatWorkingDaysSummary(saved)} · ${saved.startHour}:00 a ${saved.endHour}:00 hs.`);
      } catch (err) {
        this.showToast(err.message || 'No se pudo guardar la configuración.');
      }
    });

    // 2. Bloquear fechas (feriados / vacaciones)
    document.getElementById('btnAddBlockedDate')?.addEventListener('click', async () => {
      const dateVal = document.getElementById('cfgBlockDateInput')?.value;
      const reasonVal = (document.getElementById('cfgBlockDateReason')?.value || '').trim() || 'Día bloqueado';
      if (!dateVal) {
        this.showToast('Elegí una fecha para bloquear.');
        return;
      }
      const cfg = this.store.getConfig();
      const list = Array.isArray(cfg.blockedDates) ? [...cfg.blockedDates] : [];
      const filtered = list.filter(item => (typeof item === 'string' ? item : item.date) !== dateVal);
      filtered.push({ date: dateVal, reason: reasonVal });
      filtered.sort((a, b) => a.date.localeCompare(b.date));

      try {
        await this.store.saveConfig({ blockedDates: filtered }, this.adminPin);
        document.getElementById('cfgBlockDateInput').value = '';
        document.getElementById('cfgBlockDateReason').value = '';
        this.refreshAll();
        this.showToast(`Fecha ${this.store.formatDateHuman(dateVal)} bloqueada en el turnero.`);
      } catch (err) {
        this.showToast(err.message || 'No se pudo bloquear la fecha.');
      }
    });

    // 3. Motivos de llamada (Paso 1)
    document.getElementById('btnAddCallType')?.addEventListener('click', () => {
      this.captureCallTypesFromDOM();
      this.editingCallTypes.push({
        id: 'motivo-' + String(Date.now()).slice(-4),
        name: 'Nueva reunión de consulta',
        shortName: 'Consulta',
        desc: 'Reunión breve para conversar tu proyecto.',
        duration: '20 min',
        durationMinutes: 20,
        tag: 'Gratis · 20 min',
        enabled: true
      });
      this.renderCallTypesEditor();
    });

    document.getElementById('btnResetCallTypes')?.addEventListener('click', async () => {
      try {
        this.editingCallTypes = this.store.getDefaultCallTypes();
        await this.store.saveConfig({ callTypes: this.editingCallTypes }, this.adminPin);
        this.refreshAll();
        this.showToast('Motivos de llamada restaurados a los valores originales.');
      } catch (err) {
        this.showToast(err.message || 'No se pudieron restaurar los motivos.');
      }
    });

    document.getElementById('btnSaveCallTypes')?.addEventListener('click', async () => {
      this.captureCallTypesFromDOM();
      const valid = this.editingCallTypes.filter(t => t.name && t.name.trim().length > 0);
      if (valid.length === 0) {
        this.showToast('Debe quedar al menos un motivo de llamada.');
        return;
      }
      if (!valid.some(t => t.enabled !== false)) {
        valid[0].enabled = true;
      }
      try {
        await this.store.saveConfig({ callTypes: valid }, this.adminPin);
        this.refreshAll();
        this.showToast('Motivos de llamada guardados en el turnero.');
      } catch (err) {
        this.showToast(err.message || 'No se pudieron guardar los motivos.');
      }
    });

    // 4. Cambio seguro de clave secreta
    document.getElementById('adminChangePinForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const stEl = document.getElementById('cfgPinStatus');
      const curPin = (document.getElementById('cfgCurrentPin')?.value || '').trim();
      const newPin = (document.getElementById('cfgNewPin')?.value || '').trim();
      const repPin = (document.getElementById('cfgConfirmPin')?.value || '').trim();

      const setMsg = (txt, cls) => {
        if (!stEl) return;
        stEl.textContent = txt;
        stEl.className = `form-status ${cls}`;
      };

      if (!curPin || !newPin || !repPin) {
        setMsg('Completá los tres campos para actualizar la clave.', 'error');
        return;
      }
      if (newPin.length < 8) {
        setMsg('La nueva clave secreta debe tener al menos 8 caracteres.', 'error');
        return;
      }
      if (newPin !== repPin) {
        setMsg('Las nuevas claves no coinciden.', 'error');
        return;
      }

      const res = await this.store.changeAdminPin(curPin, newPin);
      if (!res.ok) {
        setMsg(res.message || 'No se pudo cambiar la clave.', 'error');
        return;
      }

      this.adminPin = newPin;
      sessionStorage.setItem(this.sessionPinKey, newPin);
      document.getElementById('adminChangePinForm').reset();
      setMsg('✓ Clave secreta actualizada y encriptada correctamente.', 'success');
      this.showToast('Clave secreta actualizada con éxito.');
    });
  }

  async removeBlockedDate(dateStr) {
    try {
      const cfg = this.store.getConfig();
      const filtered = (cfg.blockedDates || []).filter(item => (typeof item === 'string' ? item : item.date) !== dateStr);
      await this.store.saveConfig({ blockedDates: filtered }, this.adminPin);
      this.refreshAll();
      this.showToast(`Fecha ${this.store.formatDateHuman(dateStr)} habilitada nuevamente.`);
    } catch (err) {
      this.showToast(err.message || 'No se pudo quitar la fecha bloqueada.');
    }
  }

  captureCallTypesFromDOM() {
    const rows = document.querySelectorAll('#cfgCallTypesList .admin-ct-card');
    if (rows.length === 0) return;
    this.editingCallTypes = Array.from(rows).map((row, idx) => {
      const id = row.getAttribute('data-ct-id') || `motivo-${idx + 1}`;
      const name = row.querySelector('[data-ct-field="name"]')?.value.trim() || '';
      const desc = row.querySelector('[data-ct-field="desc"]')?.value.trim() || '';
      const tag = row.querySelector('[data-ct-field="tag"]')?.value.trim() || '';
      const durMin = Number(row.querySelector('[data-ct-field="duration"]')?.value || 20);
      const enabled = Boolean(row.querySelector('[data-ct-field="enabled"]')?.checked);
      return {
        id,
        name,
        shortName: name.slice(0, 26) || 'Reunión',
        desc,
        duration: `${durMin} min`,
        durationMinutes: durMin,
        tag: tag || `Gratis · ${durMin} min`,
        enabled
      };
    });
  }

  removeCallTypeAt(idx) {
    this.captureCallTypesFromDOM();
    if (this.editingCallTypes.length <= 1) {
      this.showToast('Debe quedar al menos un motivo de llamada.');
      return;
    }
    this.editingCallTypes.splice(idx, 1);
    this.renderCallTypesEditor();
  }

  renderBlockedDatesList(cfg) {
    const box = document.getElementById('cfgBlockedDatesList');
    if (!box) return;
    const list = Array.isArray(cfg.blockedDates) ? cfg.blockedDates : [];
    if (list.length === 0) {
      box.innerHTML = `<div class="admin-empty-mini">No hay fechas bloqueadas cargadas.</div>`;
      return;
    }
    const esc = (s) => this.store.escapeHtml(s);
    box.innerHTML = list.map(item => {
      const dt = typeof item === 'string' ? item : item.date;
      const reason = typeof item === 'string' ? 'Día bloqueado' : (item.reason || 'Día bloqueado');
      return `
        <div class="admin-blocked-chip">
          <div>
            <strong>${esc(this.store.formatDateHuman(dt))}</strong>
            <span>${esc(reason)}</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm asc-free-btn" onclick="window.hbpAdmin.removeBlockedDate('${esc(dt)}')">✕ Quitar</button>
        </div>
      `;
    }).join('');
  }

  renderCallTypesEditor() {
    const box = document.getElementById('cfgCallTypesList');
    if (!box) return;
    const esc = (s) => this.store.escapeHtml(s);
    box.innerHTML = this.editingCallTypes.map((ct, idx) => `
      <div class="admin-ct-card" data-ct-id="${esc(ct.id)}">
        <div class="admin-ct-top">
          <label class="admin-check-label">
            <input type="checkbox" data-ct-field="enabled" ${ct.enabled !== false ? 'checked' : ''}>
            <span>Visible en el turnero</span>
          </label>
          ${this.editingCallTypes.length > 1 ? `<button type="button" class="btn btn-secondary btn-sm asc-free-btn" onclick="window.hbpAdmin.removeCallTypeAt(${idx})">✕ Eliminar</button>` : ''}
        </div>
        <div class="admin-ct-grid">
          <div class="form-group">
            <label class="form-label">Título del motivo</label>
            <input type="text" class="form-control" data-ct-field="name" value="${esc(ct.name)}">
          </div>
          <div class="form-group">
            <label class="form-label">Duración</label>
            <select class="form-control" data-ct-field="duration">
              <option value="15" ${Number(ct.durationMinutes) === 15 ? 'selected' : ''}>15 min</option>
              <option value="20" ${Number(ct.durationMinutes) === 20 ? 'selected' : ''}>20 min</option>
              <option value="30" ${Number(ct.durationMinutes) === 30 ? 'selected' : ''}>30 min</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Etiqueta destacada</label>
            <input type="text" class="form-control" data-ct-field="tag" value="${esc(ct.tag || '')}" placeholder="Ej. Gratis · Más elegida">
          </div>
        </div>
        <div class="form-group" style="margin-top:8px;">
          <label class="form-label">Descripción breve</label>
          <input type="text" class="form-control" data-ct-field="desc" value="${esc(ct.desc || '')}">
        </div>
      </div>
    `).join('');
  }

  syncConfigUI() {
    const cfg = this.store.getConfig();
    const enEl = document.getElementById('cfgBookingEnabled');
    const pmWrap = document.getElementById('cfgPausedMsgWrap');
    const pmEl = document.getElementById('cfgPausedMessage');
    const sEl = document.getElementById('cfgStartHour');
    const eEl = document.getElementById('cfgEndHour');
    const dEl = document.getElementById('cfgSlotMinutes');
    const leadEl = document.getElementById('cfgMinLeadMinutes');
    const horEl = document.getElementById('cfgHorizonDays');
    const advEl = document.getElementById('cfgAdvisors');
    const brkEl = document.getElementById('cfgBreakEnabled');
    const brkWrap = document.getElementById('cfgBreakHoursWrap');
    const brkS = document.getElementById('cfgBreakStart');
    const brkE = document.getElementById('cfgBreakEnd');
    const stEl = document.getElementById('cfgLiveStatus');

    if (enEl) enEl.checked = cfg.bookingEnabled !== false;
    if (pmWrap) pmWrap.style.display = cfg.bookingEnabled === false ? 'block' : 'none';
    if (pmEl) pmEl.value = cfg.pausedMessage || '';

    document.querySelectorAll('#cfgWeekdaysRow .admin-day-toggle').forEach(btn => {
      const dow = Number(btn.getAttribute('data-dow'));
      btn.classList.toggle('active', this.store.isWorkingDay(dow, cfg));
    });

    if (sEl) sEl.value = String(cfg.startHour || 9);
    if (eEl) eEl.value = String(cfg.endHour || 17);
    if (dEl) dEl.value = String(cfg.slotMinutes || 30);
    if (leadEl) leadEl.value = String(Number.isFinite(Number(cfg.minLeadMinutes)) ? cfg.minLeadMinutes : 180);
    if (horEl) horEl.value = String(cfg.horizonDays || 30);
    if (brkEl) brkEl.checked = Boolean(cfg.breakEnabled);
    if (brkWrap) brkWrap.style.display = cfg.breakEnabled ? 'grid' : 'none';
    if (brkS) brkS.value = String(cfg.breakStartHour || 13);
    if (brkE) brkE.value = String(cfg.breakEndHour || 14);

    if (advEl) {
      const named = (cfg.advisors || []).filter(a => !a.toLowerCase().includes('primer'));
      advEl.value = named.join(', ');
    }
    if (stEl) {
      const statusTxt = cfg.bookingEnabled === false ? '⏸ Pausada' : '● Activa';
      stEl.textContent = `${statusTxt} · ${this.store.formatWorkingDaysSummary(cfg)} ${cfg.startHour}:00–${cfg.endHour}:00 hs · ${cfg.slotMinutes} min`;
    }

    this.renderBlockedDatesList(cfg);
    this.editingCallTypes = this.store.getAllCallTypes().map(t => ({ ...t }));
    this.renderCallTypesEditor();
  }

  showToast(msg) {
    const box = document.getElementById('adminToastContainer');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'hbp-toast';
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.hbpAdmin = new HbpAgendaAdmin();
});
