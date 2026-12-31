<?php
/**
 * Head Brand Partner — API Segura del Administrador de Agenda (Compatible DonWeb / PHP 7.4+)
 * - Autenticación con hash SHA-256 con salt y comparación en tiempo constante (hash_equals)
 * - Nunca guarda ni devuelve la clave secreta en texto plano
 * - Protección anti fuerza bruta por IP (máx. 5 intentos fallidos cada 10 minutos)
 * - Persistencia atómica y transaccional con flock() en data/agenda-data.json
 * - Validación estricta server-side de feriados, días hábiles, anticipación mínima y bloqueos
 */

date_default_timezone_set('America/Argentina/Buenos_Aires');
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

const HBP_AUTH_SALT = 'hbp-agenda-auth-v2::';
const HBP_DEFAULT_PIN_HASH = '0b5e19f78f3f16d810632c524854ef05d8c49274683791f136e305d54f548866';

$dataDir = __DIR__ . '/data';
$dataFile = $dataDir . '/agenda-data.json';
$rateLimitFile = $dataDir . '/auth-limits.json';

if (!is_dir($dataDir)) {
    @mkdir($dataDir, 0755, true);
}

function hashSecretPin($plainPin) {
    return hash('sha256', HBP_AUTH_SALT . trim((string)$plainPin));
}

function safeSubstr($str, $maxLen) {
    $s = trim((string)$str);
    if (function_exists('mb_substr')) {
        return mb_substr($s, 0, $maxLen, 'UTF-8');
    }
    return substr($s, 0, $maxLen);
}

function isValidIsoDate($dateStr) {
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', (string)$dateStr, $m)) {
        return false;
    }
    return checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
}

function isValidTimeSlot($timeStr) {
    if (!preg_match('/^(\d{2}):(\d{2})$/', (string)$timeStr, $m)) {
        return false;
    }
    $h = (int)$m[1];
    $min = (int)$m[2];
    return $h >= 0 && $h <= 23 && $min >= 0 && $min <= 59;
}

function getRequestAdminPin($input = []) {
    if (!empty($_SERVER['HTTP_X_ADMIN_PIN'])) {
        return trim((string)$_SERVER['HTTP_X_ADMIN_PIN']);
    }
    if (!empty($_SERVER['REDIRECT_HTTP_X_ADMIN_PIN'])) {
        return trim((string)$_SERVER['REDIRECT_HTTP_X_ADMIN_PIN']);
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string)$k) === 'x-admin-pin' && trim((string)$v) !== '') {
                    return trim((string)$v);
                }
            }
        }
    }
    if (is_array($input) && isset($input['pin'])) {
        return trim((string)$input['pin']);
    }
    return '';
}

function defaultCallTypes() {
    return [
        [
            'id' => 'demo-presencia-local',
            'name' => 'Llamada Demo · Presencia Local',
            'shortName' => 'Demo Presencia Local',
            'desc' => 'Te mostramos una propuesta gratis de tu nueva web, ficha de Google y turnero.',
            'duration' => '20 min',
            'durationMinutes' => 20,
            'tag' => 'Gratis · Más elegida',
            'enabled' => true
        ],
        [
            'id' => 'estrategia-ads',
            'name' => 'Consultoría de Marketing & Publicidad',
            'shortName' => 'Marketing & Ads',
            'desc' => 'Revisamos cómo escalar tus consultas con Google Ads, Meta Ads y estrategia digital.',
            'duration' => '30 min',
            'durationMinutes' => 30,
            'tag' => 'Gratis · 30 min',
            'enabled' => true
        ],
        [
            'id' => 'web-branding-medida',
            'name' => 'Sitio Web, Ecommerce o Branding',
            'shortName' => 'Web / Branding',
            'desc' => 'Conversamos tu proyecto a medida (Landing, Tienda Nube, identidad o redes).',
            'duration' => '30 min',
            'durationMinutes' => 30,
            'tag' => 'Gratis · 30 min',
            'enabled' => true
        ]
    ];
}

function isArgentinaNationalHoliday($dateStr) {
    $fixed = [
        '01-01', '03-24', '04-02', '05-01', '05-25',
        '06-20', '07-09', '12-08', '12-25'
    ];
    $movable = [
        '2026-02-16', '2026-02-17', '2026-04-03', '2026-06-15', '2026-08-17', '2026-10-12', '2026-11-23',
        '2027-02-08', '2027-02-09', '2027-03-26', '2027-06-17', '2027-08-16', '2027-10-11', '2027-11-22',
        '2028-02-28', '2028-02-29', '2028-04-14', '2028-06-17', '2028-08-21', '2028-10-16', '2028-11-20'
    ];
    if (in_array($dateStr, $movable, true)) return true;
    $mmdd = substr((string)$dateStr, 5);
    return in_array($mmdd, $fixed, true);
}

