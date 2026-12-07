<?php
/**
 * Эталонный серверный обработчик заявок с сайта (152-ФЗ РФ, защита от спама и утечек).
 * - Совместим с PHP 7.4+ и PHP 8.x (включая локальный XAMPP)
 * - CSRF-токен (GET ?action=token) с безопасным Same-Origin fallback
 * - Антиспам: honeypot (website_url), время заполнения (form_ts), Rate Limiting по IP
 * - Проверка обязательных согласий (consent_personal_data, consent_privacy)
 * - Первичное сохранение заявок и согласий на сервере в РФ (storage/leads_log.jsonl)
 * - Отправка заявок в бот ВКонтакте (.env: VK_GROUP_TOKEN, VK_PEER_ID или storage/config.php)
 *   с автоопределением числового ID из id123 / @username / vk.com/username
 */

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (($_SERVER['SERVER_PORT'] ?? '') === '443');

if (session_status() === PHP_SESSION_NONE) {
    @session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    @session_start();
}

if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'token') {
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    if (empty($_SESSION['form_issued_at'])) {
        $_SESSION['form_issued_at'] = time();
    }
    echo json_encode(['ok' => true, 'csrf_token' => $_SESSION['csrf_token']], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Метод не поддерживается'], JSON_UNESCAPED_UNICODE);
    exit;
}

$csrfPost = (string)($_POST['csrf_token'] ?? '');
$csrfSession = (string)($_SESSION['csrf_token'] ?? '');
$httpHost = (string)($_SERVER['HTTP_HOST'] ?? '');
$originHost = (string)parse_url((string)($_SERVER['HTTP_ORIGIN'] ?? $_SERVER['HTTP_REFERER'] ?? ''), PHP_URL_HOST);
$serverHost = (string)parse_url('http://' . $httpHost, PHP_URL_HOST);
$isSameOrigin = ($originHost !== '' && $serverHost !== '' && strcasecmp($originHost, $serverHost) === 0);

if ($csrfSession !== '') {
    if ($csrfPost === '' || !hash_equals($csrfSession, $csrfPost)) {
        http_response_code(403);
        echo json_encode(['ok' => false, 'error' => 'Сессия истекла. Обновите страницу.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
} elseif (!$isSameOrigin) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'Проверка источника запроса не пройдена.'], JSON_UNESCAPED_UNICODE);
    exit;
}

if (!empty($_POST['website_url'])) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Запрос отклонен'], JSON_UNESCAPED_UNICODE);
    exit;
}

$issuedAt = isset($_SESSION['form_issued_at']) ? (int)$_SESSION['form_issued_at'] : 0;
if ($issuedAt > 0 && (time() - $issuedAt) < 1) {
    http_response_code(429);
    echo json_encode(['ok' => false, 'error' => 'Слишком быстрая отправка формы'], JSON_UNESCAPED_UNICODE);
    exit;
}

$storageDir = __DIR__ . '/storage';
$rateDir = $storageDir . '/ratelimit';
if (!is_dir($rateDir)) {
    @mkdir($rateDir, 0700, true);
}

$htaccessPath = $storageDir . '/.htaccess';
if (!file_exists($htaccessPath)) {
    @file_put_contents($htaccessPath, "Require all denied\nDeny from all\n");
}

$clientIp = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
$rateFile = $rateDir . '/' . hash('sha256', $clientIp) . '.json';
$now = time();
$timestamps = [];
if (file_exists($rateFile)) {
    $decoded = json_decode((string)@file_get_contents($rateFile), true);
    if (is_array($decoded)) {
        $timestamps = array_values(array_filter($decoded, static function ($ts) use ($now) {
            return is_int($ts) && ($now - $ts) < 600;
        }));
    }
}
if (count($timestamps) >= 5) {
    http_response_code(429);
    echo json_encode(['ok' => false, 'error' => 'Превышен лимит запросов. Попробуйте позже.'], JSON_UNESCAPED_UNICODE);
    exit;
}
$timestamps[] = $now;
@file_put_contents($rateFile, json_encode($timestamps), LOCK_EX);

$clean = static function ($val, int $maxLen = 120): string {
    $val = str_replace(["\r", "\n", "\0"], ' ', trim((string)$val));
    $val = strip_tags($val);
    return function_exists('mb_substr')
        ? mb_substr($val, 0, $maxLen, 'UTF-8')
        : substr($val, 0, $maxLen);
};

$name = $clean($_POST['parent_name'] ?? $_POST['name'] ?? '', 100);
$phone = $clean($_POST['phone'] ?? '', 32);
$direction = $clean($_POST['direction'] ?? $_POST['discipline'] ?? 'Не указано', 120);

$consentPd = !empty($_POST['consent_personal_data']) || !empty($_POST['consent_pd']);
$consentPrivacy = !empty($_POST['consent_privacy']) || !empty($_POST['consent_policy']);
$consentAds = !empty($_POST['consent_advertising']) || !empty($_POST['consent_ads']);

$phoneDigits = preg_replace('/\D/', '', $phone) ?? '';
if ($name === '' || strlen($phoneDigits) < 10 || strlen($phoneDigits) > 12) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Укажите имя и корректный номер телефона'], JSON_UNESCAPED_UNICODE);
    exit;
}

