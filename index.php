<?php declare(strict_types=1); ?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="theme-color" content="#ffffff">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<title>checkMyGrammar</title>
<link rel="stylesheet" href="assets/style.css">
</head>
<body>
<main class="app">
    <button id="closeButton" class="close-button" type="button">Close</button>

    <button id="speakButton" class="speak-button" type="button">Speak</button>

    <section class="sentences" aria-live="polite">
        <div id="originalSentence" class="sentence original"></div>
        <div id="correctedSentence" class="sentence corrected"></div>
    </section>
</main>
<script src="assets/app.js"></script>
</body>
</html>
