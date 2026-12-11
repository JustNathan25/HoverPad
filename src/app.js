/**
 * HoverPad — Collaborative Floating Notes & Multi-Device Clipboard App
 * Google Stitch Apple macOS Daylight & Dark Edition
 * Only individual notes can be pinned as floating Always-On-Top windows
 */

const SUPABASE_URL = 'https://sdijafgznorbgusivxbj.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_mSFUO2LABk8Rgp-mz9h2qg_6_QENmpQ';
const E2EE_PREFIX = 'E2EE_V1:';
const OFFLINE_CACHE_KEY = 'hoverpad_offline_cache_v1';
const OFFLINE_QUEUE_KEY = 'hoverpad_offline_queue_v1';
const NOTIF_STORAGE_KEY = 'hoverpad_notifications_v1';
const APP_CURRENT_VERSION = '2.9.5';
const GITHUB_VERSION_MANIFEST_URL = 'https://raw.githubusercontent.com/JustNathan25/HoverPad/main/version.json';

const hoverpadAuthStorage = window.hoverpadDesktop?.authStorage
  ? {
      async getItem(key) {
        try {
          const fromDisk = await window.hoverpadDesktop.authStorage.getItem(key);
          if (fromDisk !== null && fromDisk !== undefined) return fromDisk;
        } catch (_e) {}
        try {
          const fromLocal = window.localStorage.getItem(key);
          if (fromLocal !== null) {
            window.hoverpadDesktop.authStorage.setItem(key, fromLocal).catch(() => {});
          }
          return fromLocal;
        } catch (_e) {
          return null;
        }
      },
      async setItem(key, value) {
        try {
          window.localStorage.setItem(key, value);
        } catch (_e) {}
        try {
          await window.hoverpadDesktop.authStorage.setItem(key, value);
        } catch (_e) {}
      },
      async removeItem(key) {
        try {
          window.localStorage.removeItem(key);
        } catch (_e) {}
        try {
          await window.hoverpadDesktop.authStorage.removeItem(key);
        } catch (_e) {}
      }
    }
  : window.localStorage;

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: hoverpadAuthStorage
  },
  realtime: {
    params: { eventsPerSecond: 10 },
    heartbeatIntervalMs: 15000
  }
});

// Application State
const state = {
  user: null,
  profile: null,
  authMode: 'signin', // 'signin' | 'signup'
  theme: localStorage.getItem('hoverpad_theme') || 'light', // 'light' | 'dark'
  projects: [],
  activeProjectId: null,
  members: [],
  notes: [],
  activeNoteId: null,
  searchQuery: '',
  noteFilter: 'all', // 'all' | 'starred' | 'encrypted' | 'trash'
  editorSubtab: 'edit', // 'edit' | 'snippets'
  lastRevisionAtByNote: new Map(), // noteId -> timestamp ms
  pendingVarSnippet: null, // { lineText, label, isSecret, vars }
  pinnedFloatingNoteIds: new Set(), // Track which individual notes are currently pinned as floating windows on screen
  maskSecrets: localStorage.getItem('hoverpad_mask_secrets') !== 'false',
  autoClearClipboard: localStorage.getItem('hoverpad_autoclear_clip') !== 'false',
  autoUpdate: localStorage.getItem('hoverpad_auto_update') !== 'false',
  appVersion: APP_CURRENT_VERSION,
  pendingUpdateManifest: null,
  updateReadyToReload: false,
  notifications: [],
  closeToTray: true,
  launchAtStartup: false,
  revealedSecretLines: new Set(),
  unlockedNotesPlaintext: new Map(), // noteId -> decrypted plaintext in memory
  unlockedNotesPassphrases: new Map(), // noteId -> passphrase in memory for live re-encryption
  noteVideosByNoteId: new Map(), // noteId -> video[] (5-minute ephemeral videos)
  videoUploadsByNoteId: new Map(), // noteId -> [{ id, fileName, sizeBytes, loadedBytes, percent, status, errorMsg }]
  accessToken: '',
  currentVisibleSnippets: [],
  clipboardClearTimeout: null,
  realtimeChannel: null,
  userChannel: null,
  onlineMemberIds: new Set(),
  clientInstanceId: `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  lastLocalEditAtByNote: new Map(), // noteId -> timestamp ms
  lastLiveBroadcastAt: 0,
  saveTimeout: null,
  saveTimeoutNoteId: null,
  typingClearTimeout: null,
  lastTypingBroadcast: 0
};

// Color Accent Map for Stitch Note Cards
const COLOR_ACCENT_MAP = {
  '#1e293b': '#64748b',
  '#1e3a5f': '#0071e3',
  '#144336': '#10b981',
  '#4d2c19': '#f59e0b',
  '#4c1d4b': '#ec4899'
};

// DOM Elements
const el = {
  authView: document.getElementById('auth-view'),
  workspaceView: document.getElementById('workspace-view'),
  tabSignin: document.getElementById('tab-signin'),
  tabSignup: document.getElementById('tab-signup'),
  groupDisplayName: document.getElementById('group-display-name'),
  groupTermsAgreement: document.getElementById('group-terms-agreement'),
  authTermsCheckbox: document.getElementById('auth-terms-checkbox'),
  btnOpenTerms: document.getElementById('btn-open-terms'),
  btnOpenPrivacy: document.getElementById('btn-open-privacy'),
  modalLegal: document.getElementById('modal-legal'),
  legalModalTitle: document.getElementById('legal-modal-title'),
  legalModalBody: document.getElementById('legal-modal-body'),
  authForm: document.getElementById('auth-form'),
  authName: document.getElementById('auth-name'),
  authEmail: document.getElementById('auth-email'),
  authPassword: document.getElementById('auth-password'),
  btnForgotPassword: document.getElementById('btn-forgot-password'),
  authError: document.getElementById('auth-error'),
  authInfo: document.getElementById('auth-info'),
  btnAuthSubmit: document.getElementById('btn-auth-submit'),
  modalResetPassword: document.getElementById('modal-reset-password'),
  formResetPassword: document.getElementById('form-reset-password'),
  resetNewPassword: document.getElementById('reset-new-password'),
  resetConfirmPassword: document.getElementById('reset-confirm-password'),
  resetPasswordError: document.getElementById('reset-password-error'),
  btnSubmitResetPassword: document.getElementById('btn-submit-reset-password'),
  btnOpenDeleteAccount: document.getElementById('btn-open-delete-account'),
  modalDeleteAccount: document.getElementById('modal-delete-account'),
  formDeleteAccount: document.getElementById('form-delete-account'),
  deleteAccountConfirmInput: document.getElementById('delete-account-confirm-input'),
  deleteAccountError: document.getElementById('delete-account-error'),
  btnConfirmDeleteAccount: document.getElementById('btn-confirm-delete-account'),

  // Window & Theme Controls
  btnTopbarUpdatePill: document.getElementById('btn-topbar-update-pill'),
  topbarUpdatePillLabel: document.getElementById('topbar-update-pill-label'),
  floatingNotesCountBadge: document.getElementById('floating-notes-count-badge'),
  floatingNotesCountLabel: document.getElementById('floating-notes-count-label'),
  btnThemeToggle: document.getElementById('btn-theme-toggle'),
  themeToggleIcon: document.getElementById('theme-toggle-icon'),
  themeToggleLabel: document.getElementById('theme-toggle-label'),
  btnMinimize: document.getElementById('btn-minimize'),
  btnMaximize: document.getElementById('btn-maximize'),
  btnClose: document.getElementById('btn-close'),
  topbarUserAvatar: document.getElementById('topbar-user-avatar'),

  // Sidebar & Projects
  workspaceLayout: document.getElementById('workspace-layout'),
  sidebarDrawerBackdrop: document.getElementById('sidebar-drawer-backdrop'),
  btnCloseSidebarDrawer: document.getElementById('btn-close-sidebar-drawer'),
  btnMobileBackNotes: document.getElementById('btn-mobile-back-notes'),
  navRail: document.getElementById('nav-rail'),
  sidebar: document.getElementById('sidebar'),
  btnToggleSidebar: document.getElementById('btn-toggle-sidebar'),
  projectsList: document.getElementById('projects-list'),
  currentProjectCode: document.getElementById('current-project-code'),
  inviteCodeStrip: document.getElementById('invite-code-strip'),
  btnRotateInviteCode: document.getElementById('btn-rotate-invite-code'),
  membersList: document.getElementById('members-list'),
  currentUserAvatar: document.getElementById('current-user-avatar'),
  currentUserName: document.getElementById('current-user-name'),
  currentUserEmail: document.getElementById('current-user-email'),
  btnOpenSettings: document.getElementById('btn-open-settings'),
  btnSignout: document.getElementById('btn-signout'),
  btnSettingsSignout: document.getElementById('btn-settings-signout'),

  // Middle Pane: Notes List
  activeProjectName: document.getElementById('active-project-name'),
  activeProjectSubtitle: document.getElementById('active-project-subtitle'),
  btnCreateNote: document.getElementById('btn-create-note'),
  btnPasteNewNote: document.getElementById('btn-paste-new-note'),
  btnEmptyCreateNote: document.getElementById('btn-empty-create-note'),
  notesSearchInput: document.getElementById('notes-search-input'),
  notesCardsContainer: document.getElementById('notes-cards-container'),

  // Editor Pane
  editorEmptyState: document.getElementById('editor-empty-state'),
  editorActiveContainer: document.getElementById('editor-active-container'),
  editorSyncDot: document.getElementById('editor-sync-dot'),
  noteSaveStatus: document.getElementById('note-save-status'),
  noteUpdatedBy: document.getElementById('note-updated-by'),
  typingPresencePill: document.getElementById('typing-presence-pill'),
  noteLinesCount: document.getElementById('note-lines-count'),
  btnNoteMoreMenu: document.getElementById('btn-note-more-menu'),
  noteMoreDropdown: document.getElementById('note-more-dropdown'),
  btnE2eeNote: document.getElementById('btn-e2ee-note'),
  e2eeNoteIcon: document.getElementById('e2ee-note-icon'),
  e2eeNoteText: document.getElementById('e2ee-note-text'),
  e2eeLockedOverlay: document.getElementById('e2ee-locked-overlay'),
  e2eeUnlockPassphrase: document.getElementById('e2ee-unlock-passphrase'),
  btnE2eeUnlockSubmit: document.getElementById('btn-e2ee-unlock-submit'),
  btnPinNoteItem: document.getElementById('btn-pin-note-item'),
  pinNoteIcon: document.getElementById('pin-note-icon'),
  pinNoteText: document.getElementById('pin-note-text'),
  btnFloatNoteWindow: document.getElementById('btn-float-note-window'),
  floatNoteIcon: document.getElementById('float-note-icon'),
  floatNoteLabel: document.getElementById('float-note-label'),
  btnCopyEntireNote: document.getElementById('btn-copy-entire-note'),
  btnNoteHistory: document.getElementById('btn-note-history'),
  btnExportNoteMd: document.getElementById('btn-export-note-md'),
  btnExportWorkspaceJson: document.getElementById('btn-export-workspace-json'),
  btnRestoreNote: document.getElementById('btn-restore-note'),
  btnDeleteNote: document.getElementById('btn-delete-note'),
  deleteNoteText: document.getElementById('delete-note-text'),
  notesFilterPills: document.getElementById('notes-filter-pills'),
  noteTitleInput: document.getElementById('note-title-input'),
  noteContentInput: document.getElementById('note-content-input'),
  noteSnippetsView: document.getElementById('note-snippets-view'),
  noteMediaView: document.getElementById('note-media-view'),
  noteMediaEmpty: document.getElementById('note-media-empty'),
  noteMediaCount: document.getElementById('note-media-count'),
  noteVideosNotice: document.getElementById('note-videos-notice'),
  noteImagesGrid: document.getElementById('note-images-grid'),
  noteVideosList: document.getElementById('note-videos-list'),
  editorDropOverlay: document.getElementById('editor-drop-overlay'),
  subtabEdit: document.getElementById('subtab-edit'),
  subtabSnippets: document.getElementById('subtab-snippets'),
  subtabMedia: document.getElementById('subtab-media'),
  btnUploadNoteMedia: document.getElementById('btn-upload-note-media'),
  noteMediaFileInput: document.getElementById('note-media-file-input'),
  modalImageLightbox: document.getElementById('modal-image-lightbox'),
  workspaceLightboxImg: document.getElementById('workspace-lightbox-img'),
  workspaceLightboxTitle: document.getElementById('workspace-lightbox-title'),
  btnAppendClipboard: document.getElementById('btn-append-clipboard'),

  // Modals
  modalOverlay: document.getElementById('modal-overlay'),
  modalNewProject: document.getElementById('modal-new-project'),
  modalInviteUser: document.getElementById('modal-invite-user'),
  modalJoinProject: document.getElementById('modal-join-project'),
  modalE2eeLock: document.getElementById('modal-e2ee-lock'),
  modalSettings: document.getElementById('modal-settings'),
  modalNoteHistory: document.getElementById('modal-note-history'),
  noteHistoryList: document.getElementById('note-history-list'),
  modalSnippetVars: document.getElementById('modal-snippet-vars'),
  formSnippetVars: document.getElementById('form-snippet-vars'),
  snippetVarsInputs: document.getElementById('snippet-vars-inputs'),
  snippetVarsPreviewCode: document.getElementById('snippet-vars-preview-code'),
  btnNewProjectModal: document.getElementById('btn-new-project-modal'),
  btnOpenInviteModal: document.getElementById('btn-open-invite-modal'),
  btnJoinProjectModal: document.getElementById('btn-join-project-modal'),
  formNewProject: document.getElementById('form-new-project'),
  newProjectName: document.getElementById('new-project-name'),
  newProjectDesc: document.getElementById('new-project-desc'),
  formInviteEmail: document.getElementById('form-invite-email'),
  inviteEmailInput: document.getElementById('invite-email-input'),
  inviteModalProjectName: document.getElementById('invite-modal-project-name'),
  modalInviteCodeDisplay: document.getElementById('modal-invite-code-display'),
  btnModalRotateCode: document.getElementById('btn-modal-rotate-code'),
  btnModalCopyCode: document.getElementById('btn-modal-copy-code'),
  btnModalCopyInviteLink: document.getElementById('btn-modal-copy-invite-link'),
  formJoinProject: document.getElementById('form-join-project'),
  joinCodeInput: document.getElementById('join-code-input'),
  formE2eeLock: document.getElementById('form-e2ee-lock'),
  e2eeSetPassphrase: document.getElementById('e2ee-set-passphrase'),

  // Settings Toggles & Notification Center Elements
  toggleSettingAutoupdate: document.getElementById('toggle-setting-autoupdate'),
  btnSettingsCheckUpdates: document.getElementById('btn-settings-check-updates'),
  settingsVersionSubtitle: document.getElementById('settings-version-subtitle'),
  settingsUpdateReadyRow: document.getElementById('settings-update-ready-row'),
  settingsUpdateReadyTitle: document.getElementById('settings-update-ready-title'),
  settingsUpdateReadyDesc: document.getElementById('settings-update-ready-desc'),
  btnSettingsApplyUpdate: document.getElementById('btn-settings-apply-update'),
  btnSettingsApplyLabel: document.getElementById('btn-settings-apply-label'),
  toggleSettingMaskSecrets: document.getElementById('toggle-setting-mask-secrets'),
  toggleSettingAutoclearClip: document.getElementById('toggle-setting-autoclear-clip'),
  toggleSettingCloseTray: document.getElementById('toggle-setting-close-tray'),
  toggleSettingStartup: document.getElementById('toggle-setting-startup'),
  btnQuitHoverpadCompletely: document.getElementById('btn-quit-hoverpad-completely'),

  notifCenterWrap: document.getElementById('notif-center-wrap'),
  btnNotifBell: document.getElementById('btn-notif-bell'),
  notifBellIcon: document.getElementById('notif-bell-icon'),
  notifUnreadBadge: document.getElementById('notif-unread-badge'),
  notifCenterDropdown: document.getElementById('notif-center-dropdown'),
  notifCurrentVersion: document.getElementById('notif-current-version'),
  btnNotifCheckUpdates: document.getElementById('btn-notif-check-updates'),
  btnNotifClearAll: document.getElementById('btn-notif-clear-all'),
  toggleNotifAutoupdate: document.getElementById('toggle-notif-autoupdate'),
  notifAutoupdateStatus: document.getElementById('notif-autoupdate-status'),
  notifUpdateBanner: document.getElementById('notif-update-banner'),
  notifUpdateTitle: document.getElementById('notif-update-title'),
  notifUpdateNotes: document.getElementById('notif-update-notes'),
  btnNotifApplyUpdate: document.getElementById('btn-notif-apply-update'),
  btnNotifApplyLabel: document.getElementById('btn-notif-apply-label'),
  notifFeedList: document.getElementById('notif-feed-list'),
  navVersionLabel: document.getElementById('nav-version-label'),

  toastContainer: document.getElementById('toast-container')
};

// =====================================================================
// UTILITIES, CLIPBOARD AUTO-WIPE & TOASTS
// =====================================================================
function showToast(message, isSuccess = true) {
  const toast = document.createElement('div');
  toast.className = `toast ${isSuccess ? 'success' : ''}`;
  toast.innerHTML = `
    <span class="material-symbols-outlined" style="font-size:15px;color:${isSuccess ? 'var(--emerald-dot)' : 'var(--danger)'}">
      ${isSuccess ? 'check_circle' : 'error'}
    </span>
    <span>${escapeHtml(message)}</span>
  `;
  el.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 2600);
}

async function writeRawClipboard(text) {
  if (window.hoverpadDesktop) {
    await window.hoverpadDesktop.copyText(text);
  } else {
    await navigator.clipboard.writeText(text);
  }
}

async function readRawClipboard() {
  if (window.hoverpadDesktop) {
    return await window.hoverpadDesktop.readClipboard();
  }
  return await navigator.clipboard.readText();
}

async function copyToClipboard(text, label = 'Text', isSensitiveSecret = false) {
  await writeRawClipboard(text);
  if (state.clipboardClearTimeout) {
    clearTimeout(state.clipboardClearTimeout);
    state.clipboardClearTimeout = null;
  }

  if (isSensitiveSecret && state.autoClearClipboard) {
    showToast(`Copied ${label} (Auto-clears in 30s)`);
    const copiedSnapshot = text;
    state.clipboardClearTimeout = setTimeout(async () => {
      try {
        const currentClip = await readRawClipboard();
        if (currentClip === copiedSnapshot) {
          await writeRawClipboard('');
          showToast('Cleared sensitive secret from clipboard');
        }
      } catch (_e) {
        // Ignore
      }
    }, 30000);
  } else {
    showToast(`Copied ${label} to clipboard`);
  }
}

function formatTimeAgo(isoString) {
  if (!isoString) return 'just now';
  const diffSec = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(isoString).toLocaleDateString();
}

function getDisplayName() {
  if (state.profile && state.profile.display_name) return state.profile.display_name;
  const meta = state.user?.user_metadata;
  if (meta) {
    const oauthName =
      meta.display_name ||
      meta.custom_claims?.global_name ||
      meta.full_name ||
      meta.name ||
      meta.user_name ||
      meta.preferred_username;
    if (oauthName && String(oauthName).trim()) {
      return String(oauthName).trim();
    }
  }
  if (state.user && state.user.email) return state.user.email.split('@')[0];
  return 'User';
}

function getInitials(nameStr) {
  const parts = String(nameStr || 'U').trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return String(nameStr || 'U').slice(0, 2).toUpperCase();
}

// =====================================================================
// CLIENT-SIDE AES-GCM 256-BIT END-TO-END ENCRYPTION (WEB CRYPTO API)
// =====================================================================
function isEncryptedPayload(contentStr) {
  return typeof contentStr === 'string' && contentStr.startsWith(E2EE_PREFIX);
}

function bufToBase64(bytes) {
  let binary = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.byteLength; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

function base64ToBuf(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(passphrase, saltBytes) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptNoteContent(plaintext, passphrase) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesGcmKey(passphrase, salt);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(plaintext)
  );
  return `${E2EE_PREFIX}${bufToBase64(salt)}:${bufToBase64(iv)}:${bufToBase64(cipherBuf)}`;
}

async function decryptNoteContent(payload, passphrase) {
  if (!isEncryptedPayload(payload)) return payload;
  const raw = payload.slice(E2EE_PREFIX.length);
  const parts = raw.split(':');
  if (parts.length !== 3) throw new Error('Invalid E2EE payload format');
  const salt = base64ToBuf(parts[0]);
  const iv = base64ToBuf(parts[1]);
  const cipherBytes = base64ToBuf(parts[2]);
  const key = await deriveAesGcmKey(passphrase, salt);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    cipherBytes
  );
  return new TextDecoder().decode(plainBuf);
}

function getEffectiveNotePlaintext(note) {
  if (!note) return '';
  if (!isEncryptedPayload(note.content)) return note.content || '';
  if (state.unlockedNotesPlaintext.has(note.id)) {
    return state.unlockedNotesPlaintext.get(note.id);
  }
  return null; // Locked
}

// =====================================================================
// FLOATING PINNED NOTE WINDOW HELPERS (Electron + Browser Document PiP)
// =====================================================================
const webFloatingNoteWindows = new Map(); // noteId -> Window (Document Picture-in-Picture or Popup)

function buildFloatingNotePayload(note) {
  if (!note) return null;
  const proj = state.projects.find((p) => p.id === note.project_id);
  const plain = getEffectiveNotePlaintext(note);
  return {
    id: note.id,
    projectId: note.project_id,
    title: note.title || 'Untitled Note',
    content: plain !== null ? plain : '🔒 Unlock this encrypted note in HoverPad workspace first.',
    projectName: proj ? proj.name : 'Workspace',
    theme: state.theme,
    maskSecrets: state.maskSecrets,
    images: Array.isArray(note.images) ? note.images : [],
    videos: getActiveVideosForNote(note.id),
    uploadAuth: state.accessToken
      ? {
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_PUBLISHABLE_KEY,
        accessToken: state.accessToken,
        bucket: NOTE_VIDEOS_BUCKET
      }
      : null
  };
}

function updateFloatingNoteUIIndicators() {
  const count = state.pinnedFloatingNoteIds.size;
  if (el.floatingNotesCountBadge && el.floatingNotesCountLabel) {
    el.floatingNotesCountBadge.classList.toggle('hidden', count === 0);
    el.floatingNotesCountLabel.textContent = `${count} Note${count === 1 ? '' : 's'} Pinned`;
  }

  const activeIsFloating = state.activeNoteId && state.pinnedFloatingNoteIds.has(state.activeNoteId);
  if (el.btnFloatNoteWindow && el.floatNoteLabel) {
    el.btnFloatNoteWindow.classList.toggle('active', Boolean(activeIsFloating));
    el.floatNoteLabel.textContent = activeIsFloating ? 'Pinned' : 'Pin';
  }
}

async function openWebFloatingNoteWindow(payload) {
  const noteId = String(payload.id);

  // Close if already open
  if (webFloatingNoteWindows.has(noteId)) {
    const existing = webFloatingNoteWindows.get(noteId);
    webFloatingNoteWindows.delete(noteId);
    if (existing && !existing.closed) existing.close();
    return { isOpen: false, noteId };
  }

  let pipWin = null;
  // Use Chrome/Edge Document Picture-in-Picture API for true Always-on-Top OS floating window in browser!
  if ('documentPictureInPicture' in window) {
    try {
      pipWin = await window.documentPictureInPicture.requestWindow({
        width: 390,
        height: 460
      });
    } catch (_e) {
      pipWin = null;
    }
  }

  if (!pipWin) {
    pipWin = window.open(
      `note-pad.html?noteId=${encodeURIComponent(noteId)}`,
      `hoverpad_note_${noteId}`,
      'width=390,height=460,menubar=no,toolbar=no,location=no,status=no'
    );
    if (!pipWin) {
      showToast('Please allow popups to pin floating notes in the browser', false);
      return { isOpen: false, noteId };
    }
    webFloatingNoteWindows.set(noteId, pipWin);
    pipWin.addEventListener('load', () => {
      pipWin.postMessage({ type: 'note-pad:data', payload }, '*');
    });
    const timer = setInterval(() => {
      if (pipWin.closed) {
        clearInterval(timer);
        webFloatingNoteWindows.delete(noteId);
        state.pinnedFloatingNoteIds.delete(noteId);
        updateFloatingNoteUIIndicators();
        renderNotesList();
      }
    }, 500);
    return { isOpen: true, noteId };
  }

  // Populate Document Picture-in-Picture Always-on-Top Window with iframe to note-pad.html
  pipWin.document.head.innerHTML = `
    <title>${escapeHtml(payload.title)} — Pinned Note</title>
    <style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:none;overflow:hidden;}</style>
  `;
  const iframe = pipWin.document.createElement('iframe');
  iframe.src = `note-pad.html?noteId=${encodeURIComponent(noteId)}`;
  pipWin.document.body.appendChild(iframe);

  iframe.addEventListener('load', () => {
    iframe.contentWindow?.postMessage({ type: 'note-pad:data', payload }, '*');
  });

  webFloatingNoteWindows.set(noteId, pipWin);
  pipWin.addEventListener('pagehide', () => {
    webFloatingNoteWindows.delete(noteId);
    state.pinnedFloatingNoteIds.delete(noteId);
    updateFloatingNoteUIIndicators();
    renderNotesList();
  });

  return { isOpen: true, noteId };
}

async function togglePinIndividualNoteToScreen(noteId) {
  const note = state.notes.find((n) => n.id === noteId);
  if (!note) return;

  const plain = getEffectiveNotePlaintext(note);
  if (isEncryptedPayload(note.content) && plain === null) {
    selectNote(note.id);
    showToast('Unlock this encrypted note before pinning it to your screen', false);
    return;
  }

  const payload = buildFloatingNotePayload(note);
  const res = window.hoverpadDesktop
    ? await window.hoverpadDesktop.toggleNoteWindow(payload)
    : await openWebFloatingNoteWindow(payload);

  if (res?.isOpen) {
    state.pinnedFloatingNoteIds.add(note.id);
    showToast(`Pinned "${note.title}" as a floating note on screen`);
  } else {
    state.pinnedFloatingNoteIds.delete(note.id);
    showToast(`Unpinned "${note.title}" from screen`);
  }
  updateFloatingNoteUIIndicators();
  renderNotesList();
}

function syncFloatingNoteWindowIfOpen(note) {
  if (!note || !state.pinnedFloatingNoteIds.has(note.id)) return;
  const payload = buildFloatingNotePayload(note);
  if (window.hoverpadDesktop) {
    window.hoverpadDesktop.syncNoteWindowData(payload);
  } else if (webFloatingNoteWindows.has(note.id)) {
    const win = webFloatingNoteWindows.get(note.id);
    if (win && !win.closed) {
      const iframe = win.document?.querySelector?.('iframe');
      if (iframe?.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'note-pad:data', payload }, '*');
      } else {
        win.postMessage({ type: 'note-pad:data', payload }, '*');
      }
    }
  }
}

// =====================================================================
// OFFLINE CACHE & OPTIMISTIC SYNC QUEUE
// =====================================================================
function saveOfflineSnapshot() {
  try {
    const payload = {
      projects: state.projects,
      activeProjectId: state.activeProjectId,
      notesByProject: {
        ...(JSON.parse(localStorage.getItem(OFFLINE_CACHE_KEY) || '{}').notesByProject || {}),
        ...(state.activeProjectId ? { [state.activeProjectId]: state.notes } : {})
      }
    };
    localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(payload));
  } catch (_e) {
    // Ignore
  }
}

function getOfflineSnapshot() {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_CACHE_KEY) || '{}');
  } catch (_e) {
    return {};
  }
}

function enqueueOfflineNoteUpdate(noteId, patch) {
  try {
    const queue = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '{}');
    queue[noteId] = { ...(queue[noteId] || {}), ...patch };
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch (_e) {
    // Ignore
  }
}

async function flushOfflineSyncQueue() {
  if (!navigator.onLine || !state.user) return;
  try {
    const queue = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '{}');
    const noteIds = Object.keys(queue);
    if (noteIds.length === 0) return;

    for (const noteId of noteIds) {
      const patch = queue[noteId];
      const { error } = await supabaseClient.from('notes').update(patch).eq('id', noteId);
      if (!error) {
        delete queue[noteId];
      }
    }
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    if (Object.keys(queue).length === 0) {
      el.noteSaveStatus.textContent = 'Synced to Cloud';
      setOnlineStatusIndicator(true);
    }
  } catch (_e) {
    // Retry on next online event
  }
}

function setOnlineStatusIndicator(isOnline) {
  if (el.editorSyncDot) {
    el.editorSyncDot.style.background = isOnline ? 'var(--emerald-dot)' : 'var(--amber)';
  }
}

// =====================================================================
// THEME ENGINE (DAYLIGHT LIGHT MODE <-> APPLE MACOS DARK EDITION)
// =====================================================================
function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  localStorage.setItem('hoverpad_theme', state.theme);
  const root = document.documentElement;
  root.classList.toggle('theme-dark', state.theme === 'dark');
  root.classList.toggle('theme-light', state.theme === 'light');

  if (el.themeToggleIcon && el.themeToggleLabel) {
    if (state.theme === 'light') {
      el.themeToggleIcon.textContent = 'light_mode';
      el.themeToggleLabel.textContent = 'Daylight';
    } else {
      el.themeToggleIcon.textContent = 'dark_mode';
      el.themeToggleLabel.textContent = 'Dark';
    }
  }

  window.hoverpadDesktop?.broadcastThemeToNotes(state.theme);
}

// =====================================================================
// DESKTOP WINDOW CONTROLS & FLOATING NOTE BRIDGE
// =====================================================================
function getNoteImages(note) {
  if (!note || !Array.isArray(note.images)) return [];
  return note.images.filter((img) => img && typeof img.dataUrl === 'string' && img.dataUrl.startsWith('data:image/'));
}

function updateNoteMediaCountBadge(note) {
  const imgCount = getNoteImages(note).length;
  const vidCount = note ? getActiveVideosForNote(note.id).length : 0;
  const total = imgCount + vidCount;
  if (el.noteMediaCount) {
    el.noteMediaCount.textContent = String(total);
    el.noteMediaCount.classList.toggle('hidden', total === 0);
  }
}

function syncNoteMediaEmptyState(note) {
  updateNoteMediaCountBadge(note);
  const imgCount = getNoteImages(note).length;
  const vidCount = note ? getActiveVideosForNote(note.id).length : 0;
  const upCount = note ? getActiveVideoUploadsForNote(note.id).length : 0;
  const hasAny = imgCount > 0 || vidCount > 0 || upCount > 0;
  el.noteMediaEmpty?.classList.toggle('hidden', hasAny);
  el.noteVideosNotice?.classList.toggle('hidden', vidCount === 0 && upCount === 0);
}

function updateNoteImagesCountBadge(note) {
  updateNoteMediaCountBadge(note);
}

let activeMediaContextMenu = null;

function closeMediaContextMenu() {
  if (activeMediaContextMenu) {
    activeMediaContextMenu.remove();
    activeMediaContextMenu = null;
  }
}

document.addEventListener('click', closeMediaContextMenu);
document.addEventListener('scroll', closeMediaContextMenu, true);
window.addEventListener('blur', closeMediaContextMenu);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMediaContextMenu();
});

function showMediaContextMenu(clientX, clientY, items) {
  closeMediaContextMenu();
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
      closeMediaContextMenu();
      item.onClick?.();
    });
    menu.appendChild(btn);
  });

  document.body.appendChild(menu);
  activeMediaContextMenu = menu;

  const rect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(clientX, window.innerWidth - rect.width - 8));
  const top = Math.max(8, Math.min(clientY, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function getSafeImageFileName(img) {
  const base = (img?.name || 'hoverpad-image').replace(/[<>:"/\\|?*]/g, '_').trim() || 'hoverpad-image';
  if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(base)) return base;
  const mimeMatch = String(img?.dataUrl || '').match(/^data:image\/([a-z0-9+.-]+);/i);
  const ext = mimeMatch ? mimeMatch[1].replace('jpeg', 'jpg') : 'png';
  return `${base}.${ext}`;
}

function dataUrlToBlob(dataUrl) {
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

async function copyNoteImageToClipboard(img) {
  if (!img || !img.dataUrl) return;
  try {
    if (window.hoverpadDesktop?.copyImage) {
      const ok = await window.hoverpadDesktop.copyImage(img.dataUrl);
      if (ok) {
        showToast('Image copied to clipboard');
        return;
      }
    }
    if (navigator.clipboard && window.ClipboardItem) {
      const blob = dataUrlToBlob(img.dataUrl);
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
      showToast('Image copied to clipboard');
      return;
    }
    showToast('Could not copy image on this browser', false);
  } catch (err) {
    showToast(err?.message || 'Could not copy image', false);
  }
}

async function downloadNoteImage(img) {
  if (!img || !img.dataUrl) return;
  const fileName = getSafeImageFileName(img);
  try {
    if (window.hoverpadDesktop?.saveMediaFile) {
      const res = await window.hoverpadDesktop.saveMediaFile({ dataUrl: img.dataUrl, fileName });
      if (res?.saved) {
        showToast(`Saved ${fileName}`);
      } else if (!res?.canceled) {
        showToast(res?.error || 'Could not save image', false);
      }
      return;
    }
    const a = document.createElement('a');
    a.href = img.dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Downloading ${fileName}`);
  } catch (err) {
    showToast(err?.message || 'Could not download image', false);
  }
}