function defaultState() {
    return [
        'config' => [
            'bookingEnabled' => true,
            'pausedMessage' => 'Por el momento completamos los cupos de esta semana. Escribinos por WhatsApp y coordinamos tu llamada directo.',
            'startHour' => 9,
            'endHour' => 17,
            'breakEnabled' => false,
            'breakStartHour' => 13,
            'breakEndHour' => 14,
            'slotMinutes' => 30,
            'minLeadMinutes' => 180,
            'horizonDays' => 30,
            'workingDays' => [1, 2, 3, 4, 5],
            'allowSaturday' => false,
            'advisors' => ['Primer asesor disponible', 'Emiliano', 'Diego'],
            'blockedDates' => [],
            'blockedSlots' => [],
            'callTypes' => defaultCallTypes(),
            'adminPinHash' => HBP_DEFAULT_PIN_HASH
        ],
        'bookings' => []
    ];
}

function normalizeState($parsed) {
    $def = defaultState();
    if (!is_array($parsed)) {
        return $def;
    }
    $cfg = isset($parsed['config']) && is_array($parsed['config']) ? $parsed['config'] : [];

    // Migración segura si existía un archivo anterior con adminPin en texto plano
    if (!empty($cfg['adminPin']) && empty($cfg['adminPinHash'])) {
        $cfg['adminPinHash'] = hashSecretPin($cfg['adminPin']);
    }
    unset($cfg['adminPin']);

    $parsed['config'] = array_merge($def['config'], $cfg);
    if (empty($parsed['config']['adminPinHash']) || !is_string($parsed['config']['adminPinHash'])) {
        $parsed['config']['adminPinHash'] = HBP_DEFAULT_PIN_HASH;
    }
    if (empty($parsed['config']['workingDays']) || !is_array($parsed['config']['workingDays'])) {
        $parsed['config']['workingDays'] = !empty($parsed['config']['allowSaturday']) ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
    }
    if (empty($parsed['config']['callTypes']) || !is_array($parsed['config']['callTypes'])) {
        $parsed['config']['callTypes'] = defaultCallTypes();
    }
    if (!is_array($parsed['config']['blockedDates'])) {
        $parsed['config']['blockedDates'] = [];
    }
    if (!is_array($parsed['config']['blockedSlots'])) {
        $parsed['config']['blockedSlots'] = [];
    }

    $parsed['bookings'] = isset($parsed['bookings']) && is_array($parsed['bookings']) ? $parsed['bookings'] : [];
    return $parsed;
}

function readState($file) {
    if (!file_exists($file)) {
        $init = defaultState();
        @file_put_contents($file, json_encode($init, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);
        return $init;
    }
    $fp = @fopen($file, 'rb');
    if (!$fp) {
        return defaultState();
    }
    @flock($fp, LOCK_SH);
    $raw = stream_get_contents($fp);
    @flock($fp, LOCK_UN);
    fclose($fp);

    $parsed = json_decode((string)$raw, true);
    return normalizeState($parsed);
}

/**
 * Ejecuta una lectura-modificación-escritura atómica bajo LOCK_EX para evitar condiciones de carrera.
 * El callback recibe &$state y debe retornar ['write' => bool, 'httpCode' => int, 'response' => array, 'afterWrite' => callable|null].
 */
function withLockedState($file, callable $callback) {
    $fp = @fopen($file, 'c+b');
    if (!$fp) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'No se pudo abrir el archivo de agenda en el servidor.']);
        exit;
    }
    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'No se pudo bloquear el archivo de agenda.']);
        exit;
    }

    rewind($fp);
    $raw = stream_get_contents($fp);
    $parsed = ($raw !== '' && $raw !== false) ? json_decode($raw, true) : null;
    $state = normalizeState($parsed);

    $result = $callback($state);

    if (!empty($result['write'])) {
        unset($state['config']['adminPin']);
        $encoded = json_encode($state, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        if ($encoded === false) {
            flock($fp, LOCK_UN);
            fclose($fp);
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error al serializar los datos de agenda.']);
            exit;
        }
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, $encoded);
        fflush($fp);
    }

    flock($fp, LOCK_UN);
    fclose($fp);

    if (!empty($result['afterWrite']) && is_callable($result['afterWrite'])) {
        $result['afterWrite']();
    }

    http_response_code((int)($result['httpCode'] ?? 200));
    echo json_encode($result['response']);
    exit;
}

