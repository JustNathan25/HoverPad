// 1. Desktop Mica Boot Loader Dismissal
(function initBoot() {
  const overlay = document.getElementById('boot-overlay');
  const app = document.getElementById('app-wrapper');
  const bar = document.getElementById('boot-bar');
  const pct = document.getElementById('boot-percent');
  const status = document.getElementById('boot-status');

  const sequence = [
    { threshold: 0, text: "Connecting to Mica Subsystem..." },
    { threshold: 35, text: "Mounting zero-focus clipboard buffer..." },
    { threshold: 70, text: "Registering global hotkey [Alt + Space]..." },
    { threshold: 92, text: "HUD Daemon Initialized." }
  ];

  let progress = 0;
  let dismissed = false;
  let lastIdx = 0;

  function updateStatus(val) {
    let current = 0;
    for (let i = 0; i < sequence.length; i++) {
      if (val >= sequence[i].threshold) current = i;
    }
    if (current !== lastIdx) {
      lastIdx = current;
      status.style.opacity = '0';
      setTimeout(() => {
        status.innerText = sequence[current].text;
        status.style.opacity = '1';
      }, 120);
    }
  }

  const timer = setInterval(() => {
    if (dismissed) return;
    progress += Math.floor(Math.random() * 8) + 6;
    if (progress >= 100) progress = 100;

    bar.style.width = progress + '%';
    pct.innerText = progress + '%';
    updateStatus(progress);

    if (progress >= 100) {
      clearInterval(timer);
      setTimeout(dismiss, 180);
    }
  }, 28);

  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    clearInterval(timer);

    overlay.style.transition = 'opacity 0.5s cubic-bezier(0.16, 1, 0.3, 1), transform 0.5s cubic-bezier(0.16, 1, 0.3, 1), filter 0.5s ease-out';
    overlay.style.opacity = '0';
    overlay.style.transform = 'scale(1.03)';
    overlay.style.filter = 'blur(12px)';
    overlay.style.pointerEvents = 'none';

    if (app) {
      app.classList.remove('app-entering');
      app.classList.add('app-settled');
    }

    setTimeout(() => {
      overlay.style.display = 'none';
    }, 550);
  }

  overlay.addEventListener('click', dismiss);
  window.addEventListener('keydown', (e) => {
    if (!dismissed && (e.code === 'Space' || e.key === 'Escape' || e.key === 'Enter')) {
      e.preventDefault();
      dismiss();
    }
  });
})();

// 2. Global Toast Helper
let toastTimer;
function showToast(msg, icon = 'check') {
  const toast = document.getElementById('hud-toast');
  const toastIcon = document.getElementById('toast-icon');
  const toastText = document.getElementById('toast-text');

  toastIcon.innerText = icon;
  toastText.innerText = msg;
  toast.classList.remove('opacity-0', '-translate-y-3');
  toast.classList.add('opacity-100', 'translate-y-0');

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('opacity-0', '-translate-y-3');
    toast.classList.remove('opacity-100', 'translate-y-0');
  }, 2400);
}

// 3. PowerShell Installer Copy & Generic Snippet Copy
function copySnippet(text, toastMsg = 'Copied to Clipboard!') {
  navigator.clipboard.writeText(text);
  showToast(toastMsg);
}

document.getElementById('copy-winget-btn').addEventListener('click', () => {
  copySnippet('irm https://raw.githubusercontent.com/JustNathan25/HoverPad/main/install-hoverpad.ps1 | iex', 'Copied 1-line PowerShell Installer!');
  const btn = document.getElementById('copy-winget-btn');
  btn.classList.add('tap-pop', 'border-primary');
  setTimeout(() => btn.classList.remove('tap-pop', 'border-primary'), 300);
});

