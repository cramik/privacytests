const fs = require('node:fs');
const { killProcessAndDescendants, browserProfilePath } = require('./utils');
const { fixTorPreferences, fixFirefoxPreferences } = require('./desktop');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');
const { execSync } = childProcess;

const linuxDefaultBrowserSettings = {
  brave: {
    command: '/usr/bin/brave-browser',
    name: 'Brave Browser',
    nightlyName: 'Brave Browser Nightly',
    privateFlag: 'incognito',
    basedOn: 'chromium'
  },
  chrome: {
    command: '/usr/bin/google-chrome',
    name: 'Google Chrome',
    nightlyName: 'Google Chrome Nightly',
    privateFlag: 'incognito',
    basedOn: 'chromium'
  },
  epiphany: {
    command: '/snap/bin/epiphany',
    name: 'GNOME Web',
    privateFlag: '--incognito-mode',
    basedOn: 'webkit'
  },
  camoufox: {
    command: '/opt/camoufox/camoufox-bin',
    name: 'Camoufox',
    privateFlag: 'private-window',
    basedOn: 'firefox'
  },
  helium: {
    command: '/usr/bin/helium',
    name: 'Helium',
    privateFlag: 'incognito',
    basedOn: 'chromium'
  },
  lolifox: {
    command: '/usr/bin/lolifox',
    name: 'Lolifox',
    privateFlag: 'private-window',
    basedOn: 'firefox'
  },
  'tor-ublock': {
    command: '/opt/tor-browser/Browser/firefox',
    name: 'Tor Browser uBlock',
    privateFlag: 'private-window',
    basedOn: 'firefox'
  },
  firefox: {
    command: '/snap/bin/firefox',
    env: { MOZ_DISABLE_AUTO_SAFE_MODE: '1' },
    name: 'firefox',
    nightlyName: 'Firefox Nightly',
    privateFlag: 'private-window',
    basedOn: 'firefox'
  }
};

const windowsDefaultBrowserSettings = {
  camoufox: {
    command: `${process.env.LOCALAPPDATA}/Camoufox/camoucat.exe`,
    name: 'Camoufox',
    privateFlag: 'private-window',
    basedOn: 'firefox'
  },
  edge: {
    command: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    name: 'Microsoft Edge',
    privateFlag: 'inprivate',
    basedOn: 'chromium'
  },
  firefox: {
    command: `${process.env.LOCALAPPDATA}/Mozilla Firefox/firefox.exe`,
    name: 'Firefox',
    privateFlag: 'private-window',
    basedOn: 'firefox'
  },
  helium: {
    command: `${process.env.LOCALAPPDATA}/Helium/Application/helium.exe`,
    name: 'Helium',
    privateFlag: 'incognito',
    basedOn: 'chromium'
  },
  lolifox: {
    command: `${process.env.LOCALAPPDATA}/Programs/Lolifox/lolifox.exe`,
    name: 'Lolifox',
    privateFlag: 'private-window',
    basedOn: 'firefox'
  },
  'tor-ublock': {
    command: `${os.homedir()}/Desktop/Tor Browser/Browser/firefox.exe`,
    name: 'Tor Browser uBlock',
    privateFlag: 'private-window',
    basedOn: 'firefox'
  },
  brave: {
    command: 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
    name: 'Brave Browser',
    nightlyName: 'Brave Browser Nightly',
    privateFlag: 'incognito',
    basedOn: 'chromium'
  },
  duckduckgo: {
    command: 'C:/Users/arthu_3rura6m/AppData/Local/Microsoft/WindowsApps/DuckDuckGo.exe',
    name: 'DuckDuckGo',
    nightlyName: 'DuckDuckGo Beta',
    privateFlag: 'incognito',
    basedOn: 'chromium'
  }
};

const platform = os.platform();

const standardFlags = {
  chromium: {
    profile: '--user-data-dir=',
    other: [
      '--no-first-run',
      '--no-default-browser-check'
    ]
  },
  firefox: { profile: '--profile' },
  webkit: { profile: '--profile ' }
};

let globalProxyUsageEnabled = false;
let globalProxyPort = null;

// Direct mode runs Tor Browser without tor (see fixTorPreferences).
const torDirectPref = () => globalThis.process.env.PRIVACYTES_TOR_DIRECT !== '0';