function verifySecretPin($inputPin, $state) {
    $storedHash = (string)($state['config']['adminPinHash'] ?? HBP_DEFAULT_PIN_HASH);
    $candidate = trim((string)$inputPin);
    if ($candidate === '') return false;
    return hash_equals($storedHash, hashSecretPin($candidate));
}

function getClientIpHash() {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    return hash('sha256', 'ip::' . $ip);
}

function checkRateLimit($rateFile) {
    $now = time();
    $window = 600; // 10 minutos
    $maxAttempts = 5;
    $key = getClientIpHash();
    $data = [];
    if (file_exists($rateFile)) {
        $parsed = json_decode((string)@file_get_contents($rateFile), true);
        if (is_array($parsed)) $data = $parsed;
    }
    $attempts = isset($data[$key]) && is_array($data[$key])
        ? array_values(array_filter($data[$key], function($ts) use ($now, $window) { return ($now - (int)$ts) < $window; }))
        : [];
    if (count($attempts) >= $maxAttempts) {
        $waitSec = max(30, $window - ($now - (int)$attempts[0]));
        return ['blocked' => true, 'waitMinutes' => (int)ceil($waitSec / 60)];
    }
    return ['blocked' => false, 'waitMinutes' => 0];
}

function recordFailedAttempt($rateFile) {
    $now = time();
    $window = 600;
    $key = getClientIpHash();
    $data = [];
    if (file_exists($rateFile)) {
        $parsed = json_decode((string)@file_get_contents($rateFile), true);
        if (is_array($parsed)) $data = $parsed;
    }
    foreach ($data as $k => $list) {
        if (!is_array($list)) { unset($data[$k]); continue; }
        $clean = array_values(array_filter($list, function($ts) use ($now, $window) { return ($now - (int)$ts) < $window; }));
        if (empty($clean)) unset($data[$k]);
        else $data[$k] = $clean;
    }
    $data[$key][] = $now;
    @file_put_contents($rateFile, json_encode($data), LOCK_EX);
}

function clearFailedAttempts($rateFile) {
    if (!file_exists($rateFile)) return;
    $key = getClientIpHash();
    $data = json_decode((string)@file_get_contents($rateFile), true);
    if (is_array($data) && isset($data[$key])) {
        unset($data[$key]);
        @file_put_contents($rateFile, json_encode($data), LOCK_EX);
    }
}

function stripSecretsFromConfig($config) {
    $safe = $config;
    unset($safe['adminPinHash'], $safe['adminPin']);
    return $safe;
}

function sanitizePublicState($state) {
    $busySlots = [];
    foreach ($state['bookings'] as $b) {
        if (($b['status'] ?? '') !== 'cancelado') {
            $busySlots[] = [
                'date' => $b['date'] ?? '',
                'time' => $b['time'] ?? '',
                'advisor' => $b['advisor'] ?? ''
            ];
        }
    }
    return [
        'config' => stripSecretsFromConfig($state['config']),
        'busySlots' => $busySlots
    ];
}

function sanitizeAdminState($state) {
    return [
        'config' => stripSecretsFromConfig($state['config']),
        'bookings' => $state['bookings']
    ];
}