function renderNoteImagesView(note) {
  syncNoteMediaEmptyState(note);
  if (!el.noteImagesGrid) return;
  const list = getNoteImages(note);
  el.noteImagesGrid.classList.toggle('hidden', list.length === 0);
  el.noteImagesGrid.innerHTML = '';

  const removeImageItem = (img) => {
    if (!note) return;
    const nextImages = getNoteImages(note).filter((item) => item.id !== img.id);
    note.images = nextImages;
    renderNoteImagesView(note);
    scheduleNoteSave({ images: nextImages });
    showToast('Image removed from note');
  };

  list.forEach((img) => {
    const card = document.createElement('div');
    card.className = 'note-image-card';
    card.title = `${img.name || 'Image'} • Right-click for Copy, Download, Delete`;
    card.innerHTML = `
      <img src="${img.dataUrl}" alt="${escapeHtml(img.name || 'Note image')}" />
      <button type="button" class="note-image-dl-btn" title="Download image" aria-label="Download image">
        <span class="material-symbols-outlined" style="font-size:15px;">download</span>
      </button>
      <button type="button" class="note-image-del-btn" title="Remove image" aria-label="Remove image">
        <span class="material-symbols-outlined" style="font-size:15px;">close</span>
      </button>
    `;

    card.querySelector('.note-image-dl-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      downloadNoteImage(img);
    });

    card.querySelector('.note-image-del-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      removeImageItem(img);
    });

    card.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showMediaContextMenu(e.clientX, e.clientY, [
        { icon: 'content_copy', label: 'Copy Image', onClick: () => copyNoteImageToClipboard(img) },
        { icon: 'download', label: 'Download', onClick: () => downloadNoteImage(img) },
        { divider: true },
        { icon: 'delete', label: 'Delete', danger: true, onClick: () => removeImageItem(img) }
      ]);
    });

    card.addEventListener('click', () => {
      if (el.workspaceLightboxImg) el.workspaceLightboxImg.src = img.dataUrl;
      if (el.workspaceLightboxTitle) el.workspaceLightboxTitle.textContent = img.name || 'Image Preview';
      openModal(el.modalImageLightbox);
    });

    el.noteImagesGrid.appendChild(card);
  });
}

function compressWorkspaceImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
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

const IMAGE_FILE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico)$/i;
const VIDEO_FILE_EXT_RE = /\.(mp4|webm|mov|m4v|mkv|ogg|ogv|avi|wmv|3gp|mpeg|mpg)$/i;

function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return IMAGE_FILE_EXT_RE.test(file.name || '');
}

function isVideoFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  return VIDEO_FILE_EXT_RE.test(file.name || '');
}

