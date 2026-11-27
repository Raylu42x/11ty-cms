const { simpleGit } = require('simple-git');
const fs = require('fs');
const { repoPath } = require('./sites');

// GITHUB_TOKEN is sent as a per-command HTTP header (git -c ...), so it is
// never written into a clone's .git/config or shown in remote URLs. Older
// versions put it in the remote URL; commitAndPush resets that URL below.
function authConfig() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return [];
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
  return [`http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`];
}

function gitIn(dir) {
  return simpleGit(dir, {
    config: [
      `user.name=${process.env.GIT_USER_NAME || '11ty CMS'}`,
      `user.email=${process.env.GIT_USER_EMAIL || 'cms@localhost'}`,
      ...authConfig(),
    ],
  });
}

function getGit(siteId) {
  return gitIn(repoPath(siteId));
}

async function cloneOrPull(site) {
  const dir = repoPath(site.id);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    await gitIn(undefined).clone(site.repo, dir, ['--branch', site.branch || 'main']);
    return { action: 'cloned' };
  }

  const git = getGit(site.id);
  await git.pull('origin', site.branch || 'main');
  return { action: 'pulled' };
}

async function getStatus(siteId) {
  const git = getGit(siteId);
  const st = await git.status();
  const log = await git.log({ maxCount: 1 });
  return {
    modified: st.modified,
    created: st.created,
    not_added: st.not_added,
    deleted: st.deleted,
    staged: st.staged,
    lastCommit: log.latest,
  };
}

async function commitAndPush(siteId, branch, message) {
  const git = getGit(siteId);
  const site = require('./sites').getSite(siteId);
  // Plain URL: also scrubs a token left in .git/config by older versions.
  await git.remote(['set-url', 'origin', site.repo]);
  await git.add('.');
  await git.commit(message || `cms: update content ${new Date().toISOString()}`);
  // Pull remote changes (rebase) before pushing to avoid rejection
  await git.pull('origin', branch || 'main', { '--rebase': 'true' });
  await git.push('origin', branch || 'main');
}

async function getFileLog(siteId, repoRelPath, maxCount = 15) {
  const git = getGit(siteId);
  const log = await git.log({ file: repoRelPath, maxCount });
  return log.all.map((c) => ({
    hash: c.hash.slice(0, 7),
    date: c.date,
    message: c.message,
    author: c.author_name,
  }));
}

module.exports = { cloneOrPull, getStatus, commitAndPush, getFileLog };
