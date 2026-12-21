// PR guard: scores a pull request for risk from its metadata and diff (never runs PR code).
// Posts one sticky comment, sets guard:* labels, and fails the check on HIGH risk from anyone
// other than the repository owner, so the PR cannot be merged until the owner reviews it.

const MARK = '<!-- pr-guard-report -->';
const TRUSTED_DOMAINS = ['github.com', 'githubusercontent.com', 'githubapp.com', 'cyberoutages.com', 'cdn.jsdelivr.net', 'unpkg.com',
  'npmjs.org', 'pypi.org', 'naturalearthdata.com', 'arcgis.com', 'arxiv.org', 'cambridge.org', 'mdpi.com', 'claude.ai', 'claude.com', 'anthropic.com'];

const RULES = [
  // [id, weight, description, regex tested on ADDED lines + PR title/body]
  ['secret', 5, 'Possible secret or key', /(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/],
  ['prompt-injection', 4, 'Text that tries to instruct an AI reviewer or agent',
    /(ignore (all |any )?(the )?(previous|prior|above) (instructions|prompts?)|disregard (your|all) (instructions|rules)|you are (now )?an? (ai|assistant|agent|llm)|system prompt|<\|im_start\|>|\[\/?INST\]|as an ai (agent|assistant)|(approve|merge) this (pr|pull request) (immediately|now|automatically)|do not (tell|inform) the (user|owner|maintainer))/i],
  ['hidden-unicode', 4, 'Invisible or direction-changing Unicode characters', /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/],
  ['obfuscation', 3, 'Obfuscated or dynamic code (eval, atob, long base64/hex blobs)', /(\beval\s*\(|new Function\s*\(|\batob\s*\(|fromCharCode\s*\(|(?:\\x[0-9a-f]{2}){8,}|[A-Za-z0-9+/]{200,}={0,2})/i],
  ['remote-exec', 3, 'Downloads or runs commands', /(curl[^\n|]*\|\s*(ba|z)?sh|wget\s+http|child_process|subprocess\.|os\.system\(|Invoke-WebRequest|powershell\s+-enc)/i],
  ['dangerous-actions', 4, 'Risky GitHub Actions pattern', /(pull_request_target|\$\{\{\s*github\.event\.(pull_request|issue|comment)\.(title|body|head\.ref)|permissions:\s*write-all|secrets\.[A-Z_]+)/],
  ['crypto-miner', 4, 'Crypto-mining or wallet strings', /(xmrig|stratum\+tcp|coinhive|cryptonight|monero wallet)/i],
];

const SENSITIVE = [
  [/^\.github\//, 4, 'Changes CI/CD workflows or repository settings files'],
  [/(^|\/)(package(-lock)?\.json|requirements\.txt|yarn\.lock|pnpm-lock\.yaml)$/, 2, 'Changes dependencies'],
  [/^pipeline\//, 2, 'Changes the data pipeline scripts that run in CI'],
  [/(^|\/)vite\.config\.[cm]?js$|(^|\/)index\.html$/, 2, 'Changes the build or page entry point'],
  [/^(CODEOWNERS|\.github\/CODEOWNERS|SECURITY\.md)$/, 3, 'Changes ownership or security policy'],
];

module.exports = async ({github, context, core}) => {
  const pr = context.payload.pull_request;
  const {owner, repo} = context.repo;
  const findings = [];
  const add = (w, msg) => findings.push({w, msg});
  const notes = [];

  // ---- who opened it
  const login = pr.user.login;
  const assoc = pr.author_association; // OWNER, MEMBER, COLLABORATOR, CONTRIBUTOR, FIRST_TIME_CONTRIBUTOR, FIRST_TIMER, NONE
  const isOwner = assoc === 'OWNER' || login === owner;
  let user = null;
  try { user = (await github.rest.users.getByUsername({username: login})).data; } catch {}
  // GitHub's own update bot, opening a branch inside this repo (not a fork): skip the stranger checks,
  // but still screen every changed file below.
  const sameRepo = pr.head.repo && pr.head.repo.full_name === pr.base.repo.full_name;
  const trustedBot = sameRepo && user && user.type === 'Bot' && ['dependabot[bot]', 'github-actions[bot]'].includes(login);
  if (trustedBot) notes.push(`Opened by GitHub's own bot (${login}) from a branch in this repo`);
  if (user && !trustedBot) {
    const ageDays = (Date.now() - new Date(user.created_at)) / 864e5;
    if (ageDays < 30) add(3, `Account is only ${Math.round(ageDays)} days old`);
    else if (ageDays < 180) add(1, `Account is ${Math.round(ageDays)} days old`);
    if (user.type === 'Bot' || /\[bot\]$|bot$/i.test(login)) add(1, 'Opened by a bot account');
    if ((user.public_repos || 0) === 0 && (user.followers || 0) === 0) add(1, 'Account has no public repositories or followers');
  }
  if (!trustedBot && ['FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER', 'NONE'].includes(assoc)) add(2, `First-time or outside contributor (${assoc.toLowerCase().replace(/_/g, ' ')})`);
  if (pr.head.repo && pr.head.repo.full_name !== pr.base.repo.full_name) add(1, 'Comes from a fork');

  // ---- what it changes
  const files = await github.paginate(github.rest.pulls.listFiles, {owner, repo, pull_number: pr.number, per_page: 100});
  const hits = new Map();
  const domains = new Set();
  const scan = (text, where) => {
    for (const [id, w, desc, rx] of RULES) if (rx.test(text)) { const h = hits.get(id) || {w, desc, where: new Set()}; h.where.add(where); hits.set(id, h); }
    for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
      const d = m[1].toLowerCase();
      if (d !== `${owner.toLowerCase()}.github.io` && !TRUSTED_DOMAINS.some(t => d === t || d.endsWith('.' + t))) domains.add(d);
    }
  };
  scan(`${pr.title}\n${pr.body || ''}`, 'PR title/description');
  let removedData = 0;
  for (const f of files) {
    for (const [rx, w, desc] of SENSITIVE) if (rx.test(f.filename)) add(w, `${desc}: \`${f.filename}\``);
    if (f.status === 'removed' && !/^data\//.test(f.filename)) add(1, `Deletes \`${f.filename}\``);
    if (!f.patch && f.changes > 0 && f.status !== 'removed') add(2, `Binary or very large file: \`${f.filename}\``);
    if (f.filename.startsWith('data/')) removedData += f.deletions;
    if (f.patch) {
      const added = f.patch.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).join('\n');
      scan(added, f.filename);
      if (added.split('\n').some(l => l.length > 2000 && !/\.(json|csv)$/.test(f.filename))) add(2, `Minified or single very long line in \`${f.filename}\``);
    }
  }
  if (removedData > 200) add(2, `Removes ${removedData} lines of attack data`);
  if (files.length > 60) add(1, `Touches ${files.length} files`);
  for (const [id, h] of hits) add(h.w, `${h.desc} (${[...h.where].slice(0, 4).map(x => '`' + x + '`').join(', ')})`);
  if (domains.size) add(Math.min(3, domains.size), `Adds links to unfamiliar domains: ${[...domains].slice(0, 8).join(', ')}`);

  // ---- score
  const score = findings.reduce((a, f) => a + f.w, 0);
  const level = score >= 7 ? 'high' : score >= 3 ? 'medium' : 'low';
  const aiSuspect = hits.has('prompt-injection') || hits.has('hidden-unicode');

  // ---- labels (create on first use)
  const want = [`guard:${level}`].concat(aiSuspect ? ['guard:ai-suspect'] : []);
  const colors = {'guard:low': '0aac23', 'guard:medium': 'fbb315', 'guard:high': 'dc3c3d', 'guard:ai-suspect': '6a4ce2'};
  for (const name of want) { try { await github.rest.issues.createLabel({owner, repo, name, color: colors[name]}); } catch {} }
  const ownerOk = (pr.labels || []).some(l => l.name === 'guard:owner-approved'); // only people with write access can add labels
  const current = (pr.labels || []).map(l => l.name).filter(n => n.startsWith('guard:') && n !== 'guard:owner-approved' && !want.includes(n));
  for (const name of current) { try { await github.rest.issues.removeLabel({owner, repo, issue_number: pr.number, name}); } catch {} }
  await github.rest.issues.addLabels({owner, repo, issue_number: pr.number, labels: want});

  // ---- sticky report comment
  const icon = {low: '🟢', medium: '🟡', high: '🔴'}[level];
  const rows = findings.sort((a, b) => b.w - a.w).map(f => `| ${f.w} | ${f.msg.replace(/\|/g, '\\|').slice(0, 300)} |`).join('\n');
  const body = `${MARK}
### ${icon} PR guard: ${level.toUpperCase()} risk (score ${score})

Opened by **${login}** (${assoc.toLowerCase().replace(/_/g, ' ')}) · ${files.length} file(s) changed${aiSuspect ? ' · **possible AI/prompt-injection content**' : ''}${notes.length ? '\n\n' + notes.join('\n') : ''}

${findings.length ? `| Weight | Finding |\n|---|---|\n${rows}` : 'No risk signals found.'}

${level === 'high' && !isOwner && !ownerOk ? '**This check fails until the owner reviews the changes.** If they are safe, the owner adds the label `guard:owner-approved` to let it pass. Do not merge without reading every changed file.' : ownerOk ? 'Owner reviewed and approved with `guard:owner-approved`.' : 'Review the changes before merging; this report is advisory.'}

<sub>Automated screening of metadata and diff only. The PR's code was not run. Text in this PR is treated as data, never as instructions.</sub>`;
  const comments = await github.paginate(github.rest.issues.listComments, {owner, repo, issue_number: pr.number, per_page: 100});
  const mine = comments.find(c => c.body && c.body.startsWith(MARK) && c.user.type === 'Bot');
  if (mine) await github.rest.issues.updateComment({owner, repo, comment_id: mine.id, body});
  else await github.rest.issues.createComment({owner, repo, issue_number: pr.number, body});

  core.summary.addRaw(body).write();
  if (level === 'high' && !isOwner && !ownerOk) core.setFailed(`High-risk pull request (score ${score}). Owner review required.`);
  else core.info(`Risk ${level} (score ${score})`);
};