function guessVideoMimeType(file) {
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

async function handleWorkspaceImageFiles(files) {
  const note = state.notes.find((n) => n.id === state.activeNoteId);
  if (!note) {
    showToast('Select or create a note first', false);
    return;
  }
  const imageFiles = Array.from(files || []).filter((f) => isImageFile(f));
  if (imageFiles.length === 0) return;

  const currentImages = getNoteImages(note);
  if (currentImages.length + imageFiles.length > 12) {
    showToast('Maximum 12 images per note', false);
    return;
  }

  const nextImages = [...currentImages];
  let added = 0;
  for (const file of imageFiles) {
    try {
      const item = await compressWorkspaceImageFile(file);
      nextImages.push(item);
      added += 1;
    } catch (_err) {
      showToast(`Failed to upload ${file.name || 'image'}`, false);
    }
  }

  if (added > 0) {
    note.images = nextImages;
    setEditorMode('media');
    renderNoteImagesView(note);
    scheduleNoteSave({ images: nextImages });
    showToast(added === 1 ? 'Image uploaded to note' : `${added} images uploaded to note`);
  }
}

async function handleWorkspaceMediaFiles(files, targetNoteId = null) {
  const list = Array.from(files || []);
  if (list.length === 0) return;
  const imgs = list.filter((f) => isImageFile(f));
  const vids = list.filter((f) => isVideoFile(f));
  if (imgs.length === 0 && vids.length === 0) {
    showToast('Select or drop image or video files (PNG, JPG, WebP, MP4, WebM, MOV, MKV)', false);
    return;
  }
  if (imgs.length > 0) await handleWorkspaceImageFiles(imgs);
  if (vids.length > 0) await handleWorkspaceVideoFiles(vids, targetNoteId);
}

const VIDEO_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
const NOTE_VIDEOS_BUCKET = 'note-videos';

function formatBytesShort(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCountdownMs(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getActiveVideosForNote(noteId) {
  const list = state.noteVideosByNoteId.get(noteId) || [];
  const now = Date.now();
  return list.filter((v) => v && Date.parse(v.expires_at) > now);
}

function updateNoteVideosCountBadge(note) {
  updateNoteMediaCountBadge(note);
}

async function deleteNoteVideo(video, silent = false) {
  if (!video || !video.id) return;
  try {
    if (video.storage_path) {
      await supabaseClient.storage.from(NOTE_VIDEOS_BUCKET).remove([video.storage_path]);
    }
    await supabaseClient.from('note_videos').delete().eq('id', video.id);
  } catch (_err) {
    // Best-effort cleanup
  }
  const existing = state.noteVideosByNoteId.get(video.note_id) || [];
  state.noteVideosByNoteId.set(
    video.note_id,
    existing.filter((v) => v.id !== video.id)
  );
  const note = state.notes.find((n) => n.id === video.note_id);
  if (note) {
    syncFloatingNoteWindowIfOpen(note);
    if (state.activeNoteId === note.id) {
      renderNoteVideosView(note);
    }
  }
  if (!silent) showToast('Video deleted');
}

async function purgeExpiredVideos() {
  const now = Date.now();
  const expired = [];
  for (const [, list] of state.noteVideosByNoteId.entries()) {
    for (const v of list) {
      if (v && Date.parse(v.expires_at) <= now) {
        expired.push(v);
      }
    }
  }
  for (const v of expired) {
    await deleteNoteVideo(v, true);
  }
}

async function loadProjectVideos(projectId) {
  if (!projectId || !state.user) return;
  try {
    const { data, error } = await supabaseClient
      .from('note_videos')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });
    if (error) return;

    state.noteVideosByNoteId.clear();
    const now = Date.now();
    const expired = [];
    for (const row of data || []) {
      if (Date.parse(row.expires_at) <= now) {
        expired.push(row);
        continue;
      }
      const arr = state.noteVideosByNoteId.get(row.note_id) || [];
      arr.push(row);
      state.noteVideosByNoteId.set(row.note_id, arr);
    }

    if (expired.length > 0) {
      const paths = expired.map((v) => v.storage_path).filter(Boolean);
      if (paths.length > 0) {
        supabaseClient.storage.from(NOTE_VIDEOS_BUCKET).remove(paths).catch(() => { });
      }
      const ids = expired.map((v) => v.id);
      supabaseClient.from('note_videos').delete().in('id', ids).catch(() => { });
    }

    const activeNote = state.notes.find((n) => n.id === state.activeNoteId);
    if (activeNote) {
      renderNoteVideosView(activeNote);
    }
    for (const noteId of state.pinnedFloatingNoteIds) {
      const n = state.notes.find((x) => x.id === noteId);
      if (n) syncFloatingNoteWindowIfOpen(n);
    }
  } catch (_e) {
    // Ignore offline error
  }
}

async function downloadNoteVideo(video) {
  if (!video || !video.public_url) return;
  const fileName = video.file_name || 'hoverpad-video.mp4';
  try {
    if (window.hoverpadDesktop?.saveMediaFile) {
      showToast(`Saving ${fileName}...`);
      const res = await window.hoverpadDesktop.saveMediaFile({ url: video.public_url, fileName });
      if (res?.saved) {
        showToast(`Saved ${fileName}`);
      } else if (!res?.canceled) {
        showToast(res?.error || 'Could not download video', false);
      }
      return;
    }
    showToast(`Downloading ${fileName}...`);
    const res = await fetch(video.public_url);
    if (!res.ok) throw new Error('Video expired or unavailable');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  } catch (err) {
    // Fallback: trigger Supabase ?download= direct browser download if fetch fails
    const dlUrl = `${video.public_url}${video.public_url.includes('?') ? '&' : '?'}download=${encodeURIComponent(fileName)}`;
    if (window.hoverpadDesktop?.openExternal) {
      window.hoverpadDesktop.openExternal(dlUrl);
      showToast(`Opening download for ${fileName}`);
    } else {
      showToast(err.message || 'Could not download video', false);
    }
  }
}

function getActiveVideoUploadsForNote(noteId) {
  return state.videoUploadsByNoteId.get(noteId) || [];
}

function updateVideoUploadCardDom(uploadItem) {
  if (!uploadItem || !el.noteVideosList) return;
  const card = el.noteVideosList.querySelector(`[data-upload-id="${CSS.escape(uploadItem.id)}"]`);
  if (!card) return;
  card.classList.toggle('is-error', uploadItem.status === 'error');
  const pctEl = card.querySelector('[data-upload-pct]');
  const barEl = card.querySelector('[data-upload-bar]');
  const statusEl = card.querySelector('[data-upload-status]');
  if (pctEl) {
    pctEl.textContent = uploadItem.status === 'error' ? 'Failed' : `${uploadItem.percent}%`;
  }
  if (barEl) {
    barEl.style.width = `${Math.max(2, Math.min(100, uploadItem.percent || 0))}%`;
  }
  if (statusEl) {
    if (uploadItem.status === 'error') {
      statusEl.textContent = uploadItem.errorMsg || 'Upload failed';
    } else if (uploadItem.status === 'saving') {
      statusEl.textContent = 'Finalizing video...';
    } else {
      statusEl.textContent = `${formatBytesShort(uploadItem.loadedBytes)} / ${formatBytesShort(uploadItem.sizeBytes)}`;
    }
  }
}

async function uploadVideoToStorageWithProgress(storagePath, file, contentType, onProgress) {
  const { data: sessionData } = await supabaseClient.auth.getSession();
  const accessToken = sessionData?.session?.access_token || state.accessToken;
  if (!accessToken) {
    throw new Error('Please sign in again before uploading videos.');
  }
  state.accessToken = accessToken;

  const encodedPath = storagePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${NOTE_VIDEOS_BUCKET}/${encodedPath}`;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', SUPABASE_PUBLISHABLE_KEY);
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
        } catch (_e) { }
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading video'));
    xhr.onabort = () => reject(new Error('Video upload cancelled'));
    xhr.send(file);
  });
}

async function registerUploadedNoteVideo(note, meta) {
  const { data: pub } = supabaseClient.storage.from(NOTE_VIDEOS_BUCKET).getPublicUrl(meta.storagePath);
  const expiresAt = new Date(Date.now() + VIDEO_TTL_MS).toISOString();

  const { data: inserted, error: dbErr } = await supabaseClient
    .from('note_videos')
    .insert({
      note_id: note.id,
      project_id: note.project_id,
      storage_path: meta.storagePath,
      file_name: meta.fileName || 'video.mp4',
      mime_type: meta.mimeType || 'video/mp4',
      size_bytes: meta.sizeBytes || 0,
      public_url: pub.publicUrl,
      uploaded_by: state.user?.id || null,
      expires_at: expiresAt
    })
    .select('*')
    .single();
  if (dbErr) throw dbErr;

  const arr = state.noteVideosByNoteId.get(note.id) || [];
  if (!arr.some((v) => v.id === inserted.id)) {
    arr.unshift(inserted);
    state.noteVideosByNoteId.set(note.id, arr);
  }
  if (state.activeNoteId === note.id) {
    setEditorMode('media');
    renderNoteVideosView(note);
  }
  syncFloatingNoteWindowIfOpen(note);
  return inserted;
}

async function handleWorkspaceVideoFiles(files, targetNoteId = null) {
  const note = state.notes.find((n) => n.id === (targetNoteId || state.activeNoteId));
  if (!note || !state.user) {
    showToast('Select or create a note first', false);
    return;
  }
  const videoFiles = Array.from(files || []).filter((f) => isVideoFile(f));
  if (videoFiles.length === 0) {
    showToast('Please select a valid video file (MP4, WebM, MOV, MKV)', false);
    return;
  }

  if (state.activeNoteId === note.id) {
    setEditorMode('media');
  }

  const uploads = state.videoUploadsByNoteId.get(note.id) || [];
  const tasks = [];

  for (const file of videoFiles) {
    const uploadId = `vup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (file.size > MAX_VIDEO_BYTES) {
      showToast(`${file.name} exceeds the 50 MB limit`, false);
      uploads.unshift({
        id: uploadId,
        fileName: file.name || 'video.mp4',
        sizeBytes: file.size || 0,
        loadedBytes: 0,
        percent: 0,
        status: 'error',
        errorMsg: 'File exceeds the 50 MB maximum limit'
      });
      continue;
    }

    const uploadItem = {
      id: uploadId,
      fileName: file.name || 'video.mp4',
      sizeBytes: file.size || 0,
      loadedBytes: 0,
      percent: 0,
      status: 'uploading',
      errorMsg: ''
    };
    uploads.unshift(uploadItem);
    tasks.push({ file, uploadItem });
  }

  state.videoUploadsByNoteId.set(note.id, uploads);
  if (state.activeNoteId === note.id) {
    renderNoteVideosView(note);
  }

  await Promise.all(
    tasks.map(async ({ file, uploadItem }) => {
      const safeName = (file.name || 'video.mp4').replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${note.project_id}/${note.id}/${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${safeName}`;
      const mimeType = guessVideoMimeType(file);

      try {
        await uploadVideoToStorageWithProgress(storagePath, file, mimeType, (pct, loaded, total) => {
          uploadItem.percent = pct;
          uploadItem.loadedBytes = loaded;
          uploadItem.sizeBytes = total || file.size || 0;
          if (state.activeNoteId === note.id) {
            updateVideoUploadCardDom(uploadItem);
          }
        });

        uploadItem.status = 'saving';
        uploadItem.percent = 100;
        if (state.activeNoteId === note.id) {
          updateVideoUploadCardDom(uploadItem);
        }

        await registerUploadedNoteVideo(note, {
          storagePath,
          fileName: file.name || 'video.mp4',
          mimeType,
          sizeBytes: file.size || 0
        });

        // Remove completed upload card
        const cur = state.videoUploadsByNoteId.get(note.id) || [];
        state.videoUploadsByNoteId.set(
          note.id,
          cur.filter((u) => u.id !== uploadItem.id)
        );
        if (state.activeNoteId === note.id) {
          renderNoteVideosView(note);
        }
        showToast(`${file.name || 'Video'} uploaded (auto-deletes in 5 min)`);
      } catch (err) {
        uploadItem.status = 'error';
        uploadItem.errorMsg = err?.message || 'Upload failed';
        if (state.activeNoteId === note.id) {
          renderNoteVideosView(note);
        }
        showToast(`Video upload failed: ${uploadItem.errorMsg}`, false);
      }
    })
  );
}

let activeMiniVideoBackdrop = null;

function closeMiniVideoPlayer() {
  if (activeMiniVideoBackdrop) {
    const vid = activeMiniVideoBackdrop.querySelector('video');
    if (vid) {
      vid.pause();
      vid.src = '';
    }
    activeMiniVideoBackdrop.remove();
    activeMiniVideoBackdrop = null;
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMiniVideoPlayer();
});

function showVideoContextMenuForItem(e, video, onDeleted) {
  e.preventDefault();
  e.stopPropagation();
  showMediaContextMenu(e.clientX, e.clientY, [
    {
      icon: 'link',
      label: 'Copy Video Link',
      onClick: () => copyToClipboard(video.public_url, 'Video link')
    },
    { icon: 'download', label: 'Download', onClick: () => downloadNoteVideo(video) },
    { divider: true },
    {
      icon: 'delete',
      label: 'Delete',
      danger: true,
      onClick: () => {
        deleteNoteVideo(video);
        onDeleted?.();
      }
    }
  ]);
}

function openMiniVideoPlayer(video) {
  if (!video || !video.public_url) return;
  closeMiniVideoPlayer();

  const backdrop = document.createElement('div');
  backdrop.className = 'mini-video-backdrop';
  backdrop.innerHTML = `
    <div class="mini-video-player">
      <div class="mini-video-header">
        <span class="mini-video-title" title="${escapeHtml(video.file_name || 'Video')}">${escapeHtml(video.file_name || 'Video')}</span>
        <div class="mini-video-controls">
          <button type="button" class="btn-secondary btn-sm" data-mini-dl title="Download video">
            <span class="material-symbols-outlined" style="font-size:14px;">download</span>
          </button>
          <button type="button" class="btn-tool btn-icon-only" data-mini-close title="Close player" style="width:26px;height:26px;">
            <span class="material-symbols-outlined" style="font-size:16px;">close</span>
          </button>
        </div>
      </div>
      <video controls autoplay playsinline src="${escapeHtml(video.public_url)}"></video>
    </div>
  `;

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeMiniVideoPlayer();
  });
  backdrop.querySelector('[data-mini-close]').addEventListener('click', closeMiniVideoPlayer);
  backdrop.querySelector('[data-mini-dl]').addEventListener('click', () => downloadNoteVideo(video));
  backdrop.querySelector('.mini-video-player').addEventListener('contextmenu', (e) => {
    showVideoContextMenuForItem(e, video, closeMiniVideoPlayer);
  });

  document.body.appendChild(backdrop);
  activeMiniVideoBackdrop = backdrop;
}

function renderNoteVideosView(note) {
  syncNoteMediaEmptyState(note);
  if (!el.noteVideosList) return;
  const uploads = note ? getActiveVideoUploadsForNote(note.id) : [];
  const list = note ? getActiveVideosForNote(note.id) : [];
  const hasAny = uploads.length > 0 || list.length > 0;
  el.noteVideosList.classList.toggle('hidden', !hasAny);
  el.noteVideosList.innerHTML = '';

  // 1. Render per-video upload progress cards first
  uploads.forEach((up) => {
    const card = document.createElement('div');
    card.className = `note-video-upload-card${up.status === 'error' ? ' is-error' : ''}`;
    card.setAttribute('data-upload-id', up.id);
    const statusText =
      up.status === 'error'
        ? up.errorMsg || 'Upload failed'
        : up.status === 'saving'
          ? 'Finalizing video...'
          : `${formatBytesShort(up.loadedBytes)} / ${formatBytesShort(up.sizeBytes)}`;
    card.innerHTML = `
      <div class="video-upload-header">
        <div class="video-upload-title-wrap">
          <span class="material-symbols-outlined" style="font-size:16px;color:${up.status === 'error' ? 'var(--danger)' : 'var(--accent-text)'};">${up.status === 'error' ? 'error' : 'cloud_upload'}</span>
          <span class="video-upload-name" title="${escapeHtml(up.fileName)}">${escapeHtml(up.fileName)}</span>
        </div>
        <span class="video-upload-percent" data-upload-pct>${up.status === 'error' ? 'Failed' : `${up.percent}%`}</span>
      </div>
      <div class="video-upload-bar-track">
        <div class="video-upload-bar-fill" data-upload-bar style="width:${Math.max(2, Math.min(100, up.percent || 0))}%;"></div>
      </div>
      <div class="video-upload-sub">
        <span data-upload-status>${escapeHtml(statusText)}</span>
        ${up.status === 'error' ? '<button type="button" class="btn-secondary btn-sm" data-dismiss-upload style="padding:2px 8px;font-size:10px;">Dismiss</button>' : '<span>Uploading to note...</span>'}
      </div>
    `;
    const dismissBtn = card.querySelector('[data-dismiss-upload]');
    if (dismissBtn && note) {
      dismissBtn.addEventListener('click', () => {
        const cur = state.videoUploadsByNoteId.get(note.id) || [];
        state.videoUploadsByNoteId.set(
          note.id,
          cur.filter((u) => u.id !== up.id)
        );
        renderNoteVideosView(note);
      });
    }
    el.noteVideosList.appendChild(card);
  });

  // 2. Render uploaded playable videos below
  list.forEach((video) => {
    const remainingMs = Date.parse(video.expires_at) - Date.now();
    const card = document.createElement('div');
    card.className = 'note-video-card';
    card.innerHTML = `
      <div class="note-video-thumb" data-play-video title="Click to play in mini screen • Right-click for options">
        <video muted playsinline preload="metadata" src="${escapeHtml(video.public_url)}#t=0.1"></video>
        <span class="note-video-badge">
          <span class="material-symbols-outlined" style="font-size:12px;">videocam</span>
          <span>VIDEO</span>
        </span>
        <span class="note-video-play-btn">
          <span class="material-symbols-outlined" style="font-size:24px;">play_arrow</span>
        </span>
      </div>
      <div class="note-video-footer">
        <div class="note-video-meta">
          <div class="note-video-name" title="${escapeHtml(video.file_name)}">${escapeHtml(video.file_name)}</div>
          <div class="note-video-sub">
            <span>${formatBytesShort(video.size_bytes)}</span>
            <span class="video-ttl-pill" data-video-expires="${escapeHtml(video.expires_at)}">
              <span class="material-symbols-outlined" style="font-size:11px;">timer</span>
              <span>Auto-deletes in ${formatCountdownMs(remainingMs)}</span>
            </span>
          </div>
        </div>
        <div class="note-video-actions">
          <button type="button" class="btn-secondary btn-sm" data-download-video title="Download video">
            <span class="material-symbols-outlined" style="font-size:14px;">download</span>
            <span>Download</span>
          </button>
          <button type="button" class="btn-danger-outline btn-sm" data-delete-video title="Delete now">
            <span class="material-symbols-outlined" style="font-size:14px;">delete</span>
          </button>
        </div>
      </div>
    `;

    card.querySelector('[data-play-video]').addEventListener('click', () => openMiniVideoPlayer(video));
    card.querySelector('[data-download-video]').addEventListener('click', () => downloadNoteVideo(video));
    card.querySelector('[data-delete-video]').addEventListener('click', () => deleteNoteVideo(video));
    card.addEventListener('contextmenu', (e) => showVideoContextMenuForItem(e, video));
    el.noteVideosList.appendChild(card);
  });
}

// 1-second live countdown ticker + automatic 5-minute video expiration cleanup
setInterval(() => {
  const now = Date.now();
  let hasExpired = false;
  document.querySelectorAll('[data-video-expires]').forEach((badge) => {
    const expMs = Date.parse(badge.getAttribute('data-video-expires') || '');
    const diff = expMs - now;
    const span = badge.querySelector('span:last-child');
    if (diff <= 0) {
      hasExpired = true;
      if (span) span.textContent = 'Expired — deleting...';
    } else if (span) {
      span.textContent = `Auto-deletes in ${formatCountdownMs(diff)}`;
    }
  });
  if (!hasExpired) {
    for (const [, list] of state.noteVideosByNoteId.entries()) {
      if (list.some((v) => Date.parse(v.expires_at) <= now)) {
        hasExpired = true;
        break;
      }
    }
  }
  if (hasExpired) {
    purgeExpiredVideos();
  }
}, 1000);

function setEditorMode(mode) {
  const normalized = mode === 'images' || mode === 'videos' ? 'media' : mode;
  state.editorSubtab = normalized;
  const isSnippets = normalized === 'snippets';
  const isMedia = normalized === 'media';
  el.subtabEdit.classList.toggle('active', !isSnippets && !isMedia);
  el.subtabSnippets.classList.toggle('active', isSnippets);
  el.subtabMedia?.classList.toggle('active', isMedia);
  el.btnUploadNoteMedia?.classList.toggle('hidden', !isMedia);
  el.btnAppendClipboard?.classList.toggle('hidden', isMedia);

  const note = state.notes.find((n) => n.id === state.activeNoteId);
  const plaintext = getEffectiveNotePlaintext(note);
  const isLocked = note && plaintext === null;

  if (isLocked) {
    el.e2eeLockedOverlay.classList.remove('hidden');
    el.noteContentInput.classList.add('hidden');
    el.noteSnippetsView.classList.add('hidden');
    el.noteMediaView?.classList.add('hidden');
  } else {
    el.e2eeLockedOverlay.classList.add('hidden');
    el.noteContentInput.classList.toggle('hidden', isSnippets || isMedia);
    el.noteSnippetsView.classList.toggle('hidden', !isSnippets);
    el.noteMediaView?.classList.toggle('hidden', !isMedia);
    updateNoteMediaCountBadge(note);
    if (isSnippets) {
      renderSnippetsQuickCopy(plaintext ?? el.noteContentInput.value);
    } else if (isMedia) {
      renderNoteVideosView(note);
      renderNoteImagesView(note);
    }
  }
}

function initWindowControls() {
  applyTheme(state.theme);
  setOnlineStatusIndicator(navigator.onLine);
  initNotificationCenterAndUpdater();

  // Shared handler for edits/media actions coming from Electron or Web Floating Sticky Notes
  function handleFloatingNoteEditPayload(editPayload) {
    if (!editPayload || !editPayload.id) return;
    if (editPayload.deleteVideoId) {
      const list = state.noteVideosByNoteId.get(editPayload.id) || [];
      const target = list.find((v) => v.id === editPayload.deleteVideoId);
      if (target) deleteNoteVideo(target);
      return;
    }
    if (editPayload.uploadedVideoMeta) {
      const targetNote = state.notes.find((n) => n.id === editPayload.id);
      if (targetNote) {
        registerUploadedNoteVideo(targetNote, editPayload.uploadedVideoMeta).catch((err) => {
          showToast(`Video save failed: ${err.message}`, false);
        });
      }
      return;
    }
    if (editPayload.requestVideoUpload) {
      state.activeNoteId = editPayload.id;
      el.noteMediaFileInput?.click();
      return;
    }
    const note = state.notes.find((n) => n.id === editPayload.id);
    if (!note) return;

    if (Array.isArray(editPayload.images)) {
      note.images = editPayload.images;
    }

    if (state.activeNoteId === note.id) {
      if (editPayload.title !== undefined && el.noteTitleInput.value !== editPayload.title) {
        el.noteTitleInput.value = editPayload.title;
      }
      if (editPayload.content !== undefined && el.noteContentInput.value !== editPayload.content) {
        el.noteContentInput.value = editPayload.content;
      }
      renderNoteImagesView(note);
      scheduleNoteSave(
        {
          title: editPayload.title ?? note.title,
          content: editPayload.content ?? '',
          ...(Array.isArray(editPayload.images) ? { images: editPayload.images } : {})
        },
        { skipFloatSync: true }
      );
    } else {
      state.lastLocalEditAtByNote.set(note.id, Date.now());
      note.title = editPayload.title ?? note.title;
      if (state.unlockedNotesPassphrases.has(note.id)) {
        state.unlockedNotesPlaintext.set(note.id, editPayload.content ?? '');
      } else {
        note.content = editPayload.content ?? '';
      }
      broadcastLiveNoteSync(note, editPayload.content ?? '');
      renderNotesList();
      buildNoteUpdatePatch(note, {
        title: note.title,
        content: editPayload.content ?? '',
        ...(Array.isArray(editPayload.images) ? { images: editPayload.images } : {})
      }).then(({ patch }) => {
        supabaseClient.from('notes').update(patch).eq('id', note.id);
      });
    }
  }

  // Listen for live edits from Web Document Picture-in-Picture floating note windows
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'note-pad:edit' && e.data.payload) {
      handleFloatingNoteEditPayload(e.data.payload);
    }
  });

  window.addEventListener('online', () => {
    setOnlineStatusIndicator(true);
    showToast('Back online — syncing workspace changes');
    reconnectRealtimeAndRefresh();
  });

  window.addEventListener('offline', () => {
    setOnlineStatusIndicator(false);
    showToast('Offline Mode — edits cached locally', false);
  });

  let lastHiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      lastHiddenAt = Date.now();
    } else if (state.user && navigator.onLine && lastHiddenAt > 0 && Date.now() - lastHiddenAt > 15000) {
      reconnectRealtimeAndRefresh();
    }
  });

  el.btnThemeToggle.addEventListener('click', () => {
    const nextTheme = state.theme === 'light' ? 'dark' : 'light';
    applyTheme(nextTheme);
    if (!document.body.classList.contains('auth-mode')) {
      showToast(`Switched to ${nextTheme === 'light' ? 'Daylight Light' : 'macOS Dark'} theme`);
    }
  });

  el.btnTopbarUpdatePill?.addEventListener('click', () => {
    applyPendingUpdateAndReload();
  });

  if (window.hoverpadDesktop) {
    window.hoverpadDesktop.getDesktopState().then((dState) => {
      if (!dState) return;
      state.closeToTray = Boolean(dState.closeToTray);
      state.launchAtStartup = Boolean(dState.launchAtStartup);
      if (dState.autoUpdate !== undefined) {
        applyAutoUpdateUI(Boolean(dState.autoUpdate));
      }
      if (dState.localVersionManifest?.version) {
        state.appVersion = dState.localVersionManifest.version;
        updateVersionLabels();
      }
      if (el.toggleSettingCloseTray) el.toggleSettingCloseTray.checked = state.closeToTray;
      if (el.toggleSettingStartup) el.toggleSettingStartup.checked = state.launchAtStartup;
      if (Array.isArray(dState.pinnedNoteIds)) {
        dState.pinnedNoteIds.forEach((id) => state.pinnedFloatingNoteIds.add(id));
        updateFloatingNoteUIIndicators();
      }
    });

    window.hoverpadDesktop.onUpdaterStatus((payload) => {
      handleUpdaterStatusPayload(payload);
    });

    window.hoverpadDesktop.onAutoUpdatePrefChanged((enabled) => {
      applyAutoUpdateUI(Boolean(enabled));
      showToast(enabled ? 'Automatic app updates enabled' : 'Automatic app updates paused');
    });

    // When a floating pinned note window is closed by the user
    window.hoverpadDesktop.onNoteWindowClosed((noteId) => {
      state.pinnedFloatingNoteIds.delete(noteId);
      updateFloatingNoteUIIndicators();
      renderNotesList();
    });

    // When a user edits a note inside its floating pinned window, sync back to workspace & Supabase
    window.hoverpadDesktop.onNoteEditedFromFloat(handleFloatingNoteEditPayload);

    // Focus a specific note in main workspace when clicking "Open in Main" from a floating note
    window.hoverpadDesktop.onFocusNoteInMain((noteId) => {
      if (noteId && state.notes.some((n) => n.id === noteId)) {
        selectNote(noteId);
      }
    });

    // Global Hotkey Ctrl+Shift+P: Float / Pin the active note onto screen
    window.hoverpadDesktop.onGlobalToggleActiveNotePin(() => {
      if (state.activeNoteId) {
        togglePinIndividualNoteToScreen(state.activeNoteId);
      }
    });

    // Global Hotkey Ctrl+Shift+V: Quick-paste current clipboard into active note
    window.hoverpadDesktop.onGlobalQuickPaste(async () => {
      await appendClipboardToActiveNote(true);
    });

    // Custom Deep-Link OAuth Callback handler (hoverpad://auth/callback#access_token=...)
    window.hoverpadDesktop.onOAuthDeepLink(async (urlStr) => {
      try {
        const hashIdx = urlStr.indexOf('#');
        const queryIdx = urlStr.indexOf('?');
        const hashParams = hashIdx !== -1 ? new URLSearchParams(urlStr.slice(hashIdx + 1)) : null;
        const queryParams =
          queryIdx !== -1
            ? new URLSearchParams(
              urlStr.slice(queryIdx + 1, hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : undefined)
            )
            : null;

        const oauthError =
          hashParams?.get('error_description') ||
          queryParams?.get('error_description') ||
          hashParams?.get('error') ||
          queryParams?.get('error');
        if (oauthError) {
          throw new Error(oauthError);
        }

        let sessionUser = null;
        if (hashParams) {
          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');
          if (accessToken && refreshToken) {
            const { data, error } = await supabaseClient.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken
            });
            if (error) throw error;
            sessionUser = data?.user || data?.session?.user || null;
          }
        }
        if (!sessionUser && queryParams) {
          const code = queryParams.get('code');
          if (code) {
            const { data, error } = await supabaseClient.auth.exchangeCodeForSession(code);
            if (error) throw error;
            sessionUser = data?.user || data?.session?.user || null;
          }
        }

        const isRecovery =
          hashParams?.get('type') === 'recovery' || queryParams?.get('type') === 'recovery';

        if (sessionUser) {
          if (isRecovery && el.modalResetPassword) {
            el.resetPasswordError?.classList.add('hidden');
            setTimeout(() => openModal(el.modalResetPassword), 120);
          } else {
            const createdAtMs = sessionUser.created_at ? Date.parse(sessionUser.created_at) : 0;
            const isNewAccount = createdAtMs > 0 && Date.now() - createdAtMs < 60000;
            showToast(isNewAccount ? 'Welcome to HoverPad! Account created.' : 'Signed in via Single Sign-On!');
          }
        }
      } catch (err) {
        if (el.authError) {
          el.authError.textContent = err.message || 'OAuth authentication failed.';
          el.authError.classList.remove('hidden');
        }
        showToast(`OAuth callback error: ${err.message}`, false);
      }
    });
  }

  el.btnMinimize.addEventListener('click', () => window.hoverpadDesktop?.minimize());
  el.btnMaximize.addEventListener('click', () => window.hoverpadDesktop?.maximize());
  el.btnClose.addEventListener('click', () => window.hoverpadDesktop?.close());

  function toggleResponsiveSidebar(forceOpen) {
    const isTabletOrSmaller = window.innerWidth <= 960;
    if (isTabletOrSmaller) {
      const nextOpen =
        typeof forceOpen === 'boolean'
          ? forceOpen
          : !el.sidebar.classList.contains('drawer-open');
      el.sidebar.classList.toggle('drawer-open', nextOpen);
      el.sidebarDrawerBackdrop?.classList.toggle('hidden', !nextOpen);
    } else {
      el.sidebar.classList.remove('drawer-open');
      el.sidebarDrawerBackdrop?.classList.add('hidden');
      const nextHidden =
        typeof forceOpen === 'boolean' ? !forceOpen : !el.sidebar.classList.contains('hidden');
      el.sidebar.classList.toggle('hidden', nextHidden);
    }
  }

  el.btnToggleSidebar.addEventListener('click', () => {
    toggleResponsiveSidebar();
  });

  el.btnCloseSidebarDrawer?.addEventListener('click', () => {
    toggleResponsiveSidebar(false);
  });

  el.sidebarDrawerBackdrop?.addEventListener('click', () => {
    toggleResponsiveSidebar(false);
  });

  el.btnMobileBackNotes?.addEventListener('click', () => {
    el.workspaceLayout?.classList.remove('mobile-editor-open');
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 960) {
      el.sidebar.classList.remove('drawer-open');
      el.sidebarDrawerBackdrop?.classList.add('hidden');
    }
  });

  // Left Library Nav Rail Quick Actions
  document.querySelectorAll('[data-nav-view]').forEach((navBtn) => {
    navBtn.addEventListener('click', () => {
      document.querySelectorAll('[data-nav-view]').forEach((b) => b.classList.remove('active'));
      navBtn.classList.add('active');
      const view = navBtn.dataset.navView;
      if (view === 'workspace') {
        if (window.innerWidth <= 960) {
          toggleResponsiveSidebar(true);
        } else {
          el.sidebar.classList.remove('hidden');
        }
        setEditorMode('edit');
      } else if (view === 'clipboard') {
        if (window.innerWidth <= 740 && state.activeNoteId) {
          el.workspaceLayout?.classList.add('mobile-editor-open');
        }
        setEditorMode('snippets');
        showToast('Line-by-Line Quick Snippets View');
      } else if (view === 'sessions') {
        el.btnOpenInviteModal.click();
      } else if (view === 'settings') {
        openSettingsModal();
      }
    });
  });
}

// =====================================================================
// PROTECTED ROUTES & SUPABASE AUTHENTICATION
// =====================================================================
function setAuthTab(mode) {
  state.authMode = mode;
  el.tabSignin.classList.toggle('active', mode === 'signin');
  el.tabSignup.classList.toggle('active', mode === 'signup');
  el.groupDisplayName.classList.toggle('hidden', mode === 'signin');
  el.groupTermsAgreement?.classList.toggle('hidden', mode === 'signin');
  el.btnForgotPassword?.classList.toggle('hidden', mode === 'signup');
  if (el.authPassword) {
    el.authPassword.setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
  }
  el.btnAuthSubmit.textContent = mode === 'signin' ? 'Sign In to Workspace' : 'Create Account & Start';
  el.authError.classList.add('hidden');
  el.authInfo?.classList.add('hidden');
}

function enforceProtectedRoute(session) {
  const avatarDivider = document.getElementById('topbar-avatar-divider');
  if (session && session.user) {
    const alreadyBootstrapped = state.user?.id === session.user.id && bootstrappedUserId === session.user.id;
    state.user = session.user;
    document.body.classList.remove('auth-mode');
    el.authView.classList.add('hidden');
    el.workspaceView.classList.remove('hidden');
    el.topbarUserAvatar?.classList.remove('hidden');
    avatarDivider?.classList.remove('hidden');
    if (!alreadyBootstrapped) {
      bootstrapAuthenticatedWorkspace();
    }
  } else {
    bootstrappedUserId = null;
    bootstrappingUserId = null;
    state.user = null;
    state.profile = null;
    state.projects = [];
    state.activeProjectId = null;
    state.notes = [];
    state.activeNoteId = null;
    state.unlockedNotesPlaintext.clear();
    state.unlockedNotesPassphrases.clear();
    state.noteVideosByNoteId.clear();
    state.videoUploadsByNoteId.clear();
    state.lastLocalEditAtByNote.clear();
    if (state.realtimeChannel) {
      supabaseClient.removeChannel(state.realtimeChannel);
      state.realtimeChannel = null;
    }
    if (state.userChannel) {
      supabaseClient.removeChannel(state.userChannel);
      state.userChannel = null;
    }
    state.onlineMemberIds.clear();
    // Close any open floating note windows & wipe cached user notes on sign-out
    for (const noteId of state.pinnedFloatingNoteIds) {
      window.hoverpadDesktop?.closeNoteWindow(noteId);
    }
    state.pinnedFloatingNoteIds.clear();
    try {
      localStorage.removeItem(OFFLINE_CACHE_KEY);
      localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } catch (_e) {
      // Ignore storage errors
    }
    closeModals();
    el.notifCenterDropdown?.classList.add('hidden');
    document.body.classList.add('auth-mode');
    el.topbarUserAvatar?.classList.add('hidden');
    avatarDivider?.classList.add('hidden');
    el.workspaceView.classList.add('hidden');
    el.authView.classList.remove('hidden');
  }
}

function isValidUuid(str) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(str || '').trim()
  );
}

function formatAuthError(err, fallback = 'Authentication failed.') {
  const raw = String(err?.message || '').trim();
  if (!raw) return fallback;
  if (/Unexpected token\s*['"]?<|<!DOCTYPE|<html/i.test(raw)) {
    return 'Authentication server is temporarily restarting — please try again in a few seconds.';
  }
  if (/Failed to fetch|NetworkError|ERR_NETWORK|ERR_INTERNET_DISCONNECTED/i.test(raw)) {
    return 'Unable to reach HoverPad servers. Check your internet connection and try again.';
  }
  return raw;
}

function initAuthHandlers() {
  el.tabSignin.addEventListener('click', () => setAuthTab('signin'));
  el.tabSignup.addEventListener('click', () => setAuthTab('signup'));

  function openLegalModal(type) {
    if (!el.modalLegal || !el.legalModalTitle || !el.legalModalBody) return;
    if (type === 'privacy') {
      el.legalModalTitle.textContent = 'Privacy Policy';
      el.legalModalBody.innerHTML = `
        <div class="legal-meta"><strong>Effective Date:</strong> December 2, 2026 &nbsp;&bull;&nbsp; <strong>Applies to:</strong> HoverPad Desktop &amp; Web Applications</div>
        <p>This Privacy Policy explains how HoverPad ("HoverPad," "we," "us," or "our") collects, uses, stores, and protects information when you access or use the HoverPad desktop application, web application, and related synchronization services (collectively, the "Service"). By accessing or using the Service, you acknowledge and agree to the practices described in this Privacy Policy.</p>

        <h4>1. Information We Collect</h4>
        <ul>
          <li><strong>Account &amp; Authentication Information:</strong> When you register with email and password or authenticate via a third-party OAuth / Single Sign-On provider (such as Discord or GitHub), we collect your email address, display name or username, unique user identifier, and authentication metadata provided by that provider.</li>
          <li><strong>User Content &amp; Workspace Data:</strong> We store the workspaces, notes, titles, revision history, collaborator memberships, and invite codes you create or upload so that they synchronize across your authorized devices and collaborators.</li>
          <li><strong>Local Device &amp; Preference Data:</strong> Settings such as theme selection, secret-masking preferences, clipboard auto-clear toggles, window positions, and temporary offline caches are stored locally on your device.</li>
          <li><strong>Technical &amp; Diagnostic Metadata:</strong> Standard connection metadata (such as timestamps, sync states, and app version checks against GitHub) may be processed to maintain service reliability, security, and Over-the-Air (OTA) updates.</li>
        </ul>

        <h4>2. How We Use Your Information</h4>
        <p>We process your information strictly to: (a) create, authenticate, and manage your account; (b) synchronize notes, snippets, and collaborative workspaces in real time; (c) enforce workspace access permissions and Row-Level Security (RLS); (d) deliver security patches and software updates; (e) prevent fraud, abuse, or unauthorized access; and (f) comply with applicable legal obligations.</p>

        <h4>3. Client-Side AES-256-GCM End-to-End Encryption</h4>
        <p>Notes locked with HoverPad's End-to-End Encryption ("E2EE") are encrypted locally on your device using AES-256-GCM via the Web Crypto API before transmission. Your encryption passphrase is never transmitted to, logged by, or stored on HoverPad or Supabase servers. Accordingly, HoverPad cannot decrypt, view, or recover E2EE-locked notes if you lose or forget your passphrase.</p>

        <h4>4. Local Storage, Clipboard Handling &amp; Sign-Out</h4>
        <p>To support offline access, HoverPad temporarily caches workspace metadata and notes in local browser/application storage. When you sign out, HoverPad automatically clears cached offline notes and pending sync queues from local storage. Clipboard read/write operations occur solely on your device in response to your explicit actions or configured hotkeys.</p>

        <h4>5. Third-Party Subprocessors &amp; Data Sharing</h4>
        <p>We do <strong>not</strong> sell, rent, or trade your personal information to third parties. We rely on trusted infrastructure providers to operate the Service:</p>
        <ul>
          <li><strong>Supabase:</strong> Provides cloud authentication, PostgreSQL database hosting, Row-Level Security enforcement, and real-time synchronization.</li>
          <li><strong>OAuth Identity Providers (e.g., Discord, GitHub):</strong> Used solely when you elect to sign in or create an account via third-party SSO, governed by each provider's respective privacy policy.</li>
          <li><strong>GitHub:</strong> Used to host release manifests and Over-the-Air (OTA) application update files.</li>
        </ul>
        <p>We may also disclose information if required to do so by law, subpoena, court order, or to protect the rights, safety, and security of HoverPad, our users, or the public.</p>

        <h4>6. Data Security &amp; Access Control</h4>
        <p>Workspace records are protected using transport-layer encryption (TLS/HTTPS) and PostgreSQL Row-Level Security (RLS) policies designed to restrict access to you and workspace members you explicitly authorize. However, no electronic transmission or storage system is 100% secure, and we cannot guarantee absolute security.</p>

        <h4>7. Data Retention &amp; Deletion</h4>
        <p>We retain your account and workspace data for as long as your account remains active or as needed to provide the Service. You may delete notes, leave or delete workspaces, or request deletion of your account data at any time, subject to reasonable technical backup cycles and legal retention obligations.</p>

        <h4>8. Your Privacy Rights</h4>
        <p>Depending on your jurisdiction (including under the GDPR, UK GDPR, CCPA/CPRA, or equivalent data protection laws), you may have the right to access, correct, export, or request deletion of your personal data, or to object to or restrict certain processing. You may exercise these rights through the in-app settings or by contacting the HoverPad maintainers.</p>

        <h4>9. Children's Privacy</h4>
        <p>The Service is not directed to children under the age of 13 (or 16 where required by local law), and we do not knowingly collect personal data from children. If you believe a child has provided personal data to HoverPad, please notify us promptly so we can delete it.</p>

        <h4>10. Changes to This Policy</h4>
        <p>We may update this Privacy Policy periodically. Material changes will be reflected by updating the Effective Date above. Continued use of the Service after any update constitutes acceptance of the revised Privacy Policy.</p>
      `;
    } else {
      el.legalModalTitle.textContent = 'Terms of Service & User Agreement';
      el.legalModalBody.innerHTML = `
        <div class="legal-meta"><strong>Effective Date:</strong> December 2, 2026 &nbsp;&bull;&nbsp; <strong>Binding Legal Agreement</strong></div>
        <p>PLEASE READ THESE TERMS OF SERVICE ("TERMS") CAREFULLY BEFORE ACCESSING OR USING HOVERPAD. BY CREATING AN ACCOUNT, AUTHENTICATING VIA EMAIL OR THIRD-PARTY OAUTH (INCLUDING DISCORD OR GITHUB), DOWNLOADING, OR USING THE HOVERPAD DESKTOP OR WEB APPLICATION (COLLECTIVELY, THE "SERVICE"), YOU AGREE TO BE LEGALLY BOUND BY THESE TERMS AND OUR PRIVACY POLICY. IF YOU DO NOT AGREE TO ALL OF THESE TERMS, DO NOT ACCESS OR USE THE SERVICE.</p>

        <h4>1. Eligibility &amp; Account Registration</h4>
        <p>You represent and warrant that you are at least 13 years of age (or the minimum age of digital consent in your jurisdiction, if higher) and have the legal capacity to enter into this Agreement. If you use the Service on behalf of an organization, you represent that you have authority to bind that organization. You agree to provide accurate registration information and are solely responsible for all activity occurring under your account, whether accessed via email/password or third-party Single Sign-On.</p>

        <h4>2. License Grant &amp; Intellectual Property</h4>
        <p>Subject to your strict compliance with these Terms, HoverPad grants you a limited, revocable, non-exclusive, non-transferable, non-sublicensable license to install and use the Service for personal or internal business productivity. All rights, title, and interest in and to the Service—including software code, user interface, graphics, trademarks, and documentation—remain the exclusive property of HoverPad and its licensors. You retain ownership of all notes and content you submit ("User Content"), and you grant HoverPad a limited, worldwide, royalty-free license to host, store, transmit, and display your User Content solely as necessary to operate and synchronize the Service for you and your authorized collaborators.</p>

        <h4>3. Acceptable Use &amp; Prohibited Conduct</h4>
        <p>You are solely responsible for your User Content and conduct. You agree that you will <strong>not</strong> use the Service to:</p>
        <ul>
          <li>Store, transmit, or distribute unlawful, infringing, defamatory, harassing, obscene, or malicious content, including malware, phishing kits, or stolen credentials;</li>
          <li>Violate any applicable local, national, or international law, regulation, or third-party intellectual property, privacy, or contractual right;</li>
          <li>Attempt to bypass authentication, Row-Level Security (RLS), rate limits, or other security controls, or probe, scan, or reverse engineer the Service except as expressly permitted by law;</li>
          <li>Store regulated high-risk data—including Protected Health Information (HIPAA), payment cardholder data (PCI-DSS), or government-classified material—as HoverPad is not certified for regulated compliance regimes;</li>
          <li>Interfere with, overload, or disrupt the integrity or performance of the Service or its underlying infrastructure.</li>
        </ul>

        <h4>4. Collaborative Workspaces &amp; Invite Codes</h4>
        <p>HoverPad allows you to share workspaces with others using invite codes or links. You are solely responsible for safeguarding your credentials and workspace invite codes and for managing collaborator permissions. If an invite code is disclosed unintentionally, you must promptly rotate the invite code. HoverPad shall have no liability for any unauthorized access, modification, or disclosure of User Content resulting from shared credentials or invite links.</p>

        <h4>5. End-to-End Encryption (AES-256-GCM) &amp; Zero-Knowledge Risk</h4>
        <p>HoverPad provides optional client-side AES-256-GCM End-to-End Encryption ("E2EE"). Because encryption and decryption occur exclusively on your device and passphrases are never transmitted to or stored on our servers, <strong>HoverPad cannot reset, recover, or decrypt any E2EE-locked note if you lose or forget your passphrase.</strong> You expressly assume all risk of permanent data loss arising from forgotten passphrases or local device failure.</p>

        <h4>6. Desktop Features, Clipboard &amp; Automatic Updates</h4>
        <p>The desktop application may interact with your system clipboard, global hotkeys, system tray, always-on-top windows, and Over-the-Air (OTA) updates fetched from GitHub. Clipboard auto-clear and secret masking are convenience features provided on a best-effort basis and do not guarantee protection against third-party clipboard managers, OS-level history, or screen-capture software. You agree to maintain independent backups of all critical data.</p>

        <h4>7. Third-Party Services &amp; OAuth Providers</h4>
        <p>The Service integrates with third-party platforms including Supabase, Discord, GitHub, and other OAuth providers. Your use of any third-party service is governed solely by that provider's terms and policies. HoverPad does not control and disclaims all responsibility or liability for third-party availability, outages, data handling, or account suspensions.</p>

        <h4>8. Disclaimer of Warranties</h4>
        <p class="legal-caps">THE SERVICE IS PROVIDED STRICTLY ON AN "AS IS" AND "AS AVAILABLE" BASIS, WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED, OR STATUTORY. TO THE FULLEST EXTENT PERMITTED BY APPLICABLE LAW, HOVERPAD AND ITS DEVELOPERS, CONTRIBUTORS, AND AFFILIATES EXPRESSLY DISCLAIM ALL IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, QUIET ENJOYMENT, ACCURACY, AND NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED, TIMELY, SECURE, ERROR-FREE, OR FREE OF DATA LOSS, CORRUPTION, OR UNAUTHORIZED ACCESS.</p>

        <h4>9. Limitation of Liability</h4>
        <p class="legal-caps">TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT SHALL HOVERPAD OR ITS DEVELOPERS, CONTRIBUTORS, OFFICERS, OR AFFILIATES BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES, INCLUDING WITHOUT LIMITATION LOSS OF PROFITS, DATA, GOODWILL, BUSINESS INTERRUPTION, OR SYSTEM FAILURE, ARISING OUT OF OR RELATED TO YOUR USE OF OR INABILITY TO USE THE SERVICE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES. TO THE EXTENT LIABILITY CANNOT BE FULLY EXCLUDED UNDER APPLICABLE LAW, HOVERPAD'S TOTAL AGGREGATE LIABILITY FOR ALL CLAIMS ARISING OUT OF OR RELATING TO THESE TERMS OR THE SERVICE SHALL NOT EXCEED THE GREATER OF (A) THE AMOUNT YOU ACTUALLY PAID TO HOVERPAD FOR THE SERVICE IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM, OR (B) FIFTY U.S. DOLLARS ($50.00).</p>

        <h4>10. Indemnification</h4>
        <p>You agree to defend, indemnify, and hold harmless HoverPad and its developers, contributors, and affiliates from and against any and all third-party claims, demands, liabilities, damages, losses, costs, and expenses (including reasonable attorneys' fees) arising out of or relating to: (a) your User Content; (b) your use or misuse of the Service; (c) your breach of these Terms; or (d) your violation of any applicable law or third-party right.</p>

        <h4>11. Suspension, Termination &amp; Survival</h4>
        <p>HoverPad reserves the right to suspend, restrict, or terminate your access to the Service immediately, with or without notice, if we reasonably believe you have violated these Terms, created a security risk, or exposed HoverPad or other users to legal liability. You may stop using the Service at any time. Sections 2, 5, 7, 8, 9, 10, 12, and 13 shall survive any termination of these Terms.</p>

        <h4>12. Dispute Resolution, Binding Arbitration &amp; Class Action Waiver</h4>
        <p>Before filing any formal claim, you agree to first attempt to resolve any dispute informally for at least thirty (30) days by contacting the HoverPad maintainers in writing. To the fullest extent permitted by applicable law, any unresolved dispute arising out of or relating to these Terms or the Service shall be resolved exclusively by final and binding individual arbitration rather than in court, except that either party may bring qualifying individual claims in small-claims court or seek injunctive relief for intellectual property or security misuse. <strong>YOU AND HOVERPAD EXPRESSLY WAIVE ANY RIGHT TO A JURY TRIAL OR TO PARTICIPATE IN A CLASS ACTION, COLLECTIVE ACTION, OR REPRESENTATIVE PROCEEDING.</strong></p>

        <h4>13. General Provisions</h4>
        <p><strong>Modifications:</strong> We may revise these Terms from time to time by updating the Effective Date; continued use of the Service after changes take effect constitutes binding acceptance. <strong>Force Majeure:</strong> HoverPad shall not be liable for any delay or failure resulting from causes beyond its reasonable control (including internet outages, cloud provider failures, or acts of God). <strong>Severability &amp; Waiver:</strong> If any provision is held unenforceable, the remaining provisions remain in full force and effect, and failure to enforce any right does not constitute a waiver. <strong>Entire Agreement:</strong> These Terms and the Privacy Policy constitute the entire agreement between you and HoverPad regarding the Service.</p>
      `;
    }
    openModal(el.modalLegal);
  }

  el.btnOpenTerms?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openLegalModal('terms');
  });

  el.btnOpenPrivacy?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openLegalModal('privacy');
  });

  // Clear any legacy local guest state
  localStorage.removeItem('hoverpad_guest_active');
  localStorage.removeItem('hoverpad_guest_uid');
  localStorage.removeItem('hoverpad_guest_name');

  // Hide OAuth buttons that are not enabled in Supabase Auth settings
  fetch(`${SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY }
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((settings) => {
      if (!settings?.external) return;
      const buttons = document.querySelectorAll('[data-oauth-provider]');
      let visibleCount = 0;
      buttons.forEach((btn) => {
        const provider = btn.dataset.oauthProvider;
        const enabled = settings.external[provider] === true;
        btn.classList.toggle('hidden', !enabled);
        if (enabled) visibleCount += 1;
      });
      const oauthRow = document.querySelector('.oauth-logo-row');
      const oauthDivider = document.querySelector('.oauth-divider');
      if (oauthRow) oauthRow.classList.toggle('hidden', visibleCount === 0);
      if (oauthDivider) oauthDivider.classList.toggle('hidden', visibleCount === 0);
    })
    .catch(() => {
      // Ignore offline error; keep buttons visible
    });

  el.authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.authError.classList.add('hidden');
    const email = el.authEmail.value.trim();
    const password = el.authPassword.value;
    const displayName = el.authName.value.trim() || email.split('@')[0];

    el.btnAuthSubmit.disabled = true;
    const originalLabel = el.btnAuthSubmit.textContent;
    el.btnAuthSubmit.textContent = 'Please wait...';

    try {
      if (state.authMode === 'signup') {
        if (el.authTermsCheckbox && !el.authTermsCheckbox.checked) {
          throw new Error('Please agree to the Terms of Service and Privacy Policy to create an account.');
        }
        if (password.length < 8) {
          throw new Error('Password must be at least 8 characters long.');
        }
        const emailRedirectTo = window.hoverpadDesktop
          ? 'https://justnathan25.github.io/HoverPad/auth-callback.html'
          : window.location.origin + window.location.pathname;
        const { data, error } = await supabaseClient.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo,
            data: { display_name: displayName }
          }
        });
        if (error) throw error;
        if (data.session) {
          showToast('Welcome to HoverPad! Account ready.');
        } else {
          showToast('Account created! Please check your email inbox to confirm.');
          setAuthTab('signin');
        }
      } else {
        const { error } = await supabaseClient.auth.signInWithPassword({
          email,
          password
        });
        if (error) throw error;
        showToast('Signed in to HoverPad');
      }
    } catch (err) {
      el.authError.textContent = formatAuthError(err, 'Authentication failed.');
      el.authError.classList.remove('hidden');
    } finally {
      el.btnAuthSubmit.disabled = false;
      el.btnAuthSubmit.textContent = originalLabel;
    }
  });

  async function handleSignOut() {
    await flushPendingNoteSaveImmediate();
    closeModals();
    await supabaseClient.auth.signOut();
    showToast('Signed out');
  }

  el.btnSignout?.addEventListener('click', handleSignOut);
  el.btnSettingsSignout?.addEventListener('click', handleSignOut);

  // Forgot Password flow
  el.btnForgotPassword?.addEventListener('click', async () => {
    el.authError.classList.add('hidden');
    el.authInfo?.classList.add('hidden');
    const email = el.authEmail?.value.trim() || '';
    if (!email) {
      el.authError.textContent = 'Enter your email address above first, then click Forgot password.';
      el.authError.classList.remove('hidden');
      el.authEmail?.focus();
      return;
    }
    el.btnForgotPassword.disabled = true;
    try {
      const redirectTo = window.hoverpadDesktop
        ? 'https://justnathan25.github.io/HoverPad/auth-callback.html'
        : window.location.origin + window.location.pathname;
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      if (el.authInfo) {
        el.authInfo.textContent = `Password reset link sent to ${email}. Check your inbox to set a new password.`;
        el.authInfo.classList.remove('hidden');
      }
    } catch (err) {
      el.authError.textContent = formatAuthError(err, 'Could not send password reset email.');
      el.authError.classList.remove('hidden');
    } finally {
      el.btnForgotPassword.disabled = false;
    }
  });

  // Set New Password modal submit (triggered on PASSWORD_RECOVERY event)
  el.formResetPassword?.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.resetPasswordError?.classList.add('hidden');
    const pw = el.resetNewPassword?.value || '';
    const confirmPw = el.resetConfirmPassword?.value || '';
    if (pw.length < 8) {
      if (el.resetPasswordError) {
        el.resetPasswordError.textContent = 'Password must be at least 8 characters.';
        el.resetPasswordError.classList.remove('hidden');
      }
      return;
    }
    if (pw !== confirmPw) {
      if (el.resetPasswordError) {
        el.resetPasswordError.textContent = 'Passwords do not match.';
        el.resetPasswordError.classList.remove('hidden');
      }
      return;
    }
    if (el.btnSubmitResetPassword) el.btnSubmitResetPassword.disabled = true;
    try {
      const { error } = await supabaseClient.auth.updateUser({ password: pw });
      if (error) throw error;
      el.resetNewPassword.value = '';
      el.resetConfirmPassword.value = '';
      closeModals();
      showToast('Password updated successfully!');
    } catch (err) {
      if (el.resetPasswordError) {
        el.resetPasswordError.textContent = err.message || 'Failed to update password.';
        el.resetPasswordError.classList.remove('hidden');
      }
    } finally {
      if (el.btnSubmitResetPassword) el.btnSubmitResetPassword.disabled = false;
    }
  });

  // Self-serve Delete Account modal
  el.btnOpenDeleteAccount?.addEventListener('click', () => {
    if (el.deleteAccountConfirmInput) el.deleteAccountConfirmInput.value = '';
    el.deleteAccountError?.classList.add('hidden');
    closeModals();
    openModal(el.modalDeleteAccount);
    setTimeout(() => el.deleteAccountConfirmInput?.focus(), 60);
  });

  el.formDeleteAccount?.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.deleteAccountError?.classList.add('hidden');
    const typed = (el.deleteAccountConfirmInput?.value || '').trim();
    if (typed !== 'DELETE') {
      if (el.deleteAccountError) {
        el.deleteAccountError.textContent = 'Please type DELETE in all caps to confirm.';
        el.deleteAccountError.classList.remove('hidden');
      }
      return;
    }
    if (el.btnConfirmDeleteAccount) {
      el.btnConfirmDeleteAccount.disabled = true;
      el.btnConfirmDeleteAccount.textContent = 'Deleting...';
    }
    try {
      const { error } = await supabaseClient.rpc('delete_own_account');
      if (error) throw error;
      closeModals();
      await supabaseClient.auth.signOut();
      if (el.authInfo) {
        el.authInfo.textContent = 'Your HoverPad account and data have been permanently deleted.';
        el.authInfo.classList.remove('hidden');
      }
    } catch (err) {
      if (el.deleteAccountError) {
        el.deleteAccountError.textContent = err.message || 'Account deletion failed.';
        el.deleteAccountError.classList.remove('hidden');
      }
    } finally {
      if (el.btnConfirmDeleteAccount) {
        el.btnConfirmDeleteAccount.disabled = false;
        el.btnConfirmDeleteAccount.textContent = 'Permanently Delete';
      }
    }
  });

  const OAUTH_LABELS = {
    google: 'Google',
    discord: 'Discord',
    github: 'GitHub',
    azure: 'Microsoft Outlook',
    facebook: 'Facebook'
  };

  document.querySelectorAll('[data-oauth-provider]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const provider = btn.dataset.oauthProvider;
      const label = OAUTH_LABELS[provider] || provider;
      el.authError.classList.add('hidden');
      try {
        // Verify provider is enabled in Supabase Auth settings before opening external browser
        const settingsRes = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
          headers: { apikey: SUPABASE_PUBLISHABLE_KEY }
        });
        if (settingsRes.ok) {
          const settings = await settingsRes.json();
          const isEnabled = settings?.external?.[provider];
          if (isEnabled === false) {
            el.authError.innerHTML = `<strong>${escapeHtml(label)} Sign-In is not enabled yet.</strong> Enable <em>${escapeHtml(label)}</em> in your Supabase Dashboard &rarr; Authentication &rarr; Providers, or sign in with Email &amp; Password above.`;
            el.authError.classList.remove('hidden');
            return;
          }
        }

        const { data, error } = await supabaseClient.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: window.hoverpadDesktop
              ? 'https://justnathan25.github.io/HoverPad/auth-callback.html'
              : window.location.origin + window.location.pathname,
            skipBrowserRedirect: true,
            ...(provider === 'azure' ? { scopes: 'email profile openid' } : {})
          }
        });
        if (error) throw error;
        if (data?.url) {
          if (window.hoverpadDesktop) {
            await window.hoverpadDesktop.openExternal(data.url);
            showToast(`Opened ${label} login in your browser`);
          } else {
            window.location.href = data.url;
          }
        }
      } catch (err) {
        el.authError.textContent = formatAuthError(err, `${label} sign-in failed.`);
        el.authError.classList.remove('hidden');
      }
    });
  });

  supabaseClient.auth.onAuthStateChange((event, session) => {
    state.accessToken = session?.access_token || '';
    if (session?.access_token) {
      try {
        supabaseClient.realtime.setAuth(session.access_token);
      } catch (_e) {}
    }
    if (event === 'TOKEN_REFRESHED' && session?.user) {
      state.user = session.user;
      // Push refreshed uploadAuth token to any open floating sticky notes without reloading the workspace
      for (const noteId of state.pinnedFloatingNoteIds) {
        const n = state.notes.find((x) => x.id === noteId);
        if (n) syncFloatingNoteWindowIfOpen(n);
      }
      return;
    }
    if (event === 'PASSWORD_RECOVERY') {
      if (session?.user) enforceProtectedRoute(session);
      if (el.modalResetPassword) {
        el.resetPasswordError?.classList.add('hidden');
        openModal(el.modalResetPassword);
      }
      return;
    }
    if (session?.user) {
      enforceProtectedRoute(session);
    } else {
      enforceProtectedRoute(null);
    }
  });
}

