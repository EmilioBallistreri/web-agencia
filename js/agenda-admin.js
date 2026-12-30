/**
 * HEAD BRAND PARTNER — Controlador del Panel de Agenda para Socios (admin-agenda.html)
 * Réplica adaptada del Panel Dueño de Vadón (Agenda diaria + Historial + Configuración + Carga manual)
 */

class HbpAgendaAdmin {
  constructor() {
    this.store = window.hbpAgendaStore;
    this.sessionPinKey = 'hbp_admin_session_pin';
    this.adminPin = sessionStorage.getItem(this.sessionPinKey) || '';
    this.selectedDateStr = this.store.getNextWeekdayIso(0);
    // Si hoy es día hábil, arrancar en hoy
    const todayDow = new Date().getDay();
    if (todayDow >= 1 && todayDow <= 5) {
      this.selectedDateStr = this.store.getTodayIso();
    }
    this.selectedAdvisorFilter = 'todos';
    this.slotViewFilter = 'all';

    this.init();
  }

  init() {
    this.setupPinGate();
    this.setupTabs();
    this.setupAgendaControls();
    this.setupManualModal();
    this.setupHistoryFilters();
    this.setupConfigView();

    window.addEventListener('storage', () => {
      if (this.adminPin) this.refreshAll();
    });

    if (this.adminPin) {
      this.tryUnlockWithPin(this.adminPin, true);
    }
  }

  /* ==================== ACCESO CON CLAVE PARA SOCIOS ==================== */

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

