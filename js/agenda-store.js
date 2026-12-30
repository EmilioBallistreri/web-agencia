/**
 * HEAD BRAND PARTNER — Almacén Compartido de Agenda de Llamadas
 * Basado en la arquitectura del sistema de turnos Vadón:
 * - Sincroniza con agenda-api.php en servidor (DonWeb) para acceso real multi-dispositivo de ambos socios
 * - Fallback automático a localStorage + evento 'storage' al probar en local sin servidor PHP
 * - Bloques de máximo 30 minutos dentro del horario convenido de la agencia (Lun-Vie 9 a 17 hs)
 */

const HBP_AGENDA_BRAND = {
  name: 'Head Brand Partner',
  whatsappRaw: '5493513559835',
  email: 'cuentas@headbrandpartner.com.ar',
  hoursDisplay: 'Lunes a viernes de 9:00 a 17:00 hs'
};

const HBP_CALL_TYPES = [
  {
    id: 'demo-presencia-local',
    name: 'Llamada Demo · Presencia Local',
    shortName: 'Demo Presencia Local',
    desc: 'Te mostramos una propuesta gratis de tu nueva web, ficha de Google y turnero.',
    duration: '20 min',
    durationMinutes: 20,
    tag: 'Gratis · Más elegida'
  },
  {
    id: 'estrategia-ads',
    name: 'Consultoría de Marketing & Publicidad',
    shortName: 'Marketing & Ads',
    desc: 'Revisamos cómo escalar tus consultas con Google Ads, Meta Ads y estrategia digital.',
    duration: '30 min',
    durationMinutes: 30,
    tag: 'Gratis · 30 min'
  },
  {
    id: 'web-branding-medida',
    name: 'Sitio Web, Ecommerce o Branding',
    shortName: 'Web / Branding',
    desc: 'Conversamos tu proyecto a medida (Landing, Tienda Nube, identidad o redes).',
    duration: '30 min',
    durationMinutes: 30,
    tag: 'Gratis · 30 min'
  }
];

const HBP_BOOKING_SOURCES = {
  web: { label: 'Web Online', badgeClass: 'src-web' },
  whatsapp: { label: 'WhatsApp', badgeClass: 'src-wa' },
  telefono: { label: 'Teléfono', badgeClass: 'src-phone' },
  instagram: { label: 'Instagram DM', badgeClass: 'src-ig' },
  presencial: { label: 'Referido / Directo', badgeClass: 'src-local' }
};

const HBP_BOOKING_STATUSES = {
  pendiente: { label: 'Pendiente', badgeClass: 'st-pendiente' },
  confirmado: { label: 'Confirmada', badgeClass: 'st-confirmado' },
  atendido: { label: 'Realizada', badgeClass: 'st-atendido' },
  'no-asistio': { label: 'No asistió', badgeClass: 'st-no-asistio' },
  cancelado: { label: 'Cancelada', badgeClass: 'st-cancelado' }
};

const HBP_STORAGE_KEYS = {
  BOOKINGS: 'hbp_agenda_bookings_v1',
  CONFIG: 'hbp_agenda_config_v1'
};

class HbpAgendaStore {
  constructor() {
    this.memoryFallback = {};
    this.remoteBusySlots = null;
    this.serverAvailable = false;
    this.ensureSeedData();
  }

  storageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return this.memoryFallback[key] ?? null;
    }
  }

  storageSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      this.memoryFallback[key] = value;
    }
  }

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  formatDateIso(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  getTodayIso() {
    return this.formatDateIso(new Date());
  }

  getNextWeekdayIso(offsetDays = 1) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    while (d.getDay() === 0 || d.getDay() === 6) {
      d.setDate(d.getDate() + 1);
    }
    return this.formatDateIso(d);
  }

  formatDateHuman(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  getDefaultConfig() {
    return {
      startHour: 9,
      endHour: 17,
      slotMinutes: 30, // Máximo 30 min según solicitud
      allowSaturday: false,
      advisors: ['Primer asesor disponible', 'Emiliano', 'Diego'],
      adminPin: 'HBP2026'
    };
  }

  ensureSeedData() {
    if (!this.storageGet(HBP_STORAGE_KEYS.CONFIG)) {
      this.storageSet(HBP_STORAGE_KEYS.CONFIG, JSON.stringify(this.getDefaultConfig()));
    }

    if (!this.storageGet(HBP_STORAGE_KEYS.BOOKINGS)) {
      const nextDay = this.getNextWeekdayIso(1);
      const dayAfter = this.getNextWeekdayIso(2);
      const seed = [
        {
          id: 'HBP-1001',
          serviceId: 'demo-presencia-local',
          serviceName: 'Llamada Demo · Presencia Local',
          durationMinutes: 20,
          durationLabel: '20 min',
          advisor: 'Emiliano',
          date: nextDay,
          time: '10:30',
          clientName: 'Luciana Peralta',
          businessName: 'Estética Villa Allende',
          clientPhone: '351 612-4480',
          clientEmail: 'luciana@esteticava.com',
          googleProfile: 'Estética Villa Allende - Av. Goycoechea',
          instagram: '@esteticavillaallende',
          notes: 'Quiere ver propuesta web + display de reseñas',
          source: 'web',
          status: 'confirmado',
          createdAt: new Date(Date.now() - 5400000).toISOString()
        },
        {
          id: 'HBP-1002',
          serviceId: 'estrategia-ads',
          serviceName: 'Consultoría de Marketing & Publicidad',
          durationMinutes: 30,
          durationLabel: '30 min',
          advisor: 'Diego',
          date: nextDay,
          time: '15:00',
          clientName: 'Diego Fernández',
          businessName: 'Climatización Norte',
          clientPhone: '351 544-9012',
          clientEmail: 'info@climatizacionnorte.com.ar',
          googleProfile: 'Climatización Norte Córdoba',
          instagram: '@climatizacion.norte',
          notes: 'Instalación de aires acondicionados y electricidad',
          source: 'whatsapp',
          status: 'pendiente',
          createdAt: new Date(Date.now() - 1800000).toISOString()
        },
        {
          id: 'HBP-1003',
          serviceId: 'demo-presencia-local',
          serviceName: 'Llamada Demo · Presencia Local',
          durationMinutes: 20,
          durationLabel: '20 min',
          advisor: 'Primer asesor disponible',
          date: dayAfter,
          time: '11:30',
          clientName: 'Martín Aguirre',
          businessName: 'Aberturas del Sur',
          clientPhone: '351 488-2219',
          clientEmail: 'martin@aberturasdelsur.com',
          googleProfile: 'Aberturas del Sur',
          instagram: '@aberturasdelsur',
          notes: 'Consulta desde campaña Google',
          source: 'web',
          status: 'pendiente',
          createdAt: new Date().toISOString()
        }
      ];
      this.storageSet(HBP_STORAGE_KEYS.BOOKINGS, JSON.stringify(seed));
    }
  }

  getConfig() {
    try {
      const parsed = JSON.parse(this.storageGet(HBP_STORAGE_KEYS.CONFIG));
      return { ...this.getDefaultConfig(), ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    } catch (e) {
      return this.getDefaultConfig();
    }
  }

  saveConfigLocal(partial) {
    const updated = { ...this.getConfig(), ...partial };
    this.storageSet(HBP_STORAGE_KEYS.CONFIG, JSON.stringify(updated));
    return updated;
  }

  getTimeSlots(config = null) {
    const cfg = config || this.getConfig();
    const startH = Number(cfg.startHour) || 9;
    const endH = Number(cfg.endHour) || 17;
    const step = Number(cfg.slotMinutes) === 20 ? 20 : 30;
    const slots = [];
    const startMin = startH * 60;
    const endMin = endH * 60;

    for (let m = startMin; m + step <= endMin; m += step) {
      const hh = String(Math.floor(m / 60)).padStart(2, '0');
      const mm = String(m % 60).padStart(2, '0');
      slots.push(`${hh}:${mm}`);
    }
    return slots;
  }

  getBookings() {
    try {
      const parsed = JSON.parse(this.storageGet(HBP_STORAGE_KEYS.BOOKINGS));
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  saveBookingsLocal(list) {
    this.storageSet(HBP_STORAGE_KEYS.BOOKINGS, JSON.stringify(list));
  }

  getActiveBookingsFor(dateStr) {
    return this.getBookings().filter(b => b.date === dateStr && b.status !== 'cancelado');
  }

  isSlotBooked(dateStr, timeStr) {
    if (this.serverAvailable && Array.isArray(this.remoteBusySlots)) {
      return this.remoteBusySlots.some(s => s.date === dateStr && s.time === timeStr);
    }
    return this.getBookings().some(
      b => b.date === dateStr && b.time === timeStr && b.status !== 'cancelado'
    );
  }

  isSlotPast(dateStr, timeStr) {
    const todayStr = this.getTodayIso();
    if (dateStr < todayStr) return true;
    if (dateStr > todayStr) return false;
    const [h, m] = timeStr.split(':').map(Number);
    const now = new Date();
    // Margen mínimo de 30 min respecto a la hora actual
    return (h * 60 + m) <= (now.getHours() * 60 + now.getMinutes() + 30);
  }

  /* ==================== SINCRONIZACIÓN CON SERVIDOR PHP (DONWEB) ==================== */

  async syncPublicFromServer() {
    try {
      const res = await fetch('agenda-api.php?action=public_state', { cache: 'no-store' });
      if (!res.ok) return false;
      const json = await res.json();
      if (json && json.success && json.data) {
        this.serverAvailable = true;
        if (json.data.config) {
          this.saveConfigLocal(json.data.config);
        }
        if (Array.isArray(json.data.busySlots)) {
          this.remoteBusySlots = json.data.busySlots;
        }
        return true;
      }
    } catch (e) {
      // Modo local / sin PHP: funciona con localStorage automáticamente
    }
    return false;
  }

  async verifyAdminPin(pin) {
    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_pin', pin })
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        this.serverAvailable = true;
        if (json.data.config) this.saveConfigLocal(json.data.config);
        if (Array.isArray(json.data.bookings)) this.saveBookingsLocal(json.data.bookings);
        return { ok: true, mode: 'server' };
      }
      if (res.status === 401) {
        return { ok: false, message: json.message || 'Clave incorrecta.' };
      }
    } catch (e) {
      // Fallback local sin PHP
    }
    const localPin = this.getConfig().adminPin || 'HBP2026';
    if (pin === localPin) {
      return { ok: true, mode: 'local' };
    }
    return { ok: false, message: 'Clave incorrecta.' };
  }

  async syncAdminFromServer(pin) {
    try {
      const res = await fetch('agenda-api.php?action=admin_state', {
        headers: { 'X-Admin-Pin': pin },
        cache: 'no-store'
      });
      if (!res.ok) return false;
      const json = await res.json();
      if (json && json.success && json.data) {
        this.serverAvailable = true;
        if (json.data.config) this.saveConfigLocal(json.data.config);
        if (Array.isArray(json.data.bookings)) this.saveBookingsLocal(json.data.bookings);
        return true;
      }
    } catch (e) {
      // Fallback local
    }
    return false;
  }

  async createBooking(payload) {
    if (!payload.date || !payload.time) {
      throw new Error('Por favor seleccioná una fecha y un horario disponibles.');
    }
    if (this.isSlotBooked(payload.date, payload.time)) {
      throw new Error(`El horario de las ${payload.time} hs ya se encuentra ocupado. Elegí otro disponible.`);
    }

    const srv = HBP_CALL_TYPES.find(s => s.id === payload.serviceId) || HBP_CALL_TYPES[0];
    const bodyPayload = {
      action: 'create_booking',
      serviceId: srv.id,
      serviceName: payload.serviceName || srv.name,
      durationMinutes: Math.min(30, Number(payload.durationMinutes || srv.durationMinutes || 20)),
      durationLabel: payload.durationLabel || srv.duration,
      advisor: payload.advisor || (this.getConfig().advisors[0] || 'Primer asesor disponible'),
      date: payload.date,
      time: payload.time,
      clientName: String(payload.clientName || '').trim(),
      businessName: String(payload.businessName || '').trim() || 'Sin especificar',
      clientPhone: String(payload.clientPhone || '').trim(),
      clientEmail: String(payload.clientEmail || '').trim(),
      googleProfile: String(payload.googleProfile || '').trim(),
      instagram: String(payload.instagram || '').trim(),
      notes: String(payload.notes || '').trim(),
      source: payload.source || 'web',
      status: payload.status || (payload.source === 'web' ? 'pendiente' : 'confirmado')
    };

    // Intentar persistir en servidor PHP primero
    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload)
      });
      if (res.status === 409) {
        const errJson = await res.json();
        const conflictErr = new Error(errJson.message || 'Ese horario acaba de ocuparse.');
        conflictErr.isConflict = true;
        throw conflictErr;
      }
      if (res.ok) {
        const json = await res.json();
        if (json && json.success && json.booking) {
          this.serverAvailable = true;
          const list = this.getBookings();
          list.push(json.booking);
          this.saveBookingsLocal(list);
          if (Array.isArray(this.remoteBusySlots)) {
            this.remoteBusySlots.push({ date: json.booking.date, time: json.booking.time, advisor: json.booking.advisor });
          }
          return json.booking;
        }
      }
    } catch (err) {
      if (err && err.isConflict) {
        throw err;
      }
      // Sin servidor PHP: guardar en localStorage
    }

    const randSuffix = Math.floor(10 + Math.random() * 90);
    const localBooking = {
      ...bodyPayload,
      id: 'HBP-' + String(Date.now()).slice(-4) + String(randSuffix),
      createdAt: new Date().toISOString()
    };
    delete localBooking.action;

    const list = this.getBookings();
    list.push(localBooking);
    this.saveBookingsLocal(list);
    return localBooking;
  }

  async updateBookingStatus(bookingId, newStatus, adminPin = '') {
    if (!HBP_BOOKING_STATUSES[newStatus]) return null;

    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': adminPin },
        body: JSON.stringify({ action: 'update_status', id: bookingId, status: newStatus, pin: adminPin })
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.success) this.serverAvailable = true;
      }
    } catch (e) {
      // Fallback local
    }

    const list = this.getBookings();
    const target = list.find(b => b.id === bookingId);
    if (!target) return null;
    target.status = newStatus;
    target.updatedAt = new Date().toISOString();
    this.saveBookingsLocal(list);
    return target;
  }

  async saveConfig(partialConfig, adminPin = '') {
    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': adminPin },
        body: JSON.stringify({ action: 'save_config', config: partialConfig, pin: adminPin })
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.success && json.config) {
          this.serverAvailable = true;
          this.saveConfigLocal(json.config);
          return json.config;
        }
      }
    } catch (e) {
      // Fallback local
    }

    const cleaned = { ...partialConfig };
    if (cleaned.newAdminPin && cleaned.newAdminPin.length >= 4) {
      cleaned.adminPin = cleaned.newAdminPin;
    }
    delete cleaned.newAdminPin;
    return this.saveConfigLocal(cleaned);
  }

  buildGoogleCalendarUrl(booking) {
    const [y, m, d] = booking.date.split('-').map(Number);
    const [rawH, rawMin] = booking.time.split(':').map(Number);
    const startH = Number.isFinite(rawH) ? rawH : 11;
    const startMin = Number.isFinite(rawMin) ? rawMin : 0;
    const dur = Math.min(30, Number(booking.durationMinutes || 20));

    const start = new Date(y, m - 1, d, startH, startMin);
    const end = new Date(start.getTime() + dur * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (dt) =>
      `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;

    const title = `${booking.serviceName} (${booking.durationLabel}) - ${booking.businessName} x Head Brand Partner`;
    const details =
      `Código: #${booking.id}\n` +
      `Asesor: ${booking.advisor}\n` +
      `Cliente: ${booking.clientName}\n` +
      `Negocio: ${booking.businessName}\n` +
      `WhatsApp: ${booking.clientPhone}\n` +
      `Email: ${booking.clientEmail}\n` +
      `Ficha Google: ${booking.googleProfile || 'No informado'}\n` +
      `Instagram: ${booking.instagram || 'No informado'}`;

    return (
      `https://calendar.google.com/calendar/render?action=TEMPLATE` +
      `&text=${encodeURIComponent(title)}` +
      `&dates=${fmt(start)}/${fmt(end)}` +
      `&ctz=America/Argentina/Buenos_Aires` +
      `&details=${encodeURIComponent(details)}` +
      `&add=${encodeURIComponent(HBP_AGENDA_BRAND.email)}`
    );
  }
}

window.HBP_AGENDA_BRAND = HBP_AGENDA_BRAND;
window.HBP_CALL_TYPES = HBP_CALL_TYPES;
window.HBP_BOOKING_SOURCES = HBP_BOOKING_SOURCES;
window.HBP_BOOKING_STATUSES = HBP_BOOKING_STATUSES;
window.hbpAgendaStore = new HbpAgendaStore();