// =====================================================================
// WORKSPACE DATA: PROFILE, PROJECTS, MEMBERS, NOTES & REALTIME
// =====================================================================
let bootstrappingUserId = null;
let bootstrappedUserId = null;

async function bootstrapAuthenticatedWorkspace() {
  if (!state.user) return;
  const uid = state.user.id;
  if (bootstrappingUserId === uid || bootstrappedUserId === uid) return;
  bootstrappingUserId = uid;

  const fallbackName = getDisplayName();
  const initials = getInitials(fallbackName);
  el.currentUserName.textContent = fallbackName;
  el.currentUserEmail.textContent = state.user.email || '';
  el.currentUserAvatar.textContent = initials;
  if (el.topbarUserAvatar) el.topbarUserAvatar.textContent = initials;

  try {
    let { data: profile } = await supabaseClient
      .from('profiles')
      .select('*')
      .eq('id', state.user.id)
      .maybeSingle();

    if (!profile && isValidUuid(state.user.id)) {
      const { data: createdProfile } = await supabaseClient
        .from('profiles')
        .upsert(
          {
            id: state.user.id,
            email: state.user.email || '',
            display_name: fallbackName
          },
          { onConflict: 'id' }
        )
        .select('*')
        .maybeSingle();
      profile = createdProfile;
    }

    if (profile) {
      state.profile = profile;
      const profName = profile.display_name || fallbackName;
      const profInitials = getInitials(profName);
      el.currentUserName.textContent = profName;
      el.currentUserAvatar.textContent = profInitials;
      if (el.topbarUserAvatar) el.topbarUserAvatar.textContent = profInitials;
    }
  } catch (_e) {
    // Ignore offline error
  }

  try {
    await loadProjects();
    await checkUrlForJoinInviteCode();
    subscribeToUserWorkspaceChanges();
    flushOfflineSyncQueue();
    if (state.user?.id === uid) {
      bootstrappedUserId = uid;
    }
  } finally {
    bootstrappingUserId = null;
  }
}

