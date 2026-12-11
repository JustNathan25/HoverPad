/**
 * HoverPad — Clean Floating Sticky Note Controller
 * Direct sticky-note text editing + Images tab with upload, paste & live workspace sync
 */

const floatState = {
  noteId: null,
  projectId: null,
  uploadAuth: null,
  title: '',
  content: '',
  images: [], // [{ id, name, dataUrl, created_at }]
  videos: [], // [{ id, file_name, public_url, size_bytes, expires_at }]
  videoUploads: [], // [{ id, fileName, sizeBytes, loadedBytes, percent, status, errorMsg }]
  projectName: 'HoverPad',
  theme: 'light',
  tab: 'text', // 'text' | 'media'
  editTimer: null,
  lastLocalInputAt: 0
};

const fel = {
  projectName: document.getElementById('float-project-name'),
  opacitySlider: document.getElementById('float-opacity-slider'),
  btnOpenMain: document.getElementById('btn-float-open-main'),
  btnClose: document.getElementById('btn-float-close'),
  titleInput: document.getElementById('float-note-title'),
  tabText: document.getElementById('float-tab-text'),
  tabMedia: document.getElementById('float-tab-media'),
  mediaCount: document.getElementById('float-media-count'),
  btnUploadMedia: document.getElementById('btn-float-upload-media'),
  mediaFileInput: document.getElementById('float-media-file-input'),
  dropZone: document.getElementById('float-drop-zone'),
  dropOverlay: document.getElementById('float-drop-overlay'),
  textarea: document.getElementById('float-content-textarea'),
  mediaPane: document.getElementById('float-media-pane'),
  mediaEmpty: document.getElementById('float-media-empty'),
  imagesGrid: document.getElementById('float-images-grid'),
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

function syncFloatMediaEmptyAndBadge() {
  const imgCount = floatState.images.length;
  const vidCount = getActiveFloatVideos().length;
  const upCount = (floatState.videoUploads || []).length;
  const total = imgCount + vidCount;
  if (fel.mediaCount) {
    fel.mediaCount.textContent = String(total);
    fel.mediaCount.classList.toggle('hidden', total === 0);
  }
  const hasAny = imgCount > 0 || vidCount > 0 || upCount > 0;
  fel.mediaEmpty?.classList.toggle('hidden', hasAny);
}

function setFloatTab(tab) {
  floatState.tab = tab === 'media' || tab === 'images' || tab === 'videos' ? 'media' : 'text';
  const isMedia = floatState.tab === 'media';
  fel.tabText.classList.toggle('active', !isMedia);
  fel.tabMedia?.classList.toggle('active', isMedia);
  fel.textarea.classList.toggle('hidden', isMedia);
  fel.mediaPane?.classList.toggle('hidden', !isMedia);
  if (isMedia) {
    renderFloatVideos();
    renderFloatImages();
  }
}

function formatFloatCountdown(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function getActiveFloatVideos() {
  const now = Date.now();
  return (floatState.videos || []).filter((v) => v && Date.parse(v.expires_at) > now);
}

const FLOAT_MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const FLOAT_IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico)$/i;
const FLOAT_VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv|ogg|ogv|avi|wmv|3gp|mpeg|mpg)$/i;

function isFloatImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return FLOAT_IMAGE_EXT_RE.test(file.name || '');
}

function isFloatVideoFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  return FLOAT_VIDEO_EXT_RE.test(file.name || '');
}

function guessFloatVideoMime(file) {
  if (file?.type && file.type.startsWith('video/')) return file.type;
  const name = (file?.name || '').toLowerCase();
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.ogg') || name.endsWith('.ogv')) return 'video/ogg';
  if (name.endsWith('.mkv')) return 'video/x-matroska';
  if (name.endsWith('.avi')) return 'video/x-msvideo';
  if (name.endsWith('.m4v')) return 'video/x-m4v';
  return 'video/mp4';
}

function formatFloatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function updateFloatUploadCardDom(up) {
  if (!up || !fel.videosList) return;
  const card = fel.videosList.querySelector(`[data-upload-id="${CSS.escape(up.id)}"]`);
  if (!card) return;
  card.classList.toggle('is-error', up.status === 'error');
  const pctEl = card.querySelector('[data-upload-pct]');
  const barEl = card.querySelector('[data-upload-bar]');
  const statusEl = card.querySelector('[data-upload-status]');
  if (pctEl) pctEl.textContent = up.status === 'error' ? 'Failed' : `${up.percent}%`;
  if (barEl) barEl.style.width = `${Math.max(2, Math.min(100, up.percent || 0))}%`;
  if (statusEl) {
    statusEl.textContent =
      up.status === 'error'
        ? up.errorMsg || 'Upload failed'
        : up.status === 'saving'
        ? 'Finalizing...'
        : `${formatFloatBytes(up.loadedBytes)} / ${formatFloatBytes(up.sizeBytes)}`;
  }
}

function uploadFloatVideoWithProgress(storagePath, file, contentType, onProgress) {
  const auth = floatState.uploadAuth;
  if (!auth || !auth.accessToken || !auth.supabaseUrl) {
    return Promise.reject(new Error('Open the main HoverPad window to refresh your session'));
  }
  const encodedPath = storagePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const uploadUrl = `${auth.supabaseUrl}/storage/v1/object/${auth.bucket || 'note-videos'}/${encodedPath}`;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl, true);
    xhr.setRequestHeader('Authorization', `Bearer ${auth.accessToken}`);
    xhr.setRequestHeader('apikey', auth.supabaseKey);
    xhr.setRequestHeader('Content-Type', contentType || 'video/mp4');
    xhr.setRequestHeader('x-upsert', 'false');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        onProgress(pct, ev.loaded, ev.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === 'function') onProgress(100, file.size, file.size);
        resolve();
      } else {
        let msg = `Storage error (${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          msg = parsed.message || parsed.error || msg;
        } catch (_e) {}
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading video'));
    xhr.send(file);
  });
}

async function handleFloatVideoFiles(files) {
  const videoFiles = Array.from(files || []).filter((f) => isFloatVideoFile(f));
  if (videoFiles.length === 0) return;

  setFloatTab('videos');
  const tasks = [];

  for (const file of videoFiles) {
    const uploadId = `fvup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (file.size > FLOAT_MAX_VIDEO_BYTES) {
      showFloatToast(`${file.name} exceeds 50 MB limit`, false);
      floatState.videoUploads.unshift({
        id: uploadId,
        fileName: file.name || 'video.mp4',
        sizeBytes: file.size || 0,
        loadedBytes: 0,
        percent: 0,
        status: 'error',
        errorMsg: 'Exceeds 50 MB limit'
      });
      continue;
    }
    const item = {
      id: uploadId,
      fileName: file.name || 'video.mp4',
      sizeBytes: file.size || 0,
      loadedBytes: 0,
      percent: 0,
      status: 'uploading',
      errorMsg: ''
    };
    floatState.videoUploads.unshift(item);
    tasks.push({ file, item });
  }

  renderFloatVideos();

  await Promise.all(
    tasks.map(async ({ file, item }) => {
      const safeName = (file.name || 'video.mp4').replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${floatState.projectId || 'shared'}/${floatState.noteId}/${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${safeName}`;
      const mimeType = guessFloatVideoMime(file);

      try {
        await uploadFloatVideoWithProgress(storagePath, file, mimeType, (pct, loaded, total) => {
          item.percent = pct;
          item.loadedBytes = loaded;
          item.sizeBytes = total || file.size || 0;
          updateFloatUploadCardDom(item);
        });

        item.status = 'saving';
        item.percent = 100;
        updateFloatUploadCardDom(item);

        const metaPayload = {
          id: floatState.noteId,
          uploadedVideoMeta: {
            storagePath,
            fileName: file.name || 'video.mp4',
            mimeType,
            sizeBytes: file.size || 0
          }
        };
        if (window.hoverpadDesktop) {
          await window.hoverpadDesktop.sendFloatingNoteEdit(metaPayload);
        } else {
          (window.parent?.opener || window.opener)?.postMessage({ type: 'note-pad:edit', payload: metaPayload }, '*');
        }

        floatState.videoUploads = floatState.videoUploads.filter((u) => u.id !== item.id);
        renderFloatVideos();
        showFloatToast('Video uploaded (auto-deletes in 5 min)');
      } catch (err) {
        item.status = 'error';
        item.errorMsg = err?.message || 'Upload failed';
        renderFloatVideos();
        showFloatToast(`Upload failed: ${item.errorMsg}`, false);
      }
    })
  );
}

let activeFloatMiniVideo = null;

function closeFloatMiniVideoPlayer() {
  if (activeFloatMiniVideo) {
    const vid = activeFloatMiniVideo.querySelector('video');
    if (vid) {
      vid.pause();
      vid.src = '';
    }
    activeFloatMiniVideo.remove();
    activeFloatMiniVideo = null;
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeFloatMiniVideoPlayer();
});

function openFloatMiniVideoPlayer(video, triggerDownload, triggerDelete) {
  if (!video || !video.public_url) return;
  closeFloatMiniVideoPlayer();

  const backdrop = document.createElement('div');
  backdrop.className = 'mini-video-backdrop';
  backdrop.style.padding = '10px';
  backdrop.innerHTML = `
    <div class="mini-video-player" style="width:min(360px, calc(100vw - 20px));">
      <div class="mini-video-header" style="padding:7px 10px;">
        <span class="mini-video-title" style="font-size:11px;" title="${escapeHtml(video.file_name || 'Video')}">${escapeHtml(video.file_name || 'Video')}</span>
        <div class="mini-video-controls">
          <button type="button" class="sticky-upload-btn" data-fmini-dl title="Download video">
            <span class="material-symbols-outlined" style="font-size:13px;">download</span>
          </button>
          <button type="button" class="sticky-icon-btn close-btn" data-fmini-close title="Close player">
            <span class="material-symbols-outlined" style="font-size:15px;">close</span>
          </button>
        </div>
      </div>
      <video controls autoplay playsinline src="${escapeHtml(video.public_url)}" style="max-height:min(55vh, 240px);"></video>
    </div>
  `;

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeFloatMiniVideoPlayer();
  });
  backdrop.querySelector('[data-fmini-close]').addEventListener('click', closeFloatMiniVideoPlayer);
  backdrop.querySelector('[data-fmini-dl]').addEventListener('click', triggerDownload);
  backdrop.querySelector('.mini-video-player').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    showFloatMediaContextMenu(e.clientX, e.clientY, [
      {
        icon: 'link',
        label: 'Copy Video Link',
        onClick: async () => {
          if (window.hoverpadDesktop?.copyText) {
            await window.hoverpadDesktop.copyText(video.public_url);
          } else {
            await navigator.clipboard?.writeText?.(video.public_url);
          }
          showFloatToast('Video link copied');
        }
      },
      { icon: 'download', label: 'Download', onClick: triggerDownload },
      { divider: true },
      {
        icon: 'delete',
        label: 'Delete',
        danger: true,
        onClick: () => {
          triggerDelete();
          closeFloatMiniVideoPlayer();
        }
      }
    ]);
  });

  document.body.appendChild(backdrop);
  activeFloatMiniVideo = backdrop;
}

function renderFloatVideos() {
  const active = getActiveFloatVideos();
  const uploads = floatState.videoUploads || [];
  syncFloatMediaEmptyAndBadge();
  if (!fel.videosList) return;
  const hasAny = active.length > 0 || uploads.length > 0;
  fel.videosList.classList.toggle('hidden', !hasAny);
  fel.videosList.innerHTML = '';

  uploads.forEach((up) => {
    const card = document.createElement('div');
    card.className = `note-video-upload-card${up.status === 'error' ? ' is-error' : ''}`;
    card.setAttribute('data-upload-id', up.id);
    const statusText =
      up.status === 'error'
        ? up.errorMsg || 'Upload failed'
        : up.status === 'saving'
        ? 'Finalizing...'
        : `${formatFloatBytes(up.loadedBytes)} / ${formatFloatBytes(up.sizeBytes)}`;
    card.innerHTML = `
      <div class="video-upload-header">
        <div class="video-upload-title-wrap">
          <span class="material-symbols-outlined" style="font-size:14px;color:${up.status === 'error' ? 'var(--danger)' : 'var(--accent-text)'};">${up.status === 'error' ? 'error' : 'cloud_upload'}</span>
          <span class="video-upload-name" style="font-size:11px;">${escapeHtml(up.fileName)}</span>
        </div>
        <span class="video-upload-percent" data-upload-pct>${up.status === 'error' ? 'Failed' : `${up.percent}%`}</span>
      </div>
      <div class="video-upload-bar-track">
        <div class="video-upload-bar-fill" data-upload-bar style="width:${Math.max(2, Math.min(100, up.percent || 0))}%;"></div>
      </div>
      <div class="video-upload-sub">
        <span data-upload-status>${escapeHtml(statusText)}</span>
        ${up.status === 'error' ? '<button type="button" class="sticky-upload-btn" data-float-dismiss style="padding:1px 6px;font-size:10px;">Dismiss</button>' : ''}
      </div>
    `;
    const dismissBtn = card.querySelector('[data-float-dismiss]');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        floatState.videoUploads = floatState.videoUploads.filter((u) => u.id !== up.id);
        renderFloatVideos();
      });
    }
    fel.videosList.appendChild(card);
  });

  active.forEach((video) => {
    const remaining = Date.parse(video.expires_at) - Date.now();
    const card = document.createElement('div');
    card.className = 'note-video-card';
    card.innerHTML = `
      <div class="note-video-thumb" data-float-play style="max-height:140px;" title="Click to play • Right-click for options">
        <video muted playsinline preload="metadata" src="${escapeHtml(video.public_url)}#t=0.1"></video>
        <span class="note-video-badge">
          <span class="material-symbols-outlined" style="font-size:11px;">videocam</span>
          <span>VIDEO</span>
        </span>
        <span class="note-video-play-btn" style="width:38px;height:38px;">
          <span class="material-symbols-outlined" style="font-size:20px;">play_arrow</span>
        </span>
      </div>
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

    const triggerDownloadFloatVideo = async () => {
      const fileName = video.file_name || 'hoverpad-video.mp4';
      try {
        if (window.hoverpadDesktop?.saveMediaFile) {
          showFloatToast(`Saving ${fileName}...`);
          const res = await window.hoverpadDesktop.saveMediaFile({ url: video.public_url, fileName });
          if (res?.saved) {
            showFloatToast(`Saved ${fileName}`);
          } else if (!res?.canceled) {
            showFloatToast(res?.error || 'Could not save video', false);
          }
          return;
        }
        showFloatToast('Downloading video...');
        const res = await fetch(video.public_url);
        if (!res.ok) throw new Error('Video expired');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } catch (_e) {
        const dlUrl = `${video.public_url}${video.public_url.includes('?') ? '&' : '?'}download=${encodeURIComponent(fileName)}`;
        if (window.hoverpadDesktop?.openExternal) {
          window.hoverpadDesktop.openExternal(dlUrl);
          showFloatToast(`Opening download for ${fileName}`);
        } else {
          showFloatToast('Video expired or unavailable', false);
        }
      }
    };

    const triggerDeleteFloatVideo = () => {
      floatState.videos = floatState.videos.filter((v) => v.id !== video.id);
      renderFloatVideos();
      const delPayload = { id: floatState.noteId, deleteVideoId: video.id };
      if (window.hoverpadDesktop) {
        window.hoverpadDesktop.sendFloatingNoteEdit(delPayload);
      } else {
        (window.parent?.opener || window.opener)?.postMessage({ type: 'note-pad:edit', payload: delPayload }, '*');
      }
    };

    card.querySelector('[data-float-play]').addEventListener('click', () => {
      openFloatMiniVideoPlayer(video, triggerDownloadFloatVideo, triggerDeleteFloatVideo);
    });
    card.querySelector('[data-float-dl]').addEventListener('click', triggerDownloadFloatVideo);
    card.querySelector('[data-float-del]').addEventListener('click', triggerDeleteFloatVideo);
    card.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showFloatMediaContextMenu(e.clientX, e.clientY, [
        {
          icon: 'link',
          label: 'Copy Video Link',
          onClick: async () => {
            if (window.hoverpadDesktop?.copyText) {
              await window.hoverpadDesktop.copyText(video.public_url);
            } else {
              await navigator.clipboard?.writeText?.(video.public_url);
            }
            showFloatToast('Video link copied');
          }
        },
        { icon: 'download', label: 'Download', onClick: triggerDownloadFloatVideo },
        { divider: true },
        { icon: 'delete', label: 'Delete', danger: true, onClick: triggerDeleteFloatVideo }
      ]);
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

let activeFloatCtxMenu = null;

function closeFloatMediaContextMenu() {
  if (activeFloatCtxMenu) {
    activeFloatCtxMenu.remove();
    activeFloatCtxMenu = null;
  }
}

document.addEventListener('click', closeFloatMediaContextMenu);
document.addEventListener('scroll', closeFloatMediaContextMenu, true);
window.addEventListener('blur', closeFloatMediaContextMenu);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeFloatMediaContextMenu();
});

function showFloatMediaContextMenu(clientX, clientY, items) {
  closeFloatMediaContextMenu();
  const menu = document.createElement('div');
  menu.className = 'media-context-menu';

  items.forEach((item) => {
    if (item.divider) {
      const div = document.createElement('div');
      div.className = 'media-context-divider';
      menu.appendChild(div);
      return;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `media-context-item${item.danger ? ' danger' : ''}`;
    btn.innerHTML = `
      <span class="material-symbols-outlined">${escapeHtml(item.icon)}</span>
      <span>${escapeHtml(item.label)}</span>
    `;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeFloatMediaContextMenu();
      item.onClick?.();
    });
    menu.appendChild(btn);
  });

  document.body.appendChild(menu);
  activeFloatCtxMenu = menu;

  const rect = menu.getBoundingClientRect();
  const left = Math.max(6, Math.min(clientX, window.innerWidth - rect.width - 6));
  const top = Math.max(6, Math.min(clientY, window.innerHeight - rect.height - 6));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function getSafeFloatImageFileName(img) {
  const base = (img?.name || 'hoverpad-image').replace(/[<>:"/\\|?*]/g, '_').trim() || 'hoverpad-image';
  if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(base)) return base;
  const mimeMatch = String(img?.dataUrl || '').match(/^data:image\/([a-z0-9+.-]+);/i);
  const ext = mimeMatch ? mimeMatch[1].replace('jpeg', 'jpg') : 'png';
  return `${base}.${ext}`;
}

function floatDataUrlToBlob(dataUrl) {
  const parts = String(dataUrl || '').split(',');
  if (parts.length < 2) throw new Error('Invalid image data');
  const mimeMatch = parts[0].match(/data:([^;]+);/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function copyFloatImageToClipboard(img) {
  if (!img || !img.dataUrl) return;
  try {
    if (window.hoverpadDesktop?.copyImage) {
      const ok = await window.hoverpadDesktop.copyImage(img.dataUrl);
      if (ok) {
        showFloatToast('Image copied');
        return;
      }
    }
    if (navigator.clipboard && window.ClipboardItem) {
      const blob = floatDataUrlToBlob(img.dataUrl);
      const pngBlob = blob.type === 'image/png' ? blob : await new Promise((resolve) => {
        const image = new Image();
        image.onload = () => {
          const c = document.createElement('canvas');
          c.width = image.width;
          c.height = image.height;
          c.getContext('2d').drawImage(image, 0, 0);
          c.toBlob((b) => resolve(b || blob), 'image/png');
        };
        image.onerror = () => resolve(blob);
        image.src = img.dataUrl;
      });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      showFloatToast('Image copied');
      return;
    }
    showFloatToast('Could not copy image', false);
  } catch (_e) {
    showFloatToast('Could not copy image', false);
  }
}

async function downloadFloatImage(img) {
  if (!img || !img.dataUrl) return;
  const fileName = getSafeFloatImageFileName(img);
  try {
    if (window.hoverpadDesktop?.saveMediaFile) {
      const res = await window.hoverpadDesktop.saveMediaFile({ dataUrl: img.dataUrl, fileName });
      if (res?.saved) {
        showFloatToast(`Saved ${fileName}`);
      } else if (!res?.canceled) {
        showFloatToast(res?.error || 'Could not save image', false);
      }
      return;
    }
    const a = document.createElement('a');
    a.href = img.dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showFloatToast(`Downloading ${fileName}`);
  } catch (_e) {
    showFloatToast('Could not download image', false);
  }
}

function renderFloatImages() {
  syncFloatMediaEmptyAndBadge();
  const list = floatState.images;
  fel.imagesGrid.classList.toggle('hidden', list.length === 0);
  fel.imagesGrid.innerHTML = '';

  const removeFloatImage = (img) => {
    floatState.images = floatState.images.filter((item) => item.id !== img.id);
    renderFloatImages();
    emitEditToMain(true);
    showFloatToast('Image removed');
  };

  list.forEach((img) => {
    const tile = document.createElement('div');
    tile.className = 'sticky-image-tile';
    tile.title = `${img.name || 'Image'} • Right-click for Copy, Download, Delete`;
    tile.innerHTML = `
      <img src="${img.dataUrl}" alt="${escapeHtml(img.name || 'Note image')}" />
      <button type="button" class="note-image-dl-btn" style="top:5px;right:30px;width:22px;height:22px;" title="Download image" aria-label="Download image">
        <span class="material-symbols-outlined" style="font-size:13px;">download</span>
      </button>
      <button type="button" class="sticky-image-del" title="Remove image" aria-label="Remove image">
        <span class="material-symbols-outlined" style="font-size:14px;">close</span>
      </button>
    `;

    tile.querySelector('.note-image-dl-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      downloadFloatImage(img);
    });

    tile.querySelector('.sticky-image-del').addEventListener('click', (e) => {
      e.stopPropagation();
      removeFloatImage(img);
    });

    tile.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showFloatMediaContextMenu(e.clientX, e.clientY, [
        { icon: 'content_copy', label: 'Copy Image', onClick: () => copyFloatImageToClipboard(img) },
        { icon: 'download', label: 'Download', onClick: () => downloadFloatImage(img) },
        { divider: true },
        { icon: 'delete', label: 'Delete', danger: true, onClick: () => removeFloatImage(img) }
      ]);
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
  const imageFiles = Array.from(files || []).filter((f) => isFloatImageFile(f));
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
    floatState.editTimer = setTimeout(sendNow, 120);
  }
}

function applyIncomingPayload(payload) {
  if (!payload) return;
  floatState.noteId = payload.id;
  if (payload.projectId) floatState.projectId = payload.projectId;
  if (payload.uploadAuth) floatState.uploadAuth = payload.uploadAuth;
  floatState.projectName = payload.projectName || 'HoverPad';
  if (payload.theme) applyFloatTheme(payload.theme);
  fel.projectName.textContent = floatState.projectName;

  const isWindowFocused = document.hasFocus();
  const recentlyTyped = Date.now() - floatState.lastLocalInputAt < 500;
  const activelyTypingTitle = isWindowFocused && document.activeElement === fel.titleInput && recentlyTyped;
  const activelyTypingContent = isWindowFocused && document.activeElement === fel.textarea && recentlyTyped;

  const incomingTitle = payload.title || '';
  if (!activelyTypingTitle && fel.titleInput.value !== incomingTitle) {
    floatState.title = incomingTitle;
    fel.titleInput.value = incomingTitle;
  }

  const incomingContent = payload.content || '';
  if (!activelyTypingContent && fel.textarea.value !== incomingContent) {
    floatState.content = incomingContent;
    if (isWindowFocused && document.activeElement === fel.textarea) {
      const selStart = fel.textarea.selectionStart;
      const selEnd = fel.textarea.selectionEnd;
      fel.textarea.value = incomingContent;
      fel.textarea.setSelectionRange(
        Math.min(selStart, incomingContent.length),
        Math.min(selEnd, incomingContent.length)
      );
    } else {
      fel.textarea.value = incomingContent;
    }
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
  fel.tabMedia?.addEventListener('click', () => setFloatTab('media'));

  async function handleFloatMediaFiles(files) {
    const list = Array.from(files || []);
    if (list.length === 0) return;
    const imgs = list.filter((f) => isFloatImageFile(f));
    const vids = list.filter((f) => isFloatVideoFile(f));
    if (imgs.length === 0 && vids.length === 0) {
      showFloatToast('Drop image or video files', false);
      return;
    }
    if (imgs.length > 0) await handleFloatImageFiles(imgs);
    if (vids.length > 0) await handleFloatVideoFiles(vids);
  }

  fel.btnUploadMedia?.addEventListener('click', () => fel.mediaFileInput?.click());
  fel.mediaEmpty?.addEventListener('click', () => fel.mediaFileInput?.click());
  fel.mediaFileInput?.addEventListener('change', async (e) => {
    await handleFloatMediaFiles(e.target.files);
    fel.mediaFileInput.value = '';
  });

  // Drag & Drop image + video support onto the sticky note
  let floatDragDepth = 0;
  function hasFloatDraggedFiles(e) {
    const types = e.dataTransfer?.types;
    return types && Array.from(types).includes('Files');
  }
  window.addEventListener('dragover', (e) => {
    if (hasFloatDraggedFiles(e)) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    if (hasFloatDraggedFiles(e)) e.preventDefault();
  });

  fel.dropZone.addEventListener('dragenter', (e) => {
    if (!hasFloatDraggedFiles(e)) return;
    e.preventDefault();
    floatDragDepth += 1;
    fel.dropOverlay?.classList.remove('hidden');
  });
  fel.dropZone.addEventListener('dragover', (e) => {
    if (!hasFloatDraggedFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  fel.dropZone.addEventListener('dragleave', (e) => {
    if (!hasFloatDraggedFiles(e)) return;
    floatDragDepth = Math.max(0, floatDragDepth - 1);
    if (floatDragDepth === 0) {
      fel.dropOverlay?.classList.add('hidden');
    }
  });
  fel.dropZone.addEventListener('drop', async (e) => {
    floatDragDepth = 0;
    fel.dropOverlay?.classList.add('hidden');
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length === 0) return;
    e.preventDefault();
    e.stopPropagation();

    await handleFloatMediaFiles(dropped);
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
    floatState.lastLocalInputAt = Date.now();
    floatState.title = fel.titleInput.value;
    emitEditToMain(false);
  });

  fel.textarea.addEventListener('input', () => {
    floatState.lastLocalInputAt = Date.now();
    floatState.content = fel.textarea.value;
    emitEditToMain(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !fel.lightbox.classList.contains('hidden')) {
      fel.lightbox.classList.add('hidden');
    }
  });
})();