function sendAgencyNotificationEmail($booking) {
    $to = 'cuentas@headbrandpartner.com.ar';
    $cleanClient = str_replace(["\r", "\n"], '', $booking['clientName']);
    $cleanBiz = str_replace(["\r", "\n"], '', $booking['businessName']);
    $subject = 'Nueva Llamada Agendada: ' . $cleanClient . ' (' . $cleanBiz . ') - ' . $booking['date'] . ' ' . $booking['time'] . ' hs';
    $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';

    $safeName = htmlspecialchars($booking['clientName'], ENT_QUOTES, 'UTF-8');
    $safeBiz  = htmlspecialchars($booking['businessName'], ENT_QUOTES, 'UTF-8');
    $safeWa   = htmlspecialchars($booking['clientPhone'], ENT_QUOTES, 'UTF-8');
    $safeMail = htmlspecialchars($booking['clientEmail'], ENT_QUOTES, 'UTF-8');
    $safeMot  = htmlspecialchars($booking['serviceName'], ENT_QUOTES, 'UTF-8');
    $safeAdv  = htmlspecialchars($booking['advisor'], ENT_QUOTES, 'UTF-8');
    $safeDate = htmlspecialchars($booking['date'], ENT_QUOTES, 'UTF-8');
    $safeTime = htmlspecialchars($booking['time'], ENT_QUOTES, 'UTF-8');
    $safeDur  = htmlspecialchars($booking['durationLabel'], ENT_QUOTES, 'UTF-8');
    $safeG    = htmlspecialchars($booking['googleProfile'] ?: 'No informado', ENT_QUOTES, 'UTF-8');
    $safeIg   = htmlspecialchars($booking['instagram'] ?: 'No informado', ENT_QUOTES, 'UTF-8');
    $safeCode = htmlspecialchars($booking['id'], ENT_QUOTES, 'UTF-8');

    $body = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"></head><body style="font-family:Arial,sans-serif;background:#0b0f19;padding:24px;color:#1e293b;">'
          . '<div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">'
          . '<div style="background:#07090e;color:#ffffff;padding:22px 26px;border-bottom:3px solid #F5BD02;">'
          . '<h2 style="margin:0;font-size:19px;">Nueva Llamada Agendada &bull; #' . $safeCode . '</h2>'
          . '<p style="margin:6px 0 0;color:#94a3b8;font-size:13px;">' . $safeDate . ' a las ' . $safeTime . ' hs (' . $safeDur . ')</p>'
          . '</div><div style="padding:24px 26px;font-size:14px;line-height:1.6;">'
          . '<p><strong>Motivo:</strong> ' . $safeMot . '</p>'
          . '<p><strong>Asesor:</strong> ' . $safeAdv . '</p>'
          . '<p><strong>Cliente:</strong> ' . $safeName . ' &mdash; <strong>Negocio:</strong> ' . $safeBiz . '</p>'
          . '<p><strong>WhatsApp:</strong> ' . $safeWa . ' &mdash; <strong>Email:</strong> ' . $safeMail . '</p>'
          . '<p><strong>Ficha Google / Maps:</strong> ' . $safeG . '</p>'
          . '<p><strong>Instagram:</strong> ' . $safeIg . '</p>'
          . '</div></div></body></html>';

    $headers = [
        'MIME-Version: 1.0',
        'Content-type: text/html; charset=UTF-8',
        'From: Agenda Head Brand Partner <cuentas@headbrandpartner.com.ar>'
    ];
    if (!empty($booking['clientEmail']) && filter_var($booking['clientEmail'], FILTER_VALIDATE_EMAIL)) {
        $replyName = str_replace(["\r", "\n", "<", ">"], '', $booking['clientName']);
        $headers[] = 'Reply-To: =?UTF-8?B?' . base64_encode($replyName) . '?= <' . $booking['clientEmail'] . '>';
    }

    @mail($to, $encodedSubject, $body, implode("\r\n", $headers));
}

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

// GET: estado público (disponibilidad + config sin secretos) o estado admin (con header X-Admin-Pin)
if ($method === 'GET') {
    $state = readState($dataFile);
    if ($action === 'admin_state') {
        $pin = getRequestAdminPin();
        if (!verifySecretPin($pin, $state)) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Clave de acceso incorrecta.']);
            exit;
        }
        echo json_encode(['success' => true, 'data' => sanitizeAdminState($state)]);
        exit;
    }

    echo json_encode(['success' => true, 'data' => sanitizePublicState($state)]);
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Método no permitido.']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Solicitud inválida.']);
    exit;
}

$postAction = $input['action'] ?? $action;

// 1. Verificar clave secreta de acceso al Administrador de Agenda (con protección anti fuerza bruta)
if ($postAction === 'verify_pin') {
    $limit = checkRateLimit($rateLimitFile);
    if ($limit['blocked']) {
        http_response_code(429);
        echo json_encode([
            'success' => false,
            'message' => 'Demasiados intentos fallidos. Por seguridad, volvé a intentar en ' . $limit['waitMinutes'] . ' min.'
        ]);
        exit;
    }

    $state = readState($dataFile);
    $pin = trim((string)($input['pin'] ?? ''));
    if (!verifySecretPin($pin, $state)) {
        recordFailedAttempt($rateLimitFile);
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Clave incorrecta. Verificá mayúsculas, minúsculas y símbolos.']);
        exit;
    }

    clearFailedAttempts($rateLimitFile);
    echo json_encode(['success' => true, 'data' => sanitizeAdminState($state)]);
    exit;
}

// 1b. Obtener estado admin por POST (evita problemas cuando Apache/CGI recorta headers custom X-Admin-Pin)
if ($postAction === 'admin_state') {
    $state = readState($dataFile);
    $pin = getRequestAdminPin($input);
    if (!verifySecretPin($pin, $state)) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Acceso no autorizado.']);
        exit;
    }
    echo json_encode(['success' => true, 'data' => sanitizeAdminState($state)]);
    exit;
}