function extractInviteCode(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  try {
    if (/^https?:\/\//i.test(text)) {
      const url = new URL(text);
      const param = url.searchParams.get('join') || url.searchParams.get('invite') || '';
      if (param) return param.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    }
  } catch (_e) {
    // Fall through to plain code cleanup
  }
  return text.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function subscribeToUserWorkspaceChanges() {
  if (!state.user?.id) return;
  if (state.userChannel) {
    supabaseClient.removeChannel(state.userChannel);
    state.userChannel = null;
  }
  state.userChannel = supabaseClient
    .channel(`hoverpad-user-${state.user.id}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'project_members',
        filter: `user_id=eq.${state.user.id}`
      },
      () => {
        loadProjects();
      }
    )
    .subscribe();
}

async function checkUrlForJoinInviteCode() {
  try {
    const params = new URLSearchParams(window.location.search);
    const urlJoinCode = extractInviteCode(params.get('join') || params.get('invite'));
    const pendingJoinCode = extractInviteCode(sessionStorage.getItem('hoverpad_pending_join_code'));
    const joinCode = urlJoinCode || pendingJoinCode;
    if (!joinCode) return;

    sessionStorage.removeItem('hoverpad_pending_join_code');
    if (urlJoinCode) {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, document.title, cleanUrl);
    }

    const { data: joinedProjectId, error } = await supabaseClient.rpc('join_workspace', {
      p_code: joinCode
    });

    if (error) {
      showToast(`Invite link error: ${error.message}`, false);
      return;
    }

    showToast(`Joined workspace via invite link (${joinCode})!`);
    await loadProjects(joinedProjectId);
  } catch (_e) {
    // Ignore
  }
}

async function loadProjects(preferredProjectId = null) {
  const { data: projects, error } = await supabaseClient
    .from('projects')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    const cached = getOfflineSnapshot();
    if (cached.projects && cached.projects.length > 0) {
      state.projects = cached.projects.filter((p) => isValidUuid(p.id));
      showToast('Loaded workspaces from offline cache', false);
    } else {
      showToast(`Failed to load workspaces: ${error.message}`, false);
      return;
    }
  } else {
    state.projects = projects || [];
  }

  if (state.projects.length === 0 && state.user && navigator.onLine) {
    const { data: created } = await supabaseClient
      .from('projects')
      .insert({
        name: 'Product Launch Q3',
        description: 'Collaborative notes & quick snippets',
        owner_id: state.user.id
      })
      .select()
      .single();

    if (created) {
      state.projects = [created];
      await supabaseClient
        .from('project_members')
        .upsert(
          {
            project_id: created.id,
            user_id: state.user.id,
            role: 'owner',
            invited_by: state.user.id
          },
          { onConflict: 'project_id,user_id' }
        );
      await supabaseClient.from('notes').insert({
        project_id: created.id,
        title: 'Staging Deploy & API Endpoints',
        content:
          'docker compose -f docker-compose.staging.yml up -d --build\nhttps://staging-api.hoverpad.io/v2/health\nwss://staging-sync.hoverpad.io/ws/rooms\nHP_STAGING_KEY=hp_live_98a7f2c4e1b04d3a99c1',
        color: '#1e3a5f',
        is_pinned: true,
        created_by: state.user.id,
        updated_by: state.user.id,
        updated_by_name: getDisplayName()
      });
    }
  }

  // If a preferredProjectId was just joined and isn't in state.projects yet, fetch it directly
  if (preferredProjectId && !state.projects.some((p) => p.id === preferredProjectId)) {
    const { data: joinedProj } = await supabaseClient
      .from('projects')
      .select('*')
      .eq('id', preferredProjectId)
      .maybeSingle();
    if (joinedProj) {
      state.projects.push(joinedProj);
    }
  }

  saveOfflineSnapshot();
  renderProjectsSidebar();

  const targetId =
    preferredProjectId ||
    state.projects.find((p) => p.id === state.activeProjectId)?.id ||
    state.projects[0]?.id ||
    null;

  if (targetId) {
    await selectProject(targetId);
  }
}

function renderProjectsSidebar() {
  el.projectsList.innerHTML = '';
  state.projects.forEach((proj) => {
    const isActive = proj.id === state.activeProjectId;
    const item = document.createElement('div');
    item.className = `project-item ${isActive ? 'active' : ''}`;
    item.innerHTML = `
      <div class="project-item-left">
        <span class="project-dot-indicator"></span>
        <span class="project-item-name">${escapeHtml(proj.name)}</span>
      </div>
    `;
    item.addEventListener('click', () => selectProject(proj.id));
    el.projectsList.appendChild(item);
  });
}

async function selectProject(projectId) {
  await flushPendingNoteSaveImmediate();
  state.activeProjectId = projectId;
  // Auto-close slide-over drawer on tablet/mobile after selecting a workspace
  el.sidebar?.classList.remove('drawer-open');
  el.sidebarDrawerBackdrop?.classList.add('hidden');
  renderProjectsSidebar();

  const currentProject = state.projects.find((p) => p.id === projectId);
  if (!currentProject) return;

  el.activeProjectName.textContent = currentProject.name;
  el.currentProjectCode.textContent = currentProject.invite_code || '--------';
  el.modalInviteCodeDisplay.textContent = currentProject.invite_code || '--------';
  el.inviteModalProjectName.textContent = currentProject.name;

  const isOwner = currentProject.owner_id === state.user?.id;
  el.btnRotateInviteCode?.classList.toggle('hidden', !isOwner);
  el.btnModalRotateCode?.classList.toggle('hidden', !isOwner);

  await Promise.all([loadProjectMembers(projectId), loadProjectNotes(projectId)]);
  subscribeToProjectRealtime(projectId);
  loadProjectVideos(projectId);
}

async function rotateCurrentProjectInviteCode() {
  if (!state.activeProjectId) return;
  try {
    const { data: newCode, error } = await supabaseClient.rpc('regenerate_project_invite_code', {
      p_project_id: state.activeProjectId
    });
    if (error) throw error;
    const proj = state.projects.find((p) => p.id === state.activeProjectId);
    if (proj && newCode) {
      proj.invite_code = newCode;
      el.currentProjectCode.textContent = newCode;
      el.modalInviteCodeDisplay.textContent = newCode;
      saveOfflineSnapshot();
      showToast(`Rotated invite code to ${newCode}`);
    }
  } catch (err) {
    showToast(err.message || 'Could not rotate invite code', false);
  }
}

async function loadProjectMembers(projectId) {
  const { data, error } = await supabaseClient
    .from('project_members')
    .select('id, role, user_id, profiles:project_members_user_id_fkey(id, email, display_name, avatar_color)')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true });

  if (!error && data && data.length > 0) {
    state.members = data;
    renderMembersList();
    return;
  }

  state.members = [
    {
      id: 'fallback-member-1',
      role: 'owner',
      user_id: state.user?.id,
      profiles: {
        id: state.user?.id,
        email: state.user?.email || 'user@hoverpad.app',
        display_name: getDisplayName(),
        avatar_color: '#0071e3'
      }
    }
  ];
  renderMembersList();
}

function renderMembersList() {
  el.membersList.innerHTML = '';
  const currentProject = state.projects.find((p) => p.id === state.activeProjectId);
  const isProjectOwner = currentProject?.owner_id === state.user?.id;

  state.members.forEach((m) => {
    const prof = m.profiles || {};
    const name = prof.display_name || (prof.email ? prof.email.split('@')[0] : 'Collaborator');
    const isCurrentUser = m.user_id === state.user?.id;
    const isMemberOwner = m.user_id === currentProject?.owner_id || m.role === 'owner';
    const isOnline = isCurrentUser || state.onlineMemberIds.has(m.user_id);
    const statusLabel = isCurrentUser
      ? 'You'
      : isMemberOwner
        ? isOnline
          ? 'Owner • Online'
          : 'Owner'
        : isOnline
          ? 'Online'
          : 'Offline';
    const canRemove = (isProjectOwner && !isMemberOwner) || (!isProjectOwner && isCurrentUser);

    const row = document.createElement('div');
    row.className = 'member-row';
    row.innerHTML = `
      <div class="member-left">
        <div class="member-dot" style="background:${sanitizeHexColor(prof.avatar_color, '#0071e3')}">
          ${escapeHtml(getInitials(name))}
        </div>
        <div class="member-name" title="${escapeHtml(prof.email || '')}">${escapeHtml(name)}</div>
      </div>
      <div style="display:flex;align-items:center;gap:4px;">
        <span class="member-badge">${statusLabel}</span>
        ${canRemove
        ? `<button type="button" class="member-remove-btn" data-remove-member="${m.id}" title="${isCurrentUser ? 'Leave Workspace' : 'Remove Collaborator'}">
                 <span class="material-symbols-outlined" style="font-size:14px;">person_remove</span>
               </button>`
        : ''
      }
      </div>
    `;

    const removeBtn = row.querySelector('[data-remove-member]');
    if (removeBtn) {
      removeBtn.addEventListener('click', async () => {
        const { error } = await supabaseClient
          .from('project_members')
          .delete()
          .eq('id', m.id);
        if (error) {
          showToast(`Could not remove member: ${error.message}`, false);
          return;
        }
        if (isCurrentUser) {
          showToast('Left shared workspace');
          await loadProjects();
        } else {
          showToast(`Removed ${name} from workspace`);
          await loadProjectMembers(state.activeProjectId);
        }
      });
    }

    el.membersList.appendChild(row);
  });
}

async function loadProjectNotes(projectId) {
  const { data: notes, error } = await supabaseClient
    .from('notes')
    .select('*')
    .eq('project_id', projectId)
    .order('is_pinned', { ascending: false })
    .order('updated_at', { ascending: false });

  if (error) {
    const cached = getOfflineSnapshot();
    const cachedNotes = cached.notesByProject?.[projectId];
    if (cachedNotes) {
      state.notes = cachedNotes;
      showToast('Viewing cached notes (offline)', false);
    } else {
      showToast(`Error loading notes: ${error.message}`, false);
      return;
    }
  } else {
    state.notes = notes || [];
    saveOfflineSnapshot();
  }

  renderNotesList();

  const visibleNotes = state.notes.filter((n) =>
    state.noteFilter === 'trash' ? Boolean(n.is_trashed) : !n.is_trashed
  );
  if (visibleNotes.length > 0) {
    const keepCurrent = visibleNotes.find((n) => n.id === state.activeNoteId);
    selectNote(keepCurrent ? keepCurrent.id : visibleNotes[0].id);
  } else {
    selectNote(null);
  }
}

function sortNotesInPlace() {
  state.notes.sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
}

function getFilteredNotes() {
  sortNotesInPlace();
  const q = state.searchQuery.toLowerCase().trim();
  return state.notes.filter((n) => {
    const isTrashed = Boolean(n.is_trashed);
    if (state.noteFilter === 'trash') {
      if (!isTrashed) return false;
    } else {
      if (isTrashed) return false;
      if (state.noteFilter === 'starred' && !n.is_pinned) return false;
      if (state.noteFilter === 'encrypted' && !isEncryptedPayload(n.content)) return false;
    }
    if (!q) return true;
    const plain = getEffectiveNotePlaintext(n) || '';
    return (
      (n.title || '').toLowerCase().includes(q) ||
      plain.toLowerCase().includes(q)
    );
  });
}

function renderNotesList() {
  const activeCount = state.notes.filter((n) => !n.is_trashed).length;
  const filtered = getFilteredNotes();

  el.activeProjectSubtitle.textContent = `${activeCount} note${activeCount === 1 ? '' : 's'} • ${state.members.length || 1} member${state.members.length === 1 ? '' : 's'}`;
  el.notesCardsContainer.innerHTML = '';

  if (filtered.length === 0) {
    const emptyMsg =
      state.noteFilter === 'trash'
        ? 'Trash is empty. Deleted notes appear here so you can restore them anytime.'
        : state.noteFilter === 'starred'
          ? 'No starred notes yet. Use the 3-dot menu on any note to Star to Top.'
          : state.noteFilter === 'encrypted'
            ? 'No AES-256 encrypted notes yet.'
            : 'No notes match your search.';
    el.notesCardsContainer.innerHTML = `
      <div style="text-align:center;padding:28px 14px;color:var(--text-dim);font-size:12px;">
        ${emptyMsg}
      </div>
    `;
    return;
  }

  filtered.forEach((note) => {
    const isActive = note.id === state.activeNoteId;
    const isFloatingOnScreen = state.pinnedFloatingNoteIds.has(note.id);
    const isTrashed = Boolean(note.is_trashed);
    const card = document.createElement('article');
    card.className = `note-card ${isActive ? 'active' : ''} ${isTrashed ? 'is-trashed' : ''}`;
    const accentHex = COLOR_ACCENT_MAP[note.color] || '#0071e3';

    const isEncrypted = isEncryptedPayload(note.content);
    const plaintext = getEffectiveNotePlaintext(note);
    const previewText = isEncrypted && plaintext === null
      ? '🔒 End-to-End Encrypted (AES-256) — Click to unlock'
      : (plaintext || '').trim() || 'Empty note — click to type or paste...';
    const editorInfo = note.updated_by_name || 'Collaborator';

    card.innerHTML = `
      <span class="note-card-accent-bar" style="background:${escapeHtml(accentHex)}"></span>
      <div class="note-card-top">
        <div class="note-card-title">
          ${note.is_pinned ? '<span class="material-symbols-outlined filled note-star-icon">star</span>' : ''}
          ${isEncrypted ? '<span class="material-symbols-outlined" style="font-size:13px;color:var(--amber)">lock</span>' : ''}
          <span>${escapeHtml(note.title || 'Untitled Note')}</span>
        </div>
        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
          <button type="button" class="note-card-copy-btn" data-float-note="${note.id}" title="${isFloatingOnScreen ? 'Unpin floating note from screen' : 'Pin this note on top of your screen'}" style="${isFloatingOnScreen ? 'background:var(--amber-bg);color:var(--amber);border-color:var(--amber-border);' : ''}">
            <span class="material-symbols-outlined" style="font-size:12px;">push_pin</span>
            <span>${isFloatingOnScreen ? 'Pinned' : 'Pin'}</span>
          </button>
          <button type="button" class="note-card-copy-btn" data-copy-note="${note.id}" title="One-click copy this note's text">
            <span class="material-symbols-outlined" style="font-size:12px;">content_copy</span>
            <span>Copy</span>
          </button>
        </div>
      </div>
      <div class="note-card-preview">${escapeHtml(previewText)}</div>
      <div class="note-card-footer">
        <span class="note-card-author">${escapeHtml(editorInfo)}</span>
        <span class="note-card-time">${formatTimeAgo(note.updated_at)}</span>
      </div>
    `;

    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-float-note]')) {
        e.stopPropagation();
        togglePinIndividualNoteToScreen(note.id);
        return;
      }
      if (e.target.closest('[data-copy-note]')) {
        e.stopPropagation();
        if (isEncrypted && plaintext === null) {
          selectNote(note.id, true);
          showToast('Unlock this encrypted note first to copy', false);
          return;
        }
        copyToClipboard(plaintext || note.title || '', `"${note.title}"`);
        return;
      }
      selectNote(note.id, true);
    });

    el.notesCardsContainer.appendChild(card);
  });
}

function updateE2eeToolbarButton(note) {
  if (!el.btnE2eeNote) return;
  const isEncrypted = note && isEncryptedPayload(note.content);
  const isUnlocked = note && state.unlockedNotesPlaintext.has(note.id);

  el.btnE2eeNote.classList.toggle('active', Boolean(isEncrypted));
  if (isEncrypted) {
    el.e2eeNoteIcon.textContent = isUnlocked ? 'lock_open_right' : 'lock';
    el.e2eeNoteText.textContent = isUnlocked ? 'Remove E2EE Lock' : 'Unlock Note (E2EE)';
  } else {
    el.e2eeNoteIcon.textContent = 'lock_open';
    el.e2eeNoteText.textContent = 'Encrypt Note (AES-256)';
  }
}

function selectNote(noteId, openMobileEditor = false) {
  const isSwitchingNote = Boolean(state.activeNoteId && state.activeNoteId !== noteId);
  if (isSwitchingNote && state.saveTimeout) {
    flushPendingNoteSaveImmediate();
  }
  state.activeNoteId = noteId;
  state.revealedSecretLines.clear();
  if (openMobileEditor && noteId) {
    el.workspaceLayout?.classList.add('mobile-editor-open');
  } else if (!noteId) {
    el.workspaceLayout?.classList.remove('mobile-editor-open');
  }
  renderNotesList();
  updateFloatingNoteUIIndicators();

  const note = state.notes.find((n) => n.id === noteId);
  if (!note) {
    el.editorEmptyState.classList.remove('hidden');
    el.editorActiveContainer.classList.add('hidden');
    return;
  }

  el.editorEmptyState.classList.add('hidden');
  el.editorActiveContainer.classList.remove('hidden');

  if (isSwitchingNote || document.activeElement !== el.noteTitleInput) {
    el.noteTitleInput.value = note.title || '';
  }

  updateE2eeToolbarButton(note);

  const plaintext = getEffectiveNotePlaintext(note);
  if (plaintext === null) {
    el.e2eeLockedOverlay.classList.remove('hidden');
    el.noteContentInput.classList.add('hidden');
    el.noteSnippetsView.classList.add('hidden');
    if (el.e2eeUnlockPassphrase) {
      el.e2eeUnlockPassphrase.value = '';
    }
  } else {
    el.e2eeLockedOverlay.classList.add('hidden');
    if (document.activeElement !== el.noteContentInput) {
      el.noteContentInput.value = plaintext;
    }
    setEditorMode(state.editorSubtab);
    renderSnippetsQuickCopy(plaintext);
  }

  const isPinned = Boolean(note.is_pinned);
  el.btnPinNoteItem.classList.toggle('active', isPinned);
  if (el.pinNoteIcon) el.pinNoteIcon.classList.toggle('filled', isPinned);
  if (el.pinNoteText) el.pinNoteText.textContent = isPinned ? 'Unstar from Top' : 'Star to Top';

  const isTrashed = Boolean(note.is_trashed);
  el.btnRestoreNote?.classList.toggle('hidden', !isTrashed);
  if (el.deleteNoteText) {
    el.deleteNoteText.textContent = isTrashed ? 'Delete Forever' : 'Move to Trash';
  }

  el.noteUpdatedBy.textContent = note.updated_by_name
    ? `Last edited by ${note.updated_by_name} • ${formatTimeAgo(note.updated_at)}`
    : formatTimeAgo(note.updated_at);
}

// =====================================================================
// DYNAMIC {{VARIABLE}} PLACEHOLDER PARSER & SNIPPET RENDERER
// =====================================================================
function extractSnippetVariables(lineText) {
  const regex = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;
  const vars = [];
  let match;
  while ((match = regex.exec(lineText)) !== null) {
    const varName = match[1];
    if (!vars.includes(varName)) {
      vars.push(varName);
    }
  }
  return vars;
}

function openSnippetVariablesPrompt(lineText, label, isSecret, vars) {
  state.pendingVarSnippet = { lineText, label, isSecret, vars };
  if (!el.snippetVarsInputs || !el.modalSnippetVars) {
    copyToClipboard(lineText, label, isSecret);
    return;
  }

  el.snippetVarsInputs.innerHTML = '';
  const valuesMap = {};

  function updatePreview() {
    let preview = lineText;
    vars.forEach((v) => {
      const val = valuesMap[v] || `{{${v}}}`;
      preview = preview.replace(new RegExp(`\\{\\{\\s*${v}\\s*\\}\\}`, 'g'), val);
    });
    if (el.snippetVarsPreviewCode) {
      el.snippetVarsPreviewCode.textContent = preview;
    }
    return preview;
  }

  vars.forEach((v, idx) => {
    const savedDefault = localStorage.getItem(`hoverpad_var_${v}`) || '';
    valuesMap[v] = savedDefault;
    const group = document.createElement('div');
    group.className = 'form-group';
    group.style.marginBottom = '0';
    group.innerHTML = `
      <label style="font-family:'JetBrains Mono',monospace;font-size:11px;">{{${escapeHtml(v)}}}</label>
      <input type="text" data-var-input="${escapeHtml(v)}" value="${escapeHtml(savedDefault)}" placeholder="Enter value for ${escapeHtml(v)}..." required />
    `;
    const input = group.querySelector('input');
    input.addEventListener('input', (e) => {
      valuesMap[v] = e.target.value;
      localStorage.setItem(`hoverpad_var_${v}`, e.target.value);
      updatePreview();
    });
    el.snippetVarsInputs.appendChild(group);
    if (idx === 0) {
      setTimeout(() => {
        input.focus();
        input.select();
      }, 40);
    }
  });

  updatePreview();
  openModal(el.modalSnippetVars);
}

function handleSmartSnippetCopy(lineText, label, isSecret = false) {
  const vars = extractSnippetVariables(lineText);
  if (vars.length > 0) {
    openSnippetVariablesPrompt(lineText, label, isSecret, vars);
  } else {
    copyToClipboard(lineText, label, isSecret);
  }
}

// =====================================================================
// SECRET MASKING & SYNTAX-AWARE QUICK COPY RENDERER
// =====================================================================
function classifySnippetLine(lineText) {
  const trimmed = lineText.trim();
  if (/^(https?:\/\/|wss?:\/\/)/i.test(trimmed)) {
    return { icon: 'link', cssClass: 'is-url', isSecret: false };
  }
  if (
    /^[A-Z0-9_]{2,}\s*=\s*\S+/.test(trimmed) ||
    /(KEY|TOKEN|SECRET|PASSWORD|BEARER|PRIVATE|CREDENTIAL|AUTH)[_A-Z0-9]*\s*[:=]\s*\S+/i.test(trimmed) ||
    /^(sk_live_|pk_live_|ghp_|gho_|glpat-|xox[baprs]-|eyJ[A-Za-z0-9_-]{10,})/i.test(trimmed)
  ) {
    return { icon: 'key', cssClass: 'is-secret', isSecret: true };
  }
  return { icon: 'terminal', cssClass: '', isSecret: false };
}

function maskSecretLineValue(lineText) {
  const eqIdx = lineText.indexOf('=');
  const colonIdx = lineText.indexOf(':');
  const splitIdx = eqIdx !== -1 ? eqIdx : colonIdx;
  if (splitIdx !== -1 && splitIdx < 45) {
    const prefix = lineText.slice(0, splitIdx + 1);
    return `${prefix}••••••••••••`;
  }
  if (lineText.length > 8) {
    return `${lineText.slice(0, 6)}••••••••••••`;
  }
  return '••••••••••••';
}

function toggleChecklistLineAtOccurrence(rawContent, targetTrimmedLine, occurrenceIndex) {
  const rawLines = String(rawContent ?? '').split(/\r?\n/);
  let seen = 0;
  for (let i = 0; i < rawLines.length; i++) {
    if (rawLines[i].trim() === targetTrimmedLine) {
      if (seen === occurrenceIndex) {
        rawLines[i] = rawLines[i].replace(/^(\s*[-*]\s+)\[([ xX])\](\s+)/, (_m, p1, stateChar, p3) => {
          const nextChar = stateChar.toLowerCase() === 'x' ? ' ' : 'x';
          return `${p1}[${nextChar}]${p3}`;
        });
        break;
      }
      seen += 1;
    }
  }
  return rawLines.join('\n');
}

function renderSnippetsQuickCopy(content) {
  el.noteSnippetsView.innerHTML = '';
  const allLines = String(content ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (el.noteLinesCount) {
    el.noteLinesCount.textContent = String(allLines.length);
    el.noteLinesCount.classList.toggle('hidden', allLines.length === 0);
  }

  const q = state.searchQuery.toLowerCase().trim();
  const lines = q ? allLines.filter((l) => l.toLowerCase().includes(q)) : allLines;
  state.currentVisibleSnippets = lines;

  if (lines.length === 0) {
    el.noteSnippetsView.innerHTML = `
      <div style="color:var(--text-dim);font-size:12px;text-align:center;padding:28px 16px;">
        No snippet lines yet. Switch to <strong>Live Editor</strong> or click <strong>+ Paste Line</strong> (or press <code>Ctrl+Shift+V</code> anywhere) to add commands, links, checklists (<code>- [ ] task</code>), or secrets.
      </div>
    `;
    return;
  }

  const seenCounts = new Map();
  lines.forEach((lineText, idx) => {
    const occurrenceIndex = seenCounts.get(lineText) || 0;
    seenCounts.set(lineText, occurrenceIndex + 1);

    const numStr = String(idx + 1).padStart(2, '0');
    const checklistMatch = lineText.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
    const isChecklist = Boolean(checklistMatch);
    const isChecked = isChecklist && checklistMatch[1].toLowerCase() === 'x';
    const checklistLabel = isChecklist ? checklistMatch[2] : lineText;

    const meta = classifySnippetLine(lineText);
    const isRevealed = state.revealedSecretLines.has(idx);
    const shouldMask = !isChecklist && meta.isSecret && state.maskSecrets && !isRevealed;
    const displayStr = isChecklist ? checklistLabel : shouldMask ? maskSecretLineValue(lineText) : lineText;

    const row = document.createElement('div');
    row.className = `snippet-line-item${isChecked ? ' snippet-checklist-done' : ''}`;
    const vars = extractSnippetVariables(lineText);
    const varBadgeHtml =
      vars.length > 0
        ? `<span class="snippet-var-badge" title="Prompts for ${vars.map((v) => `{{${v}}}`).join(', ')} before copying">${vars.length} var${vars.length > 1 ? 's' : ''}</span>`
        : '';
    const leadingIconHtml = isChecklist
      ? `<button type="button" class="snippet-check-btn${isChecked ? ' is-checked' : ''}" data-toggle-checklist="${idx}" title="${isChecked ? 'Mark incomplete' : 'Mark complete'}" aria-pressed="${isChecked}">
           <span class="material-symbols-outlined">${isChecked ? 'check_box' : 'check_box_outline_blank'}</span>
         </button>`
      : `<span class="material-symbols-outlined snippet-type-icon">${meta.icon}</span>`;

    row.innerHTML = `
      <div class="snippet-line-left">
        <span class="snippet-line-num" title="Press Alt+${idx + 1} to instant-copy">${numStr}</span>
        ${leadingIconHtml}
        <code class="snippet-line-text ${isChecklist ? '' : meta.cssClass}">${escapeHtml(displayStr)}</code>
        ${varBadgeHtml}
      </div>
      <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
        ${!isChecklist && meta.isSecret && state.maskSecrets
        ? `<button type="button" class="note-card-copy-btn" data-peek-secret="${idx}" title="${isRevealed ? 'Hide Secret' : 'Peek Secret'}">
                 <span class="material-symbols-outlined" style="font-size:12px;">${isRevealed ? 'visibility_off' : 'visibility'}</span>
               </button>`
        : ''
      }
        <button type="button" class="note-card-copy-btn">
          <span class="material-symbols-outlined" style="font-size:12px;">content_copy</span>
          <span>${vars.length > 0 ? 'Fill & Copy' : 'Copy'}</span>
        </button>
      </div>
    `;

    const checkBtn = row.querySelector('[data-toggle-checklist]');
    if (checkBtn) {
      checkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const updatedContent = toggleChecklistLineAtOccurrence(
          el.noteContentInput.value,
          lineText,
          occurrenceIndex
        );
        el.noteContentInput.value = updatedContent;
        renderSnippetsQuickCopy(updatedContent);
        if (typeof scheduleNoteSave === 'function') {
          scheduleNoteSave();
        } else {
          el.noteContentInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    }

    const peekBtn = row.querySelector('[data-peek-secret]');
    if (peekBtn) {
      peekBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.revealedSecretLines.has(idx)) {
          state.revealedSecretLines.delete(idx);
        } else {
          state.revealedSecretLines.add(idx);
        }
        renderSnippetsQuickCopy(content);
      });
    }

    row.addEventListener('click', () => {
      handleSmartSnippetCopy(isChecklist ? checklistLabel : lineText, `Line ${numStr}`, !isChecklist && meta.isSecret);
    });
    el.noteSnippetsView.appendChild(row);
  });
}

// =====================================================================
// SUPABASE REALTIME COLLABORATION & LIVE TYPING PRESENCE
// =====================================================================
let realtimeReconnectTimer = null;
let realtimeReconnectAttempts = 0;

function clearRealtimeReconnectTimer() {
  if (realtimeReconnectTimer) {
    clearTimeout(realtimeReconnectTimer);
    realtimeReconnectTimer = null;
  }
}

async function reconnectRealtimeAndRefresh() {
  if (!state.user || !navigator.onLine) return;
  try {
    const { data: sessionData } = await supabaseClient.auth.getSession();
    const freshToken = sessionData?.session?.access_token;
    if (freshToken) {
      state.accessToken = freshToken;
      try {
        supabaseClient.realtime.setAuth(freshToken);
      } catch (_e) {}
    }

    await flushOfflineSyncQueue();
    if (state.activeProjectId) {
      const chState = state.realtimeChannel?.state;
      const socketOpen =
        typeof supabaseClient.realtime?.isConnected === 'function'
          ? supabaseClient.realtime.isConnected()
          : true;
      if (!state.realtimeChannel || !socketOpen || (chState !== 'joined' && chState !== 'joining')) {
        subscribeToProjectRealtime(state.activeProjectId);
      }
      await loadNotes(state.activeProjectId);
      await loadProjectMembers(state.activeProjectId);
      await loadProjectVideos(state.activeProjectId);
    }
    const userChState = state.userChannel?.state;
    if (!state.userChannel || (userChState !== 'joined' && userChState !== 'joining')) {
      subscribeToUserWorkspaceChanges();
    }
  } catch (_e) {
    // Retry naturally on next online/reconnect cycle
  }
}

// Periodic 30s connectivity watchdog: flushes queued offline edits & heals silently dropped Realtime sockets
setInterval(() => {
  if (!state.user || !navigator.onLine) return;
  flushOfflineSyncQueue();
  if (state.activeProjectId) {
    const chState = state.realtimeChannel?.state;
    const socketOpen =
      typeof supabaseClient.realtime?.isConnected === 'function'
        ? supabaseClient.realtime.isConnected()
        : true;
    if (!state.realtimeChannel || !socketOpen || (chState !== 'joined' && chState !== 'joining')) {
      subscribeToProjectRealtime(state.activeProjectId);
    }
  }
}, 30000);

function subscribeToProjectRealtime(projectId) {
  clearRealtimeReconnectTimer();
  if (state.realtimeChannel) {
    supabaseClient.removeChannel(state.realtimeChannel);
    state.realtimeChannel = null;
  }
  state.onlineMemberIds.clear();

  if (state.accessToken) {
    try {
      supabaseClient.realtime.setAuth(state.accessToken);
    } catch (_e) {}
  }

  const channel = supabaseClient.channel(`hoverpad-project-${projectId}`, {
    config: {
      broadcast: { self: false },
      presence: { key: state.user?.id || 'anon' }
    }
  });
  state.realtimeChannel = channel;

  const syncOnlinePresence = () => {
    const presenceState = channel.presenceState();
    state.onlineMemberIds = new Set(Object.keys(presenceState));
    renderMembersList();
  };

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notes',
        filter: `project_id=eq.${projectId}`
      },
      (payload) => {
        handleRealtimeNoteEvent(payload);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'note_videos',
        filter: `project_id=eq.${projectId}`
      },
      () => {
        loadProjectVideos(projectId);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'project_members',
        filter: `project_id=eq.${projectId}`
      },
      () => {
        loadProjectMembers(projectId);
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'projects',
        filter: `id=eq.${projectId}`
      },
      ({ new: updatedProj }) => {
        if (!updatedProj) return;
        const idx = state.projects.findIndex((p) => p.id === updatedProj.id);
        if (idx !== -1) state.projects[idx] = updatedProj;
        if (state.activeProjectId === updatedProj.id) {
          el.activeProjectName.textContent = updatedProj.name;
          el.currentProjectCode.textContent = updatedProj.invite_code || '--------';
          el.modalInviteCodeDisplay.textContent = updatedProj.invite_code || '--------';
          el.inviteModalProjectName.textContent = updatedProj.name;
        }
        renderProjectsSidebar();
      }
    )
    .on('presence', { event: 'sync' }, syncOnlinePresence)
    .on('presence', { event: 'join' }, syncOnlinePresence)
    .on('presence', { event: 'leave' }, syncOnlinePresence)
    .on('broadcast', { event: 'note_live_sync' }, ({ payload }) => {
      handleLiveBroadcastNotePatch(payload);
    })
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (!payload || payload.clientId === state.clientInstanceId) return;
      if (payload.noteId === state.activeNoteId && el.typingPresencePill) {
        el.typingPresencePill.textContent = `${payload.userName || 'Teammate'} is typing...`;
        el.typingPresencePill.classList.remove('hidden');
        if (state.typingClearTimeout) clearTimeout(state.typingClearTimeout);
        state.typingClearTimeout = setTimeout(() => {
          el.typingPresencePill.classList.add('hidden');
        }, 2400);
      }
    })
    .subscribe(async (status) => {
      if (state.realtimeChannel !== channel) return;
      if (status === 'SUBSCRIBED') {
        const wasRecovering = realtimeReconnectAttempts > 0;
        realtimeReconnectAttempts = 0;
        setOnlineStatusIndicator(true);
        if (state.user?.id) {
          await channel.track({ user_id: state.user.id, name: getDisplayName(), online_at: new Date().toISOString() });
        }
        if (wasRecovering && state.activeProjectId === projectId) {
          loadNotes(projectId);
          loadProjectMembers(projectId);
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        if (!state.user || state.activeProjectId !== projectId || !navigator.onLine) return;
        realtimeReconnectAttempts += 1;
        const delayMs = Math.min(20000, 2000 * Math.pow(2, realtimeReconnectAttempts - 1));
        if (el.noteSaveStatus) el.noteSaveStatus.textContent = 'Reconnecting...';
        clearRealtimeReconnectTimer();
        realtimeReconnectTimer = setTimeout(() => {
          if (state.user && state.activeProjectId === projectId && navigator.onLine) {
            subscribeToProjectRealtime(projectId);
          }
        }, delayMs);
      }
    });
}

function broadcastTypingPresence() {
  if (!state.realtimeChannel || !state.activeNoteId || !state.user) return;
  const now = Date.now();
  if (now - state.lastTypingBroadcast < 1200) return;
  state.lastTypingBroadcast = now;
  state.realtimeChannel.send({
    type: 'broadcast',
    event: 'typing',
    payload: {
      clientId: state.clientInstanceId,
      noteId: state.activeNoteId,
      userId: state.user.id,
      userName: getDisplayName()
    }
  });
}

function broadcastLiveNoteSync(note, plainContent) {
  if (!state.realtimeChannel || !note || !state.user) return;
  // Never broadcast plaintext for E2EE notes — encrypted notes sync via ciphertext in postgres_changes
  if (isEncryptedPayload(note.content) || state.unlockedNotesPassphrases.has(note.id)) return;
  const now = Date.now();
  if (now - state.lastLiveBroadcastAt < 80) return;
  state.lastLiveBroadcastAt = now;
  state.realtimeChannel.send({
    type: 'broadcast',
    event: 'note_live_sync',
    payload: {
      clientId: state.clientInstanceId,
      noteId: note.id,
      title: note.title || '',
      content: plainContent !== undefined ? plainContent : note.content || '',
      updatedBy: state.user.id,
      updatedByName: getDisplayName(),
      updatedAt: new Date().toISOString()
    }
  });
}

function applyIncomingNoteToEditorDom(note, plaintext, updatedByName, updatedAt) {
  if (state.activeNoteId !== note.id) return;
  renderNoteImagesView(note);

  const isEditingTitle = document.hasFocus() && document.activeElement === el.noteTitleInput;
  const isEditingContent = document.hasFocus() && document.activeElement === el.noteContentInput;

  if (!isEditingTitle && el.noteTitleInput.value !== (note.title || '')) {
    el.noteTitleInput.value = note.title || '';
  }
  if (plaintext !== null && el.noteContentInput.value !== plaintext) {
    if (isEditingContent) {
      const selStart = el.noteContentInput.selectionStart;
      const selEnd = el.noteContentInput.selectionEnd;
      el.noteContentInput.value = plaintext;
      el.noteContentInput.setSelectionRange(
        Math.min(selStart, plaintext.length),
        Math.min(selEnd, plaintext.length)
      );
    } else {
      el.noteContentInput.value = plaintext;
    }
  }

  el.noteUpdatedBy.textContent = updatedByName
    ? `Live update by ${updatedByName} • ${formatTimeAgo(updatedAt)}`
    : 'Synced live';
  updateE2eeToolbarButton(note);
  if (plaintext !== null) {
    renderSnippetsQuickCopy(plaintext);
  }
}

function handleLiveBroadcastNotePatch(payload) {
  if (!payload || !payload.noteId || payload.clientId === state.clientInstanceId) return;
  const idx = state.notes.findIndex((n) => n.id === payload.noteId);
  if (idx === -1) return;
  const note = state.notes[idx];
  if (isEncryptedPayload(note.content)) return;

  note.title = payload.title ?? note.title;
  note.content = payload.content ?? note.content;
  note.updated_by = payload.updatedBy || note.updated_by;
  note.updated_by_name = payload.updatedByName || note.updated_by_name;
  note.updated_at = payload.updatedAt || new Date().toISOString();

  syncFloatingNoteWindowIfOpen(note);
  renderNotesList();
  applyIncomingNoteToEditorDom(note, note.content, note.updated_by_name, note.updated_at);
}

async function handleRealtimeNoteEvent(payload) {
  const { eventType, new: newRow, old: oldRow } = payload;

  if (eventType === 'INSERT' && newRow) {
    const exists = state.notes.some((n) => n.id === newRow.id);
    if (!exists) {
      state.notes.unshift(newRow);
      saveOfflineSnapshot();
      renderNotesList();
      if (!state.activeNoteId) selectNote(newRow.id);
    }
  } else if (eventType === 'UPDATE' && newRow) {
    // Ignore stale self-echo while this client has newer local keystrokes in flight
    const lastLocalEdit = state.lastLocalEditAtByNote.get(newRow.id) || 0;
    const isOwnPendingEcho =
      newRow.updated_by === state.user?.id &&
      (state.saveTimeoutNoteId === newRow.id || Date.now() - lastLocalEdit < 1500);
    if (isOwnPendingEcho) {
      return;
    }

    const idx = state.notes.findIndex((n) => n.id === newRow.id);
    if (idx !== -1) {
      state.notes[idx] = newRow;
    } else {
      state.notes.unshift(newRow);
    }
    saveOfflineSnapshot();

    if (isEncryptedPayload(newRow.content) && state.unlockedNotesPassphrases.has(newRow.id)) {
      try {
        const decrypted = await decryptNoteContent(
          newRow.content,
          state.unlockedNotesPassphrases.get(newRow.id)
        );
        state.unlockedNotesPlaintext.set(newRow.id, decrypted);
      } catch (_e) {
        state.unlockedNotesPlaintext.delete(newRow.id);
        state.unlockedNotesPassphrases.delete(newRow.id);
      }
    }

    syncFloatingNoteWindowIfOpen(newRow);
    renderNotesList();

    if (state.activeNoteId === newRow.id) {
      const plaintext = getEffectiveNotePlaintext(newRow);
      applyIncomingNoteToEditorDom(newRow, plaintext, newRow.updated_by_name, newRow.updated_at);
    }
  } else if (eventType === 'DELETE' && oldRow) {
    state.notes = state.notes.filter((n) => n.id !== oldRow.id);
    if (state.pinnedFloatingNoteIds.has(oldRow.id)) {
      window.hoverpadDesktop?.closeNoteWindow(oldRow.id);
      state.pinnedFloatingNoteIds.delete(oldRow.id);
      updateFloatingNoteUIIndicators();
    }
    saveOfflineSnapshot();
    renderNotesList();
    if (state.activeNoteId === oldRow.id) {
      selectNote(state.notes[0]?.id || null);
    }
  }
}

// =====================================================================
// CRUD ACTIONS: CREATE, EDIT, FLUSH-ON-QUIT, E2EE LOCK, PASTE
// =====================================================================
async function createNewNote(initialTitle = 'Untitled Note', initialContent = '') {
  if (!state.activeProjectId || !state.user) return;

  const authorName = getDisplayName();
  const { data: created, error } = await supabaseClient
    .from('notes')
    .insert({
      project_id: state.activeProjectId,
      title: initialTitle,
      content: initialContent,
      color: '#1e3a5f',
      is_pinned: false,
      created_by: state.user.id,
      updated_by: state.user.id,
      updated_by_name: authorName
    })
    .select()
    .single();

  if (error) {
    showToast(`Could not create note: ${error.message}`, false);
    return;
  }

  const exists = state.notes.some((n) => n.id === created.id);
  if (!exists) {
    state.notes.unshift(created);
  }
  saveOfflineSnapshot();
  selectNote(created.id, true);
  setEditorMode('edit');
  el.noteTitleInput.focus();
  el.noteTitleInput.select();
}

async function buildNoteUpdatePatch(note, partialUpdates = {}) {
  const updatedTitle =
    partialUpdates.title !== undefined ? partialUpdates.title : el.noteTitleInput.value;
  const rawPlainContent =
    partialUpdates.content !== undefined ? partialUpdates.content : el.noteContentInput.value;
  const updatedColor = partialUpdates.color !== undefined ? partialUpdates.color : note.color;
  const updatedPinned =
    partialUpdates.is_pinned !== undefined ? partialUpdates.is_pinned : note.is_pinned;
  const updatedImages =
    partialUpdates.images !== undefined
      ? partialUpdates.images
      : Array.isArray(note.images)
        ? note.images
        : [];

  let storedContent = rawPlainContent;
  if (state.unlockedNotesPassphrases.has(note.id)) {
    const passphrase = state.unlockedNotesPassphrases.get(note.id);
    state.unlockedNotesPlaintext.set(note.id, rawPlainContent);
    storedContent = await encryptNoteContent(rawPlainContent, passphrase);
  }

  const nowIso = new Date().toISOString();
  note.title = updatedTitle;
  note.content = storedContent;
  note.color = updatedColor;
  note.is_pinned = updatedPinned;
  note.images = updatedImages;
  note.updated_at = nowIso;
  note.updated_by_name = getDisplayName();

  return {
    patch: {
      title: updatedTitle,
      content: storedContent,
      color: updatedColor,
      is_pinned: updatedPinned,
      images: updatedImages,
      updated_by: state.user.id,
      updated_by_name: getDisplayName(),
      updated_at: nowIso
    },
    plainContent: rawPlainContent
  };
}

async function flushPendingNoteSaveImmediate() {
  if (!state.saveTimeout) return;
  clearTimeout(state.saveTimeout);
  state.saveTimeout = null;
  const targetId = state.saveTimeoutNoteId || state.activeNoteId;
  state.saveTimeoutNoteId = null;
  const note = state.notes.find((n) => n.id === targetId);
  if (!note || !state.user) return;
  if (isEncryptedPayload(note.content) && !state.unlockedNotesPassphrases.has(note.id)) return;

  state.lastLocalEditAtByNote.set(note.id, Date.now());
  const { patch } = await buildNoteUpdatePatch(note);
  saveOfflineSnapshot();
  const { error } = await supabaseClient.from('notes').update(patch).eq('id', note.id);
  if (error) {
    enqueueOfflineNoteUpdate(note.id, patch);
  }
}

function scheduleNoteSave(partialUpdates = {}, options = {}) {
  const note = state.notes.find((n) => n.id === state.activeNoteId);
  if (!note || !state.user) return;
  if (isEncryptedPayload(note.content) && !state.unlockedNotesPassphrases.has(note.id)) return;

  state.lastLocalEditAtByNote.set(note.id, Date.now());
  broadcastTypingPresence();

  const updatedContent =
    partialUpdates.content !== undefined ? partialUpdates.content : el.noteContentInput.value;

  if (state.unlockedNotesPassphrases.has(note.id)) {
    state.unlockedNotesPlaintext.set(note.id, updatedContent);
  } else {
    note.content = updatedContent;
  }
  if (partialUpdates.title !== undefined) note.title = partialUpdates.title;
  else note.title = el.noteTitleInput.value;

  // Broadcast live keystrokes (~80ms) to other users & other devices immediately
  broadcastLiveNoteSync(note, updatedContent);

  if (!options.skipFloatSync) {
    syncFloatingNoteWindowIfOpen(note);
  }

  el.noteSaveStatus.textContent = navigator.onLine ? 'Syncing...' : 'Cached offline';
  renderNotesList();
  renderSnippetsQuickCopy(updatedContent);

  if (state.saveTimeout) clearTimeout(state.saveTimeout);
  state.saveTimeoutNoteId = note.id;
  state.saveTimeout = setTimeout(async () => {
    state.saveTimeout = null;
    state.saveTimeoutNoteId = null;
    state.lastLocalEditAtByNote.set(note.id, Date.now());
    const { patch } = await buildNoteUpdatePatch(note, partialUpdates);
    saveOfflineSnapshot();

    if (!navigator.onLine) {
      enqueueOfflineNoteUpdate(note.id, patch);
      el.noteSaveStatus.textContent = 'Cached offline';
      return;
    }

    const { error } = await supabaseClient.from('notes').update(patch).eq('id', note.id);
    if (error) {
      enqueueOfflineNoteUpdate(note.id, patch);
      el.noteSaveStatus.textContent = 'Cached offline (will retry)';
    } else {
      el.noteSaveStatus.textContent = 'Synced to Cloud';
      maybeSaveNoteRevisionSnapshot(note);
    }
  }, 260);
}

async function maybeSaveNoteRevisionSnapshot(note) {
  if (!note || !isValidUuid(note.id) || !isValidUuid(note.project_id)) return;
  if (!note.content || !note.content.trim()) return;
  const now = Date.now();
  const lastSaved = state.lastRevisionAtByNote.get(note.id) || 0;
  // Snapshot at most once every 20 seconds per note while actively editing
  if (now - lastSaved < 20000) return;
  state.lastRevisionAtByNote.set(note.id, now);
  try {
    await supabaseClient.from('note_revisions').insert({
      note_id: note.id,
      project_id: note.project_id,
      title: note.title || 'Untitled Note',
      content: note.content,
      saved_by_name: getDisplayName()
    });
  } catch (_e) {
    // Ignore background revision errors
  }
}

async function openNoteVersionHistoryModal() {
  const note = state.notes.find((n) => n.id === state.activeNoteId);
  if (!note || !el.noteHistoryList) return;

  el.noteHistoryList.innerHTML = `
    <div style="text-align:center;padding:20px;color:var(--text-dim);font-size:12px;">
      Loading version history...
    </div>
  `;
  openModal(el.modalNoteHistory);

  const { data: revisions, error } = await supabaseClient
    .from('note_revisions')
    .select('*')
    .eq('note_id', note.id)
    .order('created_at', { ascending: false })
    .limit(12);

  if (error || !revisions || revisions.length === 0) {
    el.noteHistoryList.innerHTML = `
      <div style="text-align:center;padding:24px 12px;color:var(--text-dim);font-size:12px;">
        No previous snapshots saved for this note yet. Snapshots are recorded automatically as you edit or before moving a note to Trash.
      </div>
    `;
    return;
  }

  el.noteHistoryList.innerHTML = '';
  revisions.forEach((rev) => {
    const isEnc = isEncryptedPayload(rev.content);
    const preview = isEnc
      ? '🔒 Encrypted Snapshot (AES-256)'
      : (rev.content || '').trim() || '(Empty content)';
    const item = document.createElement('div');
    item.className = 'history-item-card';
    item.innerHTML = `
      <div class="history-item-top">
        <div>
          <div class="history-item-meta">${escapeHtml(rev.title || 'Untitled Note')} • by ${escapeHtml(rev.saved_by_name || 'Collaborator')}</div>
          <div class="history-item-time">${formatTimeAgo(rev.created_at)} (${new Date(rev.created_at).toLocaleTimeString()})</div>
        </div>
        <button type="button" class="btn-secondary btn-sm" data-restore-rev="${rev.id}">
          <span class="material-symbols-outlined" style="font-size:14px;">restore</span>
          <span>Restore</span>
        </button>
      </div>
      <div class="history-item-preview">${escapeHtml(preview)}</div>
    `;

    item.querySelector('[data-restore-rev]')?.addEventListener('click', async () => {
      note.title = rev.title;
      note.content = rev.content;
      el.noteTitleInput.value = rev.title || '';
      if (!isEncryptedPayload(rev.content)) {
        state.unlockedNotesPlaintext.delete(note.id);
        state.unlockedNotesPassphrases.delete(note.id);
        el.noteContentInput.value = rev.content || '';
      }
      closeModals();
      selectNote(note.id);
      scheduleNoteSave({ title: rev.title, content: rev.content });
      showToast('Restored note to selected snapshot!');
    });

    el.noteHistoryList.appendChild(item);
  });
}

function triggerBrowserFileDownload(filename, contentStr, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([contentStr], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 200);
}

function exportActiveNoteAsMarkdown() {
  const note = state.notes.find((n) => n.id === state.activeNoteId);
  if (!note) return;
  const plain = getEffectiveNotePlaintext(note);
  if (plain === null) {
    showToast('Unlock this encrypted note before exporting to Markdown', false);
    return;
  }
  const safeName = (note.title || 'hoverpad-note')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'hoverpad-note';
  const md = `# ${note.title || 'Untitled Note'}\n\n> Exported from HoverPad Workspace • Last updated ${new Date(note.updated_at).toLocaleString()}\n\n\`\`\`\n${plain}\n\`\`\`\n`;
  triggerBrowserFileDownload(`${safeName}.md`, md, 'text/markdown;charset=utf-8');
  showToast(`Exported "${note.title}" as Markdown (.md)`);
}

function exportWorkspaceBackupAsJson() {
  const currentProject = state.projects.find((p) => p.id === state.activeProjectId);
  const backup = {
    exportedAt: new Date().toISOString(),
    appVersion: state.appVersion,
    workspace: currentProject || { id: state.activeProjectId, name: 'HoverPad Workspace' },
    notes: state.notes.filter((n) => !n.is_trashed)
  };
  const safeProj = (currentProject?.name || 'hoverpad-workspace')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'hoverpad-workspace';
  triggerBrowserFileDownload(
    `${safeProj}-backup.json`,
    JSON.stringify(backup, null, 2),
    'application/json;charset=utf-8'
  );
  showToast('Downloaded full Workspace JSON backup');
}

async function appendClipboardToActiveNote(fromGlobalHotkey = false) {
  const clipText = await readRawClipboard();
  if (!clipText || !clipText.trim()) {
    showToast('Clipboard is empty', false);
    return;
  }
  const note = state.notes.find((n) => n.id === state.activeNoteId);
  if (!note) {
    const firstLine = clipText.trim().split(/\r?\n/)[0].slice(0, 42) || 'Clipboard Snippet';
    await createNewNote(firstLine, clipText.trim());
    showToast('Created new note from clipboard');
    return;
  }
  if (isEncryptedPayload(note.content) && !state.unlockedNotesPassphrases.has(note.id)) {
    showToast('Unlock the active encrypted note before pasting', false);
    return;
  }
  const current = el.noteContentInput.value;
  const next = current ? `${current.trimEnd()}\n${clipText.trim()}` : clipText.trim();
  el.noteContentInput.value = next;
  scheduleNoteSave({ content: next });
  showToast(
    fromGlobalHotkey
      ? `Quick-Captured clipboard to "${note.title}"`
      : 'Appended clipboard text to note'
  );
}

// =====================================================================
// MODALS & WORKSPACE EVENT HANDLERS
// =====================================================================
function openModal(modalEl) {
  el.modalOverlay.classList.remove('hidden');
  el.modalOverlay.querySelectorAll('.modal-card').forEach((m) => m.classList.add('hidden'));
  modalEl?.classList.remove('hidden');
}

function closeModals() {
  el.modalOverlay.classList.add('hidden');
}

function setSettingsTab(tabKey) {
  const LABELS = {
    account: 'Account',
    security: 'Security',
    desktop: 'Desktop',
    shortcuts: 'Shortcuts'
  };
  document.querySelectorAll('[data-settings-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.settingsTab === tabKey);
  });
  document.querySelectorAll('[data-settings-panel]').forEach((panel) => {
    panel.classList.toggle('hidden', panel.dataset.settingsPanel !== tabKey);
  });
  const titleEl = document.getElementById('settings-section-title');
  if (titleEl) titleEl.textContent = LABELS[tabKey] || 'Settings';
}

function syncSettingsThemeButtons() {
  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setTheme === state.theme);
  });
}

