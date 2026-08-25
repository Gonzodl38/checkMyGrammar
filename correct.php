<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/config.php';

function respond(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['success' => false, 'error' => 'Method not allowed.']);
}

if (
    OPENAI_API_KEY === '' ||
    OPENAI_API_KEY === 'PUT_YOUR_OPENAI_API_KEY_HERE'
) {
    respond(500, [
        'success' => false,
        'error' => 'OpenAI API key is not configured.'
    ]);
}

$input = json_decode(
    file_get_contents('php://input'),
    true
);

if (!is_array($input)) {
    respond(400, [
        'success' => false,
        'error' => 'Invalid request.'
    ]);
}

$text = trim((string)($input['text'] ?? ''));

if ($text === '') {
    respond(400, [
        'success' => false,
        'error' => 'No text received.'
    ]);
}

if (mb_strlen($text) > 5000) {
    respond(400, [
        'success' => false,
        'error' => 'Text is too long.'
    ]);
}

$instructions = <<<PROMPT
You are a professional grammar correction assistant for voice dictation.

Correct grammar, spelling, capitalization, punctuation, and sentence structure.

Preserve exactly what the speaker means. Do not add facts or words that change
the meaning.

IMPORTANT PUNCTUATION RULE:
Infer the intended sentence tone from the spoken wording and conversational
context. If the speaker is asking something, end the sentence with a question
mark. If the speaker is expressing surprise, excitement, admiration, emphasis,
or another clearly exclamatory tone, use an exclamation mark. Otherwise use a
normal period. Do not add both ? and !. Use commas where natural in spoken
language.

Do not explain corrections.
Return ONLY the final polished sentence.

Examples:
"hello how are you" -> "Hello, how are you?"
"that is wonderful" when clearly enthusiastic -> "That is wonderful!"
"please send me the report" -> "Please send me the report."
PROMPT;

$body = [
    'model' => OPENAI_MODEL,
    'instructions' => $instructions,
    'input' => $text
];

$ch = curl_init(
    'https://api.openai.com/v1/responses'
);

curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'Authorization: Bearer ' . OPENAI_API_KEY
    ],
    CURLOPT_POSTFIELDS => json_encode(
        $body,
        JSON_UNESCAPED_UNICODE
    ),
    CURLOPT_TIMEOUT => 30,
    CURLOPT_CONNECTTIMEOUT => 10
]);

$response = curl_exec($ch);

if ($response === false) {
    $error = curl_error($ch);
    curl_close($ch);

    respond(502, [
        'success' => false,
        'error' => $error
    ]);
}

$httpCode = curl_getinfo(
    $ch,
    CURLINFO_HTTP_CODE
);

curl_close($ch);

$data = json_decode(
    $response,
    true
);

if ($httpCode < 200 || $httpCode >= 300) {
    $apiError = $data['error']['message'] ?? 'OpenAI API error.';

    error_log(
        'checkMyGrammar OpenAI error [' .
        $httpCode .
        ']: ' .
        $apiError
    );

    respond(502, [
        'success' => false,
        'error' => $apiError
    ]);
}

/*
 * The Responses API exposes the convenient aggregated text in
 * output_text. Keep the item-by-item fallback for compatibility.
 */
$corrected = trim((string)($data['output_text'] ?? ''));

if ($corrected === '') {
    foreach (($data['output'] ?? []) as $item) {
        if (($item['type'] ?? '') !== 'message') {
            continue;
        }

        foreach (($item['content'] ?? []) as $content) {
            if (($content['type'] ?? '') === 'output_text') {
                $corrected .= (string)($content['text'] ?? '');
            }
        }
    }

    $corrected = trim($corrected);
}

if ($corrected === '') {
    respond(502, [
        'success' => false,
        'error' => 'No corrected text returned.'
    ]);
}

respond(200, [
    'success' => true,
    'original' => $text,
    'corrected' => $corrected
]);
