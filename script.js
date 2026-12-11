(() => {
  const root = document.documentElement;
  const body = document.body;
  const toggle = document.getElementById('themeToggle');
  const stored = localStorage.getItem('theme');
  const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;

  if (stored === 'light' || stored === 'dark') {
    root.setAttribute('data-theme', stored);
  } else {
    root.setAttribute('data-theme', prefersLight ? 'light' : 'dark');
  }

  /* Legacy Safari / some in-app browsers: MQL has addListener, not addEventListener — a throw here aborts the whole script (mobile intro never finishes). */
  const colorSchemeMql = window.matchMedia('(prefers-color-scheme: light)');
  function syncThemeFromSystem() {
    if (localStorage.getItem('theme') !== 'light' && localStorage.getItem('theme') !== 'dark') {
      root.setAttribute('data-theme', colorSchemeMql.matches ? 'light' : 'dark');
    }
  }
  if (typeof colorSchemeMql.addEventListener === 'function') {
    colorSchemeMql.addEventListener('change', syncThemeFromSystem);
  } else if (typeof colorSchemeMql.addListener === 'function') {
    colorSchemeMql.addListener(syncThemeFromSystem);
  }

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

  document.addEventListener('click', function(e) {
    var link = e.target.closest('a[href^="mailto:"]');
    if (!link) return;
    trackEvent('email-click', { location: getEmailClickLocation(link) });
  });

  (function initHeroEmailHoverTracking() {
    var heroEmail = document.querySelector('.hero-email-button');
    if (!heroEmail) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    heroEmail.addEventListener('mouseenter', function() {
      trackEvent('hero-email-hover', { location: 'blurb' });
    }, { passive: true });
  })();

  /* ----- Main blurb word-by-word reveal (runs early so a later error never blocks transition to full site) ----- */
  const mqMobileIntro = window.matchMedia('(max-width: 768px)');
  const reduceMotionIntro = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function finishMobileIntro() {
    root.classList.add('mobile-intro-done');
    if (mqMobileIntro.matches) {
      // One targeted layout pass after the fade — not a synthetic resize, which
      // fans out into carousel relayout, phone-scroll, footer fit, etc.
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
      root.classList.add('blurb-reveal-done');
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

  const blurbEl = document.querySelector('.main-blurb');
  const availabilityEl = document.querySelector('.main-blurb-availability');
  const availabilityTextEl = availabilityEl ? availabilityEl.querySelector('.main-blurb-availability-text') : null;
  if (blurbEl) {
    const source = blurbEl.innerHTML;
    const availabilitySource = availabilityTextEl ? availabilityTextEl.innerHTML || '' : '';
    const WORD_DELAY = 132;
    const AVAILABILITY_DELAY = 112;

    function buildRevealWords(targetEl, sourceMarkup) {
      if (!targetEl) return [];

      targetEl.innerHTML = '';
      const template = document.createElement('template');
      template.innerHTML = sourceMarkup;
      const words = [];
      let pendingSpace = false;

      function appendPendingSpace() {
        if (!pendingSpace) return;
        if (targetEl.lastChild && targetEl.lastChild.nodeName !== 'BR') {
          targetEl.appendChild(document.createTextNode(' '));
        }
        pendingSpace = false;
      }

      function appendRevealWord(text) {
        if (!text) return;
        appendPendingSpace();
        const wordEl = document.createElement('span');
        wordEl.className = 'reveal-word';
        wordEl.textContent = text;
        targetEl.appendChild(wordEl);
        words.push(wordEl);
      }

      function processNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          const segments = node.textContent.split(/(\s+)/);
          segments.forEach(function(segment) {
            if (!segment) return;
            if (/^\s+$/.test(segment)) {
              pendingSpace = !!targetEl.lastChild && targetEl.lastChild.nodeName !== 'BR';
              return;
            }
            appendRevealWord(segment);
          });
          return;
        }

        if (node.nodeType !== Node.ELEMENT_NODE) return;

        if (node.tagName === 'BR') {
          pendingSpace = false;
          targetEl.appendChild(document.createElement('br'));
          return;
        }

        if (node.classList.contains('main-blurb-break')) {
          pendingSpace = false;
          targetEl.appendChild(node.cloneNode(true));
          return;
        }

        if (node.classList.contains('blurb-name-cursor')) {
          appendPendingSpace();
          const nameEl = node.cloneNode(true);
          nameEl.classList.add('reveal-word');
          targetEl.appendChild(nameEl);
          words.push(nameEl);
          return;
        }

        if (node.classList.contains('blurb-wave')) {
          appendPendingSpace();
          const waveEl = node.cloneNode(true);
          waveEl.classList.add('reveal-word');
          targetEl.appendChild(waveEl);
          words.push(waveEl);
          return;
        }

        if (node.classList.contains('blurb-brand-word')) {
          appendPendingSpace();
          const brandEl = node.cloneNode(true);
          brandEl.classList.add('reveal-word');
          targetEl.appendChild(brandEl);
          words.push(brandEl);
          return;
        }

        if (node.classList.contains('main-blurb-availability-contact')) {
          appendPendingSpace();
          const contactEl = node.cloneNode(true);
          contactEl.classList.add('reveal-word');
          targetEl.appendChild(contactEl);
          words.push(contactEl);
          return;
        }

        Array.from(node.childNodes).forEach(processNode);
      }

      Array.from(template.content.childNodes).forEach(processNode);

      return words;
    }

    function revealWords(wordEls, delay, onComplete, onWordVisible) {
      if (!wordEls.length) {
        if (onComplete) onComplete();
        return;
      }

      var wordIndex = 0;

      function revealNextWord() {
        if (wordIndex >= wordEls.length) {
          if (onComplete) onComplete();
          return;
        }

        var currentWordIndex = wordIndex;
        var currentWord = wordEls[currentWordIndex];
        requestAnimationFrame(function() {
          currentWord.classList.add('is-visible');
          currentWord.addEventListener('transitionend', function onRevealWordSettled(e) {
            if (e.target !== currentWord) return;
            if (e.propertyName !== 'opacity' && e.propertyName !== 'transform') return;
            currentWord.removeEventListener('transitionend', onRevealWordSettled);
            currentWord.classList.add('is-settled');
          });
          if (onWordVisible) onWordVisible(currentWord, currentWordIndex);
        });

        wordIndex += 1;
        setTimeout(revealNextWord, delay);
      }

      revealNextWord();
    }

    const blurbWords = buildRevealWords(blurbEl, source);
    const availabilityWords = availabilityTextEl ? buildRevealWords(availabilityTextEl, availabilitySource) : [];

    if (availabilityEl) {
      availabilityEl.classList.remove('is-revealing');
      availabilityEl.classList.remove('is-visible');
    }
    blurbEl.classList.remove('main-blurb--loading');
    blurbEl.classList.add('main-blurb--revealing');

    function scheduleSiteReveal() {
      blurbEl.classList.remove('main-blurb--revealing');
      var contentPause = reduceMotionIntro ? 0 : (mqMobileIntro.matches ? 160 : 280);
      setTimeout(finishBlurbReveal, contentPause);
    }

    function revealAvailability() {
      if (!availabilityEl || !availabilityTextEl || !availabilitySource) {
        scheduleSiteReveal();
        return;
      }

      availabilityEl.classList.add('is-revealing');
      revealWords(
        availabilityWords,
        AVAILABILITY_DELAY,
        function() {
          availabilityEl.classList.add('is-visible');
          scheduleSiteReveal();
        }
      );
    }

    revealWords(blurbWords, WORD_DELAY, function() {
      setTimeout(revealAvailability, 120);
    });
  } else {
    finishBlurbReveal();
  }

  if (toggle) {
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const current = root.getAttribute('data-theme');
      const next = current === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      localStorage.setItem('theme', next);
    });
  }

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

    if (b.gradient) {
      body.style.background = b.gradient;
    } else {
      body.style.background = b.bg;
    }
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
    body.style.background = '';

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
  var latestDocumentPointer = { x: null, y: null };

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

  var pointerHoverIntent = (function() {
    var intentActive = false;
    var suppressedUntil = 0;
    var lastX = null;
    var lastY = null;
    var SUPPRESS_MS = 520;
    var MOVE_THRESHOLD = 4;

    function clearCarouselHovers() {
      document.querySelectorAll('.carousel-viewport').forEach(function(vp) {
        if (typeof vp._clearCarouselHover === 'function') vp._clearCarouselHover();
      });
    }

    function suppress(ms) {
      intentActive = false;
      suppressedUntil = performance.now() + (ms || SUPPRESS_MS);
      root.classList.add('pointer-hover-suppressed');
      clearCarouselHovers();
    }

    function allow() {
      if (!intentActive || performance.now() < suppressedUntil) return false;
      root.classList.remove('pointer-hover-suppressed');
      return true;
    }

    function noteMove(e) {
      if (lastX !== null && lastY !== null) {
        var dx = e.clientX - lastX;
        var dy = e.clientY - lastY;
        if (Math.abs(dx) + Math.abs(dy) >= MOVE_THRESHOLD) {
          intentActive = true;
        }
      }
      lastX = e.clientX;
      lastY = e.clientY;
      if (intentActive && performance.now() >= suppressedUntil) {
        root.classList.remove('pointer-hover-suppressed');
      }
    }

    if (canHoverFinePointer) {
      window.addEventListener('scroll', function() { suppress(); }, { passive: true });
      window.addEventListener('wheel', function() { suppress(); }, { passive: true, capture: true });
    }

    return { allow: allow, suppress: suppress, noteMove: noteMove };
  })();

  if (canHoverFinePointer) {
    document.addEventListener('mousemove', function(e) {
      latestDocumentPointer.x = e.clientX;
      latestDocumentPointer.y = e.clientY;
      pointerHoverIntent.noteMove(e);
    }, { passive: true });
  }

  function initCarouselPointerHover(carouselEl, vpEl) {
    if (!canHoverFinePointer || !carouselEl || !vpEl) return;

    var activeCard = null;
    var activeSlide = null;
    var isWorkCarousel = carouselEl.id === 'workCarousel';
    var brandIntentCard = null;
    var brandScrollSuppressedUntil = 0;

    if (isWorkCarousel && !window.__workCarouselBrandScrollGuard) {
      window.__workCarouselBrandScrollGuard = true;
      window.addEventListener('scroll', function() {
        brandScrollSuppressedUntil = performance.now() + 280;
        brandIntentCard = null;
        if (body.classList.contains('brand-active')) {
          clearBrandNow();
        }
        pointerHoverIntent.suppress(280);
      }, { passive: true });
    }

    function markBrandIntent(card) {
      if (!card) return;
      brandIntentCard = card;
    }

    function canApplyBrandTheme(card) {
      if (!isWorkCarousel || !card || !card.dataset.brand) return false;
      if (performance.now() < brandScrollSuppressedUntil) return false;
      return brandIntentCard === card;
    }

    function applyBrandForCard(card) {
      if (!canApplyBrandTheme(card)) return;
      applyBrand(card.dataset.brand);
    }

    function rememberPointer(x, y) {
      latestDocumentPointer.x = x;
      latestDocumentPointer.y = y;
    }

    function getAllCards() {
      return carouselEl.querySelectorAll('.carousel-slide .bento-card, .carousel-slide .side-project-card');
    }

    function getCardFromPoint(x, y) {
      return getCarouselCardFromPoint(carouselEl, x, y);
    }

    function setActiveCard(card, force) {
      if (!force && card && !pointerHoverIntent.allow()) return;
      if (card === activeCard) return;

      var previousCard = activeCard;

      if (activeCard) {
        activeCard.classList.remove('is-card-hovered');
      }
      if (activeSlide) activeSlide.classList.remove('is-slide-hovered');

      activeCard = card || null;
      activeSlide = card ? card.closest('.carousel-slide') : null;

      if (activeCard) activeCard.classList.add('is-card-hovered');
      if (activeSlide) activeSlide.classList.add('is-slide-hovered');

      if (isWorkCarousel) {
        if (card !== previousCard) {
          if (previousCard || body.classList.contains('brand-active')) {
            clearBrandNow();
          }
          applyBrandForCard(activeCard);
        }
      }
    }

    function syncCarouselHover() {
      if (!pointerHoverIntent.allow()) {
        clearHoverOnly();
        return;
      }
      var x = latestDocumentPointer.x;
      var y = latestDocumentPointer.y;
      if (x == null || y == null) return;
      var card = getCardFromPoint(x, y);
      if (card) {
        setActiveCard(card, true);
      }
    }

    function scheduleCarouselHoverSync() {
      syncCarouselHover();
      requestAnimationFrame(function() {
        syncCarouselHover();
        requestAnimationFrame(syncCarouselHover);
      });
      setTimeout(syncCarouselHover, 50);
      setTimeout(syncCarouselHover, 200);
    }

    function clearHoverOnly() {
      setActiveCard(null, true);
    }

    function isCarouselCard(el) {
      return el && el.closest && !!el.closest('.carousel-slide .bento-card, .carousel-slide .side-project-card');
    }

    getAllCards().forEach(function(card) {
      if (card.dataset.carouselHoverBound === 'true') return;
      card.dataset.carouselHoverBound = 'true';

      card.addEventListener('mouseenter', function(e) {
        rememberPointer(e.clientX, e.clientY);
        if (!pointerHoverIntent.allow()) return;
        brandIntentCard = null;
        setActiveCard(card, true);
        trackCarouselCardHover(card);
      }, { passive: true });

      card.addEventListener('mousemove', function(e) {
        rememberPointer(e.clientX, e.clientY);
        if (!pointerHoverIntent.allow()) return;
        markBrandIntent(card);
        setActiveCard(card, true);
        if (activeCard === card) {
          if (isWorkCarousel) {
            applyBrandForCard(card);
          }
        }
      }, { passive: true });

      card.addEventListener('mouseleave', function(e) {
        if (isCarouselCard(e.relatedTarget)) return;
        var cardRef = card;
        requestAnimationFrame(function() {
          if (cardRef.matches(':hover')) return;
          var px = latestDocumentPointer.x;
          var py = latestDocumentPointer.y;
          if (px != null && py != null && getCardFromPoint(px, py) === cardRef) return;
          if (activeCard === cardRef) setActiveCard(null, true);
        });
      });
    });

    vpEl.addEventListener('mousemove', function(e) {
      rememberPointer(e.clientX, e.clientY);
      var card = getCardFromPoint(e.clientX, e.clientY);
      if (card) markBrandIntent(card);
      syncCarouselHover();
    }, { passive: true });

    vpEl.addEventListener('mouseleave', function(e) {
      if (carouselEl.contains(e.relatedTarget)) return;
      requestAnimationFrame(function() {
        if (getCardFromPoint(latestDocumentPointer.x, latestDocumentPointer.y)) return;
        clearHoverOnly();
      });
    });

    vpEl._forceCarouselHoverSync = syncCarouselHover;
    vpEl._clearCarouselHover = clearHoverOnly;
    vpEl.addEventListener('scroll', function() {
      brandIntentCard = null;
      pointerHoverIntent.suppress();
    }, { passive: true });
    vpEl._scheduleCarouselHoverSync = scheduleCarouselHoverSync;
    vpEl._applyCurrentSlideHover = syncCarouselHover;
  }

  bindBrandHovers();

  /* ----- Intro peek: Selected Work cards visible at bottom of first viewport ----- */
  var lockedWorkPeekLayout = null;

  /* Keep the blurb a consistent distance below the header on every screen.
     The CSS --site-header-clearance is only an estimate; on some viewports the
     real header is taller, leaving the blurb cramped against it. Measure the
     actual header and drive the clearance (plus breathing room) from it. */
  var headerClearanceEl = document.querySelector('.site-header');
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
    if (isDesktopWalkthroughVideo(video)) {
      return video.getAttribute('data-src') || video.getAttribute('src') || '';
    }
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

  function playF1StackVideos(f1Card) {
    if (!f1Card) return;
    var stackVideos = f1Card.querySelectorAll('.card-stack-card video');
    if (stackVideos[0]) restartCarouselVideo(stackVideos[0]);
    if (stackVideos[1]) {
      window.setTimeout(function() {
        restartCarouselVideo(stackVideos[1]);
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
    slide.querySelectorAll('video').forEach(function(video) {
      if (!video.paused) video.pause();
    });
  }

  function ensureCarouselSlideMediaPlaying(slide) {
    if (!slide) return;
    loadCarouselSlideMedia(slide);
    resumeCarouselSlideMedia(slide);
  }

  function loadCarouselSlideMedia(slide) {
    if (!slide) return;
    slide.querySelectorAll('iframe[data-src]').forEach(function(iframe) {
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
      function tryPlayVideo() {
        video.play().then(function() {
          markMediaPlaying(getMediaLoadingContainer(video));
        }).catch(function() {
          markMediaReady(getMediaLoadingContainer(video));
        });
      }
      if (video.closest('.bento-card--f1-alexa .card-stack-card:nth-child(2)')) {
        window.setTimeout(tryPlayVideo, 320);
      } else {
        tryPlayVideo();
      }
    });
    slide.querySelectorAll('.card-stack-card img, .phone-mockup img, .video-frame img').forEach(bindCarouselImageReadyState);
  }

  function initCarousel(carousel) {
    const viewport = carousel.querySelector('.carousel-viewport');
    const slides = Array.from(viewport.querySelectorAll('.carousel-slide'));
    const heading = carousel.previousElementSibling.querySelector('h2');
    const pagination = document.createElement('div');
    pagination.className = 'project-pagination';
    pagination.setAttribute('role', 'group');
    pagination.setAttribute('aria-labelledby', heading.id);
    heading.after(pagination);
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-roledescription', 'carousel');
    viewport.setAttribute('aria-labelledby', heading.id);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let current = 0;

    function position(index) {
      return slides[index].offsetLeft - slides[0].offsetLeft;
    }

    function select(index, action) {
      index = Math.max(0, Math.min(slides.length - 1, index));
      viewport.scrollTo({ left: position(index), behavior: reducedMotion.matches ? 'instant' : 'smooth' });
      trackEvent('carousel-engagement', {
        carousel: carousel.id === 'workCarousel' ? 'work' : 'side-projects',
        slide: getCarouselCardTitle(slides[index]), action: action
      });
    }

    const buttons = slides.map(function(slide, index) {
      slide.id = carousel.id + '-project-' + (index + 1);
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-controls', slide.id);
      button.setAttribute('aria-label', 'Show ' + getCarouselCardTitle(slide));
      button.setAttribute('aria-current', String(index === 0));
      button.addEventListener('click', function() { select(index, 'pagination'); });
      pagination.appendChild(button);
      return button;
    });

    function nearestSlide(left = viewport.scrollLeft) {
      let nearest = 0;
      for (let i = 1; i < slides.length; i++) {
        if (Math.abs(position(i) - left) < Math.abs(position(nearest) - left)) nearest = i;
      }
      return nearest;
    }

    const foldCards = window.matchMedia('(min-width: 769px) and (prefers-reduced-motion: no-preference)');
    const planes = slides.map(slide => slide.querySelector('.project-card-plane'));
    let frame = 0;

    function renderCarousel() {
      frame = 0;
      const left = viewport.scrollLeft;
      const nearest = nearestSlide(left);
      if (nearest !== current) {
        buttons[current].setAttribute('aria-current', 'false');
        current = nearest;
        buttons[current].setAttribute('aria-current', 'true');
      }

      if (!foldCards.matches) {
        for (const plane of planes) {
          if (plane.style.transform) plane.style.removeProperty('transform');
        }
        return;
      }

      // The slide remains the native snap target. Only its artwork folds, so the
      // hit area, perspective and overlap can move without shifting the snap points.
      const inset = slides[0].offsetLeft;
      const width = slides[0].offsetWidth;
      if (!width) return;
      const stride = slides.length > 1 ? position(1) : width;
      const gap = Math.min(stride - width, inset * 0.1);
      const foldedWidth = Math.min(width * 0.34, inset * 0.52);
      const exposedEdge = foldedWidth * 0.43;
      const angle = 64;
      const radians = angle * Math.PI / 180;
      const scale = 0.92;
      const perspective = width * 2.6;
      const projectedWidth = width * scale * Math.cos(radians) /
        (1 + width * scale * Math.sin(radians) / perspective);

      planes.forEach(function(plane, index) {
        const distance = left - index * stride;
        if (distance <= 0) {
          if (plane.style.transform) plane.style.removeProperty('transform');
          return;
        }
        const depth = distance / stride;
        const progress = Math.min(1, depth);
        // Keep each older card one exposed edge behind the newer card.
        const setback = progress * (foldedWidth + gap) + Math.max(0, depth - 1) * exposedEdge;
        const shift = distance - setback;
        const flatten = 1 + progress * (foldedWidth / projectedWidth - 1);
        const size = 1 + progress * (scale - 1);
        plane.style.transform = 'translateX(' + shift + 'px) scaleX(' + flatten + ') ' +
          'perspective(' + perspective + 'px) rotateY(' + angle * progress + 'deg) scale(' + size + ')';
      });
    }

    function scheduleRender() {
      if (!frame) frame = requestAnimationFrame(renderCarousel);
    }

    viewport.addEventListener('scroll', scheduleRender, { passive: true });
    new ResizeObserver(scheduleRender).observe(viewport);
    foldCards.addEventListener('change', scheduleRender);
    scheduleRender();

    carousel.parentElement.addEventListener('keydown', function(event) {
      const buttonIndex = buttons.indexOf(event.target);
      if (event.target !== viewport && buttonIndex < 0) return;
      const from = buttonIndex < 0 ? current : buttonIndex;
      const destinations = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: slides.length - 1 };
      if (!(event.key in destinations)) return;
      event.preventDefault();
      const index = Math.max(0, Math.min(slides.length - 1, destinations[event.key]));
      if (buttonIndex >= 0) buttons[index].focus({ preventScroll: true });
      select(index, 'keyboard');
    });

    // Touch and trackpad gestures use the native scroller. Add grab-to-scroll for mice.
    let drag = null;
    let suppressClick = false;
    viewport.addEventListener('pointerdown', function(event) {
      suppressClick = false;
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, left: viewport.scrollLeft, lastX: event.clientX, time: event.timeStamp, velocity: 0, active: false };
    });
    viewport.addEventListener('dragstart', function(event) { event.preventDefault(); });
    viewport.addEventListener('pointermove', function(event) {
      if (!drag || event.pointerId !== drag.id) return;
      if (!(event.buttons & 1)) { endDrag(event); return; }
      const distance = drag.x - event.clientX;
      if (!drag.active && Math.abs(distance) < 6) return;
      if (!drag.active) {
        viewport.setPointerCapture(event.pointerId);
        viewport.classList.add('is-dragging');
        drag.active = true;
      }
      const elapsed = Math.max(1, event.timeStamp - drag.time);
      const speed = (drag.lastX - event.clientX) / elapsed;
      drag.velocity = elapsed > 100 ? 0 : Math.max(-3, Math.min(3, speed));
      drag.time = event.timeStamp;
      drag.lastX = event.clientX;
      viewport.scrollLeft = drag.left + distance;
    });
    function endDrag(event) {
      if (!drag || drag.id !== event.pointerId) return;
      const wasDragging = drag.active;
      const releasedMoving = event.type === 'pointerup' && event.timeStamp - drag.time < 90;
      const momentum = releasedMoving && !reducedMotion.matches ? drag.velocity * 160 : 0;
      const index = nearestSlide(viewport.scrollLeft + momentum);
      drag = null;
      viewport.classList.remove('is-dragging');
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
      if (wasDragging) {
        suppressClick = true;
        select(index, 'drag');
      }
    }
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);
    viewport.addEventListener('lostpointercapture', endDrag);
    viewport.addEventListener('click', function(event) {
      if (!suppressClick || event.detail === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = false;
    }, true);
    viewport.addEventListener('touchmove', function() { touchDidMove = true; }, { passive: true });
    initCarouselPointerHover(carousel, viewport);

    const media = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (entry.isIntersecting) ensureCarouselSlideMediaPlaying(entry.target);
        else pauseCarouselSlideMedia(entry.target);
      });
    }, { threshold: 0.05 });
    slides.forEach(function(slide) { media.observe(slide); });
  }

  document.querySelectorAll('.carousel--work').forEach(initCarousel);

  // The pagination is part of the heading height used to center the hero.
  // Measure after both carousels have inserted it, before the first word paints.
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
  var pageSections = [
    { id: 'work', label: 'Selected Work' },
    { id: 'side-projects', label: 'Side projects & prototypes', shortLabel: 'Side Projects' }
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

  function hasReachedWorkSection() {
    if (!root.classList.contains('blurb-reveal-done')) return false;
    var workHeading = document.getElementById('work');
    if (!workHeading) return false;
    return workHeading.getBoundingClientRect().top <= window.innerHeight * 0.42;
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
    var trackRect = track.getBoundingClientRect();
    var activeRect = activeEl.getBoundingClientRect();
    indicator.style.width = activeRect.width + 'px';
    indicator.style.transform = 'translate3d(' + (activeRect.left - trackRect.left) + 'px, 0, 0)';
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

  function updateFabNav() {
    if (!fabNav) return;
    var suspendedByCall = fabNav.classList.contains('fab-suspended-by-call');
    var showNav = hasReachedWorkSection();
    if (!showNav) {
      fabNav.classList.add('fab-hidden');
      fabNav.setAttribute('aria-hidden', 'true');
      if (fabNavIndicator) fabNavIndicator.hidden = true;
      fabNav.querySelectorAll('.fab-nav__link[data-section]').forEach(function(link) {
        link.classList.remove('is-active');
        link.removeAttribute('aria-current');
      });
      return;
    }

    if (!suspendedByCall) {
      fabNav.classList.remove('fab-hidden');
      fabNav.setAttribute('aria-hidden', 'false');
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

  var siteHeader = document.querySelector('.site-header');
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
    while (el && el !== document.body) {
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
      '.experience, .work-section, .main-hero, .main-marquee, .footer, .intro-screen'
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
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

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
        scrollToAnchor(target);
      });
    });
  }

  bindAnchorLinks(fabNav);
  bindAnchorLinks(document.getElementById('sidebarNav'));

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
  window.addEventListener('scroll', onScrollChrome, { passive: true });
  window.addEventListener('resize', function() {
    requestAnimationFrame(updateScrollChrome);
  });
  if (root.classList.contains('blurb-reveal-done') || !mqMobileIntro.matches) {
    updateScrollChrome();
  }

  var footerCopyright = document.querySelector('.footer-copyright');
  var footerEl = footerCopyright ? footerCopyright.closest('.footer') : null;

  function fitFooterCopyright() {
    if (!footerCopyright || !footerEl) return;
    footerCopyright.style.fontSize = '4rem';

    var footerStyle = getComputedStyle(footerEl);
    var padX = (parseFloat(footerStyle.paddingLeft) || 0) + (parseFloat(footerStyle.paddingRight) || 0);
    var available = footerEl.clientWidth - padX;
    if (!available) return;

    var size = parseFloat(getComputedStyle(footerCopyright).fontSize) || 64;
    var textWidth = footerCopyright.scrollWidth;
    if (!textWidth) return;

    size *= available / textWidth;
    footerCopyright.style.fontSize = size + 'px';

    // One refinement pass after layout settles
    requestAnimationFrame(function() {
      var refined = parseFloat(getComputedStyle(footerCopyright).fontSize) || size;
      var measured = footerCopyright.scrollWidth;
      if (measured > 0) {
        footerCopyright.style.fontSize = (refined * (available / measured)) + 'px';
      }
    });
  }

  function bootFooterFit() {
    fitFooterCopyright();
    window.addEventListener('resize', function() {
      requestAnimationFrame(fitFooterCopyright);
    });
    window.addEventListener('load', fitFooterCopyright);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(fitFooterCopyright);
    }
  }

  if (mqMobileIntro.matches && !root.classList.contains('blurb-reveal-done')) {
    window.addEventListener('blurb-reveal-complete', function() {
      setTimeout(bootFooterFit, 1100);
    }, { once: true });
  } else {
    bootFooterFit();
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

  function showCallOverlay() {
    if (!callOverlay) return;
    if (isCallOverlayDismissedForSession()) return;
    // Allow re-showing; only block if already visible.
    if (callOverlay.classList.contains('call-visible')) return;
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
    callOverlay.hidden = false;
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

        if (typeof IntersectionObserver !== 'undefined' && footerEl) {
          var footerBottomObserver = new IntersectionObserver(function(entries) {
            entries.forEach(function(entry) {
              if (entry.isIntersecting) maybeShowAtBottom();
            });
          }, { root: null, rootMargin: '0px 0px 120px 0px', threshold: 0 });
          footerBottomObserver.observe(footerEl);
        }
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

  (function initBlurbNameCursor() {
    if (!window.matchMedia('(hover: hover)').matches) return;

    var follower = document.getElementById('blurbNameCursorFollower');
    if (!follower) return;

    var active = false;
    var rafId = null;
    var x = 0;
    var y = 0;
    var targetSelector = '.blurb-name-cursor, .blurb-wave';

    function isTarget(node) {
      return !!(node && node.closest && node.closest(targetSelector));
    }

    function setPosition(clientX, clientY) {
      x = clientX;
      y = clientY;
      if (rafId) return;
      rafId = requestAnimationFrame(function() {
        follower.style.left = x + 'px';
        follower.style.top = y + 'px';
        rafId = null;
      });
    }

    function show(clientX, clientY) {
      active = true;
      follower.hidden = false;
      follower.classList.add('is-visible');
      setPosition(clientX, clientY);
    }

    function hide() {
      active = false;
      follower.classList.remove('is-visible');
      follower.hidden = true;
    }

    document.addEventListener('mouseover', function(e) {
      if (!isTarget(e.target)) return;
      show(e.clientX, e.clientY);
    });

    document.addEventListener('mouseout', function(e) {
      if (!isTarget(e.target)) return;
      var related = e.relatedTarget;
      if (isTarget(related)) return;
      hide();
    });

    document.addEventListener('mousemove', function(e) {
      if (!active) return;
      setPosition(e.clientX, e.clientY);
    });
  })();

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
    var projectNavPill = document.getElementById('assetLightboxProjectNavPill');
    if (!lightbox || !track || !scroller || !closeBtn) return;

    var sheetBody = lightbox.querySelector('.project-sheet-body');
    var summary = lightbox.querySelector('.project-sheet-summary');
    var sheetTitle = document.getElementById('projectSheetTitle');
    var sheetDescription = document.getElementById('projectSheetDescription');
    var dialog = lightbox.querySelector('[role="dialog"]');
    var pageContent = document.querySelectorAll('.layout, #fabNav');
    var lastFocus = null;
    var lightboxVideos = [];
    var workCarouselCards = [];
    var lightboxContentSwitchTimer = null;
    var isLightboxContentSwitching = false;
    var deferLightboxPlayback = false;
    var pendingLightboxPlayback = [];
    var activeLightboxItemIndex = 0;
    var lightboxReduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var projectNavPillRafId = null;
    var projectNavPillX = 0;
    var projectNavPillY = 0;
    var projectNavPillActiveZone = null;
    var projectNavSupportsHover = window.matchMedia('(hover: hover)').matches;
    var projectNavPillHost = null;
    var projectNavPillAnchor = null;

    function ensureProjectNavPillHost() {
      if (projectNavPillHost) return;

      projectNavPillHost = document.getElementById('assetLightboxProjectNavPillHost');
      if (!projectNavPillHost || !projectNavPill) return;

      projectNavPillAnchor = {
        parent: lightbox,
        nextSibling: null
      };
    }

    function ensureProjectNavPillPortaled() {
      ensureProjectNavPillHost();
      if (!projectNavPillHost) return;
      if (projectNavPillHost.parentElement !== document.body) {
        document.body.appendChild(projectNavPillHost);
      }
    }

    function restoreProjectNavPillHome() {
      if (!projectNavPillHost || !projectNavPillAnchor || !projectNavPillAnchor.parent) return;
      hideProjectNavPill();
      if (projectNavPillHost.parentElement === document.body) {
        if (projectNavPillAnchor.nextSibling) {
          projectNavPillAnchor.parent.insertBefore(projectNavPillHost, projectNavPillAnchor.nextSibling);
        } else {
          projectNavPillAnchor.parent.appendChild(projectNavPillHost);
        }
      }
    }

    function getProjectNavPillPositionTarget() {
      return projectNavPillHost || projectNavPill;
    }

    var workLightboxSwitchLabels = {
      'meta-commerce-shops-cart': 'Shops: Cart',
      'square-online-checkout': 'Square: Checkout',
      'cash-app-online-ordering-profiles': 'Cash App: Ordering profiles',
      'ogilvy-experience-design': 'Ogilvy XD',
      'meta-commerce-complete-the-look': 'Shops: Complete the look',
      'f1-alexa-take-me-trackside': 'F1 Alexa'
    };

    function isLightboxCurrentlyOpen() {
      return !lightbox.hidden && lightbox.classList.contains('is-open');
    }

    function getWorkLightboxSwitchLabel(card) {
      var id = getCarouselCardId(card);
      return workLightboxSwitchLabels[id] || getCarouselCardTitle(card);
    }

    function shouldShowLightboxUnmuteButton(workCard, item) {
      if (workCard && workCard.classList.contains('bento-card--ogilvy')) return false;
      if (item && item.label && /ogilvy/i.test(item.label)) return false;
      return true;
    }

    function shouldUseLightboxNativeControls(workCard) {
      return !(workCard && (workCard.classList.contains('bento-card--f1-alexa') || workCard.classList.contains('bento-card--ogilvy')));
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

    function updateProjectSheet(activeCard) {
      var title = activeCard.querySelector('.bento-card-title');
      var description = activeCard.querySelector('.bento-card-desc');
      lightbox.classList.add('has-project-sheet');
      var links = document.getElementById('projectSheetLinks');
      document.getElementById('projectSheetBadge').textContent = activeCard.dataset.sheetBadge;
      links.replaceChildren();
      activeCard.querySelectorAll('.bento-card-body a').forEach(function(link) {
        links.appendChild(link.cloneNode(true));
      });
      links.hidden = !links.childElementCount;
      sheetTitle.textContent = title.innerText.replace(/\s+/g, ' ').trim();
      sheetDescription.textContent = description.textContent;
      summary.hidden = false;
      dialog.setAttribute('aria-labelledby', sheetTitle.id);
      sheetBody.scrollTop = 0;
      var activeId = getCarouselCardId(activeCard);
      var url = new URL(location.href);
      if (url.searchParams.get('project') !== activeId) {
        var switching = url.searchParams.has('project');
        url.searchParams.set('project', activeId);
        if (switching) history.replaceState(history.state, '', url);
        else history.pushState(Object.assign({}, history.state, { portfolioSheet: true }), '', url);
      }
    }

    function updateWorkLightboxSwitcher(activeCard) {
      if (!workSwitcher || !workSwitcherTrack || !activeCard) {
        hideWorkLightboxSwitcher();
        return;
      }

      workSwitcher.hidden = false;
      lightbox.classList.add('has-work-switcher');

      updateProjectSheet(activeCard);
      var activeId = getCarouselCardId(activeCard);
      var activeBtn = null;
      workSwitcherTrack.querySelectorAll('.asset-lightbox-work-switcher__btn').forEach(function(btn) {
        var isActive = btn.dataset.workCardId === activeId;
        btn.classList.toggle('is-active', isActive);
        if (isActive) activeBtn = btn;
      });

      if (activeBtn) {
        scrollFabTrackToActive(workSwitcherTrack, activeBtn);
      }

      requestAnimationFrame(function() {
        syncWorkSwitcherIndicator();
      });

      showCaseStudyLightboxNote(activeCard);
      syncProjectNavZones();
    }

    function getWorkLightboxProjectState() {
      if (!workCarouselCards.length || !workSwitcher || workSwitcher.hidden) return null;

      var activeBtn = workSwitcherTrack.querySelector('.asset-lightbox-work-switcher__btn.is-active');
      if (!activeBtn) return null;

      var activeId = activeBtn.dataset.workCardId;
      var currentIndex = -1;

      workCarouselCards.forEach(function(card, index) {
        if (getCarouselCardId(card) === activeId) currentIndex = index;
      });

      if (currentIndex < 0) return null;

      return {
        currentIndex: currentIndex,
        total: workCarouselCards.length
      };
    }

    function hideProjectNavPill() {
      projectNavPillActiveZone = null;
      if (projectNavPillHost) projectNavPillHost.hidden = true;
      if (!projectNavPill) return;
      projectNavPill.classList.remove('is-visible');
      projectNavPill.innerHTML = '';
      if (projectNavPrev) projectNavPrev.classList.remove('is-zone-hovered');
      if (projectNavNext) projectNavNext.classList.remove('is-zone-hovered');
    }

    function isPointerNearCloseButton(clientX, clientY) {
      if (!closeBtn) return false;
      var rect = closeBtn.getBoundingClientRect();
      var pad = 18;
      return (
        clientX >= rect.left - pad &&
        clientX <= rect.right + pad &&
        clientY >= rect.top - pad &&
        clientY <= rect.bottom + pad
      );
    }

    function shouldSuppressProjectNavHover(zone, clientX, clientY) {
      return zone === projectNavNext && isPointerNearCloseButton(clientX, clientY);
    }

    var projectNavArrowPrev = '<span class="asset-lightbox-project-nav__pill-arrow" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
    var projectNavArrowNext = '<span class="asset-lightbox-project-nav__pill-arrow" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

    var projectNavPillHostPadding = 36;

    function setProjectNavPillPosition(clientX, clientY) {
      var positionTarget = getProjectNavPillPositionTarget();
      if (!positionTarget) return;
      projectNavPillX = clientX;
      projectNavPillY = clientY;
      if (projectNavPillRafId) return;
      projectNavPillRafId = requestAnimationFrame(function() {
        var halfW = projectNavPill ? projectNavPill.offsetWidth / 2 : 0;
        var halfH = projectNavPill ? projectNavPill.offsetHeight / 2 : 0;
        positionTarget.style.left = (projectNavPillX - halfW - projectNavPillHostPadding) + 'px';
        positionTarget.style.top = (projectNavPillY - halfH - projectNavPillHostPadding) + 'px';
        projectNavPillRafId = null;
      });
    }

    function showProjectNavPill(zone, label, direction, clientX, clientY) {
      if (!projectNavPill || !projectNavSupportsHover || isLightboxContentSwitching) return;
      ensureProjectNavPillPortaled();
      projectNavPillActiveZone = zone;
      if (direction < 0) {
        projectNavPill.innerHTML = projectNavArrowPrev + '<span class="asset-lightbox-project-nav__pill-label">' + label + '</span>';
      } else {
        projectNavPill.innerHTML = '<span class="asset-lightbox-project-nav__pill-label">' + label + '</span>' + projectNavArrowNext;
      }
      if (projectNavPillHost) {
        projectNavPillHost.hidden = false;
        projectNavPillHost.setAttribute('aria-hidden', 'false');
      }
      projectNavPill.classList.add('is-visible');
      setProjectNavPillPosition(clientX, clientY);
      requestAnimationFrame(function() {
        setProjectNavPillPosition(clientX, clientY);
      });
    }

    function syncProjectNavZones() {
      if (!projectNav || !projectNavPrev || !projectNavNext) return;

      var state = getWorkLightboxProjectState();

      if (!state || lightbox.hidden) {
        projectNav.hidden = true;
        projectNav.setAttribute('aria-hidden', 'true');
        projectNavPrev.hidden = true;
        projectNavNext.hidden = true;
        hideProjectNavPill();
        return;
      }

      var hasPrev = state.currentIndex > 0;
      var hasNext = state.currentIndex < state.total - 1;

      projectNav.hidden = !(hasPrev || hasNext);
      projectNav.setAttribute('aria-hidden', projectNav.hidden ? 'true' : 'false');
      projectNavPrev.hidden = !hasPrev;
      projectNavPrev.disabled = !hasPrev;
      projectNavNext.hidden = !hasNext;
      projectNavNext.disabled = !hasNext;

      if (!hasPrev && projectNavPillActiveZone === projectNavPrev) hideProjectNavPill();
      if (!hasNext && projectNavPillActiveZone === projectNavNext) hideProjectNavPill();
    }

    function bindProjectNavZone(zone, label, direction) {
      if (!zone) return;

      zone.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        if (zone.disabled || zone.hidden || isLightboxContentSwitching) return;
        var navDirection = parseInt(zone.dataset.direction, 10);
        if (!navDirection) return;
        if (navigateWorkLightboxProject(navDirection)) {
          hideProjectNavPill();
        }
      });

      if (!projectNavSupportsHover) return;

      zone.addEventListener('pointerenter', function(e) {
        if (zone.disabled || zone.hidden || isLightboxContentSwitching) return;
        if (shouldSuppressProjectNavHover(zone, e.clientX, e.clientY)) return;
        showProjectNavPill(zone, label, direction, e.clientX, e.clientY);
      });

      zone.addEventListener('pointermove', function(e) {
        if (shouldSuppressProjectNavHover(zone, e.clientX, e.clientY)) {
          if (projectNavPillActiveZone === zone) hideProjectNavPill();
          return;
        }
        if (projectNavPillActiveZone !== zone || zone.disabled || zone.hidden || isLightboxContentSwitching) return;
        setProjectNavPillPosition(e.clientX, e.clientY);
      });

      zone.addEventListener('pointerleave', function() {
        if (projectNavPillActiveZone === zone) hideProjectNavPill();
      });
    }

    function initProjectNavZones() {
      if (!projectNav) return;
      bindProjectNavZone(projectNavPrev, 'Previous project', -1);
      bindProjectNavZone(projectNavNext, 'Next project', 1);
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
      hideProjectNavPill();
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

      var sourceVisual = sourceCard.querySelector('.bento-card-visual');
      if (!sourceVisual) return;

      var containers = getMediaContainersInVisual(sourceCard);
      if (!containers.length) return;

      updateWorkLightboxSwitcher(sourceCard);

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

      workCarouselCards.forEach(function(card) {
        var stack = card.querySelector('.card-stack--interactive');
        card.tabIndex = stack ? -1 : 0;
        if (!stack) {
          card.setAttribute('role', 'button');
          card.setAttribute('aria-haspopup', 'dialog');
          card.addEventListener('keydown', function(e) {
            if (e.target !== card || (e.key !== 'Enter' && e.key !== ' ')) return;
            e.preventDefault();
            openWorkVisualLightbox(card.querySelector('.bento-card-visual'), card);
          });
        }
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fab-nav__link asset-lightbox-work-switcher__btn';
        btn.dataset.workCardId = getCarouselCardId(card);
        btn.innerHTML = '<span class="fab-nav__label">' + getWorkLightboxSwitchLabel(card) + '</span>';
        btn.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          switchWorkLightboxToCard(card);
        });
        workSwitcherTrack.appendChild(btn);
      });

      if (workSwitcherTrack) {
        workSwitcherTrack.addEventListener('scroll', syncWorkSwitcherIndicator, { passive: true });
      }

      window.addEventListener('resize', function() {
        if (!lightbox.classList.contains('is-open')) return;
        syncWorkSwitcherIndicator();
        syncLightboxContentAlignment();
      });
    }

    function getMediaFromCard(card) {
      var video = card.querySelector('video');
      if (video) {
        var videoSrc = resolveCarouselVideoSrc(video) || video.getAttribute('src') || video.getAttribute('data-src');
        if (!videoSrc) return null;
        return {
          type: 'video',
          src: videoSrc,
          poster: video.getAttribute('poster'),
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

    function resolveLightboxVideoSrc(video) {
      if (!video) return '';
      if (video.closest('.phone-mockup--desktop-walkthrough')) {
        return video.getAttribute('data-src') || video.getAttribute('src') || '';
      }
      return resolveCarouselVideoSrc(video) || video.getAttribute('src') || video.getAttribute('data-src') || '';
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

        var url = resolveLightboxVideoSrc(sourceVideo);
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
      document.documentElement.classList.add('is-asset-lightbox-open');
      lightbox.hidden = false;
      lightbox.setAttribute('aria-hidden', 'false');
      ensureProjectNavPillPortaled();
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
      lastFocus = sourceCard;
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
          video.play().catch(function(error) {
            if (error.name === 'NotAllowedError') video.controls = true;
          });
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
      if (!workCarouselCards.length || workSwitcher.hidden || isLightboxContentSwitching) return false;

      var activeBtn = workSwitcherTrack.querySelector('.asset-lightbox-work-switcher__btn.is-active');
      if (!activeBtn) return false;

      var activeId = activeBtn.dataset.workCardId;
      var currentIndex = -1;

      workCarouselCards.forEach(function(card, index) {
        if (getCarouselCardId(card) === activeId) currentIndex = index;
      });

      if (currentIndex < 0) return false;

      var nextIndex = currentIndex + direction;
      if (nextIndex < 0 || nextIndex >= workCarouselCards.length) return false;

      switchWorkLightboxToCard(workCarouselCards[nextIndex]);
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
      hideProjectNavPill();
      lightbox.classList.remove('is-open');
      releaseSheetDrag();

      function finishClose() {
        if (isLightboxCurrentlyOpen()) return;
        lightbox.hidden = true;
        lightbox.setAttribute('aria-hidden', 'true');
        pauseLightboxVideos();
        isLightboxContentSwitching = false;
        deferLightboxPlayback = false;
        pendingLightboxPlayback = [];
        track.classList.remove('is-fading-out');
        hideWorkLightboxSwitcher();
        restoreProjectNavPillHome();
        scroller.classList.remove('is-content-overflowing');
        track.innerHTML = '';
        activeLightboxItemIndex = 0;
        document.documentElement.classList.remove('is-asset-lightbox-open');
        pageContent.forEach(function(el) { el.inert = false; });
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
          video.controls = shouldUseLightboxNativeControls(workCard);
          video.disablePictureInPicture = true;
          video.setAttribute('playsinline', '');
          video.setAttribute('disablepictureinpicture', '');
          video.setAttribute('aria-label', item.label);
          if (item.poster) video.poster = item.poster;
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

        if (sourceCard && sourceCard.closest('#workCarousel')) {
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
      lastFocus = sourceCard ? sourceCard.querySelector('.side-project-open') || sourceCard : document.activeElement;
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

    var sideProjectCards = Array.from(document.querySelectorAll('#sideProjectsCarousel .side-project-card'));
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

        if (workCardPointerStart && workCardPointerStart.card === card) {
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
      if (lightbox.hidden || !lightbox.classList.contains('is-open')) return;

      if (e.key === 'Escape') {
        closeLightbox();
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
    ensureProjectNavPillHost();
    initProjectNavZones();

    function readProjectLocation() {
      var id = new URL(location.href).searchParams.get('project');
      var card = workCarouselCards.concat(sideProjectCards).find(function(candidate) { return getCarouselCardId(candidate) === id; });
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