function openSettingsModal(initialTab = 'account') {
  if (!state.user) return;
  if (el.toggleSettingAutoupdate) el.toggleSettingAutoupdate.checked = state.autoUpdate;
  if (el.toggleSettingMaskSecrets) el.toggleSettingMaskSecrets.checked = state.maskSecrets;
  if (el.toggleSettingAutoclearClip) el.toggleSettingAutoclearClip.checked = state.autoClearClipboard;
  if (el.toggleSettingCloseTray) el.toggleSettingCloseTray.checked = state.closeToTray;
  if (el.toggleSettingStartup) el.toggleSettingStartup.checked = state.launchAtStartup;

  const displayName = state.profile?.display_name || getDisplayName();
  const avatarEl = document.getElementById('settings-user-avatar');
  const nameEl = document.getElementById('settings-user-name');
  const emailEl = document.getElementById('settings-user-email');
  if (avatarEl) avatarEl.textContent = getInitials(displayName);
  if (nameEl) nameEl.textContent = displayName;
  if (emailEl) emailEl.textContent = state.user?.email || 'Signed in';

  syncSettingsThemeButtons();
  setSettingsTab(typeof initialTab === 'string' ? initialTab : 'account');
  openModal(el.modalSettings);
}

// =====================================================================
// NOTIFICATION CENTER & LIVE GITHUB OVER-THE-AIR AUTO-UPDATER
// =====================================================================
function compareSemverClient(vA, vB) {
  const partsA = String(vA || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const partsB = String(vB || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const a = partsA[i] || 0;
    const b = partsB[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

function updateVersionLabels() {
  if (el.notifCurrentVersion) el.notifCurrentVersion.textContent = `v${state.appVersion}`;
  if (el.navVersionLabel) el.navVersionLabel.textContent = `v${state.appVersion} Live`;
  if (el.settingsVersionSubtitle) el.settingsVersionSubtitle.textContent = `Current version: v${state.appVersion}`;
}

function applyAutoUpdateUI(enabled) {
  state.autoUpdate = Boolean(enabled);
  localStorage.setItem('hoverpad_auto_update', String(state.autoUpdate));
  if (el.toggleNotifAutoupdate) el.toggleNotifAutoupdate.checked = state.autoUpdate;
  if (el.toggleSettingAutoupdate) el.toggleSettingAutoupdate.checked = state.autoUpdate;
  if (el.notifAutoupdateStatus) {
    el.notifAutoupdateStatus.textContent = state.autoUpdate
      ? 'Auto-installs latest GitHub releases'
      : 'Manual mode — notifies you before updating';
  }
}

function loadSavedNotifications() {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTIF_STORAGE_KEY) || '[]');
    if (Array.isArray(raw) && raw.length > 0) {
      state.notifications = raw;
      return;
    }
  } catch (_e) {
    // Fallback to default release notification
  }

  state.notifications = [
    {
      id: `release-${APP_CURRENT_VERSION}`,
      title: `HoverPad v${APP_CURRENT_VERSION} Installed`,
      icon: 'verified',
      time: new Date().toISOString(),
      unread: true,
      body: 'Live Over-the-Air Auto-Updater and Notification Center are active.',
      bullets: [
        'Turn Automatic Updates On or Off anytime from the bell menu or Preferences.',
        'Cleaned up the note editor toolbar with a 3-dot options popover.',
        'Responsive layout adapts smoothly from 320px mobile to 4K monitors.'
      ]
    }
  ];
  saveNotifications();
}

function saveNotifications() {
  try {
    localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(state.notifications.slice(0, 25)));
  } catch (_e) {
    // Ignore
  }
}

