
import { db } from './auth.js';
import { AUDIO_BUCKET, safeAudioUrl } from './vault-model.js';

export function createVaultPlayer(userId) {
    const $ = id => document.getElementById(id);

    const panel = $('vault-player');
    const audio = $('vault-audio');
    const status = $('player-status');
    const chapter = $('player-chapter');
    const speed = $('player-speed');
    const progress = $('player-progress');
    const sleep = $('player-sleep');
    const sleepStatus = $('player-sleep-status');

    let currentBook = null;
    let tracks = [];
    let index = 0;
    let serial = 0;
    let pending = null;
    let expiresAt = 0;
    let retried = false;
    let loading = false;
    let failed = false;
    let lastSaved = 0;
    let coverArtwork = '';
    let sleepDeadline = 0;
    let sleepAtChapter = false;
    let sleepTimeout = null;
    let minimized = false;

    const media = 'mediaSession' in navigator
        ? navigator.mediaSession
        : null;

    const key = book =>
        'tbb-vault-audio-progress:' + userId + ':' + book.id;

    function readProgress(book) {
        try {
            return JSON.parse(
                localStorage.getItem(key(book)) || 'null'
            );
        } catch {
            return null;
        }
    }

    function saveProgress(force = false) {
        if (
            !currentBook ||
            !tracks[index] ||
            loading ||
            failed ||
            !Number.isFinite(audio.currentTime)
        ) return;

        if (!force && Date.now() - lastSaved < 3000) return;

        lastSaved = Date.now();

        try {
            localStorage.setItem(
                key(currentBook),
                JSON.stringify({
                    trackId: tracks[index].id,
                    seconds: audio.currentTime
                })
            );
        } catch {}
    }

    function formatTime(seconds) {
        if (!Number.isFinite(seconds)) return '0:00';

        seconds = Math.max(0, Math.floor(seconds));

        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;

        return hours
            ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
            : `${minutes}:${String(secs).padStart(2, '0')}`;
    }

    function updatePlayButtons() {
        const playing = !audio.paused && !audio.ended;

        ['player-play', 'player-mini-play'].forEach(id => {
            const button = $(id);

            button.innerHTML = playing
                ? '<i class="fa-solid fa-pause"></i>'
                : '<i class="fa-solid fa-play"></i>';

            button.setAttribute(
                'aria-label',
                playing ? 'Pause' : 'Play'
            );

            button.disabled = loading || !currentBook;
        });

        if (media) {
            try {
                media.playbackState = currentBook
                    ? playing ? 'playing' : 'paused'
                    : 'none';
            } catch {}
        }
    }

    function updatePosition() {
        const duration = audio.duration;
        const elapsed = audio.currentTime || 0;

        $('player-elapsed').textContent = formatTime(elapsed);
        $('player-duration').textContent = formatTime(duration);

        progress.disabled =
            loading ||
            failed ||
            !Number.isFinite(duration) ||
            duration <= 0;

        progress.value =
            Number.isFinite(duration) && duration > 0
                ? Math.min(100, elapsed / duration * 100)
                : 0;

        if (
            media &&
            typeof media.setPositionState === 'function'
        ) {
            try {
                if (
                    currentBook &&
                    !loading &&
                    !failed &&
                    Number.isFinite(duration) &&
                    duration > 0
                ) {
                    media.setPositionState({
                        duration,
                        playbackRate: audio.playbackRate || 1,
                        position: Math.min(
                            duration,
                            Math.max(0, elapsed)
                        )
                    });
                } else {
                    media.setPositionState();
                }
            } catch {}
        }
    }

    function updateButtons() {
        $('player-prev').disabled = loading || index <= 0;

        $('player-next').disabled =
            loading || index >= tracks.length - 1;

        $('player-back').disabled = loading || failed;
        $('player-forward').disabled = loading || failed;

        chapter.disabled = loading;
        chapter.value = String(index);

        $('player-track-name').textContent = tracks[index]
            ? `${tracks[index].label || 'Chapter ' + (index + 1)} (${index + 1}/${tracks.length})`
            : '';

        updatePlayButtons();
        updatePosition();
    }

    function updateMediaMetadata() {
        if (
            !media ||
            !currentBook ||
            typeof MediaMetadata === 'undefined'
        ) return;

        try {
            const metadata = {
                title: currentBook.title || 'Audiobook',
                artist: currentBook.author || 'The Baddies Bookshelf',
                album: tracks[index]?.label || 'TBB Book Vault'
            };

            if (coverArtwork) {
                metadata.artwork = [{
                    src: new URL(
                        coverArtwork,
                        document.baseURI
                    ).href
                }];
            }

            media.metadata = new MediaMetadata(metadata);
        } catch {}
    }

    async function loadTrack(
        next,
        {
            offset = 0,
            autoplay = false,
            recovery = false
        } = {}
    ) {
        if (!currentBook || !tracks[next]) return;

        saveProgress(true);

        const request = ++serial;

        loading = true;
        failed = false;
        pending = null;
        index = next;
        retried = recovery;
        expiresAt = 0;

        audio.pause();
        audio.removeAttribute('src');
        audio.load();

        updateButtons();
        updateMediaMetadata();

        status.textContent = 'Loading chapter...';

        try {
            const track=tracks[index];
            let playbackUrl;
            if(track.external_url){
                playbackUrl=safeAudioUrl(track.external_url);
                if(!playbackUrl)throw new Error('Invalid direct audio URL.');
                expiresAt=0;
            }else{
                const {data,error}=await db.storage.from(AUDIO_BUCKET).createSignedUrl(track.storage_path,3600);
                if(request!==serial)return;
                if(error||!data?.signedUrl)throw error||new Error('Playback URL unavailable.');
                playbackUrl=data.signedUrl;
                expiresAt=Date.now()+3600000;
            }
            if(request!==serial)return;

            pending = {
                request,
                offset: Math.max(0, Number(offset) || 0),
                autoplay
            };

            audio.src = playbackUrl;
            audio.load();

        } catch {
            if (request !== serial) return;

            loading = false;
            failed = true;
            pending = null;

            updateButtons();

            status.textContent =
                'Could not load this chapter. Press Play to retry.';
        }
    }

    async function playAudio() {
        if (!currentBook || loading) return;

        if (checkSleep()) return;

        if (
            failed ||
            audio.error ||
            !audio.getAttribute('src')
        ) {
            const saved = readProgress(currentBook);

            await loadTrack(index, {
                offset:
                    String(saved?.trackId) ===
                    String(tracks[index]?.id)
                        ? saved.seconds
                        : 0,
                autoplay: true
            });

            return;
        }

        const request = serial;

        try {
            await audio.play();

            if (request === serial) {
                status.textContent = '';
            }
        } catch {
            if (request === serial) {
                status.textContent =
                    'Playback could not start. Please try again.';
            }
        }

        updatePlayButtons();
    }

    function togglePlay() {
        if (!currentBook || loading) return;

        if (audio.paused || audio.ended || failed) {
            void playAudio();
        } else {
            audio.pause();
        }
    }

    function seekTo(seconds) {
        if (
            loading ||
            failed ||
            !Number.isFinite(audio.duration)
        ) return;

        try {
            audio.currentTime = Math.min(
                audio.duration,
                Math.max(0, seconds)
            );

            updatePosition();
            saveProgress(true);
        } catch {}
    }

    function skip(delta) {
        seekTo(audio.currentTime + delta);
    }

    // Expanded and minimized player

    function setMinimized(value) {
        minimized = Boolean(value);

        panel.classList.toggle(
            'is-minimized',
            minimized
        );

        document.body.classList.toggle(
            'vault-minimized',
            minimized && !panel.hidden
        );

        const button = $('player-minimize');

        button.innerHTML = minimized
            ? '<i class="fa-solid fa-chevron-up"></i>'
            : '<i class="fa-solid fa-minus"></i>';

        button.setAttribute(
            'aria-label',
            minimized ? 'Expand player' : 'Minimize player'
        );

        button.setAttribute(
            'aria-expanded',
            String(!minimized)
        );
    }

    // Sleep timer

    function clearSleep() {
        clearTimeout(sleepTimeout);

        sleepTimeout = null;
        sleepDeadline = 0;
        sleepAtChapter = false;

        sleep.value = '0';
        sleepStatus.textContent = '';
    }

    function stopForSleep() {
        clearSleep();

        if (pending) pending.autoplay = false;

        audio.pause();
        saveProgress(true);

        status.textContent =
            'Sleep timer complete. Your place is saved.';
    }

    function checkSleep() {
        if (!currentBook) return false;

        if (
            sleepDeadline &&
            Date.now() >= sleepDeadline
        ) {
            stopForSleep();
            return true;
        }

        return false;
    }

    function updateSleepStatus() {
        if (checkSleep()) return;

        if (sleepAtChapter) {
            sleepStatus.textContent =
                'Sleep timer: End of current chapter';

            return;
        }

        if (sleepDeadline) {
            const remaining = Math.max(
                0,
                Math.ceil(
                    (sleepDeadline - Date.now()) / 1000
                )
            );

            sleepStatus.textContent =
                'Sleep timer: ' +
                formatTime(remaining) +
                ' remaining';
        }
    }

    sleep.addEventListener('change', () => {
        const selection = sleep.value;

        clearSleep();

        sleep.value = selection;

        if (selection === 'chapter') {
            sleepAtChapter = true;

        } else if (Number(selection) > 0) {
            const milliseconds =
                Number(selection) * 60 * 1000;

            sleepDeadline = Date.now() + milliseconds;

            sleepTimeout = setTimeout(
                checkSleep,
                milliseconds
            );
        }

        updateSleepStatus();
    });

    // Audio events

    audio.addEventListener(
        'loadedmetadata',
        async () => {
            if (
                !pending ||
                pending.request !== serial
            ) return;

            const start = pending;
            pending = null;

            const duration =
                Number.isFinite(audio.duration)
                    ? audio.duration
                    : Infinity;

            try {
                audio.currentTime = Math.min(
                    start.offset,
                    Math.max(0, duration - 0.25)
                );
            } catch {}

            audio.playbackRate =
                Number(speed.value) || 1;

            loading = false;
            failed = false;

            updateButtons();
            updateMediaMetadata();

            status.textContent = '';

            if (start.autoplay && !checkSleep()) {
                try {
                    await audio.play();
                } catch {
                    if (start.request === serial) {
                        status.textContent =
                            'Press Play to start listening.';
                    }
                }
            }
        }
    );

    audio.addEventListener('timeupdate', () => {
        checkSleep();
        updatePosition();
        saveProgress();
    });

    audio.addEventListener('durationchange', updatePosition);

    audio.addEventListener('ratechange', updatePosition);

    audio.addEventListener('play', () => {
        checkSleep();
        updatePlayButtons();
        updateMediaMetadata();
    });

    audio.addEventListener('pause', () => {
        saveProgress(true);
        updatePlayButtons();
    });

    audio.addEventListener('error', () => {
        if (
            !currentBook ||
            !audio.getAttribute('src')
        ) return;

        if (!retried) {
            const offset =
                Number.isFinite(audio.currentTime) &&
                audio.currentTime > 0
                    ? audio.currentTime
                    : pending?.offset || 0;

            const autoplay =
                !audio.paused ||
                pending?.autoplay === true;

            void loadTrack(index, {
                offset,
                autoplay,
                recovery: true
            });

        } else {
            loading = false;
            failed = true;
            pending = null;

            updateButtons();

            status.textContent =
                'This chapter could not be played. Press Play to retry or contact TBB staff.';
        }
    });

    audio.addEventListener('ended', () => {
        saveProgress(true);

        if (checkSleep()) return;

        if (sleepAtChapter) {
            stopForSleep();
            updatePlayButtons();
            return;
        }

        if (index + 1 < tracks.length) {
            void loadTrack(index + 1, {
                autoplay: true
            });
        } else {
            clearSleep();
            updatePlayButtons();

            status.textContent =
                'You finished this audiobook!';
        }
    });

    // Custom player controls

    $('player-play').onclick = togglePlay;
    $('player-mini-play').onclick = togglePlay;

    $('player-minimize').onclick = () =>
        setMinimized(!minimized);

    $('player-prev').onclick = () =>
        void loadTrack(index - 1, {
            autoplay: !audio.paused
        });

    $('player-next').onclick = () =>
        void loadTrack(index + 1, {
            autoplay: !audio.paused
        });

    $('player-back').onclick = () => skip(-15);

    $('player-forward').onclick = () => skip(15);

    chapter.addEventListener('change', () => {
        void loadTrack(Number(chapter.value), {
            autoplay: !audio.paused
        });
    });

    speed.addEventListener('change', () => {
        audio.playbackRate = Number(speed.value) || 1;
        updatePosition();
    });

    progress.addEventListener('input', () => {
        if (Number.isFinite(audio.duration)) {
            seekTo(
                Number(progress.value) /
                100 *
                audio.duration
            );
        }
    });

    // Media Session API:
    // Lock screen, system and headphone controls.

    const mediaActions = {
        play: () => void playAudio(),

        pause: () => audio.pause(),

        seekbackward: details =>
            skip(-(details.seekOffset || 15)),

        seekforward: details =>
            skip(details.seekOffset || 15),

        seekto: details => {
            if (Number.isFinite(details.seekTime)) {
                seekTo(details.seekTime);
            }
        },

        previoustrack: () => {
            if (!loading && index > 0) {
                void loadTrack(index - 1, {
                    autoplay: !audio.paused
                });
            }
        },

        nexttrack: () => {
            if (
                !loading &&
                index + 1 < tracks.length
            ) {
                void loadTrack(index + 1, {
                    autoplay: !audio.paused
                });
            }
        },

        stop: () => close()
    };

    function registerMediaActions() {
        if (!media) return;

        Object.entries(mediaActions).forEach(
            ([action, handler]) => {
                try {
                    media.setActionHandler(
                        action,
                        handler
                    );
                } catch {}
            }
        );
    }

    function clearMediaActions() {
        if (!media) return;

        Object.keys(mediaActions).forEach(action => {
            try {
                media.setActionHandler(action, null);
            } catch {}
        });

        try {
            media.metadata = null;
            media.playbackState = 'none';

            if (media.setPositionState) {
                media.setPositionState();
            }
        } catch {}
    }

    // Close player

    function close() {
        saveProgress(true);
        clearSleep();

        ++serial;

        currentBook = null;
        tracks = [];
        pending = null;
        expiresAt = 0;
        loading = false;
        failed = false;
        coverArtwork = '';

        audio.pause();
        audio.removeAttribute('src');
        audio.load();

        panel.hidden = true;

        setMinimized(false);

        document.body.classList.remove(
            'vault-playing',
            'vault-minimized'
        );

        clearMediaActions();

        status.textContent = '';

        updatePlayButtons();
    }

    $('player-close').onclick = close;

    // Open audiobook

    function open(book, bookTracks, coverUrl, options = {}) {
        if (!bookTracks?.length) return;

        if (
            currentBook?.id === book.id &&
            !panel.hidden
        ) {
            setMinimized(false);

            if (
                failed ||
                audio.error ||
                !audio.getAttribute('src')
            ) {
                void playAudio();
            }

            return;
        }

        saveProgress(true);
        clearSleep();

        currentBook = book;
        const external=$('player-external-link'),redirect=safeAudioUrl(book.audio_redirect_url);
        if(external){
            external.hidden=!redirect;
            if(redirect)external.href=redirect;else external.removeAttribute('href');
        }

        tracks = [...bookTracks].sort(
            (a, b) => a.track_no - b.track_no
        );

        coverArtwork = coverUrl || '';

        $('player-title').textContent =
            book.title || 'Audiobook';

        $('player-author').textContent =
            book.author || '';

        const cover = $('player-cover');

        cover.hidden = !coverUrl;

        if (coverUrl) {
            cover.src = coverUrl;

            cover.onerror = () => {
                cover.hidden = true;
            };
        } else {
            cover.removeAttribute('src');
        }

        chapter.replaceChildren(
            ...tracks.map((track, i) => {
                const option =
                    document.createElement('option');

                option.value = String(i);

                option.textContent =
                    track.label ||
                    'Chapter ' + track.track_no;

                return option;
            })
        );

        const saved = readProgress(book);

        const savedIndex = tracks.findIndex(
            track =>
                String(track.id) ===
                String(saved?.trackId)
        );

        index = savedIndex < 0 ? 0 : savedIndex;
        // Pop-out handoff restores the existing player's controls and deadline.
        const handoffRate=Number(options.rate);
        if([.75,1,1.25,1.5,1.75,2].includes(handoffRate)){
            speed.value=String(handoffRate);
            audio.defaultPlaybackRate=handoffRate;
            audio.playbackRate=handoffRate;
        }
        let shouldAutoplay=options.autoplay!==false;
        if(options.sleepAtChapter){
            sleepAtChapter=true;sleep.value='chapter';
        }else if(Number.isFinite(options.sleepDeadline)&&options.sleepDeadline>0){
            const remaining=options.sleepDeadline-Date.now();
            if(remaining>0&&remaining<=3600000){
                sleepDeadline=options.sleepDeadline;
                sleep.value=['5','10','15','30','45','60'].includes(String(options.sleepSelection))?String(options.sleepSelection):'60';
                sleepTimeout=setTimeout(checkSleep,remaining);
            }else if(remaining<=0){shouldAutoplay=false;}
        }
        updateSleepStatus();

        panel.hidden = false;

        document.body.classList.add(
            'vault-playing'
        );

        setMinimized(false);
        registerMediaActions();

        loading = true;

        void loadTrack(index, {
            offset:
                savedIndex < 0
                    ? 0
                    : saved.seconds,

            autoplay: shouldAutoplay
        });
    }

    // Secure URL renewal

    function renewIfNeeded() {
        if (checkSleep()) return;

        if (
            currentBook &&
            !loading &&
            !failed &&
            expiresAt > 0 &&
            Date.now() > expiresAt - 60000
        ) {
            void loadTrack(index, {
                offset: audio.currentTime,
                autoplay: !audio.paused
            });
        }
    }

    const renewalTimer = setInterval(
        renewIfNeeded,
        30000
    );

    const sleepTicker = setInterval(
        updateSleepStatus,
        1000
    );

    document.addEventListener(
        'visibilitychange',
        () => {
            if (document.hidden) {
                saveProgress(true);
            } else {
                checkSleep();
                renewIfNeeded();
                updatePosition();
                updatePlayButtons();
            }
        }
    );

    window.addEventListener(
        'pagehide',
        () => saveProgress(true)
    );

    window.addEventListener(
        'unload',
        () => {
            clearInterval(renewalTimer);
            clearInterval(sleepTicker);
            clearTimeout(sleepTimeout);
        },
        { once: true }
    );

    // Hide native controls only after initialization.

    panel.classList.add('is-enhanced');

    function handoffState() {
        saveProgress(true);
        return {playing:!audio.paused&&!audio.ended,rate:audio.playbackRate,
            sleepAtChapter,sleepDeadline,sleepSelection:sleep.value};
    }
    return { open, close, handoffState };
}
