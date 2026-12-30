<?php
/**
 * Head Brand Partner — API de Agenda de Llamadas (Compatible DonWeb / PHP 7.4+)
 * Almacena reservas y configuración en data/agenda-data.json con bloqueo de archivo (flock)
 * para sincronizar turnos en tiempo real entre el sitio público y el panel de los socios.
 */

date_default_timezone_set('America/Argentina/Buenos_Aires');
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

$dataDir = __DIR__ . '/data';
$dataFile = $dataDir . '/agenda-data.json';

if (!is_dir($dataDir)) {
    @mkdir($dataDir, 0755, true);
}

function defaultState() {
    return [
        'config' => [
            'startHour' => 9,
            'endHour' => 17,
            'slotMinutes' => 30,
            'allowSaturday' => false,
            'advisors' => ['Primer asesor disponible', 'Emiliano', 'Diego'],
            'adminPin' => 'HBP2026'
        ],
        'bookings' => []
    ];
}

function readState($file) {
    if (!file_exists($file)) {
        $init = defaultState();
        @file_put_contents($file, json_encode($init, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);
        return $init;
    }
    $raw = @file_get_contents($file);
    $parsed = json_decode($raw, true);
    if (!is_array($parsed)) {
        return defaultState();
    }
    $def = defaultState();
    $parsed['config'] = array_merge($def['config'], isset($parsed['config']) && is_array($parsed['config']) ? $parsed['config'] : []);
    $parsed['bookings'] = isset($parsed['bookings']) && is_array($parsed['bookings']) ? $parsed['bookings'] : [];
    return $parsed;
}

function writeState($file, $state) {
    $fp = @fopen($file, 'c+');
    if (!$fp) return false;
    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        return false;
    }
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($state, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return true;
}

function sanitizePublicState($state) {
    // La vista pública solo necesita horarios ocupados (sin exponer datos personales de otros clientes)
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
    $publicConfig = $state['config'];
    unset($publicConfig['adminPin']);
    return [
        'config' => $publicConfig,
        'busySlots' => $busySlots
    ];
}

function sendAgencyNotificationEmail($booking) {
    $to = 'cuentas@headbrandpartner.com.ar';
    $subject = 'Nueva Llamada Agendada: ' . $booking['clientName'] . ' (' . $booking['businessName'] . ') - ' . $booking['date'] . ' ' . $booking['time'] . ' hs';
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
        $cleanName = str_replace(["\r", "\n", "<", ">"], '', $booking['clientName']);
        $headers[] = 'Reply-To: =?UTF-8?B?' . base64_encode($cleanName) . '?= <' . $booking['clientEmail'] . '>';
    }

    @mail($to, $encodedSubject, $body, implode("\r\n", $headers));
}

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$state  = readState($dataFile);

// GET: estado público (disponibilidad) o admin (con PIN)
if ($method === 'GET') {
    if ($action === 'admin_state') {
        $pin = $_SERVER['HTTP_X_ADMIN_PIN'] ?? ($_GET['pin'] ?? '');
        if ($pin !== ($state['config']['adminPin'] ?? 'HBP2026')) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Clave incorrecta.']);
            exit;
        }
        echo json_encode(['success' => true, 'data' => $state]);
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

// 1. Verificar PIN de acceso al panel de socios
if ($postAction === 'verify_pin') {
    $pin = trim((string)($input['pin'] ?? ''));
    $valid = ($pin === ($state['config']['adminPin'] ?? 'HBP2026'));
    if (!$valid) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Clave incorrecta.']);
        exit;
    }
    echo json_encode(['success' => true, 'data' => $state]);
    exit;
}