function pushNotification({ id, title, body, bullets = [], icon = 'notifications', unread = true }) {
  const notifId = id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const existingIdx = state.notifications.findIndex((n) => n.id === notifId);
  const item = {
    id: notifId,
    title,
    body,
    bullets,
    icon,
    time: new Date().toISOString(),
    unread
  };

  if (existingIdx !== -1) {
    state.notifications[existingIdx] = item;
  } else {
    state.notifications.unshift(item);
  }
  saveNotifications();
  renderNotificationCenter();
}

function renderNotificationCenter() {
  if (!el.notifFeedList) return;
  const unreadCount = state.notifications.filter((n) => n.unread).length;
  const hasPendingUpdate = Boolean(state.pendingUpdateManifest);

  if (el.notifUnreadBadge) {
    const badgeTotal = unreadCount + (hasPendingUpdate ? 1 : 0);
    el.notifUnreadBadge.classList.toggle('hidden', badgeTotal === 0);
    el.notifUnreadBadge.classList.toggle('has-update', hasPendingUpdate);
    el.notifUnreadBadge.textContent = badgeTotal > 9 ? '9+' : String(badgeTotal);
  }

  // Render Active Update Banner if an update is available or downloaded
  if (el.notifUpdateBanner) {
    if (hasPendingUpdate) {
      const m = state.pendingUpdateManifest;
      el.notifUpdateBanner.classList.remove('hidden');
      el.notifUpdateTitle.textContent = state.updateReadyToReload
        ? `v${m.version} Downloaded & Ready!`
        : `Update Available: v${m.version}`;
      if (el.btnNotifApplyLabel) {
        el.btnNotifApplyLabel.textContent = state.updateReadyToReload
          ? 'Reload Now to Finish Update'
          : 'Download & Apply Update Now';
      }
      el.notifUpdateNotes.innerHTML = '';
      (Array.isArray(m.notes) ? m.notes : []).forEach((line) => {
        const li = document.createElement('li');
        li.textContent = line;
        el.notifUpdateNotes.appendChild(li);
      });
    } else {
      el.notifUpdateBanner.classList.add('hidden');
    }
  }

  // Render Notification Feed Cards
  el.notifFeedList.innerHTML = '';
  if (state.notifications.length === 0) {
    el.notifFeedList.innerHTML = `
      <div style="text-align:center;padding:24px 12px;color:var(--text-dim);font-size:11.5px;">
        No notifications yet. Click <strong>Check Updates</strong> above to check GitHub for new releases.
      </div>
    `;
    return;
  }

  state.notifications.forEach((n) => {
    const card = document.createElement('div');
    card.className = `notif-card ${n.unread ? 'unread' : ''}`;
    const bulletsHtml =
      Array.isArray(n.bullets) && n.bullets.length > 0
        ? `<ul class="notif-card-bullets">${n.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
        : '';

    card.innerHTML = `
      <div class="notif-card-top">
        <div class="notif-card-title">
          <span class="material-symbols-outlined" style="font-size:14px;color:var(--accent-text);">${escapeHtml(n.icon || 'notifications')}</span>
          <span>${escapeHtml(n.title)}</span>
        </div>
        <span class="notif-card-time">${formatTimeAgo(n.time)}</span>
      </div>
      <div class="notif-card-body">${escapeHtml(n.body || '')}</div>
      ${bulletsHtml}
    `;

    card.addEventListener('click', () => {
      n.unread = false;
      saveNotifications();
      renderNotificationCenter();
    });

    el.notifFeedList.appendChild(card);
  });
}

function syncTopbarUpdatePill() {
  const m = state.pendingUpdateManifest;
  if (el.btnTopbarUpdatePill) {
    if (!m) {
      el.btnTopbarUpdatePill.classList.add('hidden');
      el.btnTopbarUpdatePill.disabled = false;
    } else {
      el.btnTopbarUpdatePill.classList.remove('hidden');
      el.btnTopbarUpdatePill.title = state.updateReadyToReload
        ? `HoverPad v${m.version} is downloaded — click to restart & update`
        : `HoverPad v${m.version} is available — click to download & restart`;
      if (el.topbarUpdatePillLabel) {
        el.topbarUpdatePillLabel.textContent = 'New Update';
      }
    }
  }

  if (el.settingsUpdateReadyRow) {
    if (!m) {
      el.settingsUpdateReadyRow.classList.add('hidden');
      if (el.btnSettingsApplyUpdate) el.btnSettingsApplyUpdate.disabled = false;
    } else {
      el.settingsUpdateReadyRow.classList.remove('hidden');
      if (el.settingsUpdateReadyTitle) {
        el.settingsUpdateReadyTitle.textContent = state.updateReadyToReload
          ? `v${m.version} Ready to Install`
          : `Update Found: v${m.version}`;
      }
      if (el.settingsUpdateReadyDesc) {
        el.settingsUpdateReadyDesc.textContent =
          m.title || 'Click Update Now to apply and relaunch HoverPad.';
      }
      if (el.btnSettingsApplyLabel) {
        el.btnSettingsApplyLabel.textContent = state.updateReadyToReload
          ? 'Restart & Update'
          : 'Update Now';
      }
    }
  }
}

async function applyPendingUpdateAndReload() {
  if (el.btnTopbarUpdatePill) el.btnTopbarUpdatePill.disabled = true;
  if (el.btnSettingsApplyUpdate) el.btnSettingsApplyUpdate.disabled = true;
  if (el.topbarUpdatePillLabel) {
    el.topbarUpdatePillLabel.textContent = state.updateReadyToReload ? 'Restarting...' : 'Updating...';
  }
  if (el.btnSettingsApplyLabel) {
    el.btnSettingsApplyLabel.textContent = state.updateReadyToReload ? 'Restarting...' : 'Updating...';
  }
  await flushPendingNoteSaveImmediate();
  if (window.hoverpadDesktop) {
    if (!state.updateReadyToReload) {
      if (el.btnNotifApplyUpdate) el.btnNotifApplyUpdate.disabled = true;
      if (el.btnNotifApplyLabel) el.btnNotifApplyLabel.textContent = 'Downloading update...';
      await window.hoverpadDesktop.applyUpdateNow();
      if (el.topbarUpdatePillLabel) el.topbarUpdatePillLabel.textContent = 'Restarting...';
      if (el.btnSettingsApplyLabel) el.btnSettingsApplyLabel.textContent = 'Restarting...';
    }
    state.pendingUpdateManifest = null;
    state.updateReadyToReload = false;
    await window.hoverpadDesktop.reloadUpdatedApp();
  } else {
    window.location.reload();
  }
}

function handleUpdaterStatusPayload(payload) {
  if (!payload) return;
  if (payload.localVersion) {
    state.appVersion = payload.localVersion;
    updateVersionLabels();
  }

  if (payload.status === 'downloading' && payload.remoteManifest) {
    // Download silently in the background; show the "New Update" pill once ready
  } else if (payload.status === 'downloaded' && payload.remoteManifest) {
    const m = payload.remoteManifest;
    state.pendingUpdateManifest = m;
    state.updateReadyToReload = true;
    syncTopbarUpdatePill();
    pushNotification({
      id: `update-ready-${m.version}`,
      title: `Update v${m.version} Downloaded Automatically`,
      icon: 'system_update_alt',
      body: m.title || `HoverPad v${m.version} has been downloaded over-the-air. Click Restart & Update to activate it.`,
      bullets: Array.isArray(m.notes) ? m.notes : [],
      unread: true
    });
  } else if (payload.status === 'available' && payload.remoteManifest) {
    const m = payload.remoteManifest;
    state.pendingUpdateManifest = m;
    state.updateReadyToReload = false;
    syncTopbarUpdatePill();
    pushNotification({
      id: `update-avail-${m.version}`,
      title: `New Update Available: v${m.version}`,
      icon: 'new_releases',
      body: m.title || `A new version of HoverPad (v${m.version}) is available on GitHub.`,
      bullets: Array.isArray(m.notes) ? m.notes : [],
      unread: true
    });
  } else if (payload.status === 'up-to-date' && payload.manual) {
    if (payload.remoteManifest) {
      pushNotification({
        id: `release-${payload.remoteManifest.version}`,
        title: `Up to Date (v${state.appVersion})`,
        icon: 'check_circle',
        body: payload.remoteManifest.title || 'You are running the latest version of HoverPad from GitHub.',
        bullets: Array.isArray(payload.remoteManifest.notes) ? payload.remoteManifest.notes : [],
        unread: false
      });
    }
    showToast(`HoverPad is up to date (v${state.appVersion})`);
  } else if (payload.status === 'error' && payload.manual) {
    showToast(`Update check failed: ${payload.error || 'Offline'}`, false);
  }
  renderNotificationCenter();
}

async function triggerUpdateCheck(manual = true) {
  if (el.btnNotifCheckUpdates) {
    el.btnNotifCheckUpdates.disabled = true;
    el.btnNotifCheckUpdates.querySelector('span:last-child').textContent = 'Checking...';
  }
  try {
    if (window.hoverpadDesktop) {
      await window.hoverpadDesktop.checkForUpdates({ manual });
    } else {
      // Browser / Edge App Mode live GitHub version check
      const res = await fetch(`${GITHUB_VERSION_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const remoteManifest = await res.json();
      const cmp = compareSemverClient(remoteManifest.version, state.appVersion);
      if (cmp > 0) {
        handleUpdaterStatusPayload({
          status: state.autoUpdate ? 'downloaded' : 'available',
          hasUpdate: true,
          localVersion: state.appVersion,
          remoteManifest,
          manual
        });
      } else {
        handleUpdaterStatusPayload({
          status: 'up-to-date',
          hasUpdate: false,
          localVersion: state.appVersion,
          remoteManifest,
          manual
        });
      }
    }
  } catch (err) {
    if (manual) showToast(`Update check error: ${err.message}`, false);
  } finally {
    if (el.btnNotifCheckUpdates) {
      el.btnNotifCheckUpdates.disabled = false;
      el.btnNotifCheckUpdates.querySelector('span:last-child').textContent = 'Check Updates';
    }
  }
}

function initNotificationCenterAndUpdater() {
  loadSavedNotifications();
  applyAutoUpdateUI(state.autoUpdate);
  updateVersionLabels();
  renderNotificationCenter();

  // Toggle Notification Center Bell Dropdown
  el.btnNotifBell?.addEventListener('click', (e) => {
    e.stopPropagation();
    el.notifCenterDropdown?.classList.toggle('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#notif-center-wrap') && !e.target.closest('#notif-center-dropdown')) {
      el.notifCenterDropdown?.classList.add('hidden');
    }
  });

  // Check for Updates button inside Notification Center & Settings
  el.btnNotifCheckUpdates?.addEventListener('click', () => {
    triggerUpdateCheck(true);
  });

  el.btnSettingsCheckUpdates?.addEventListener('click', async () => {
    const btn = el.btnSettingsCheckUpdates;
    const labelSpan = btn.querySelector('span:last-child');
    btn.disabled = true;
    if (labelSpan) labelSpan.textContent = 'Checking...';
    try {
      await triggerUpdateCheck(true);
    } finally {
      btn.disabled = false;
      if (labelSpan) labelSpan.textContent = 'Check Now';
    }
  });

  // Clear / Mark all read button
  el.btnNotifClearAll?.addEventListener('click', () => {
    state.notifications.forEach((n) => {
      n.unread = false;
    });
    saveNotifications();
    renderNotificationCenter();
    showToast('Marked all notifications as read');
  });

  // Auto-Update toggle switch inside Notification Center & Preferences Modal
  async function setAutoUpdatePreference(enabled) {
    applyAutoUpdateUI(enabled);
    if (window.hoverpadDesktop) {
      await window.hoverpadDesktop.toggleAutoUpdate(enabled);
    }
    showToast(
      enabled
        ? 'Automatic Over-the-Air updates enabled'
        : 'Automatic updates turned off (Manual mode)'
    );
    if (enabled && state.pendingUpdateManifest && !state.updateReadyToReload) {
      if (window.hoverpadDesktop) {
        await window.hoverpadDesktop.applyUpdateNow();
      }
    }
  }

  el.toggleNotifAutoupdate?.addEventListener('change', (e) => {
    setAutoUpdatePreference(e.target.checked);
  });

  el.toggleSettingAutoupdate?.addEventListener('change', (e) => {
    setAutoUpdatePreference(e.target.checked);
  });

  // Apply & Reload Update Button (Notification Center & Settings)
  el.btnNotifApplyUpdate?.addEventListener('click', applyPendingUpdateAndReload);
  el.btnSettingsApplyUpdate?.addEventListener('click', applyPendingUpdateAndReload);

  // If running in Browser / Edge App mode, check GitHub for updates 3s after launch and every 5 minutes
  if (!window.hoverpadDesktop) {
    setTimeout(() => {
      triggerUpdateCheck(false);
    }, 3000);
    setInterval(() => {
      triggerUpdateCheck(false);
    }, 5 * 60 * 1000);
  }
}

