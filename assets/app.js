(() => {
    'use strict';

    const SpeechRecognition =
        window.SpeechRecognition ||
        window.webkitSpeechRecognition;

    const closeButton = document.getElementById('closeButton');
    const speakButton = document.getElementById('speakButton');
    const originalElement = document.getElementById('originalSentence');
    const correctedElement = document.getElementById('correctedSentence');

    const SILENCE_MS = 5000;
    const SPEECH_THRESHOLD = 0.018;
    const MIN_SPEECH_MS = 250;

    let recognition = null;
    let listening = false;
    let processing = false;
    let closing = false;

    let finalTranscript = '';
    let speechStartedAt = 0;
    let lastSpeechAt = 0;

    let audioContext = null;
    let analyser = null;
    let microphoneStream = null;
    let microphoneSource = null;
    let signalFrame = null;
    let audioMonitoring = false;
    let animationFrame = null;

    function setButtonState(state) {
        speakButton.classList.toggle('hearing', state === 'hearing');
        speakButton.classList.toggle('processing', state === 'processing');

        speakButton.textContent =
            state === 'hearing' ? 'Hearing' : 'Speak';
    }

    function createRecognition() {
        if (!SpeechRecognition) {
            return null;
        }

        const r = new SpeechRecognition();

        r.continuous = true;
        r.interimResults = true;
        r.maxAlternatives = 1;
        r.lang = 'en-US';

        r.onresult = event => {
            let interim = '';

            for (let i = event.resultIndex; i < event.results.length; i++) {
                const result = event.results[i];
                const text = result[0].transcript;

                if (result.isFinal) {
                    finalTranscript += text + ' ';
                } else {
                    interim += text;
                }
            }

            const visible = (finalTranscript + interim).trim();

            if (visible) {
                originalElement.textContent = visible;
            }
        };

        r.onerror = event => {
            console.error('Speech recognition:', event.error);

            if (
                event.error === 'not-allowed' ||
                event.error === 'service-not-allowed'
            ) {
                stopMicrophone();
                listening = false;
                setButtonState('speak');
            }
        };

        r.onend = () => {
            if (listening && !processing && !closing) {
                try {
                    r.start();
                } catch (error) {
                    // Recognition is already running.
                }
            }
        };

        return r;
    }

    async function startMicrophone() {
        microphoneStream =
            await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
            });

        audioContext = new (
            window.AudioContext ||
            window.webkitAudioContext
        )();

        if (audioContext.state === 'suspended') {
            await audioContext.resume();
        }

        microphoneSource =
            audioContext.createMediaStreamSource(
                microphoneStream
            );

        analyser = audioContext.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.15;

        microphoneSource.connect(analyser);

        signalFrame =
            new Uint8Array(analyser.fftSize);

        audioMonitoring = true;
        monitorMicrophone();
    }

    function monitorMicrophone() {
        if (!audioMonitoring || !analyser || closing) {
            return;
        }

        analyser.getByteTimeDomainData(signalFrame);

        let sum = 0;

        for (let i = 0; i < signalFrame.length; i++) {
            const normalized =
                (signalFrame[i] - 128) / 128;

            sum += normalized * normalized;
        }

        const rms =
            Math.sqrt(sum / signalFrame.length);

        const now = performance.now();

        if (rms >= SPEECH_THRESHOLD) {
            if (!speechStartedAt) {
                speechStartedAt = now;
            }

            lastSpeechAt = now;
        } else if (
            lastSpeechAt &&
            now - lastSpeechAt >= SILENCE_MS &&
            now - speechStartedAt >= MIN_SPEECH_MS
        ) {
            finishSentence();
            return;
        }

        animationFrame =
            requestAnimationFrame(monitorMicrophone);
    }

    async function startListening() {
        if (listening || processing || closing) {
            return;
        }

        if (
            !navigator.mediaDevices ||
            !navigator.mediaDevices.getUserMedia
        ) {
            alert('Microphone access is not supported by this browser.');
            return;
        }

        if (!SpeechRecognition) {
            alert('Speech recognition is not supported. Use Chrome on Android.');
            return;
        }

        listening = true;
        finalTranscript = '';
        speechStartedAt = 0;
        lastSpeechAt = 0;

        originalElement.textContent = '';
        correctedElement.textContent = '';

        setButtonState('hearing');

        try {
            await startMicrophone();

            recognition =
                recognition || createRecognition();

            recognition.start();
        } catch (error) {
            console.error(error);
            listening = false;
            stopMicrophone();
            setButtonState('speak');
        }
    }

    async function finishSentence() {
        if (!listening || processing || closing) {
            return;
        }

        processing = true;
        listening = false;
        audioMonitoring = false;

        cancelAnimationFrame(animationFrame);

        try {
            if (recognition) {
                recognition.stop();
            }
        } catch (error) {}

        stopMicrophone();

        /*
         * Use the final recognized text immediately. The captured
         * sentence remains visible while the correction request runs.
         */
        let sentence = finalTranscript.trim();

        if (!sentence) {
            sentence = originalElement.textContent.trim();
        }

        /*
         * "Stop" is a voice command, not part of the sentence.
         * Remove it before grammar correction.
         */
        const stopCommand =
            /\bstop\s*$/i.test(sentence);

        if (stopCommand) {
            sentence = sentence
                .replace(/\bstop\s*$/i, '')
                .trim();
        }

        originalElement.textContent = sentence;

        /*
         * The spoken Stop command behaves exactly like
         * pressing Close, but only after the required
         * five-second silence has occurred.
         */
        if (stopCommand) {
            processing = false;
            closeApplication();
            return;
        }

        if (!sentence) {
            processing = false;
            setButtonState('speak');
            return;
        }

        setButtonState('processing');

        try {
            const response = await fetch('correct.php', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    text: sentence
                })
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.error || 'Grammar correction failed.'
                );
            }

            correctedElement.textContent =
                data.corrected;

        } catch (error) {
            console.error('checkMyGrammar correction failed:', error);
            correctedElement.textContent = '';
        }

        processing = false;
        setButtonState('speak');
    }

    function stopMicrophone() {
        audioMonitoring = false;

        if (animationFrame !== null) {
            cancelAnimationFrame(animationFrame);
            animationFrame = null;
        }

        if (microphoneStream) {
            microphoneStream
                .getTracks()
                .forEach(track => track.stop());
        }

        microphoneStream = null;
        microphoneSource = null;
        analyser = null;
        signalFrame = null;

        if (audioContext) {
            audioContext.close().catch(() => {});
        }

        audioContext = null;
    }

    function closeApplication() {
        if (closing) {
            return;
        }

        closing = true;
        listening = false;
        processing = false;

        if (recognition) {
            try {
                recognition.stop();
            } catch (error) {}
        }

        stopMicrophone();
        setButtonState('speak');

        /*
         * A browser/PWA may refuse window.close() unless the
         * window was opened by script. Try it first.
         */
        try {
            window.close();
        } catch (error) {}

        /*
         * If Android/browser refuses to close the top-level
         * browsing context, the app remains completely inactive.
         */
    }

    speakButton.addEventListener('click', () => {
        if (!listening && !processing && !closing) {
            startListening();
        }
    });

    closeButton.addEventListener('click', closeApplication);
})();
