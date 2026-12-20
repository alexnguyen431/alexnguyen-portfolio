// Play the walk-in once. The extracted last frame covers reduced motion and playback failures.
(() => {
  const scene = document.querySelector('.about-room');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!scene || reduced.matches || !window.IntersectionObserver) return;

  const video = document.createElement('video');
  // Mobile decodes just one composited movie, with no WebGL texture or
  // per-frame canvas rendering. Keep the native layer visible through the last frame.
  const nativeMovie = matchMedia('(pointer: coarse), (max-width: 959px)').matches;
  const canvas = nativeMovie ? null : document.createElement('canvas');
  video.muted = true;
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.preload = 'auto';

  function ease(time, start, end) {
    const t = Math.min(1, Math.max(0, (time - start) / (end - start)));
    return t * t * (3 - 2 * t);
  }

  // The left half of the silent MP4 holds premultiplied colour and the right
  // half holds opacity. This keeps the shoes and shadows on either theme.
  function compositor() {
    const gl = canvas.getContext('webgl', {
      alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true,
      antialias: false, depth: false
    });
    if (!gl) return;
    const program = gl.createProgram();
    function shader(type, source) {
      const part = gl.createShader(type);
      gl.shaderSource(part, source);
      gl.compileShader(part);
      gl.attachShader(program, part);
      gl.deleteShader(part);
    }
    shader(gl.VERTEX_SHADER, `
      attribute vec2 position;
      varying vec2 uv;
      void main() {
        gl_Position = vec4(position, 0., 1.);
        uv = (position * vec2(1., -1.) + 1.) * .5;
      }
    `);
    shader(gl.FRAGMENT_SHADER, `
      precision highp float;
      uniform sampler2D film;
      uniform vec2 gutter;
      uniform float crown;
      uniform bool night;
      varying vec2 uv;

      float coverage(vec2 point) {
        float a = texture2D(film, point + vec2(.5, 0.)).g;
        return clamp((a - .016) / .968, 0., 1.);
      }

      void main() {
        float x = uv.x * (1. + gutter.x);
        if (x > .4) {
          x -= gutter.y;
          if (x <= .4 || x >= 1.) { gl_FragColor = vec4(0.); return; }
        }
        vec2 point = vec2(x * .5, uv.y);
        vec3 rgb = texture2D(film, point).rgb;
        float a = coverage(point);
        if (night && a > .01) {
          // Lift the existing highlights in the hair, independently of the
          // outline. Keep the jacket, face and chair out of the light.
          float level = rgb.g / a;
          float hair = 1. - smoothstep(.018, .097, uv.y - crown);
          float highlight = smoothstep(.035, .215, level)
                          * (1. - smoothstep(.235, .43, level));
          rgb += a * hair * highlight * vec3(.061, .068, .084);
        }
        gl_FragColor = vec4(min(rgb, vec3(a)), a);
      }
    `);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // On wide displays, move the first step out to the viewport edge while
    // the chair stays fixed. The gap closes before Alex reaches the chair.
    const gutter = gl.getUniformLocation(program, 'gutter');
    const night = gl.getUniformLocation(program, 'night');
    const crown = gl.getUniformLocation(program, 'crown');
    const box = canvas.getBoundingClientRect();
    const extra = Math.max(0, (document.documentElement.clientWidth - box.right) / box.width);
    canvas.style.width = box.width * (1 + extra) / scene.getBoundingClientRect().width * 100 + '%';
    canvas.width = Math.min(4096, Math.round(video.videoWidth / 2 * (1 + extra)));
    canvas.height = video.videoHeight;
    gl.viewport(0, 0, canvas.width, canvas.height);
    // The texture keeps the final frame after we release the video decoder.
    // Re-light that frame on a theme change without replaying the walk.
    const root = document.documentElement;
    function relight() {
      gl.uniform1i(night, root.dataset.theme === 'dark' ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    themeObserver = new MutationObserver(relight);
    themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return time => {
      // Follow the height of the head as Alex lowers into the chair,
      // leans back and settles. All positions are fractions of frame height.
      gl.uniform1f(crown, .078 + .31 * ease(time, 2.94, 4.1)
        - .07 * ease(time, 4.1, 4.8) + .022 * ease(time, 5.1, 6.2));
      const remaining = Math.max(0, 1 - time / 1.4);
      gl.uniform2f(gutter, extra, extra * remaining * remaining);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      relight();
    };
  }

  let draw, callback, timeout, themeObserver, finished = false;
  let inView = false, playing = false, attempt = 0;
  let delayTimer, delayStart, remainingDelay = 1000;
  const nativeFrames = typeof video.requestVideoFrameCallback === 'function';

  const viewport = nativeMovie && window.visualViewport;
  const movieURL = () => document.documentElement.dataset.theme === 'dark'
    ? 'assets/about/entrance-dark.mp4?v=5'
    : 'assets/about/entrance-light.mp4?v=5';
  let frozen, zooming = false, resumeTime = 0, restoreTimer;
  let settled = false;

  // Both native encodes run at 24 fps. Pause on the last presented frame,
  // before the platform can tear down its playback layer at end of stream.
  function settleNative() {
    if (finished || settled || zooming) return;
    settled = true;
    pause();
    if (!inView || document.hidden) retireNative();
  }

  function watchNativeEnd(now, metadata) {
    callback = null;
    if (!playing || settled) return;
    const time = metadata?.mediaTime ?? video.currentTime;
    if (time >= video.duration - 1 / 24 - .001) {
      settleNative();
      return;
    }
    callback = nativeFrames
      ? video.requestVideoFrameCallback(watchNativeEnd)
      : requestAnimationFrame(watchNativeEnd);
  }

  // Only replace the paused layer when it is offscreen or a pinch needs
  // the decoder released. This never runs as part of visible playback.
  function retireNative() {
    const captured = video.readyState >= 2 && holdFrame(video.videoWidth, video.videoHeight);
    finish(null, captured);
  }

  function clearFreeze() {
    if (!frozen) return;
    frozen.remove();
    frozen.width = frozen.height = 0;
    frozen = null;
  }

  function holdFrame(width, height) {
    frozen = document.createElement('canvas');
    frozen.className = 'about-freeze';
    frozen.width = width;
    frozen.height = height;
    try {
      const ctx = frozen.getContext('2d', { alpha: false, willReadFrequently: true });
      ctx.drawImage(video, 0, 0, width, height);
      scene.append(frozen);
      return true;
    } catch {
      clearFreeze();
      return false;
    }
  }

  function releaseVideo() {
    video.remove();
    video.removeAttribute('src');
    video.load();
  }

  // Pinch zoom is browser-native. Take the playing video out of the
  // compositor before magnification, keeping one bounded frame in its place.
  function freezeForZoom() {
    if (finished || zooming) return;
    if (settled) return retireNative();
    zooming = true;
    pause();
    if (!video.hasAttribute('src')) return;
    resumeTime = video.currentTime;
    if (!frozen && video.readyState >= 2 && scene.classList.contains('is-playing')) {
      if (!holdFrame(1056, 704)) return finish();
    }
    releaseVideo();
  }

  function checkZoom() {
    clearTimeout(restoreTimer);
    if (viewport.scale > 1.01) return freezeForZoom();
    if (!zooming) return;
    restoreTimer = setTimeout(() => {
      if (finished || viewport.scale > 1.01) return;
      zooming = false;
      onVisibility();
    }, 200);
  }

  function onPinch(event) {
    if (event.touches.length > 1 && inView) {
      clearTimeout(restoreTimer);
      freezeForZoom();
    }
  }

  function showFallback() {
    themeObserver?.disconnect();
    scene.classList.remove('is-waiting', 'is-playing');
    canvas?.remove();
  }

  function finish(event, keepFrame = false) {
    if (finished) return;
    finished = true;
    clearTimeout(restoreTimer);
    if (viewport) {
      viewport.removeEventListener('resize', checkZoom);
      document.removeEventListener('touchstart', onPinch);
      document.removeEventListener('touchend', checkZoom);
      document.removeEventListener('touchcancel', checkZoom);
    }
    if (!keepFrame) clearFreeze();
    trigger.disconnect();
    preload.disconnect();
    pause();
    reduced.removeEventListener('change', finish);
    document.removeEventListener('visibilitychange', onVisibility);

    if (keepFrame) {
      releaseVideo();
      return;
    }
    // Keep the last decoded frame on the canvas, even when the last
    // video callback was skipped. Releasing the decoder won't clear it.
    if (event?.type === 'ended' && draw && video.readyState >= 2) {
      try {
        draw(video.duration);
        scene.classList.add('is-playing');
      } catch {
        showFallback();
      }
    } else {
      showFallback();
    }
    releaseVideo();
  }

  function pause() {
    if (delayTimer != null) {
      clearTimeout(delayTimer);
      remainingDelay = Math.max(0, remainingDelay - (performance.now() - delayStart));
      delayTimer = null;
    }
    playing = false;
    attempt++;
    clearTimeout(timeout);
    video.pause();
    if (callback != null) {
      if (nativeFrames) video.cancelVideoFrameCallback(callback);
      else cancelAnimationFrame(callback);
      callback = null;
    }
  }

  async function onVisibility() {
    if (finished) return;
    if (settled) {
      if (!inView || document.hidden) retireNative();
      return;
    }
    if (!inView || document.hidden || zooming) {
      if (playing || delayTimer != null) pause();
      return;
    }
    if (playing || delayTimer != null) return;
    // Count only visible time, once. Resuming the walk has no extra delay.
    if (remainingDelay > 0) {
      delayStart = performance.now();
      delayTimer = setTimeout(() => {
        delayTimer = null;
        remainingDelay = 0;
        return onVisibility();
      }, remainingDelay);
      return;
    }
    if (viewport && !video.hasAttribute('src')) {
      scene.append(video);
      video.src = movieURL();
      video.currentTime = resumeTime;
    }
    playing = true;
    // A fast scroll can interrupt play() before the first frame resolves.
    const current = ++attempt;
    timeout = setTimeout(finish, 10000);
    try {
      await video.play();
      if (current !== attempt) return;
      if (nativeMovie) {
        clearFreeze();
        scene.classList.add('is-playing');
        watchNativeEnd();
        return;
      }
      draw ??= compositor();
      if (!draw) return finish();
      paint();
    } catch {
      if (current === attempt) finish();
    }
  }

  function paint(now, metadata) {
    if (!playing) return;
    if (video.readyState >= 2) {
      try {
        draw(metadata?.mediaTime ?? video.currentTime);
      } catch {
        return finish();
      }
      scene.classList.add('is-playing');
    }
    callback = nativeFrames ? video.requestVideoFrameCallback(paint) : requestAnimationFrame(paint);
  }

  const preload = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || finished) return;
    preload.disconnect();
    if (canvas) scene.append(canvas, video);
    else {
      video.className = 'about-native';
      scene.append(video);
    }
    scene.classList.add('is-waiting');
    video.addEventListener('error', finish, { once: true });
    video.addEventListener('ended', nativeMovie ? settleNative : finish, { once: true });
    if (nativeMovie) {
      const root = document.documentElement;
      if (viewport) {
        viewport.addEventListener('resize', checkZoom, { passive: true });
        document.addEventListener('touchstart', onPinch, { passive: true });
        document.addEventListener('touchend', checkZoom, { passive: true });
        document.addEventListener('touchcancel', checkZoom, { passive: true });
      }
      if (viewport && viewport.scale > 1.01) checkZoom();
      else video.src = movieURL();
      let activeTheme = root.dataset.theme;
      themeObserver = new MutationObserver(() => {
        if (root.dataset.theme === activeTheme) return;
        activeTheme = root.dataset.theme;
        const src = movieURL();
        if (finished) {
          // The captured background belongs to the previous theme.
          clearFreeze();
          showFallback();
          return;
        }
        if (settled) return finish();
        if (zooming || !video.getAttribute('src') || video.getAttribute('src') === src) return;
        const time = video.currentTime;
        pause();
        scene.classList.remove('is-playing');
        video.src = src;
        video.currentTime = time;
        onVisibility();
      });
      themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    } else {
      canvas.addEventListener('webglcontextlost', () => finished ? showFallback() : finish(), { once: true });
      video.src = 'assets/about/entrance.mp4?v=18';
    }
    trigger.observe(scene.querySelector('.about-seat'));
  }, { rootMargin: '700px 0px' });

  const trigger = new IntersectionObserver(entries => {
    const entry = entries[entries.length - 1];
    if (finished) return;
    // Start when the seat is visible, then track the entire walk-in.
    if (entry.target !== scene) {
      if (!entry.isIntersecting || entry.intersectionRatio < .65) return;
      trigger.unobserve(entry.target);
      trigger.observe(scene);
    }
    inView = entry.isIntersecting;
    return onVisibility();
  }, { threshold: [0, .65] });

  reduced.addEventListener('change', finish);
  document.addEventListener('visibilitychange', onVisibility);
  preload.observe(scene);
})();
