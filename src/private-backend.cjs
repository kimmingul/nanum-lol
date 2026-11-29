const axios = require('axios');
const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { homedir } = require('node:os');
const { dirname, join } = require('node:path');
const { t, locale } = require('./locale.cjs');

const port = 18787;
const local = axios.create({ baseURL: `http://127.0.0.1:${port}`, proxy: false, timeout: 35_000, maxRedirects: 0 });
const teamRoles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
const shortRoles = { top: 'TOP', jungle: 'JUNGLE', mid: 'MIDDLE', adc: 'BOTTOM', support: 'UTILITY' };
const roleNames = { TOP: ['탑', 'Top'], JUNGLE: ['정글', 'Jungle'], MIDDLE: ['미드', 'Mid'], BOTTOM: ['원딜', 'Bot'], UTILITY: ['서포터', 'Support'] };
const metaCache = new Map();
let host, token, child, ready, retryAt = 0;

function configureBackend(path) {
  try {
    const { sshHost } = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof sshHost !== 'string' || !/^nanum-lol-tunnel@[a-z0-9][a-z0-9.-]*$/i.test(sshHost)) {
      throw new Error('Invalid sshHost');
    }
    const credential = readFileSync(join(dirname(path), 'backend-token'), 'utf8').trim();
    if (!/^[a-f0-9]{64}$/.test(credential)) throw new Error('Invalid backend credential');
    token = credential;
    host = sshHost;
    void request('/health').then(data => {
      if (data.status === 'ok') console.info('Connected to Oracle backend through SSH');
    }).catch(() => console.warn('Oracle backend is not reachable through SSH'));
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Invalid local backend configuration');
  }
}

function tunnel() {
  if (!host || Date.now() < retryAt) throw new Error('Private backend unavailable');
  if (ready) return ready;
  const ssh = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe');
  const proc = spawn(ssh, ['-F', 'none', '-v', '-N', '-i', join(homedir(), '.ssh', 'nanum-lol-tunnel'),
    '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ExitOnForwardFailure=yes',
    '-o', 'ConnectTimeout=6', '-o', 'ServerAliveInterval=20', '-o', 'ServerAliveCountMax=2',
    '-L', `127.0.0.1:${port}:127.0.0.1:8787`, host], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  child = proc;
  ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => proc.kill(), 8000);
    let log = '';
    const cleanup = () => {
      clearTimeout(timer);
      if (child === proc) {
        child = undefined;
        ready = undefined;
        retryAt = Date.now() + 5000;
      }
      reject(new Error('SSH tunnel unavailable'));
    };
    proc.once('error', cleanup);
    proc.once('close', cleanup);
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', chunk => {
      log = (log + chunk).slice(-4096);
      if (log.includes(`Local forwarding listening on 127.0.0.1 port ${port}.`) && log.includes('new port-listener')) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  return ready;
}

async function request(path, params, signal) {
  await tunnel();
  signal?.throwIfAborted();
  const { data } = await local.get(path, { params, signal, headers: { Authorization: `Bearer ${token}` },
    timeout: path === '/v1/profile' ? 35_000 : 3500 });
  return data;
}

async function readMeta(role, champion, patch, signal) {
  if (!role) return undefined;
  const cacheKey = `${role}/${champion ?? ''}/${patch ?? ''}`;
  const cached = metaCache.get(cacheKey);
  if (cached?.expires > Date.now()) return cached.data;
  try {
    const data = await request('/v1/meta', { role, champion, patch }, signal);
    metaCache.set(cacheKey, { data, expires: Date.now() + 60_000 });
    return data;
  } catch (error) {
    if (signal?.aborted) throw error;
    return undefined;
  }
}

async function readPlayerProfile(id, champion) {
  try {
    return await request('/v1/profile', { id, champion: champion?.key > 0 ? champion.key : undefined, name: champion?.name, lang: locale() });
  } catch {
    return t('Oracle 전적 서버에 연결하지 못했습니다', 'Could not connect to the Oracle profile server');
  }
}

function closeBackend() {
  child?.kill();
}

function metaSource(scope) {
  const source = t('Riot 경기 표본 · KR 솔로 랭크', 'Riot match sample · KR Ranked Solo');
  const patch = scope?.patch ? t(` · 패치 ${scope.patch}`, ` · Patch ${scope.patch}`) : '';
  const role = Object.hasOwn(roleNames, scope?.role) ? roleNames[scope.role] : undefined;
  return `${source}${patch}${role ? ` · ${t(...role)}` : ''}`;
}

const percent = rate => Number.isFinite(rate) ? `${(100 * rate).toFixed(1)}%` : t('표본 부족', 'Insufficient sample');
module.exports = { configureBackend, closeBackend, readMeta, readPlayerProfile, teamRoles, shortRoles, metaSource, percent };