// 2. Crear nueva reserva (pública o manual desde panel)
if ($postAction === 'create_booking') {
    $date = trim((string)($input['date'] ?? ''));
    $time = trim((string)($input['time'] ?? ''));
    $clientName = trim(strip_tags((string)($input['clientName'] ?? '')));
    $businessName = trim(strip_tags((string)($input['businessName'] ?? '')));
    $clientPhone = trim(strip_tags((string)($input['clientPhone'] ?? '')));
    $clientEmail = trim(filter_var((string)($input['clientEmail'] ?? ''), FILTER_SANITIZE_EMAIL));

    if (!$date || !$time || !$clientName) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Faltan datos obligatorios para agendar.']);
        exit;
    }

    foreach ($state['bookings'] as $existing) {
        if (($existing['date'] ?? '') === $date && ($existing['time'] ?? '') === $time && ($existing['status'] ?? '') !== 'cancelado') {
            http_response_code(409);
            echo json_encode(['success' => false, 'message' => "El horario de las {$time} hs ya fue reservado. Por favor elegí otro."]);
            exit;
        }
    }

    $source = trim((string)($input['source'] ?? 'web'));
    $booking = [
        'id' => 'HBP-' . substr((string)time(), -4) . rand(10, 99),
        'serviceId' => trim(strip_tags((string)($input['serviceId'] ?? 'demo-presencia-local'))),
        'serviceName' => trim(strip_tags((string)($input['serviceName'] ?? 'Llamada Demo Presencia Local'))),
        'durationMinutes' => min(30, max(15, (int)($input['durationMinutes'] ?? 20))),
        'durationLabel' => trim(strip_tags((string)($input['durationLabel'] ?? '20 min'))),
        'advisor' => trim(strip_tags((string)($input['advisor'] ?? 'Primer asesor disponible'))),
        'date' => $date,
        'time' => $time,
        'clientName' => $clientName,
        'businessName' => $businessName ?: 'Sin especificar',
        'clientPhone' => $clientPhone,
        'clientEmail' => $clientEmail,
        'googleProfile' => trim(strip_tags((string)($input['googleProfile'] ?? ''))),
        'instagram' => trim(strip_tags((string)($input['instagram'] ?? ''))),
        'notes' => trim(strip_tags((string)($input['notes'] ?? ''))),
        'source' => $source,
        'status' => trim(strip_tags((string)($input['status'] ?? ($source === 'web' ? 'pendiente' : 'confirmado')))),
        'createdAt' => date('c')
    ];

    $state['bookings'][] = $booking;
    if (!writeState($dataFile, $state)) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'No se pudo guardar la reserva en el servidor.']);
        exit;
    }

    if ($source === 'web') {
        sendAgencyNotificationEmail($booking);
    }

    echo json_encode(['success' => true, 'booking' => $booking]);
    exit;
}

// Acciones exclusivas de socios (requieren PIN válido)
$adminPin = $_SERVER['HTTP_X_ADMIN_PIN'] ?? ($input['pin'] ?? '');
if ($adminPin !== ($state['config']['adminPin'] ?? 'HBP2026')) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Acceso no autorizado.']);
    exit;
}

if ($postAction === 'update_status') {
    $id = (string)($input['id'] ?? '');
    $newStatus = (string)($input['status'] ?? '');
    $allowed = ['pendiente', 'confirmado', 'atendido', 'no-asistio', 'cancelado'];
    if (!$id || !in_array($newStatus, $allowed, true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Estado inválido.']);
        exit;
    }
    foreach ($state['bookings'] as &$b) {
        if (($b['id'] ?? '') === $id) {
            $b['status'] = $newStatus;
            $b['updatedAt'] = date('c');
            writeState($dataFile, $state);
            echo json_encode(['success' => true, 'booking' => $b]);
            exit;
        }
    }
    http_response_code(404);
    echo json_encode(['success' => false, 'message' => 'Turno no encontrado.']);
    exit;
}

if ($postAction === 'save_config') {
    $cfg = isset($input['config']) && is_array($input['config']) ? $input['config'] : [];
    $startHour = max(7, min(14, (int)($cfg['startHour'] ?? 9)));
    $endHour = max($startHour + 2, min(21, (int)($cfg['endHour'] ?? 17)));
    $slotMinutes = ((int)($cfg['slotMinutes'] ?? 30) === 20) ? 20 : 30; // Máximo 30 min

    $state['config']['startHour'] = $startHour;
    $state['config']['endHour'] = $endHour;
    $state['config']['slotMinutes'] = $slotMinutes;
    $state['config']['allowSaturday'] = !empty($cfg['allowSaturday']);

    if (!empty($cfg['advisors']) && is_array($cfg['advisors'])) {
        $cleanAdvisors = array_values(array_filter(array_map(function($a) {
            return trim(strip_tags((string)$a));
        }, $cfg['advisors'])));
        if (count($cleanAdvisors) > 0) {
            $state['config']['advisors'] = $cleanAdvisors;
        }
    }

    if (!empty($cfg['newAdminPin']) && strlen(trim((string)$cfg['newAdminPin'])) >= 4) {
        $state['config']['adminPin'] = trim((string)$cfg['newAdminPin']);
    }

    writeState($dataFile, $state);
    echo json_encode(['success' => true, 'config' => $state['config']]);
    exit;
}

http_response_code(400);
echo json_encode(['success' => false, 'message' => 'Acción desconocida.']);