// Declares a class that represents a browser on Linux.
class DesktopBrowser {
  constructor ({ browser, path, incognito, tor, nightly, appDir }) {
    this._defaults = platform === 'win32'
      ? windowsDefaultBrowserSettings[browser]
      : linuxDefaultBrowserSettings[browser];
    this._flags = standardFlags[this._defaults.basedOn];
    this._profilePath = browserProfilePath(browser, { nightly });
    fs.mkdirSync(this._profilePath, { recursive: true });
    this._usingProxy = globalProxyUsageEnabled;
    this._pids = new Set();
    this._browser = browser;
    this._incognito = incognito;
    this._tor = tor;
  }

  command () {
    const binary = path.normalize(this._defaults.command);
    const flags = [];
    // Lolifox keeps its own profile in /opt/lolifox/Data and starts a fresh
    // one when a --profile path is passed, which reopens its setup wizard.
    if (this._browser !== 'lolifox') {
      if (this._flags.profile.includes('=')) {
        flags.push(this._flags.profile + this._profilePath);
      } else {
        flags.push(this._flags.profile, this._profilePath);
      }
    }
    for (const flag of this._flags.other ?? []) {
      flags.push(flag);
    }
    // Containers without user namespaces need this; opt in only via env.
    if (process.env.PRIVACYTES_NO_SANDBOX && this._defaults.basedOn === 'chromium') {
      flags.push('--no-sandbox');
    }
    if (this._incognito) {
      flags.push('--' + this._defaults.privacyFlags);
    }
    if (this._tor) {
      flags.push('--' + this._defaults.torFlag);
    }
    if (globalProxyUsageEnabled && this._defaults.basedOn === 'chromium') {
      flags.push(`--proxy-server="http://127.0.0.1:${globalProxyPort}/"`);
    }
    return { binary, flags };
  }

  env () {
    let result = { ...process.env, ...this._defaults.env };
    if (globalProxyUsageEnabled && this._defaults.basedOn === 'firefox') {
      result = {
        ...result,
        ...{
          http_proxy: '127.0.0.1',
          http_port: globalProxyPort
        }
      };
    }
    if (platform === 'win32' && globalProxyUsageEnabled) {
      result.http_proxy = `http://localhost:${globalProxyPort}`;
    }
    return result;
  }

  async launch (clean = true) {
    // macOS uses `open -a`, which only activates a running app. On Linux a
    // second exec of the same profile opens a "Close <browser>" profile-lock
    // dialog, so do nothing when the browser is already running.
    if (!clean && this._launched) {
      return;
    }
    // In direct mode Tor Browser's first launch leaves a restored-connect tab
    // (about:torconnect) in the profile; the second launch crashes on it
    // ("Illegal load attempt of about:torconnect URL from webIsolated").
    // Drop the saved session before every launch.
    if (this._browser.startsWith('tor') && torDirectPref()) {
      try {
        const store = path.join(this._profilePath, 'sessionstore.jsonlz4');
        if (fs.existsSync(store)) {
          fs.unlinkSync(store);
        }
        const backups = path.join(this._profilePath, 'sessionstore-backups');
        if (fs.existsSync(backups)) {
          fs.rmSync(backups, { recursive: true, force: true });
        }
      } catch (e) { /* best effort */ }
    }
    // The macOS class writes these prefs at launch; the Linux class never
    // did, so Tor Browser ran with none of its required settings.
    if (this._browser === 'tor' || this._browser === 'tor-ublock') {
      await fixTorPreferences(path.join(this._profilePath, 'prefs.js'));
    } else if (this._defaults.basedOn === 'firefox') {
      await fixFirefoxPreferences(path.join(this._profilePath, 'prefs.js'));
    }
    const { binary, flags } = this.command();
    const logFile = globalThis.process.env.PRIVACYTES_BROWSER_LOG;
    const child = childProcess.execFile(binary, flags, { env: this.env() });
    if (logFile) {
      child.stdout?.on('data', d => fs.appendFileSync(logFile, `[${this._browser} out] ${d}`));
      child.stderr?.on('data', d => fs.appendFileSync(logFile, `[${this._browser} err] ${d}`));
      child.on('error', e => fs.appendFileSync(logFile, `[${this._browser}] error ${e.message}\n`));
      child.on('exit', (code, signal) => fs.appendFileSync(logFile, `[${this._browser}] exit code=${code} signal=${signal}\n`));
    }
    this._pids.add(child.pid);
    this._launched = true;
  }

  async version () {
    const { binary } = this.command();
    let versionString = childProcess.execFileSync(binary, ['--version']).toString()
      .replace(/^[^\d]+/, '').trim();
    if (this._browser === 'brave') {
      versionString = versionString.replace(/^\d+\./, '');
    }
    return versionString;
  }

