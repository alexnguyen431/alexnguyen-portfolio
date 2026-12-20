(() => {
  const root = document.documentElement;
  const body = document.body;
  const toggle = document.getElementById('themeToggle');
  // The head script sets the initial theme before the first paint.
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  let activeReveal;
  let requestedTheme;
  let pointerHoverIntent;

  function setTheme(theme) {
    pointerHoverIntent?.suppress();
    if (body.classList.contains('brand-active')) clearBrandNow();
    root.setAttribute('data-theme', theme);
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(theme === 'dark'));
      toggle.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    }
  }

  function syncThemeFromSystem() {
    // A pending manual reveal must not overwrite a newer system preference.
    requestedTheme = null;
    activeReveal?.skipTransition();
    setThemeImmediately(systemTheme.matches ? 'dark' : 'light');
  }

  syncThemeFromSystem();
  window.addEventListener('pageshow', event => {
    if (event.persisted) syncThemeFromSystem();
  });
  if (systemTheme.addEventListener) {
    systemTheme.addEventListener('change', syncThemeFromSystem);
  } else if (systemTheme.addListener) {
    systemTheme.addListener(syncThemeFromSystem);
  }

  function setThemeImmediately(theme) {
    root.classList.add('theme-reveal');
    setTheme(theme);
    // Commit foreground and background together, including system changes.
    getComputedStyle(body).backgroundColor;
    root.classList.remove('theme-reveal');
  }

  function switchTheme(theme) {
    activeReveal?.skipTransition();
    requestedTheme = theme;
    if (!document.startViewTransition || !window.CSS?.supports('clip-path', 'circle(0px at 0px 0px)') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setThemeImmediately(theme);
      return;
    }

    const rect = toggle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const origin = x + 'px ' + y + 'px';
    const radius = Math.ceil(Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    )) + 1;
    const reveal = document.startViewTransition(() => {
      if (requestedTheme !== theme) return;
      root.style.setProperty('--theme-origin', origin);
      root.style.setProperty('--theme-radius', radius + 'px');
      root.classList.add('theme-reveal');
      setTheme(theme);
    });
    activeReveal = reveal;
    // A second click can skip the previous snapshot before it is ready.
    reveal.ready.catch(() => {});
    reveal.finished.finally(() => {
      if (activeReveal !== reveal) return;
      activeReveal = null;
      root.classList.remove('theme-reveal');
      root.style.removeProperty('--theme-origin');
      root.style.removeProperty('--theme-radius');
    });
  }

  if (toggle) {
    toggle.addEventListener('click', () => {
      const next = (requestedTheme || root.getAttribute('data-theme')) === 'dark' ? 'light' : 'dark';
      switchTheme(next);
      trackEvent('theme-change', { theme: next });
    });
  }

  (function initLinkSounds() {
    const button = document.getElementById('soundToggle');
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!button || !Audio) return;

    let enabled = true;
    try { enabled = localStorage.getItem('linkSounds') !== 'off'; } catch (e) {}
    button.setAttribute('aria-checked', String(enabled));
    button.hidden = false;

    // A short mechanical tick with a softer second contact. Reuse one buffer.
    let context, tick;
    function prepare() {
      if (context) return;
      context = new Audio({ latencyHint: 'interactive' });
      const rate = context.sampleRate;
      tick = context.createBuffer(1, Math.ceil(rate * .032), rate);
      const samples = tick.getChannelData(0);
      let noise = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / rate;
        noise += (Math.random() * 2 - 1 - noise) * .14;
        const impact = Math.exp(-t * 260) + (t > .007 ? .18 * Math.exp(-460 * (t - .007)) : 0);
        const attack = Math.min(1, t / .0012);
        samples[i] = (.018 * Math.sin(2 * Math.PI * t * (950 - 14000 * t)) + .021 * noise) * impact * attack;
      }
    }

    let last = -Infinity;
    function play(pressed = false) {
      if (!enabled || context.state !== 'running' || performance.now() - last < 55) return;
      last = performance.now();
      const source = context.createBufferSource();
      source.buffer = tick;
      if (pressed) source.playbackRate.value = .78;
      source.connect(context.destination);
      source.start();
    }

    function clickSound() {
      prepare();
      if (context.state === 'running') play(true);
      else context.resume().then(() => play(true)).catch(() => {});
    }

    let press;
    // Some browsers need a user gesture. Never queue sounds from earlier hovers.
    function unlock(event) {
      if (!enabled || button.contains(event.target) || context?.state === 'running') return;
      prepare();
      context.resume().catch(() => {});
    }
    document.addEventListener('pointerdown', event => {
      press = { x: event.clientX, y: event.clientY };
      unlock(event);
    }, true);
    document.addEventListener('keydown', unlock, true);
    // Capture activations even when a card handles the click itself.
    document.addEventListener('click', event => {
      const start = press;
      press = null;
      if (!enabled || button.contains(event.target)) return;
      const control = event.target.closest('a[href], button, [role="button"], [role="link"], input[type="radio"], .carousel-slide .bento-card, .review-card > .review-surface');
      if (!control || control.closest('[inert], :disabled, [aria-disabled="true"]')) return;
      if (event.detail && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
      clickSound();
    }, true);
    document.addEventListener('pointerover', event => {
      if (!enabled || event.pointerType === 'touch' || event.buttons) return;
      const link = event.target.closest('a[href], [role="link"], .asset-lightbox-work-switcher__btn');
      if (!link || link.contains(event.relatedTarget) || link.closest('[inert], [aria-disabled="true"]')) return;
      prepare();
      play();
    });

    button.addEventListener('click', () => {
      enabled = !enabled;
      button.setAttribute('aria-checked', String(enabled));
      trackEvent('sound-change', { enabled });
      try { localStorage.setItem('linkSounds', enabled ? 'on' : 'off'); } catch (e) {}
      if (enabled) {
        clickSound();
      } else {
        context?.suspend().catch(() => {});
      }
    });
  })();

  function isLocalhost() {
    var host = window.location.hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  }

  function trackEvent(name, data) {
    if (isLocalhost()) return;
    try {
      var tracker = window.umami;
      if (!tracker) return;

      if (typeof tracker.track === 'function') {
        tracker.track(name, data || undefined);
        return;
      }

      if (typeof tracker === 'function') {
        tracker(name, data || undefined);
      }
    } catch (err) {}
  }

  // Make the destination visible in Umami's events list without duplicating hits.
  function trackSectionEvent(action, section, details = {}) {
    const labels = {
      top: 'Home', work: 'Selected work', 'side-projects': 'Side projects',
      about: 'About me', reviews: 'What others have said',
      linkedin: 'LinkedIn', instagram: 'Instagram', cv: 'CV'
    };
    const sectionName = labels[section];
    if (!sectionName) return;
    trackEvent(action + ' · ' + sectionName, { section, sectionName, ...details });
  }

  function getCarouselCardTitle(card) {
    if (!card) return '';
    var title = card.querySelector('.bento-card-title');
    return title ? title.textContent.trim().replace(/\s+/g, ' ') : '';
  }

  function getCarouselCardId(card) {
    if (!card) return 'unknown';
    if (card.dataset.sideProject) return card.dataset.sideProject;

    var title = getCarouselCardTitle(card);
    if (!title) return 'unknown';

    return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function getCarouselSection(card) {
    var carousel = card && card.closest('.carousel');
    if (!carousel) return 'unknown';
    if (carousel.id === 'workCarousel') return 'selected-work';
    if (carousel.id === 'sideProjectsCarousel') return 'side-projects';
    return carousel.id || 'unknown';
  }

  function trackCarouselCardHover(card) {
    if (!card || card.closest('.carousel-slide--clone')) return;

    trackEvent('carousel-card-hover', {
      id: getCarouselCardId(card),
      section: getCarouselSection(card),
      title: getCarouselCardTitle(card)
    });
  }

  function trackLightboxView(card, details) {
    if (!card) return;

    var payload = {
      section: getCarouselSection(card),
      id: getCarouselCardId(card),
      title: getCarouselCardTitle(card)
    };

    if (details) {
      Object.keys(details).forEach(function(key) {
        payload[key] = details[key];
      });
    }

    trackEvent('lightbox-view', payload);
  }

  function getEmailClickLocation(link) {
    if (link.classList.contains('hero-email-button')) return 'blurb';
    if (link.classList.contains('call-message-email')) return 'call-overlay';
    if (link.closest('.fab-nav')) return 'fab-nav';
    if (link.closest('.sidebar-nav')) return 'sidebar';
    return 'other';
  }

  // Use stable content IDs. Never send mail addresses, quotes or link URLs.
  document.addEventListener('click', function(e) {
    const link = e.target.closest('a[href]');
    if (!link) return;
    const sheet = link.closest('.project-sheet-body')?.querySelector('.project-sheet-summary');
    if (link.protocol === 'mailto:') {
      trackEvent('email-click', sheet
        ? { location: 'case-study', id: sheet.dataset.projectId }
        : { location: getEmailClickLocation(link) });
    } else if (link.matches('.side-project-link, .app-store-badge')) {
      trackEvent('project-link', {
        id: sheet ? sheet.dataset.projectId : getCarouselCardId(link.closest('.side-project-card')),
        location: sheet ? 'sheet' : 'card',
        action: link.matches('.side-project-read-more') ? 'read-more' : link.hostname === 'apps.apple.com' ? 'download' : 'visit'
      });
    } else if (link.matches('.review-more')) {
      trackSectionEvent('review-link', 'reviews', {
        id: link.closest('.review-card')?.id,
        location: link.closest('.review-dialog') ? 'expanded' : 'card'
      });
    } else if (link.matches('.plan-room, .fab-nav__link, .footer-follow a, .footer-bio, .sidebar-nav a')) {
      const destination = link.hash.slice(1) || ({
        'www.instagram.com': 'instagram',
        'www.linkedin.com': 'linkedin'
      })[link.hostname] || (link.pathname.endsWith('.pdf') ? 'cv' : '');
      const location = link.matches('.plan-room') ? 'house' : link.closest('.site-footer') ? 'footer'
        : link.closest('.sidebar-nav') ? 'sidebar' : 'fab-nav';
      trackSectionEvent('navigation-click', destination, { location, destination });
    }
  });

  // Count each section once per page, even when a carousel repeatedly scrolls.
  function trackSectionViews() {
    if (isLocalhost() || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.intersectionRatio < .5) continue;
        observer.unobserve(entry.target);
        trackSectionEvent('section-view', entry.target.id);
      }
    }, { threshold: .5 });
    document.querySelectorAll('#work, #side-projects, #about, #reviews').forEach(el => observer.observe(el));
  }
  if (root.classList.contains('blurb-reveal-done')) trackSectionViews();
  else window.addEventListener('blurb-reveal-complete', trackSectionViews, { once: true });

  (function initHeroEmailHoverTracking() {
    var heroEmail = document.querySelector('.hero-email-button');
    if (!heroEmail) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    heroEmail.addEventListener('mouseenter', function() {
      trackEvent('hero-email-hover', { location: 'blurb' });
    }, { passive: true });
  })();

  /* ----- Hero intro and transition to the rest of the site ----- */
  const mqMobileIntro = window.matchMedia('(max-width: 768px)');
  const reduceMotionIntro = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function finishMobileIntro() {
    root.classList.add('mobile-intro-done');
    if (mqMobileIntro.matches) {
      // One targeted layout pass after the fade — not a synthetic resize, which
      // fans out into carousel relayout and phone-scroll updates.
      setTimeout(runPostIntroLayoutPass, 1250);
      return;
    }
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        dispatchPortfolioLayout({ pass: 'post-intro' });
      });
    });
    setTimeout(function() {
      dispatchPortfolioLayout({ pass: 'settle' });
    }, 2600);
  }

  function finishBlurbReveal() {
    if (root.classList.contains('blurb-reveal-done')) return;
    if (root.classList.contains('site-reveal-prep')) return;

    var isMobileIntro = mqMobileIntro.matches;

    // Mobile: mount content off-screen, settle layout, paint at opacity 0,
    // then start the fade on the next frame so layout + animation never share
    // a frame (the main source of jank on real devices vs desktop emulation).
    if (isMobileIntro && !reduceMotionIntro) {
      root.classList.add('site-reveal-prep');
      requestAnimationFrame(function() {
        requestAnimationFrame(function() {
          root.classList.add('blurb-reveal-done');
          window.dispatchEvent(new Event('blurb-reveal-complete'));
          root.classList.remove('site-reveal-prep');
          requestAnimationFrame(function() {
            root.classList.add('site-reveal-animate');
            setTimeout(finishMobileIntro, 1040);
          });
        });
      });
      return;
    }

    var prepDuration = reduceMotionIntro ? 0 : 520;
    if (prepDuration > 0) {
      root.classList.add('site-reveal-prep');
    }

    setTimeout(function() {
      root.classList.add('blurb-reveal-done', 'site-reveal-animate');
      root.classList.remove('site-reveal-prep');
      // Dispatch synchronously so listeners settle the carousel (position +
      // equalized card heights) in this same frame, before the browser paints
      // the first frame of the content-reveal fade. That way the fade plays
      // over already-settled content instead of revealing a layout that then
      // jumps into place mid-animation.
      window.dispatchEvent(new Event('blurb-reveal-complete'));

      var chromeDelay = reduceMotionIntro ? 0 : 220;
      setTimeout(finishMobileIntro, chromeDelay);
    }, prepDuration);
  }

  // Width and three alternate outlines, in units of 1/100 cap height.
  // Each column is a mixed setting. Curves overshoot the caps slightly.
  const nameGlyphs = {
    A: [93,
      'M0 100 37 0H55L93 100H75L66 77H25L17 100ZM30 62H61L46 17Z',
      'M0 100V89H8V71H14V54H20V36H26V18H32V0H61V18H67V36H73V54H79V71H85V89H93V100H55V89H66V77H60V71H33V77H27V89H38V100ZM29 54H64V48H58V36H52V18H41V36H35V48H29Z',
      'M7 17Q24 -2 49 -2C74 -2 83 11 83 34V81L93 94V100H66L64 85Q52 102 30 102C12 102 0 91 0 75 0 52 23 40 64 36V26Q64 7 39 8L20 31ZM64 46C37 49 20 56 20 71 20 82 27 87 38 87Q53 87 64 73Z'],
    L: [80,
      'M4 0H44V15H32V86H62V80H68V70H80V88H74V100H0V86H14V15H4Z',
      'M0 0H44L29 10V90H53L80 62 76 100H0L10 91V9Z',
      'M0 7 18 0V82H63V72H78V88H67V100H12V88H0Z'],
    E: [78,
      'M78 49 17 58C18 77 29 87 47 87Q63 87 77 72C73 92 58 102 38 102 14 102 0 84 0 56 0 23 19 -2 46 -2 68 -2 79 17 78 49ZM17 48 61 41Q61 17 46 9C31 9 19 26 17 48Z',
      'M3 0H77V15H20V41H69V56H20V85H78V100H3Z',
      'M7 0H78V21H64V14H21V21H15V42H64V57H15V79H21V86H64V79H78V100H7V93H0V7H7Z'],
    X: [86,
      'M0 0H21V7H28V21H35V35H51V21H58V7H65V0H86V14H72V28H65V42H58V58H65V72H72V86H86V100H65V93H58V79H51V65H35V79H28V93H21V100H0V86H14V72H21V58H28V42H21V28H14V14H0Z',
      'M0 8Q7 -2 16 -2C31 -2 39 14 47 36L63 11Q70 -1 78 -1Q86 -1 86 7T78 16L70 15 51 46C58 66 65 85 75 85L86 80Q79 102 63 102C51 102 45 85 38 62L20 91Q13 102 7 102Q0 102 0 94T8 85L15 86 34 53C26 28 20 14 12 14L0 19Z',
      'M0 0H21L43 35 66 0H85L53 48 86 100H65L42 63 18 100H0L32 50Z'],
    N: [84,
      'M1 100V0H19L66 71V0H83V100H66L18 29V100Z',
      'M0 100V0H21V7H28V21H35V28H42V35H49V49H56V56H63V63H70V0H84V100H63V93H56V79H49V72H42V65H35V51H28V44H21V37H14V100Z',
      'M1 6 19 -1V18Q32 -2 54 -2C74 -2 83 12 83 34V100H65V36Q65 14 48 14C35 14 25 23 19 34V100H1Z'],
    G: [94,
      'M94 14 78 30 62 8C37 7 19 27 19 52 19 73 31 86 54 86Q67 86 75 81V59H53L57 46H93V85Q73 102 46 102C19 102 0 85 0 59 0 24 26 -2 60 -2Q80 -2 94 14Z',
      'M89 0V63Q89 102 45 102Q19 102 6 86L18 75Q29 87 45 87Q71 87 71 64V58Q61 69 42 69C20 69 3 55 3 34S20 -2 42 -2Q61 -2 71 10V0ZM21 34C21 47 32 55 46 55S71 47 71 34 60 13 46 13 21 21 21 34Z',
      'M21 0H73V7H87V14H94V29H79V21H72V14H29V21H22V28H15V72H22V79H29V86H72V79H79V59H51V45H94V86H87V93H73V100H21V93H7V86H0V14H7V7H21Z'],
    U: [82,
      'M0 0H17V72H24V79H31V86H51V79H58V72H65V0H82V79H75V86H68V93H61V100H21V93H14V86H7V79H0Z',
      'M0 7 18 0V65Q18 87 36 87C47 87 58 79 63 66V7L81 0V100H63V83Q52 102 29 102C10 102 0 90 0 68Z',
      'M0 0H17V60Q17 86 41 86T65 60V0H82V61Q82 102 41 102T0 61Z'],
    Y: [83,
      'M0 6 18 -1 43 59 65 0H83L49 82C42 99 27 105 5 100L7 85Q31 90 35 77Z',
      'M0 0H17V14H24V28H31V42H52V28H59V14H66V0H83V21H76V35H69V49H62V56H51V86H62V100H21V86H32V56H21V49H14V35H7V21H0Z',
      'M0 0H20L42 42 64 0H83L50 59V100H33V59Z']
  };

  function initNameCycles(words) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const svgNS = 'http://www.w3.org/2000/svg';
    const seen = new Set();
    const hold = 250;
    const metrics = document.createElement('canvas').getContext('2d');
    words.forEach((word, side) => {
      const original = word.querySelector('.name-text');
      const text = original.textContent.toUpperCase();
      const layer = document.createElement('span');
      layer.className = 'name-alternates';
      layer.setAttribute('aria-hidden', 'true');

      // Use the same cap grid on every screen, including the curved overshoots.
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.style.position = 'absolute';
      const clip = document.createElementNS(svgNS, 'clipPath');
      clip.id = 'name-shapes-' + side;
      clip.setAttribute('clipPathUnits', 'objectBoundingBox');
      svg.appendChild(clip);
      word.appendChild(svg);

      const gap = 5;
      const width = Array.from(text).reduce((w, c) => w + nameGlyphs[c][0] + gap, -gap);
      let x = 0;
      const letters = Array.from(text, (char, i) => {
        const [advance, ...forms] = nameGlyphs[char];
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('clip-rule', 'evenodd');
        path.setAttribute('transform', 'scale(' + 1 / width + ' ' + 1 / 104 + ') translate(' + x + ' 2)');
        clip.appendChild(path);
        x += advance + gap;
        const start = seen.has(char) ? 1 : 0;
        seen.add(char);
        return { path, forms, start, delay: (side ? text.length - 1 - i : i) * 24 };
      });
      layer.style.clipPath = 'url(#' + clip.id + ')';
      word.appendChild(layer);

      let frame, started;
      function stop() {
        cancelAnimationFrame(frame);
        word.classList.remove('is-cycling');
      }
      function tick() {
        if (reduced.matches || document.hidden) return stop();
        const elapsed = performance.now() - started;
        for (const letter of letters) {
          const beat = Math.max(0, Math.floor((elapsed - letter.delay) / hold));
          if (beat === letter.beat) continue;
          letter.beat = beat;
          letter.path.setAttribute('d', letter.forms[(letter.start + beat) % letter.forms.length]);
        }
        frame = requestAnimationFrame(tick);
      }
      function play() {
        if (word.classList.contains('is-cycling') || reduced.matches || document.hidden) return;
        // Match the ink edges, excluding the font's side bearings.
        const style = getComputedStyle(original);
        if (metrics) {
          metrics.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
          const ink = metrics.measureText(original.textContent);
          const tracking = parseFloat(style.letterSpacing) || 0;
          // Give the heavier, square outer strokes at least one tracking
          // interval of breathing room when the serif overhangs the box.
          const inset = Math.abs(tracking);
          const left = Math.max(inset, -ink.actualBoundingBoxLeft);
          const right = Math.max(inset, ink.width - ink.actualBoundingBoxRight + tracking);
          layer.style.insetInline = left + 'px ' + right + 'px';
        }
        // Normalized glyphs span -2 to 102. Align y=100 with the text baseline.
        const perch = word.querySelector('.perch').getBoundingClientRect();
        layer.style.top = (perch.top - word.getBoundingClientRect().top - .02 * perch.height) + 'px';
        started = performance.now();
        word.classList.add('is-cycling');
        tick();
      }
      word.addEventListener('pointerenter', event => {
        if (event.pointerType === 'touch') return;
        play();
      });
      word.addEventListener('pointerleave', stop);
      word.addEventListener('pointercancel', stop);
      if (matchMedia('(hover: hover)').matches && word.matches(':hover')) play();
    });
  }

  // The name opens horizontally on desktop and vertically on mobile.
  function playHeroIntro() {
    const name = document.querySelector('.hero-name');
    const copy = document.querySelector('.main-blurb');
    if (!name || !copy || reduceMotionIntro || !name.animate) {
      root.classList.remove('hero-pending');
      finishBlurbReveal();
      return;
    }

    const words = Array.from(name.children);
    const joined = words.map(word => word.getBoundingClientRect());
    root.classList.remove('hero-pending');
    const split = words.map(word => word.getBoundingClientRect());
    const animations = words.map((word, index) => {
      const dx = joined[index].left - split[index].left;
      const dy = joined[index].top - split[index].top;
      return word.animate([
        { transform: 'translate(' + dx + 'px, ' + dy + 'px)' },
        { transform: 'translate(0, 0)' }
      ], {
        delay: 650, duration: 1050, easing: 'cubic-bezier(.76, 0, .16, 1)', fill: 'backwards'
      });
    });

    // Enable hover after the split without cycling on page load.
    Promise.allSettled(animations.map(a => a.finished)).then(() => initNameCycles(words));
    name.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 450, easing: 'ease-out'
    });
    const header = document.querySelector('.site-header:not([hidden])');
    if (header) {
      header.animate([
        { opacity: 0, visibility: 'hidden' },
        { opacity: 1, visibility: 'visible' }
      ], { delay: 1750, duration: 500, easing: 'ease-out', fill: 'backwards' });
    }

    copy.inert = true;
    Array.from(copy.children).forEach((line, index) => {
      animations.push(line.animate([
        { opacity: 0, transform: 'translateY(12px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], {
        delay: 1280 + index * 110, duration: 540,
        easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards'
      }));
    });

    Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      copy.inert = false;
      finishBlurbReveal();
    });
  }

  // Use the actual name widths for the split without blocking on a slow font.
  if (!reduceMotionIntro && document.fonts && document.fonts.load) {
    Promise.race([
      document.fonts.load('400 1em Sfizia', 'Alex Nguyen').catch(() => {}),
      new Promise(resolve => setTimeout(resolve, 400))
    ]).then(() => requestAnimationFrame(playHeroIntro));
  } else {
    requestAnimationFrame(playHeroIntro);
  }

  (function initAboutSummary() {
    const control = document.querySelector('.about-toggle');
    if (!control) return;
    const full = document.getElementById('aboutFull');
    const summary = document.getElementById('aboutSummary');
    const content = full.parentElement;
    const heading = document.getElementById('about');
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const easing = 'cubic-bezier(.22, 1, .36, 1)';
    const progress = content.querySelector('.about-processing');
    let animations = [];
    let timer;
    control.hidden = false;

    function show(expand, animate) {
      const next = expand ? full : summary;
      const previous = expand ? summary : full;
      const height = content.getBoundingClientRect().height;
      const wasProcessing = !progress.hidden;
      progress.hidden = true;
      content.classList.remove('is-summarising');
      previous.hidden = true;
      next.hidden = false;
      if (!animate) return;
      const target = content.getBoundingClientRect().height;
      animations.push(content.animate([{ height: height + 'px' }, { height: target + 'px' }],
        { duration: 480, easing }));
      next.querySelectorAll('p, li').forEach((line, index) => {
        animations.push(line.animate([
          { opacity: 0, filter: wasProcessing ? 'blur(5px)' : 'none', transform: 'translateY(8px)' },
          { opacity: 1, filter: 'blur(0px)', transform: 'none' }
        ], { duration: 340, delay: index * 48, easing, fill: 'backwards' }));
      });
    }

    control.addEventListener('change', event => {
      const expand = event.target.value === 'full';
      const animate = motion.matches && content.animate;
      clearTimeout(timer);
      animations.forEach(animation => animation.cancel());
      animations = [];
      if (heading.getBoundingClientRect().top < 0) {
        heading.scrollIntoView({ behavior: animate ? 'smooth' : 'instant', block: 'start' });
      }
      trackEvent('about-toggle', { view: event.target.value });
      if (expand || !animate) {
        show(expand, animate);
        return;
      }
      progress.hidden = false;
      content.classList.add('is-summarising');
      timer = setTimeout(() => show(false, true), 1450);
    });
  })();

  function createPagination(heading, slides, prefix, getLabel, onSelect) {
    const pagination = document.createElement('div');
    pagination.className = 'project-pagination';
    pagination.setAttribute('role', 'group');
    pagination.setAttribute('aria-labelledby', heading.id);
    heading.after(pagination);
    return slides.map((slide, index) => {
      slide.id = prefix + (index + 1);
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-controls', slide.id);
      const label = getLabel(slide).replace(/:(?=\S)/g, ': ');
      const position = (index + 1) + ' of ' + slides.length;
      slide.setAttribute('role', 'group');
      slide.setAttribute('aria-roledescription', 'slide');
      slide.setAttribute('aria-label', position);
      button.setAttribute('aria-label', 'Show ' + label + ', ' + position);
      button.setAttribute('aria-current', String(index === 0));
      button.appendChild(document.createElement('span'));
      button.addEventListener('click', () => onSelect(index));
      pagination.appendChild(button);
      return button;
    });
  }

  function initReviewPressure(track) {
    const enabled = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let active;

    function release() {
      if (!active) return;
      active.classList.remove('is-weighted');
      for (const property of ['--pointer-x', '--pointer-y', '--press']) {
        active.style.removeProperty(property);
      }
      active = null;
    }

    track.addEventListener('pointermove', event => {
      const card = event.target.closest('.review-card');
      if (card !== active) release();
      if (!enabled.matches || !card || card.classList.contains('is-expanded') || event.pointerType !== 'mouse' || event.buttons) return;
      // Measure the outer card, keeping the pressure transform on its inner surface.
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const relative = (coord, span) => Math.max(-1, Math.min(1, 2 * coord / span - 1));
      const x = relative(event.clientX - rect.left, rect.width);
      const y = relative(event.clientY - rect.top, rect.height);
      active = card;
      card.classList.add('is-weighted');
      card.style.setProperty('--pointer-x', (-y * 5).toFixed(2) + 'deg');
      card.style.setProperty('--pointer-y', (x * 5).toFixed(2) + 'deg');
      card.style.setProperty('--press', (4 - 2 * Math.max(Math.abs(x), Math.abs(y))) + 'px');
    }, { passive: true });
    for (const type of ['pointerleave', 'pointerdown', 'pointercancel', 'scroll']) {
      track.addEventListener(type, release, { passive: true });
    }
    window.addEventListener('blur', release);
    enabled.addEventListener('change', release);
    return release;
  }

  function initReviewFan(section, track, cards, dialog) {
    const surfaces = cards.map(card => card.querySelector('.review-surface'));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const count = cards.length;
    const spacing = .94;
    const wrap = n => ((n % count) + count) % count;
    const offset = (i, from) => wrap(i - from + count / 2) - count / 2;
    let position = 0, target = 0, frame = 0, drag, dragged = false;
    let first, radius, step, clearance;

    const indicators = createPagination(
      section.querySelector('h2'), cards, 'reviews-card-',
      card => 'recommendation from ' + card.querySelector('.review-byline > span').firstChild.textContent.trim(),
      i => go(target + offset(i, target))
    );
    const resetPressure = initReviewPressure(track);
    const sheet = document.getElementById('assetLightbox');
    let visible = false;
    let hovering = false;
    let progress;
    let firstAdvance = true;

    function resetProgress() {
      if (!progress) return;
      progress.onfinish = null;
      progress.cancel();
      progress = null;
    }

    // Use the active line as the clock so hover preserves the remaining time.
    function schedule() {
      if (reduced.matches || count < 2) {
        resetProgress();
        return;
      }
      if (!visible || hovering || drag || dialog.open || document.hidden ||
          (sheet && !sheet.hidden) || section.matches(':has(:focus-visible)')) {
        if (progress && progress.playState === 'running') progress.pause();
        return;
      }
      if (!progress) {
        progress = indicators[wrap(target)].firstElementChild.animate(
          [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
          { duration: firstAdvance ? 3500 : 6500, fill: 'forwards' }
        );
        firstAdvance = false;
        progress.onfinish = () => go(target + 1);
      } else if (progress.playState === 'paused') {
        progress.play();
      }
    }

    new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= .15;
      schedule();
    }, { threshold: .15 }).observe(track);
    if (sheet) new MutationObserver(schedule).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(schedule).observe(dialog, { attributes: true, attributeFilter: ['open'] });
    document.addEventListener('visibilitychange', schedule);
    reduced.addEventListener('change', schedule);
    function updateHover(event) {
      if (event.pointerType !== 'mouse') return;
      hovering = event.type === 'pointerenter';
      schedule();
    }
    for (const card of cards) {
      card.addEventListener('pointerenter', updateHover);
      card.addEventListener('pointerleave', updateHover);
    }
    section.addEventListener('focusin', schedule);
    section.addEventListener('focusout', () => requestAnimationFrame(schedule));
    track.classList.add('is-fan');

    function paint() {
      cards.forEach((card, i) => {
        const distance = offset(i, position);
        const n = Math.abs(distance);
        const angle = distance * step;
        // Let the two centre cards clear each other as they swap stacking order.
        const spread = n < 1 ? Math.sign(distance) * clearance * Math.sin(n * Math.PI) ** 2 : 0;
        const x = radius * Math.sin(angle) + spread;
        const y = radius * (1 - Math.cos(angle));
        card.style.transform = `translate(${x}px, ${y}px) rotate(${angle}rad)`;
        card.style.zIndex = String(Math.round((count - n) * 100));
        card.style.opacity = String(Math.min(1, (count / 2 - n) * 2));
      });
    }

    function resize() {
      const width = cards[0].offsetWidth;
      if (!width) return;
      const height = cards[0].offsetHeight;
      const edge = track.clientWidth / 2;
      first = width * spacing;
      // Limit the extra overlap at the lower corners on tall phone cards.
      const maxStep = Math.min(11 * Math.PI / 180, .14 * width / height);
      // The lower edges are tangent to a circle. Reserve its drop at the
      // viewport edge, plus room for the shadow and pointer tilt.
      const innerRadius = Math.max(first / Math.sin(maxStep) - height / 2, edge * 2.4);
      radius = innerRadius + height / 2;
      step = Math.asin(first / radius);
      const drop = innerRadius - Math.sqrt(innerRadius ** 2 - edge ** 2);
      track.style.setProperty('--fan-drop', Math.ceil(drop) + 'px');

      const half = step / 2;
      clearance = (width * Math.cos(half) + height * Math.sin(half)) / 2
        - radius * Math.sin(half);
      paint();
    }

    function select(index) {
      const selected = wrap(index);
      const refocus = track.contains(document.activeElement);
      cards.forEach((card, i) => {
        card.classList.toggle('is-current', i === selected);
        surfaces[i].inert = i !== selected;
        indicators[i].setAttribute('aria-current', String(i === selected));
      });
      if (refocus) cards[selected].querySelector('.review-open').focus({preventScroll:true});
    }

    function go(index) {
      cancelAnimationFrame(frame);
      resetPressure();
      resetProgress();
      target = index;
      select(index);
      const from = position;
      const start = performance.now();
      const duration = 440 + Math.min(3, Math.abs(target - from)) * 70;
      function animate(time) {
        const t = reduced.matches ? 1 : Math.min(1, Math.max(0, (time - start) / duration));
        position = target + (from - target) * Math.pow(1 - t, 4);
        paint();
        frame = t < 1 ? requestAnimationFrame(animate) : 0;
      }
      animate(start);
      schedule();
    }

    section.querySelectorAll('.review-step').forEach(button => {
      button.addEventListener('click', () => {
        go(target + Number(button.dataset.step));
        cards[wrap(target)].querySelector('.review-open').focus({preventScroll:true});
      });
    });
    select(0);
    resize();
    new ResizeObserver(resize).observe(track);
    section.addEventListener('keydown', event => {
      if (dialog.open || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      go(target + (event.key === 'ArrowRight' ? 1 : -1));
      if (event.target.closest('.project-pagination')) indicators[wrap(target)].focus({ preventScroll: true });
    });

    track.addEventListener('pointerdown', event => {
      if (dialog.open || drag || event.button !== 0 || !event.isPrimary) return;
      dragged = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
      schedule();
    });
    track.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      if (!dragged) {
        const threshold = event.pointerType === 'touch' ? 10 : 6;
        if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(event.clientY - drag.y)) return;
        cancelAnimationFrame(frame);
        track.setPointerCapture(drag.id);
        track.classList.add('is-dragging');
        drag.from = position;
        dragged = true;
      }
      position = drag.from - dx / first;
      paint();
    });
    function release(event) {
      if (!drag || (event.pointerId != null && event.pointerId !== drag.id)) return;
      if (dragged) {
        const change = position - drag.from;
        const threshold = event.timeStamp - drag.time < 300 ? .08 : .25;
        let to = Math.round(position);
        if (event.type === 'pointerup' && Math.abs(change) > threshold && to === Math.round(drag.from)) {
          to += Math.sign(change);
        }
        track.classList.remove('is-dragging');
        go(to);
      }
      drag = null;
      schedule();
    }
    // Touch starts with implicit capture on the tapped child. Transferring
    // capture to the fan fires a bubbling loss event from that child.
    track.addEventListener('lostpointercapture', event => {
      if (event.target === track) release(event);
    });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);

    // A horizontal trackpad swipe advances once, without taking over page scroll.
    let lastWheel = -Infinity;
    track.addEventListener('wheel', event => {
      if (dialog.open || drag || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      if (event.timeStamp - lastWheel > 150) go(target + Math.sign(event.deltaX));
      lastWheel = event.timeStamp;
    }, { passive: false });

    track.addEventListener('click', event => {
      if (dialog.open) return;
      const card = event.target.closest('.review-card');
      const i = cards.indexOf(card);
      if (dragged && event.detail) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else if (i !== -1 && i !== wrap(target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        go(target + offset(i, target));
      } else if (frame && i !== -1) {
        cancelAnimationFrame(frame);
        position = target;
        frame = 0;
        paint();
      }
    }, true);
  }

  function initReviews() {
    const section = document.querySelector('.reviews');
    if (!section) return;

    const track = section.querySelector('.review-track');
    const cards = Array.from(track.children);
    const dialog = section.querySelector('dialog');
    initReviewFan(section, track, cards, dialog);
    const backgrounds = new IntersectionObserver(entries => {
      for (const entry of entries) {
        entry.target.classList.toggle('review-in-view', entry.isIntersecting);
      }
    }, { rootMargin: '220px 0px' });
    cards.forEach(card => backgrounds.observe(card));

    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const close = dialog.querySelector('.review-close');
    let expanded = null;
    let closing = false;

    // Animate between the card's live position and the centered reading layout.
    // Re-measure on dismissal in case the window changed size while reading.
    function morph(reverse) {
      const { card, quote } = expanded;
      const original = card.querySelector(':scope > .review-surface');
      const from = original.getBoundingClientRect();
      const to = dialog.getBoundingClientRect();
      if (!motion.matches || !from.width || !to.width) return;
      const x = from.left + from.width / 2 - to.left - to.width / 2;
      const y = from.top + from.height / 2 - to.top - to.height / 2;
      const small = 'translate(' + x + 'px,' + y + 'px) scale(' +
        from.width / to.width + ',' + from.height / to.height + ')';
      const timing = {
        duration: reverse ? 320 : 460,
        easing: 'cubic-bezier(.22,.8,.22,1)',
        direction: reverse ? 'reverse' : 'normal'
      };
      const animation = dialog.animate([{ transform: small }, { transform: 'none' }], timing);
      const reveal = [{ opacity: 0 }, { opacity: 0, offset: 0.28 }, { opacity: 1 }];
      expanded.effects = [animation, quote.animate(reveal, timing), close.animate(reveal, timing)];
      return animation;
    }

    function openReview(card) {
      if (expanded) return;
      const original = card.querySelector('.review-surface');
      const surface = original.cloneNode(true);
      const button = surface.querySelector('.review-open');
      const byline = button.querySelector('.review-byline');
      byline.id = 'review-author';
      const excerpt = button.querySelector('.review-quote');
      excerpt.querySelectorAll('[data-original]').forEach(word => { word.textContent = word.dataset.original; });
      const quote = document.createElement('blockquote');
      quote.className = 'review-quote';
      quote.textContent = excerpt.textContent;
      quote.tabIndex = 0;
      button.replaceWith(byline, quote);

      // The modal inherits this exact card's colour, grain and animation timing.
      // Keep the original in flow so neither the track nor its scroll position moves.
      expanded = { card, surface, quote };
      card.appendChild(dialog);
      dialog.appendChild(surface);
      dialog.setAttribute('aria-labelledby', byline.id);
      card.classList.add('is-expanded');
      dialog.showModal();
      trackSectionEvent('review-open', 'reviews', { id: card.id });
      const layers = original.getAnimations({ subtree: true });
      for (const layer of surface.getAnimations({ subtree: true })) {
        const source = layers.find(item => item.animationName && item.animationName === layer.animationName);
        if (source) layer.currentTime = source.currentTime;
      }
      morph(false);
    }

    function closeReview() {
      if (!expanded || closing) return;
      closing = true;
      dialog.classList.add('is-closing');
      const finish = () => {
        const { card, surface } = expanded;
        dialog.close();
        dialog.classList.remove('is-closing');
        card.classList.remove('is-expanded');
        dialog.removeAttribute('aria-labelledby');
        surface.remove();
        section.appendChild(dialog);
        expanded = null;
        closing = false;
      };
      let animation = expanded.effects?.[0];
      if (animation?.playState === 'running') {
        expanded.effects.forEach(effect => effect.reverse());
      } else {
        animation = morph(true);
      }
      if (animation) animation.finished.then(finish, finish);
      else finish();
    }

    track.addEventListener('click', event => {
      if (expanded || event.target.closest('.review-more')) return;
      const card = event.target.closest('.review-card');
      if (card) openReview(card);
    });
    close.addEventListener('click', closeReview);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      closeReview();
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) closeReview();
    });
  }

  // Keep the flight paths clear of the intro when the name stacks on mobile.
  function initHeroFlights() {
    const sky = document.querySelector('.hero-wildlife');
    if (!sky || !sky.animate || !window.IntersectionObserver) return;
    const bird = sky.querySelector('.sky-bird');
    const bee = sky.querySelector('.sky-bee');
    const name = document.querySelector('.hero-name');
    const copy = document.querySelector('.main-blurb');
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let inView = false;
    let next = bird;
    let timer;
    let flight;
    const joints = [];

    // One articulated swallow for the entire visit. Measure time from contact
    // so both the incoming and outgoing strokes meet the same resting pose.
    function animateSwallow(duration, departing) {
      const beats = Math.round(duration / 225);
      const samples = beats * 12;
      const ease = value => {
        const t = Math.min(1, value);
        return t * t * (3 - 2 * t);
      };
      function joint(selector, pose) {
        const frames = Array.from({ length: samples + 1 }, (_, i) => {
          const u = departing ? i / samples : 1 - i / samples;
          return { transform: pose(u * duration, u * beats * 2 * Math.PI) };
        });
        joints.push(bird.querySelector(selector).animate(frames, { duration }));
      }

      // Raise the chest and lower the tail as the feet extend toward the serif.
      joint('.swallow-body', ms => 'rotate(' + 29 * ease(ms / 430) + 'deg)');
      joint('.swallow-head', ms => 'rotate(' + -26 * ease(ms / 430) + 'deg)');
      joint('.swallow-feet', ms => {
        const tuck = ease(ms / 310);
        // Sweep the legs back just enough to keep both feet below the belly.
        return 'rotate(' + 27 * tuck + 'deg) scaleY(' + (1 - 0.24 * tuck) + ')';
      });
      function stroke(ms, phase, lag) {
        const spread = ease(ms / 110);
        const beat = Math.sin(phase + lag);
        const angle = spread * (5 + 46 * beat);
        const reach = 1 - spread * (0.24 - 0.22 * beat * beat);
        return 'rotate(' + angle + 'deg) scaleX(' + reach + ')';
      }
      joint('.swallow-wing', (ms, phase) => stroke(ms, phase, 0));
      joint('.swallow-far-wing', (ms, phase) => stroke(ms, phase, 0.45));
    }

    function stop() {
      clearTimeout(timer);
      if (flight) flight.cancel();
      joints.splice(0).forEach(animation => animation.cancel());
      flight = null;
      bird.classList.remove('is-flying', 'is-perched');
      bee.classList.remove('is-flying', 'is-perched');
    }

    function sync() {
      stop();
      if (inView && !document.hidden && motion.matches && root.dataset.theme === 'light') {
        timer = setTimeout(fly, 1600);
      }
    }

    function fly() {
      const visitor = next;
      const buzzing = visitor === bee;
      const bounds = sky.getBoundingClientRect();
      const text = copy.getBoundingClientRect();
      const first = name.firstElementChild;
      const last = name.lastElementChild;
      const stacked = first.getBoundingClientRect().bottom <= last.getBoundingClientRect().top;
      const perch = (buzzing ? first : last).querySelector('.perch').getBoundingClientRect();
      const x = perch.left - bounds.left;
      const y = perch.top - bounds.top;

      // On mobile the swallow crosses below the copy and the bee above Alex.
      const ceiling = stacked && !buzzing ? text.bottom - bounds.top : 0;
      const floor = stacked ? y : Math.min(y, text.top - bounds.top);
      const clearance = buzzing ? 23 : 36;
      const lane = Math.min(y - 6, ceiling + clearance + Math.max(0, floor - ceiling - clearance) * 0.47);
      const amplitude = Math.min(buzzing ? 16 : 28, Math.max(0, lane - ceiling - clearance) * 0.7);
      const phase = Math.random() * Math.PI * 2;
      const start = buzzing ? bounds.width + 48 : -48;
      const end = bounds.width - start;

      function leg(departing, done) {
        const distance = Math.abs((departing ? end : start) - x);
        const duration = Math.min(6500, (buzzing ? 1550 : 950) + distance * (buzzing ? 3.6 : 2.7));
        const frames = Array.from({ length: 81 }, (_, i) => {
          // u is zero at the perch for both legs. Ease the horizontal speed
          // to a stop there and lift away steeply before flying out of view.
          const t = i / 80;
          const u = departing ? t : 1 - t;
          // Slow down horizontally before settling onto the letter.
          const steep = !stacked && !departing;
          const travel = Math.pow(u, 1.55) * (steep ? u * (2 - u) : 1);
          const px = x + ((departing ? end : start) - x) * travel;
          const lift = Math.min(1, u * (departing ? 1.65 : steep ? 4.5 : 2.65));
          const blend = lift * lift * (3 - 2 * lift);
          const angle = phase + t * Math.PI * (buzzing ? 5 : 2);
          const wave = buzzing ? 0.7 * Math.sin(angle) + 0.3 * Math.sin(2.3 * angle) : Math.sin(angle);
          const py = y + (lane + amplitude * wave - y) * blend;
          const pitch = (departing ? -18 : buzzing ? 10 : 5) * Math.sin(lift * Math.PI);
          const tilt = (buzzing ? -1 : 1) * (pitch + 6 * Math.cos(angle) * blend);
          return { transform: 'translate(' + px + 'px,' + py + 'px) rotate(' + tilt + 'deg)' };
        });
        if (flight) flight.cancel();
        flight = visitor.animate(frames, { duration, fill: 'forwards' });
        if (!buzzing) animateSwallow(duration, departing);
        flight.onfinish = done;
      }

      visitor.classList.add('is-flying');
      leg(false, () => {
        visitor.classList.add('is-perched');
        timer = setTimeout(() => {
          visitor.classList.remove('is-perched');
          leg(true, () => {
            stop();
            next = buzzing ? bird : bee;
            timer = setTimeout(fly, buzzing ? 16000 + Math.random() * 6000 : 1200);
          });
        }, buzzing ? 1350 : 2100);
      });
    }

    new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.35;
      sync();
    }, { threshold: 0.35 }).observe(sky);
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', sync);
    if (motion.addEventListener) motion.addEventListener('change', sync);
    else motion.addListener(sync);
    if (window.ResizeObserver) new ResizeObserver(sync).observe(sky);
  }

  if (root.classList.contains('blurb-reveal-done')) initHeroFlights();
  else window.addEventListener('blurb-reveal-complete', initHeroFlights, { once: true });

  const logoFlip = document.getElementById('logoFlip');
  if (logoFlip) {
    const toggleFlip = () => logoFlip.classList.toggle('flipped');
    logoFlip.addEventListener('click', (e) => {
      e.preventDefault();
      toggleFlip();
    });
    logoFlip.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleFlip();
      }
    });
  }

  function initFooterGrass() {
    const canvas = document.querySelector('.footer-grass');
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let frame, lastPaint, width, height, undergrowth;
    const blades = [];
    let pointer = null;
    let lastX = null;
    let sweep = 0;

    function brush(event) {
      if (event.pointerType === 'touch' || motion.matches) return;
      pointer = { x: event.offsetX, y: canvas.clientHeight - event.offsetY };
    }

    function release() {
      pointer = null;
      lastX = null;
      sweep = 0;
    }

    canvas.addEventListener('pointerenter', brush);
    canvas.addEventListener('pointermove', brush, { passive: true });
    canvas.addEventListener('pointerleave', release);
    canvas.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);

    function grow() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      // Work upward from the soil, in CSS pixels.
      ctx.setTransform(scale, 0, 0, -scale, 0, canvas.height);
      const dark = root.dataset.theme === 'dark';
      const base = dark ? '#091622' : '#254e39';
      undergrowth = ctx.createLinearGradient(0, 0, 0, height * 0.42);
      undergrowth.addColorStop(0, base);
      undergrowth.addColorStop(1, base + '00');
      const tips = dark
        ? ['#314361', '#415579', '#456b79', '#5e8e95', '#347473', '#397779', '#63978a', '#9bc0ad']
        : ['#d6e2c4', '#becfa8', '#a3bc7e', '#c1ce87', '#88ad64', '#609453', '#96b956', '#c2cc66'];
      const colors = tips.map((tip, i) => {
        const gradient = ctx.createLinearGradient(0, 0, 0, height * (0.61 - 0.035 * i));
        gradient.addColorStop(0, base);
        gradient.addColorStop(1, tip);
        return gradient;
      });

      // Stable tufts across resizes and theme switches, with depth from back to front.
      blades.length = 0;
      for (let layer = 0; layer < 3; layer++) {
        let seed = 83 + layer;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        for (let x = -160; x < width + 160; x += 11 + random() * 15) {
          const ridge = 0.72 + 0.1 * Math.sin(x / 94 + layer) + 0.08 * Math.sin(x / 43);
          const size = height * ridge * (0.68 + random() * 0.35) * (1 - layer * 0.19);
          const lean = random() * 0.32 - 0.13;
          for (let i = 0; i < 7; i++) {
            const plume = i === 0 && layer === 1 && random() < 0.52;
            const length = plume ? Math.min(size * 1.32, height - 24) : size * (0.38 + random() * 0.62);
            blades.push({
              deflection: 0, velocity: 0,
              x: x + random() * 12, length, plume,
              spread: lean + (random() - 0.5) * (plume ? 0.26 : 0.96),
              width: plume ? 1.5 : (2.5 + random() * 4) * (1 + layer * 0.31),
              phase: random() * Math.PI * 2,
              color: colors[layer * 2 + Math.floor(random() * (layer === 2 ? 4 : 2))],
              seedColor: dark ? '#98afc7' : '#c3ac6d'
            });
          }
        }
      }
    }

    function paint(time) {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = undergrowth;
      ctx.fillRect(0, 0, width, height);
      if (pointer) {
        const dx = pointer.x - (lastX ?? pointer.x);
        sweep = sweep * 0.7 + Math.max(-1, Math.min(1, dx / 18)) * 0.3;
        lastX = pointer.x;
      }
      const radius = Math.min(110, height * 0.25);
      for (const b of blades) {
        // Nearby blades share a travelling gust. Only the tips flutter independently.
        const wind = 0.105 * Math.sin(time * 1.5 - b.x / 170)
          + 0.055 * Math.sin(time * 2.4 - b.x / 64) + 0.018 * Math.sin(time * 3 + b.phase);
        const natural = b.spread + wind;
        const curve = 0.22 * b.spread + 0.07 * wind;
        let target = 0;
        if (pointer) {
          // Sample the unpressed stem at pointer height to avoid feedback jitter.
          const tip = b.length * (1 - 0.55 * natural * natural);
          const t = Math.min(1, pointer.y / tip);
          const stemX = b.x + b.length * t * (2 * (1 - t) * curve + t * natural);
          const dx = (stemX - pointer.x) / radius;
          const dy = Math.max(0, pointer.y - tip) / radius;
          const influence = Math.max(0, 1 - dx * dx - dy * dy);
          target = influence * influence * (0.33 * Math.tanh(dx * 6) + 0.48 * sweep);
        }
        // A damped spring keeps roots planted while the tips rebound.
        b.velocity = (b.velocity + (target - b.deflection) * 0.2) * 0.63;
        b.deflection += b.velocity;
        const bend = Math.max(-0.95, Math.min(0.95, natural + b.deflection));
        const x = b.x + b.length * bend;
        const y = b.length * (1 - 0.55 * bend * bend);
        const cx = b.x + b.length * (curve + 0.32 * b.deflection);
        const cy = b.length * 0.62;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(b.x - b.width / 2, -2);
        ctx.quadraticCurveTo(cx - b.width * 0.43, cy, x, y);
        ctx.quadraticCurveTo(cx + b.width * 0.43, cy, b.x + b.width / 2, -2);
        ctx.fill();

        if (!b.plume) continue;
        // Alternate fine oat grains along the tangent of the curved stem.
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-Math.atan2(x - cx, y - cy));
        ctx.fillStyle = b.seedColor;
        ctx.beginPath();
        for (let j = 0; j < 13; j++) {
          const base = -j * 2.6;
          const side = (j % 2 ? 1 : -1) * (0.6 + Math.sin(j * 0.22));
          ctx.moveTo(0, base);
          ctx.quadraticCurveTo(side * 2.6, base + 3, side * 3.4, base + 12);
          ctx.quadraticCurveTo(side, base + 5, 0, base);
        }
        ctx.fill();
        ctx.restore();
      }
    }

    function tick(now) {
      if (now - lastPaint >= 1000 / 30 - 1) {
        paint(now / 1000);
        lastPaint = now;
      }
      frame = requestAnimationFrame(tick);
    }

    function sync() {
      cancelAnimationFrame(frame);
      release();
      if (!visible || document.hidden) return;
      grow();
      lastPaint = performance.now();
      paint(motion.matches ? 0 : lastPaint / 1000);
      if (!motion.matches) frame = requestAnimationFrame(tick);
    }

    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      root.classList.toggle('grass-in-view', visible);
      sync();
    }).observe(canvas);
    new ResizeObserver(sync).observe(canvas);
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
  }
  initFooterGrass();

  /* ----- Mobile nav drawer (burger) ----- */
  const navBurger = document.getElementById('navBurger');
  const navBackdrop = document.getElementById('navBackdrop');
  const sidebarNav = document.getElementById('sidebarNav');
  let navBackdropHideTimer = null;

  function bindNavDrawer(options) {
    var burger = options.burger;
    var backdrop = options.backdrop;
    var panel = options.panel;
    var openClass = options.openClass;
    var backdropTimer = options.backdropTimer || { id: null };
    var closeAbove = options.closeAbove || 1024;

    if (!burger || !panel) return;

    function setDrawerOpen(open) {
      if (open) {
        clearTimeout(backdropTimer.id);
        if (backdrop) {
          backdrop.hidden = false;
          backdrop.setAttribute('aria-hidden', 'false');
        }
        requestAnimationFrame(function() {
          requestAnimationFrame(function() {
            root.classList.add(openClass);
          });
        });
        burger.setAttribute('aria-expanded', 'true');
        burger.setAttribute('aria-label', 'Close menu');
      } else {
        root.classList.remove(openClass);
        burger.setAttribute('aria-expanded', 'false');
        burger.setAttribute('aria-label', 'Open menu');
        if (backdrop) {
          clearTimeout(backdropTimer.id);
          backdropTimer.id = setTimeout(function() {
            backdrop.hidden = true;
            backdrop.setAttribute('aria-hidden', 'true');
          }, 380);
        }
      }
    }

    burger.addEventListener('click', function() {
      setDrawerOpen(!root.classList.contains(openClass));
    });

    if (backdrop) {
      backdrop.addEventListener('click', function() {
        setDrawerOpen(false);
      });
    }

    panel.querySelectorAll('a').forEach(function(link) {
      link.addEventListener('click', function() {
        setDrawerOpen(false);
      });
    });

    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && root.classList.contains(openClass)) {
        setDrawerOpen(false);
      }
    });

    window.addEventListener('resize', function() {
      if (window.innerWidth > closeAbove) setDrawerOpen(false);
    });
  }

  if (navBurger && sidebarNav) {
    bindNavDrawer({
      burger: navBurger,
      backdrop: navBackdrop,
      panel: sidebarNav,
      openClass: 'nav-menu-open',
      backdropTimer: { id: navBackdropHideTimer },
      closeAbove: 768
    });
  }

  const brands = {
    square:    { bg: '#000000', card: '#111111', text: '#ffffff', sub: '#aaaaaa', muted: '#666666', border: 'rgba(255,255,255,0.1)', tag: 'rgba(255,255,255,0.08)', placeholder: '#1a1a1a', placeholderText: '#444444' },
    block:     { bg: '#000000', card: '#111111', text: '#ffffff', sub: '#aaaaaa', muted: '#666666', border: 'rgba(255,255,255,0.1)', tag: 'rgba(255,255,255,0.08)', placeholder: '#1a1a1a', placeholderText: '#444444' },
    cash:      { bg: '#00D54B', card: '#00b840', text: '#ffffff', sub: '#d4fce4', muted: '#a0e8b8', border: 'rgba(255,255,255,0.2)', tag: 'rgba(255,255,255,0.15)', placeholder: '#00c043', placeholderText: 'rgba(255,255,255,0.3)' },
    cashapp:   { bg: '#00D54B', card: '#00b840', text: '#ffffff', sub: '#d4fce4', muted: '#a0e8b8', border: 'rgba(255,255,255,0.2)', tag: 'rgba(255,255,255,0.15)', placeholder: '#00c043', placeholderText: 'rgba(255,255,255,0.3)' },
    meta:      { bg: '#0866FF', card: '#0055dd', text: '#ffffff', sub: '#b8d4ff', muted: '#80b0ff', border: 'rgba(255,255,255,0.2)', tag: 'rgba(255,255,255,0.15)', placeholder: '#0058cc', placeholderText: 'rgba(255,255,255,0.3)' },
    instagram: { bg: '#E1306C', gradient: 'linear-gradient(135deg, #833AB4, #E1306C, #F77737)', card: '#c42860', text: '#ffffff', sub: '#ffd6e4', muted: '#ffacc8', border: 'rgba(255,255,255,0.2)', tag: 'rgba(255,255,255,0.15)', placeholder: '#b82558', placeholderText: 'rgba(255,255,255,0.3)' },
    facebook:  { bg: '#1877F2', card: '#1266d4', text: '#ffffff', sub: '#b0d0ff', muted: '#78b0ff', border: 'rgba(255,255,255,0.2)', tag: 'rgba(255,255,255,0.15)', placeholder: '#1060c0', placeholderText: 'rgba(255,255,255,0.3)' },
    ogilvy:    { bg: '#E41C38', card: '#c8162f', text: '#ffffff', sub: '#ffccd4', muted: '#ff8898', border: 'rgba(255,255,255,0.2)', tag: 'rgba(255,255,255,0.15)', placeholder: '#b8152c', placeholderText: 'rgba(255,255,255,0.3)' },
    drover:    { bg: '#2F6BFF', card: '#2558dd', text: '#ffffff', sub: '#b8d0ff', muted: '#80a8ff', border: 'rgba(255,255,255,0.2)', tag: 'rgba(255,255,255,0.15)', placeholder: '#2250cc', placeholderText: 'rgba(255,255,255,0.3)' },
    skimlinks: { bg: '#6F2C91', card: '#5e2580', text: '#ffffff', sub: '#dbb8ef', muted: '#b880d8', border: 'rgba(255,255,255,0.2)', tag: 'rgba(255,255,255,0.15)', placeholder: '#552070', placeholderText: 'rgba(255,255,255,0.3)' },
  };

  let brandTimeout;

  function applyBrand(brand) {
    clearTimeout(brandTimeout);
    const b = brands[brand];
    if (!b) return;

    body.classList.add('brand-active');

    // Tint the night sky slightly without replacing the dark palette on hover.
    if (root.dataset.theme === 'dark') {
      root.style.setProperty('--bg-primary', 'color-mix(in srgb, ' + b.bg + ' 12%, var(--night-bg))');
      return;
    }

    body.style.backgroundImage = b.gradient || '';
    root.style.setProperty('--bg-primary', b.bg);
    root.style.setProperty('--bg-card', b.card);
    root.style.setProperty('--bg-card-hover', b.card);
    root.style.setProperty('--text-primary', b.text);
    root.style.setProperty('--text-secondary', b.sub);
    root.style.setProperty('--text-tertiary', b.muted);
    root.style.setProperty('--border-primary', b.border);
    root.style.setProperty('--bg-tag', b.tag);
    root.style.setProperty('--placeholder-bg', b.placeholder);
    root.style.setProperty('--placeholder-text', b.placeholderText);
    root.style.setProperty('--marquee-text', 'rgba(255, 255, 255, 0.35)');

    document.querySelectorAll('.marquee-logo').forEach(img => {
      img.style.filter = 'invert(1)';
      img.style.opacity = '0.6';
    });
    requestAnimationFrame(function() {
      if (typeof scheduleSiteHeaderToneRefresh === 'function') scheduleSiteHeaderToneRefresh();
    });
  }

  function clearBrandNow() {
    clearTimeout(brandTimeout);
    body.classList.remove('brand-active');
    body.style.backgroundImage = '';

    const overrides = ['--bg-primary','--bg-card','--bg-card-hover','--text-primary','--text-secondary','--text-tertiary','--border-primary','--bg-tag','--placeholder-bg','--placeholder-text','--marquee-text'];
    overrides.forEach(prop => root.style.removeProperty(prop));

    document.querySelectorAll('.marquee-logo').forEach(img => {
      img.style.filter = '';
      img.style.opacity = '';
    });
    if (typeof scheduleSiteHeaderToneRefresh === 'function') scheduleSiteHeaderToneRefresh();
  }

  function removeBrand() {
    brandTimeout = setTimeout(clearBrandNow, 80);
  }

  var touchBrandStart = { x: 0, y: 0, t: 0, brand: null };
  var touchDidMove = false;

  function bindBrandHover(item) {
    if (!item || item.dataset.brandHoverBound === 'true') return;
    if (item.closest('.experience')) return;

    item.dataset.brandHoverBound = 'true';
    item.addEventListener('mouseenter', () => applyBrand(item.dataset.brand));
    item.addEventListener('mouseleave', removeBrand);
    item.addEventListener('touchstart', (e) => {
      if (item.classList.contains('marquee-item')) e.preventDefault();
      touchBrandStart.x = e.touches[0].clientX;
      touchBrandStart.y = e.touches[0].clientY;
      touchBrandStart.t = Date.now();
      touchBrandStart.brand = item.dataset.brand;
      touchDidMove = false;
    }, { passive: false });
    item.addEventListener('touchmove', () => { touchDidMove = true; }, { passive: true });
    item.addEventListener('touchend', (e) => {
      if (touchDidMove || !touchBrandStart.brand) return;
      var dt = Date.now() - touchBrandStart.t;
      var dx = e.changedTouches[0].clientX - touchBrandStart.x;
      var dy = e.changedTouches[0].clientY - touchBrandStart.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dt < 400 && dist < 20) {
        applyBrand(touchBrandStart.brand);
        setTimeout(removeBrand, 2000);
      }
      touchBrandStart.brand = null;
    }, { passive: true });
  }

  function bindBrandHovers(scope) {
    (scope || document).querySelectorAll('[data-brand]').forEach(function(item) {
      if (item.closest('.carousel-slide--clone')) return;
      if (item.closest('#workCarousel')) return;
      bindBrandHover(item);
    });
  }

  const canHoverFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function getCarouselCardFromPoint(carouselEl, x, y) {
    if (!carouselEl || x == null || y == null) return null;
    var elements = document.elementsFromPoint(x, y);
    // Overlapping cards are returned front to back, in their painted order.
    for (var i = 0; i < elements.length; i++) {
      var card = elements[i].closest('.carousel-slide .bento-card, .carousel-slide .side-project-card');
      if (card && carouselEl.contains(card)) return card;
    }
    return null;
  }

  // Scrolling can move a card under a stationary pointer. Re-arm hover on
  // the first real mouse movement, before the viewport receives that event.
  pointerHoverIntent = (function() {
    let ready = false;
    let lastX, lastY;
    const resets = [];

    function suppress() {
      if (!ready) return;
      ready = false;
      resets.forEach(reset => reset());
    }

    if (canHoverFinePointer) {
      document.addEventListener('mousemove', event => {
        if (event.clientX === lastX && event.clientY === lastY) return;
        lastX = event.clientX;
        lastY = event.clientY;
        if (!event.buttons) ready = true;
      }, { capture: true, passive: true });
      window.addEventListener('scroll', suppress, { passive: true });
      window.addEventListener('wheel', suppress, { passive: true, capture: true });
      window.addEventListener('blur', suppress);
    }

    return { allow: () => ready, suppress, onReset: reset => resets.push(reset) };
  })();

  function initCarouselPointerHover(carouselEl, vpEl) {
    if (!canHoverFinePointer || !carouselEl || !vpEl) return;
    const isWork = carouselEl.id === 'workCarousel';
    let activeCard = null;

    function setActiveCard(card) {
      if (card === activeCard) return;
      if (activeCard) {
        activeCard.classList.remove('is-card-hovered');
        activeCard.closest('.carousel-slide').classList.remove('is-slide-hovered');
      }
      activeCard = card;
      if (card) {
        card.classList.add('is-card-hovered');
        card.closest('.carousel-slide').classList.add('is-slide-hovered');
        trackCarouselCardHover(card);
      }
      if (isWork) {
        if (card && card.dataset.brand) applyBrand(card.dataset.brand);
        else clearBrandNow();
      }
    }

    function clearHover() { setActiveCard(null); }

    // Use the painted target so hover follows the visible card.
    vpEl.addEventListener('mousemove', event => {
      if (event.buttons || vpEl.classList.contains('is-dragging') || !pointerHoverIntent.allow()) {
        clearHover();
        return;
      }
      setActiveCard(event.target.closest('.carousel-slide .bento-card'));
    }, { passive: true });
    vpEl.addEventListener('mouseleave', clearHover);
    vpEl.addEventListener('scroll', pointerHoverIntent.suppress, { passive: true });
    pointerHoverIntent.onReset(clearHover);
  }

  bindBrandHovers();

  /* ----- Intro peek: Selected Work cards visible at bottom of first viewport ----- */
  var lockedWorkPeekLayout = null;

  /* Keep the blurb a consistent distance below the header on every screen.
     The CSS --site-header-clearance is only an estimate; on some viewports the
     real header is taller, leaving the blurb cramped against it. Measure the
     actual header and drive the clearance (plus breathing room) from it. */
  var headerClearanceEl = document.querySelector('.site-header:not([hidden])');
  function syncHeaderClearance() {
    if (!headerClearanceEl) return;
    if (!window.matchMedia('(max-width: 1024px)').matches) {
      root.style.removeProperty('--site-header-clearance');
      return;
    }
    var h = headerClearanceEl.getBoundingClientRect().height;
    if (!h) return;
    var gap = Math.round(window.innerHeight * 0.03);
    gap = Math.min(Math.max(gap, 18), 34);
    root.style.setProperty('--site-header-clearance', Math.round(h + gap) + 'px');
  }
  syncHeaderClearance();

  var PORTFOLIO_LAYOUT_EVENT = 'portfolio-layout';

  function dispatchPortfolioLayout(detail) {
    window.dispatchEvent(new CustomEvent(PORTFOLIO_LAYOUT_EVENT, {
      detail: detail || {}
    }));
  }

  function runPostIntroLayoutPass() {
    syncHeaderClearance();
    if (root.classList.contains('blurb-reveal-done')) {
      layoutWorkPeek(false);
    }
    dispatchPortfolioLayout({ pass: 'post-intro' });
  }

  function layoutWorkPeek(force) {
    if (
      root.classList.contains('intro-peek-locked') &&
      !root.classList.contains('blurb-reveal-done') &&
      !root.classList.contains('site-reveal-measure')
    ) {
      return;
    }

    if (
      !root.classList.contains('blurb-reveal-done') &&
      !root.classList.contains('intro-layout-primed') &&
      !root.classList.contains('site-reveal-prep') &&
      !root.classList.contains('site-reveal-measure')
    ) {
      root.style.setProperty('--work-peek', '0px');
      return;
    }

    var intro = document.querySelector('.intro-screen');
    var workSection = document.querySelector('.main > .work-section:not(.work-section--side)');
    if (!intro || !workSection) return;

    var viewportHeight = window.innerHeight;
    var viewportWidth = window.innerWidth;
    var isMobile = window.matchMedia('(max-width: 768px)').matches;

    if (!force && lockedWorkPeekLayout && isMobile) {
      var heightDelta = Math.abs(viewportHeight - lockedWorkPeekLayout.height);
      var widthChanged = viewportWidth !== lockedWorkPeekLayout.width;
      if (!widthChanged && heightDelta < 140) {
        root.style.setProperty('--work-card-peek', lockedWorkPeekLayout.cardPeek + 'px');
        root.style.setProperty('--work-peek', lockedWorkPeekLayout.peek + 'px');
        return;
      }
    }

    var head = workSection.querySelector('.work-section-head');
    var headStyle = head ? getComputedStyle(head) : null;
    var headHeight = head ? head.offsetHeight : 0;
    var headMargin = headStyle ? parseFloat(headStyle.marginBottom) || 0 : 0;
    var cardPeek = Math.round(
      Math.min(Math.max(viewportHeight * 0.11, 56), 112)
    );
    var peek = headHeight + headMargin + cardPeek;

    lockedWorkPeekLayout = {
      height: viewportHeight,
      width: viewportWidth,
      cardPeek: cardPeek,
      peek: peek
    };

    root.style.setProperty('--work-card-peek', cardPeek + 'px');
    root.style.setProperty('--work-peek', peek + 'px');
  }

  function runLayoutWorkPeek() {
    layoutWorkPeek(true);
    requestAnimationFrame(function() {
      window.dispatchEvent(new Event('resize'));
    });
  }

  function primeIntroLayout() {
    root.classList.add('site-reveal-measure');
    layoutWorkPeek(true);
    root.classList.remove('site-reveal-measure');
    root.classList.add('intro-layout-primed');
    if (window.matchMedia('(max-width: 768px)').matches) {
      root.classList.add('intro-peek-locked');
    }
  }

  function handleBlurbRevealComplete() {
    var isMobile = window.matchMedia('(max-width: 768px)').matches;
    root.classList.remove('intro-peek-locked');
    syncHeaderClearance();
    if (isMobile) {
      // Carousel layout is settled synchronously in the blurb-reveal-complete
      // listener; firing resize here retriggers a full relayout mid-fade.
      // finishMobileIntro schedules the post-fade resize pass instead.
      return;
    }
    runLayoutWorkPeek();
  }

  window.addEventListener('resize', function() {
    clearTimeout(layoutWorkPeek._timer);
    layoutWorkPeek._timer = setTimeout(function() {
      syncHeaderClearance();
      if (root.classList.contains('blurb-reveal-done')) {
        layoutWorkPeek(false);
      } else if (
        root.classList.contains('intro-layout-primed') &&
        !root.classList.contains('intro-peek-locked')
      ) {
        primeIntroLayout();
      }
    }, 100);
  });

  window.addEventListener('orientationchange', function() {
    clearTimeout(layoutWorkPeek._orientationTimer);
    layoutWorkPeek._orientationTimer = setTimeout(function() {
      root.classList.remove('intro-peek-locked');
      syncHeaderClearance();
      if (root.classList.contains('blurb-reveal-done')) {
        layoutWorkPeek(true);
      } else {
        primeIntroLayout();
      }
    }, 150);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function() {
      syncHeaderClearance();
      if (root.classList.contains('blurb-reveal-done')) layoutWorkPeek();
    });
  }

  /* ----- Carousels (Selected Work + Side projects) ----- */
  function getMediaLoadingContainer(mediaEl) {
    if (!mediaEl) return null;
    return mediaEl.closest('.phone-mockup, .video-frame, .card-stack-card, .asset-lightbox-item');
  }

  function markMediaLoading(container) {
    if (!container) return;
    container.classList.remove('is-media-ready', 'is-media-playing');
    container.classList.add('is-media-loading');
  }

  function markMediaReady(container) {
    if (!container) return;
    container.classList.remove('is-media-loading');
    container.classList.add('is-media-ready');
  }

  function markMediaPlaying(container) {
    if (!container) return;
    container.classList.remove('is-media-loading');
    container.classList.add('is-media-ready', 'is-media-playing');
  }

  function ensureStaticPosterImage(video) {
    if (!video) return null;
    var frame = video.closest('.phone-mockup--video, .video-frame');
    if (!frame) return null;
    if (frame.classList.contains('phone-mockup--desktop-walkthrough')) return null;

    var poster = video.getAttribute('data-poster') || video.getAttribute('poster');
    if (!poster) return null;

    var isPhone = frame.classList.contains('phone-mockup--video');
    var selector = isPhone ? '.phone-mockup-poster' : '.video-frame-poster';
    var existing = frame.querySelector(selector);
    if (existing) {
      if (existing.getAttribute('src') !== poster) existing.src = poster;
      return existing;
    }

    var img = document.createElement('img');
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.className = isPhone ? 'phone-mockup-poster' : 'video-frame-poster';
    img.loading = 'eager';
    img.decoding = 'async';
    img.src = poster;
    frame.insertBefore(img, video);
    return img;
  }

  function bindMediaReadyState(mediaEl) {
    if (!mediaEl || mediaEl.getAttribute('data-media-ready-bound') === 'true') return;
    var container = getMediaLoadingContainer(mediaEl);
    if (!container || container.classList.contains('is-media-ready')) return;

    mediaEl.setAttribute('data-media-ready-bound', 'true');
    markMediaLoading(container);

    function onReady() {
      markMediaReady(container);
    }

    function onPlaying() {
      markMediaPlaying(container);
      markVideoFramePlaying(mediaEl);
    }

    if (mediaEl.tagName === 'VIDEO') {
      var posterImg = ensureStaticPosterImage(mediaEl);
      if (posterImg) {
        if (posterImg.complete && posterImg.naturalWidth > 0) {
          onReady();
        } else {
          posterImg.addEventListener('load', onReady, { once: true });
          posterImg.addEventListener('error', onReady, { once: true });
        }
      }

      if (!mediaEl.paused && mediaEl.readyState >= 2) {
        onPlaying();
        return;
      }
      mediaEl.addEventListener('playing', onPlaying, { once: true });
      mediaEl.addEventListener('loadeddata', function() {
        if (!container.classList.contains('is-media-playing')) onReady();
      }, { once: true });
      mediaEl.addEventListener('error', onReady, { once: true });
      return;
    }

    if (mediaEl.tagName === 'IMG') {
      if (mediaEl.complete && mediaEl.naturalWidth > 0) {
        onReady();
        return;
      }
      mediaEl.addEventListener('load', onReady, { once: true });
      mediaEl.addEventListener('error', onReady, { once: true });
      if (typeof mediaEl.decode === 'function') {
        mediaEl.decode().then(onReady).catch(onReady);
      }
    }
  }

  function resetMediaLoadingState(container) {
    if (!container) return;
    container.classList.remove('is-media-ready', 'is-media-loading', 'is-media-playing');
    container.querySelectorAll('video, img').forEach(function(el) {
      el.removeAttribute('data-media-ready-bound');
    });
  }

  function bindCarouselImageReadyState(img) {
    if (!img) return;
    img.loading = 'eager';
    bindMediaReadyState(img);
  }

  function hydrateClonedVisualMedia(root) {
    if (!root) return;
    root.querySelectorAll('.phone-mockup, .video-frame, .card-stack-card').forEach(resetMediaLoadingState);
    root.querySelectorAll('img').forEach(function(img) {
      img.loading = 'eager';
      img.removeAttribute('data-media-ready-bound');
      if (img.complete && img.naturalWidth > 0) {
        markMediaReady(getMediaLoadingContainer(img));
      } else {
        bindCarouselImageReadyState(img);
      }
    });
  }

  function captureVideoPoster(video) {
    if (!video || video.getAttribute('data-poster') || video.getAttribute('poster')) return;
    if (video.getAttribute('data-poster-capture')) return;
    if (video.closest('.bento-card--f1-alexa .card-stack-card')) return;
    if (video.hasAttribute('autoplay')) {
      video.setAttribute('data-poster-capture', 'skipped-autoplay');
      return;
    }

    function tryCapture() {
      if (!video.videoWidth || !video.videoHeight) return;
      try {
        var canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        var dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        video.setAttribute('data-poster', dataUrl);
        video.setAttribute('poster', dataUrl);
        video.setAttribute('data-poster-capture', 'done');
      } catch (err) {
        video.setAttribute('data-poster-capture', 'failed');
      }
    }

    if (video.readyState >= 2) {
      tryCapture();
      return;
    }

    video.setAttribute('data-poster-capture', 'pending');
    video.addEventListener('loadeddata', tryCapture, { once: true });
  }

  function isDesktopWalkthroughVideo(video) {
    return !!(video && video.closest('.phone-mockup--desktop-walkthrough'));
  }

  function prepareDesktopWalkthroughVideo(video) {
    if (!isDesktopWalkthroughVideo(video)) return;
    video.removeAttribute('poster');
    video.removeAttribute('data-poster');
  }

  function resolveCarouselVideoSrc(video) {
    if (!video) return '';
    var mobileSrc = video.getAttribute('data-src-mobile');
    if (mqMobileIntro.matches && mobileSrc) return mobileSrc;
    return video.getAttribute('data-src') || video.getAttribute('src') || '';
  }

  function videoSourceMatches(video, url) {
    if (!video || !url) return false;
    var current = video.currentSrc || video.getAttribute('src') || '';
    if (!current) return false;
    try {
      return new URL(current, window.location.href).pathname === new URL(url, window.location.href).pathname;
    } catch (err) {
      return current.indexOf(url) !== -1 || url.indexOf(current) !== -1;
    }
  }

  function markVideoFramePlaying(mediaEl) {
    var frame = mediaEl && mediaEl.closest('.video-frame');
    if (frame) frame.classList.add('is-playing');
  }

  function restartCarouselVideo(video) {
    if (!video) return;
    var url = resolveCarouselVideoSrc(video);
    if (!url && !video.src) return;
    if (video.getAttribute('data-loaded') !== 'true') return;

    video.muted = true;
    if (!video.paused && !video.ended) return;

    if (video.ended) {
      video.currentTime = 0;
    }

    video.play().catch(function() {});
  }

  const visibleCarouselSlides = new WeakSet();

  function playF1StackVideos(f1Card) {
    if (!f1Card) return;
    var stackVideos = f1Card.querySelectorAll('.card-stack-card video');
    if (stackVideos[0]) restartCarouselVideo(stackVideos[0]);
    if (stackVideos[1]) {
      window.setTimeout(function() {
        if (visibleCarouselSlides.has(f1Card.closest('.carousel-slide'))) {
          restartCarouselVideo(stackVideos[1]);
        }
      }, 320);
    }
  }

  function resumeCarouselSlideMedia(slide) {
    if (!slide) return;
    var f1Card = slide.querySelector('.bento-card--f1-alexa');
    if (f1Card) {
      playF1StackVideos(f1Card);
      return;
    }
    slide.querySelectorAll('video').forEach(restartCarouselVideo);
  }

  function pauseCarouselSlideMedia(slide) {
    if (!slide) return;
    visibleCarouselSlides.delete(slide);
    slide.querySelectorAll('video').forEach(function(video) {
      if (!video.paused) video.pause();
    });
  }

  function ensureCarouselSlideMediaPlaying(slide) {
    if (!slide) return;
    visibleCarouselSlides.add(slide);
    loadCarouselSlideMedia(slide);
    resumeCarouselSlideMedia(slide);
  }

  function loadCarouselSlideMedia(slide, preloadOnly = false) {
    if (!slide) return;
    if (!preloadOnly) slide.querySelectorAll('iframe[data-src]').forEach(function(iframe) {
      var url = iframe.getAttribute('data-src');
      if (!url || iframe.getAttribute('data-loaded') === 'true') return;
      iframe.addEventListener('load', function() {
        markVideoFramePlaying(iframe);
      }, { once: true });
      iframe.src = url;
      iframe.setAttribute('data-loaded', 'true');
    });
    slide.querySelectorAll('video[data-src], video[src]').forEach(function(video) {
      var url = resolveCarouselVideoSrc(video);
      if (!url) return;
      // Only the visibility observer starts playback. Keep the original
      // poster policy when removing autoplay for offscreen buffering.
      if (video.autoplay) {
        video.setAttribute('data-poster-capture', 'skipped-autoplay');
        video.autoplay = false;
      }
      if (preloadOnly) {
        if (!video.hasAttribute('src')) {
          video.preload = 'auto';
          video.src = url;
        }
        return;
      }
      prepareDesktopWalkthroughVideo(video);
      if (video.getAttribute('data-loaded') === 'true') {
        if (!videoSourceMatches(video, url)) {
          video.pause();
          video.removeAttribute('data-loaded');
          video.removeAttribute('src');
          video.removeAttribute('data-media-ready-bound');
          resetMediaLoadingState(getMediaLoadingContainer(video));
        } else {
          captureVideoPoster(video);
          return;
        }
      }
      bindMediaReadyState(video);
      video.preload = 'auto';
      video.addEventListener('loadeddata', function() {
        markVideoFramePlaying(video);
        captureVideoPoster(video);
      }, { once: true });
      video.addEventListener('playing', function() {
        markMediaPlaying(getMediaLoadingContainer(video));
        markVideoFramePlaying(video);
      }, { once: true });
      if (!videoSourceMatches(video, url)) video.src = url;
      video.setAttribute('data-loaded', 'true');
      // A preloaded first frame may have arrived before we bound loadeddata.
      if (video.readyState >= 2) markVideoFramePlaying(video);
    });
    if (preloadOnly) return;
    slide.querySelectorAll('.card-stack-card img, .phone-mockup img, .video-frame img').forEach(bindCarouselImageReadyState);
  }

  // Project rows retain native scrolling for touch and trackpads.
  function initCardRow(section, viewport, slides, id, onSelection) {
    const heading = section.querySelector('.work-section-head h2');
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-roledescription', 'carousel');
    viewport.setAttribute('aria-labelledby', heading.id);
    viewport.setAttribute('aria-describedby', 'carouselKeys');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let current = 0;
    const loop = slides.length >= 4;
    const rotateAt = slides.length - 2;
    let first = 0;
    let hasLeftStart = false;
    const wrap = index => (index + slides.length) % slides.length;

    function position(index) {
      return slides[index].offsetLeft - slides[first].offsetLeft;
    }

    // Rotate offscreen cards without detaching videos or changing project IDs.
    let restoreSnap;
    function makeRoom(index, before = 1) {
      const newFirst = wrap(index - before);
      if (newFirst === first) return;
      const left = viewport.scrollLeft;
      const oldPosition = position(index);
      // Keep snapping off through a paint. Otherwise the browser can snap
      // back to the previous card as it processes the new flex order.
      cancelAnimationFrame(restoreSnap);
      viewport.classList.add('is-reordering');
      first = newFirst;
      slides.forEach((slide, i) => { slide.style.order = wrap(i - first); });
      const shift = position(index) - oldPosition;
      if (drag?.active) drag.left += shift;
      lastX += shift;
      viewport.scrollTo({ left: left + shift, behavior: 'instant' });
      restoreSnap = requestAnimationFrame(() => {
        restoreSnap = requestAnimationFrame(() => viewport.classList.remove('is-reordering'));
      });
    }

    let gesture;
    function trackSelection(index, action) {
      trackEvent('carousel-engagement', {
        section: heading.id, sectionName: heading.textContent.trim(),
        carousel: id === 'workCarousel' ? 'work' : 'side-projects',
        slide: getCarouselCardTitle(slides[index]), action
      });
    }

    function select(index, action) {
      stopSnap();
      gesture = null;
      index = loop ? wrap(index) : Math.max(0, Math.min(slides.length - 1, index));
      // Prepare both endpoints before scrolling, including last → first.
      // Never start a smooth scroll whose target would be moved mid-flight.
      if (loop) {
        const forward = wrap(index - current);
        const delta = forward <= slides.length / 2 ? forward : forward - slides.length;
        const targetSlot = wrap(current - first) + delta;
        if (targetSlot < 0 || targetSlot > rotateAt) {
          makeRoom(current, delta < 0 ? 1 - delta : Math.min(1, rotateAt - delta));
        }
      }
      if (action !== 'auto') resetProgress();
      viewport.scrollTo({ left: position(index), behavior: reducedMotion.matches ? 'instant' : 'smooth' });
      if (action !== 'auto') {
        schedule();
        trackSelection(index, action);
      }
    }

    viewport.addEventListener('focusin', event => {
      if (!event.target.matches(':focus-visible')) return;
      const index = slides.indexOf(event.target.closest('.carousel-slide'));
      if (index >= 0 && index !== current) select(index, 'keyboard');
    });

    const buttons = createPagination(heading, slides, id + '-project-', getCarouselCardTitle,
      index => select(index, 'pagination'));

    function nearestSlide(left = viewport.scrollLeft) {
      let nearest = 0;
      for (let i = 1; i < slides.length; i++) {
        if (Math.abs(position(i) - left) < Math.abs(position(nearest) - left)) nearest = i;
      }
      return nearest;
    }

    // Wait while someone is reading, interacting, or viewing a detail sheet.
    const sheet = document.getElementById('assetLightbox');
    const dialog = document.querySelector('.review-dialog');
    let inView = false;
    let hovering = false;
    let direction = 1;
    let timer;
    let drag = null;
    let snapFrame = 0;
    let touching = false;

    const interval = 6500;
    let progress;
    let startedAt;
    let remaining = interval;

    function pauseProgress() {
      if (timer == null) return;
      clearTimeout(timer);
      timer = null;
      remaining = Math.max(0, remaining - (performance.now() - startedAt));
      progress?.pause();
    }

    function resetProgress() {
      pauseProgress();
      remaining = interval;
      progress?.cancel();
      progress = null;
    }

    function advance() {
      // Hold the completed line until the incoming card takes over.
      progress?.finish();
      if (loop) return select(current + 1, 'auto');
      if (current === slides.length - 1) direction = -1;
      if (current === 0) direction = 1;
      select(current + direction, 'auto');
    }

    // One clock for both layouts. Scroll and resize notifications must not
    // restart the countdown unless a different card actually takes over.
    function schedule() {
      if (reducedMotion.matches) return resetProgress();
      if (!inView || hovering || touching || drag || snapFrame ||
          document.hidden || dialog?.open || (sheet && !sheet.hidden) ||
          section.matches(':has(:focus-visible)') || slides.length < 2) {
        pauseProgress();
        return;
      }
      if (timer != null) return;
      startedAt = performance.now();
      timer = setTimeout(advance, remaining);
      if (progress) {
        progress.play();
        progress.currentTime = interval - remaining;
      } else if (typeof buttons[current].firstElementChild?.animate === 'function') {
        progress = buttons[current].firstElementChild.animate(
          [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
          { duration: interval, fill: 'forwards' }
        );
      }
    }

    new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.35;
      schedule();
    }, { threshold: 0.35 }).observe(viewport);
    if (sheet) new MutationObserver(schedule).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
    if (dialog) new MutationObserver(schedule).observe(dialog, { attributes: true, attributeFilter: ['open'] });
    document.addEventListener('visibilitychange', schedule);
    reducedMotion.addEventListener('change', schedule);
    // A row scrolling under a stationary cursor isn't an intentional hover.
    section.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || event.buttons) return;
      const overCard = !!event.target.closest('.bento-card, .project-pagination button');
      if (hovering === overCard) return;
      hovering = overCard;
      schedule();
    }, { passive: true });
    function clearHover() {
      hovering = false;
      schedule();
    }
    section.addEventListener('pointerleave', clearHover);
    section.addEventListener('pointercancel', clearHover);
    window.addEventListener('blur', clearHover);
    section.addEventListener('focusin', schedule);
    section.addEventListener('focusout', () => requestAnimationFrame(schedule));
    viewport.addEventListener('touchstart', () => {
      stopSnap();
      touching = true;
      gesture = { start: current, action: 'swipe' };
      schedule();
    }, { passive: true });
    viewport.addEventListener('wheel', event => {
      if (!gesture && (event.deltaX || event.shiftKey) && !event.ctrlKey) {
        stopSnap();
        gesture = { start: current, action: 'wheel' };
      }
    }, { passive: true });
    function releaseTouch() { touching = false; schedule(); }
    viewport.addEventListener('touchend', releaseTouch);
    viewport.addEventListener('touchcancel', releaseTouch);

    let lastX = viewport.scrollLeft;
    let lastTime = performance.now();
    let settle;
    let rotateTimer;
    function settleRow() {
      if (drag || touching || snapFrame) return;
      const index = nearestSlide();
      if (gesture && gesture.start !== index) trackSelection(index, gesture.action);
      gesture = null;
      if (!loop) return;
      const slot = wrap(index - first);
      if (Math.abs(viewport.scrollLeft - position(index)) > 2) return;
      // A partial drag that snaps back to the opening card isn't a return.
      if (index !== 0) hasLeftStart = true;
      if (!hasLeftStart && first === 0) return;
      // Once the last card settles, put card one immediately to its right.
      if (slot === 0 || slot >= rotateAt || index === slides.length - 1) makeRoom(index);
    }
    if ('onscrollend' in viewport) {
      viewport.addEventListener('scrollend', settleRow);
    } else {
      viewport.addEventListener('scroll', () => {
        clearTimeout(rotateTimer);
        rotateTimer = setTimeout(settleRow, 120);
      }, { passive: true });
    }
    function renderCarousel() {
      let left = viewport.scrollLeft;
      const nearest = nearestSlide(left);
      // Only rebase mid-gesture if a continuous swipe goes past the buffer.
      // A normal snap stops at the boundary and is handled by scrollend.
      if (loop && !snapFrame && left > position(wrap(first + rotateAt)) + 2) {
        makeRoom(nearest);
        left = viewport.scrollLeft;
      }
      if (nearest !== current) {
        resetProgress();
        buttons[current].setAttribute('aria-current', 'false');
        current = nearest;
        onSelection?.(current);
        buttons[current].setAttribute('aria-current', 'true');
      }
      schedule();
      const now = performance.now();
      const speed = (lastX - left) / Math.min(34, Math.max(8, now - lastTime));
      lastTime = now;
      lastX = left;
      const width = viewport.clientWidth;
      // Use actual scroll motion for every input. Tilt the inner plane only,
      // keeping drag coordinates and snap targets on the untransformed slide.
      if (!width || reducedMotion.matches || !speed) return;

      // A stronger lean at the edges, easing back to flat when motion stops.
      const tilt = Math.max(-9, Math.min(9, speed * 3.2));
      const centers = slides.map(slide => (slide.offsetLeft + slide.offsetWidth / 2 - left) / width);
      slides.forEach((slide, index) => {
        const edge = Math.abs(centers[index] - 0.5);
        if (edge <= 1) slide.style.setProperty('--carousel-tilt', (tilt * (0.55 + edge)).toFixed(2) + 'deg');
      });
      clearTimeout(settle);
      settle = setTimeout(() => {
        slides.forEach(slide => slide.style.removeProperty('--carousel-tilt'));
      }, 65);
    }
    viewport.addEventListener('scroll', renderCarousel, { passive: true });
    new ResizeObserver(renderCarousel).observe(viewport);
    renderCarousel();

    section.addEventListener('keydown', function(event) {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const buttonIndex = buttons.indexOf(event.target);
      if (event.target !== viewport && buttonIndex < 0) return;
      const from = buttonIndex < 0 ? current : buttonIndex;
      const destinations = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: slides.length - 1 };
      if (!(event.key in destinations)) return;
      event.preventDefault();
      const index = loop ? wrap(destinations[event.key]) : Math.max(0, Math.min(slides.length - 1, destinations[event.key]));
      if (buttonIndex >= 0) buttons[index].focus({ preventScroll: true });
      select(index, 'keyboard');
    });

    // Touch and trackpad gestures use the native scroller. Add grab-to-scroll for mice.
    let suppressClick = false;
    function stopSnap(keepGrab = false) {
      if (!snapFrame) return;
      cancelAnimationFrame(snapFrame);
      snapFrame = 0;
      if (!keepGrab) viewport.classList.remove('is-dragging');
    }

    // Leave native snapping disabled until the row reaches its final slot.
    function finishDrag(index) {
      resetProgress();
      trackSelection(index, 'drag');
      const from = viewport.scrollLeft;
      const distance = position(index) - from;
      const duration = reducedMotion.matches || Math.abs(distance) < 1 ? 0
        : Math.min(360, 150 + Math.abs(distance) * .45);
      const start = performance.now();
      function snap(now) {
        const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
        viewport.scrollLeft = from + distance * (1 - (1 - t) ** 3);
        if (t < 1) {
          snapFrame = requestAnimationFrame(snap);
          return;
        }
        // The last scroll event can arrive after the snap has finished.
        lastX = viewport.scrollLeft;
        snapFrame = 0;
        viewport.classList.remove('is-dragging');
        settleRow();
        schedule();
      }
      snap(start);
    }

    function moveRow() {
      drag.frame = 0;
      viewport.scrollLeft = drag.left + drag.x - drag.lastX;
    }

    viewport.addEventListener('pointerdown', function(event) {
      suppressClick = false;
      if (event.pointerType !== 'mouse' || event.button !== 0 || drag) return;
      hovering = false;
      const interrupted = !!snapFrame;
      stopSnap(interrupted);
      gesture = null;
      if (interrupted) viewport.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, lastX: event.clientX, left: viewport.scrollLeft,
        time: event.timeStamp, velocity: 0, active: interrupted, frame: 0 };
      schedule();
    });
    viewport.addEventListener('dragstart', function(event) { event.preventDefault(); });
    viewport.addEventListener('pointermove', function(event) {
      if (!drag || event.pointerId !== drag.id) return;
      if (!(event.buttons & 1)) { endDrag(event); return; }
      if (!drag.active && Math.abs(drag.x - event.clientX) < 6) return;
      if (!drag.active) {
        viewport.setPointerCapture(event.pointerId);
        pointerHoverIntent.suppress();
        drag.left = viewport.scrollLeft;
        viewport.classList.add('is-dragging');
        viewport.scrollTo({ left: drag.left, behavior: 'instant' });
        drag.active = true;
      }
      const elapsed = Math.max(1, event.timeStamp - drag.time);
      const speed = Math.max(-3, Math.min(3, (drag.lastX - event.clientX) / elapsed));
      // Smooth the release estimate without adding lag to the pointer position.
      drag.velocity = elapsed > 100 ? 0 : drag.velocity + (speed - drag.velocity) * (1 - Math.exp(-elapsed / 32));
      drag.time = event.timeStamp;
      drag.lastX = event.clientX;
      if (!drag.frame) drag.frame = requestAnimationFrame(moveRow);
    });
    function endDrag(event) {
      if (!drag || (event.pointerId != null && drag.id !== event.pointerId)) return;
      const pointerId = drag.id;
      const wasDragging = drag.active;
      if (drag.frame) {
        cancelAnimationFrame(drag.frame);
        moveRow();
      }
      const releasedMoving = event.type === 'pointerup' && event.timeStamp - drag.time < 90;
      const momentum = releasedMoving && !reducedMotion.matches ? drag.velocity * 160 : 0;
      drag = null;
      if (viewport.hasPointerCapture(pointerId)) viewport.releasePointerCapture(pointerId);
      if (wasDragging) {
        suppressClick = true;
        finishDrag(nearestSlide(viewport.scrollLeft + momentum));
      } else schedule();
    }
    window.addEventListener('blur', endDrag);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    viewport.addEventListener('lostpointercapture', endDrag);
    section.addEventListener('click', function(event) {
      if (!suppressClick || event.detail === 0 || !viewport.contains(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = false;
    }, true);
  }

  function initCarousel(carousel) {
    const viewport = carousel.querySelector('.carousel-viewport');
    const slides = Array.from(viewport.querySelectorAll('.carousel-slide'));
    const videoSlides = slides.filter(slide => slide.querySelector('video'));
    const mobile = matchMedia('(pointer: coarse), (max-width: 959px)');
    let selected = 0;
    let nearby = false;

    function syncBuffer() {
      const keep = new Set();
      if (nearby) {
        keep.add(slides[selected]);
        // Use logical order so wrapping and flex reordering work identically.
        for (const direction of [-1, 1]) {
          for (let step = 1; step < slides.length; step++) {
            const slide = slides[(selected + direction * step + slides.length) % slides.length];
            if (!videoSlides.includes(slide)) continue;
            keep.add(slide);
            break;
          }
        }
      }
      for (const slide of videoSlides) {
        if (visibleCarouselSlides.has(slide)) continue;
        if (keep.has(slide)) {
          loadCarouselSlideMedia(slide, true);
        } else if (mobile.matches) {
          slide.querySelectorAll('video[src]').forEach(video => {
            video.pause();
            if (!video.dataset.src) video.dataset.src = video.getAttribute('src');
            video.removeAttribute('src');
            video.removeAttribute('data-loaded');
            video.closest('.video-frame')?.classList.remove('is-playing');
            const container = getMediaLoadingContainer(video);
            if (container) resetMediaLoadingState(container);
            video.load();
          });
        }
      }
    }

    initCardRow(carousel.parentElement, viewport, slides, carousel.id, index => {
      selected = index;
      syncBuffer();
    });
    viewport.addEventListener('touchmove', function() { touchDidMove = true; }, { passive: true });
    initCarouselPointerHover(carousel, viewport);

    // Warm the row from either scroll direction, independently of horizontal clipping.
    new IntersectionObserver(entries => {
      nearby = entries[entries.length - 1].isIntersecting;
      syncBuffer();
    }, { rootMargin: window.innerHeight + 'px 0px' }).observe(viewport);

    const media = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) ensureCarouselSlideMediaPlaying(entry.target);
        else pauseCarouselSlideMedia(entry.target);
      });
      syncBuffer();
    });
    slides.forEach(slide => media.observe(slide));
  }

  document.querySelectorAll('.carousel--work').forEach(initCarousel);
  initReviews();

  // The pagination is part of the heading height used to center the hero.
  // Measure after the carousels have inserted it, before the first word paints.
  if (root.classList.contains('blurb-reveal-done')) {
    runLayoutWorkPeek();
  } else {
    primeIntroLayout();
    window.addEventListener('blurb-reveal-complete', handleBlurbRevealComplete, { once: true });
  }

  (function initCardVisualScroll() {
    var SQUARE_DESKTOP_ASPECT = 2562 / 2032;
    var CASH_CART_DESKTOP_ASPECT = 2898 / 1874;
    var CASH_CHECKOUT_DESKTOP_ASPECT = 2898 / 1896;
    var PHONE_MOCKUP_ASPECT = 1024 / 475;
    var SCROLL_CARD_MEDIA_SCALE = 0.962;

    function getDesktopAspect(desktop) {
      if (desktop.closest('.bento-card--cash')) {
        var video = desktop.querySelector('video');
        var src = video ? (video.getAttribute('data-src') || video.getAttribute('src') || '') : '';
        if (src.indexOf('cart-walkthrough') !== -1) return CASH_CART_DESKTOP_ASPECT;
        return CASH_CHECKOUT_DESKTOP_ASPECT;
      }
      return SQUARE_DESKTOP_ASPECT;
    }

    function getScrollCardPad(cardStyle) {
      if (!cardStyle) return 16;
      return parseFloat(cardStyle.paddingLeft)
        || parseFloat(cardStyle.paddingTop)
        || 16;
    }

    function getCardGutterPad(card) {
      if (!card) return 16;
      var style = getComputedStyle(card);
      if (card.matches('.bento-card--square, .bento-card--cash')) {
        var cols = style.gridTemplateColumns.trim().split(/\s+/);
        var gutter = parseFloat(cols[0]);
        if (!Number.isNaN(gutter) && gutter >= 8) return gutter;
      }
      return getScrollCardPad(style);
    }

    function syncScrollTrackGutter(track) {
      var card = track.closest('.bento-card');
      var gutter = getCardGutterPad(card);
      if (card) card.style.setProperty('--scroll-gutter', gutter + 'px');
      track.style.paddingLeft = gutter + 'px';
      track.style.paddingRight = gutter + 'px';
      return gutter;
    }

    function clearMetaPhoneMediaInlineStyles() {
      document.querySelectorAll(
        '#workCarousel .carousel-slide .bento-card--meta .bento-card-visual--phones .phone-mockup, .work-carousel-lightbox-context .bento-card--meta .bento-card-visual--phones .phone-mockup'
      ).forEach(function(phone) {
        phone.style.flex = '';
        phone.style.width = '';
        phone.style.maxWidth = '';
        phone.style.height = '';
        phone.style.aspectRatio = '';
      });
    }

    function getReferencePhoneWidth() {
      clearMetaPhoneMediaInlineStyles();

      var refPhone = document.querySelector(
        '#workCarousel .carousel-slide:not(.carousel-slide--clone) .bento-card--meta .bento-card-visual--phones .phone-mockup'
      );
      if (!refPhone) {
        refPhone = document.querySelector(
          '#workCarousel .carousel-slide:not(.carousel-slide--clone) .bento-card--cash .cash-phone-row .phone-mockup'
        );
      }
      if (!refPhone) return 0;

      var width = refPhone.offsetWidth;
      return width >= 8 ? width : 0;
    }

    function getScrollCardMediaScale(row) {
      if (!row || !row.closest('.bento-card--square, .bento-card--cash')) return 1;
      if (window.matchMedia('(max-width: 768px)').matches) return 1;
      return SCROLL_CARD_MEDIA_SCALE;
    }

    function measureStandardPhoneWidth(row, viewport) {
      var phones = row.querySelectorAll('.phone-mockup');
      if (!phones.length) return 0;

      var phoneW = getReferencePhoneWidth();
      var track = row.closest('.phones-scroll-track');
      var trackStyle = track ? getComputedStyle(track) : null;
      var trackPadL = trackStyle ? parseFloat(trackStyle.paddingLeft) || 0 : 0;
      var trackPadR = trackStyle ? parseFloat(trackStyle.paddingRight) || 0 : 0;

      if (phoneW < 8) {
        var effectiveWidth = Math.max(0, viewport.clientWidth - trackPadL - trackPadR);

        row.style.width = effectiveWidth + 'px';
        phones.forEach(function(phone) {
          phone.style.flex = '1 1 0';
          phone.style.width = '';
          phone.style.maxWidth = 'min(36%, max(64px, 30cqi))';
        });

        phoneW = phones[0].offsetWidth;
        row.style.width = '';
      }

      if (phoneW < 8) return 0;

      phoneW = Math.round(phoneW * getScrollCardMediaScale(row));

      phones.forEach(function(phone) {
        phone.style.flex = '0 0 auto';
        phone.style.width = phoneW + 'px';
        phone.style.maxWidth = 'none';
      });

      return phoneW;
    }

    function getPhoneOuterHeight(phone) {
      if (!phone) return 0;

      var style = getComputedStyle(phone);
      var borderTop = parseFloat(style.borderTopWidth) || 0;
      var borderBottom = parseFloat(style.borderBottomWidth) || 0;
      var borderLeft = parseFloat(style.borderLeftWidth) || 0;
      var borderRight = parseFloat(style.borderRightWidth) || 0;
      var width = parseFloat(phone.style.width) || phone.offsetWidth;

      if (width < 8) return 0;

      var innerWidth = Math.max(0, width - borderLeft - borderRight);
      var calculated = Math.round(innerWidth * PHONE_MOCKUP_ASPECT + borderTop + borderBottom);
      var measured = phone.offsetHeight;

      if (measured >= 8) return Math.max(calculated, measured);
      return calculated;
    }

    function sizeDesktopWalkthrough(desktop, targetOuterHeight) {
      var desktopStyle = getComputedStyle(desktop);
      var borderTop = parseFloat(desktopStyle.borderTopWidth) || 0;
      var borderBottom = parseFloat(desktopStyle.borderBottomWidth) || 0;
      var borderLeft = parseFloat(desktopStyle.borderLeftWidth) || 0;
      var borderRight = parseFloat(desktopStyle.borderRightWidth) || 0;
      var innerHeight = Math.max(0, targetOuterHeight - borderTop - borderBottom);
      var desktopAspect = getDesktopAspect(desktop);
      var outerWidth = Math.round(innerHeight * desktopAspect + borderLeft + borderRight);

      desktop.style.aspectRatio = 'auto';
      desktop.style.boxSizing = 'border-box';
      desktop.style.height = targetOuterHeight + 'px';
      desktop.style.minHeight = targetOuterHeight + 'px';
      desktop.style.maxHeight = targetOuterHeight + 'px';
      desktop.style.width = outerWidth + 'px';
      desktop.style.minWidth = outerWidth + 'px';
      desktop.style.maxWidth = outerWidth + 'px';
      desktop.style.flexBasis = outerWidth + 'px';
      desktop.style.flexShrink = '0';
    }

    function syncScrollViewportHeight(viewport) {
      var track = viewport.querySelector('.phones-scroll-track');
      if (!track) return;

      var visualStyle = getComputedStyle(viewport);
      var padTop = parseFloat(visualStyle.paddingTop) || 0;
      var padBottom = parseFloat(visualStyle.paddingBottom) || 0;
      var targetHeight = Math.ceil(track.offsetHeight + padTop + padBottom);

      viewport.style.minHeight = '0';
      viewport.style.height = targetHeight + 'px';
    }

    function layoutDesktopWalkthroughs(track, row) {
      var desktops = track.querySelectorAll('.phone-mockup--desktop-walkthrough');
      if (!desktops.length) return;

      var targetHeight = 0;
      row.querySelectorAll('.phone-mockup').forEach(function(phone) {
        targetHeight = Math.max(targetHeight, getPhoneOuterHeight(phone));
      });

      if (targetHeight < 8) return;

      track.style.setProperty('--scroll-phone-height', targetHeight + 'px');
      desktops.forEach(function(desktop) {
        sizeDesktopWalkthrough(desktop, targetHeight);
      });
    }

    var layoutPhoneScrollRaf = null;
    function scheduleLayoutPhoneScrollCards() {
      if (layoutPhoneScrollRaf) return;
      layoutPhoneScrollRaf = requestAnimationFrame(function() {
        layoutPhoneScrollRaf = null;
        layoutPhoneScrollCards();
      });
    }

    function syncMetaPhoneMediaToScrollPhones() {
      var sample = document.querySelector(
        '#workCarousel .carousel-slide:not(.carousel-slide--clone) .bento-card--square .square-phone-row .phone-mockup:not(.phone-mockup--desktop-walkthrough)'
      ) || document.querySelector(
        '#workCarousel .carousel-slide:not(.carousel-slide--clone) .bento-card--cash .cash-phone-row .phone-mockup:not(.phone-mockup--desktop-walkthrough)'
      );

      var phoneW = sample
        ? Math.round(parseFloat(sample.style.width) || sample.offsetWidth)
        : 0;
      var phoneH = sample ? Math.round(sample.offsetHeight) : 0;

      if (phoneW < 8) return;

      document.querySelectorAll(
        '#workCarousel .carousel-slide .bento-card--meta .bento-card-visual--phones .phone-mockup, .work-carousel-lightbox-context .bento-card--meta .bento-card-visual--phones .phone-mockup'
      ).forEach(function(phone) {
        phone.style.flex = '0 0 auto';
        phone.style.width = phoneW + 'px';
        phone.style.maxWidth = 'none';
        if (phoneH >= 8) {
          phone.style.height = phoneH + 'px';
          phone.style.aspectRatio = 'auto';
        }
      });
    }

    function layoutPhoneScrollCards() {
      document.querySelectorAll('.bento-card--square .phones-scroll-track, .bento-card--cash .phones-scroll-track').forEach(function(track) {
        var row = track.querySelector('.phones-scroll-row');
        var desktops = track.querySelectorAll('.phone-mockup--desktop-walkthrough');
        var viewport = track.closest('.bento-card-visual--scroll-x');
        if (!row || !viewport) return;

        syncScrollTrackGutter(track);

        if (!measureStandardPhoneWidth(row, viewport)) return;

        layoutDesktopWalkthroughs(track, row);
        syncScrollViewportHeight(viewport);

        var card = viewport.closest('.bento-card, .side-project-card');
        if (!card || !card.matches(':hover')) {
          viewport.scrollLeft = 0;
        }
        updateScrollOverflowState(viewport);
      });

      syncMetaPhoneMediaToScrollPhones();
    }

    function measureWorkCarouselMaxCardHeight() {
      var maxHeight = 0;
      document.querySelectorAll('#workCarousel .carousel-slide:not(.carousel-slide--clone) .bento-card').forEach(function(card) {
        maxHeight = Math.max(maxHeight, card.offsetHeight);
      });
      return maxHeight;
    }

    function applyWorkCarouselTargetHeight() {
      var carousel = document.getElementById('workCarousel');
      if (!carousel) return;

      if (window.matchMedia('(max-width: 768px)').matches) {
        carousel.style.setProperty('--work-scroll-media-pad-extra', '0px');
        layoutPhoneScrollCards();
        return;
      }

      var TARGET = 710;
      carousel.style.setProperty('--work-scroll-media-pad-extra', '0px');
      layoutPhoneScrollCards();

      var maxHeight = measureWorkCarouselMaxCardHeight();
      if (maxHeight > 0 && maxHeight < TARGET) {
        var extraPerSide = Math.ceil((TARGET - maxHeight) / 2);
        carousel.style.setProperty('--work-scroll-media-pad-extra', extraPerSide + 'px');
        layoutPhoneScrollCards();
      }
    }

    window.applyWorkCarouselTargetHeight = applyWorkCarouselTargetHeight;

    function canViewportScrollX(viewport) {
      return viewport.scrollWidth > viewport.clientWidth + 1;
    }

    function getViewportMaxScroll(viewport) {
      return Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    }

    function smoothScrollViewport(viewport, target) {
      var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reducedMotion && viewport.scrollTo) {
        viewport.scrollTo({ left: target, behavior: 'smooth' });
        return;
      }
      viewport.scrollLeft = target;
    }

    function updateScrollOverflowState(viewport) {
      viewport.classList.toggle(
        'bento-card-visual--scroll-x-overflow',
        canViewportScrollX(viewport)
      );
    }

    function bindSquareHoverScrollJump(viewport) {
      var card = viewport.closest('.bento-card, .side-project-card');
      if (!card) return;

      card.addEventListener('mouseenter', function() {
        if (!pointerHoverIntent.allow()) return;
        layoutPhoneScrollCards();
        updateScrollOverflowState(viewport);
        if (!canViewportScrollX(viewport)) return;
        viewport.classList.add('is-hover-scroll-active');
        smoothScrollViewport(viewport, getViewportMaxScroll(viewport));
      });

      card.addEventListener('mouseleave', function() {
        viewport.classList.remove('is-hover-scroll-active');
        if (!canViewportScrollX(viewport)) return;
        smoothScrollViewport(viewport, 0);
      });
    }

    function createCashHoverAutoScroll(viewport) {
      var card = viewport.closest('.bento-card, .side-project-card');
      if (!card) return null;

      var rafId = null;
      var lastFrameTime = null;
      var hoverEnded = false;
      var AUTO_SCROLL_DURATION_SEC = 13;

      function stop() {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        lastFrameTime = null;
        viewport.classList.remove('is-hover-scroll-active');
      }

      function tick(timestamp) {
        if (!lastFrameTime) lastFrameTime = timestamp;
        var elapsedSec = (timestamp - lastFrameTime) / 1000;
        lastFrameTime = timestamp;

        if (!canViewportScrollX(viewport)) {
          stop();
          return;
        }

        var maxScroll = getViewportMaxScroll(viewport);
        if (viewport.scrollLeft >= maxScroll - 0.5) {
          viewport.scrollLeft = maxScroll;
          stop();
          return;
        }

        var speed = maxScroll / AUTO_SCROLL_DURATION_SEC;
        viewport.scrollLeft = Math.min(maxScroll, viewport.scrollLeft + speed * elapsedSec);
        rafId = requestAnimationFrame(tick);
      }

      function beginAutoScroll() {
        stop();
        viewport.scrollLeft = 0;
        viewport.classList.add('is-hover-scroll-active');
        lastFrameTime = null;
        rafId = requestAnimationFrame(tick);
      }

      function start() {
        if (!pointerHoverIntent.allow()) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        hoverEnded = false;

        if (typeof window.layoutPhoneScrollCards === 'function') {
          window.layoutPhoneScrollCards();
        }
        updateScrollOverflowState(viewport);

        if (!canViewportScrollX(viewport)) {
          requestAnimationFrame(function() {
            if (typeof window.layoutPhoneScrollCards === 'function') {
              window.layoutPhoneScrollCards();
            }
            updateScrollOverflowState(viewport);
            if (!hoverEnded && canViewportScrollX(viewport)) beginAutoScroll();
          });
          return;
        }

        beginAutoScroll();
      }

      card.addEventListener('mouseenter', start);

      card.addEventListener('mouseleave', function() {
        stop();
        hoverEnded = true;
        if (!canViewportScrollX(viewport)) return;
        smoothScrollViewport(viewport, 0);
      });

    }

    document.querySelectorAll('#workCarousel .bento-card-visual--scroll-x').forEach(function(viewport) {
      updateScrollOverflowState(viewport);
      if (!canHoverFinePointer) return;
      if (viewport.closest('.bento-card--square')) bindSquareHoverScrollJump(viewport);
      if (viewport.closest('.bento-card--cash')) createCashHoverAutoScroll(viewport);
    });

    window.addEventListener('resize', function() {
      document.querySelectorAll('.bento-card-visual--scroll-x').forEach(updateScrollOverflowState);
    });

    window.layoutPhoneScrollCards = layoutPhoneScrollCards;
    window.layoutSquarePhoneScroll = layoutPhoneScrollCards;

    var phoneScrollWatchersBooted = false;
    function bootPhoneScrollWatchers() {
      if (phoneScrollWatchersBooted) return;
      phoneScrollWatchersBooted = true;

      if (typeof ResizeObserver !== 'undefined') {
        document.querySelectorAll('.bento-card--square .phones-scroll-track, .bento-card--cash .phones-scroll-track').forEach(function(track) {
          var observer = new ResizeObserver(scheduleLayoutPhoneScrollCards);
          observer.observe(track);
          var viewport = track.closest('.bento-card-visual--scroll-x');
          if (viewport) observer.observe(viewport);
        });

        var refPhone = document.querySelector(
          '#workCarousel .carousel-slide:not(.carousel-slide--clone) .bento-card--meta .bento-card-visual--phones .phone-mockup'
        );
        if (refPhone) {
          new ResizeObserver(scheduleLayoutPhoneScrollCards).observe(refPhone);
        }
      }

      window.addEventListener('resize', scheduleLayoutPhoneScrollCards);
      window.addEventListener('load', scheduleLayoutPhoneScrollCards);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(scheduleLayoutPhoneScrollCards);
      }

      document.querySelectorAll('.bento-card--square video, .bento-card--cash video').forEach(function(video) {
        video.addEventListener('loadeddata', scheduleLayoutPhoneScrollCards, { passive: true });
      });

      requestAnimationFrame(function() {
        requestAnimationFrame(scheduleLayoutPhoneScrollCards);
      });

      if (typeof IntersectionObserver !== 'undefined') {
        var phoneScrollLayoutObserver = new IntersectionObserver(function(entries) {
          entries.forEach(function(entry) {
            if (entry.isIntersecting) layoutPhoneScrollCards();
          });
        }, { threshold: 0.01 });

        document.querySelectorAll('.bento-card--square, .bento-card--cash').forEach(function(card) {
          phoneScrollLayoutObserver.observe(card);
        });
      }
    }

    window.addEventListener(PORTFOLIO_LAYOUT_EVENT, function(e) {
      if (!e.detail || e.detail.pass !== 'post-intro') return;
      layoutPhoneScrollCards();
    });

    if (mqMobileIntro.matches && !root.classList.contains('blurb-reveal-done')) {
      window.addEventListener('blurb-reveal-complete', function() {
        setTimeout(bootPhoneScrollWatchers, 1100);
      }, { once: true });
    } else {
      bootPhoneScrollWatchers();
    }
  })();

  /* ----- Scroll progress + FAB nav ----- */
  var scrollProgressBar = document.getElementById('scrollProgressBar');
  var fabNav = document.getElementById('fabNav');
  var fabNavTrack = document.getElementById('fabNavTrack');
  var fabNavIndicator = document.getElementById('fabNavIndicator');
  var cardRows = Array.from(document.querySelectorAll('.main > .work-section:not(.reviews)'), function(section) {
    return {
      heading: section.querySelector('.work-section-head'),
      card: section.querySelector('.carousel-slide')
    };
  });
  var pageSections = [
    { id: 'work', label: 'Selected work' },
    { id: 'side-projects', label: 'Side projects' },
    { id: 'about', label: 'About me', shortLabel: 'About' }
  ];

  function getCurrentSectionIndex() {
    var vh = window.innerHeight;
    var viewportCenterY = window.scrollY + vh / 2;
    var currentIndex = -1;
    for (var i = 0; i < pageSections.length; i++) {
      var el = document.getElementById(pageSections[i].id);
      if (!el) continue;
      var rect = el.getBoundingClientRect();
      var docTop = rect.top + window.scrollY;
      var passedTop = viewportCenterY >= docTop;
      var headingVisible = rect.top >= -20 && rect.top <= vh * 0.6;
      if (passedTop || headingVisible) currentIndex = i;
    }
    return currentIndex;
  }

  function updateScrollProgress() {
    if (!scrollProgressBar) return;
    var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    var scrollHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body ? document.body.scrollHeight : 0
    );
    var maxScroll = scrollHeight - window.innerHeight;
    var progress = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;
    scrollProgressBar.style.width = (progress * 100) + '%';
  }

  function updateFabTone() {
    if (!fabNav || fabNav.classList.contains('fab-hidden')) return;

    var rect = fabNav.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

    var sampleX = rect.left + rect.width * 0.5;
    var sampleY = rect.top + rect.height * 0.5;
    var onDark = sampleNeedsLightTextAt(sampleX, sampleY, [fabNav]);
    fabNav.classList.toggle('fab-nav--on-dark', onDark);
    fabNav.classList.toggle('fab-nav--on-light', !onDark);
  }

  function syncFabNavIndicator(track, indicator) {
    if (!track || !indicator) return;
    var activeEl = track.querySelector('.is-active');
    if (!activeEl) {
      indicator.hidden = true;
      return;
    }

    indicator.hidden = false;
    // The indicator scrolls with the buttons. Use their shared track coordinates.
    indicator.style.width = activeEl.offsetWidth + 'px';
    indicator.style.transform = 'translate3d(' + activeEl.offsetLeft + 'px, 0, 0)';
  }

  function scrollFabTrackToActive(track, activeEl) {
    if (!track || !activeEl) return;

    var targetLeft = activeEl.offsetLeft;
    var targetRight = targetLeft + activeEl.offsetWidth;
    var viewLeft = track.scrollLeft;
    var viewRight = viewLeft + track.clientWidth;
    var edgePad = 2;

    if (targetLeft < viewLeft + edgePad) {
      track.scrollLeft = Math.max(0, targetLeft - edgePad);
      return;
    }

    if (targetRight > viewRight - edgePad) {
      track.scrollLeft = Math.max(0, targetRight - track.clientWidth + edgePad);
    }
  }

  function syncMainFabIndicator() {
    if (!fabNavTrack || !fabNavIndicator || fabNav.classList.contains('fab-hidden')) {
      if (fabNavIndicator) fabNavIndicator.hidden = true;
      return;
    }
    if (fabNav.classList.contains('fab-suspended-by-call')) {
      fabNavIndicator.hidden = true;
      return;
    }
    var activeEl = fabNavTrack.querySelector('.fab-nav__link.is-active');
    if (activeEl) scrollFabTrackToActive(fabNavTrack, activeEl);
    syncFabNavIndicator(fabNavTrack, fabNavIndicator);
  }

  if (fabNavTrack) {
    fabNavTrack.addEventListener('scroll', syncMainFabIndicator, { passive: true });
  }

  window.addEventListener('resize', function() {
    requestAnimationFrame(syncMainFabIndicator);
  });

  function navCrowdsCards() {
    if (mqMobileIntro.matches || fabNav.matches('.plan-open, :has(:focus-visible)')) return false;
    // The fixed pill's layout position ignores its slide animation and the gradient.
    var clearHeight = fabNav.offsetTop;
    return cardRows.some(function(row) {
      if (!row.heading || !row.card) return false;
      var top = row.heading.getBoundingClientRect().top;
      if (top > window.innerHeight / 2) return false;
      var card = row.card.getBoundingClientRect();
      if (card.bottom <= clearHeight) return false;
      // Both project carousels use the card's actual overlap with the pill.
      if (row.card.classList.contains('carousel-slide')) return card.top < clearHeight + fabNav.offsetHeight;
      return card.bottom - top > clearHeight;
    });
  }

  if (fabNav) {
    var rowObserver = new ResizeObserver(onScrollChrome);
    cardRows.forEach(function(row) {
      if (row.card) rowObserver.observe(row.card);
    });
    fabNav.addEventListener('focusout', onScrollChrome);
  }

  var navSettleTimer = null;
  function updateFabNav() {
    if (!fabNav) return;
    var suspendedByCall = fabNav.classList.contains('fab-suspended-by-call');
    // The theme switch needs to be reachable from the hero, before scrolling.
    if (!root.classList.contains('blurb-reveal-done')) return;

    // Keep the current visibility as cards pass behind the nav. The active
    // section and scroll progress still follow the scroll on every frame.
    if (!suspendedByCall && navSettleTimer === null) {
      var crowded = navCrowdsCards();
      if (crowded) fabNav.classList.add('fab-past-intro');
      fabNav.classList.toggle('fab-hidden', crowded);
      fabNav.inert = crowded || root.classList.contains('is-asset-lightbox-open');
      fabNav.setAttribute('aria-hidden', String(crowded));
    }

    var activeIndex = getCurrentSectionIndex();
    fabNav.querySelectorAll('.fab-nav__link[data-section]').forEach(function(link) {
      var sectionId = link.getAttribute('data-section');
      var isActive = activeIndex >= 0 && pageSections[activeIndex].id === sectionId;
      link.classList.toggle('is-active', isActive);
      if (isActive) {
        link.setAttribute('aria-current', 'true');
      } else {
        link.removeAttribute('aria-current');
      }
    });

    if (suspendedByCall) {
      if (fabNavIndicator) fabNavIndicator.hidden = true;
      return;
    }

    updateFabTone();
    requestAnimationFrame(syncMainFabIndicator);
  }

  var siteHeader = document.querySelector('.site-header:not([hidden])');
  var siteHeaderTitle = document.querySelector('.site-header-title');
  var darkBackdropBrands = {
    meta: true,
    square: true,
    block: true,
    cash: true,
    cashapp: true,
    ogilvy: true,
    drover: true,
    skimlinks: true,
    instagram: true,
    facebook: true
  };

  function parseColorChannels(color) {
    if (!color || color === 'transparent') return null;
    var match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!match) return null;
    return {
      r: +match[1],
      g: +match[2],
      b: +match[3],
      a: match[4] !== undefined ? +match[4] : 1
    };
  }

  function colorLuminance(r, g, b) {
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  function isWorkCarouselBackdrop(node) {
    return !!(node && node.closest && node.closest('#workCarousel .carousel-slide .bento-card'));
  }

  function cardNeedsLightHeaderText(card) {
    if (!card) return false;
    if (card.dataset && card.dataset.brand && darkBackdropBrands[card.dataset.brand]) return true;
    if (card.classList) {
      if (
        card.classList.contains('bento-card--meta') ||
        card.classList.contains('bento-card--square') ||
        card.classList.contains('bento-card--cash') ||
        card.classList.contains('bento-card--ogilvy') ||
        card.classList.contains('bento-card--f1-alexa')
      ) {
        return true;
      }
    }
    return false;
  }

  function nodeNeedsLightHeaderText(node) {
    var el = node;
    while (el && el !== document.body) {
      if (!isWorkCarouselBackdrop(el)) {
        el = el.parentElement;
        continue;
      }
      return cardNeedsLightHeaderText(el);
    }
    return false;
  }

  function hasDarkSurfaceBehind(node) {
    var el = node;
    while (el) {
      var channels = parseColorChannels(getComputedStyle(el).backgroundColor);
      if (channels && channels.a > 0.35) {
        var lum = colorLuminance(channels.r, channels.g, channels.b);
        if (lum < 0.58) return true;
        if (lum > 0.82) return false;
      }
      el = el.parentElement;
    }
    return false;
  }

  var stableLightHeaderRegions = '#sideProjectsCarousel, .work-section--side, .experience';
  var workCarouselEl = document.getElementById('workCarousel');

  function isStableLightHeaderRegion(node) {
    return !!(node && node.closest && node.closest(stableLightHeaderRegions));
  }

  function getWorkCarouselSampleCards() {
    if (!siteHeaderTitle || !workCarouselEl) return [];

    var rect = siteHeaderTitle.getBoundingClientRect();
    var sampleYs = [
      rect.top + rect.height * 0.35,
      rect.top + rect.height * 0.5,
      rect.top + rect.height * 0.65
    ];
    var sampleXs = [
      rect.left + rect.width * 0.22,
      rect.left + rect.width * 0.5,
      rect.left + rect.width * 0.78
    ];
    var cards = [];
    var seen = typeof WeakSet !== 'undefined' ? new WeakSet() : null;

    for (var y = 0; y < sampleYs.length; y++) {
      for (var x = 0; x < sampleXs.length; x++) {
        var card = getCarouselCardFromPoint(workCarouselEl, sampleXs[x], sampleYs[y]);
        if (!card) continue;
        if (seen) {
          if (seen.has(card)) continue;
          seen.add(card);
        } else {
          var duplicate = false;
          for (var i = 0; i < cards.length; i++) {
            if (cards[i] === card) {
              duplicate = true;
              break;
            }
          }
          if (duplicate) continue;
        }
        cards.push(card);
      }
    }

    return cards;
  }

  function headerIntersectsWorkCarousel() {
    if (!siteHeader || !workCarouselEl) return false;
    var headerRect = siteHeader.getBoundingClientRect();
    var workRect = workCarouselEl.getBoundingClientRect();
    return workRect.top < headerRect.bottom && workRect.bottom > headerRect.top;
  }

  function resolveWorkCarouselHeaderTone() {
    if (!headerIntersectsWorkCarousel()) return null;

    var cards = getWorkCarouselSampleCards();
    if (!cards.length) return null;

    var lightVotes = 0;
    for (var i = 0; i < cards.length; i++) {
      if (cardNeedsLightHeaderText(cards[i])) lightVotes++;
    }

    return lightVotes >= Math.ceil(cards.length / 2);
  }

  function applySiteHeaderTone(useLightText) {
    if (!siteHeaderToneReady || siteHeaderToneIsDark !== useLightText) {
      siteHeader.classList.toggle('site-header--on-dark', useLightText);
      siteHeaderToneIsDark = useLightText;
      siteHeaderToneReady = true;
    }
  }

  function evaluateLightTextForElement(el) {
    if (!el) return null;

    if (isStableLightHeaderRegion(el)) {
      return false;
    }

    var workCard = el.closest && el.closest('#workCarousel .carousel-slide .bento-card');
    if (workCard) {
      return cardNeedsLightHeaderText(workCard);
    }

    if (el.closest('.intro-screen')) {
      return hasDarkSurfaceBehind(el);
    }

    if (nodeNeedsLightHeaderText(el)) return true;
    return hasDarkSurfaceBehind(el);
  }

  function resolveHeaderToneSampleElement(el) {
    if (!el) return null;

    if (isStableLightHeaderRegion(el)) {
      return el.closest('#sideProjectsCarousel .side-project-card, #sideProjectsCarousel, .work-section--side, .timeline-item, .experience');
    }

    var workCard = el.closest && el.closest('#workCarousel .carousel-slide .bento-card');
    if (workCard) return workCard;

    var stable = el.closest(
      '.experience, .work-section, .main-hero, .main-marquee, .intro-screen'
    );
    if (stable) return stable;

    if (el.matches && el.matches('video, img, canvas')) {
      var mediaParent = el.parentElement || el;
      if (isStableLightHeaderRegion(mediaParent)) {
        return mediaParent.closest('#sideProjectsCarousel .side-project-card, #sideProjectsCarousel, .work-section--side, .timeline-item, .experience');
      }
      workCard = mediaParent.closest && mediaParent.closest('#workCarousel .carousel-slide .bento-card');
      if (workCard) return workCard;
      return mediaParent;
    }

    return el;
  }

  function headerOverStableLightRegion() {
    if (!siteHeader || !siteHeaderTitle) return false;

    var rect = siteHeaderTitle.getBoundingClientRect();
    var sampleY = rect.top + rect.height * 0.5;
    var sampleXs = [
      rect.left + rect.width * 0.22,
      rect.left + rect.width * 0.5,
      rect.left + rect.width * 0.78
    ];
    var stableHits = 0;
    var validSamples = 0;

    for (var i = 0; i < sampleXs.length; i++) {
      var stack = document.elementsFromPoint(sampleXs[i], sampleY);
      var el = null;

      for (var j = 0; j < stack.length; j++) {
        var candidate = stack[j];
        if (candidate.closest && candidate.closest('.site-header, .fab-nav, .call-overlay, .asset-lightbox')) {
          continue;
        }
        el = candidate;
        break;
      }

      if (!el) continue;
      validSamples++;
      if (isStableLightHeaderRegion(el)) stableHits++;
    }

    if (validSamples === 0) return false;
    return stableHits >= 2;
  }

  function sampleNeedsLightTextAt(x, y, ignoreNodes, evaluator) {
    var ignores = ignoreNodes || [];
    var evaluate = evaluator || evaluateLightTextForElement;
    var stack = document.elementsFromPoint(x, y);
    var el = null;

    for (var i = 0; i < stack.length; i++) {
      var candidate = stack[i];
      if (candidate.closest && candidate.closest('.site-header, .fab-nav, .call-overlay, .asset-lightbox')) {
        continue;
      }
      var ignored = false;
      for (var j = 0; j < ignores.length; j++) {
        var ignoreNode = ignores[j];
        if (candidate === ignoreNode || (ignoreNode.contains && ignoreNode.contains(candidate))) {
          ignored = true;
          break;
        }
      }
      if (!ignored) {
        el = resolveHeaderToneSampleElement(candidate);
        if (el) break;
      }
    }

    return evaluate(el);
  }

  var siteHeaderToneIsDark = false;
  var siteHeaderToneReady = false;
  var headerToneQueueRaf = null;
  var headerToneQueueTimer = null;

  function queueSiteHeaderToneUpdate(delay) {
    var wait = typeof delay === 'number' ? delay : 0;

    if (headerToneQueueTimer) {
      clearTimeout(headerToneQueueTimer);
      headerToneQueueTimer = null;
    }

    if (wait > 0) {
      headerToneQueueTimer = window.setTimeout(function() {
        headerToneQueueTimer = null;
        queueSiteHeaderToneUpdate(0);
      }, wait);
      return;
    }

    if (headerToneQueueRaf) return;
    headerToneQueueRaf = requestAnimationFrame(function() {
      headerToneQueueRaf = null;
      updateSiteHeaderTone();
      updateFabTone();
    });
  }

  function updateSiteHeaderTone() {
    if (!siteHeader || siteHeader.getBoundingClientRect().bottom <= 0) return;
    if (!root.classList.contains('blurb-reveal-done')) {
      siteHeader.classList.remove('site-header--on-dark');
      siteHeaderToneIsDark = false;
      siteHeaderToneReady = false;
      return;
    }
    if (body.classList.contains('brand-active')) {
      if (!siteHeaderToneIsDark) {
        siteHeader.classList.add('site-header--on-dark');
        siteHeaderToneIsDark = true;
        siteHeaderToneReady = true;
      }
      return;
    }
    if (!siteHeaderTitle) return;

    if (headerOverStableLightRegion()) {
      applySiteHeaderTone(false);
      return;
    }

    var workTone = resolveWorkCarouselHeaderTone();
    if (workTone !== null) {
      applySiteHeaderTone(workTone);
      return;
    }

    var rect = siteHeaderTitle.getBoundingClientRect();
    var sampleXs = [
      rect.left + rect.width * 0.22,
      rect.left + rect.width * 0.5,
      rect.left + rect.width * 0.78
    ];
    var lightSampleCount = 0;
    var validSamples = 0;
    for (var i = 0; i < sampleXs.length; i++) {
      var y = rect.top + rect.height * 0.5;
      var sample = sampleNeedsLightTextAt(sampleXs[i], y, [siteHeaderTitle]);
      if (sample === null) continue;
      validSamples++;
      if (sample) lightSampleCount++;
    }
    if (validSamples === 0) return;

    var useLightText;
    if (!siteHeaderToneReady) {
      useLightText = lightSampleCount >= 2;
    } else if (siteHeaderToneIsDark) {
      useLightText = lightSampleCount > 0;
    } else {
      useLightText = lightSampleCount >= 3;
    }

    if (!siteHeaderToneReady || siteHeaderToneIsDark !== useLightText) {
      applySiteHeaderTone(useLightText);
    }
  }

  function scheduleSiteHeaderToneRefresh() {
    queueSiteHeaderToneUpdate(260);
  }

  function updateScrollChrome() {
    updateScrollProgress();
    updateFabNav();
    queueSiteHeaderToneUpdate(0);
  }

  function getAnchorScrollOffset() {
    return parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  }

  function scrollToAnchor(target) {
    if (!target) return;
    var top = target.getBoundingClientRect().top + window.scrollY - getAnchorScrollOffset();
    window.scrollTo({ top: Math.max(0, top), behavior: reduceMotionIntro ? 'instant' : 'smooth' });
  }

  // Selected work is display:none until the intro ends. Honour an early
  // keyboard jump after layout settles without stealing focus if Tab moved on.
  document.querySelector('.skip-link[href="#work"]').addEventListener('click', event => {
    if (root.classList.contains('blurb-reveal-done')) return;
    event.preventDefault();
    const link = event.currentTarget;
    window.addEventListener('blurb-reveal-complete', () => {
      if (document.activeElement === link || document.activeElement === body) {
        document.getElementById('work').focus();
      }
    }, { once: true });
  });

  function bindAnchorLinks(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('a[href^="#"]').forEach(function(link) {
      var href = link.getAttribute('href');
      if (!href || href === '#') return;
      var id = href.slice(1);
      if (!id || !document.getElementById(id)) return;
      if (link.dataset.anchorScrollBound === 'true') return;
      link.dataset.anchorScrollBound = 'true';

      link.addEventListener('click', function(e) {
        var target = document.getElementById(id);
        if (!target) return;
        e.preventDefault();
        if (e.detail === 0) target.focus({ preventScroll: true });
        scrollToAnchor(target);
      });
    });
  }

  bindAnchorLinks(fabNav);
  bindAnchorLinks(document.querySelector('.blurb-roles'));
  bindAnchorLinks(document.getElementById('sidebarNav'));

  (function initHousePlan() {
    const toggle = document.getElementById('planToggle');
    const plan = document.getElementById('housePlan');
    const shade = document.querySelector('.plan-shade');
    if (!toggle || !plan || !shade || !fabNav) return;

    // The scrolling track clips its children, so anchor the tip just outside it.
    const tip = document.getElementById('planTipBubble');
    const dismiss = tip.querySelector('.plan-tip-dismiss');
    // Dismiss only for this page load, including when the house is reopened.
    let dismissed = false;
    const track = toggle.parentElement;
    function positionTip() {
      if (dismissed) {
        tip.hidden = true;
        toggle.removeAttribute('aria-describedby');
        return;
      }
      const icon = toggle.getBoundingClientRect();
      const bounds = track.getBoundingClientRect();
      const center = icon.left + icon.width / 2;
      tip.hidden = center < bounds.left || center > bounds.right;
      if (tip.hidden) return;
      const inset = tip.offsetWidth / 2 + 8;
      const x = Math.max(inset, Math.min(center, window.innerWidth - inset));
      tip.style.setProperty('--tip-center', (x - fabNav.getBoundingClientRect().left) + 'px');
      tip.style.setProperty('--tip-offset', (center - x) + 'px');
    }
    dismiss.addEventListener('click', () => {
      dismissed = true;
      trackEvent('house-tip-dismiss');
      positionTip();
      toggle.focus({preventScroll:true});
    });
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(positionTip);
      observer.observe(track);
      observer.observe(tip);
    }
    track.addEventListener('scroll', positionTip, { passive: true });
    window.addEventListener('resize', positionTip);
    positionTip();

    // Each light map spans the whole plan. Use the rendered bounds so the
    // light stays under the pointer even while the plan scales into view.
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let lightFrame = 0;
    let pointer;
    function updateLight() {
      lightFrame = 0;
      const bounds = plan.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = (pointer.clientX - bounds.left) / bounds.width;
      const y = (pointer.clientY - bounds.top) / bounds.height;
      pointer.room.style.setProperty('--light-at', (100 * x).toFixed(2) + '% ' + (100 * y).toFixed(2) + '%');
    }
    plan.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || !motion.matches) return;
      const room = event.target.closest('.plan-room');
      if (!room) return;
      pointer = { room, clientX: event.clientX, clientY: event.clientY };
      if (!lightFrame) lightFrame = requestAnimationFrame(updateLight);
    });

    function setOpen(open) {
      const restoreFocus = !open && (plan.contains(document.activeElement) || shade.contains(document.activeElement));
      if (open) {
        const icon = toggle.getBoundingClientRect();
        trackEvent('house-open');
        plan.style.setProperty('--plan-origin', (icon.left + icon.width / 2 - window.innerWidth / 2) + 'px');
      } else if (lightFrame) {
        cancelAnimationFrame(lightFrame);
        lightFrame = 0;
      }
      toggle.setAttribute('aria-expanded', String(open));
      if (open || dismissed) toggle.removeAttribute('aria-describedby');
      else toggle.setAttribute('aria-describedby', 'planTip');
      plan.toggleAttribute('inert', !open);
      shade.toggleAttribute('inert', !open);
      track.toggleAttribute('inert', open);
      fabNav.classList.toggle('plan-open', open);
      if (!open) positionTip();
      if (restoreFocus) toggle.focus({ preventScroll: true });
    }

    toggle.addEventListener('click', event => {
      setOpen(plan.hasAttribute('inert'));
      if (!plan.hasAttribute('inert') && event.detail === 0) plan.querySelector('a').focus({ preventScroll: true });
    });
    document.addEventListener('click', event => {
      if (plan.hasAttribute('inert') || toggle.contains(event.target)) return;
      setOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || plan.hasAttribute('inert')) return;
      setOpen(false);
      toggle.focus({ preventScroll: true });
    });
    document.addEventListener('focusin', event => {
      if (!plan.hasAttribute('inert') && !fabNav.contains(event.target) && !shade.contains(event.target)) setOpen(false);
    });
    window.addEventListener('scroll', () => {
      if (!plan.hasAttribute('inert')) setOpen(false);
    }, { passive: true });
  })();

  var scrollChromeRaf = false;
  var headerToneSettleTimer = null;
  var headerToneSettleDelay = mqMobileIntro.matches ? 300 : 260;
  function onScrollChrome() {
    if (!scrollChromeRaf) {
      scrollChromeRaf = true;
      requestAnimationFrame(function() {
        scrollChromeRaf = false;
        updateScrollProgress();
        updateFabNav();
      });
    }
    if (headerToneSettleTimer) clearTimeout(headerToneSettleTimer);
    headerToneSettleTimer = setTimeout(function() {
      headerToneSettleTimer = null;
      queueSiteHeaderToneUpdate(0);
    }, headerToneSettleDelay);
  }
  window.addEventListener('scroll', function() {
    if (fabNav && !mqMobileIntro.matches) {
      clearTimeout(navSettleTimer);
      navSettleTimer = setTimeout(function() {
        navSettleTimer = null;
        updateFabNav();
      }, 150);
    }
    onScrollChrome();
  }, { passive: true });
  window.addEventListener('resize', function() {
    requestAnimationFrame(updateScrollChrome);
  });
  if (root.classList.contains('blurb-reveal-done') || !mqMobileIntro.matches) {
    updateScrollChrome();
  }

  window.addEventListener('blurb-reveal-complete', function() {
    if (mqMobileIntro.matches) {
      setTimeout(function() {
        requestAnimationFrame(updateScrollChrome);
      }, 1040);
      return;
    }
    requestAnimationFrame(updateScrollChrome);
  });

  /* ----- Phone call overlay (bottom-of-page trigger; max once per cooldown) ----- */
  var callOverlay = document.getElementById('callOverlay');
  var callDecline = document.getElementById('callDecline');
  var callAccept = document.getElementById('callAccept');
  var callScreenIncoming = document.getElementById('callScreenIncoming');
  var callScreenMessage = document.getElementById('callScreenMessage');
  var callCloseMsg = document.getElementById('callCloseMsg');
  var forceCallTest = false;
  var callDebug = false;
  var CALL_OVERLAY_COOLDOWN_MS = 30000;
  var CALL_OVERLAY_DISMISSED_KEY = 'alex-portfolio-call-dismissed';
  var lastCallOverlayActivationAt = 0;
  try {
    var qs = new URLSearchParams(window.location.search);
    forceCallTest = qs.has('calltest');
    callDebug = qs.has('calldebug');
    if (qs.has('callreset')) {
      try { sessionStorage.removeItem(CALL_OVERLAY_DISMISSED_KEY); } catch (err) {}
    }
  } catch (e) {}

  function isCallOverlayDismissedForSession() {
    if (forceCallTest) return false;
    try {
      return sessionStorage.getItem(CALL_OVERLAY_DISMISSED_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function dismissCallOverlayForSession() {
    try {
      sessionStorage.setItem(CALL_OVERLAY_DISMISSED_KEY, '1');
    } catch (e) {}
  }

  let callReturnFocus;
  function showCallOverlay() {
    if (root.classList.contains('is-asset-lightbox-open') || document.querySelector('dialog[open], .plan-open')) return;
    if (!callOverlay) return;
    if (isCallOverlayDismissedForSession()) return;
    // Allow re-showing; only block if already visible.
    if (!callOverlay.hidden) return;
    /* Bottom-trigger path: at most one activation every 30s (calltest bypasses for QA). */
    if (!forceCallTest) {
      var now = Date.now();
      if (lastCallOverlayActivationAt > 0 && now - lastCallOverlayActivationAt < CALL_OVERLAY_COOLDOWN_MS) {
        return;
      }
    }
    callOverlay.classList.remove('call-closing');
    callOverlay.classList.remove('call-message-open');
    // Always start on the incoming screen
    if (callScreenIncoming) {
      callScreenIncoming.hidden = false;
      callScreenIncoming.style.display = '';
      callScreenIncoming.classList.remove('call-exiting');
    }
    if (callScreenMessage) {
      callScreenMessage.hidden = true;
      callScreenMessage.style.display = 'none';
    }
    callReturnFocus = document.activeElement;
    callOverlay.hidden = false;
    callDecline.focus({preventScroll:true});
    document.querySelectorAll('.layout, .skip-link, #fabNav').forEach(el => { el.inert = true; });
    if (fabNav) {
      fabNav.classList.add('fab-suspended-by-call', 'fab-hidden');
      fabNav.setAttribute('aria-hidden', 'true');
      if (fabNavIndicator) fabNavIndicator.hidden = true;
    }
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        callOverlay.classList.add('call-visible');
      });
    });
    lastCallOverlayActivationAt = Date.now();
    try { console.log('[call-overlay] show', { incomingHidden: !!(callScreenIncoming && callScreenIncoming.hidden), messageHidden: !!(callScreenMessage && callScreenMessage.hidden) }); } catch (e) {}
  }

  function hideCallOverlay() {
    if (!callOverlay) return;
    // Dialog out first…
    callOverlay.classList.add('call-closing');
    setTimeout(function() {
      // …then backdrop fade
      callOverlay.classList.remove('call-visible');
    }, 320);
    setTimeout(function() {
      callOverlay.hidden = true;
      document.querySelectorAll('.layout, .skip-link, #fabNav').forEach(el => { el.inert = false; });
      callOverlay.classList.remove('call-closing');
      callOverlay.classList.remove('call-message-open');
      if (callScreenIncoming) {
        callScreenIncoming.hidden = false;
        callScreenIncoming.style.display = '';
        callScreenIncoming.classList.remove('call-exiting');
      }
      if (callScreenMessage) {
        callScreenMessage.hidden = true;
        callScreenMessage.style.display = 'none';
      }
      if (fabNav) fabNav.classList.remove('fab-suspended-by-call');
      updateFabNav();
      callReturnFocus?.focus({preventScroll:true});
      callReturnFocus = null;
    }, 700);
    try { console.log('[call-overlay] hide'); } catch (e) {}
  }

  if (callOverlay) {
    if (forceCallTest) {
      setTimeout(showCallOverlay, 2000);
    } else {
      var isMobile = false;
      try {
        isMobile = window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
      } catch (e) {}

      function reachedBottom() {
        var doc = document.documentElement;
        var body = document.body;
        var scrollTop = window.scrollY || doc.scrollTop || body.scrollTop || 0;
        var viewportH = window.innerHeight || doc.clientHeight || 0;
        // Some browsers report different heights depending on overflow/layout; take the max.
        var docH = Math.max(
          doc.scrollHeight, doc.offsetHeight, doc.clientHeight,
          body ? body.scrollHeight : 0,
          body ? body.offsetHeight : 0
        );
        // Trigger when within ~120px of bottom (covers iOS bounce + rounding + sticky chrome)
        var atBottom = (scrollTop + viewportH) >= (docH - 120);
        if (callDebug) {
          try {
            console.log('[call-overlay] bottom-check', { scrollTop: Math.round(scrollTop), viewportH: Math.round(viewportH), docH: Math.round(docH), atBottom: atBottom, visible: callOverlay && callOverlay.classList.contains('call-visible') });
          } catch (e) {}
        }
        return atBottom;
      }

      function maybeShowAtBottom() {
        // Mobile has an intro state where most sections are hidden; don't trigger until full site is revealed.
        if (!document.documentElement.classList.contains('blurb-reveal-done')) return;
        if (isCallOverlayDismissedForSession()) return;
        if (callOverlay && callOverlay.classList.contains('call-visible')) return;
        if (reachedBottom()) showCallOverlay();
      }

      function armBottomTrigger() {
        var rafPending = false;
        window.addEventListener('scroll', function() {
          if (rafPending) return;
          rafPending = true;
          requestAnimationFrame(function() {
            rafPending = false;
            maybeShowAtBottom();
          });
        }, { passive: true });
        window.addEventListener('resize', maybeShowAtBottom);
        setTimeout(maybeShowAtBottom, 0);
      }

      if (!document.documentElement.classList.contains('blurb-reveal-done')) {
        window.addEventListener('blurb-reveal-complete', armBottomTrigger, { once: true });
      } else {
        armBottomTrigger();
      }
    }

    if (callDebug) {
      try {
        console.log('[call-overlay] init', {
          overlay: !!callOverlay,
          decline: !!callDecline,
          accept: !!callAccept,
          incoming: !!callScreenIncoming,
          message: !!callScreenMessage,
          closeMsg: !!callCloseMsg
        });
      } catch (e) {}
      document.addEventListener('click', function(e) {
        try { console.log('[doc click]', e.target); } catch (err) {}
      }, true);
      callOverlay.addEventListener('click', function(e) {
        try { console.log('[overlay click]', { target: e.target, currentTarget: e.currentTarget }); } catch (err) {}
      }, true);
    }

    if (callDecline) {
      callDecline.addEventListener('click', function(e) {
        if (callDebug) {
          try { console.log('[call-overlay] decline click', e.target); } catch (err) {}
        }
        dismissCallOverlayForSession();
        hideCallOverlay();
      });
    }

    if (callAccept) {
      callAccept.addEventListener('click', function(e) {
        if (callDebug) {
          try { console.log('[call-overlay] accept click', e.target); } catch (err) {}
        }
        if (callScreenMessage) {
          callScreenMessage.hidden = false;
          callScreenMessage.style.display = '';
        }
        requestAnimationFrame(function() {
          requestAnimationFrame(function() {
            callOverlay.classList.add('call-message-open');
            callCloseMsg.focus({preventScroll:true});
          });
        });
        setTimeout(function() {
          if (callScreenIncoming) {
            callScreenIncoming.hidden = true;
            callScreenIncoming.style.display = 'none';
          }
        }, 480);
      });
    }

    if (callCloseMsg) {
      callCloseMsg.addEventListener('click', function(e) {
        if (callDebug) {
          try { console.log('[call-overlay] close message click', e.target); } catch (err) {}
        }
        dismissCallOverlayForSession();
        hideCallOverlay();
      });
    }

    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && callOverlay && callOverlay.classList.contains('call-visible')) {
        dismissCallOverlayForSession();
        hideCallOverlay();
      }
    });

    callOverlay.addEventListener('click', function(e) {
      if (e.target === callOverlay) hideCallOverlay();
    });
  }

  (function initHoverRainEffects() {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var ANIMATION_NAME = 'media-rain-fall';
    var PROFILE_SRC = 'assets/profile-cursor.png';
    var FLAG = '\uD83C\uDDE8\uD83C\uDDE6';
    var RAIN_MS = 3000;
    var SPAWN_MS = 48;
    var BURST_COUNT = 36;

    function rand(min, max) {
      return min + Math.random() * (max - min);
    }

    function pickTier(tiers) {
      var roll = Math.random();
      if (roll < 0.35) return tiers[0];
      if (roll < 0.7) return tiers[1];
      return tiers[2];
    }

    function styleDrop(drop, tier) {
      var size = rand(tier.size[0], tier.size[1]);
      var duration = rand(tier.duration[0], tier.duration[1]);
      var opacity = rand(tier.opacity[0], tier.opacity[1]);

      drop.style.left = rand(-4, window.innerWidth + 4) + 'px';
      drop.style.setProperty('--drift', rand(-48, 48) + 'px');
      drop.style.setProperty('--spin', rand(-220, 220) + 'deg');
      drop.style.setProperty('--drop-opacity', opacity.toFixed(2));
      drop.style.animationDuration = duration + 's';
      drop.style.animationDelay = rand(0, 0.45) + 's';
      drop.style.zIndex = String(tier.zIndex);

      return { size: size, duration: duration };
    }

    function createRainEffect(config) {
      var layer = null;
      var spawnTimer = null;
      var stopTimer = null;
      var cleanupTimer = null;
      var raining = false;
      var dropCount = 0;

      function getLayer() {
        if (layer) return layer;
        layer = document.createElement('div');
        layer.className = 'media-rain-layer';
        layer.setAttribute('aria-hidden', 'true');
        document.body.appendChild(layer);
        return layer;
      }

      function spawnDrop() {
        if (dropCount >= config.maxDrops) return;

        var tier = pickTier(config.tiers);
        var drop = config.buildDrop(tier, rand, styleDrop);
        getLayer().appendChild(drop);
        dropCount += 1;

        drop.addEventListener('animationend', function(e) {
          if (e.animationName !== ANIMATION_NAME) return;
          drop.remove();
          dropCount = Math.max(0, dropCount - 1);
          maybeRemoveLayer();
        });
      }

      function spawnWave(count) {
        for (var i = 0; i < count; i += 1) {
          spawnDrop();
        }
      }

      function maybeRemoveLayer() {
        if (raining || !layer || layer.childElementCount > 0) return;
        layer.classList.remove('is-active');
        var node = layer;
        layer = null;
        window.setTimeout(function() {
          node.remove();
        }, 400);
      }

      function stopSpawning() {
        raining = false;
        if (spawnTimer) {
          clearInterval(spawnTimer);
          spawnTimer = null;
        }
        if (stopTimer) {
          clearTimeout(stopTimer);
          stopTimer = null;
        }
        if (cleanupTimer) {
          clearTimeout(cleanupTimer);
        }
        cleanupTimer = setTimeout(maybeRemoveLayer, 6000);
      }

      function startRain() {
        getLayer().classList.add('is-active');
        if (cleanupTimer) {
          clearTimeout(cleanupTimer);
          cleanupTimer = null;
        }

        if (raining) {
          if (stopTimer) clearTimeout(stopTimer);
          stopTimer = setTimeout(stopSpawning, RAIN_MS);
          spawnWave(14);
          return;
        }

        raining = true;
        spawnWave(BURST_COUNT);
        spawnTimer = setInterval(function() {
          if (!raining) return;
          spawnWave(Math.random() < 0.35 ? 3 : 2);
        }, SPAWN_MS);
        stopTimer = setTimeout(stopSpawning, RAIN_MS);
      }

      document.querySelectorAll(config.trigger).forEach(function(el) {
        el.addEventListener('mouseenter', startRain);
      });
    }

    var flagTiers = [
      { size: [12, 22], duration: [1.6, 2.4], opacity: [0.55, 0.75], zIndex: 3 },
      { size: [24, 40], duration: [2.2, 3.2], opacity: [0.7, 0.88], zIndex: 2 },
      { size: [44, 76], duration: [3, 4.6], opacity: [0.82, 0.98], zIndex: 1 }
    ];

    var profileTiers = [
      { size: [20, 34], duration: [1.6, 2.4], opacity: [0.55, 0.75], zIndex: 3 },
      { size: [36, 54], duration: [2.2, 3.2], opacity: [0.7, 0.88], zIndex: 2 },
      { size: [56, 88], duration: [3, 4.6], opacity: [0.82, 0.98], zIndex: 1 }
    ];

    createRainEffect({
      trigger: '.vancouver-flag-rain',
      maxDrops: 220,
      tiers: flagTiers,
      buildDrop: function(tier, randFn, applyStyle) {
        var drop = document.createElement('span');
        drop.className = 'media-rain-drop vancouver-flag-rain-drop';
        var styled = applyStyle(drop, tier);
        drop.style.fontSize = styled.size + 'px';
        drop.textContent = FLAG;
        return drop;
      }
    });

    createRainEffect({
      trigger: '.alex-profile-rain',
      maxDrops: 180,
      tiers: profileTiers,
      buildDrop: function(tier, randFn, applyStyle) {
        var drop = document.createElement('span');
        drop.className = 'media-rain-drop alex-profile-rain-drop';
        var styled = applyStyle(drop, tier);
        drop.style.width = styled.size + 'px';
        drop.style.height = styled.size + 'px';
        var img = document.createElement('img');
        img.src = PROFILE_SRC;
        img.alt = '';
        img.decoding = 'async';
        drop.appendChild(img);
        return drop;
      }
    });
  })();

  (function initAssetLightbox() {
    var lightbox = document.getElementById('assetLightbox');
    var track = document.getElementById('assetLightboxTrack');
    var scroller = document.getElementById('assetLightboxScroller');
    var closeBtn = document.getElementById('assetLightboxClose');
    var workSwitcher = document.getElementById('assetLightboxWorkSwitcher');
    var workSwitcherTrack = document.getElementById('assetLightboxWorkSwitcherTrack');
    var workSwitcherIndicator = document.getElementById('assetLightboxWorkSwitcherIndicator');
    var caseStudyNote = document.getElementById('assetLightboxCaseStudyNote');
    var projectNav = document.getElementById('assetLightboxProjectNav');
    var projectNavPrev = document.getElementById('assetLightboxProjectNavPrev');
    var projectNavNext = document.getElementById('assetLightboxProjectNavNext');
    if (!lightbox || !track || !scroller || !closeBtn) return;

    var sheetBody = lightbox.querySelector('.project-sheet-body');
    var summary = lightbox.querySelector('.project-sheet-summary');
    var sheetTitle = document.getElementById('projectSheetTitle');
    var sheetLinks = document.getElementById('projectSheetLinks');
    var sheetDescription = document.getElementById('projectSheetDescription');
    var story = document.getElementById('projectStory');
    const mediaView = document.getElementById('projectMediaView');
    var dialog = lightbox.querySelector('[role="dialog"]');
    var pageContent = document.querySelectorAll('.layout, #fabNav, .skip-link');
    var lastFocus = null;
    var lightboxVideos = [];
    var workCarouselCards = [];
    var switcherCards = [];
    var lightboxContentSwitchTimer = null;
    var isLightboxContentSwitching = false;
    var deferLightboxPlayback = false;
    var pendingLightboxPlayback = [];
    var activeLightboxItemIndex = 0;
    var lightboxReduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var workLightboxSwitchLabels = {
      'meta-commerce-shops-cart': 'Shops: Cart',
      'square-online-checkout': 'Square: Checkout',
      'cash-app-online-ordering-profiles': 'Cash App: Ordering profiles',
      'ogilvy-experience-design': 'Ogilvy XD',
      'meta-commerce-complete-the-look': 'Shops: Complete the look',
      'f1-alexa-take-me-trackside': 'F1 Alexa',
      'whatsapp-memory': 'WhatsApp Collective Memory'
    };

    function isLightboxCurrentlyOpen() {
      return !lightbox.hidden && lightbox.classList.contains('is-open');
    }

    function getWorkLightboxSwitchLabel(card) {
      var id = getCarouselCardId(card);
      return workLightboxSwitchLabels[id] || getCarouselCardTitle(card);
    }

    function shouldShowLightboxUnmuteButton(workCard, item) {
      if (item && item.silent) return false;
      if (workCard && workCard.classList.contains('bento-card--ogilvy')) return false;
      if (item && item.label && /ogilvy/i.test(item.label)) return false;
      return true;
    }

    // Leave walkthroughs unobstructed, including on mobile and when autoplay is blocked.
    function setupWalkthrough(video) {
      video.controls = false;
      video.disablePictureInPicture = true;
      video.tabIndex = 0;
      video.setAttribute('role', 'button');
      const label = video.getAttribute('aria-label') || 'Project walkthrough';
      const sync = () => {
        video.setAttribute('aria-label', (video.paused ? 'Play ' : 'Pause ') + label);
        video.closest('.tile')?.classList.toggle('is-paused', video.paused);
      };
      function toggle() {
        if (video.paused) {
          delete video.dataset.stopped;
          video.play().catch(sync);
        } else {
          video.dataset.stopped = 'true';
          video.pause();
        }
      }
      video.addEventListener('play', sync);
      video.addEventListener('pause', sync);
      video.addEventListener('click', toggle);
      video.addEventListener('keydown', event => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        toggle();
      });
      sync();
    }

    function hideWorkLightboxSwitcher() {
      if (!workSwitcher) return;
      workSwitcher.hidden = true;
      lightbox.classList.remove('has-work-switcher');
      lightbox.classList.remove('has-project-sheet');
      summary.hidden = true;
      dialog.removeAttribute('aria-labelledby');
      if (workSwitcherIndicator) workSwitcherIndicator.hidden = true;
      hideCaseStudyLightboxNote();
      syncProjectNavZones();
    }

    function hideCaseStudyLightboxNote() {
      if (!caseStudyNote) return;
      caseStudyNote.hidden = true;
      lightbox.classList.remove('has-case-study-note');
    }

    function showCaseStudyLightboxNote(workCard) {
      if (!caseStudyNote || !isWorkCarouselCard(workCard)) {
        hideCaseStudyLightboxNote();
        return;
      }
      caseStudyNote.hidden = false;
      lightbox.classList.add('has-case-study-note');
    }

    function syncWorkSwitcherIndicator() {
      if (!workSwitcherTrack || !workSwitcherIndicator || workSwitcher.hidden) {
        if (workSwitcherIndicator) workSwitcherIndicator.hidden = true;
        return;
      }
      syncFabNavIndicator(workSwitcherTrack, workSwitcherIndicator);
    }

    // Demo steps overlap, so even a hidden step can intersect the viewport.
    function syncStudyVideo(video) {
      if (mediaView.open || video.closest('figure[aria-hidden="true"]') || video.dataset.inView === 'false') {
        video.pause();
      } else if (video.dataset.inView === 'true' && !video.dataset.stopped && isLightboxCurrentlyOpen()) {
        video.play().catch(() => {});
      }
    }

    function setupStudyDemo(demo) {
      var steps = Array.from(demo.querySelectorAll('figure[data-step]'));
      var controls = document.createElement('div');
      controls.className = 'study-controls';
      var buttons = steps.map(function(step, index) {
        var button = document.createElement('button');
        button.type = 'button';
        button.textContent = step.dataset.step;
        button.addEventListener('click', function() { selectStep(index); });
        controls.appendChild(button);
        return button;
      });

      function selectStep(selected) {
        steps.forEach(function(step, index) {
          step.inert = index !== selected;
          step.setAttribute('aria-hidden', String(index !== selected));
          buttons[index].setAttribute('aria-pressed', String(index === selected));
          step.querySelectorAll('video').forEach(syncStudyVideo);
        });
      }

      selectStep(0);
      demo.prepend(controls);
      steps.forEach((step, i) => {
        const preview = step.querySelector('.order-preview');
        if (!preview) return;
        preview.addEventListener('click', () => {
          if (preview.hasAttribute('data-next-section')) {
            const section = demo.closest('section').nextElementSibling;
            section.querySelector('h3, a').focus({ preventScroll: true });
            scrollToStudySection(section);
            return;
          }
          const next = (i + 1) % steps.length;
          selectStep(next);
          steps[next].querySelector('.order-preview').focus({ preventScroll: true });
        });
      });
    }

    function setupComparison(figure) {
      const range = figure.querySelector('input');
      const stage = figure.querySelector('.compare-stage');
      function stopHint() {
        stage.dataset.touched = 'true';
        stage.classList.remove('compare-hint');
      }
      figure.addEventListener('pointerdown', stopHint);
      figure.addEventListener('focusin', stopHint);
      function paint() {
        figure.style.setProperty('--reveal', range.value + '%');
        range.setAttribute('aria-valuetext', range.value + '% of new checkout visible');
      }
      range.addEventListener('input', () => {
        stopHint();
        figure.classList.remove('is-revealing');
        paint();
      });
      figure.querySelectorAll('[data-reveal]').forEach(button => {
        button.addEventListener('click', () => {
          stopHint();
          figure.classList.add('is-revealing');
          range.value = button.dataset.reveal;
          paint();
        });
      });
      paint();
    }

    // Keep the Block stories connected without leaving the open project sheet.
    story.addEventListener('click', event => {
      const link = event.target.closest('.study-related');
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const id = new URL(link.href).searchParams.get('project');
      const card = workCarouselCards.find(item => getCarouselCardId(item) === id);
      if (!card) return;
      event.preventDefault();
      closeBtn.focus({ preventScroll: true });
      switchWorkLightboxToCard(card);
    });

    // Reuse the six playing videos. Only wrap a phone after it clears the edge.
    function setupWeatherRow(row) {
      const phones = Array.from(row.querySelectorAll('video'));
      let stride, position = 0, frame, lastTime;
      let visible = false, hovering = false, keyboard = false, drag = null;
      let dragged = false;

      function draw() {
        position = (position % phones.length + phones.length) % phones.length;
        phones.forEach((phone, index) => {
          const shift = index - position <= -1 ? phones.length - position : -position;
          phone.style.transform = 'translate3d(' + shift * stride + 'px,0,0)';
        });
      }

      function tick(now) {
        position += Math.min(now - lastTime, 64) / 8500;
        lastTime = now;
        draw();
        frame = requestAnimationFrame(tick);
      }

      function sync() {
        cancelAnimationFrame(frame);
        if (visible && !hovering && !keyboard && !drag) {
          lastTime = performance.now();
          frame = requestAnimationFrame(tick);
        }
      }

      row.classList.add('is-looping');
      const size = new ResizeObserver(() => {
        stride = phones[0].getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap);
        draw();
      });
      size.observe(row);
      size.observe(phones[0]);
      row.addEventListener('pointerenter', e => { hovering = e.pointerType === 'mouse'; sync(); });
      row.addEventListener('pointerleave', () => { hovering = false; sync(); });
      row.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0 || !stride) return;
        dragged = false;
        drag = { x: e.clientX, start: position };
        e.target.setPointerCapture(e.pointerId);
        sync();
      });
      row.addEventListener('pointermove', e => {
        if (!drag || !e.isPrimary) return;
        const dx = drag.x - e.clientX;
        if (!dragged && Math.abs(dx) < 5) return;
        dragged = true;
        position = drag.start + dx / stride;
        draw();
      });
      row.addEventListener('lostpointercapture', () => { drag = null; sync(); });
      row.addEventListener('click', e => {
        if (dragged && e.detail) e.stopPropagation();
      }, true);
      row.addEventListener('focusin', e => {
        keyboard = e.target.matches(':focus-visible');
        if (keyboard && stride) {
          position = phones.indexOf(e.target) - (row.clientWidth - e.target.offsetWidth) / (2 * stride);
          draw();
        }
        sync();
      });
      row.addEventListener('focusout', () => { keyboard = false; sync(); });
      return {
        setVisible(on) { visible = on; sync(); },
        destroy() { size.disconnect(); cancelAnimationFrame(frame); }
      };
    }

    // Keep the original tiles in place so closing a detail preserves the scroll position.
    function expandTile(media) {
      const playing = Array.from(story.querySelectorAll('video')).filter(video => !video.paused);
      playing.forEach(video => video.pause());
      const detail = media.cloneNode(false);
      if (detail.tagName === 'VIDEO') {
        detail.controls = true;
        detail.muted = true;
        detail.removeAttribute('role');
        detail.setAttribute('aria-label', media.getAttribute('aria-label').replace(/^(Play|Pause) /, ''));
        detail.currentTime = media.currentTime;
      } else {
        detail.loading = 'eager';
      }
      mediaView.append(detail);
      mediaView.addEventListener('close', () => {
        if (detail.tagName === 'VIDEO') {
          detail.pause();
          if (detail.readyState) media.currentTime = detail.currentTime;
        }
        detail.remove();
        if (!story.contains(media) || !isLightboxCurrentlyOpen()) return;
        playing.forEach(video => {
          if (video.dataset.inView !== 'false') video.play().catch(() => {});
        });
      }, { once: true });
      mediaView.showModal();
      if (detail.tagName === 'VIDEO') detail.play().catch(() => {});
    }

    mediaView.addEventListener('click', event => {
      if (event.target === mediaView || event.target.closest('button')) mediaView.close();
    });

    function setupGallery() {
      for (const media of story.querySelectorAll('.tile > :is(img,video)')) {
        const expand = document.createElement('button');
        expand.type = 'button';
        expand.className = 'tile-expand';
        expand.setAttribute('aria-label', 'Enlarge ' + (media.alt || media.getAttribute('aria-label')));
        expand.setAttribute('aria-haspopup', 'dialog');
        expand.innerHTML = '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 3h6v6M17 3l-5.5 5.5M9 17H3v-6m0 6 5.5-5.5"/></svg>';
        expand.addEventListener('click', () => expandTile(media));
        media.parentElement.append(expand);
      }
    }

    var storyObserver, weatherLoop;
    function setupStudyMedia() {
      const videos = story.querySelectorAll('video');
      videos.forEach(setupWalkthrough);
      const slider = story.querySelector('.compare-stage');
      const comparison = story.querySelector('.checkout-verticals');
      let advance;
      let manual = false;
      function setStage(stage) {
        comparison.dataset.stage = stage;
        comparison.querySelectorAll('[data-show]').forEach(button => {
          button.setAttribute('aria-pressed', String(button.dataset.show === stage));
        });
      }
      if (comparison) {
        comparison.querySelectorAll('[data-show]').forEach(button => {
          button.addEventListener('click', () => {
            manual = true;
            clearTimeout(advance);
            setStage(button.dataset.show);
          });
        });
      }
      if (!window.IntersectionObserver || (!videos.length && !comparison)) return;
      if (lightboxReduceMotion && !story.querySelector('.project-gallery')) return;
      const weather = story.querySelector('.weather-row');
      if (weather && !lightboxReduceMotion && window.ResizeObserver) weatherLoop = setupWeatherRow(weather);
      storyObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          const media = entry.target;
          if (!story.contains(media)) return;
          const visible = entry.intersectionRatio >= .35 && isLightboxCurrentlyOpen();
          if (media === slider) {
            if (visible && !slider.dataset.touched) {
              slider.classList.add('compare-hint');
              storyObserver.unobserve(slider);
            }
          } else if (media === weather) {
            weatherLoop?.setVisible(visible);
          } else if (media === comparison) {
            clearTimeout(advance);
            if (visible && !manual && media.dataset.stage === 'start') {
              advance = setTimeout(() => {
                if (story.contains(media) && !manual) setStage('end');
              }, 1650);
            }
          } else {
            media.dataset.inView = String(visible);
            if (!lightboxReduceMotion || !visible) syncStudyVideo(media);
          }
        });
      }, { root: sheetBody, threshold: .35 });
      videos.forEach(video => storyObserver.observe(video));
      if (weatherLoop) storyObserver.observe(weather);
      if (comparison) storyObserver.observe(comparison);
      if (slider) storyObserver.observe(slider);
    }

    window.addEventListener('message', event => {
      if (event.data?.type !== 'scout-view') return;
      const frame = story.querySelector('.scout-preview iframe');
      if (!frame || event.source !== frame.contentWindow) return;
      for (const button of story.querySelectorAll('[data-scout-view]')) {
        button.setAttribute('aria-pressed', String(button.dataset.scoutView === event.data.view));
      }
    });

    const studyIndex = sheetBody.querySelector('.study-index');
    const indexList = studyIndex.firstElementChild;
    let indexTargets = [];
    let wideMedia = [];
    let railHeight = 0;
    let indexResize;
    let stopComments;

    function scrollToStudySection(section) {
      const offset = section.getBoundingClientRect().top - sheetBody.getBoundingClientRect().top;
      sheetBody.scrollTo({
        top: sheetBody.scrollTop + offset - studyIndex.offsetHeight - 24,
        behavior: lightboxReduceMotion ? 'instant' : 'smooth'
      });
    }

    function setupStudyIndex(lockedLabels, selectLocked) {
      indexList.replaceChildren();
      const sections = Array.from(story.querySelectorAll('section[data-nav]'));
      if (!sections.length && !lockedLabels) return;
      const labels = [sheetTitle.dataset.startLabel, ...(lockedLabels || sections.map(section => section.dataset.nav))];
      indexTargets = lockedLabels ? [] : [sheetTitle.parentElement, ...sections];
      wideMedia = Array.from(story.querySelectorAll('[data-wide]'));
      studyIndex.hidden = false;
      if (wideMedia.length && window.ResizeObserver) {
        indexResize = new ResizeObserver(syncStudyIndex);
        indexResize.observe(story);
        indexResize.observe(indexList);
      }
      labels.forEach((label, i) => {
        const section = i ? sections[i - 1] : sheetTitle.parentElement;
        if (i && section) section.id = 'study-section-' + i;
        const link = document.createElement('a');
        link.href = '#' + (section?.id || 'workPassword');
        link.textContent = label;
        if (lockedLabels && i) link.setAttribute('aria-label', label + ' (password required)');
        if (!i) link.setAttribute('aria-current', 'location');
        link.addEventListener('click', event => {
          event.preventDefault();
          if (selectLocked) {
            indexList.querySelector('[aria-current]')?.removeAttribute('aria-current');
            link.setAttribute('aria-current', 'location');
            selectLocked(i);
            if (i) return;
          }
          if (event.detail === 0 && section) {
            const destination = section.querySelector('h2, h3') || section;
            destination.tabIndex = -1;
            destination.focus({ preventScroll: true });
          }
          scrollToStudySection(section);
        });
        indexList.append(link);
      });
    }

    function syncStudyIndex() {
      if (!indexTargets.length) return;
      // Measure the original rail, not the floating row, to avoid toggling at its edges.
      const rail = studyIndex.getBoundingClientRect();
      const compact = studyIndex.classList.contains('is-compact');
      if (!compact) railHeight = indexList.offsetHeight;
      const overlaps = !studyIndex.offsetHeight && wideMedia.some(media => {
        const rect = media.getBoundingClientRect();
        return rect.left < rail.right + 16 && rect.bottom > rail.top - 16 &&
          rect.top < rail.top + railHeight + 16;
      });
      studyIndex.classList.toggle('is-compact', overlaps);
      const line = sheetBody.getBoundingClientRect().top + studyIndex.offsetHeight + 60;
      let i = indexTargets.length - 1;
      if (sheetBody.scrollTop + sheetBody.clientHeight < sheetBody.scrollHeight - 2) {
        while (i && indexTargets[i].getBoundingClientRect().top > line) i--;
      }
      const active = indexList.children[i];
      if (compact === overlaps && active.hasAttribute('aria-current')) return;
      indexList.querySelector('[aria-current]')?.removeAttribute('aria-current');
      active.setAttribute('aria-current', 'location');
      if (indexList.scrollWidth > indexList.clientWidth) {
        indexList.scrollLeft += active.getBoundingClientRect().left - indexList.getBoundingClientRect().left
          - (indexList.clientWidth - active.offsetWidth) / 2;
      } else {
        indexList.scrollTop = active.offsetTop - indexList.clientHeight / 2;
      }
    }
    sheetBody.addEventListener('scroll', syncStudyIndex, { passive: true });

    function setupComments(track) {
      const region = track.closest('.scout-comments');
      const cards = Array.from(track.children);
      const step = () => cards[1].offsetLeft - cards[0].offsetLeft;
      let frame, previous, position = 0, pausedUntil = 0;
      region.querySelectorAll('button').forEach((button, i) => {
        button.addEventListener('click', () => {
          const width = step();
          if (!width) return;
          const current = Math.round(track.scrollLeft / width);
          const next = (current + (i ? 1 : -1) + cards.length) % cards.length;
          track.scrollTo({ left: width * next, behavior: lightboxReduceMotion ? 'instant' : 'smooth' });
        });
      });
      if (lightboxReduceMotion || !window.IntersectionObserver) return;
      // Keep an extra viewport of cards past the seam, outside the tab order.
      const observer = new IntersectionObserver(([entry]) => {
        cancelAnimationFrame(frame);
        if (!entry.isIntersecting) return;
        if (!track.classList.contains('is-running')) {
          track.classList.add('is-running');
          cards.forEach(card => {
            const copy = card.cloneNode(true);
            copy.querySelectorAll('a').forEach(link => { link.tabIndex = -1; });
            copy.setAttribute('aria-hidden', 'true');
            track.append(copy);
          });
        }
        previous = 0;
        frame = requestAnimationFrame(move);
      }, { root: sheetBody });
      function move(time) {
        const elapsed = Math.min(time - previous, 50);
        const length = track.children[cards.length].offsetLeft - cards[0].offsetLeft;
        if (previous && length && time > pausedUntil && !region.querySelector(':focus-visible')) {
          if (Math.abs(position - track.scrollLeft) > 1) position = track.scrollLeft;
          position = (position + elapsed * .045) % length;
          track.scrollLeft = position;
        } else position = track.scrollLeft;
        previous = time;
        frame = requestAnimationFrame(move);
      }
      // Only direct interaction with the carousel should interrupt its motion.
      const pause = () => { pausedUntil = performance.now() + 4000; };
      region.addEventListener('pointerdown', pause, { passive: true });
      region.addEventListener('wheel', event => {
        if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) pause();
      }, { passive: true });
      observer.observe(track);
      return () => { observer.disconnect(); cancelAnimationFrame(frame); };
    }

    // Keep the non-exportable key in memory only. Switching projects reuses it.
    let workKey, pendingWork;
    const workMedia = new Map();

    function releaseWork() {
      pendingWork?.abort();
      pendingWork = null;
      for (const [name, url] of workMedia) {
        URL.revokeObjectURL(url);
        story.style.removeProperty('--work-' + name.split('.')[0]);
      }
      workMedia.clear();
    }

    function initialiseStudy() {
      setupStudyIndex();
      const comments = story.querySelector('.comment-track');
      if (comments) stopComments = setupComments(comments);
      story.querySelectorAll('.study-demo').forEach(setupStudyDemo);
      story.querySelectorAll('.study-compare').forEach(setupComparison);
      setupStudyMedia();
    }

    function protectStudy(id, card, template) {
      const access = document.getElementById('workAccess');
      const salt = access.dataset.workSalt;
      story.append(access.content.cloneNode(true));
      const gate = story.querySelector('.work-gate');
      const form = gate.querySelector('form');
      const input = form.querySelector('input');
      const button = form.querySelector('button');
      const status = form.querySelector('[role="status"]');
      const labels = template.dataset.sections.split('|');
      let destination = 0;
      setupStudyIndex(labels, i => {
        destination = i;
        if (!i) return;
        form.scrollIntoView({ block: 'center', behavior: lightboxReduceMotion ? 'instant' : 'smooth' });
        if (!input.hidden) input.focus({ preventScroll: true });
      });

      // Only public preview material enters the DOM before authentication.
      const frost = gate.querySelector('.work-frost');
      frost.querySelector('h3').textContent = labels[0];
      frost.querySelector('p').textContent = card.querySelector('.bento-card-desc').textContent;
      const sources = card.querySelectorAll('.bento-card-visual :is(img,video[poster],video[data-poster])');
      for (const source of Array.from(sources).slice(0, 3)) {
        const img = document.createElement('img');
        img.alt = '';
        img.src = source.dataset.poster || source.poster || source.currentSrc || source.src;
        frost.querySelector('.work-preview').append(img);
      }
      const controller = new AbortController();
      const { signal } = controller;
      pendingWork = controller;
      let bytes;

      async function unlock(event) {
        event?.preventDefault();
        if (button.disabled) return;
        if (!window.crypto?.subtle) {
          status.textContent = 'Open this page over HTTPS or localhost to unlock it.';
          return;
        }
        button.disabled = true;
        input.readOnly = true;
        input.removeAttribute('aria-invalid');
        status.textContent = workKey ? 'Loading case study…' : 'Checking password…';
        const encode = value => new TextEncoder().encode(value);
        try {
          let key = workKey;
          if (!key) {
            const secret = await crypto.subtle.importKey('raw', encode(input.value), 'PBKDF2', false, ['deriveKey']);
            key = await crypto.subtle.deriveKey({
              name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encode(salt)
            }, secret, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
          }
          if (!bytes) {
            const response = await fetch('assets/work/' + id + '.bin?v=' + salt, { signal });
            if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw Error('Missing study');
            bytes = new Uint8Array(await response.arrayBuffer());
          }
          const plain = await crypto.subtle.decrypt({
            name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: encode(id)
          }, key, bytes.subarray(12));
          if (signal.aborted) return;
          const data = JSON.parse(new TextDecoder().decode(plain));
          const types = { jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4' };
          for (const [name, value] of Object.entries(data.media)) {
            const binary = atob(value);
            const buffer = new Uint8Array(binary.length);
            for (let i = 0; i < buffer.length; i++) buffer[i] = binary.charCodeAt(i);
            const type = types[name.split('.').pop()];
            const url = URL.createObjectURL(new Blob([buffer], { type }));
            workMedia.set(name, url);
            if (type.startsWith('image/')) story.style.setProperty('--work-' + name.split('.')[0], 'url("' + url + '")');
          }
          const body = document.createElement('template');
          body.innerHTML = data.html.replace(/assets\/case-studies\/([\w.-]+)(?:\?v=\d+)?/g,
            (path, name) => workMedia.get(name) || path);
          workKey = key;
          input.value = '';
          // The overview already shows these cards before the study opens.
          if (story.querySelector('.study-impact')) body.content.querySelector('.study-impact')?.remove();
          gate.replaceWith(body.content);
          initialiseStudy();
          if (event || destination) {
            const heading = story.querySelectorAll('section[data-nav] h3')[Math.max(0, destination - 1)];
            heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
            heading.scrollIntoView({ block: 'start', behavior: lightboxReduceMotion ? 'instant' : 'smooth' });
          }
        } catch (error) {
          if (signal.aborted) return;
          const incorrect = !workKey && error.name === 'OperationError';
          form.hidden = false;
          button.disabled = false;
          input.readOnly = false;
          status.textContent = incorrect ? 'Incorrect password. Try again.' : 'Couldn’t load the case study. Please try again.';
          if (incorrect) {
            input.setAttribute('aria-invalid', 'true');
            input.select();
          } else {
            bytes = null;
            if (workKey) {
              button.hidden = false;
              input.required = false;
              button.textContent = 'Retry';
            }
          }
        }
      }
      form.addEventListener('submit', unlock);
      if (workKey) {
        input.hidden = true;
        button.hidden = true;
        form.querySelector('h3').textContent = 'Selected work';
        form.querySelector('.work-nda').hidden = true;
        unlock();
      }
    }

    // Only loopback previews can request the untracked long-form drafts.
    const localPreview = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
    let pendingDraft;
    function isDraftCard(card) {
      return localPreview && card?.dataset.sideProject &&
        new URLSearchParams(location.search).get('project')?.endsWith('-content');
    }

    async function loadSideDraft(id) {
      const { signal } = pendingDraft = new AbortController();
      story.setAttribute('aria-busy', 'true');
      try {
        const response = await fetch('.local-studies/' + id + '.html', { signal, cache: 'no-store' });
        if (!response.ok) throw Error('Missing draft');
        const draft = document.createElement('template');
        draft.innerHTML = await response.text();
        if (signal.aborted) return;
        if (!draft.content.querySelector('section[data-nav]')) throw Error('Invalid draft');
        const scout = draft.content.querySelector('.scout-preview iframe');
        if (scout) {
          const shortcuts = draft.content.querySelectorAll('[data-scout-view]');
          shortcuts.forEach(button => {
            button.disabled = true;
            button.addEventListener('click', () => {
              // The sandbox has an opaque origin. Send only the requested view.
              scout.contentWindow.postMessage({ type: 'scout-demo', view: button.dataset.scoutView }, '*');
            });
          });
          scout.addEventListener('load', () => {
            shortcuts.forEach(button => { button.disabled = false; });
          });
          scout.src = scout.dataset.src + '#' + document.documentElement.dataset.theme;
        }
        story.append(draft.content);
        initialiseStudy();
      } catch (error) {
        if (signal.aborted) return;
        const notice = document.createElement('p');
        notice.textContent = 'The local draft could not be loaded. ';
        const link = document.createElement('a');
        link.href = '?project=' + id;
        link.textContent = 'View the gallery';
        notice.append(link);
        story.append(notice);
        console.error(error);
      } finally {
        if (!signal.aborted) story.removeAttribute('aria-busy');
      }
    }

    function clearProjectContent() {
      pendingDraft?.abort();
      pendingDraft = null;
      story.removeAttribute('aria-busy');
      if (mediaView.open) mediaView.close();
      sheetBody.classList.remove('has-side-gallery');
      releaseWork();
      stopComments?.();
      stopComments = null;
      indexResize?.disconnect();
      indexResize = null;
      wideMedia = [];
      studyIndex.classList.remove('is-compact');
      indexTargets = [];
      indexList.replaceChildren();
      studyIndex.hidden = true;
      sheetTitle.parentElement.querySelector('.project-sheet-app')?.remove();
      sheetLinks.replaceChildren();
      story.replaceChildren();
    }

    function updateProjectSheet(activeCard) {
      var title = activeCard.querySelector('.bento-card-title');
      var description = activeCard.querySelector('.bento-card-desc');
      lightbox.classList.add('has-project-sheet');
      clearProjectContent();
      document.getElementById('projectSheetBadge').textContent = activeCard.dataset.sheetBadge;
      sheetTitle.dataset.startLabel = activeCard.dataset.sideProject ? 'User problem' : 'Overview';
      sheetTitle.textContent = title.innerText.replace(/\s+/g, ' ').trim();
      var activeId = getCarouselCardId(activeCard);
      var template = document.getElementById('study-' + activeId);
      const draft = isDraftCard(activeCard);
      const gallery = activeCard.dataset.sideProject && !draft;
      if (gallery) sheetBody.classList.add('has-side-gallery');
      const headline = template?.dataset.headline;
      sheetTitle.parentElement.classList.toggle('has-headline', Boolean(headline));
      if (headline) {
        const name = document.createElement('span');
        name.textContent = activeCard.dataset.sideProject
          ? activeCard.dataset.sheetBadge
          : (template.dataset.projectName || sheetTitle.textContent) + ' · ' + activeCard.dataset.sheetBadge;
        sheetTitle.replaceChildren(name, headline);
      }
      var hasFullStudy = Boolean(template && !template.hasAttribute('data-summary-only'));
      var cover = activeCard.dataset.sideProject || activeCard.dataset.brand;
      if (activeCard.classList.contains('bento-card--f1-alexa')) cover = 'f1';
      if (cover) scroller.dataset.cover = cover;
      else delete scroller.dataset.cover;
      caseStudyNote.querySelector('span').textContent = hasFullStudy ? 'Ask me about this project' : 'Reach out for case study';
      sheetDescription.hidden = hasFullStudy;
      sheetDescription.textContent = hasFullStudy ? '' : description.textContent;
      story.hidden = !template;
      if (template) {
        var content = template.content.cloneNode(true);
        const appHeader = content.querySelector('.project-sheet-app');
        const visit = activeCard.querySelector('.side-project-link:not(.side-project-read-more)');
        if (appHeader && visit && activeCard.dataset.sideProject) {
          const link = visit.cloneNode(true);
          link.setAttribute('aria-label', visit.textContent.trim());
          appHeader.appendChild(link);
        }
        if (appHeader) sheetTitle.before(appHeader);
        if (activeCard.dataset.sideProject) content.querySelector('.study-overview')?.remove();
        if (draft) content.querySelectorAll('.project-gallery, .newsletter-intro, .gallery-weather, .phone-strip, .scout-comments, .fairday-today').forEach(el => el.remove());
        if (gallery) {
          const notice = document.createElement('aside');
          notice.className = 'study-coming-soon';
          notice.textContent = 'Full case study coming soon.';
          const post = activeCard.querySelector('.side-project-read-more');
          if (post) {
            const link = post.cloneNode(false);
            link.className = 'study-post';
            link.removeAttribute('aria-label');
            link.textContent = 'Read the LinkedIn post ↗';
            notice.append(link);
          }
          content.querySelector('.study-lead').after(notice);
        }
        story.appendChild(content);
        if (template.hasAttribute('data-protected')) protectStudy(activeId, activeCard, template);
        else if (draft) loadSideDraft(activeId);
        else if (gallery) {
          setupGallery();
          initialiseStudy();
        }
        else initialiseStudy();
      }
      activeCard.querySelectorAll('.bento-card-body a').forEach(function(link) {
        sheetLinks.appendChild(link.cloneNode(true));
      });
      sheetLinks.hidden = !sheetLinks.childElementCount;
      summary.hidden = false;
      dialog.setAttribute('aria-labelledby', sheetTitle.id);
      sheetBody.scrollTop = 0;
      summary.dataset.projectId = activeId;
      var url = new URL(location.href);
      const route = draft ? activeId + '-content' : activeId;
      if (url.searchParams.get('project') !== route) {
        var switching = url.searchParams.has('project');
        url.searchParams.set('project', route);
        if (switching) history.replaceState(history.state, '', url);
        else history.pushState(Object.assign({}, history.state, { portfolioSheet: true }), '', url);
      }
    }

    function setSwitcherGroup(cards) {
      if (switcherCards === cards) return;
      switcherCards = cards;
      workSwitcher.setAttribute('aria-label', cards === sideProjectCards ? 'Side projects' : 'Selected work');
      workSwitcherTrack.replaceChildren(workSwitcherIndicator);
      workSwitcherTrack.scrollLeft = 0;
      cards.forEach(function(card) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fab-nav__link asset-lightbox-work-switcher__btn';
        btn.dataset.workCardId = getCarouselCardId(card);
        const label = document.createElement('span');
        label.className = 'fab-nav__label';
        label.textContent = getWorkLightboxSwitchLabel(card);
        btn.appendChild(label);
        btn.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          switchWorkLightboxToCard(card);
        });
        workSwitcherTrack.appendChild(btn);
      });
    }

    function updateWorkLightboxSwitcher(activeCard, preview) {
      if (!workSwitcher || !workSwitcherTrack || !activeCard) {
        hideWorkLightboxSwitcher();
        return;
      }

      setSwitcherGroup(activeCard.dataset.sideProject ? sideProjectCards : workCarouselCards);
      workSwitcher.hidden = false;
      lightbox.classList.add('has-work-switcher');

      if (!preview) updateProjectSheet(activeCard);
      var activeId = getCarouselCardId(activeCard);
      var activeBtn = null;
      workSwitcherTrack.querySelectorAll('.asset-lightbox-work-switcher__btn').forEach(function(btn) {
        var isActive = btn.dataset.workCardId === activeId;
        btn.classList.toggle('is-active', isActive);
        if (isActive) btn.setAttribute('aria-current', 'true');
        else btn.removeAttribute('aria-current');
        if (isActive) activeBtn = btn;
      });

      requestAnimationFrame(function() {
        if (workSwitcher.hidden || !activeBtn?.classList.contains('is-active')) return;
        scrollFabTrackToActive(workSwitcherTrack, activeBtn);
        syncWorkSwitcherIndicator();
      });

      showCaseStudyLightboxNote(activeCard);
      syncProjectNavZones();
    }

    function adjacentProject(direction) {
      if (!workSwitcher || workSwitcher.hidden) return null;
      const active = workSwitcherTrack.querySelector('.asset-lightbox-work-switcher__btn.is-active');
      if (!active) return null;
      const index = switcherCards.findIndex(card => getCarouselCardId(card) === active.dataset.workCardId);
      return index < 0 ? null : switcherCards[index + direction];
    }

    function syncProjectNavZones() {
      if (!projectNav || !projectNavPrev || !projectNavNext) return;

      const previous = !lightbox.hidden && adjacentProject(-1);
      const next = !lightbox.hidden && adjacentProject(1);
      projectNav.hidden = !previous && !next;
      projectNav.setAttribute('aria-hidden', String(projectNav.hidden));

      function updateZone(zone, card, label) {
        zone.hidden = zone.disabled = !card;
        zone.setAttribute('aria-label', card ? label + ' · ' + getWorkLightboxSwitchLabel(card) : label);
      }

      updateZone(projectNavPrev, previous, 'Previous project');
      updateZone(projectNavNext, next, 'Next project');
    }

    function syncLightboxContentAlignment() {
      requestAnimationFrame(function() {
        var padLeft = parseFloat(getComputedStyle(scroller).paddingLeft) || 0;
        var padRight = parseFloat(getComputedStyle(scroller).paddingRight) || 0;
        var availableWidth = scroller.clientWidth - padLeft - padRight;
        var contentWidth = track.scrollWidth;
        var overflows = contentWidth > availableWidth + 1;

        scroller.classList.toggle('is-content-overflowing', overflows);
        if (overflows) {
          scroller.scrollLeft = 0;
        }
      });
    }

    function animateLightboxContentSwap(applyContent) {
      if (lightboxReduceMotion) {
        pauseLightboxVideos();
        applyContent();
        return;
      }

      if (isLightboxContentSwitching) return;
      isLightboxContentSwitching = true;
      deferLightboxPlayback = true;
      pendingLightboxPlayback = [];
      track.classList.add('is-fading-out');

      clearTimeout(lightboxContentSwitchTimer);
      lightboxContentSwitchTimer = window.setTimeout(function() {
        pauseLightboxVideos();
        applyContent();
        requestAnimationFrame(function() {
          requestAnimationFrame(function() {
            if (!isLightboxCurrentlyOpen()) return;
            track.classList.remove('is-fading-out');
            deferLightboxPlayback = false;
            isLightboxContentSwitching = false;
            flushLightboxPlayback();
            syncLightboxContentAlignment();
            syncProjectNavZones();
          });
        });
      }, 240);
    }

    function switchWorkLightboxToCard(sourceCard) {
      if (!sourceCard || !isLightboxCurrentlyOpen() || isLightboxContentSwitching) return;
      if (sourceCard.dataset.sideProject) {
        updateWorkLightboxSwitcher(sourceCard, true);
        openSideProject(sourceCard);
        return;
      }

      var sourceVisual = sourceCard.querySelector('.bento-card-visual');
      if (!sourceVisual) return;

      var containers = getMediaContainersInVisual(sourceCard);
      if (!containers.length) return;

      // Highlight the destination immediately, then mount its story with the new media.
      updateWorkLightboxSwitcher(sourceCard, true);

      if (usesCardFramedLightbox(sourceCard)) {
        openLightboxWithGroupedVisual(sourceVisual, sourceCard, null);
        return;
      }

      openBareWorkVisualLightbox(sourceCard, containers, null);
    }

    function initWorkLightboxSwitcher() {
      var carousel = document.getElementById('workCarousel');
      if (!carousel || !workSwitcherTrack) return;

      workCarouselCards = Array.prototype.slice.call(
        carousel.querySelectorAll('.carousel-slide:not(.carousel-slide--clone) .bento-card')
      );

      window.addEventListener('resize', function() {
        if (!lightbox.classList.contains('is-open')) return;
        scrollFabTrackToActive(workSwitcherTrack, workSwitcherTrack.querySelector('.is-active'));
        syncWorkSwitcherIndicator();
        syncLightboxContentAlignment();
      });
    }

    function getMediaFromCard(card) {
      var video = card.querySelector('video');
      if (video) {
        var videoSrc = video.getAttribute('data-sheet-src') || resolveCarouselVideoSrc(video);
        if (!videoSrc) return null;
        return {
          type: 'video',
          src: videoSrc,
          poster: video.getAttribute('data-sheet-poster') || video.getAttribute('poster'),
          silent: video.hasAttribute('data-silent'),
          label: video.getAttribute('aria-label') || 'Project video',
          flow: card.classList.contains('card-stack-card--flow'),
          featured: card.classList.contains('side-project-video-trigger')
        };
      }

      var img = card.querySelector('img');
      if (!img) return null;
      var imgSrc = img.getAttribute('src') || img.getAttribute('data-src');
      if (!imgSrc) return null;
      return {
        type: 'image',
        src: imgSrc,
        label: img.getAttribute('alt') || 'Project image',
        flow: card.classList.contains('card-stack-card--flow'),
        featured: false
      };
    }

    function resolveSourceWorkVisual(visual) {
      if (!visual) return null;
      var slide = visual.closest('.carousel-slide');
      if (!slide || !slide.classList.contains('carousel-slide--clone')) return visual;

      var card = slide.querySelector('.bento-card');
      if (!card) return visual;

      var title = getCarouselCardTitle(card);
      var carousel = slide.closest('#workCarousel');
      if (!carousel || !title) return visual;

      var slides = carousel.querySelectorAll('.carousel-slide:not(.carousel-slide--clone)');
      var i = slides.length;
      while (i--) {
        var sourceCard = slides[i].querySelector('.bento-card');
        if (!sourceCard || getCarouselCardTitle(sourceCard) !== title) continue;
        var sourceVisual = sourceCard.querySelector('.bento-card-visual');
        if (sourceVisual) return sourceVisual;
      }

      return visual;
    }

    function getMediaContainersInVisual(root) {
      if (!root) return [];
      var visual = root.classList && root.classList.contains('bento-card-visual')
        ? root
        : root.querySelector('.bento-card-visual');
      if (!visual) return [];
      if (visual.querySelector('.card-stack--row')) {
        return Array.prototype.slice.call(visual.querySelectorAll('.card-stack-card'));
      }
      return Array.prototype.slice.call(visual.querySelectorAll('.phone-mockup, .video-frame'));
    }

    function usesCardFramedLightbox(card) {
      if (!card) return false;
      return !card.classList.contains('bento-card--ogilvy') && !card.classList.contains('bento-card--f1-alexa');
    }

    function isWorkCarouselCard(card) {
      return !!(card && card.closest('#workCarousel'));
    }

    function hydrateVisualVideos(sourceVisual, visualClone) {
      var srcVideos = sourceVisual.querySelectorAll('video');
      var cloneVideos = visualClone.querySelectorAll('video');

      cloneVideos.forEach(function(cloneVideo, index) {
        var label = cloneVideo.getAttribute('aria-label');
        var sourceVideo = null;

        if (label) {
          Array.prototype.forEach.call(srcVideos, function(video) {
            if (!sourceVideo && video.getAttribute('aria-label') === label) {
              sourceVideo = video;
            }
          });
        }

        if (!sourceVideo) sourceVideo = srcVideos[index];
        if (!sourceVideo) return;

        var url = resolveCarouselVideoSrc(sourceVideo);
        if (!url) return;

        prepareDesktopWalkthroughVideo(cloneVideo);
        cloneVideo.src = url;
        cloneVideo.muted = true;
        cloneVideo.loop = true;
        cloneVideo.playsInline = true;
        cloneVideo.setAttribute('playsinline', '');
        cloneVideo.removeAttribute('autoplay');
        cloneVideo.controls = false;
        bindLightboxVideoLoop(cloneVideo);
        bindMediaReadyState(cloneVideo);
      });
    }

    function prepareCardClone(sourceCard, sourceVisual) {
      var card = document.createElement('div');
      card.className = sourceCard.className + ' asset-lightbox-card-clone asset-lightbox-card-clone--visual-only';
      card.classList.remove('fade-in', 'is-card-hovered');
      card.removeAttribute('style');
      card.dataset.workCardId = getCarouselCardId(sourceCard);

      var visualClone = sourceVisual.cloneNode(true);
      var stack = visualClone.querySelector('.card-stack--interactive');
      if (stack) {
        stack.classList.remove('card-stack--interactive');
        stack.removeAttribute('role');
        stack.removeAttribute('tabindex');
        stack.removeAttribute('aria-label');
      }

      if (visualClone.classList.contains('bento-card-visual--scroll-x')) {
        visualClone.scrollLeft = 0;
      }

      card.appendChild(visualClone);
      hydrateVisualVideos(sourceVisual, card);
      hydrateClonedVisualMedia(card);
      return card;
    }

    function buildScaledCardLightboxItem(sourceCard, sourceVisual) {
      var context = document.createElement('div');
      context.className = 'work-carousel-lightbox-context carousel carousel--work';

      var slide = document.createElement('div');
      slide.className = 'carousel-slide';
      slide.appendChild(prepareCardClone(sourceCard, sourceVisual));
      context.appendChild(slide);

      var figure = document.createElement('figure');
      figure.className = 'asset-lightbox-item asset-lightbox-item--card-scale';
      figure.appendChild(context);
      return figure;
    }

    function getFocusedVideoInScaledFigure(figure, focusNode, sourceCard) {
      if (!focusNode) return figure.querySelector('video');

      var clickedContainer = focusNode.closest('.phone-mockup, .video-frame, .card-stack-card');
      if (!clickedContainer) return figure.querySelector('video');

      var sourceContainers = getMediaContainersInVisual(sourceCard);
      var index = sourceContainers.indexOf(clickedContainer);
      var cloneContainers = getMediaContainersInVisual(figure.querySelector('.asset-lightbox-card-clone'));
      if (index >= 0 && cloneContainers[index]) {
        return cloneContainers[index].querySelector('video');
      }

      return figure.querySelector('video');
    }

    function attachLightboxVideoChrome(figure) {
      var card = figure.querySelector('.asset-lightbox-card-clone');
      getMediaContainersInVisual(card).forEach(function(container) {
        var video = container.querySelector('video');
        if (!video) return;
        lightboxVideos.push(video);
      });
    }

    function revealLightbox() {
      if (document.body.classList.contains('brand-active')) clearBrandNow();
      pointerHoverIntent.suppress();
      document.documentElement.classList.add('is-asset-lightbox-open');
      lightbox.hidden = false;
      lightbox.setAttribute('aria-hidden', 'false');
      // A hidden sheet has no scroll box when updateProjectSheet runs.
      sheetBody.scrollTop = 0;
      // Resolve the transparent starting style before beginning the fade.
      lightbox.getBoundingClientRect();
      lightbox.classList.add('is-open');
      syncProjectNavZones();
      closeBtn.focus({ preventScroll: true });
      pageContent.forEach(function(el) { el.inert = true; });
    }

    function mountGroupedVisualLightbox(sourceVisual, sourceCard, focusNode) {
      track.innerHTML = '';
      activeLightboxItemIndex = 0;

      var figure = buildScaledCardLightboxItem(sourceCard, sourceVisual);
      attachLightboxVideoChrome(figure);
      track.appendChild(figure);
      scroller.scrollLeft = 0;
      scroller.scrollTop = 0;

      figure.querySelectorAll('video').forEach(function(video) {
        requestLightboxPlayback(video, 0);
      });
      if (!deferLightboxPlayback) syncLightboxContentAlignment();
      return figure;
    }

    function openLightboxWithGroupedVisual(sourceVisual, sourceCard, focusNode) {
      if (!sourceVisual || !sourceCard) return;
      var containers = getMediaContainersInVisual(sourceCard);
      if (!containers.length) return;

      var wasOpen = isLightboxCurrentlyOpen();
      var itemCount = containers.length;

      function applyGroupedVisual() {
        mountGroupedVisualLightbox(sourceVisual, sourceCard, focusNode);
        updateWorkLightboxSwitcher(sourceCard);
      }

      function trackGroupedView(action) {
        trackLightboxView(sourceCard, {
          action: action,
          layout: 'card-scale',
          itemCount: itemCount
        });
      }

      if (wasOpen) {
        animateLightboxContentSwap(function() {
          applyGroupedVisual();
          trackGroupedView('switch');
        });
        return;
      }

      pauseLightboxVideos();
      lastFocus = sourceCard.querySelector('.work-read');
      applyGroupedVisual();
      trackGroupedView('open');
      revealLightbox();
    }

    function openBareWorkVisualLightbox(sourceCard, containers, focusNode) {
      var items = [];
      containers.forEach(function(container) {
        var media = getMediaFromCard(container);
        if (media) items.push(media);
      });
      if (!items.length) return;

      if (items.length === 1 && items[0].type === 'video') {
        items[0].featured = true;
      }

      var focusIndex = 0;
      if (focusNode) {
        var clickedContainer = focusNode.closest('.phone-mockup, .video-frame, .card-stack-card');
        if (clickedContainer) {
          var index = containers.indexOf(clickedContainer);
          if (index >= 0) focusIndex = index;
        }
      }

      openLightboxWithItems(items, focusIndex, sourceCard);
    }

    function openWorkVisualLightbox(visual, focusNode) {
      var sourceVisual = resolveSourceWorkVisual(visual);
      if (!sourceVisual) return;

      var sourceCard = sourceVisual.closest('.bento-card');
      if (!sourceCard) return;

      var containers = getMediaContainersInVisual(sourceCard);
      if (!containers.length) return;

      if (usesCardFramedLightbox(sourceCard)) {
        openLightboxWithGroupedVisual(sourceVisual, sourceCard, focusNode);
        return;
      }

      openBareWorkVisualLightbox(sourceCard, containers, focusNode);
    }

    function pauseLightboxVideos() {
      weatherLoop?.destroy();
      weatherLoop = null;
      if (storyObserver) {
        storyObserver.disconnect();
        storyObserver = null;
      }
      story.querySelectorAll('video').forEach(function(video) { video.pause(); });
      lightboxVideos.forEach(function(video) {
        video.pause();
      });
      lightboxVideos = [];
    }

    function syncLightboxUnmuteButton(video, button) {
      if (!button) return;
      button.hidden = !video.muted;
      button.setAttribute('aria-pressed', video.muted ? 'false' : 'true');
    }

    function bindLightboxUnmuteButton(video, button) {
      syncLightboxUnmuteButton(video, button);

      button.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        video.muted = false;
        video.volume = 1;
        video.play().catch(function() {});
        syncLightboxUnmuteButton(video, button);
      });

      video.addEventListener('volumechange', function() {
        syncLightboxUnmuteButton(video, button);
      });
    }

    function bindLightboxVideoLoop(video) {
      video.loop = true;
      video.setAttribute('loop', '');
    }

    function playLightboxVideo(video, delayMs) {
      if (!video) return;
      var start = function() {
        video.muted = true;
        video.volume = 1;
        video.defaultMuted = true;
        bindMediaReadyState(video);

        if (video.paused || video.ended) {
          video.play().catch(function() { /* Tap to play when autoplay is restricted. */ });
        }
      };

      if (delayMs > 0) {
        window.setTimeout(start, delayMs);
      } else {
        start();
      }
    }

    function queueLightboxPlayback(video, delayMs) {
      pendingLightboxPlayback.push({ video: video, delayMs: delayMs || 0 });
    }

    function flushLightboxPlayback() {
      var queue = pendingLightboxPlayback.slice();
      pendingLightboxPlayback = [];
      queue.forEach(function(item) {
        playLightboxVideo(item.video, item.delayMs);
      });
    }

    function requestLightboxPlayback(video, delayMs) {
      if (deferLightboxPlayback) {
        queueLightboxPlayback(video, delayMs);
        return;
      }
      playLightboxVideo(video, delayMs);
    }

    function getLightboxItems() {
      return Array.prototype.slice.call(track.querySelectorAll('.asset-lightbox-item'));
    }

    function getActiveLightboxItemIndex() {
      var items = getLightboxItems();
      if (!items.length) return -1;
      if (activeLightboxItemIndex < 0 || activeLightboxItemIndex >= items.length) {
        return 0;
      }
      return activeLightboxItemIndex;
    }

    function focusLightboxItem(index, behavior) {
      var items = getLightboxItems();
      if (!items.length) return;

      index = Math.max(0, Math.min(items.length - 1, index));
      activeLightboxItemIndex = index;
      var item = items[index];

      item.scrollIntoView({
        behavior: behavior || (lightboxReduceMotion ? 'instant' : 'smooth'),
        inline: 'center',
        block: 'nearest'
      });

      lightboxVideos.forEach(function(video) {
        video.pause();
      });

      var video = item.querySelector('video');
      if (video) {
        requestLightboxPlayback(video, 0);
      }
    }

    function navigateLightboxItems(direction) {
      var items = getLightboxItems();
      if (items.length <= 1) return false;

      var currentIndex = getActiveLightboxItemIndex();
      if (currentIndex < 0) currentIndex = 0;

      var nextIndex = currentIndex + direction;
      if (nextIndex < 0 || nextIndex >= items.length) return false;

      focusLightboxItem(nextIndex);
      return true;
    }

    function navigateWorkLightboxProject(direction) {
      if (isLightboxContentSwitching) return false;
      const destination = adjacentProject(direction);
      if (!destination) return false;
      switchWorkLightboxToCard(destination);
      return true;
    }

    function handleLightboxArrowNavigation(direction) {
      if (lightbox.hidden || !lightbox.classList.contains('is-open') || isLightboxContentSwitching) return false;
      if (!navigateLightboxItems(direction)) {
        navigateWorkLightboxProject(direction);
      }
      return true;
    }

    function closeLightbox(fromHistory) {
      if (!isLightboxCurrentlyOpen()) return;
      var url = new URL(location.href);
      if (!fromHistory && url.searchParams.has('project') && lightbox.classList.contains('has-project-sheet')) {
        if (history.state && history.state.portfolioSheet) history.back();
        else {
          url.searchParams.delete('project');
          history.replaceState(history.state, '', url);
        }
      }
      clearTimeout(lightboxContentSwitchTimer);
      lightbox.classList.remove('is-open');
      releaseSheetDrag();

      function finishClose() {
        if (isLightboxCurrentlyOpen()) return;
        sheetBody.scrollTop = 0;
        lightbox.hidden = true;
        lightbox.setAttribute('aria-hidden', 'true');
        pauseLightboxVideos();
        isLightboxContentSwitching = false;
        deferLightboxPlayback = false;
        pendingLightboxPlayback = [];
        track.classList.remove('is-fading-out');
        hideWorkLightboxSwitcher();
        clearProjectContent();
        scroller.classList.remove('is-content-overflowing');
        track.innerHTML = '';
        activeLightboxItemIndex = 0;
        document.documentElement.classList.remove('is-asset-lightbox-open');
        pageContent.forEach(function(el) { el.inert = false; });
        updateFabNav();
        if (lastFocus && typeof lastFocus.focus === 'function') {
          lastFocus.focus({ preventScroll: true });
        }
        lastFocus = null;
      }

      var fade = lightbox.getAnimations().find(function(animation) {
        return animation.transitionProperty === 'opacity';
      });
      if (fade) fade.finished.then(finishClose, finishClose);
      else finishClose();
    }

    function resolveSourceStack(stackEl) {
      var slide = stackEl.closest('.carousel-slide');
      if (!slide || !slide.classList.contains('carousel-slide--clone')) return stackEl;

      var card = slide.querySelector('.bento-card, .side-project-card');
      if (!card) return stackEl;

      var title = card.querySelector('.bento-card-title');
      var titleText = title ? title.textContent.trim() : '';
      var carousel = slide.closest('.carousel');
      if (!carousel || !titleText) return stackEl;

      var sourceSlides = carousel.querySelectorAll('.carousel-slide:not(.carousel-slide--clone)');
      var i = sourceSlides.length;
      while (i--) {
        var sourceCard = sourceSlides[i].querySelector('.bento-card, .side-project-card');
        if (!sourceCard) continue;
        var sourceTitle = sourceCard.querySelector('.bento-card-title');
        if (!sourceTitle || sourceTitle.textContent.trim() !== titleText) continue;
        var sourceStack = sourceCard.querySelector('.card-stack--interactive');
        if (sourceStack) return sourceStack;
      }

      return stackEl;
    }

    function mountLightboxItems(items, focusIndex, workCard) {
      track.innerHTML = '';
      activeLightboxItemIndex = focusIndex || 0;

      items.forEach(function(item) {
        var figure = document.createElement('figure');
        figure.className = 'asset-lightbox-item' + (item.flow ? ' asset-lightbox-item--flow' : '');

        if (item.type === 'video') {
          figure.classList.add('asset-lightbox-item--video');
          if (item.featured) figure.classList.add('asset-lightbox-item--featured');

          var video = document.createElement('video');
          video.muted = true;
          video.playsInline = true;
          video.preload = 'auto';

          video.disablePictureInPicture = true;
          video.setAttribute('playsinline', '');
          video.setAttribute('disablepictureinpicture', '');
          video.setAttribute('aria-label', item.label);
          if (item.poster) video.poster = item.poster;
          setupWalkthrough(video);
          bindLightboxVideoLoop(video);
          figure.appendChild(video);
          video.src = item.src;
          bindMediaReadyState(video);
          if (shouldShowLightboxUnmuteButton(workCard, item)) {
            var unmuteBtn = document.createElement('button');
            unmuteBtn.type = 'button';
            unmuteBtn.className = 'asset-lightbox-unmute';
            unmuteBtn.setAttribute('aria-label', 'Turn on sound');
            unmuteBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><line x1="23" y1="9" x2="17" y2="15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="17" y1="9" x2="23" y2="15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Sound off</span>';
            figure.appendChild(unmuteBtn);
            bindLightboxUnmuteButton(video, unmuteBtn);
          }
          lightboxVideos.push(video);
        } else {
          var img = document.createElement('img');
          img.alt = item.label;
          img.decoding = 'async';
          if (workCard?.dataset.sideProject === 'future-proof') {
            figure.classList.add('asset-lightbox-item--cover');
          }
          figure.appendChild(img);
          img.src = item.src;
          bindMediaReadyState(img);
        }

        track.appendChild(figure);
      });

      var autoplayAllVideos = !!(workCard && workCard.classList.contains('bento-card--f1-alexa'));
      lightboxVideos.forEach(function(video, index) {
        if (autoplayAllVideos) {
          requestLightboxPlayback(video, index * 320);
        } else if (index === focusIndex) {
          requestLightboxPlayback(video, 0);
        } else {
          video.pause();
          video.preload = 'metadata';
        }
      });

      if (!deferLightboxPlayback) syncLightboxContentAlignment();

      if (items.length > 1) {
        requestAnimationFrame(function() {
          focusLightboxItem(activeLightboxItemIndex, 'instant');
        });
      }
    }

    function openLightboxWithItems(items, focusIndex, sourceCard) {
      if (!items.length) return;

      focusIndex = focusIndex || 0;
      if (focusIndex < 0) focusIndex = 0;
      if (focusIndex >= items.length) focusIndex = items.length - 1;

      var wasOpen = isLightboxCurrentlyOpen();
      var focusedItem = items[focusIndex] || items[0];

      function trackGalleryView(action) {
        if (!sourceCard) return;
        trackLightboxView(sourceCard, {
          action: action,
          layout: 'gallery',
          itemIndex: focusIndex,
          itemCount: items.length,
          mediaType: focusedItem ? focusedItem.type : 'unknown',
          mediaLabel: focusedItem ? focusedItem.label : ''
        });
      }

      function applyItems() {
        mountLightboxItems(items, focusIndex, sourceCard);

        if (isWorkCarouselCard(sourceCard) || sourceCard?.dataset.sideProject) {
          updateWorkLightboxSwitcher(sourceCard);
        } else {
          hideWorkLightboxSwitcher();
          if (sourceCard) updateProjectSheet(sourceCard);
        }
      }

      if (wasOpen) {
        animateLightboxContentSwap(function() {
          applyItems();
          trackGalleryView('switch');
        });
        return;
      }

      pauseLightboxVideos();
      lastFocus = sourceCard
        ? sourceCard.querySelector('.side-project-open, .card-stack--interactive, .work-read')
        : document.activeElement;
      if (sourceCard?.contains(document.activeElement)) lastFocus = document.activeElement;
      applyItems();
      trackGalleryView('open');

      revealLightbox();
    }

    function openLightbox(stackEl, focusCard) {
      var sourceStack = resolveSourceStack(stackEl);
      var cards = sourceStack.querySelectorAll('.card-stack-card');
      if (!cards.length) return;

      var items = [];
      cards.forEach(function(card) {
        var media = getMediaFromCard(card);
        if (media) items.push(media);
      });
      if (!items.length) return;

      var focusIndex = 0;
      if (focusCard) {
        var clickedCards = stackEl.querySelectorAll('.card-stack-card');
        var cardIndex = Array.prototype.indexOf.call(clickedCards, focusCard);
        if (cardIndex >= 0) focusIndex = cardIndex;
      }

      var workCard = sourceStack.closest('.bento-card');
      if (!workCard || !workCard.closest('#workCarousel')) workCard = null;

      openLightboxWithItems(items, focusIndex, workCard);
    }

    function openSideProject(card) {
      var visual = card.querySelector('.bento-card-visual');
      var media = getMediaFromCard(visual.querySelector('.side-project-video-trigger') || visual);
      if (media) openLightboxWithItems([media], 0, card);
    }

    function bindInteractiveStack(stackEl) {
      if (stackEl.dataset.lightboxBound === 'true') return;
      stackEl.dataset.lightboxBound = 'true';

      stackEl.addEventListener('mousedown', function(e) {
        e.stopPropagation();
      });

      stackEl.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        var card = e.target.closest('.card-stack-card');
        openLightbox(stackEl, card && stackEl.contains(card) ? card : null);
      });

      stackEl.addEventListener('keydown', function(e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        openLightbox(stackEl, null);
      });
    }

    document.querySelectorAll('.card-stack--interactive').forEach(bindInteractiveStack);

    var sideProjectCards = Array.from(document.querySelectorAll('#sideProjectsCarousel .carousel-slide:not(.carousel-slide--clone) .side-project-card'));
    sideProjectCards.forEach(function(card) {
      card.addEventListener('click', function(event) {
        if (!event.target.closest('a')) openSideProject(card);
      });
    });

    var workCarousel = document.getElementById('workCarousel');
    var workCardPointerStart = null;

    function getWorkCarouselCardFromEventTarget(target) {
      var card = target.closest('.carousel-slide .bento-card');
      if (!card || !workCarousel.contains(card)) return null;
      var slide = card.closest('.carousel-slide');
      if (!slide || slide.classList.contains('carousel-slide--clone')) return null;
      return card;
    }

    if (workCarousel) {
      workCarousel.addEventListener('pointerdown', function(e) {
        var card = getWorkCarouselCardFromEventTarget(e.target);
        if (!card) return;
        workCardPointerStart = { x: e.clientX, y: e.clientY, card: card };
      }, true);

      workCarousel.addEventListener('click', function(e) {
        if (e.target.closest('.card-stack--interactive')) return;

        var card = getWorkCarouselCardFromEventTarget(e.target);
        if (!card) return;

        var visual = card.querySelector('.bento-card-visual');
        if (!visual) return;

        if (e.detail && workCardPointerStart && workCardPointerStart.card === card) {
          var dx = Math.abs(e.clientX - workCardPointerStart.x);
          var dy = Math.abs(e.clientY - workCardPointerStart.y);
          if (dx > 10 || dy > 10) return;
        }

        e.preventDefault();
        e.stopPropagation();
        openWorkVisualLightbox(visual, e.target);
      }, true);
    }

    var handle = lightbox.querySelector('.project-sheet-handle');
    var sheetDrag = null;
    var ignoreHandleClick = false;

    function releaseSheetDrag() {
      if (!sheetDrag) return;
      var pointerId = sheetDrag.id;
      sheetDrag = null;
      lightbox.classList.remove('is-dragging-sheet');
      lightbox.style.removeProperty('--sheet-drag');
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    }

    handle.addEventListener('pointerdown', function(e) {
      if (sheetDrag || !e.isPrimary || e.button !== 0 || !isLightboxCurrentlyOpen()) return;
      ignoreHandleClick = false;
      sheetDrag = { id: e.pointerId, startY: e.clientY };
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', function(e) {
      if (!sheetDrag || sheetDrag.id !== e.pointerId) return;
      var dy = e.clientY - sheetDrag.startY;
      if (Math.abs(dy) < 5 && !ignoreHandleClick) return;
      ignoreHandleClick = true;
      lightbox.classList.add('is-dragging-sheet');
      lightbox.style.setProperty('--sheet-drag', Math.max(0, dy) + 'px');
    });

    handle.addEventListener('pointerup', function(e) {
      if (!sheetDrag || sheetDrag.id !== e.pointerId) return;
      var dismiss = e.clientY - sheetDrag.startY >= Math.min(96, dialog.clientHeight * 0.17);
      if (dismiss) {
        ignoreHandleClick = true;
        closeLightbox();
      } else {
        releaseSheetDrag();
      }
    });

    function cancelSheetDrag(e) {
      if (sheetDrag && sheetDrag.id === e.pointerId) releaseSheetDrag();
    }
    handle.addEventListener('pointercancel', cancelSheetDrag);
    handle.addEventListener('lostpointercapture', cancelSheetDrag);
    handle.addEventListener('click', function(e) {
      if (!ignoreHandleClick || e.detail === 0) closeLightbox();
      ignoreHandleClick = false;
    });

    closeBtn.addEventListener('click', function(e) {
      e.preventDefault();
      closeLightbox();
    });

    lightbox.addEventListener('click', function(e) {
      if (e.target === lightbox) closeLightbox();
    });

    document.addEventListener('keydown', function(e) {
      if (mediaView.open || lightbox.hidden || !lightbox.classList.contains('is-open')) return;

      if (e.key === 'Escape') {
        closeLightbox();
        return;
      }

      if (e.target.closest?.('.work-access, .study-index, .comment-track, .study-impact, .study-scroll, .study-compare, .checkout-verticals, .weather-row')) return;
      if (e.target.closest?.('.study-controls') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        var buttons = Array.from(e.target.parentElement.children);
        var nextIndex = buttons.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : -1);
        var nextButton = buttons[(nextIndex + buttons.length) % buttons.length];
        nextButton.focus();
        nextButton.click();
        return;
      }

      if (e.key === 'ArrowLeft') {
        if (handleLightboxArrowNavigation(-1)) {
          e.preventDefault();
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        if (handleLightboxArrowNavigation(1)) {
          e.preventDefault();
        }
      }
    });

    initWorkLightboxSwitcher();
    [projectNavPrev, projectNavNext].forEach(function(button) {
      button?.addEventListener('click', function(e) {
        e.stopPropagation();
        if (button.disabled || button.hidden || isLightboxContentSwitching) return;
        navigateWorkLightboxProject(Number(button.dataset.direction));
      });
    });

    function readProjectLocation() {
      var id = new URL(location.href).searchParams.get('project');
      var card = workCarouselCards.concat(sideProjectCards).find(function(candidate) {
        const project = getCarouselCardId(candidate);
        return project === id || (candidate.dataset.sideProject && project + '-content' === id);
      });
      if (card) {
        if (card.classList.contains('side-project-card')) openSideProject(card);
        else if (isLightboxCurrentlyOpen()) switchWorkLightboxToCard(card);
        else openWorkVisualLightbox(card.querySelector('.bento-card-visual'), card);
      } else if (isLightboxCurrentlyOpen() && lightbox.classList.contains('has-project-sheet')) {
        closeLightbox(true);
      }
    }

    window.addEventListener('popstate', readProjectLocation);
    readProjectLocation();
  })();
})();