// 2. Crear nueva reserva (atómica bajo LOCK_EX — solo admins autenticados pueden crear reservas manuales)
if ($postAction === 'create_booking') {
    $reqAdminPin = getRequestAdminPin($input);
    $rawDate = trim((string)($input['date'] ?? ''));
    $rawTime = trim((string)($input['time'] ?? ''));
    $clientName = safeSubstr(strip_tags((string)($input['clientName'] ?? '')), 120);
    $businessName = safeSubstr(strip_tags((string)($input['businessName'] ?? '')), 140);
    $clientPhone = safeSubstr(strip_tags((string)($input['clientPhone'] ?? '')), 40);
    $clientEmail = safeSubstr(filter_var((string)($input['clientEmail'] ?? ''), FILTER_SANITIZE_EMAIL), 140);

    if (!isValidIsoDate($rawDate) || !isValidTimeSlot($rawTime) || $clientName === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Faltan datos obligatorios o el formato de fecha/horario es inválido.']);
        exit;
    }

    if ($clientEmail !== '' && !filter_var($clientEmail, FILTER_VALIDATE_EMAIL)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'El correo electrónico ingresado no es válido.']);
        exit;
    }

    withLockedState($dataFile, function(&$state) use ($input, $reqAdminPin, $rawDate, $rawTime, $clientName, $businessName, $clientPhone, $clientEmail) {
        $isAdminCall = ($reqAdminPin !== '' && verifySecretPin($reqAdminPin, $state));
        $allowedSources = ['web', 'whatsapp', 'telefono', 'instagram', 'presencial'];
        $requestedSource = trim((string)($input['source'] ?? 'web'));
        $source = ($isAdminCall && in_array($requestedSource, $allowedSources, true)) ? $requestedSource : 'web';

        $allowedStatuses = ['pendiente', 'confirmado', 'atendido', 'no-asistio', 'cancelado'];
        $requestedStatus = trim((string)($input['status'] ?? 'pendiente'));
        $status = ($isAdminCall && in_array($requestedStatus, $allowedStatuses, true)) ? $requestedStatus : 'pendiente';

        if (!$isAdminCall) {
            if (empty($state['config']['bookingEnabled'])) {
                return [
                    'write' => false,
                    'httpCode' => 403,
                    'response' => [
                        'success' => false,
                        'message' => $state['config']['pausedMessage'] ?: 'La agenda online se encuentra pausada temporalmente.'
                    ]
                ];
            }

            if (isArgentinaNationalHoliday($rawDate)) {
                return [
                    'write' => false,
                    'httpCode' => 409,
                    'response' => [
                        'success' => false,
                        'message' => 'Esa fecha corresponde a un feriado nacional y no está disponible. Elegí otro día.'
                    ]
                ];
            }

            $slotTs = strtotime($rawDate . ' ' . $rawTime . ':00');
            if ($slotTs === false) {
                return [
                    'write' => false,
                    'httpCode' => 400,
                    'response' => ['success' => false, 'message' => 'Fecha u horario inválido.']
                ];
            }

            $dow = (int)date('w', $slotTs);
            $workingDays = is_array($state['config']['workingDays'] ?? null) ? $state['config']['workingDays'] : [1, 2, 3, 4, 5];
            if (!in_array($dow, $workingDays, true)) {
                return [
                    'write' => false,
                    'httpCode' => 409,
                    'response' => ['success' => false, 'message' => 'Ese día de la semana no está habilitado para reservas. Elegí otro día.']
                ];
            }

            $leadMinutes = max(0, (int)($state['config']['minLeadMinutes'] ?? 180));
            if ($slotTs <= (time() + $leadMinutes * 60)) {
                return [
                    'write' => false,
                    'httpCode' => 409,
                    'response' => ['success' => false, 'message' => 'Ese horario ya pasó o requiere mayor anticipación. Por favor elegí otro.']
                ];
            }

            foreach ($state['config']['blockedDates'] as $bd) {
                $bdDate = is_array($bd) ? ($bd['date'] ?? '') : (string)$bd;
                if ($bdDate === $rawDate) {
                    return [
                        'write' => false,
                        'httpCode' => 409,
                        'response' => ['success' => false, 'message' => 'Esa fecha no está disponible para reservas online. Elegí otro día.']
                    ];
                }
            }

            foreach ($state['config']['blockedSlots'] as $bs) {
                if (($bs['date'] ?? '') === $rawDate && ($bs['time'] ?? '') === $rawTime) {
                    return [
                        'write' => false,
                        'httpCode' => 409,
                        'response' => ['success' => false, 'message' => "El horario de las {$rawTime} hs no está disponible. Por favor elegí otro."]
                    ];
                }
            }
        }

        foreach ($state['bookings'] as $existing) {
            if (($existing['date'] ?? '') === $rawDate && ($existing['time'] ?? '') === $rawTime && ($existing['status'] ?? '') !== 'cancelado') {
                return [
                    'write' => false,
                    'httpCode' => 409,
                    'response' => ['success' => false, 'message' => "El horario de las {$rawTime} hs ya fue reservado. Por favor elegí otro."]
                ];
            }
        }

        try {
            $randSuffix = random_int(10, 99);
        } catch (Exception $e) {
            $randSuffix = mt_rand(10, 99);
        }

        $booking = [
            'id' => 'HBP-' . substr((string)time(), -4) . $randSuffix,
            'serviceId' => safeSubstr(strip_tags((string)($input['serviceId'] ?? 'demo-presencia-local')), 64),
            'serviceName' => safeSubstr(strip_tags((string)($input['serviceName'] ?? 'Llamada Demo · Presencia Local')), 120),
            'durationMinutes' => min(30, max(15, (int)($input['durationMinutes'] ?? 20))),
            'durationLabel' => safeSubstr(strip_tags((string)($input['durationLabel'] ?? '20 min')), 30),
            'advisor' => safeSubstr(strip_tags((string)($input['advisor'] ?? 'Primer asesor disponible')), 60),
            'date' => $rawDate,
            'time' => $rawTime,
            'clientName' => $clientName,
            'businessName' => $businessName !== '' ? $businessName : 'Sin especificar',
            'clientPhone' => $clientPhone,
            'clientEmail' => $clientEmail,
            'googleProfile' => safeSubstr(strip_tags((string)($input['googleProfile'] ?? '')), 200),
            'instagram' => safeSubstr(strip_tags((string)($input['instagram'] ?? '')), 120),
            'notes' => safeSubstr(strip_tags((string)($input['notes'] ?? '')), 400),
            'source' => $source,
            'status' => $status,
            'createdAt' => date('c')
        ];

        $state['bookings'][] = $booking;

        return [
            'write' => true,
            'httpCode' => 200,
            'response' => ['success' => true, 'booking' => $booking],
            'afterWrite' => ($source === 'web') ? function() use ($booking) {
                sendAgencyNotificationEmail($booking);
            } : null
        ];
    });
}