// 4–10. Looping Animated HoverPad Mini-App Showcase (Product Video Feel, Pure DOM)
const demoShowcase = (function initHoverPadLiveShowcase() {
  const stage = document.getElementById('demo-app-stage');
  const cursor = document.getElementById('demo-cursor');
  const cursorSvg = document.getElementById('demo-cursor-svg');
  const cursorRipple = document.getElementById('demo-cursor-ripple');
  const scenePills = document.querySelectorAll('.demo-scene-pill');
  const playToggle = document.getElementById('demo-play-toggle');
  const playIcon = document.getElementById('demo-play-icon');
  const playLabel = document.getElementById('demo-play-label');

  const rowCopy = document.getElementById('demo-row-copy');
  const copyBadge = document.getElementById('demo-copy-badge');
  const copyIcon = document.getElementById('demo-copy-icon');
  const copyLabel = document.getElementById('demo-copy-label');

  const btnPin = document.getElementById('demo-btn-pin');
  const btnPinText = document.getElementById('demo-btn-pin-text');
  const floatingNote = document.getElementById('demo-floating-note');

  const rowCheck = document.getElementById('demo-row-check');
  const checkBox = document.getElementById('demo-check-box');
  const checkText = document.getElementById('demo-check-text');

  const btnLock = document.getElementById('demo-btn-lock');
  const btnLockIcon = document.getElementById('demo-btn-lock-icon');
  const btnLockText = document.getElementById('demo-btn-lock-text');
  const e2eeShield = document.getElementById('demo-e2ee-shield');

  const miniToast = document.getElementById('demo-mini-toast');
  const miniToastText = document.getElementById('demo-mini-toast-text');
  const captionText = document.getElementById('demo-caption-text');
  const stepCounter = document.getElementById('demo-step-counter');
  const progressBar = document.getElementById('demo-progress-bar');

  if (!stage || !cursor) return null;

  let currentScene = 0;
  let isPlaying = true;
  let timers = [];

  function clearTimers() {
    timers.forEach((t) => clearTimeout(t));
    timers = [];
  }

  function later(fn, ms) {
    const id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  }

  function showMiniToast(msg) {
    if (!miniToast || !miniToastText) return;
    miniToastText.textContent = msg;
    miniToast.classList.remove('opacity-0', 'translate-y-2');
    miniToast.classList.add('opacity-100', 'translate-y-0');
    later(() => {
      miniToast.classList.add('opacity-0', 'translate-y-2');
      miniToast.classList.remove('opacity-100', 'translate-y-0');
    }, 1700);
  }

  function moveCursorTo(targetEl, offsetX = 0, offsetY = 0) {
    if (!targetEl || !stage || !cursor) return;
    const stageRect = stage.getBoundingClientRect();
    const rect = targetEl.getBoundingClientRect();
    const x = Math.max(14, Math.min(stageRect.width - 28, rect.left - stageRect.left + rect.width * 0.55 + offsetX));
    const y = Math.max(14, Math.min(stageRect.height - 28, rect.top - stageRect.top + rect.height * 0.5 + offsetY));
    cursor.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function animateClick() {
    if (cursorSvg) {
      cursorSvg.style.transform = 'scale(0.84)';
      later(() => { cursorSvg.style.transform = 'scale(1)'; }, 160);
    }
    if (cursorRipple) {
      cursorRipple.classList.remove('opacity-0', 'scale-50');
      cursorRipple.classList.add('opacity-80', 'scale-125');
      later(() => {
        cursorRipple.classList.add('opacity-0', 'scale-50');
        cursorRipple.classList.remove('opacity-80', 'scale-125');
      }, 320);
    }
  }

  function resetVisualStates() {
    rowCopy?.classList.remove('bg-emerald-500/15', 'border-emerald-400/40');
    copyBadge?.classList.remove('bg-emerald-500/20', 'text-emerald-300');
    if (copyIcon) copyIcon.textContent = 'content_copy';
    if (copyLabel) copyLabel.textContent = 'Copy';

    btnPin?.classList.remove('bg-amber-400/20', 'border-amber-300/50');
    if (btnPinText) btnPinText.textContent = 'Pin';
    floatingNote?.classList.add('opacity-0', 'translate-y-4', 'scale-95');
    floatingNote?.classList.remove('opacity-100', 'translate-y-0', 'scale-100');

    rowCheck?.classList.remove('bg-emerald-500/10', 'border-emerald-400/30');
    if (checkBox) {
      checkBox.textContent = 'check_box_outline_blank';
      checkBox.classList.remove('text-emerald-400');
      checkBox.classList.add('text-outline');
    }
    checkText?.classList.remove('line-through', 'opacity-55');

    btnLock?.classList.remove('bg-primary/20', 'border-primary/50', 'text-primary');
    if (btnLockIcon) btnLockIcon.textContent = 'lock_open';
    if (btnLockText) btnLockText.textContent = 'Lock';
    e2eeShield?.classList.add('opacity-0', 'scale-95');
    e2eeShield?.classList.remove('opacity-100', 'scale-100');
  }

  const SCENES = [
    {
      caption: '1-Click Quick Copy — grab commands & API snippets instantly',
      run() {
        moveCursorTo(copyBadge || rowCopy);
        later(() => {
          animateClick();
          rowCopy?.classList.add('bg-emerald-500/15', 'border-emerald-400/40');
          copyBadge?.classList.add('bg-emerald-500/20', 'text-emerald-300');
          if (copyIcon) copyIcon.textContent = 'check';
          if (copyLabel) copyLabel.textContent = 'Copied';
          showMiniToast('Copied Line 01 to clipboard!');
        }, 720);
      }
    },
    {
      caption: 'Pin Any Note — floats always-on-top over your IDE or browser',
      run() {
        moveCursorTo(btnPin);
        later(() => {
          animateClick();
          btnPin?.classList.add('bg-amber-400/20', 'border-amber-300/50');
          if (btnPinText) btnPinText.textContent = 'Pinned';
          floatingNote?.classList.remove('opacity-0', 'translate-y-4', 'scale-95');
          floatingNote?.classList.add('opacity-100', 'translate-y-0', 'scale-100');
          showMiniToast('Pinned floating note on screen!');
        }, 720);
      }
    },
    {
      caption: 'Interactive Checklists — check off tasks with instant cloud sync',
      run() {
        moveCursorTo(checkBox || rowCheck, -4, 0);
        later(() => {
          animateClick();
          rowCheck?.classList.add('bg-emerald-500/10', 'border-emerald-400/30');
          if (checkBox) {
            checkBox.textContent = 'check_box';
            checkBox.classList.remove('text-outline');
            checkBox.classList.add('text-emerald-400');
          }
          checkText?.classList.add('line-through', 'opacity-55');
          showMiniToast('Checklist synced to workspace');
        }, 720);
      }
    },
    {
      caption: 'Client-Side AES-256 E2EE — lock secrets before they leave your PC',
      run() {
        moveCursorTo(btnLock);
        later(() => {
          animateClick();
          btnLock?.classList.add('bg-primary/20', 'border-primary/50', 'text-primary');
          if (btnLockIcon) btnLockIcon.textContent = 'lock';
          if (btnLockText) btnLockText.textContent = 'Locked';
          e2eeShield?.classList.remove('opacity-0', 'scale-95');
          e2eeShield?.classList.add('opacity-100', 'scale-100');
          showMiniToast('Encrypted with AES-256-GCM');
        }, 720);
      }
    }
  ];

  function playScene(idx) {
    clearTimers();
    currentScene = ((idx % SCENES.length) + SCENES.length) % SCENES.length;
    resetVisualStates();

    scenePills.forEach((pillBtn, i) => {
      const active = i === currentScene;
      pillBtn.className = active
        ? 'demo-scene-pill px-2.5 py-1 rounded-full font-mono text-[10.5px] font-medium bg-primary/20 text-primary border border-primary/40 transition-all shrink-0'
        : 'demo-scene-pill px-2.5 py-1 rounded-full font-mono text-[10.5px] font-medium bg-surface-container-low/90 text-on-surface-variant border border-white/10 hover:text-white transition-all shrink-0';
    });

    if (captionText) captionText.textContent = SCENES[currentScene].caption;
    if (stepCounter) stepCounter.textContent = `0${currentScene + 1} / 0${SCENES.length}`;
    if (progressBar) progressBar.style.width = `${((currentScene + 1) / SCENES.length) * 100}%`;

    SCENES[currentScene].run();

    if (isPlaying) {
      later(() => playScene(currentScene + 1), 3300);
    }
  }

  scenePills.forEach((pillBtn) => {
    pillBtn.addEventListener('click', () => {
      playScene(Number(pillBtn.dataset.demoScene || 0));
    });
  });

  playToggle?.addEventListener('click', () => {
    isPlaying = !isPlaying;
    if (playIcon) playIcon.textContent = isPlaying ? 'pause' : 'play_arrow';
    if (playLabel) playLabel.textContent = isPlaying ? 'Live' : 'Paused';
    if (isPlaying) {
      playScene((currentScene + 1) % SCENES.length);
    } else {
      clearTimers();
    }
  });

  // Start looping smoothly once layout settles
  setTimeout(() => playScene(0), 650);

  return { playScene };
})();

// Compatibility hooks for the Shortcut Dock buttons below the hero
function summonHud() {
  demoShowcase?.playScene(1);
  showToast('HoverPad Summoned (Ctrl+Shift+H)', 'layers');
}
function copySlot(slotNum) {
  demoShowcase?.playScene(Math.max(0, Math.min(3, (slotNum || 1) - 1)));
  showToast(`Highlighted Feature #${slotNum}`);
}
function togglePinDirect() {
  demoShowcase?.playScene(1);
  showToast('Always-on-top Floating Note');
}
function setSurface() {
  demoShowcase?.playScene(0);
}
function closeHud() {
  demoShowcase?.playScene(3);
  showToast('HoverPad Minimized to Tray', 'layers');
}

// 11. Download Trigger (Official Windows NSIS Setup Wizard)
function triggerDownload(e) {
  showToast('Downloading HoverPad-Setup.exe — run the wizard to install!', 'download');
}

// 12. Global Keyboard Listener (1-4, Alt+Space)
window.addEventListener('keydown', (e) => {
  const boot = document.getElementById('boot-overlay');
  if (boot && boot.style.display !== 'none') return;

  if (e.altKey && e.code === 'Space') {
    e.preventDefault();
    summonHud();
    return;
  }

  if (document.activeElement && document.activeElement.tagName === 'INPUT') {
    if (e.key === 'Escape') document.activeElement.blur();
    return;
  }

  if (['1', '2', '3', '4'].includes(e.key)) {
    copySlot(parseInt(e.key, 10));
  }
});

// 13. Section A: Interactive Layer Inspector Blueprint
const layerData = {
  topmost: {
    tag: "SYSTEM SPECIFICATION",
    id: "HOOK_ID: 0x88F0",
    title: "WS_EX_NOACTIVATE Topmost Surface",
    desc: "HoverPad requests the desktop window manager to map the floating surface with the WS_EX_NOACTIVATE bitmask flag. The foreground process (your terminal, editor, or browser) never receives a WM_KILLFOCUS notification.",
    code: `CreateWindowExW(
  WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
  L"HoverPadMicaHost", nullptr, WS_POPUP,
  x, y, w, h, nullptr, nullptr, hInstance, nullptr
);`,
    stat1: "< 0.8ms",
    stat2: "0 ctx switches"
  },
  winevent: {
    tag: "EVENT INTERCEPTION",
    id: "HOOK_ID: WH_KEYBOARD_LL",
    title: "Raw Input WinEvent Hook",
    desc: "Installs a raw asynchronous keyboard hook via SetWindowsHookExW. Chords are processed before they enter application queues and dispatched silently to the daemon without interfering with input method editors (IMEs).",
    code: `HHOOK hHook = SetWindowsHookExW(
  WH_KEYBOARD_LL,
  &LowLevelKeyboardProc,
  GetModuleHandleW(nullptr),
  0 // Global thread dispatch
);`,
    stat1: "0.2ms callback",
    stat2: "Non-blocking"
  },
  ringbuffer: {
    tag: "SECURE LOCAL STORAGE",
    id: "ARENA_SZ: 6144 KB",
    title: "Circular Memory Ring-Buffer",
    desc: "Allocates a contiguous virtual memory page locked against paging via VirtualLock. Token entries are stored with DPAPI ephemeral salt keys and rotated in an in-memory 50-slot ring buffer, purged on daemon exit.",
    code: `LPVOID arena = VirtualAlloc(
  nullptr, RING_BUFFER_SIZE,
  MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE
);
VirtualLock(arena, RING_BUFFER_SIZE);`,
    stat1: "Zero Disk Write",
    stat2: "DPAPI Encrypted"
  }
};

const layerItems = document.querySelectorAll('.layer-item');
layerItems.forEach(item => {
  item.addEventListener('click', () => {
    layerItems.forEach(l => {
      l.className = 'layer-item cursor-pointer p-4 sm:p-5 rounded-2xl bg-surface-container-low/60 border border-white/10 transition-all hover:border-white/30 active:scale-[0.99] group';
      const badge = l.querySelector('span:first-child');
      badge.className = 'font-mono text-xs px-2 py-0.5 rounded bg-white/10 text-on-surface-variant font-bold';
    });

    item.className = 'layer-item cursor-pointer p-4 sm:p-5 rounded-2xl bg-surface-container-low/90 border border-primary/50 transition-all hover:border-primary active:scale-[0.99] group shadow-[0_8px_30px_rgba(0,0,0,0.4)]';
    const activeBadge = item.querySelector('span:first-child');
    activeBadge.className = 'font-mono text-xs px-2 py-0.5 rounded bg-primary/20 text-primary font-bold';

    const key = item.dataset.layer;
    const data = layerData[key];
    if (data) {
      const box = document.getElementById('layer-detail-box');
      box.classList.add('tap-pop');
      setTimeout(() => box.classList.remove('tap-pop'), 200);

      document.getElementById('detail-tag').innerText = data.tag;
      document.getElementById('detail-id').innerText = data.id;
      document.getElementById('detail-title').innerText = data.title;
      document.getElementById('detail-desc').innerText = data.desc;
      document.getElementById('detail-code').querySelector('code').innerText = data.code;
      document.getElementById('detail-stat1').innerText = data.stat1;
      document.getElementById('detail-stat2').innerText = data.stat2;
    }
  });
});

// 14. Section B: Keyboard Lab Flow Buttons
const flowBtns = document.querySelectorAll('.flow-btn');
const keycapsContainer = document.getElementById('virtual-keycaps');
const feedText = document.getElementById('flow-telemetry-text');

flowBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    flowBtns.forEach(b => {
      b.className = 'flow-btn w-full text-left p-4 rounded-2xl bg-surface-container-low/60 border border-white/5 text-on-surface-variant hover:text-white hover:border-white/20 transition-all active:scale-[0.98]';
    });
    btn.className = 'flow-btn w-full text-left p-4 rounded-2xl bg-surface-container-high/80 border border-primary/50 text-white transition-all active:scale-[0.98]';

    const keys = btn.dataset.keys.split(',');
    const res = btn.dataset.result;

    feedText.innerText = res;

    keycapsContainer.innerHTML = '';
    keys.forEach((k, idx) => {
      const cap = document.createElement('div');
      cap.className = 'keycap px-4 sm:px-6 py-3 sm:py-4 rounded-xl font-mono text-sm sm:text-base font-semibold bg-primary text-on-primary border border-white/20 shadow-[0_4px_16px_rgba(62,144,255,0.4)] tap-pop';
      cap.innerText = k;
      keycapsContainer.appendChild(cap);

      if (idx < keys.length - 1) {
        const plus = document.createElement('span');
        plus.className = 'text-outline font-mono text-xl';
        plus.innerText = '+';
        keycapsContainer.appendChild(plus);
      }
    });
  });
});

