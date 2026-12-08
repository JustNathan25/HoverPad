/**
 * HoverPad — Clean Floating Sticky Note Controller
 * Direct sticky-note text editing + Images tab with upload, paste & live workspace sync
 */

const floatState = {
  noteId: null,
  title: '',
  content: '',
  images: [], // [{ id, name, dataUrl, created_at }]
  videos: [], // [{ id, file_name, public_url, size_bytes, expires_at }]
  projectName: 'HoverPad',
  theme: 'light',
  tab: 'text', // 'text' | 'images' | 'videos'
  editTimer: null
};

const fel = {
  projectName: document.getElementById('float-project-name'),
  opacitySlider: document.getElementById('float-opacity-slider'),
  btnOpenMain: document.getElementById('btn-float-open-main'),
  btnClose: document.getElementById('btn-float-close'),
  titleInput: document.getElementById('float-note-title'),
  tabText: document.getElementById('float-tab-text'),
  tabImages: document.getElementById('float-tab-images'),
  tabVideos: document.getElementById('float-tab-videos'),
  imagesCount: document.getElementById('float-images-count'),
  videosCount: document.getElementById('float-videos-count'),
  btnUploadImage: document.getElementById('btn-float-upload-image'),
  uploadIcon: document.getElementById('float-upload-icon'),
  uploadLabel: document.getElementById('float-upload-label'),
  fileInput: document.getElementById('float-image-file-input'),
  dropZone: document.getElementById('float-drop-zone'),
  textarea: document.getElementById('float-content-textarea'),
  imagesPane: document.getElementById('float-images-pane'),
  imagesEmpty: document.getElementById('float-images-empty'),
  imagesGrid: document.getElementById('float-images-grid'),
  videosPane: document.getElementById('float-videos-pane'),
  videosEmpty: document.getElementById('float-videos-empty'),
  videosList: document.getElementById('float-videos-list'),
  statusText: document.getElementById('float-status-text'),
  lightbox: document.getElementById('float-image-lightbox'),
  lightboxImg: document.getElementById('float-lightbox-img'),
  lightboxName: document.getElementById('float-lightbox-name'),
  btnCloseLightbox: document.getElementById('btn-float-close-lightbox'),
  toastContainer: document.getElementById('toast-container')
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showFloatToast(msg, isSuccess = true) {
  const t = document.createElement('div');
  t.className = `toast ${isSuccess ? 'success' : ''}`;
  t.innerHTML = `
    <span class="material-symbols-outlined" style="font-size:14px;color:${isSuccess ? 'var(--emerald-dot)' : 'var(--danger)'}">${isSuccess ? 'check_circle' : 'error'}</span>
    <span>${escapeHtml(msg)}</span>
  `;
  fel.toastContainer.appendChild(t);
  setTimeout(() => t.remove(), 2000);
}

function applyFloatTheme(theme) {
  floatState.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.classList.toggle('theme-dark', floatState.theme === 'dark');
  document.documentElement.classList.toggle('theme-light', floatState.theme === 'light');
}

function setFloatTab(tab) {
  floatState.tab = tab === 'images' ? 'images' : tab === 'videos' ? 'videos' : 'text';
  const isImages = floatState.tab === 'images';
  const isVideos = floatState.tab === 'videos';
  fel.tabText.classList.toggle('active', !isImages && !isVideos);
  fel.tabImages.classList.toggle('active', isImages);
  fel.tabVideos?.classList.toggle('active', isVideos);
  fel.textarea.classList.toggle('hidden', isImages || isVideos);
  fel.imagesPane.classList.toggle('hidden', !isImages);
  fel.videosPane?.classList.toggle('hidden', !isVideos);
  if (fel.uploadIcon) fel.uploadIcon.textContent = isVideos ? 'video_call' : 'add_photo_alternate';
  if (fel.uploadLabel) fel.uploadLabel.textContent = isVideos ? 'Video' : 'Upload';
  if (isImages) renderFloatImages();
  if (isVideos) renderFloatVideos();
}

function formatFloatCountdown(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function getActiveFloatVideos() {
  const now = Date.now();
  return (floatState.videos || []).filter((v) => v && Date.parse(v.expires_at) > now);
}

function renderFloatVideos() {
  const active = getActiveFloatVideos();
  if (fel.videosCount) {
    fel.videosCount.textContent = String(active.length);
    fel.videosCount.classList.toggle('hidden', active.length === 0);
  }
  if (!fel.videosList || !fel.videosEmpty) return;
  fel.videosEmpty.classList.toggle('hidden', active.length > 0);
  fel.videosList.classList.toggle('hidden', active.length === 0);
  fel.videosList.innerHTML = '';

  active.forEach((video) => {
    const remaining = Date.parse(video.expires_at) - Date.now();
    const card = document.createElement('div');
    card.className = 'note-video-card';
    card.innerHTML = `
      <video controls playsinline preload="metadata" src="${escapeHtml(video.public_url)}" style="max-height:185px;"></video>
      <div class="note-video-footer" style="padding:7px 9px;">
        <div class="note-video-meta">
          <div class="note-video-name" style="font-size:11px;">${escapeHtml(video.file_name || 'video.mp4')}</div>
          <span class="video-ttl-pill" data-float-video-exp="${escapeHtml(video.expires_at)}">
            <span>${formatFloatCountdown(remaining)} left</span>
          </span>
        </div>
        <div class="note-video-actions">
          <button type="button" class="sticky-upload-btn" data-float-dl title="Download video">
            <span class="material-symbols-outlined" style="font-size:13px;">download</span>
          </button>
          <button type="button" class="sticky-icon-btn close-btn" data-float-del title="Delete video">
            <span class="material-symbols-outlined" style="font-size:14px;">delete</span>
          </button>
        </div>
      </div>
    `;

    card.querySelector('[data-float-dl]').addEventListener('click', async () => {
      try {
        showFloatToast('Downloading video...');
        const res = await fetch(video.public_url);
        if (!res.ok) throw new Error('Video expired');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = video.file_name || 'hoverpad-video.mp4';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } catch (_e) {
        showFloatToast('Video expired or unavailable', false);
      }
    });

    card.querySelector('[data-float-del]').addEventListener('click', () => {
      floatState.videos = floatState.videos.filter((v) => v.id !== video.id);
      renderFloatVideos();
      const delPayload = { id: floatState.noteId, deleteVideoId: video.id };
      if (window.hoverpadDesktop) {
        window.hoverpadDesktop.sendFloatingNoteEdit(delPayload);
      } else {
        (window.parent?.opener || window.opener)?.postMessage({ type: 'note-pad:edit', payload: delPayload }, '*');
      }
    });

    fel.videosList.appendChild(card);
  });
}

setInterval(() => {
  const now = Date.now();
  let expiredAny = false;
  document.querySelectorAll('[data-float-video-exp]').forEach((elBadge) => {
    const exp = Date.parse(elBadge.getAttribute('data-float-video-exp') || '');
    const diff = exp - now;
    const sp = elBadge.querySelector('span');
    if (diff <= 0) {
      expiredAny = true;
      if (sp) sp.textContent = 'Expired';
    } else if (sp) {
      sp.textContent = `${formatFloatCountdown(diff)} left`;
    }
  });
  if (expiredAny) {
    floatState.videos = getActiveFloatVideos();
    renderFloatVideos();
  }
}, 1000);

function normalizeImagesList(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((img) => img && typeof img.dataUrl === 'string' && img.dataUrl.startsWith('data:image/'));
}

function updateImagesBadge() {
  const count = floatState.images.length;
  if (fel.imagesCount) {
    fel.imagesCount.textContent = String(count);
    fel.imagesCount.classList.toggle('hidden', count === 0);
  }
}

function renderFloatImages() {
  updateImagesBadge();
  const list = floatState.images;
  fel.imagesEmpty.classList.toggle('hidden', list.length > 0);
  fel.imagesGrid.classList.toggle('hidden', list.length === 0);
  fel.imagesGrid.innerHTML = '';

  list.forEach((img) => {
    const tile = document.createElement('div');
    tile.className = 'sticky-image-tile';
    tile.title = img.name || 'Click to view full size';
    tile.innerHTML = `
      <img src="${img.dataUrl}" alt="${escapeHtml(img.name || 'Note image')}" />
      <button type="button" class="sticky-image-del" title="Remove image" aria-label="Remove image">
        <span class="material-symbols-outlined" style="font-size:14px;">close</span>
      </button>
    `;

    tile.querySelector('.sticky-image-del').addEventListener('click', (e) => {
      e.stopPropagation();
      floatState.images = floatState.images.filter((item) => item.id !== img.id);
      renderFloatImages();
      emitEditToMain(true);
      showFloatToast('Image removed');
    });

    tile.addEventListener('click', () => {
      fel.lightboxImg.src = img.dataUrl;
      fel.lightboxName.textContent = img.name || 'Image';
      fel.lightbox.classList.remove('hidden');
    });

    fel.imagesGrid.appendChild(tile);
  });
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        const MAX_DIM = 1280;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const scale = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const mime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
        let dataUrl = canvas.toDataURL(mime, 0.8);
        if (!dataUrl.startsWith('data:image/')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        }
        resolve({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || 'Image',
          dataUrl,
          created_at: new Date().toISOString()
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleFloatImageFiles(files) {
  const imageFiles = Array.from(files || []).filter((f) => f && f.type && f.type.startsWith('image/'));
  if (imageFiles.length === 0) return;

  if (floatState.images.length + imageFiles.length > 12) {
    showFloatToast('Maximum 12 images per note', false);
    return;
  }

  fel.statusText.textContent = 'Uploading image...';
  let added = 0;
  for (const file of imageFiles) {
    try {
      const item = await compressImageFile(file);
      floatState.images.push(item);
      added += 1;
    } catch (_err) {
      showFloatToast(`Failed to process ${file.name || 'image'}`, false);
    }
  }

  if (added > 0) {
    setFloatTab('images');
    renderFloatImages();
    emitEditToMain(true);
    showFloatToast(added === 1 ? 'Image added' : `${added} images added`);
  }
}

function emitEditToMain(immediate = false) {
  if (!floatState.noteId) return;
  fel.statusText.textContent = 'Syncing...';
  if (floatState.editTimer) clearTimeout(floatState.editTimer);

  const sendNow = async () => {
    const editPayload = {
      id: floatState.noteId,
      title: fel.titleInput.value,
      content: fel.textarea.value,
      images: floatState.images
    };
    if (window.hoverpadDesktop) {
      await window.hoverpadDesktop.sendFloatingNoteEdit(editPayload);
    } else {
      window.parent?.opener?.postMessage({ type: 'note-pad:edit', payload: editPayload }, '*');
      window.opener?.postMessage({ type: 'note-pad:edit', payload: editPayload }, '*');
    }
    fel.statusText.textContent = 'Synced';
  };

  if (immediate) {
    sendNow();
  } else {
    floatState.editTimer = setTimeout(sendNow, 220);
  }
}

function applyIncomingPayload(payload) {
  if (!payload) return;
  floatState.noteId = payload.id;
  floatState.projectName = payload.projectName || 'HoverPad';
  if (payload.theme) applyFloatTheme(payload.theme);
  fel.projectName.textContent = floatState.projectName;

  if (document.activeElement !== fel.titleInput) {
    floatState.title = payload.title || '';
    fel.titleInput.value = floatState.title;
  }
  if (document.activeElement !== fel.textarea) {
    floatState.content = payload.content || '';
    fel.textarea.value = floatState.content;
  }
  if (Array.isArray(payload.images)) {
    floatState.images = normalizeImagesList(payload.images);
    renderFloatImages();
  }
  if (Array.isArray(payload.videos)) {
    floatState.videos = payload.videos;
    renderFloatVideos();
  }
}

(function initFloatingNote() {
  if (window.hoverpadDesktop) {
    window.hoverpadDesktop.onFloatingNoteData(applyIncomingPayload);
    window.hoverpadDesktop.onFloatingNoteTheme((theme) => {
      applyFloatTheme(theme);
    });
  }

  window.addEventListener('message', (e) => {
    if (e.data?.type === 'note-pad:data') {
      applyIncomingPayload(e.data.payload);
    } else if (e.data?.type === 'note-pad:theme') {
      applyFloatTheme(e.data.theme);
    }
  });

  fel.opacitySlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (window.hoverpadDesktop) {
      window.hoverpadDesktop.setFloatingNoteOpacity(val);
    } else {
      document.body.style.opacity = String(val);
    }
  });

  fel.btnOpenMain.addEventListener('click', () => {
    if (window.hoverpadDesktop) {
      window.hoverpadDesktop.focusMainWorkspace(floatState.noteId);
    } else {
      (window.parent?.opener || window.opener)?.focus?.();
    }
  });

  fel.btnClose.addEventListener('click', () => {
    if (window.hoverpadDesktop) {
      window.hoverpadDesktop.close();
    } else {
      (window.parent !== window ? window.parent : window).close();
    }
  });

  fel.tabText.addEventListener('click', () => setFloatTab('text'));
  fel.tabImages.addEventListener('click', () => setFloatTab('images'));
  fel.tabVideos?.addEventListener('click', () => setFloatTab('videos'));

  function triggerFloatVideoUpload() {
    const reqPayload = { id: floatState.noteId, requestVideoUpload: true };
    if (window.hoverpadDesktop) {
      window.hoverpadDesktop.sendFloatingNoteEdit(reqPayload);
    } else {
      (window.parent?.opener || window.opener)?.postMessage({ type: 'note-pad:edit', payload: reqPayload }, '*');
    }
  }

  fel.btnUploadImage.addEventListener('click', () => {
    if (floatState.tab === 'videos') {
      triggerFloatVideoUpload();
    } else {
      fel.fileInput.click();
    }
  });
  fel.imagesEmpty.addEventListener('click', () => fel.fileInput.click());
  fel.videosEmpty?.addEventListener('click', triggerFloatVideoUpload);
  fel.fileInput.addEventListener('change', async (e) => {
    await handleFloatImageFiles(e.target.files);
    fel.fileInput.value = '';
  });

  // Drag & Drop image support onto the sticky note
  fel.dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  fel.dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) {
      await handleFloatImageFiles(e.dataTransfer.files);
    }
  });

  // Paste image directly with Ctrl+V anywhere in the sticky note
  window.addEventListener('paste', async (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files = [];
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      await handleFloatImageFiles(files);
    }
  });

  fel.btnCloseLightbox.addEventListener('click', () => fel.lightbox.classList.add('hidden'));
  fel.lightbox.addEventListener('click', (e) => {
    if (e.target === fel.lightbox) fel.lightbox.classList.add('hidden');
  });

  fel.titleInput.addEventListener('input', () => {
    floatState.title = fel.titleInput.value;
    emitEditToMain(false);
  });

  fel.textarea.addEventListener('input', () => {
    floatState.content = fel.textarea.value;
    emitEditToMain(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !fel.lightbox.classList.contains('hidden')) {
      fel.lightbox.classList.add('hidden');
    }
  });
})();
