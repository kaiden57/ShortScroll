(() => {
  const STORAGE_KEY = 'ytShortsAutoscrollEnabled';
  let enabled = false;
  let observer = null;

  function getStorage() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([STORAGE_KEY], (res) => resolve(!!res[STORAGE_KEY]));
      } catch (e) {
        resolve(false);
      }
    });
  }

  function setStorage(value) {
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: value });
    } catch (e) {
      /* ignore */
    }
  }

  function findLikeButton() {
    const selectors = [
      'ytd-like-button-renderer',
      'like-button-view-model',
      'ytd-segmented-like-dislike-button-renderer',
      'button[aria-label^="like this video" i]',
      'button[aria-label^="I like this" i]',
      '[aria-label^="like this video" i]'
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function findInsertionAnchor(el) {
    let node = el;
    for (let i = 0; i < 6 && node && node.parentElement; i++) {
      if (node.parentElement.children.length >= 3) return node;
      node = node.parentElement;
    }
    return node;
  }

  function findActiveVideo() {
    const active = document.querySelector('ytd-reel-video-renderer[is-active] video');
    if (active && active.duration) return active;
    let best = null;
    let bestArea = 0;
    for (const v of document.querySelectorAll('ytd-shorts video, #shorts-player video, video')) {
      const r = v.getBoundingClientRect();
      const w = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0);
      const h = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
      const area = w > 0 && h > 0 ? w * h : 0;
      if (area > bestArea && v.duration) {
        best = v;
        bestArea = area;
      }
    }
    return best;
  }

  function goToNextShort() {
    const nextButton = document.querySelector(
      '#navigation-button-down button, #navigation-button-down [role="button"], button[aria-label="Next video"]'
    );
    if (nextButton) {
      nextButton.click();
      return;
    }
    const opts = { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, which: 40, bubbles: true };
    document.dispatchEvent(new KeyboardEvent('keydown', opts));
    document.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  let lastVideo = null;
  let lastTime = 0;
  let cooldownUntil = 0;

  function checkPlayback() {
    if (!enabled || !location.pathname.startsWith('/shorts/')) return;
    const video = findActiveVideo();
    if (!video) return;
    if (video !== lastVideo || location.href !== checkPlayback.lastHref) {
      lastVideo = video;
      lastTime = video.currentTime;
      checkPlayback.lastHref = location.href;
      return;
    }
    const now = Date.now();
    const t = video.currentTime;
    const d = video.duration;
    const looped = lastTime > d - 1.5 && t < lastTime - 1;
    const nearEnd = !video.paused && d > 1 && t >= d - 0.3;
    lastTime = t;
    if ((looped || nearEnd) && now > cooldownUntil) {
      cooldownUntil = now + 2000;
      goToNextShort();
    }
  }

  function updateButtonUI(button) {
    if (!button) return;
    button.setAttribute('aria-pressed', String(enabled));
    button.classList.toggle('ytsa-on', enabled);
    button.title = enabled ? 'Autoscroll: On' : 'Autoscroll: Off';
    const label = button.querySelector('.ytsa-label');
    if (label) label.textContent = enabled ? 'Autoscroll On' : 'Autoscroll Off';
  }

  function createButton() {
    const button = document.createElement('button');
    button.id = 'ytsa-toggle-button';
    button.type = 'button';

    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('class', 'ytsa-icon');
    icon.innerHTML = '<path d="M12 4v12.17l3.59-3.58L17 14l-5 5-5-5 1.41-1.41L12 16.17V4z"/>';

    const label = document.createElement('span');
    label.className = 'ytsa-label';

    button.appendChild(icon);
    button.appendChild(label);

    button.addEventListener('click', () => {
      enabled = !enabled;
      setStorage(enabled);
      updateButtonUI(button);
    });

    updateButtonUI(button);
    return button;
  }

  function injectButton() {
    if (!location.pathname.startsWith('/shorts/')) return;
    if (document.getElementById('ytsa-toggle-button')) return;
    const likeEl = findLikeButton();
    if (!likeEl) return;
    const anchor = findInsertionAnchor(likeEl);
    if (!anchor || !anchor.parentElement) return;
    const button = createButton();
    anchor.parentElement.insertBefore(button, anchor);
  }

  function tick() {
    injectButton();
    const btn = document.getElementById('ytsa-toggle-button');
    if (btn) updateButtonUI(btn);
  }

  let tickScheduled = false;
  function scheduleTick() {
    if (tickScheduled) return;
    tickScheduled = true;
    setTimeout(() => {
      tickScheduled = false;
      tick();
    }, 500);
  }

  async function init() {
    enabled = await getStorage();
    tick();
    observer = new MutationObserver(() => scheduleTick());
    observer.observe(document.documentElement, { childList: true, subtree: true });
    setInterval(tick, 1500);
    setInterval(checkPlayback, 200);
  }

  init();
})();