// 15. SECTION: CLI PIPELINE SIMULATOR LOGIC
const cliPresets = {
  "1": {
    cmd: "git diff --stat | hp --slot 1",
    stdout: [
      '<div class="text-outline"># Capturing diff summary into slot buffer...</div>',
      '<div class="text-on-surface"> src/daemon.cpp      |  48 +++++++++++++++++-</div>',
      '<div class="text-on-surface"> include/mica.h      |  12 ++--</div>',
      '<div class="text-on-surface"> 2 files changed, 52 insertions(+), 8 deletions(-)</div>',
      '<div class="text-primary/90 mt-2">[hp:daemon] mapped 412 bytes to slot #1 via shared-memory FIFO in 0.2ms</div>',
      '<div class="text-secondary font-medium mt-1">✓ RETURN 0 (OK) — Desktop HUD Slot 1 Synchronized</div>'
    ],
    targetSlot: 1,
    slotTitle: "Git Diff Stat",
    slotBody: "2 files changed, 52 insertions(+), 8 deletions(-)",
    status: "PIPE DISPATCHED TO SLOT 1"
  },
  "2": {
    cmd: "curl -s api.internal/keys | jq -r '.token' | hp --secret",
    stdout: [
      '<div class="text-outline"># Resolving api.internal/keys via zero-copy TLS...</div>',
      '<div class="text-on-surface">HTTP/2 200 OK [Content-Type: application/json]</div>',
      '<div class="text-on-surface">Filtered stream: key \'token\' matched (length: 44)</div>',
      '<div class="text-primary/90 mt-2">[hp:daemon] encrypted with ephemeral DPAPI salt into slot #4</div>',
      '<div class="text-secondary font-medium mt-1">✓ RETURN 0 (OK) — Secret Slot 4 Masked &amp; Stored</div>'
    ],
    targetSlot: 4,
    slotTitle: "Vault Staging Key",
    slotBody: "HP_TOKEN=••••••••••••••••••••",
    status: "ENCRYPTED TO SECRET SLOT 4"
  },
  "3": {
    cmd: "docker logs -f app 2>&1 | hp --tail 10",
    stdout: [
      '<div class="text-outline"># Attaching stdout/stderr multiplexer to container: app...</div>',
      '<div class="text-on-surface">[2025-05-18T10:24:01Z] INF cluster_arbiter initialized leader_id=1</div>',
      '<div class="text-on-surface">[2025-05-18T10:24:02Z] INF worker_node[3] heartbeat ok (0.4ms)</div>',
      '<div class="text-primary/90 mt-2">[hp:daemon] ring-buffer circular tail (last 10 frames) attached to slot #3</div>',
      '<div class="text-secondary font-medium mt-1">✓ RETURN 0 (OK) — Active Buffer Updated</div>'
    ],
    targetSlot: 3,
    slotTitle: "Container Stream",
    slotBody: "heartbeat ok (0.4ms) • leader_id=1",
    status: "STREAMED TO SLOT 3"
  },
  "4": {
    cmd: "hp --get 2 | xargs deploy",
    stdout: [
      '<div class="text-outline"># Reading Slot 2 buffer from daemon memory arena...</div>',
      '<div class="text-on-surface">&gt; https://api.hoverpad.dev/v2/health</div>',
      '<div class="text-on-surface">Deploy target acknowledged: staging cluster v2.7</div>',
      '<div class="text-primary/90 mt-2">[hp:daemon] stdout pipe passed 35 bytes to child argv</div>',
      '<div class="text-secondary font-medium mt-1">✓ RETURN 0 (OK) — Execution complete</div>'
    ],
    targetSlot: 2,
    slotTitle: "Staging Healthcheck",
    slotBody: "https://api.hoverpad.dev/v2/health",
    status: "STDOUT READ COMPLETE"
  }
};