    const manAdv = document.getElementById('manAdvisor');
    if (manAdv) {
      manAdv.innerHTML = advisors.map(a => `<option value="${this.store.escapeHtml(a)}">${this.store.escapeHtml(a)}</option>`).join('');
    }
  }

  renderAgendaDay() {
    const listEl = document.getElementById('adminAgendaList');
    const titleEl = document.getElementById('agendaBoardTitle');
    if (!listEl) return;

    const isToday = this.selectedDateStr === this.store.getTodayIso();
    if (titleEl) {
      titleEl.textContent = isToday ? `Hoy · ${this.store.formatDateHuman(this.selectedDateStr)}` : `Agenda · ${this.store.formatDateHuman(this.selectedDateStr)}`;
    }

    const slots = this.store.getTimeSlots();
    const activeTurns = this.store.getActiveBookingsFor(this.selectedDateStr);
    const filteredTurns = this.selectedAdvisorFilter === 'todos'
      ? activeTurns
      : activeTurns.filter(t => t.advisor === this.selectedAdvisorFilter);

    const doneCount = activeTurns.filter(t => t.status === 'atendido').length;
    const freeCount = Math.max(0, slots.length - activeTurns.length);

    document.getElementById('kpiTotal').textContent = activeTurns.length;
    document.getElementById('kpiFree').textContent = freeCount;
    document.getElementById('kpiDone').textContent = doneCount;

    const esc = (s) => this.store.escapeHtml(s);
    let html = '';

    slots.forEach(timeSlot => {
      const turn = filteredTurns.find(t => t.time === timeSlot);
      const anyTurnAtSlot = activeTurns.find(t => t.time === timeSlot);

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
              <a href="${calUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">📅 Calendar</a>
              <button type="button" class="btn btn-secondary btn-sm asc-free-btn" onclick="window.hbpAdmin.cancelAndFree('${safeId}')">✕ Liberar</button>
            </div>
          </article>
        `;
      } else if (anyTurnAtSlot && this.selectedAdvisorFilter !== 'todos') {
        return;
      } else if (this.slotViewFilter === 'all') {
        html += `
          <div class="admin-slot-card free">
            <div class="asc-free-left">
              <strong class="asc-time-muted">${esc(timeSlot)} hs</strong>
              <span class="asc-free-pill">Libre</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.hbpAdmin.openManualModal('${esc(timeSlot)}')">
              + Cargar llamada
            </button>
          </div>
        `;
      }
    });

    listEl.innerHTML = html || `<div class="admin-empty-box">No hay llamadas agendadas para este filtro.</div>`;
  }

  /* ==================== MODAL CARGA MANUAL ==================== */

  setupManualModal() {
    const modal = document.getElementById('manualBookingModal');
    const form = document.getElementById('manualBookingForm');
    const srvSel = document.getElementById('manService');
    const dateInput = document.getElementById('manDate');
    const timeSel = document.getElementById('manTime');

    if (srvSel) {
      srvSel.innerHTML = window.HBP_CALL_TYPES.map(s =>
        `<option value="${s.id}">${this.store.escapeHtml(s.shortName)} (${s.duration})</option>`
      ).join('');
    }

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
        });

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
    this.syncManualTimes?.(prefillTime);

    modal?.classList.add('open');
    modal?.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    document.getElementById('manClientName')?.focus();
  }

  /* ==================== ACCIONES SOBRE LLAMADAS ==================== */

  async changeStatus(id, newStatus) {
    const updated = await this.store.updateBookingStatus(id, newStatus, this.adminPin);
    if (!updated) return;
    this.refreshAll();
    this.showToast(`${updated.clientName} → ${window.HBP_BOOKING_STATUSES[newStatus].label}`);
  }

  async cancelAndFree(id) {
    const updated = await this.store.updateBookingStatus(id, 'cancelado', this.adminPin);
    if (!updated) return;
    this.refreshAll();
    this.showToast(`Horario ${updated.time} hs liberado en la web.`);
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
              <button type="button" class="btn btn-secondary btn-sm asc-free-btn" onclick="window.hbpAdmin.cancelAndFree('${safeId}')">✕ Liberar</button>
            </div>
          ` : ''}
        </article>
      `;
    }).join('');
  }

  /* ==================== CONFIGURACIÓN ==================== */

  setupConfigView() {
    document.getElementById('btnSaveConfig')?.addEventListener('click', async () => {
      const startHour = Number(document.getElementById('cfgStartHour')?.value || 9);
      const endHour = Number(document.getElementById('cfgEndHour')?.value || 17);
      const slotMinutes = Number(document.getElementById('cfgSlotMinutes')?.value || 30);
      const allowSaturday = Boolean(document.getElementById('cfgAllowSaturday')?.checked);
      const rawAdv = (document.getElementById('cfgAdvisors')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
      const advisors = ['Primer asesor disponible', ...(rawAdv.length ? rawAdv : ['Emiliano', 'Diego'])];
      const newAdminPin = (document.getElementById('cfgNewPin')?.value || '').trim();

      const saved = await this.store.saveConfig({
        startHour,
        endHour,
        slotMinutes,
        allowSaturday,
        advisors,
        ...(newAdminPin.length >= 4 ? { newAdminPin } : {})
      }, this.adminPin);

      if (newAdminPin.length >= 4) {
        this.adminPin = newAdminPin;
        sessionStorage.setItem(this.sessionPinKey, newAdminPin);
        document.getElementById('cfgNewPin').value = '';
      }

      this.refreshAll();
      this.showToast(`Configuración guardada (${saved.startHour}:00 a ${saved.endHour}:00 hs · bloques de ${saved.slotMinutes} min).`);
    });
  }

  syncConfigUI() {
    const cfg = this.store.getConfig();
    const sEl = document.getElementById('cfgStartHour');
    const eEl = document.getElementById('cfgEndHour');
    const dEl = document.getElementById('cfgSlotMinutes');
    const satEl = document.getElementById('cfgAllowSaturday');
    const advEl = document.getElementById('cfgAdvisors');
    const stEl = document.getElementById('cfgLiveStatus');

    if (sEl) sEl.value = String(cfg.startHour || 9);
    if (eEl) eEl.value = String(cfg.endHour || 17);
    if (dEl) dEl.value = String(cfg.slotMinutes || 30);
    if (satEl) satEl.checked = Boolean(cfg.allowSaturday);
    if (advEl) {
      const named = (cfg.advisors || []).filter(a => !a.toLowerCase().includes('primer'));
      advEl.value = named.join(', ');
    }
    if (stEl) {
      stEl.textContent = `Activo en web: ${cfg.allowSaturday ? 'Lun a Sáb' : 'Lun a Vie'} ${cfg.startHour}:00–${cfg.endHour}:00 hs · Bloques de ${cfg.slotMinutes} min`;
    }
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
