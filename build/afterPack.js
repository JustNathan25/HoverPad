const path = require('path');
const fs = require('fs');
const { rcedit } = require('rcedit');

/**
 * Stamps HoverPad's floating-notepad icon & Windows PE metadata directly into HoverPad.exe
 * so Taskbar, Desktop shortcut, Start Menu, File Explorer, and OAuth prompts all show "HoverPad"
 * instead of the default Electron atom icon — without requiring winCodeSign symlinks.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.resolve(context.packager.projectDir, 'assets', 'icon.ico');
  const version = context.packager.appInfo.version || '2.8.3';

  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) {
    console.warn('[afterPack] Skipped rcedit: missing exe or icon', { exePath, iconPath });
    return;
  }

  console.log(`[afterPack] Stamping HoverPad icon & metadata into ${exePath}`);
  await rcedit(exePath, {
    icon: iconPath,
    'file-version': version,
    'product-version': version,
    'version-string': {
      ProductName: 'HoverPad',
      FileDescription: 'HoverPad',
      CompanyName: 'HoverPad',
      InternalName: 'HoverPad',
      OriginalFilename: 'HoverPad.exe',
      LegalCopyright: 'Copyright © 2026 HoverPad'
    }
  });
};