if (!$consentPd || !$consentPrivacy) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Необходимо согласие на обработку ПДн и ознакомление с Политикой'], JSON_UNESCAPED_UNICODE);
    exit;
}

$record = [
    'id' => bin2hex(random_bytes(8)),
    'created_at' => date('c'),
    'name' => $name,
    'phone' => $phone,
    'direction' => $direction,
    'consent_pd' => true,
    'consent_privacy' => true,
    'consent_ads' => $consentAds,
    'ip_hash' => hash('sha256', $clientIp),
];

@file_put_contents(
    $storageDir . '/leads_log.jsonl',
    json_encode($record, JSON_UNESCAPED_UNICODE) . PHP_EOL,
    FILE_APPEND | LOCK_EX
);

$env = [];
$envPath = __DIR__ . '/.env';
if (is_file($envPath)) {
    $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || strpos($line, '#') === 0 || strpos($line, '=') === false) {
            continue;
        }
        list($k, $v) = explode('=', $line, 2);
        $env[trim($k)] = trim($v, " \t\n\r\0\x0B\"'");
    }
}

$configPath = $storageDir . '/config.php';
$config = is_file($configPath) ? require $configPath : [];

$vkToken = trim((string)($env['VK_GROUP_TOKEN'] ?? $config['vk_token'] ?? ''));
$vkPeerRaw = trim((string)($env['VK_PEER_ID'] ?? $config['vk_peer_id'] ?? ''));

function vkApiRequest(string $method, array $params, string &$err): ?array {
    $url = 'https://api.vk.com/method/' . $method;
    $query = http_build_query($params);
    $raw = false;

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch !== false) {
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 8,
                CURLOPT_POSTFIELDS => $query,
            ]);
            $raw = curl_exec($ch);
            $curlNo = curl_errno($ch);
            $curlMsg = curl_error($ch);
            curl_close($ch);
            if ($curlNo !== 0) {
                $err = "cURL ({$curlNo}): {$curlMsg}";
                $raw = false;
            }
        }
    }

    if ($raw === false) {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/x-www-form-urlencoded\r\n",
                'content' => $query,
                'timeout' => 8,
            ],
        ]);
        $raw = @file_get_contents($url, false, $ctx);
        if ($raw === false && $err === '') {
            $err = 'Не удалось подключиться к api.vk.com';
        }
    }

    if ($raw === false) return null;
    $decoded = json_decode((string)$raw, true);
    if (!is_array($decoded)) {
        $err = 'Некорректный ответ от api.vk.com';
        return null;
    }
    if (isset($decoded['error'])) {
        $code = $decoded['error']['error_code'] ?? 0;
        $msg = $decoded['error']['error_msg'] ?? 'Unknown VK error';
        $err = "VK API ({$code}): {$msg}";
        return null;
    }
    return $decoded;
}

$vkSent = false;
$vkError = '';

if ($vkToken !== '' && $vkPeerRaw !== '') {
    $peerId = preg_replace('#^https?://(www\.)?vk\.(com|ru)/#i', '', $vkPeerRaw);
    $peerId = ltrim((string)$peerId, '@');
    $peerId = strtok((string)$peerId, '?/');

    if (preg_match('/^id(\d+)$/i', (string)$peerId, $m)) {
        $peerId = $m[1];
    } elseif (!ctype_digit((string)$peerId)) {
        $resolved = vkApiRequest('utils.resolveScreenName', [
            'screen_name' => $peerId,
            'access_token' => $vkToken,
            'v' => '5.199',
        ], $vkError);
        if (!empty($resolved['response']['object_id'])) {
            $peerId = (string)$resolved['response']['object_id'];
        } else {
            $peerId = '';
        }
    }

    if ($peerId !== '') {
        $adsText = $consentAds ? 'Да' : 'Нет';
        $message = "Новая заявка с сайта (#{$record['id']})\n"
            . "Имя: {$name}\n"
            . "Телефон: {$phone}\n"
            . "Направление: {$direction}\n"
            . "Согласие на рассылки: {$adsText}";

        $sentResp = vkApiRequest('messages.send', [
            'peer_id' => $peerId,
            'message' => $message,
            'random_id' => random_int(1, 2147483647),
            'access_token' => $vkToken,
            'v' => '5.199',
        ], $vkError);

        if ($sentResp !== null && isset($sentResp['response'])) {
            $vkSent = true;
        }
    }
} else {
    $vkError = 'Не задан VK_GROUP_TOKEN или VK_PEER_ID';
}

if (!$vkSent && $vkError !== '') {
    @file_put_contents(
        $storageDir . '/vk_errors.log',
        date('c') . ' ' . $vkError . PHP_EOL,
        FILE_APPEND | LOCK_EX
    );
}

echo json_encode([
    'ok' => true,
    'id' => $record['id'],
    'vk_sent' => $vkSent,
    'vk_error' => $vkSent ? '' : $vkError,
    'message' => 'Заявка принята! Мы свяжемся с вами в ближайшее время.',
], JSON_UNESCAPED_UNICODE);
