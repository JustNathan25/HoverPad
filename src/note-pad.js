/**
 * HoverPad — Clean Floating Sticky Note Controller
 * Direct sticky-note text editing + Images tab with upload, paste & live workspace sync
 */

const floatState = {
  noteId: null,
  title: '',
  content: '',
  images: [], // [{ id, name, dataUrl, created_at }]
  projectName: 'HoverPad',
  theme: 'light',
  tab: 'text', // 'text' | 'images'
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
  imagesCount: document.getElementById('float-images-count'),
  btnUploadImage: document.getElementById('btn-float-upload-image'),
  fileInput: document.getElementById('float-image-file-input'),
  dropZone: document.getElementById('float-drop-zone'),
  textarea: document.getElementById('float-content-textarea'),
  imagesPane: document.getElementById('float-images-pane'),
  imagesEmpty: document.getElementById('float-images-empty'),
  imagesGrid: document.getElementById('float-images-grid'),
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
  floatState.tab = tab === 'images' ? 'images' : 'text';
  const isImages = floatState.tab === 'images';
  fel.tabText.classList.toggle('active', !isImages);
  fel.tabImages.classList.toggle('active', isImages);
  fel.textarea.classList.toggle('hidden', isImages);
  fel.imagesPane.classList.toggle('hidden', !isImages);
  if (isImages) {
    renderFloatImages();
  }
}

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

  fel.btnUploadImage.addEventListener('click', () => fel.fileInput.click());
  fel.imagesEmpty.addEventListener('click', () => fel.fileInput.click());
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