// Acciones exclusivas del Administrador (atómicas bajo LOCK_EX)
$adminPin = getRequestAdminPin($input);

if ($postAction === 'update_status') {
    $id = (string)($input['id'] ?? '');
    $newStatus = (string)($input['status'] ?? '');
    $allowed = ['pendiente', 'confirmado', 'atendido', 'no-asistio', 'cancelado'];
    if ($id === '' || !in_array($newStatus, $allowed, true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Estado inválido.']);
        exit;
    }

    withLockedState($dataFile, function(&$state) use ($adminPin, $id, $newStatus) {
        if (!verifySecretPin($adminPin, $state)) {
            return ['write' => false, 'httpCode' => 401, 'response' => ['success' => false, 'message' => 'Acceso no autorizado.']];
        }
        foreach ($state['bookings'] as &$b) {
            if (($b['id'] ?? '') === $id) {
                $b['status'] = $newStatus;
                $b['updatedAt'] = date('c');
                return ['write' => true, 'httpCode' => 200, 'response' => ['success' => true, 'booking' => $b]];
            }
        }
        return ['write' => false, 'httpCode' => 404, 'response' => ['success' => false, 'message' => 'Turno no encontrado.']];
    });
}

if ($postAction === 'reschedule_booking') {
    $id = (string)($input['id'] ?? '');
    $newDate = trim((string)($input['date'] ?? ''));
    $newTime = trim((string)($input['time'] ?? ''));
    $newAdvisor = safeSubstr(strip_tags((string)($input['advisor'] ?? '')), 60);
    $newNotes = isset($input['notes']) ? safeSubstr(strip_tags((string)$input['notes']), 400) : null;

    if ($id === '' || !isValidIsoDate($newDate) || !isValidTimeSlot($newTime)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Fecha u horario inválido para reprogramar.']);
        exit;
    }

    withLockedState($dataFile, function(&$state) use ($adminPin, $id, $newDate, $newTime, $newAdvisor, $newNotes) {
        if (!verifySecretPin($adminPin, $state)) {
            return ['write' => false, 'httpCode' => 401, 'response' => ['success' => false, 'message' => 'Acceso no autorizado.']];
        }
        foreach ($state['bookings'] as $existing) {
            if (($existing['id'] ?? '') !== $id && ($existing['date'] ?? '') === $newDate && ($existing['time'] ?? '') === $newTime && ($existing['status'] ?? '') !== 'cancelado') {
                return ['write' => false, 'httpCode' => 409, 'response' => ['success' => false, 'message' => "El horario {$newTime} hs del {$newDate} ya está ocupado."]];
            }
        }
        foreach ($state['bookings'] as &$b) {
            if (($b['id'] ?? '') === $id) {
                $b['date'] = $newDate;
                $b['time'] = $newTime;
                if ($newAdvisor !== '') $b['advisor'] = $newAdvisor;
                if ($newNotes !== null) $b['notes'] = $newNotes;
                $b['updatedAt'] = date('c');
                return ['write' => true, 'httpCode' => 200, 'response' => ['success' => true, 'booking' => $b]];
            }
        }
        return ['write' => false, 'httpCode' => 404, 'response' => ['success' => false, 'message' => 'Turno no encontrado.']];
    });
}

if ($postAction === 'change_pin') {
    $currentPin = trim((string)($input['currentPin'] ?? $adminPin));
    $newPin = trim((string)($input['newPin'] ?? ''));
    if (strlen($newPin) < 8) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'La nueva clave debe tener al menos 8 caracteres.']);
        exit;
    }

    withLockedState($dataFile, function(&$state) use ($currentPin, $newPin) {
        if (!verifySecretPin($currentPin, $state)) {
            return ['write' => false, 'httpCode' => 401, 'response' => ['success' => false, 'message' => 'La clave actual no es correcta.']];
        }
        $state['config']['adminPinHash'] = hashSecretPin($newPin);
        return ['write' => true, 'httpCode' => 200, 'response' => ['success' => true, 'message' => 'Clave de acceso actualizada de forma segura.']];
    });
}