let activePresetKey = "1";

function setCliPreset(presetKey) {
  activePresetKey = presetKey;
  const p = cliPresets[presetKey];
  if (!p) return;

  document.querySelectorAll('.cli-preset-btn').forEach(btn => {
    if (btn.dataset.preset === presetKey) {
      btn.className = 'cli-preset-btn text-left p-3.5 rounded-2xl bg-surface-container-high border border-primary/50 transition-all active:scale-[0.98] group';
      btn.querySelector('span:first-child').className = 'font-mono text-[10px] uppercase font-bold text-primary';
      btn.querySelector('code').className = 'block font-mono text-xs text-white truncate font-medium group-hover:text-primary transition-colors';
    } else {
      btn.className = 'cli-preset-btn text-left p-3.5 rounded-2xl bg-surface-container-low/60 border border-white/5 hover:border-white/20 transition-all active:scale-[0.98] group';
      btn.querySelector('span:first-child').className = 'font-mono text-[10px] uppercase font-bold text-outline';
      btn.querySelector('code').className = 'block font-mono text-xs text-on-surface-variant truncate font-medium group-hover:text-white transition-colors';
    }
  });

  document.getElementById('cli-active-cmd').innerText = p.cmd;
  runActivePipeline();
}

function runActivePipeline() {
  const p = cliPresets[activePresetKey];
  if (!p) return;

  const feed = document.getElementById('cli-stdout-feed');
  const indicator = document.getElementById('cli-status-indicator');
  const syncHud = document.getElementById('cli-sync-hud');
  const updatedSlotLabel = document.getElementById('cli-hud-updated-slot');
  const runBtn = document.getElementById('cli-run-btn');

  runBtn.classList.add('tap-pop');
  setTimeout(() => runBtn.classList.remove('tap-pop'), 200);

  feed.innerHTML = '<div class="text-outline"># Streaming bytes into hoverpad daemon IPC socket...</div>';
  indicator.innerText = "PIPING FIFO BYTES...";

  setTimeout(() => {
    feed.innerHTML = p.stdout.join('');
    indicator.innerText = p.status;
    updatedSlotLabel.innerText = `Slot ${p.targetSlot} Updated`;

    document.querySelectorAll('.cli-hud-slot').forEach(s => {
      s.className = 'cli-hud-slot flex items-center justify-between p-2 rounded-xl bg-surface-container/40 border border-transparent transition-all';
      s.querySelector('span:first-child').className = 'font-mono text-xs text-outline font-bold bg-white/5 px-1.5 py-0.5 rounded shrink-0';
    });

    const targetEl = document.getElementById(`cli-slot-${p.targetSlot}`);
    if (targetEl) {
      targetEl.className = 'cli-hud-slot flex items-center justify-between p-2 rounded-xl bg-surface-container/90 border border-primary/50 shadow-[0_4px_16px_rgba(62,144,255,0.25)] transition-all tap-pop';
      targetEl.querySelector('span:first-child').className = 'font-mono text-xs text-primary font-bold bg-primary/20 px-1.5 py-0.5 rounded shrink-0';
      document.getElementById(`cli-slot-${p.targetSlot}-title`).innerText = p.slotTitle;
      document.getElementById(`cli-slot-${p.targetSlot}-body`).innerText = p.slotBody;
    }

    syncHud.classList.add('border-primary/40');
    setTimeout(() => syncHud.classList.remove('border-primary/40'), 500);

    showToast(`Piped to HoverPad Slot #${p.targetSlot}`, 'sync_saved_locally');
  }, 180);
}

