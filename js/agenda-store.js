/**
 * HEAD BRAND PARTNER — Almacén Compartido de Agenda de Llamadas
 * - Autenticación segura por hash SHA-256 con salt (la clave secreta NUNCA está en texto plano en el código)
 * - Sincroniza con agenda-api.php en servidor (DonWeb) para acceso real multi-dispositivo
 * - Fallback automático a localStorage + evento 'storage' al probar en local sin servidor PHP
 * - Soporta días laborables, corte de mediodía, feriados/fechas bloqueadas, bloqueos por horario,
 *   motivos de llamada editables y pausa temporal de agenda online.
 */

const HBP_AGENDA_BRAND = {
  name: 'Head Brand Partner',
  whatsappRaw: '5493513559835',
  email: 'cuentas@headbrandpartner.com.ar',
  hoursDisplay: 'Lunes a viernes de 9:00 a 17:00 hs'
};

const HBP_AUTH_SALT = 'hbp-agenda-auth-v2::';
const HBP_DEFAULT_PIN_HASH = '0b5e19f78f3f16d810632c524854ef05d8c49274683791f136e305d54f548866';

const HBP_CALL_TYPES = [
  {
    id: 'demo-presencia-local',
    name: 'Llamada Demo · Presencia Local',
    shortName: 'Demo Presencia Local',
    desc: 'Te mostramos una propuesta gratis de tu nueva web, ficha de Google y turnero.',
    duration: '20 min',
    durationMinutes: 20,
    tag: 'Gratis · Más elegida',
    enabled: true
  },
  {
    id: 'estrategia-ads',
    name: 'Consultoría de Marketing & Publicidad',
    shortName: 'Marketing & Ads',
    desc: 'Revisamos cómo escalar tus consultas con Google Ads, Meta Ads y estrategia digital.',
    duration: '30 min',
    durationMinutes: 30,
    tag: 'Gratis · 30 min',
    enabled: true
  },
  {
    id: 'web-branding-medida',
    name: 'Sitio Web, Ecommerce o Branding',
    shortName: 'Web / Branding',
    desc: 'Conversamos tu proyecto a medida (Landing, Tienda Nube, identidad o redes).',
    duration: '30 min',
    durationMinutes: 30,
    tag: 'Gratis · 30 min',
    enabled: true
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
  CONFIG: 'hbp_agenda_config_v2',
  AUTH_LOCK: 'hbp_agenda_auth_lock_v1'
};

// Feriados nacionales fijos de Argentina (MM-DD)
const HBP_ARG_FIXED_HOLIDAYS = {
  '01-01': 'Año Nuevo',
  '03-24': 'Día Nacional de la Memoria',
  '04-02': 'Día del Veterano y de los Caídos en Malvinas',
  '05-01': 'Día del Trabajador',
  '05-25': 'Día de la Revolución de Mayo',
  '06-20': 'Paso a la Inmortalidad del Gral. Belgrano',
  '07-09': 'Día de la Independencia',
  '12-08': 'Inmaculada Concepción de María',
  '12-25': 'Navidad'
};

// Feriados nacionales trasladables y móviles de Argentina (YYYY-MM-DD)
const HBP_ARG_MOVABLE_HOLIDAYS = {
  // 2026
  '2026-02-16': 'Carnaval',
  '2026-02-17': 'Carnaval',
  '2026-04-03': 'Viernes Santo',
  '2026-06-15': 'Paso a la Inmortalidad del Gral. Güemes',
  '2026-08-17': 'Paso a la Inmortalidad del Gral. San Martín',
  '2026-10-12': 'Día del Respeto a la Diversidad Cultural',
  '2026-11-23': 'Día de la Soberanía Nacional',
  // 2027
  '2027-02-08': 'Carnaval',
  '2027-02-09': 'Carnaval',
  '2027-03-26': 'Viernes Santo',
  '2027-06-17': 'Paso a la Inmortalidad del Gral. Güemes',
  '2027-08-16': 'Paso a la Inmortalidad del Gral. San Martín',
  '2027-10-11': 'Día del Respeto a la Diversidad Cultural',
  '2027-11-22': 'Día de la Soberanía Nacional',
  // 2028
  '2028-02-28': 'Carnaval',
  '2028-02-29': 'Carnaval',
  '2028-04-14': 'Viernes Santo',
  '2028-06-17': 'Paso a la Inmortalidad del Gral. Güemes',
  '2028-08-21': 'Paso a la Inmortalidad del Gral. San Martín',
  '2028-10-16': 'Día del Respeto a la Diversidad Cultural',
  '2028-11-20': 'Día de la Soberanía Nacional'
};

/**
 * SHA-256 puro en JavaScript (UTF-8) para verificar claves de forma idéntica en HTTPS, HTTP y file://
 */
function hbpSha256Hex(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const utf8 = unescape(encodeURIComponent(String(ascii)));
  const maxWord = Math.pow(2, 32);
  let i, j;
  let result = '';
  const words = [];
  const asciiBitLength = utf8.length * 8;

  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  const padded = utf8 + '\x80';
  const paddedLen = padded.length;
  for (i = 0; i < paddedLen; i++) {
    j = padded.charCodeAt(i);
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  const targetLen = ((paddedLen + 8) >> 6) + 1;
  const totalWords = targetLen * 16;
  while (words.length < totalWords) words.push(0);
  words[totalWords - 2] = Math.floor(asciiBitLength / maxWord);
  words[totalWords - 1] = asciiBitLength & 0xffffffff;

  for (j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0, 8);

    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 = hash[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & hash[5]) ^ ((~e) & hash[6]))
        + k[i]
        + (w[i] = (i < 16) ? w[i] : (
          w[i - 16]
          + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
          + w[i - 7]
          + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
        + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

class HbpAgendaStore {
  constructor() {
    this.memoryFallback = {};
    this.remoteBusySlots = null;
    this.serverAvailable = false;
    this.ensureSeedData();
  }

  hashPin(plainPin) {
    return hbpSha256Hex(HBP_AUTH_SALT + String(plainPin || '').trim());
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
    let safety = 0;
    while ((d.getDay() === 0 || d.getDay() === 6 || this.isNationalHoliday(this.formatDateIso(d))) && safety < 20) {
      d.setDate(d.getDate() + 1);
      safety++;
    }
    return this.formatDateIso(d);
  }

  getNationalHolidayName(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return '';
    if (HBP_ARG_MOVABLE_HOLIDAYS[dateStr]) return HBP_ARG_MOVABLE_HOLIDAYS[dateStr];
    const mmdd = dateStr.slice(5);
    return HBP_ARG_FIXED_HOLIDAYS[mmdd] || '';
  }

  isNationalHoliday(dateStr) {
    return Boolean(this.getNationalHolidayName(dateStr));
  }

  formatDateHuman(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  getDefaultCallTypes() {
    return HBP_CALL_TYPES.map(t => ({ ...t }));
  }

  getDefaultConfig() {
    return {
      bookingEnabled: true,
      pausedMessage: 'Por el momento completamos los cupos de esta semana. Escribinos por WhatsApp y coordinamos tu llamada directo.',
      startHour: 9,
      endHour: 17,
      breakEnabled: false,
      breakStartHour: 13,
      breakEndHour: 14,
      slotMinutes: 30,
      minLeadMinutes: 180,
      horizonDays: 30,
      workingDays: [1, 2, 3, 4, 5],
      allowSaturday: false,
      advisors: ['Primer asesor disponible', 'Emiliano', 'Diego'],
      blockedDates: [],
      blockedSlots: [],
      callTypes: this.getDefaultCallTypes(),
      adminPinHash: HBP_DEFAULT_PIN_HASH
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
      const merged = { ...this.getDefaultConfig(), ...(parsed && typeof parsed === 'object' ? parsed : {}) };
      delete merged.adminPin;
      if (!merged.adminPinHash) merged.adminPinHash = HBP_DEFAULT_PIN_HASH;
      if (!Array.isArray(merged.workingDays) || merged.workingDays.length === 0) {
        merged.workingDays = merged.allowSaturday ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
      }
      if (!Array.isArray(merged.blockedDates)) merged.blockedDates = [];
      if (!Array.isArray(merged.blockedSlots)) merged.blockedSlots = [];
      if (!Array.isArray(merged.callTypes) || merged.callTypes.length === 0) {
        merged.callTypes = this.getDefaultCallTypes();
      }
      return merged;
    } catch (e) {
      return this.getDefaultConfig();
    }
  }

  notifyLocalUpdate() {
    try {
      window.dispatchEvent(new CustomEvent('hbp:agenda-updated'));
    } catch (e) { /* noop */ }
  }

  saveConfigLocal(partial) {
    const current = this.getConfig();
    const cleaned = { ...partial };
    delete cleaned.adminPin;
    delete cleaned.newAdminPin;
    const updated = { ...current, ...cleaned };
    if (!updated.adminPinHash) updated.adminPinHash = current.adminPinHash || HBP_DEFAULT_PIN_HASH;
    this.storageSet(HBP_STORAGE_KEYS.CONFIG, JSON.stringify(updated));
    this.notifyLocalUpdate();
    return updated;
  }

  getAllCallTypes() {
    const cfg = this.getConfig();
    return Array.isArray(cfg.callTypes) && cfg.callTypes.length > 0
      ? cfg.callTypes
      : this.getDefaultCallTypes();
  }

  getActiveCallTypes() {
    const active = this.getAllCallTypes().filter(t => t.enabled !== false);
    return active.length > 0 ? active : this.getDefaultCallTypes();
  }

  formatWorkingDaysSummary(cfg = null) {
    const c = cfg || this.getConfig();
    const days = Array.isArray(c.workingDays) ? [...c.workingDays].sort((a, b) => a - b) : [1, 2, 3, 4, 5];
    const key = days.join(',');
    if (key === '1,2,3,4,5') return 'Lun a Vie';
    if (key === '1,2,3,4,5,6') return 'Lun a Sáb';
    if (key === '0,1,2,3,4,5,6') return 'Todos los días';
    const names = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    return days.map(d => names[d] || '').filter(Boolean).join(', ') || 'Sin días activos';
  }

  isWorkingDay(dow, config = null) {
    const cfg = config || this.getConfig();
    const days = Array.isArray(cfg.workingDays) ? cfg.workingDays : [1, 2, 3, 4, 5];
    return days.includes(dow);
  }

  isDateBlocked(dateStr, config = null) {
    if (this.isNationalHoliday(dateStr)) return true;
    const cfg = config || this.getConfig();
    return (cfg.blockedDates || []).some(bd => (typeof bd === 'string' ? bd : bd.date) === dateStr);
  }

  getBlockedDateReason(dateStr, config = null) {
    const holiday = this.getNationalHolidayName(dateStr);
    if (holiday) return `Feriado nacional (${holiday})`;
    const cfg = config || this.getConfig();
    const found = (cfg.blockedDates || []).find(bd => (typeof bd === 'string' ? bd : bd.date) === dateStr);
    if (!found) return '';
    return typeof found === 'string' ? 'Día bloqueado' : (found.reason || 'Día bloqueado');
  }

  isSlotBlocked(dateStr, timeStr, config = null) {
    const cfg = config || this.getConfig();
    return (cfg.blockedSlots || []).some(bs => bs.date === dateStr && bs.time === timeStr);
  }

  getBlockedSlotReason(dateStr, timeStr, config = null) {
    const cfg = config || this.getConfig();
    const found = (cfg.blockedSlots || []).find(bs => bs.date === dateStr && bs.time === timeStr);
    return found ? (found.reason || 'Bloqueado') : '';
  }

  getTimeSlots(config = null) {
    const cfg = config || this.getConfig();
    const startH = Number(cfg.startHour) || 9;
    const endH = Number(cfg.endHour) || 17;
    const rawStep = Number(cfg.slotMinutes);
    const step = [15, 20, 30].includes(rawStep) ? rawStep : 30;
    const breakOn = Boolean(cfg.breakEnabled);
    const bStartMin = (Number(cfg.breakStartHour) || 13) * 60;
    const bEndMin = (Number(cfg.breakEndHour) || 14) * 60;

    const slots = [];
    const startMin = startH * 60;
    const endMin = endH * 60;

    for (let m = startMin; m + step <= endMin; m += step) {
      if (breakOn && m < bEndMin && (m + step) > bStartMin) {
        continue;
      }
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
    if (Array.isArray(list)) {
      this.remoteBusySlots = list
        .filter(b => b && b.status !== 'cancelado')
        .map(b => ({ date: b.date, time: b.time, advisor: b.advisor || '' }));
    }
    this.notifyLocalUpdate();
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

  isSlotPast(dateStr, timeStr, minLeadOverride = null) {
    const cfg = this.getConfig();
    const cfgLead = Number.isFinite(Number(cfg.minLeadMinutes)) ? Number(cfg.minLeadMinutes) : 180;
    const leadMin = Number.isFinite(Number(minLeadOverride)) ? Math.max(cfgLead, Number(minLeadOverride)) : cfgLead;
    const [y, m, d] = dateStr.split('-').map(Number);
    const [h, min] = timeStr.split(':').map(Number);
    const slotDt = new Date(y, m - 1, d, h, min, 0, 0);
    const minAllowedDt = new Date(Date.now() + leadMin * 60 * 1000);
    return slotDt.getTime() <= minAllowedDt.getTime();
  }

  /* ==================== PROTECCIÓN LOCAL ANTI FUERZA BRUTA ==================== */

  checkLocalRateLimit() {
    try {
      const raw = JSON.parse(this.storageGet(HBP_STORAGE_KEYS.AUTH_LOCK) || '[]');
      const now = Date.now();
      const windowMs = 3 * 60 * 1000;
      const recent = Array.isArray(raw) ? raw.filter(ts => (now - ts) < windowMs) : [];
      if (recent.length >= 5) {
        const waitMin = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 60000));
        return { blocked: true, waitMinutes: waitMin };
      }
      return { blocked: false, waitMinutes: 0 };
    } catch (e) {
      return { blocked: false, waitMinutes: 0 };
    }
  }

  recordLocalFailedAttempt() {
    try {
      const raw = JSON.parse(this.storageGet(HBP_STORAGE_KEYS.AUTH_LOCK) || '[]');
      const now = Date.now();
      const windowMs = 3 * 60 * 1000;
      const recent = Array.isArray(raw) ? raw.filter(ts => (now - ts) < windowMs) : [];
      recent.push(now);
      this.storageSet(HBP_STORAGE_KEYS.AUTH_LOCK, JSON.stringify(recent));
    } catch (e) { /* noop */ }
  }

  clearLocalFailedAttempts() {
    this.storageSet(HBP_STORAGE_KEYS.AUTH_LOCK, '[]');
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
    const cleanPin = String(pin || '').trim();
    if (!cleanPin) return { ok: false, message: 'Ingresá la clave secreta.' };

    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_pin', pin: cleanPin })
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        this.serverAvailable = true;
        if (json.data.config) this.saveConfigLocal(json.data.config);
        if (Array.isArray(json.data.bookings)) this.saveBookingsLocal(json.data.bookings);
        return { ok: true, mode: 'server' };
      }
      if (res.status === 401 || res.status === 429) {
        return { ok: false, message: json.message || 'Clave incorrecta.' };
      }
    } catch (e) {
      // Fallback local sin PHP (verificación por hash SHA-256)
    }

    const lock = this.checkLocalRateLimit();
    if (lock.blocked) {
      return { ok: false, message: `Demasiados intentos fallidos. Volvé a intentar en ${lock.waitMinutes} min.` };
    }

    const expectedHash = this.getConfig().adminPinHash || HBP_DEFAULT_PIN_HASH;
    if (this.hashPin(cleanPin) === expectedHash) {
      this.clearLocalFailedAttempts();
      return { ok: true, mode: 'local' };
    }

    this.recordLocalFailedAttempt();
    return { ok: false, message: 'Clave incorrecta. Verificá mayúsculas, minúsculas y símbolos.' };
  }

  async syncAdminFromServer(pin) {
    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': pin },
        body: JSON.stringify({ action: 'admin_state', pin }),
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

  async createBooking(payload, adminPin = '') {
    const cfg = this.getConfig();
    const source = payload.source || 'web';

    if (source === 'web' && cfg.bookingEnabled === false) {
      throw new Error(cfg.pausedMessage || 'La agenda online se encuentra pausada temporalmente.');
    }
    if (!payload.date || !payload.time) {
      throw new Error('Por favor seleccioná una fecha y un horario disponibles.');
    }
    if (source === 'web' && (this.isDateBlocked(payload.date, cfg) || this.isSlotBlocked(payload.date, payload.time, cfg))) {
      throw new Error(`El horario de las ${payload.time} hs no está disponible. Elegí otro.`);
    }
    if (this.isSlotBooked(payload.date, payload.time)) {
      throw new Error(`El horario de las ${payload.time} hs ya se encuentra ocupado. Elegí otro disponible.`);
    }

    const allTypes = this.getAllCallTypes();
    const srv = allTypes.find(s => s.id === payload.serviceId) || allTypes[0] || HBP_CALL_TYPES[0];
    const bodyPayload = {
      action: 'create_booking',
      serviceId: srv.id,
      serviceName: payload.serviceName || srv.name,
      durationMinutes: Math.min(30, Number(payload.durationMinutes || srv.durationMinutes || 20)),
      durationLabel: payload.durationLabel || srv.duration,
      advisor: payload.advisor || (cfg.advisors[0] || 'Primer asesor disponible'),
      date: payload.date,
      time: payload.time,
      clientName: String(payload.clientName || '').trim(),
      businessName: String(payload.businessName || '').trim() || 'Sin especificar',
      clientPhone: String(payload.clientPhone || '').trim(),
      clientEmail: String(payload.clientEmail || '').trim(),
      googleProfile: String(payload.googleProfile || '').trim(),
      instagram: String(payload.instagram || '').trim(),
      notes: String(payload.notes || '').trim(),
      source,
      status: payload.status || (source === 'web' ? 'pendiente' : 'confirmado')
    };
    if (adminPin) {
      bodyPayload.pin = adminPin;
    }

    const reqHeaders = { 'Content-Type': 'application/json' };
    if (adminPin) reqHeaders['X-Admin-Pin'] = adminPin;

    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify(bodyPayload)
      });
      if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 409) {
        const errJson = await res.json().catch(() => ({}));
        const conflictErr = new Error(errJson.message || 'Ese horario no está disponible.');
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
    delete localBooking.pin;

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
      if (res.status === 401 || res.status === 400 || res.status === 404) {
        const errJson = await res.json().catch(() => ({}));
        const apiErr = new Error(errJson.message || 'No se pudo actualizar el estado en el servidor.');
        apiErr.isApiError = true;
        throw apiErr;
      }
      if (res.ok) {
        const json = await res.json();
        if (json && json.success) this.serverAvailable = true;
      }
    } catch (err) {
      if (err && err.isApiError) throw err;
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

  async rescheduleBooking(bookingId, { date, time, advisor, notes }, adminPin = '') {
    if (!date || !time) throw new Error('Elegí una fecha y un horario.');

    const conflictLocal = this.getBookings().find(
      b => b.id !== bookingId && b.date === date && b.time === time && b.status !== 'cancelado'
    );
    if (conflictLocal) {
      throw new Error(`El horario de las ${time} hs del ${this.formatDateHuman(date)} ya está ocupado.`);
    }

    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': adminPin },
        body: JSON.stringify({
          action: 'reschedule_booking',
          id: bookingId,
          date,
          time,
          advisor,
          notes,
          pin: adminPin
        })
      });
      if (res.status === 400 || res.status === 401 || res.status === 404 || res.status === 409) {
        const errJson = await res.json().catch(() => ({}));
        const err = new Error(errJson.message || 'Ese horario ya está ocupado.');
        err.isConflict = true;
        throw err;
      }
      if (res.ok) {
        const json = await res.json();
        if (json && json.success) this.serverAvailable = true;
      }
    } catch (err) {
      if (err && err.isConflict) throw err;
    }

    const list = this.getBookings();
    const target = list.find(b => b.id === bookingId);
    if (!target) throw new Error('Turno no encontrado.');
    target.date = date;
    target.time = time;
    if (advisor) target.advisor = advisor;
    if (typeof notes === 'string') target.notes = notes;
    target.updatedAt = new Date().toISOString();
    this.saveBookingsLocal(list);
    return target;
  }

  async changeAdminPin(currentPin, newPin) {
    const cleanNew = String(newPin || '').trim();
    if (cleanNew.length < 8) {
      return { ok: false, message: 'La nueva clave debe tener al menos 8 caracteres.' };
    }

    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': currentPin },
        body: JSON.stringify({ action: 'change_pin', currentPin, newPin: cleanNew })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        this.serverAvailable = true;
        this.saveConfigLocal({ adminPinHash: this.hashPin(cleanNew) });
        return { ok: true, message: json.message || 'Clave actualizada.' };
      }
      if (res.status === 401 || res.status === 400) {
        return { ok: false, message: json.message || 'No se pudo cambiar la clave.' };
      }
    } catch (e) {
      // Fallback local
    }

    const expectedHash = this.getConfig().adminPinHash || HBP_DEFAULT_PIN_HASH;
    if (this.hashPin(currentPin) !== expectedHash) {
      return { ok: false, message: 'La clave actual no coincide.' };
    }
    this.saveConfigLocal({ adminPinHash: this.hashPin(cleanNew) });
    return { ok: true, message: 'Clave secreta actualizada correctamente.' };
  }

  async saveConfig(partialConfig, adminPin = '') {
    try {
      const res = await fetch('agenda-api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': adminPin },
        body: JSON.stringify({ action: 'save_config', config: partialConfig, pin: adminPin })
      });
      if (res.status === 401 || res.status === 400) {
        const errJson = await res.json().catch(() => ({}));
        const apiErr = new Error(errJson.message || 'No se pudo guardar la configuración en el servidor.');
        apiErr.isApiError = true;
        throw apiErr;
      }
      if (res.ok) {
        const json = await res.json();
        if (json && json.success && json.config) {
          this.serverAvailable = true;
          this.saveConfigLocal(json.config);
          return this.getConfig();
        }
      }
    } catch (err) {
      if (err && err.isApiError) throw err;
      // Fallback local
    }

    const cleaned = { ...partialConfig };
    if (cleaned.newAdminPin && String(cleaned.newAdminPin).trim().length >= 8) {
      cleaned.adminPinHash = this.hashPin(cleaned.newAdminPin);
    }
    delete cleaned.newAdminPin;
    delete cleaned.adminPin;
    return this.saveConfigLocal(cleaned);
  }

  async toggleBlockedSlot(dateStr, timeStr, reason = 'Bloqueado por admin', adminPin = '') {
    const cfg = this.getConfig();
    const list = Array.isArray(cfg.blockedSlots) ? [...cfg.blockedSlots] : [];
    const idx = list.findIndex(s => s.date === dateStr && s.time === timeStr);
    let nowBlocked = false;
    if (idx >= 0) {
      list.splice(idx, 1);
      nowBlocked = false;
    } else {
      list.push({ date: dateStr, time: timeStr, reason: reason || 'Bloqueado' });
      nowBlocked = true;
    }
    await this.saveConfig({ blockedSlots: list }, adminPin);
    return nowBlocked;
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