  async openUrl (url) {
    if (this._usingProxy !== globalProxyUsageEnabled) {
      await this.restart();
      this._usingProxy = globalProxyUsageEnabled;
    }
    // A second launch with the same profile does not hand a URL to the running
    // instance on Linux: Firefox cannot, and Chromium says "Opening in existing
    // browser session" without opening the page. Drive the address bar instead.
    if (platform === 'linux') {
      try {
        const windowNames = [
          this._defaults.name,
          this._browser.startsWith('tor') ? 'Tor Browser' : null,
          this._defaults.basedOn === 'firefox' ? 'Firefox' : 'Chromium'
        ].filter(Boolean).join('|');
        let windowId = '';
        // Branded Firefox builds (Tor, Lolifox) map their window later.
        const attempts = this._browser.startsWith('tor')
          ? 120
          : (this._defaults.basedOn === 'firefox' ? 45 : 10);
        for (let attempt = 0; attempt < attempts && !windowId; attempt++) {
          windowId = execSync(`xdotool search --onlyvisible --name "(${windowNames})" | head -1`)
            .toString().trim();
          if (!windowId) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
        if (!windowId) {
          throw new Error('no Firefox window found');
        }
        const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
        // Direct mode runs Tor Browser without tor (see fixTorPreferences):
        // there is no circuit and no Connect page to wait for.
        const direct = torDirectPref();
        // Tor Browser starts tor on its first launch. A URL typed before the
        // circuit is up is lost, so wait once for the connection.
        if (this._browser.startsWith('tor') && !direct && !this._torReady) {
          await new Promise(resolve => setTimeout(resolve, 70000));
          this._torReady = true;
        }
        // Direct mode still starts branded Tor Browser windows late: the first
        // window is blank and gets replaced. Wait for a titled window.
        if (this._browser.startsWith('tor') && direct) {
          for (let attempt = 0; attempt < 45; attempt++) {
            const title = execSync(`xdotool getwindowname ${windowId}`).toString().trim();
            if (title && title !== 'Tor Browser') {
              break;
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
        // Tor Browser shows its own Connect page first; typing a URL there is
        // lost. Wait until the page goes away.
        if (this._browser === 'tor-ublock' && !direct) {
          for (let attempt = 0; attempt < 60; attempt++) {
            const title = execSync(`xdotool getwindowname ${windowId}`).toString();
            if (!title.includes('Connect to Tor')) {
              break;
            }
            await wait(2000);
          }
        }
        execSync(`xdotool windowfocus --sync ${windowId}`);
        await wait(500);
        execSync(`xdotool key --window ${windowId} --clearmodifiers ctrl+l`);
        await wait(300);
        execSync(`xdotool type --window ${windowId} --delay 30 -- ${JSON.stringify(url)}`);
        await wait(300);
        execSync(`xdotool key --window ${windowId} Return`);
        await wait(1000);
        return;
      } catch (e) {
        // A fallback launch with the same profile opens a profile-lock dialog
        // in branded Firefox builds, which then blocks every later page.
        if (platform === 'linux') {
          throw e;
        }
        console.warn('openUrl: xdotool failed, falling back to execFile', e.message);
      }
    }
    const { binary, flags } = this.command();
    const extendedFlags = [...flags, url];
    const process = childProcess.execFile(binary, extendedFlags, { env: this.env() });
    this._pids.add(process.pid);
  }

  async kill () {
    for (const pid of this._pids) {
      killProcessAndDescendants(pid);
    }
    this._pids.clear();
    this._launched = false;
  }

  async restart () {
    await this.kill();
    await this.launch();
  }

  static async countActiveVpns () {
    // VPN detection is macOS-only; Windows/Linux runs proceed unchecked.
    return 0;
  }

  static async captureScreenshot (outputPath) {
    // Best-effort: failure screenshots are diagnostic only.
    try {
      if (platform === 'win32') {
        execSync(`powershell.exe -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; ` +
          `$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; ` +
          `$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; ` +
          `$g=[System.Drawing.Graphics]::FromImage($bmp); ` +
          `$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); ` +
          `$bmp.Save('${outputPath.replaceAll('\\', '/')}')"`);
      }
      console.log(`screenshot: wrote ${outputPath}`);
    } catch (e) {
      console.log('screenshot failed', e.message);
    }
  }

  static async setGlobalProxyUsageEnabled (enabled, port = null) {
    if (platform === 'win32') {
      if (enabled) {
        // execSync(`netsh winhttp set proxy localhost:${port}`);
      } else {
        // execSync(`netsh winhttp reset proxy`);
      }
    } else {
      globalProxyUsageEnabled = enabled;
      globalProxyPort = port;
    }
  }
}

module.exports = { DesktopBrowser };