function copyActiveCliCommand() {
  const p = cliPresets[activePresetKey];
  if (p) {
    copySnippet(p.cmd, `Copied: ${p.cmd}`);
    const btn = document.getElementById('cli-copy-btn');
    btn.classList.add('tap-pop', 'text-white');
    setTimeout(() => btn.classList.remove('tap-pop', 'text-white'), 250);
  }
}

document.querySelectorAll('.cli-preset-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    setCliPreset(btn.dataset.preset);
  });
});

// 16. Scroll Reveal & Sticky Mini-telemetry
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('is-revealed');
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll('.reveal-item').forEach(el => observer.observe(el));

const stickyBar = document.getElementById('sticky-bar');
window.addEventListener('scroll', () => {
  if (window.scrollY > 480) {
    stickyBar.classList.remove('opacity-0', 'translate-y-6', 'pointer-events-none');
    stickyBar.classList.add('opacity-100', 'translate-y-0');
  } else {
    stickyBar.classList.add('opacity-0', 'translate-y-6', 'pointer-events-none');
    stickyBar.classList.remove('opacity-100', 'translate-y-0');
  }
});

// 17. Subtle Interactive Mica Blueprint Background (Cursor-Reactive HUD Grid)
(function initInteractiveHudBackground() {
  const canvas = document.getElementById('interactive-hud-bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GRID_SPACING = 44;
  const INFLUENCE_RADIUS = 170;
  const LINE_RADIUS = 118;
  const MAX_DISPLACE = 3.6;

  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let rafId = null;

  const pointer = {
    x: -9999,
    y: -9999,
    tx: -9999,
    ty: -9999,
    alpha: 0,
    targetAlpha: 0
  };

  const ripples = [];

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (prefersReducedMotion) drawFrame();
  }

  function drawFrame() {
    ctx.clearRect(0, 0, width, height);

    // Smooth inertia for cursor position & visibility
    if (pointer.tx > -9000) {
      if (pointer.x < -9000) {
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      } else {
        pointer.x += (pointer.tx - pointer.x) * 0.14;
        pointer.y += (pointer.ty - pointer.y) * 0.14;
      }
    }
    pointer.alpha += (pointer.targetAlpha - pointer.alpha) * 0.09;

    // 1. Soft Mica ambient cursor glow
    if (pointer.alpha > 0.005) {
      const glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 290);
      glow.addColorStop(0, `rgba(62, 144, 255, ${(0.085 * pointer.alpha).toFixed(4)})`);
      glow.addColorStop(0.45, `rgba(131, 130, 255, ${(0.036 * pointer.alpha).toFixed(4)})`);
      glow.addColorStop(1, 'rgba(18, 19, 22, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Precision blueprint dot matrix with gentle magnetic pull near cursor
    const offsetX = ((width % GRID_SPACING) * 0.5);
    const offsetY = ((height % GRID_SPACING) * 0.5);
    const cols = Math.ceil(width / GRID_SPACING) + 1;
    const rows = Math.ceil(height / GRID_SPACING) + 1;

    // Cache displaced positions only for points within LINE_RADIUS
    const activeNodes = new Map();

    for (let r = 0; r < rows; r++) {
      const by = offsetY + r * GRID_SPACING;
      for (let c = 0; c < cols; c++) {
        const bx = offsetX + c * GRID_SPACING;
        let px = bx;
        let py = by;
        let intensity = 0;

        if (pointer.alpha > 0.005) {
          const dx = pointer.x - bx;
          const dy = pointer.y - by;
          const distSq = dx * dx + dy * dy;
          if (distSq < INFLUENCE_RADIUS * INFLUENCE_RADIUS) {
            const dist = Math.sqrt(distSq);
            const t = 1 - dist / INFLUENCE_RADIUS;
            intensity = t * t * pointer.alpha;
            if (!prefersReducedMotion && dist > 0.5) {
              const pull = intensity * MAX_DISPLACE;
              px += (dx / dist) * pull;
              py += (dy / dist) * pull;
            }
            if (dist < LINE_RADIUS) {
              activeNodes.set(`${c},${r}`, { x: px, y: py, t: (1 - dist / LINE_RADIUS) * pointer.alpha });
            }
          }
        }

        const dotRadius = 0.95 + intensity * 1.05;
        const dotAlpha = 0.065 + intensity * 0.36;
        ctx.fillStyle = intensity > 0.15
          ? `rgba(170, 199, 255, ${dotAlpha.toFixed(3)})`
          : `rgba(227, 226, 230, ${dotAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Delicate hairline blueprint links right under the cursor
    if (activeNodes.size > 0) {
      ctx.lineWidth = 0.75;
      activeNodes.forEach((node, key) => {
        const [cStr, rStr] = key.split(',');
        const c = Number(cStr);
        const r = Number(rStr);
        const right = activeNodes.get(`${c + 1},${r}`);
        if (right) {
          const lineAlpha = Math.min(node.t, right.t) * 0.13;
          ctx.strokeStyle = `rgba(170, 199, 255, ${lineAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(right.x, right.y);
          ctx.stroke();
        }
        const down = activeNodes.get(`${c},${r + 1}`);
        if (down) {
          const lineAlpha = Math.min(node.t, down.t) * 0.13;
          ctx.strokeStyle = `rgba(131, 130, 255, ${lineAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(down.x, down.y);
          ctx.stroke();
        }
      });
    }

    // 4. Subtle tactile HUD click pulse rings
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.radius += 2.6;
      rp.alpha *= 0.93;
      if (rp.alpha < 0.005 || rp.radius > 96) {
        ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(170, 199, 255, ${rp.alpha.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function tick() {
    drawFrame();
    const settledX = pointer.tx < -9000 || Math.abs(pointer.tx - pointer.x) < 0.08;
    const settledY = pointer.ty < -9000 || Math.abs(pointer.ty - pointer.y) < 0.08;
    const settledAlpha = Math.abs(pointer.targetAlpha - pointer.alpha) < 0.004;
    const isIdle = settledX && settledY && settledAlpha && ripples.length === 0;

    if (!prefersReducedMotion && !document.hidden && !isIdle) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  }

  function startLoop() {
    if (!rafId && !prefersReducedMotion && !document.hidden) {
      rafId = requestAnimationFrame(tick);
    }
  }

  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer.tx = e.clientX;
    pointer.ty = e.clientY;
    pointer.targetAlpha = 1;
    if (prefersReducedMotion) drawFrame();
    else startLoop();
  }, { passive: true });

  window.addEventListener('pointerleave', () => {
    pointer.targetAlpha = 0;
    startLoop();
  }, { passive: true });

  document.addEventListener('mouseleave', () => {
    pointer.targetAlpha = 0;
    startLoop();
  }, { passive: true });

  window.addEventListener('pointerdown', (e) => {
    if (prefersReducedMotion || e.pointerType === 'touch') return;
    ripples.push({ x: e.clientX, y: e.clientY, radius: 8, alpha: 0.16 });
    if (ripples.length > 4) ripples.shift();
    startLoop();
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    } else if (!document.hidden) {
      startLoop();
    }
  });

  resize();
  startLoop();
})();