if ($postAction === 'save_config') {
    $cfg = isset($input['config']) && is_array($input['config']) ? $input['config'] : [];

    withLockedState($dataFile, function(&$state) use ($adminPin, $cfg) {
        if (!verifySecretPin($adminPin, $state)) {
            return ['write' => false, 'httpCode' => 401, 'response' => ['success' => false, 'message' => 'Acceso no autorizado.']];
        }

        if (array_key_exists('bookingEnabled', $cfg)) {
            $state['config']['bookingEnabled'] = (bool)$cfg['bookingEnabled'];
        }
        if (isset($cfg['pausedMessage'])) {
            $msg = safeSubstr(strip_tags((string)$cfg['pausedMessage']), 300);
            if ($msg !== '') $state['config']['pausedMessage'] = $msg;
        }

        if (isset($cfg['startHour'])) {
            $state['config']['startHour'] = max(7, min(14, (int)$cfg['startHour']));
        }
        if (isset($cfg['endHour'])) {
            $state['config']['endHour'] = max($state['config']['startHour'] + 1, min(21, (int)$cfg['endHour']));
        }

        if (array_key_exists('breakEnabled', $cfg)) {
            $state['config']['breakEnabled'] = (bool)$cfg['breakEnabled'];
        }
        if (isset($cfg['breakStartHour'])) {
            $state['config']['breakStartHour'] = max(10, min(18, (int)$cfg['breakStartHour']));
        }
        if (isset($cfg['breakEndHour'])) {
            $state['config']['breakEndHour'] = max($state['config']['breakStartHour'] + 1, min(19, (int)$cfg['breakEndHour']));
        }

        if (isset($cfg['slotMinutes'])) {
            $sm = (int)$cfg['slotMinutes'];
            $state['config']['slotMinutes'] = in_array($sm, [15, 20, 30], true) ? $sm : 30;
        }
        if (isset($cfg['minLeadMinutes'])) {
            $ml = (int)$cfg['minLeadMinutes'];
            $state['config']['minLeadMinutes'] = in_array($ml, [0, 30, 60, 120, 180, 240, 1440], true) ? $ml : 180;
        }
        if (isset($cfg['horizonDays'])) {
            $state['config']['horizonDays'] = max(7, min(60, (int)$cfg['horizonDays']));
        }

        if (isset($cfg['workingDays']) && is_array($cfg['workingDays'])) {
            $days = array_values(array_unique(array_filter(array_map('intval', $cfg['workingDays']), function($d) {
                return $d >= 0 && $d <= 6;
            })));
            sort($days);
            if (count($days) > 0) {
                $state['config']['workingDays'] = $days;
                $state['config']['allowSaturday'] = in_array(6, $days, true);
            }
        } elseif (array_key_exists('allowSaturday', $cfg)) {
            $state['config']['allowSaturday'] = (bool)$cfg['allowSaturday'];
            $days = $state['config']['workingDays'];
            if ($state['config']['allowSaturday'] && !in_array(6, $days, true)) $days[] = 6;
            if (!$state['config']['allowSaturday']) $days = array_values(array_filter($days, function($d) { return $d !== 6; }));
            sort($days);
            $state['config']['workingDays'] = $days;
        }

        if (isset($cfg['advisors']) && is_array($cfg['advisors'])) {
            $cleanAdvisors = array_values(array_filter(array_map(function($a) {
                return safeSubstr(strip_tags((string)$a), 60);
            }, $cfg['advisors'])));
            if (count($cleanAdvisors) > 0) {
                $state['config']['advisors'] = $cleanAdvisors;
            }
        }

        if (isset($cfg['blockedDates']) && is_array($cfg['blockedDates'])) {
            $cleanDates = [];
            foreach ($cfg['blockedDates'] as $bd) {
                $d = is_array($bd) ? trim((string)($bd['date'] ?? '')) : trim((string)$bd);
                $r = is_array($bd) ? safeSubstr(strip_tags((string)($bd['reason'] ?? 'Día bloqueado')), 120) : 'Día bloqueado';
                if (isValidIsoDate($d)) {
                    $cleanDates[$d] = ['date' => $d, 'reason' => $r ?: 'Día bloqueado'];
                }
            }
            ksort($cleanDates);
            $state['config']['blockedDates'] = array_values($cleanDates);
        }

        if (isset($cfg['blockedSlots']) && is_array($cfg['blockedSlots'])) {
            $cleanSlots = [];
            foreach ($cfg['blockedSlots'] as $bs) {
                if (!is_array($bs)) continue;
                $d = trim((string)($bs['date'] ?? ''));
                $t = trim((string)($bs['time'] ?? ''));
                $r = safeSubstr(strip_tags((string)($bs['reason'] ?? 'Bloqueado')), 120);
                if (isValidIsoDate($d) && isValidTimeSlot($t)) {
                    $cleanSlots[$d . '|' . $t] = ['date' => $d, 'time' => $t, 'reason' => $r ?: 'Bloqueado'];
                }
            }
            ksort($cleanSlots);
            $state['config']['blockedSlots'] = array_values($cleanSlots);
        }

        if (isset($cfg['callTypes']) && is_array($cfg['callTypes'])) {
            $cleanTypes = [];
            foreach ($cfg['callTypes'] as $idx => $ct) {
                if (!is_array($ct)) continue;
                $name = safeSubstr(strip_tags((string)($ct['name'] ?? '')), 120);
                if ($name === '') continue;
                $durMin = (int)($ct['durationMinutes'] ?? 20);
                if (!in_array($durMin, [15, 20, 30], true)) $durMin = min(30, max(15, $durMin));
                $id = preg_replace('/[^a-z0-9\-]/', '', strtolower(trim((string)($ct['id'] ?? ''))));
                if ($id === '') $id = 'motivo-' . ($idx + 1);
                $shortName = safeSubstr(strip_tags((string)($ct['shortName'] ?? '')), 40);
                if ($shortName === '') $shortName = safeSubstr($name, 28);
                $cleanTypes[] = [
                    'id' => $id,
                    'name' => $name,
                    'shortName' => $shortName,
                    'desc' => safeSubstr(strip_tags((string)($ct['desc'] ?? '')), 220),
                    'duration' => $durMin . ' min',
                    'durationMinutes' => $durMin,
                    'tag' => safeSubstr(strip_tags((string)($ct['tag'] ?? ('Gratis · ' . $durMin . ' min'))), 40),
                    'enabled' => array_key_exists('enabled', $ct) ? (bool)$ct['enabled'] : true
                ];
            }
            if (count($cleanTypes) > 0) {
                $state['config']['callTypes'] = $cleanTypes;
            }
        }

        if (!empty($cfg['newAdminPin']) && strlen(trim((string)$cfg['newAdminPin'])) >= 8) {
            $state['config']['adminPinHash'] = hashSecretPin($cfg['newAdminPin']);
        }

        return [
            'write' => true,
            'httpCode' => 200,
            'response' => ['success' => true, 'config' => stripSecretsFromConfig($state['config'])]
        ];
    });
}

http_response_code(400);
echo json_encode(['success' => false, 'message' => 'Acción desconocida.']);