function initWorkspaceHandlers() {
  window.addEventListener('beforeunload', () => {
    flushPendingNoteSaveImmediate();
  });

  el.btnCreateNote.addEventListener('click', () => createNewNote('New Note', ''));
  el.btnEmptyCreateNote.addEventListener('click', () => createNewNote('New Note', ''));

  el.btnPasteNewNote.addEventListener('click', async () => {
    const clipText = await readRawClipboard();
    if (!clipText || !clipText.trim()) {
      showToast('Clipboard is empty', false);
      return;
    }
    const firstLine = clipText.trim().split(/\r?\n/)[0].slice(0, 42) || 'Clipboard Snippet';
    await createNewNote(firstLine, clipText);
    showToast('Created shared note from clipboard');
  });

  el.btnAppendClipboard.addEventListener('click', () => appendClipboardToActiveNote(false));

  el.notesSearchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderNotesList();
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    const plain = getEffectiveNotePlaintext(note);
    if (plain !== null) {
      renderSnippetsQuickCopy(plain);
    }
  });

  // Category Filter Pills (All, Starred, Encrypted, Trash)
  document.querySelectorAll('[data-note-filter]').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('[data-note-filter]').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      state.noteFilter = pill.dataset.noteFilter || 'all';
      renderNotesList();
      const filtered = getFilteredNotes();
      if (!filtered.some((n) => n.id === state.activeNoteId)) {
        selectNote(filtered[0]?.id || null);
      }
    });
  });

  el.noteTitleInput.addEventListener('input', () => scheduleNoteSave());
  el.noteContentInput.addEventListener('input', () => scheduleNoteSave());

  // 3-Dot Note Options Dropdown Menu Toggle
  el.btnNoteMoreMenu?.addEventListener('click', (e) => {
    e.stopPropagation();
    el.noteMoreDropdown?.classList.toggle('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#note-more-wrap')) {
      el.noteMoreDropdown?.classList.add('hidden');
    }
  });

  el.btnPinNoteItem.addEventListener('click', () => {
    el.noteMoreDropdown?.classList.add('hidden');
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note) return;
    const nextPin = !note.is_pinned;
    el.btnPinNoteItem.classList.toggle('active', nextPin);
    if (el.pinNoteIcon) el.pinNoteIcon.classList.toggle('filled', nextPin);
    if (el.pinNoteText) el.pinNoteText.textContent = nextPin ? 'Unstar from Top' : 'Star to Top';
    scheduleNoteSave({ is_pinned: nextPin });
  });

  // Pin ONLY the current note as a floating Always-On-Top window on screen
  el.btnFloatNoteWindow?.addEventListener('click', () => {
    if (state.activeNoteId) {
      togglePinIndividualNoteToScreen(state.activeNoteId);
    }
  });

  el.btnCopyEntireNote.addEventListener('click', () => {
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note) return;
    const plain = getEffectiveNotePlaintext(note);
    if (plain === null) {
      showToast('Unlock this encrypted note first to copy', false);
      return;
    }
    copyToClipboard(plain || note.title || '', `"${note.title}"`);
  });

  el.btnNoteHistory?.addEventListener('click', () => {
    el.noteMoreDropdown?.classList.add('hidden');
    openNoteVersionHistoryModal();
  });

  el.btnExportNoteMd?.addEventListener('click', () => {
    el.noteMoreDropdown?.classList.add('hidden');
    exportActiveNoteAsMarkdown();
  });

  el.btnExportWorkspaceJson?.addEventListener('click', () => {
    el.noteMoreDropdown?.classList.add('hidden');
    exportWorkspaceBackupAsJson();
  });

  el.btnRestoreNote?.addEventListener('click', async () => {
    el.noteMoreDropdown?.classList.add('hidden');
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note) return;
    note.is_trashed = false;
    note.trashed_at = null;
    if (isValidUuid(note.id)) {
      await supabaseClient
        .from('notes')
        .update({ is_trashed: false, trashed_at: null, updated_at: new Date().toISOString() })
        .eq('id', note.id);
    }
    saveOfflineSnapshot();
    renderNotesList();
    selectNote(note.id);
    showToast(`Restored "${note.title}" from Trash`);
  });

  el.btnDeleteNote.addEventListener('click', async () => {
    el.noteMoreDropdown?.classList.add('hidden');
    if (!state.activeNoteId) return;
    const idToDelete = state.activeNoteId;
    const note = state.notes.find((n) => n.id === idToDelete);
    if (!note) return;

    // If not yet in Trash, soft-delete into Trash and save a revision snapshot first
    if (!note.is_trashed) {
      state.lastRevisionAtByNote.set(note.id, 0);
      await maybeSaveNoteRevisionSnapshot(note);
      const nowIso = new Date().toISOString();
      note.is_trashed = true;
      note.trashed_at = nowIso;
      if (isValidUuid(idToDelete)) {
        const { error } = await supabaseClient
          .from('notes')
          .update({ is_trashed: true, trashed_at: nowIso, updated_at: nowIso })
          .eq('id', idToDelete);
        if (error) {
          showToast(`Could not move to Trash: ${error.message}`, false);
          return;
        }
      }
      if (state.pinnedFloatingNoteIds.has(idToDelete)) {
        window.hoverpadDesktop?.closeNoteWindow(idToDelete);
        state.pinnedFloatingNoteIds.delete(idToDelete);
        updateFloatingNoteUIIndicators();
      }
      saveOfflineSnapshot();
      renderNotesList();
      const remaining = getFilteredNotes();
      selectNote(remaining[0]?.id || null);
      showToast('Moved note to Trash (Restorable from Trash filter)');
      return;
    }

    // If already in Trash, permanently delete
    if (isValidUuid(idToDelete)) {
      const { error } = await supabaseClient.from('notes').delete().eq('id', idToDelete);
      if (error) {
        showToast(`Delete failed: ${error.message}`, false);
        return;
      }
    }
    if (state.pinnedFloatingNoteIds.has(idToDelete)) {
      window.hoverpadDesktop?.closeNoteWindow(idToDelete);
      state.pinnedFloatingNoteIds.delete(idToDelete);
      updateFloatingNoteUIIndicators();
    }
    state.notes = state.notes.filter((n) => n.id !== idToDelete);
    state.unlockedNotesPlaintext.delete(idToDelete);
    state.unlockedNotesPassphrases.delete(idToDelete);
    saveOfflineSnapshot();
    renderNotesList();
    const remaining = getFilteredNotes();
    selectNote(remaining[0]?.id || null);
    showToast('Permanently deleted note');
  });

  // End-to-End Encryption (E2EE) Lock / Unlock Handlers
  el.btnE2eeNote?.addEventListener('click', async () => {
    el.noteMoreDropdown?.classList.add('hidden');
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note) return;

    if (isEncryptedPayload(note.content)) {
      if (state.unlockedNotesPlaintext.has(note.id)) {
        const plain = state.unlockedNotesPlaintext.get(note.id);
        state.unlockedNotesPlaintext.delete(note.id);
        state.unlockedNotesPassphrases.delete(note.id);
        note.content = plain;
        updateE2eeToolbarButton(note);
        scheduleNoteSave({ content: plain });
        showToast('Removed E2EE lock from note');
      } else {
        el.e2eeUnlockPassphrase?.focus();
        showToast('Enter passphrase below to unlock note');
      }
    } else {
      el.e2eeSetPassphrase.value = '';
      openModal(el.modalE2eeLock);
      el.e2eeSetPassphrase.focus();
    }
  });

  el.formE2eeLock?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note) return;
    const passphrase = el.e2eeSetPassphrase.value;
    if (!passphrase || passphrase.length < 4) return;

    const currentPlain = el.noteContentInput.value || '';
    const encrypted = await encryptNoteContent(currentPlain, passphrase);
    state.unlockedNotesPlaintext.set(note.id, currentPlain);
    state.unlockedNotesPassphrases.set(note.id, passphrase);
    note.content = encrypted;

    closeModals();
    updateE2eeToolbarButton(note);
    scheduleNoteSave({ content: currentPlain });
    showToast('Note encrypted with AES-GCM 256-bit E2EE');
  });

  async function tryUnlockActiveNote() {
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note || !isEncryptedPayload(note.content)) return;
    const pass = el.e2eeUnlockPassphrase.value;
    if (!pass) return;
    try {
      const decrypted = await decryptNoteContent(note.content, pass);
      state.unlockedNotesPlaintext.set(note.id, decrypted);
      state.unlockedNotesPassphrases.set(note.id, pass);
      selectNote(note.id);
      syncFloatingNoteWindowIfOpen(note);
      showToast('Decrypted note locally in memory');
    } catch (_err) {
      showToast('Incorrect passphrase — decryption failed', false);
    }
  }

  el.btnE2eeUnlockSubmit?.addEventListener('click', tryUnlockActiveNote);
  el.e2eeUnlockPassphrase?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      tryUnlockActiveNote();
    }
  });

  // Subtabs: Live Editor vs Line-by-Line Quick Copy vs Media
  el.subtabEdit.addEventListener('click', () => setEditorMode('edit'));
  el.subtabSnippets.addEventListener('click', () => setEditorMode('snippets'));
  el.subtabMedia?.addEventListener('click', () => setEditorMode('media'));

  // Unified Note Media Upload (Images + 5-Min Videos)
  el.btnUploadNoteMedia?.addEventListener('click', () => el.noteMediaFileInput?.click());
  el.noteMediaEmpty?.addEventListener('click', () => el.noteMediaFileInput?.click());
  el.noteMediaFileInput?.addEventListener('change', async (e) => {
    await handleWorkspaceMediaFiles(e.target.files);
    el.noteMediaFileInput.value = '';
  });

  // Drag & Drop Images or Videos anywhere onto the active note editor
  let editorDragDepth = 0;
  function hasDraggedFiles(e) {
    const types = e.dataTransfer?.types;
    return types && Array.from(types).includes('Files');
  }

  window.addEventListener('dragover', (e) => {
    if (hasDraggedFiles(e)) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    if (hasDraggedFiles(e)) e.preventDefault();
  });

  if (el.editorActiveContainer) {
    el.editorActiveContainer.addEventListener('dragenter', (e) => {
      if (!state.user || !state.activeNoteId || !hasDraggedFiles(e)) return;
      e.preventDefault();
      editorDragDepth += 1;
      el.editorDropOverlay?.classList.remove('hidden');
      el.noteMediaEmpty?.classList.add('is-dragover');
    });

    el.editorActiveContainer.addEventListener('dragover', (e) => {
      if (!state.user || !state.activeNoteId || !hasDraggedFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });

    el.editorActiveContainer.addEventListener('dragleave', (e) => {
      if (!hasDraggedFiles(e)) return;
      editorDragDepth = Math.max(0, editorDragDepth - 1);
      if (editorDragDepth === 0) {
        el.editorDropOverlay?.classList.add('hidden');
        el.noteMediaEmpty?.classList.remove('is-dragover');
      }
    });

    el.editorActiveContainer.addEventListener('drop', async (e) => {
      editorDragDepth = 0;
      el.editorDropOverlay?.classList.add('hidden');
      el.noteMediaEmpty?.classList.remove('is-dragover');
      if (!state.user || !state.activeNoteId) return;
      const dropped = Array.from(e.dataTransfer?.files || []);
      if (dropped.length === 0) return;
      e.preventDefault();
      e.stopPropagation();

      await handleWorkspaceMediaFiles(dropped);
    });
  }

  window.addEventListener('paste', async (e) => {
    if (!state.user || !state.activeNoteId) return;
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
      await handleWorkspaceImageFiles(files);
    }
  });

  // Copy & Rotate Invite Code shortcuts
  el.inviteCodeStrip.addEventListener('click', () => {
    const code = el.currentProjectCode.textContent;
    if (code && code !== '--------') {
      copyToClipboard(code, 'Workspace Invite Code');
    }
  });

  el.btnModalCopyCode.addEventListener('click', () => {
    const code = el.modalInviteCodeDisplay.textContent;
    if (code && code !== '--------') {
      copyToClipboard(code, 'Workspace Invite Code');
    }
  });

  el.btnModalCopyInviteLink?.addEventListener('click', () => {
    const code = el.modalInviteCodeDisplay.textContent;
    if (code && code !== '--------') {
      const baseUrl = window.location.protocol.startsWith('http')
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://hoverpad.vercel.app/src/index.html';
      const shareUrl = `${baseUrl}?join=${encodeURIComponent(code)}`;
      copyToClipboard(shareUrl, '1-Click Workspace Invite Link');
    }
  });

  el.formSnippetVars?.addEventListener('submit', (e) => {
    e.preventDefault();
    const pending = state.pendingVarSnippet;
    if (!pending) {
      closeModals();
      return;
    }
    const filledCommand = el.snippetVarsPreviewCode?.textContent || pending.lineText;
    closeModals();
    copyToClipboard(filledCommand, `${pending.label} (with variables)`, pending.isSecret);
  });

  el.btnRotateInviteCode?.addEventListener('click', rotateCurrentProjectInviteCode);
  el.btnModalRotateCode?.addEventListener('click', rotateCurrentProjectInviteCode);

  // Settings Modal Handlers
  el.topbarUserAvatar?.addEventListener('click', () => openSettingsModal('account'));
  el.btnOpenSettings?.addEventListener('click', () => openSettingsModal('account'));

  document.querySelectorAll('[data-settings-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setSettingsTab(btn.dataset.settingsTab));
  });

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.setTheme);
      syncSettingsThemeButtons();
    });
  });

  el.toggleSettingMaskSecrets?.addEventListener('change', (e) => {
    state.maskSecrets = e.target.checked;
    localStorage.setItem('hoverpad_mask_secrets', String(state.maskSecrets));
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    const plain = getEffectiveNotePlaintext(note);
    if (plain !== null) renderSnippetsQuickCopy(plain);
    showToast(state.maskSecrets ? 'Secret auto-masking enabled' : 'Secret auto-masking disabled');
  });

  el.toggleSettingAutoclearClip?.addEventListener('change', (e) => {
    state.autoClearClipboard = e.target.checked;
    localStorage.setItem('hoverpad_autoclear_clip', String(state.autoClearClipboard));
    showToast(
      state.autoClearClipboard
        ? '30s clipboard auto-clear enabled for secrets'
        : 'Clipboard auto-clear disabled'
    );
  });

  el.toggleSettingCloseTray?.addEventListener('change', async (e) => {
    state.closeToTray = e.target.checked;
    if (window.hoverpadDesktop) {
      await window.hoverpadDesktop.toggleCloseToTray(state.closeToTray);
    }
    showToast(
      state.closeToTray ? 'Close button will minimize to tray' : 'Close button will quit app'
    );
  });

  el.toggleSettingStartup?.addEventListener('change', async (e) => {
    state.launchAtStartup = e.target.checked;
    if (window.hoverpadDesktop) {
      await window.hoverpadDesktop.toggleStartup(state.launchAtStartup);
    }
    showToast(
      state.launchAtStartup
        ? 'HoverPad will launch at Windows startup'
        : 'Removed from Windows startup'
    );
  });

  el.btnQuitHoverpadCompletely?.addEventListener('click', async () => {
    await flushPendingNoteSaveImmediate();
    if (window.hoverpadDesktop) {
      await window.hoverpadDesktop.quitApp();
    }
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) =>
    btn.addEventListener('click', closeModals)
  );

  el.btnNewProjectModal.addEventListener('click', () => {
    el.newProjectName.value = '';
    el.newProjectDesc.value = '';
    openModal(el.modalNewProject);
    el.newProjectName.focus();
  });

  el.btnOpenInviteModal.addEventListener('click', () => {
    el.inviteEmailInput.value = '';
    openModal(el.modalInviteUser);
    el.inviteEmailInput.focus();
  });

  el.btnJoinProjectModal.addEventListener('click', () => {
    el.joinCodeInput.value = '';
    openModal(el.modalJoinProject);
    el.joinCodeInput.focus();
  });

  // Form: Create Project
  el.formNewProject.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) return;
    const name = el.newProjectName.value.trim();
    const description = el.newProjectDesc.value.trim();
    if (!name) return;

    const { data: created, error } = await supabaseClient
      .from('projects')
      .insert({
        name,
        description,
        owner_id: state.user.id
      })
      .select()
      .single();

    if (error) {
      showToast(error.message, false);
      return;
    }

    await supabaseClient
      .from('project_members')
      .upsert(
        {
          project_id: created.id,
          user_id: state.user.id,
          role: 'owner',
          invited_by: state.user.id
        },
        { onConflict: 'project_id,user_id' }
      );

    closeModals();
    showToast(`Created workspace "${created.name}"`);
    await loadProjects(created.id);
    await createNewNote(
      'Staging Deploy & Endpoints',
      'docker compose -f docker-compose.staging.yml up -d --build\nhttps://staging-api.hoverpad.io/v2/health\nHP_STAGING_KEY=hp_live_98a7f2c4e1b04d3a99c1'
    );
  });

  // Form: Invite User by Email
  el.formInviteEmail.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeProjectId) return;
    const email = el.inviteEmailInput.value.trim();
    if (!email) return;

    const { data, error } = await supabaseClient.rpc('invite_user_by_email', {
      p_project_id: state.activeProjectId,
      p_email: email
    });

    if (error) {
      showToast(error.message, false);
      return;
    }

    el.inviteEmailInput.value = '';
    showToast(`Added ${data?.display_name || email} to workspace`);
    await loadProjectMembers(state.activeProjectId);
  });

  // Form: Join Project by Code (accepts 8-char code or full invite link)
  el.formJoinProject.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = extractInviteCode(el.joinCodeInput.value);
    if (!code) {
      showToast('Please enter a workspace code or invite link', false);
      return;
    }

    const submitBtn = el.formJoinProject.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const { data: joinedProjectId, error } = await supabaseClient.rpc('join_workspace', {
        p_code: code
      });

      if (error) {
        showToast(error.message, false);
        return;
      }

      el.joinCodeInput.value = '';
      closeModals();
      showToast('Joined shared workspace!');
      await loadProjects(joinedProjectId);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Keyboard shortcuts:
  // Ctrl+N (New Note), Ctrl+K or / (Focus search), Ctrl+Shift+P (Pin active note on screen), Alt+1..9 (Instant Copy Line 1..9)
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      createNewNote('New Note', '');
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      el.notesSearchInput.focus();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      if (state.activeNoteId) {
        togglePinIndividualNoteToScreen(state.activeNoteId);
      }
    } else if (e.altKey && /^[1-9]$/.test(e.key)) {
      const idx = parseInt(e.key, 10) - 1;
      const lineText = state.currentVisibleSnippets[idx];
      if (lineText) {
        e.preventDefault();
        const meta = classifySnippetLine(lineText);
        handleSmartSnippetCopy(lineText, `Line 0${idx + 1}`, meta.isSecret);
      }
    } else if (
      e.key === '/' &&
      document.activeElement !== el.notesSearchInput &&
      document.activeElement !== el.noteTitleInput &&
      document.activeElement !== el.noteContentInput &&
      document.activeElement?.tagName !== 'INPUT'
    ) {
      e.preventDefault();
      el.notesSearchInput.focus();
    }
  });
}

function sanitizeHexColor(val, fallback = '#0071e3') {
  const s = String(val || '').trim();
  return /^#[0-9a-f]{3,8}$/i.test(s) ? s : fallback;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// =====================================================================
// INITIALIZE APPLICATION
// =====================================================================
(async function initApp() {
  // Preserve any ?join= or ?invite= code across auth sign-in/sign-up
  const initParams = new URLSearchParams(window.location.search);
  const pendingJoin = (initParams.get('join') || initParams.get('invite') || '').trim().toUpperCase();
  if (pendingJoin) {
    sessionStorage.setItem('hoverpad_pending_join_code', pendingJoin);
  }

  // Surface any OAuth error returned in the web callback URL
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const webOAuthError =
    hashParams.get('error_description') ||
    initParams.get('error_description') ||
    hashParams.get('error') ||
    initParams.get('error');

  initWindowControls();
  initAuthHandlers();
  initWorkspaceHandlers();

  if (webOAuthError && el.authError) {
    el.authError.textContent = webOAuthError;
    el.authError.classList.remove('hidden');
  }

  const { data } = await supabaseClient.auth.getSession();
  if (data?.session) {
    state.accessToken = data.session.access_token || '';
    if (state.accessToken) {
      try {
        supabaseClient.realtime.setAuth(state.accessToken);
      } catch (_e) {}
    }
    enforceProtectedRoute(data.session);
  } else {
    state.accessToken = '';
    enforceProtectedRoute(null);
  }
})();
