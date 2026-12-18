// ScienceOS frontend SPA (Phase 1 MVP). Vanilla JS, hash-routed, offline-tolerant.
'use strict';

const API = '/api';
const view = document.getElementById('view');
const connStatus = document.getElementById('conn-status');

// ---------- utilities ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

async function api(method, path, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(API + path, opts);
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    throw new Error((json && json.error) || text || res.statusText);
  }
  return json;
}

function toast(msg, isErr = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.toggle('err', isErr);
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 3200);
}

function fmtDur(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function fmtMin(sec) {
  return `${Math.floor(sec / 60)} 分 ${Math.floor(sec % 60)} 秒`;
}

const STATUS_ZH = {
  NOT_STARTED: '未开始', IN_PROGRESS: '专注中', PAUSED: '已暂停',
  INTERRUPTED: '已中断', COMPLETED: '已完成', ABANDONED: '已放弃',
};
const STATUS_BADGE = {
  NOT_STARTED: 'gray', IN_PROGRESS: '', PAUSED: 'amber',
  INTERRUPTED: 'red', COMPLETED: 'green', ABANDONED: 'gray',
};
const LEVEL_ZH = {
  BASIC: '基础', HIGH_SCHOOL: '高中衔接', UNDERGRAD: '本科',
  ADVANCED_UNDERGRAD: '本科高阶', MASTER: '硕士', PHD: '博士', FRONTIER: '前沿研究',
};
const TASK_TYPE_ZH = {
  READING: '阅读', CONCEPT_LEARNING: '概念学习', PROBLEM_SOLVING: '解题',
  MATHEMATICAL_PROOF: '数学证明', PHYSICAL_DERIVATION: '物理推导',
  CHEMICAL_MECHANISM: '化学机理', EXAMINATION: '考试', RESEARCH: '科研',
  REVIEW: '复习', SUMMARY: '总结',
};
const SUBJECT_ZH = { MATH: '数学', PHYSICS: '物理', CHEMISTRY: '化学' };

const REL_ZH = {
  PREREQUISITE_OF: '先修', PART_OF: '属于', DERIVED_FROM: '派生自',
  RELATED_TO: '相关', APPLIED_IN: '应用于', USES_METHOD: '使用方法',
  PROVES: '证明', CONTRASTS_WITH: '对照', EXPANDS_TO: '拓展为',
  EXPERIMENTALLY_VERIFIED_BY: '实验验证', RESEARCHED_IN: '研究于',
  EXPLAINED_BY: '解释', TAUGHT_IN: '讲授于', REFERENCED_BY: '被引用',
};
const REL_COLOR = {
  PREREQUISITE_OF: '#d29922', PART_OF: '#8b949e', RELATED_TO: '#4f8cff',
  APPLIED_IN: '#3fb950', USES_METHOD: '#3fb950', DERIVED_FROM: '#a371f7',
  EXPANDS_TO: '#a371f7', default: '#8b949e',
};
const CONF_BADGE = { HIGH: 'green', MEDIUM: 'amber', LOW: 'gray' };
const ACCESS_ZH = { OPEN: '开放下载', FREE_ONLINE: '免费在线', PAID: '付费', BIBLIO_ONLY: '仅书目' };

function badge(status) {
  const cls = STATUS_BADGE[status] || 'gray';
  return `<span class="badge ${cls}">${esc(STATUS_ZH[status] || status)}</span>`;
}

// ---------- theme ----------
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('scienceos-theme', theme);
}
function initTheme() {
  const saved = localStorage.getItem('scienceos-theme');
  if (saved === 'light' || saved === 'dark') applyTheme(saved);
}

// ---------- LaTeX rendering (KaTeX with graceful fallback) ----------
function renderMath(root) {
  const nodes = root.querySelectorAll('[data-latex]');
  nodes.forEach((n) => {
    const tex = n.getAttribute('data-latex') || '';
    if (window.katex) {
      try {
        n.innerHTML = window.katex.renderToString(tex, { throwOnError: false, displayMode: n.hasAttribute('data-display') });
        return;
      } catch { /* fall through */ }
    }
    n.textContent = tex;
  });
}

// ---------- router ----------
let ticking = null;
function stopTicking() {
  if (ticking) { clearInterval(ticking); ticking = null; }
}

function parseHash() {
  const h = location.hash || '#/dashboard';
  return h.replace(/^#/, '').split('/').filter(Boolean); // e.g. ['courses','id']
}

async function render() {
  stopTicking();
  const parts = parseHash();
  const name = parts[0] || 'dashboard';
  setActiveNav(name);
  try {
    if (name === 'dashboard') return await renderDashboard();
    if (name === 'courses') {
      if (parts[1]) return await renderCourseDetail(parts[1]);
      return await renderCourses();
    }
    if (name === 'knowledge') return await renderKnowledge(parts[1]);
    if (name === 'graph') {
      if (parts[1] === 'node' && parts[2] && parts[3]) return await renderGraphNode(parts[2], parts[3]);
      if (parts[1] === 'path' && parts[2]) return await renderLearningPath(parts[2]);
      return await renderGraph();
    }
    if (name === 'bilibili') {
      if (parts[1]) return await renderBilibiliCourse(parts[1]);
      return await renderBilibili();
    }
    if (name === 'analyze') return await renderAnalyzeJob(parts[1]);
    if (name === 'tutor') return await renderTutor();
    if (name === 'plan') return await renderPlan();
    if (name === 'cards') return await renderCards();
    if (name === 'notes') {
      if (parts[1]) return await renderNote(parts[1]);
      return await renderNotes();
    }
    if (name === 'companion') return await renderCompanion();
    if (name === 'research') {
      if (parts[1]) return await renderResearchProject(parts[1]);
      return await renderResearch();
    }
    if (name === 'focus') return await renderFocus();
    if (name === 'settings') return await renderSettings();
    return renderNotFound();
  } catch (err) {
    view.innerHTML = `<div class="empty">加载失败：${esc(err.message)}</div>`;
  }
}

function setActiveNav(name) {
  document.querySelectorAll('.nav a').forEach((a) => {
    a.classList.toggle('active', a.getAttribute('data-route') === name);
  });
}

// ---------- views ----------
async function renderDashboard() {
  const d = await api('GET', '/dashboard');
  const stats = [
    ['今日专注', fmtDur(d.today.focused_seconds)],
    ['今日完成', `${d.today.completed_tasks} 项`],
    ['今日 XP', `${d.today.xp_earned}`],
    ['连续学习', `${d.streak_days} 天`],
    ['累计专注', fmtDur(d.total_focused_seconds)],
    ['累计完成', `${d.total_completed_tasks} 项`],
    ['课程数', `${d.course_count}`],
    ['知识点数', `${d.knowledge_point_count}`],
  ];

  const active = d.active_task
    ? `<div class="card">
        <h3>当前专注任务</h3>
        ${activeCard(d.active_task)}
        <div class="actions" style="margin-top:12px">
          <a class="btn primary" href="#/focus">进入专注页</a>
        </div>
      </div>`
    : `<div class="card"><h3>当前专注任务</h3><div class="muted">暂无进行中的任务。</div><div class="actions" style="margin-top:12px"><a class="btn primary" href="#/focus">开始专注</a></div></div>`;

  const currentCourse = d.current_course
    ? `<div class="card"><h3>当前课程</h3><div style="font-weight:600">${esc(d.current_course.title)}</div><div class="muted">${esc(LEVEL_ZH[d.current_course.academic_level] || '—')}</div></div>`
    : '';

  const progress = d.course_progress.length
    ? `<div class="card"><h3>课程进度</h3><table>
        <thead><tr><th>课程</th><th>章节</th><th>知识点</th></tr></thead>
        <tbody>${d.course_progress.map((c) => `<tr class="row-link" data-nav="courses/${c.course_id}">
          <td>${esc(c.title)}</td><td>${c.chapters}</td><td>${c.knowledge_points}</td></tr>`).join('')}
        </tbody></table></div>`
    : '';

  const events = d.recent_events.length
    ? `<div class="card"><h3>最近学习记录</h3><table>
        <thead><tr><th>时间</th><th>类型</th><th>时长</th><th>XP</th></tr></thead>
        <tbody>${d.recent_events.slice(0, 10).map((e) => `<tr>
          <td class="muted">${esc(new Date(e.created_at).toLocaleString())}</td>
          <td>${esc(e.event_type)}</td>
          <td>${e.duration_seconds != null ? fmtDur(e.duration_seconds) : '—'}</td>
          <td>+${e.xp}</td></tr>`).join('')}
        </tbody></table></div>`
    : '';

  view.innerHTML = `
    <h1>仪表盘</h1>
    <p class="section-sub">个人科学学习概览</p>
    <div class="grid stats">${stats.map(([k, v]) => `<div class="card stat"><div class="v">${esc(v)}</div><div class="k">${esc(k)}</div></div>`).join('')}</div>
    <div class="grid cols" style="margin-top:16px">${active}${currentCourse}</div>
    <div style="margin-top:16px" class="grid cols">${progress}${events}</div>`;
}

function activeCard(t) {
  const remain = t.status === 'IN_PROGRESS' ? fmtDur(t.remaining_seconds) : fmtDur(t.remaining_seconds);
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div>
        <div style="font-weight:600;font-size:16px">${esc(t.title)}</div>
        <div class="muted">${esc(TASK_TYPE_ZH[t.task_type] || t.task_type)} · 计划 ${fmtDur(t.planned_duration_seconds)}</div>
      </div>
      <div style="text-align:right">
        ${badge(t.status)}
        <div class="timer small" style="padding:0">${remain}</div>
        <div class="muted">剩余时间</div>
      </div>
    </div>`;
}

async function renderCourses() {
  const [curriculum, userCourses, subjects] = await Promise.all([
    api('GET', '/curriculum'),
    api('GET', '/courses?kind=USER'),
    api('GET', '/subjects'),
  ]);
  const levelOptions = Object.entries(LEVEL_ZH).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');

  const treeHtml = curriculum.length
    ? curriculum
        .map(
          (node) => `
        <h2>${esc(node.subject.name)} <span class="muted">(${esc(node.subject.code)})</span></h2>
        ${node.categories
          .map(
            (cat) => `
          <div style="margin:12px 0">
            <b>${esc(cat.category)}</b> <span class="badge gray">${esc(LEVEL_ZH[cat.academic_level] || '—')}</span>
            <div class="pill-list" style="margin-top:6px">
              ${cat.courses.map((c) => `<a class="badge" href="#/courses/${c.id}">${esc(c.title)}</a>`).join('')}
            </div>
          </div>`
          )
          .join('')}`
        )
        .join('')
    : '<div class="muted">课程树为空。</div>';

  const userHtml = userCourses.length
    ? `<table>
        <thead><tr><th>课程</th><th>层级</th><th>审核</th></tr></thead>
        <tbody>${userCourses
          .map(
            (c) => `<tr class="row-link" data-nav="courses/${c.id}">
          <td>${esc(c.title)}</td><td>${esc(LEVEL_ZH[c.academic_level] || '—')}</td><td>${esc(c.review_status)}</td></tr>`
          )
          .join('')}
        </tbody></table>`
    : '<div class="muted">还没有自建课程。</div>';

  view.innerHTML = `
    <h1>课程体系</h1>
    <p class="section-sub">数学 · 物理 · 化学 —— 基础至博士 / 前沿层级</p>

    <div class="card" style="margin-bottom:16px">
      <form data-form="search" class="form-row" style="align-items:flex-end">
        <div style="flex:2"><label>知识搜索（课程 / 知识点）</label>
          <input name="q" placeholder="例如：量子力学、牛顿第二定律、偏微分方程" /></div>
        <button class="btn primary" type="submit" style="flex:0 0 auto">搜索</button>
      </form>
      <div id="search-results" style="margin-top:12px"></div>
    </div>

    <div class="card">${treeHtml}</div>

    <h2>我的课程</h2>
    <div class="card">${userHtml}</div>

    <div class="card" style="margin-top:16px">
      <h3>新建课程</h3>
      <form data-form="create-course">
        <label>课程名称</label>
        <input name="title" placeholder="例如：大学物理 · 力学" required />
        <div class="form-row">
          <div><label>学科</label>
            <select name="subject">
              <option value="">（未指定）</option>
              ${subjects.map((s) => `<option value="${esc(s.code)}">${esc(s.name)}</option>`).join('')}
            </select></div>
          <div><label>学术层级</label>
            <select name="academic_level"><option value="">（未指定）</option>${levelOptions}</select></div>
          <div><label>难度 1-5</label><input name="difficulty" type="number" min="1" max="5" /></div>
        </div>
        <label>描述</label>
        <input name="description" placeholder="可选" />
        <div class="actions" style="margin-top:12px"><button class="btn primary" type="submit">创建课程</button></div>
      </form>
    </div>`;
}

async function renderSearchResults(q) {
  const box = document.getElementById('search-results');
  if (!box) return;
  if (!q) { box.innerHTML = ''; return; }
  try {
    const r = await api('GET', `/search?q=${encodeURIComponent(q)}`);
    const courses = r.courses || [];
    const kps = r.knowledge_points || [];
    if (!courses.length && !kps.length) {
      box.innerHTML = `<div class="muted">未找到与「${esc(q)}」相关的内容。</div>`;
      return;
    }
    box.innerHTML = `
      ${courses.length ? `<div style="margin:6px 0"><b>课程（${courses.length}）</b>
        <div class="pill-list">${courses.map((c) => `<a class="badge" href="#/courses/${c.id}">${esc(c.title)}</a>`).join('')}</div></div>` : ''}
      ${kps.length ? `<div style="margin:6px 0"><b>知识点（${kps.length}）</b>
        <div class="pill-list">${kps.map((k) => `<a class="badge green" href="#/knowledge/${k.id}">${esc(k.name)}</a>`).join('')}</div></div>` : ''}`;
    renderMath(box);
  } catch (err) {
    box.innerHTML = `<div class="muted">搜索失败：${esc(err.message)}</div>`;
  }
}

async function renderCourseDetail(id) {
  const c = await api('GET', `/courses/${id}`);
  const subjects = await api('GET', '/subjects');

  const chapterOptions = c.chapters.map((ch) => `<option value="${ch.id}">${esc(ch.title)}</option>`).join('');

  const prereq = (c.prerequisites && c.prerequisites.length)
    ? c.prerequisites.map((p) => `<a class="badge" href="#/courses/${p.id}">${esc(p.title)}${p.subject_code ? ` · ${esc(p.subject_code)}` : ''}</a>`).join('')
    : '<span class="muted">无（或未登记）</span>';

  view.innerHTML = `
    <a class="btn sm" href="#/courses" style="margin-bottom:12px">← 返回课程列表</a>
    <h1>${esc(c.title)} ${c.kind === 'CURRICULUM' ? '<span class="badge">课程树</span>' : ''}</h1>
    <p class="section-sub">${esc(c.description || '')} · ${esc(LEVEL_ZH[c.academic_level] || '未分层级')} ${c.subject ? `· ${esc(c.subject.name)}` : ''}${c.category ? ` · ${esc(c.category)}` : ''}</p>

    <div class="card">
      <h3>课程信息</h3>
      <div class="grid stats" style="margin-bottom:8px">
        <div class="stat"><div class="v">${c.difficulty != null ? c.difficulty + '/5' : '—'}</div><div class="k">难度</div></div>
        <div class="stat"><div class="v">${c.estimated_hours != null ? c.estimated_hours : '—'}</div><div class="k">预计学时</div></div>
        <div class="stat"><div class="v">${c.content_coverage != null ? Math.round(c.content_coverage * 100) + '%' : '0%'}</div><div class="k">内容覆盖率</div></div>
        <div class="stat"><div class="v">${esc(c.review_status)}</div><div class="k">审核状态</div></div>
      </div>
      <div class="kv"><b>课程目标</b><div>${esc(c.objectives || '（待整理）')}</div></div>
      <div class="kv"><b>先修课程</b><div class="pill-list" style="margin-top:4px">${prereq}</div></div>
    </div>

    <div class="card" style="margin-top:14px">
      <h3>关联教材（${(c.textbooks || []).length}）</h3>
      ${(c.textbooks || []).length ? (c.textbooks.map((t) => `
        <div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:6px 0">
          <b>${esc(t.title)}</b>
          <span class="badge ${t.access_type === 'OPEN' ? 'green' : 'gray'}">${esc(ACCESS_ZH[t.access_type] || t.access_type)}</span>
          <span class="muted">${esc(t.author || '')}${t.license ? ' · ' + esc(t.license) : ''}</span>
          ${t.official_url ? `<a class="btn sm" href="${esc(t.official_url)}" target="_blank" rel="noopener">官方下载/在线阅读</a>` : ''}
        </div>`).join('')) : '<div class="muted">暂无关联教材（仅收录合法开放资源）。</div>'}
    </div>

    <div class="card" style="margin-top:14px">
      <h3>编辑课程信息</h3>
      <form data-form="edit-course" data-course="${id}">
        <div class="form-row">
          <div><label>难度 1-5</label><input name="difficulty" type="number" min="1" max="5" value="${c.difficulty ?? ''}" /></div>
          <div><label>预计学时</label><input name="estimated_hours" type="number" min="0" value="${c.estimated_hours ?? ''}" /></div>
        </div>
        <label>课程目标</label>
        <textarea name="objectives" rows="2" placeholder="课程目标">${esc(c.objectives || '')}</textarea>
        <div class="actions" style="margin-top:10px"><button class="btn primary" type="submit">保存</button></div>
      </form>
    </div>

    <div class="grid cols" style="margin-top:16px">
      <div class="card">
        <h3>章节（${c.chapters.length}）</h3>
        ${c.chapters.length ? c.chapters.map((ch) => `<div class="kv"><b>${ch.position}.</b> ${esc(ch.title)}</div>`).join('') : `<div class="muted">暂无章节。</div>`}
        <form data-form="add-chapter" data-course="${id}" style="margin-top:12px">
          <label>新增章节</label>
          <div class="form-row">
            <input name="title" placeholder="章节名称" required />
            <button class="btn primary" type="submit">添加</button>
          </div>
        </form>
      </div>

      <div class="card">
        <h3>知识点（${c.knowledge_points.length}）</h3>
        ${c.knowledge_points.length ? c.knowledge_points.map((kp) => `
          <div class="kv" style="cursor:pointer" data-nav="knowledge/${kp.id}">
            <b>·</b> ${esc(kp.name)} ${kp.difficulty ? `<span class="muted">难度 ${kp.difficulty}/5</span>` : ''}
          </div>`).join('') : `<div class="muted">暂无知识点。</div>`}
        <form data-form="add-kp" data-course="${id}" style="margin-top:12px">
          <label>新增知识点</label>
          <input name="name" placeholder="知识点名称，如：牛顿第二定律" required />
          <div class="form-row">
            <div><label>所属章节</label><select name="chapter_id"><option value="">（未指定）</option>${chapterOptions}</select></div>
            <div><label>难度 1-5</label><input name="difficulty" type="number" min="1" max="5" value="3" /></div>
          </div>
          <label>定义</label>
          <textarea name="definition" rows="2" placeholder="严格定义"></textarea>
          <label>公式（LaTeX）</label>
          <input name="formula_latex" placeholder="\\vec{F} = m \\vec{a}" />
          <div class="actions" style="margin-top:12px"><button class="btn primary" type="submit">添加知识点</button></div>
        </form>
      </div>
    </div>`;
}

async function renderKnowledge(id) {
  const kp = await api('GET', `/knowledge-points/${id}`);
  const c = await api('GET', `/courses/${kp.course_id}`);
  const rows = [
    ['英文名', kp.name_en], ['学术层级', LEVEL_ZH[kp.academic_level] || kp.academic_level],
    ['难度', kp.difficulty != null ? `${kp.difficulty} / 5` : null],
    ['定义', kp.definition], ['严格数学定义', kp.rigorous_definition],
    ['适用条件', kp.conditions], ['物理意义', kp.physics_meaning],
    ['化学意义', kp.chemistry_meaning], ['量纲', kp.dimension],
    ['推导', kp.derivation], ['证明', kp.proof],
    ['例题', kp.example], ['练习', kp.exercise], ['应用', kp.application],
    ['常见错误', kp.common_mistakes],
  ].filter(([, v]) => v != null && v !== '');

  const variables = tryParse(kp.variables_json);
  const units = tryParse(kp.units_json);
  const refs = tryParse(kp.references_json);
  const textbooks = tryParse(kp.textbooks_json);

  view.innerHTML = `
    <a class="btn sm" href="#/courses/${esc(kp.course_id)}" style="margin-bottom:12px">← 返回课程</a>
    <h1>${esc(kp.name)}</h1>
    <p class="section-sub">${esc(c.title)} · 审核状态 ${esc(kp.review_status)} · 内容版本 v${kp.content_version}</p>

    ${kp.formula_latex ? `<div class="card"><h3>公式</h3><div class="formula" data-latex="${esc(kp.formula_latex)}" data-display></div></div>` : ''}

    ${rows.length ? `<div class="card" style="margin-top:14px"><h3>内容</h3>
      ${rows.map(([k, v]) => `<div class="kv"><b>${esc(k)}</b><div>${esc(v)}</div></div>`).join('')}
    </div>` : ''}

    ${variables ? `<div class="card" style="margin-top:14px"><h3>变量说明</h3>
      ${Object.entries(variables).map(([k, v]) => `<div class="kv"><b>${esc(k)}</b> ${esc(String(v))}</div>`).join('')}
    </div>` : ''}

    ${units ? `<div class="card" style="margin-top:14px"><h3>单位</h3>
      ${Object.entries(units).map(([k, v]) => `<div class="kv"><b>${esc(k)}</b> ${esc(String(v))}</div>`).join('')}
    </div>` : ''}

    ${refs && refs.length ? `<div class="card" style="margin-top:14px"><h3>参考文献</h3>
      ${refs.map((r) => `<div class="kv">· ${esc(r)}</div>`).join('')}
    </div>` : ''}

    ${textbooks && textbooks.length ? `<div class="card" style="margin-top:14px"><h3>参考教材</h3>
      ${textbooks.map((r) => `<div class="kv">· ${esc(r)}</div>`).join('')}
    </div>` : ''}`;

  renderMath(view);
}

async function renderGraph() {
  const [overview, courses] = await Promise.all([
    api('GET', '/graph/overview'),
    api('GET', '/courses'),
  ]);
  const name = {};
  for (const c of courses) name[c.id] = c.title;

  const cross = overview.cross_disciplinary_edges || [];
  const crossHtml = cross.length
    ? cross
        .map(
          (e) => `
    <div class="neighbor-row">
      <a class="badge" href="#/graph/node/${esc(e.source_type)}/${esc(e.source_id)}">${esc(name[e.source_id] || e.source_id)}</a>
      <span class="rel" style="color:${REL_COLOR[e.relation_type] || REL_COLOR.default}">${esc(REL_ZH[e.relation_type] || e.relation_type)}</span>
      <a class="badge" href="#/graph/node/${esc(e.target_type)}/${esc(e.target_id)}">${esc(name[e.target_id] || e.target_id)}</a>
      <span class="muted">${esc(e.explanation || '')}</span>
    </div>`
        )
        .join('')
    : '<div class="muted">暂无跨学科关系。</div>';

  const courseOptions = courses
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title, 'zh'))
    .map((c) => `<option value="${c.id}">${esc(c.title)}</option>`)
    .join('');

  view.innerHTML = `
    <h1>知识图谱</h1>
    <p class="section-sub">跨学科知识关联 · 先修路径 · 学习路径</p>

    <div class="grid stats">
      <div class="card stat"><div class="v">${overview.node_counts.courses}</div><div class="k">课程节点</div></div>
      <div class="card stat"><div class="v">${overview.node_counts.knowledge_points}</div><div class="k">知识点节点</div></div>
      <div class="card stat"><div class="v">${overview.edge_counts.prerequisite}</div><div class="k">先修关系</div></div>
      <div class="card stat"><div class="v">${overview.edge_counts.cross_disciplinary}</div><div class="k">跨学科关系</div></div>
    </div>

    <div class="card" style="margin-top:16px">
      <h3>探索节点 / 生成学习路径</h3>
      <div class="form-row" style="align-items:flex-end">
        <div style="flex:2"><label>选择课程</label><select id="graph-course">${courseOptions}</select></div>
        <button class="btn primary" data-action="graph-node">查看节点</button>
        <button class="btn" data-action="graph-path">生成学习路径</button>
      </div>
    </div>

    <h2>跨学科联系（${cross.length}）</h2>
    <div class="card">${crossHtml}</div>`;
}

async function renderGraphNode(type, id) {
  const detail = await api('GET', `/graph/node/${type}/${id}`);
  const node = detail.node;
  const neighbors = detail.neighbors || [];

  const neighborHtml =
    neighbors
      .map((n) => {
        const arrow = n.direction === 'out' ? '→' : '←';
        return `<div class="neighbor-row">
        <span class="rel" style="color:${REL_COLOR[n.edge.relation_type] || REL_COLOR.default}">${esc(REL_ZH[n.edge.relation_type] || n.edge.relation_type)} ${arrow}</span>
        <a class="badge" href="#/graph/node/${n.neighbor.type}/${n.neighbor.id}">${esc(n.neighbor.name)}</a>
        ${n.neighbor.subject_code ? `<span class="muted">${esc(SUBJECT_ZH[n.neighbor.subject_code] || n.neighbor.subject_code)}</span>` : ''}
        ${n.edge.explanation ? `<span class="muted">${esc(n.edge.explanation)}</span>` : ''}
      </div>`;
      })
      .join('') || '<div class="muted">无关联节点。</div>';

  const svg = renderEgoSvg(node, neighbors);

  view.innerHTML = `
    <a class="btn sm" href="#/graph" style="margin-bottom:12px">← 返回图谱</a>
    <h1>${esc(node.name)} <span class="badge">${esc(node.type)}</span></h1>
    <p class="section-sub">${node.subject_name ? esc(node.subject_name) : ''}${node.academic_level ? ' · ' + esc(LEVEL_ZH[node.academic_level] || node.academic_level) : ''}</p>

    <div class="ego-wrap">
      <div class="card">${svg}</div>
      <div class="card" style="flex:1;min-width:300px">
        <h3>关联节点（${neighbors.length}）</h3>
        ${neighborHtml}
        <div class="actions" style="margin-top:12px">
          <a class="btn primary" href="#/graph/path/${esc(id)}">生成学习路径</a>
        </div>
      </div>
    </div>`;
}

function renderEgoSvg(node, neighbors) {
  const W = 440, H = 340, cx = W / 2, cy = H / 2;
  const n = neighbors.length;
  const R = Math.min(W, H) / 2 - 46;
  const points = [];
  neighbors.forEach((nb, i) => {
    const ang = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
    points.push({ x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang), nb });
  });
  const lines = points
    .map((p) => {
      const color = REL_COLOR[p.nb.edge.relation_type] || REL_COLOR.default;
      return `<line x1="${cx}" y1="${cy}" x2="${p.x}" y2="${p.y}" stroke="${color}" stroke-width="1.5" opacity="0.6" />`;
    })
    .join('');
  const nodesSvg = [
    `<g><circle cx="${cx}" cy="${cy}" r="28" fill="#4f8cff" opacity="0.95"/><text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" fill="#fff" font-size="11">${esc(node.name.slice(0, 6))}</text></g>`,
    ...points.map(
      (p) => `<g><circle cx="${p.x}" cy="${p.y}" r="13" fill="${REL_COLOR[p.nb.edge.relation_type] || REL_COLOR.default}" opacity="0.9"/><text x="${p.x}" y="${p.y + 24}" text-anchor="middle" fill="currentColor" font-size="10">${esc(p.nb.neighbor.name.slice(0, 8))}</text></g>`
    ),
  ].join('');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${lines}${nodesSvg}</svg>`;
}

async function renderLearningPath(id) {
  const steps = await api('GET', `/graph/path/${id}`);
  const target = steps.find((s) => s.depth === 0) || steps[steps.length - 1];
  view.innerHTML = `
    <a class="btn sm" href="#/graph" style="margin-bottom:12px">← 返回图谱</a>
    <h1>学习路径</h1>
    <p class="section-sub">目标：${esc(target ? target.course.name : '')}（共 ${steps.length} 步，自底向上）</p>
    <div class="card">
      ${steps
        .map(
          (s, i) => `
        <div class="path-step">
          <span class="muted" style="min-width:30px">${i + 1}</span>
          <a class="badge" href="#/graph/node/${s.course.type}/${s.course.id}">${esc(s.course.name)}</a>
          ${s.course.subject_code ? `<span class="muted">${esc(SUBJECT_ZH[s.course.subject_code] || s.course.subject_code)}</span>` : ''}
          <span class="path-depth">${s.depth === 0 ? '目标' : '前置 ' + s.depth}</span>
        </div>`
        )
        .join('')}
    </div>`;
}

let biliEmbedUrls = [];

async function renderBilibili() {
  const [courses, providers] = await Promise.all([
    api('GET', '/imports'),
    api('GET', '/providers'),
  ]);
  const listHtml = courses.length
    ? courses
        .map(
          (c) => `<div class="neighbor-row">
        <a class="badge" href="#/bilibili/${c.id}">${esc(c.title || c.external_id)}</a>
        ${c.author ? `<span class="muted">${esc(c.author)}</span>` : ''}
        <span class="badge gray">${c.total_pages} P</span>
        <span class="muted">${esc(c.status)}</span>
      </div>`
        )
        .join('')
    : '<div class="muted">还没有导入的课程。</div>';

  view.innerHTML = `
    <h1>B站课程接入</h1>
    <p class="section-sub">粘贴 B 站视频/合集链接，纳入 ScienceOS 学习</p>
    <div class="card">
      <h3>导入课程</h3>
      <form data-form="import-course" class="form-row" style="align-items:flex-end">
        <div style="flex:2"><label>视频 / 合集链接</label>
          <input name="url" placeholder="https://www.bilibili.com/video/BV1GJ411x7h7" required /></div>
        <button class="btn primary" type="submit" style="flex:0 0 auto">导入</button>
      </form>
      <div class="muted" style="margin-top:8px">支持 ${providers.map((p) => esc(p.name)).join(' / ')}；使用官方嵌入播放器，不绕过登录/会员/嵌入权限。</div>
    </div>
    <h2>已导入课程（${courses.length}）</h2>
    <div class="card">${listHtml}</div>`;
}

async function renderBilibiliCourse(id) {
  const [detail, player] = await Promise.all([
    api('GET', `/imports/${id}`),
    api('GET', `/imports/${id}/player`),
  ]);
  const pages = detail.videos || [];
  biliEmbedUrls = player.embed_urls || [];
  const defaultUrl = player.default_url || '';
  const pageOptions = pages.map((p) => `<option value="${p.page}">P${p.page} ${esc(p.title || '')}</option>`).join('');

  view.innerHTML = `
    <a class="btn sm" href="#/bilibili" style="margin-bottom:12px">← 返回 B站课程</a>
    <h1>${esc(detail.title || '未命名课程')}</h1>
    <p class="section-sub">${esc(detail.author || '')} · ${detail.total_pages} P</p>

    <div class="card" style="padding:8px">
      ${detail.embed_allowed === 1 && defaultUrl
        ? `<iframe id="bili-player" class="player-frame" src="${esc(defaultUrl)}" allowfullscreen allow="fullscreen; encrypted-media; picture-in-picture" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"></iframe>`
        : `<div class="empty">该视频不允许嵌入播放，请在 B 站打开。</div>`}
    </div>
    <div class="actions" style="margin-top:12px">
      ${pages.length > 1 ? `<select id="bili-page" style="max-width:260px">${pageOptions}</select>` : ''}
      <button class="btn" data-action="analyze-course" data-id="${esc(id)}">自动分析课程</button>
      <a class="btn" href="${esc(player.fallback_url)}" target="_blank" rel="noopener">在 B 站打开</a>
      <a class="btn primary" href="#/focus">开始专注学习</a>
    </div>

    <div class="grid cols" style="margin-top:16px">
      <div class="card">
        <h3>分P目录（${pages.length}）</h3>
        ${pages.length ? pages.map((p) => `<div class="kv"><b>P${p.page}</b> ${esc(p.title || '')} ${p.duration_seconds != null ? `<span class="muted">${fmtDur(p.duration_seconds)}</span>` : ''}</div>`).join('') : '<div class="muted">无分P信息。</div>'}
      </div>
      <div class="card">
        <h3>课程简介</h3>
        <div>${esc(detail.description || '无简介。')}</div>
      </div>
    </div>`;
}

async function renderAnalyzeJob(id) {
  const job = await api('GET', `/import-jobs/${id}`);
  const logs = job.logs || [];
  const matches = job.matches || [];
  const statusCls = job.status === 'FAILED' ? 'red' : job.status === 'COMPLETED' ? 'green' : 'amber';

  const matchHtml = matches.length
    ? matches
        .map(
          (m) => `
    <div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:8px 0">
      <span class="badge ${CONF_BADGE[m.confidence] || 'gray'}">${esc(m.confidence)}</span>
      <b>${esc(m.matched_name)}</b>
      <span class="muted">${m.matched_type === 'course' ? '课程' : '知识点'}</span>
      ${m.matched_id ? `<a class="badge" href="#/courses/${m.matched_id}">打开</a>` : ''}
      <span class="badge ${m.status === 'ACCEPTED' ? 'green' : m.status === 'REJECTED' ? 'red' : 'gray'}">${m.status === 'ACCEPTED' ? '已采纳' : m.status === 'REJECTED' ? '已驳回' : '待审核'}</span>
      <span class="muted" style="flex:1">${esc(m.evidence || '')}</span>
      <button class="btn sm primary" data-action="match-accept" data-id="${m.id}">采纳</button>
      <button class="btn sm danger" data-action="match-reject" data-id="${m.id}">驳回</button>
    </div>`
        )
        .join('')
    : '<div class="muted">未发现可匹配的课程/知识点（该标题/简介未包含课程树术语）。</div>';

  const plan = job.plan;
  const planSteps = plan && plan.steps_json ? tryParse(plan.steps_json) : null;

  view.innerHTML = `
    <a class="btn sm" href="#/bilibili" style="margin-bottom:12px">← 返回 B站课程</a>
    <h1>自动课程分析</h1>
    <p class="section-sub">任务状态 <span class="badge ${statusCls}">${esc(job.status)}</span> · 进度 ${Math.round((job.progress || 0) * 100)}%</p>
    ${job.error_message ? `<div class="card" style="border-color:var(--red)"><b>错误</b>：${esc(job.error_message)}</div>` : ''}

    <div class="card" style="margin-top:14px">
      <h3>知识匹配（${matches.length}）</h3>
      <div class="muted" style="margin-bottom:8px">基于标题/简介/分P的初步分析，无字幕，整体低置信度，请人工审核后采纳。</div>
      ${matchHtml}
    </div>

    ${planSteps && planSteps.length ? `<div class="card" style="margin-top:14px">
      <h3>生成的学习路径（${planSteps.length} 步）</h3>
      ${planSteps.map((s, i) => `<div class="path-step"><span class="muted" style="min-width:28px">${i + 1}</span><a class="badge" href="#/graph/node/${s.course.type}/${s.course.id}">${esc(s.course.name)}</a><span class="path-depth">${s.depth === 0 ? '目标' : '前置 ' + s.depth}</span></div>`).join('')}
    </div>` : ''}

    <div class="card" style="margin-top:14px">
      <h3>处理日志</h3>
      ${logs.length ? logs.map((l) => `<div class="kv"><b>${esc(l.stage)}</b> <span class="muted">${esc(l.message || '')}</span></div>`).join('') : '<div class="muted">无日志。</div>'}
    </div>`;
}

async function renderTutor() {
  const status = await api('GET', '/ai');
  const cfg = status.config || {};
  const levelOptions = [
    ['BEGINNER', '初学者'], ['UNDERGRAD', '本科严谨'], ['MASTER', '硕士高级'], ['PHD', '博士研究级'],
  ].map(([v, l]) => `<option value="${v}">${l}</option>`).join('');

  view.innerHTML = `
    <h1>AI 科学导师</h1>
    <p class="section-sub">基于知识库检索（RAG）· 区分事实 / 推论 / 假设 / 开放问题</p>
    <div class="card">
      <div class="muted">Provider：${cfg.configured ? `${esc(cfg.provider)}（${esc(cfg.model)}）` : '未配置，使用知识库检索回退'}</div>
      <form data-form="tutor" class="form-row" style="align-items:flex-end; margin-top:10px">
        <div style="flex:2"><label>问题</label><input name="question" placeholder="例如：量子力学需要哪些数学基础？" required /></div>
        <div style="flex:0 0 auto"><label>解释深度</label><select name="level">${levelOptions}</select></div>
        <button class="btn primary" type="submit" style="flex:0 0 auto">提问</button>
      </form>
    </div>
    <div id="tutor-result" style="margin-top:16px"></div>`;
}

function renderTutorResult(r) {
  const box = document.getElementById('tutor-result');
  if (!box) return;
  const kpCards = (r.knowledge_points || [])
    .map((k) => `<div class="card" style="margin-top:10px"><h3>知识点：${esc(k.name)}</h3>${k.definition ? `<div>${esc(k.definition)}</div>` : ''}${k.formula_latex ? `<div class="formula" data-latex="${esc(k.formula_latex)}"></div>` : ''}</div>`)
    .join('');
  const courseCards = (r.courses || [])
    .map((c) => `<div class="card" style="margin-top:10px"><h3>课程：${esc(c.name)}</h3><div class="kv"><b>层级</b> ${esc(c.academic_level || '—')}${c.category ? ' · ' + esc(c.category) : ''}</div><div class="kv"><b>先修</b> ${esc((c.prerequisites || []).join('、') || '—')}</div><div class="kv"><b>后续</b> ${esc((c.next_knowledge || []).join('、') || '—')}</div></div>`)
    .join('');
  const cross = (r.cross_links || [])
    .map((x) => `<div class="kv">· ${esc(x.source_name)} → ${esc(x.target_name)} <span class="muted">${esc(x.explanation || '')}</span></div>`)
    .join('');
  const notes = (r.answer_type_notes || [])
    .map((n) => `<span class="badge gray" title="${esc(n.detail)}">${esc(n.label)}</span>`)
    .join(' ');

  box.innerHTML = `
    <div class="card">
      <div class="lock-badge-row" style="margin-bottom:10px">
        <span class="badge">${esc(r.level)}</span>
        <span class="badge ${r.llm_used ? 'green' : 'gray'}">${r.llm_used ? 'AI 生成' : '知识库检索回退'}</span>
        ${notes}
      </div>
      <div style="white-space:pre-wrap">${esc(r.answer_text)}</div>
      <div class="muted" style="margin-top:12px">${esc(r.disclaimer)}</div>
    </div>
    ${kpCards}${courseCards}
    ${cross ? `<div class="card" style="margin-top:10px"><h3>跨学科联系</h3>${cross}</div>` : ''}`;
  renderMath(box);
}

async function renderPlan() {
  const [plan, due, courses, kps] = await Promise.all([
    api('GET', '/planner/today'),
    api('GET', '/reviews/due'),
    api('GET', '/courses'),
    api('GET', '/knowledge-points'),
  ]);
  const courseOptions = courses
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title, 'zh'))
    .map((c) => `<option value="${c.id}">${esc(c.title)}</option>`)
    .join('');
  const kpOptions = kps.map((k) => `<option value="${k.id}">${esc(k.name)}</option>`).join('');

  const planTasks = plan.tasks || [];
  const taskHtml = planTasks.length
    ? planTasks
        .map(
          (t) => `
    <div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:6px 0">
      <span class="badge ${t.task_type === 'REVIEW' ? 'amber' : 'green'}">${t.task_type === 'REVIEW' ? '复习' : '学习'}</span>
      <b>${esc(t.title)}</b>
      <span class="muted">${t.estimated_minutes} 分钟 · ${esc(t.priority_reason || '')}</span>
      <span class="muted">${t.status === 'DONE' ? '✓ 已完成' : ''}</span>
      ${t.status === 'PENDING' ? `<button class="btn sm primary" data-action="task-done" data-id="${t.id}">完成</button>` : ''}
    </div>`
        )
        .join('')
    : '<div class="muted">今日暂无计划，先输入可用时间生成。</div>';

  const dueHtml = due.length
    ? due
        .map(
          (r) => `
    <div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:8px 0">
      <b>${esc(r.knowledge_point_name)}</b>
      <span class="muted">可提取性 ${Math.round(r.current_retrievability * 100)}% · 掌握度 ${Math.round(r.mastery.overall * 100)}%</span>
      <div class="actions" style="margin-left:auto">
        <button class="btn sm" data-action="review-rate" data-kp="${r.knowledge_point_id}" data-r="1">忘记</button>
        <button class="btn sm" data-action="review-rate" data-kp="${r.knowledge_point_id}" data-r="2">模糊</button>
        <button class="btn sm primary" data-action="review-rate" data-kp="${r.knowledge_point_id}" data-r="3">记得</button>
        <button class="btn sm" data-action="review-rate" data-kp="${r.knowledge_point_id}" data-r="4">轻松</button>
      </div>
    </div>`
        )
        .join('')
    : '<div class="muted">暂无到期复习。选择知识点「加入复习」即可开始间隔复习。</div>';

  view.innerHTML = `
    <h1>学习计划 · 间隔复习</h1>
    <p class="section-sub">按可用时间动态重排 · FSRS 间隔复习 · 多维掌握度</p>

    <div class="card">
      <h3>生成今日计划</h3>
      <form data-form="generate-plan" class="form-row" style="align-items:flex-end">
        <div style="flex:0 0 150px"><label>今天可学习（分钟）</label><input name="available_minutes" type="number" min="0" value="60" /></div>
        <div style="flex:2"><label>目标课程（生成学习路径任务）</label><select name="target_course_id"><option value="">（无）</option>${courseOptions}</select></div>
        <button class="btn primary" type="submit" style="flex:0 0 auto">生成计划</button>
      </form>
    </div>

    <h2>今日计划（${planTasks.length}）</h2>
    <div class="card">${taskHtml}</div>

    <h2>到期复习（${due.length}）</h2>
    <div class="card">${dueHtml}
      <form data-form="add-review" class="form-row" style="align-items:flex-end;margin-top:10px">
        <div style="flex:2"><label>加入复习</label><select name="knowledge_point_id">${kpOptions || '<option value="">（无知识点）</option>'}</select></div>
        <button class="btn" type="submit" style="flex:0 0 auto">加入复习</button>
      </form>
    </div>`;
}

// ---------- Flashcards (Anki/Mochi-inspired SM-2) ----------
function splitTags(value) {
  return String(value || '')
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function renderCards() {
  const [cards, due, kps] = await Promise.all([
    api('GET', '/cards'),
    api('GET', '/cards/due'),
    api('GET', '/knowledge-points'),
  ]);
  const kpOptions = kps
    .map((k) => `<option value="${esc(k.id)}">${esc(k.name)}</option>`)
    .join('');
  const dueHtml = due.length
    ? due
        .map(
          (c) => `
    <div class="card" style="margin-bottom:10px">
      <div class="card-face"><b>${renderMarkdown(c.front, [])}</b></div>
      <div class="muted" style="margin:6px 0">${renderMarkdown(c.back, [])}</div>
      <div class="neighbor-row">
        ${(c.tags || []).map((t) => `<span class="badge gray">${esc(t)}</span>`).join(' ')}
        ${c.knowledge_point_name ? `<a class="badge" href="#/knowledge/${esc(c.knowledge_point_id)}">${esc(c.knowledge_point_name)}</a>` : ''}
        <div class="actions" style="margin-left:auto">
          <button class="btn sm danger" data-action="card-rate" data-id="${esc(c.id)}" data-rating="1">重来</button>
          <button class="btn sm" data-action="card-rate" data-id="${esc(c.id)}" data-rating="2">困难</button>
          <button class="btn sm primary" data-action="card-rate" data-id="${esc(c.id)}" data-rating="3">记得</button>
          <button class="btn sm" data-action="card-rate" data-id="${esc(c.id)}" data-rating="4">简单</button>
        </div>
      </div>
    </div>`
        )
        .join('')
    : '<div class="muted">暂无到期卡片。创建卡片或从知识点生成后即可开始复习。</div>';

  const allHtml = cards.length
    ? cards
        .map(
          (c) => `
    <div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:8px 0;align-items:flex-start">
      <div style="flex:1;min-width:220px">
        <b>${esc(c.front)}</b>
        <div class="muted">${esc(c.back.slice(0, 120))}${c.back.length > 120 ? '…' : ''}</div>
        <div class="pill-list" style="margin-top:4px">
          ${(c.tags || []).map((t) => `<span class="badge gray">${esc(t)}</span>`).join(' ')}
          <span class="badge ${c.is_due ? 'amber' : 'gray'}">${c.is_due ? '到期' : '未到期'}</span>
          <span class="muted" style="font-size:12px">间隔 ${c.interval_days} 天 · 复习 ${c.review_count} 次 · 难度系数 ${c.ease_factor}</span>
        </div>
      </div>
      <button class="btn sm danger" data-action="card-delete" data-id="${esc(c.id)}">删除</button>
    </div>`
        )
        .join('')
    : '<div class="muted">还没有卡片。</div>';

  view.innerHTML = `
    <h1>记忆卡片 · SM-2</h1>
    <p class="section-sub">参考 Anki / Mochi 的主动回忆与间隔重复：重来 / 困难 / 记得 / 简单</p>

    <div class="grid stats">
      <div class="card stat"><div class="v">${due.length}</div><div class="k">今日到期</div></div>
      <div class="card stat"><div class="v">${cards.length}</div><div class="k">卡片总数</div></div>
      <div class="card stat"><div class="v">${cards.reduce((s, c) => s + (c.review_count || 0), 0)}</div><div class="k">累计复习次数</div></div>
      <div class="card stat"><div class="v">${cards.reduce((s, c) => s + (c.lapses || 0), 0)}</div><div class="k">遗忘次数</div></div>
    </div>

    <h2>到期复习（${due.length}）</h2>
    <div>${dueHtml}</div>

    <h2>新建卡片</h2>
    <div class="card">
      <form data-form="create-card">
        <div class="form-row">
          <div style="flex:2"><label>正面（问题 / 概念）</label><input name="front" required placeholder="例如：牛顿第二定律" /></div>
          <div style="flex:2"><label>背面（答案 / 解释，可用 Markdown 与 $公式$）</label><textarea name="back" rows="2" required></textarea></div>
        </div>
        <div class="form-row">
          <div><label>标签（逗号分隔）</label><input name="tags" placeholder="力学, 定义" /></div>
          <div><label>关联知识点</label><select name="knowledge_point_id"><option value="">（可选）</option>${kpOptions}</select></div>
        </div>
        <button class="btn primary" type="submit" style="margin-top:8px">创建卡片</button>
      </form>
      <form data-form="from-kp-card" class="form-row" style="align-items:flex-end;margin-top:10px">
        <div style="flex:2"><label>从知识点快速生成卡片（正面=名称，背面=定义/公式）</label><select name="knowledge_point_id">${kpOptions || '<option value="">（无知识点）</option>'}</select></div>
        <button class="btn" type="submit" style="flex:0 0 auto">生成</button>
      </form>
    </div>

    <h2>全部卡片（${cards.length}）</h2>
    <div class="card">${allHtml}</div>`;
  renderMath(view);
}

// ---------- Markdown notes & bidirectional links (Obsidian/Logseq/Joplin-inspired) ----------
function saveTextBlob(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function showExportModal(filename, text, mime) {
  const old = document.getElementById('export-modal');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.id = 'export-modal';
  wrap.className = 'export-modal';
  wrap.innerHTML = `
    <div class="export-panel card">
      <div class="neighbor-row" style="margin-bottom:8px">
        <b>导出：${esc(filename)}</b>
        <button class="btn sm" style="margin-left:auto" type="button" data-export-close>关闭</button>
      </div>
      <div class="muted" style="margin-bottom:6px">Android WebView 不支持直接下载 Blob 时，可复制以下内容保存为文件，或尝试下载。</div>
      <textarea id="export-text" class="export-text" readonly></textarea>
      <div class="actions" style="justify-content:flex-start;margin-top:10px">
        <button class="btn primary" type="button" data-export-copy>复制全部</button>
        <button class="btn" type="button" data-export-download>尝试下载</button>
      </div>
    </div>`;
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) wrap.remove();
  });
  wrap.querySelector('[data-export-close]').addEventListener('click', () => wrap.remove());
  wrap.querySelector('[data-export-download]').addEventListener('click', () => {
    try { saveTextBlob(filename, text, mime); toast('已发起下载'); } catch { toast('下载失败，请复制内容', true); }
  });
  wrap.querySelector('[data-export-copy]').addEventListener('click', async () => {
    const ta = wrap.querySelector('#export-text');
    ta.focus();
    ta.select();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { /* fallback below */ }
    if (!ok) { try { ok = document.execCommand('copy'); } catch { /* ignore */ } }
    toast(ok ? '已复制全部内容' : '请长按文本框手动复制', !ok);
  });
  document.body.appendChild(wrap);
  const ta = wrap.querySelector('#export-text');
  ta.value = text;
}

function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  // Android WebView cannot reliably download Blob URLs; show copyable export panel instead.
  if (/ScienceOSAndroid|;\s*wv\)/i.test(navigator.userAgent)) {
    showExportModal(filename, text, mime);
    return true;
  }
  try {
    saveTextBlob(filename, text, mime);
    return true;
  } catch {
    showExportModal(filename, text, mime);
    return false;
  }
}

function renderMarkdown(source, outgoing = []) {
  const wikiMap = new Map();
  (outgoing || []).forEach((l) => {
    wikiMap.set(esc(String(l.target_title || '').trim().toLowerCase()), l);
  });

  function inlineMarkdown(text) {
    let s = esc(text);
    const stash = [];
    const hold = (html) => {
      const token = `\u0000${stash.length}\u0000`;
      stash.push(html);
      return token;
    };
    s = s.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code>${code}</code>`));
    s = s.replace(/\$\$([^$\n]+)\$\$/g, (_, tex) =>
      hold(`<span class="formula" style="display:block" data-display data-latex="${tex.trim()}"></span>`)
    );
    s = s.replace(/\$([^$\n]+)\$/g, (_, tex) => hold(`<span data-latex="${tex.trim()}"></span>`));
    s = s.replace(/\[\[([^\[\]\n|]+)(?:\|([^\[\]\n]+))?\]\]/g, (_, rawTitle, alias) => {
      const key = esc(rawTitle.trim().toLowerCase());
      const link = wikiMap.get(key);
      const label = alias && alias.trim() ? alias.trim() : rawTitle.trim();
      if (link && link.resolved && link.target_note_id) {
        return hold(`<a class="badge green" href="#/notes/${esc(link.target_note_id)}">${label}</a>`);
      }
      return hold(`<span class="badge gray" title="尚未创建同名笔记">${label}</span>`);
    });
    s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (whole, label, url) => {
      const rawUrl = url.replace(/&amp;/g, '&');
      if (!/^(https?:\/\/|#|\/)/i.test(rawUrl)) return whole;
      const ext = /^https?:/i.test(rawUrl) ? ' target="_blank" rel="noopener noreferrer"' : '';
      return hold(`<a href="${esc(rawUrl)}"${ext}>${label}</a>`);
    });
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[Number(i)]);
    return s;
  }

  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const lang = esc(line.slice(3).trim());
      const code = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      html.push(`<pre><code${lang ? ` class="language-${lang}"` : ''}>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const lvl = h[1].length;
      html.push(`<h${lvl}>${inlineMarkdown(h[2])}</h${lvl}>`);
      i += 1;
      continue;
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      html.push('<hr />');
      i += 1;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const parts = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        parts.push(inlineMarkdown(lines[i].replace(/^>\s?/, '')));
        i += 1;
      }
      html.push(`<blockquote>${parts.join('<br />')}</blockquote>`);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${inlineMarkdown(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
        i += 1;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(`<li>${inlineMarkdown(lines[i].replace(/^\s*\d+[.)]\s+/, ''))}</li>`);
        i += 1;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s+|^```|^>\s?|^\s*[-*+]\s+|^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      para.push(inlineMarkdown(lines[i]));
      i += 1;
    }
    if (para.length) html.push(`<p>${para.join('<br />')}</p>`);
  }
  return html.join('\n');
}

async function renderNotes() {
  const [notes, kps] = await Promise.all([api('GET', '/notes'), api('GET', '/knowledge-points')]);
  const kpOptions = kps.map((k) => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('');
  const listHtml = notes.length
    ? notes
        .map(
          (n) => `
    <div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:9px 0;align-items:flex-start">
      <div style="flex:1;min-width:220px">
        <a class="badge green" href="#/notes/${esc(n.id)}">${esc(n.title)}</a>
        ${(n.tags || []).map((t) => `<span class="badge gray">${esc(t)}</span>`).join(' ')}
        ${n.knowledge_point_name ? `<a class="badge" href="#/knowledge/${esc(n.knowledge_point_id)}">${esc(n.knowledge_point_name)}</a>` : ''}
        <div class="muted" style="margin-top:4px">${esc(n.content.slice(0, 110).replace(/\n/g, ' '))}${n.content.length > 110 ? '…' : ''}</div>
        <div class="muted" style="font-size:12px">双向链接 ${n.link_count} 出 / ${n.backlink_count} 入 · 更新 ${esc((n.updated_at || '').slice(0, 10))}</div>
      </div>
    </div>`
        )
        .join('')
    : '<div class="muted">还没有笔记。支持 Markdown、$LaTeX$ 与 [[双向链接]]。</div>';

  view.innerHTML = `
    <h1>Markdown 笔记 · 双向链接</h1>
    <p class="section-sub">参考 Obsidian / Logseq / Joplin / HedgeDoc：本地优先笔记、[[Wiki 链接]]、反向链接与 Markdown 导出</p>

    <div class="card">
      <div class="neighbor-row" style="margin-bottom:8px">
        <b>笔记库（${notes.length}）</b>
        <button class="btn sm" style="margin-left:auto" data-action="export-notes">导出全部 Markdown</button>
      </div>
      ${listHtml}
    </div>

    <h2>新建笔记</h2>
    <div class="card">
      <form data-form="create-note">
        <div class="form-row">
          <div style="flex:2"><label>标题（用于 [[双向链接]] 解析，需唯一）</label><input name="title" required placeholder="例如：牛顿运动定律" /></div>
          <div><label>标签（逗号分隔）</label><input name="tags" placeholder="力学, 复习" /></div>
          <div><label>关联知识点</label><select name="knowledge_point_id"><option value="">（可选）</option>${kpOptions}</select></div>
        </div>
        <label>正文（Markdown；使用 [[笔记标题]] 建立双向链接）</label>
        <textarea name="content" rows="7" placeholder="# 标题&#10;&#10;正文支持 **加粗**、列表、代码块、$E=mc^2$ 与 [[另一篇笔记]]。"></textarea>
        <button class="btn primary" type="submit" style="margin-top:8px">创建笔记</button>
      </form>
    </div>`;
}

async function renderNote(id) {
  const [note, kps] = await Promise.all([api('GET', `/notes/${id}`), api('GET', '/knowledge-points')]);
  const kpOptions = kps
    .map(
      (k) =>
        `<option value="${esc(k.id)}" ${k.id === note.knowledge_point_id ? 'selected' : ''}>${esc(k.name)}</option>`
    )
    .join('');
  const outgoing = note.outgoing.length
    ? note.outgoing
        .map((l) =>
          l.resolved && l.target_note_id
            ? `<a class="badge green" href="#/notes/${esc(l.target_note_id)}">${esc(l.target_title)}</a>`
            : `<span class="badge gray" title="尚未创建同名笔记">${esc(l.target_title)}</span>`
        )
        .join(' ')
    : '<span class="muted">无。</span>';
  const backlinks = note.backlinks.length
    ? note.backlinks
        .map((b) => `<a class="badge" href="#/notes/${esc(b.source_note_id)}">${esc(b.source_title)}</a>`)
        .join(' ')
    : '<span class="muted">暂无笔记链接到本篇。</span>';

  view.innerHTML = `
    <a class="btn sm" href="#/notes" style="margin-bottom:12px">← 返回笔记库</a>
    <h1>${esc(note.title)}</h1>
    <p class="section-sub">
      ${(note.tags || []).map((t) => `<span class="badge gray">${esc(t)}</span>`).join(' ')}
      ${note.knowledge_point_name ? `<a class="badge" href="#/knowledge/${esc(note.knowledge_point_id)}">${esc(note.knowledge_point_name)}</a>` : ''}
      <span class="muted">更新 ${esc((note.updated_at || '').slice(0, 19).replace('T', ' '))}</span>
    </p>

    <div class="card">
      <div class="note-body">${renderMarkdown(note.content, note.outgoing)}</div>
    </div>

    <div class="grid cols" style="margin-top:14px">
      <div class="card">
        <h3>出链（${note.outgoing.length}）</h3>
        <div class="pill-list">${outgoing}</div>
      </div>
      <div class="card">
        <h3>反向链接（${note.backlinks.length}）</h3>
        <div class="pill-list">${backlinks}</div>
      </div>
    </div>

    <h2>编辑笔记</h2>
    <div class="card">
      <form data-form="edit-note" data-id="${esc(note.id)}">
        <div class="form-row">
          <div style="flex:2"><label>标题</label><input name="title" value="${esc(note.title)}" required /></div>
          <div><label>标签（逗号分隔）</label><input name="tags" value="${esc((note.tags || []).join(', '))}" /></div>
          <div><label>关联知识点</label><select name="knowledge_point_id"><option value="">（无）</option>${kpOptions}</select></div>
        </div>
        <label>正文（Markdown）</label>
        <textarea name="content" rows="10">${esc(note.content)}</textarea>
        <div class="actions" style="justify-content:flex-start;margin-top:10px">
          <button class="btn primary" type="submit">保存修改</button>
          <button class="btn danger" type="button" data-action="note-delete" data-id="${esc(note.id)}">删除笔记</button>
        </div>
      </form>
    </div>`;
  renderMath(view);
}

async function renderCompanion() {
  const [ov, notifs] = await Promise.all([
    api('GET', '/gamification/overview'),
    api('GET', '/notifications'),
  ]);
  const s = ov.stats;

  const progressBar = (percent, label) => `
    <div style="margin:6px 0">
      <div class="muted" style="font-size:12px">${esc(label)}（${percent}%）</div>
      <div style="background:var(--bg-soft);border-radius:6px;height:8px">
        <div style="width:${percent}%;background:var(--accent);height:8px;border-radius:6px"></div>
      </div>
    </div>`;

  const achievements = [
    ...(ov.achievements.unlocked || []).map((a) => `<span class="badge green" title="${esc(a.description)}">✓ ${esc(a.title)}</span>`),
    ...(ov.achievements.locked || []).map((a) => `<span class="badge gray" title="${esc(a.description)}">${esc(a.title)}</span>`),
  ].join(' ');

  const subjectStats = (ov.subject_stats || [])
    .map((x) => `<div class="kv"><b>${esc(x.subject_name)}</b> Lv.${x.level} · ${x.xp} XP</div>`)
    .join('') || '<div class="muted">尚无学科经验。</div>';

  const heatmap = Object.entries(ov.heatmap || {})
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 14)
    .map(([d, x]) => `<span class="badge" title="${esc(d)}">${esc(d.slice(5))} +${esc(x)}</span>`)
    .join(' ') || '<span class="muted">暂无学习记录。</span>';

  const notifHtml = (notifs || [])
    .slice(0, 15)
    .map((n) => `
      <div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:6px 0">
        <span class="badge ${n.status === 'UNREAD' ? 'amber' : 'gray'}">${esc(n.type)}</span>
        <b>${esc(n.title)}</b>
        <span class="muted" style="flex:1">${esc(n.body || '')}</span>
        ${n.status === 'UNREAD' ? `<button class="btn sm" data-action="notif-read" data-id="${n.id}">已读</button>` : ''}
        <button class="btn sm danger" data-action="notif-dismiss" data-id="${n.id}">忽略</button>
      </div>`)
    .join('') || '<div class="muted">暂无通知。</div>';

  view.innerHTML = `
    <h1>督学 · 学习伴侣</h1>
    <p class="section-sub">温和持续的激励机制，帮你坚持科学学习</p>

    <div class="grid stats">
      <div class="card stat"><div class="v">${s.streak_current} 天</div><div class="k">连续学习（最佳 ${s.streak_best}）</div></div>
      <div class="card stat"><div class="v">${s.xp_total}</div><div class="k">累计 XP</div></div>
      <div class="card stat"><div class="v">Lv.${s.level}</div><div class="k">等级</div></div>
      <div class="card stat"><div class="v">${s.daily_goal_minutes} 分</div><div class="k">每日目标</div></div>
    </div>

    <div class="card" style="margin-top:14px">
      <h3>等级进度</h3>
      ${progressBar(ov.progress_to_next_level.percent, `${ov.progress_to_next_level.current_xp} / ${ov.progress_to_next_level.next_level_xp} XP`)}
      <div class="form-row" style="margin-top:8px;align-items:flex-end">
        <div style="flex:0 0 150px"><label>每日目标（分钟）</label><input id="goal-input" type="number" min="1" value="${s.daily_goal_minutes}" /></div>
        <button class="btn" data-action="set-goal">保存目标</button>
        <button class="btn" data-action="streak-freeze">冻结连续（保护）</button>
        <button class="btn" data-action="gamify-toggle">${s.gamification_enabled ? '关闭游戏化' : '开启游戏化'}</button>
      </div>
    </div>

    <div class="grid cols" style="margin-top:16px">
      <div class="card">
        <h3>成就（${ov.achievements.unlocked.length}/${ov.achievements.unlocked.length + ov.achievements.locked.length}）</h3>
        <div class="pill-list">${achievements}</div>
      </div>
      <div class="card">
        <h3>学科等级</h3>
        ${subjectStats}
      </div>
    </div>

    <div class="grid cols" style="margin-top:16px">
      <div class="card">
        <h3>本周挑战</h3>
        ${progressBar(ov.weekly_challenge.percent, `${ov.weekly_challenge.earned_xp} / ${ov.weekly_challenge.target_xp} XP`)}
        <h3 style="margin-top:12px">本月挑战</h3>
        ${progressBar(ov.monthly_challenge.percent, `${ov.monthly_challenge.earned_xp} / ${ov.monthly_challenge.target_xp} XP`)}
      </div>
      <div class="card">
        <h3>学习热力图（近 14 天）</h3>
        <div class="pill-list">${heatmap}</div>
      </div>
    </div>

    <h2>通知</h2>
    <div class="card">
      <div class="actions" style="margin-bottom:10px"><button class="btn" data-action="gen-notifications">生成到期提醒</button></div>
      ${notifHtml}
    </div>`;
}

async function renderResearch() {
  const [projects, subjects, kps] = await Promise.all([
    api('GET', '/research/projects'),
    api('GET', '/subjects'),
    api('GET', '/knowledge-points'),
  ]);
  view.innerHTML = `
    <h1>科研工作台</h1>
    <p class="section-sub">研究方向 · 文献 · 笔记 · 实验记录 · 知识卡片</p>
    <div class="card">
      <h3>新建研究项目</h3>
      <form data-form="create-project">
        <label>项目名称</label>
        <input name="title" required placeholder="例如：拓扑物态的数值研究" />
        <label>研究问题</label>
        <textarea name="research_question" rows="2" placeholder="本项目要回答的核心问题"></textarea>
        <div class="form-row">
          <div><label>关联学科</label><select name="subject" multiple size="3">${subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
          <div><label>关联知识点</label><select name="knowledge_point" multiple size="3">${kps.map((k) => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}</select></div>
        </div>
        <div class="actions" style="margin-top:10px"><button class="btn primary" type="submit">创建项目</button></div>
      </form>
    </div>
    <h2>项目（${projects.length}）</h2>
    <div class="actions" style="justify-content:flex-start;margin-bottom:10px"><button class="btn sm" data-action="bibtex-all">导出全部 BibTeX</button></div>
    <div class="card">${projects.map((p) => `<div class="neighbor-row"><a class="badge" href="#/research/${p.id}">${esc(p.title)}</a> <span class="badge gray">${esc(p.status)}</span> <span class="muted">${Math.round(p.progress * 100)}%</span></div>`).join('') || '<div class="muted">暂无项目。</div>'}</div>`;
}

async function renderResearchProject(id) {
  const p = await api('GET', `/research/projects/${id}`);
  const fields = [
    ['研究问题', p.research_question], ['假设', p.hypothesis], ['方法', p.method],
    ['结果', p.results], ['结论', p.conclusion],
  ].filter(([, v]) => v).map(([k, v]) => `<div class="kv"><b>${k}</b><div>${esc(v)}</div></div>`).join('');

  const links = [
    ...p.subjects.map((s) => `<span class="badge">${esc(s.name)}</span>`),
    ...p.knowledge_points.map((k) => `<a class="badge green" href="#/knowledge/${k.id}">${esc(k.name)}</a>`),
  ].join(' ') || '<span class="muted">无关联。</span>';

  const papers = p.papers.map((pp) => `<div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:5px 0"><b>${esc(pp.title)}</b> <span class="muted">${esc(pp.authors || '')} ${pp.year || ''}</span> <span class="badge gray">${esc(pp.reading_status)}</span> <button class="btn sm" data-action="paper-bibtex" data-id="${pp.id}">BibTeX</button></div>`).join('') || '<div class="muted">无文献。</div>';

  const records = p.records.map((rc) => `<div class="neighbor-row" style="border-bottom:1px solid var(--border);padding:5px 0"><span class="badge">${esc(rc.record_type)}</span> <b>${esc(rc.title)}</b> <span class="muted">${esc((rc.content || '').slice(0, 60))}</span> ${rc.formula_latex ? `<span class="formula" data-latex="${esc(rc.formula_latex)}"></span>` : ''}</div>`).join('') || '<div class="muted">无记录。</div>';

  view.innerHTML = `
    <a class="btn sm" href="#/research" style="margin-bottom:12px">← 返回科研工作台</a>
    <h1>${esc(p.title)}</h1>
    <p class="section-sub">${esc(p.description || '')}</p>
    <div class="card">${fields || '<div class="muted">尚未填写研究问题/假设/方法等。</div>'}
      <div class="kv"><b>关联学科 / 知识点</b><div class="pill-list" style="margin-top:4px">${links}</div></div>
      <div class="kv"><b>进度</b> ${Math.round(p.progress * 100)}% <span class="badge gray">${esc(p.status)}</span></div>
      <form data-form="edit-project" data-id="${esc(id)}" class="form-row" style="align-items:flex-end;margin-top:8px">
        <div><label>进度 0-100</label><input name="progress" type="number" min="0" max="100" value="${Math.round(p.progress * 100)}" /></div>
        <div><label>状态</label><select name="status">${['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'].map((s) => `<option value="${s}" ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <button class="btn primary" type="submit">保存</button>
      </form>
    </div>

    <div class="grid cols" style="margin-top:16px">
      <div class="card">
        <h3>文献（${p.papers.length}）</h3>
        ${papers}
        <form data-form="add-paper-openalex" data-id="${esc(id)}" class="form-row" style="align-items:flex-end;margin-top:10px">
          <div style="flex:2"><label>从 OpenAlex 按 DOI 导入（自动获取标题/作者/年份/摘要）</label><input name="doi" placeholder="10.xxxx/xxxxx" required /></div>
          <button class="btn" type="submit" style="flex:0 0 auto">OpenAlex 导入</button>
        </form>
        <form data-form="add-paper" data-id="${esc(id)}" style="margin-top:10px">
          <div class="muted" style="margin-bottom:6px">或手动录入文献</div>
          <label>标题</label><input name="title" required />
          <div class="form-row"><div><label>作者</label><input name="authors" /></div><div><label>年份</label><input name="year" type="number" /></div></div>
          <div class="form-row"><div><label>期刊</label><input name="journal" /></div><div><label>DOI</label><input name="doi" /></div></div>
          <button class="btn primary" type="submit" style="margin-top:8px">添加文献</button>
        </form>
      </div>
      <div class="card">
        <h3>记录（${p.records.length}）</h3>
        ${records}
        <form data-form="add-record" data-id="${esc(id)}" style="margin-top:10px">
          <label>标题</label><input name="title" required />
          <div class="form-row"><div><label>类型</label><select name="record_type">${['NOTE', 'EXPERIMENT', 'KNOWLEDGE_CARD', 'DATASET', 'PROBLEM'].map((t) => `<option value="${t}">${t}</option>`).join('')}</select></div><div><label>公式（LaTeX）</label><input name="formula_latex" /></div></div>
          <label>内容</label><textarea name="content" rows="2"></textarea>
          <button class="btn primary" type="submit" style="margin-top:8px">添加记录</button>
        </form>
      </div>
    </div>`;
  renderMath(view);
}

async function renderFocus() {
  const [tasks, active, courses] = await Promise.all([
    api('GET', '/focus-tasks'),
    api('GET', '/focus-tasks/active'),
    api('GET', '/courses'),
  ]);

  const taskTypeOptions = Object.entries(TASK_TYPE_ZH).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');

  const activeHtml = active
    ? `<div class="card">
        <h3>进行中</h3>
        <div style="text-align:center">
          <div class="muted">${esc(active.title)}</div>
          <div class="timer" id="timer">${fmtDur(active.remaining_seconds)}</div>
          <div class="timer-label">${badge(active.status)} · 计划 ${fmtDur(active.planned_duration_seconds)} · 已中断 ${active.interrupt_count} 次</div>
          <div class="actions" id="focus-controls"></div>
        </div>
      </div>`
    : `<div class="card"><h3>进行中</h3><div class="muted">当前没有进行中的番茄任务。在下方创建一个。</div></div>`;

  view.innerHTML = `
    <h1>专注 · 番茄时钟</h1>
    <p class="section-sub">以具体学习任务为单位，以知识掌握为最终目标</p>
    ${activeHtml}

    <div class="card" style="margin-top:16px">
      <h3>新建番茄任务</h3>
      <form data-form="create-task">
        <label>任务名称</label>
        <input name="title" placeholder="例如：学习牛顿第二定律" required />
        <div class="form-row">
          <div><label>时长（分钟）</label><input name="minutes" type="number" min="1" value="25" /></div>
          <div><label>任务类型</label><select name="task_type">${taskTypeOptions}</select></div>
        </div>
        <div class="form-row">
          <div><label>关联课程</label><select name="course_id" data-role="course-select"><option value="">（不关联）</option>${courses.map((c) => `<option value="${c.id}">${esc(c.title)}</option>`).join('')}</select></div>
          <div><label>关联章节</label><select name="chapter_id" data-role="chapter-select"><option value="">（不关联）</option></select></div>
          <div><label>关联知识点</label><select name="knowledge_point_id" data-role="kp-select"><option value="">（不关联）</option></select></div>
        </div>
        <div class="actions" style="margin-top:12px"><button class="btn primary" type="submit">创建任务</button></div>
      </form>
    </div>

    <h2>任务记录</h2>
    ${tasks.length ? `<div class="card"><table>
      <thead><tr><th>任务</th><th>类型</th><th>计划</th><th>实际</th><th>状态</th></tr></thead>
      <tbody>${tasks.map((t) => `<tr class="row-link" data-task="${t.id}">
        <td>${esc(t.title)}</td><td>${esc(TASK_TYPE_ZH[t.task_type] || t.task_type)}</td>
        <td>${fmtDur(t.planned_duration_seconds)}</td><td>${fmtDur(t.actual_duration_seconds)}</td>
        <td>${badge(t.status)}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="empty">还没有任务记录。</div>`}`;

  // Wire the timer + controls.
  if (active) {
    renderFocusControls(active);
    startTicking(active);
  }
  // Dependent selects: load chapters/kps for the selected course.
  await refreshDependentSelects();
}

function renderFocusControls(t) {
  const box = document.getElementById('focus-controls');
  if (!box) return;
  const btns = [];
  if (t.status === 'NOT_STARTED' || t.status === 'PAUSED' || t.status === 'INTERRUPTED') {
    const act = t.status === 'NOT_STARTED' ? 'start' : 'resume';
    btns.push(`<button class="btn primary" data-action="${act}" data-id="${t.id}">${t.status === 'NOT_STARTED' ? '开始' : '继续'}</button>`);
  }
  if (t.status === 'IN_PROGRESS') {
    btns.push(`<button class="btn" data-action="pause" data-id="${t.id}">暂停</button>`);
    btns.push(`<button class="btn" data-action="interrupt" data-id="${t.id}">中断</button>`);
    btns.push(`<button class="btn primary" data-action="complete" data-id="${t.id}">完成</button>`);
  }
  if (t.status === 'PAUSED' || t.status === 'INTERRUPTED') {
    btns.push(`<button class="btn primary" data-action="complete" data-id="${t.id}">标记完成</button>`);
    btns.push(`<button class="btn danger" data-action="abandon" data-id="${t.id}">放弃</button>`);
  }
  box.innerHTML = btns.join('');
}

function startTicking(t) {
  stopTicking();
  if (t.status !== 'IN_PROGRESS') return;
  const deadline = Date.now() + t.remaining_seconds * 1000;
  const el = document.getElementById('timer');
  ticking = setInterval(() => {
    const remain = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    if (el) el.textContent = fmtDur(remain);
    if (remain <= 0) { stopTicking(); if (el) el.textContent = '00:00'; }
  }, 250);
}

async function refreshDependentSelects() {
  const courseSel = document.querySelector('[data-role="course-select"]');
  const chapterSel = document.querySelector('[data-role="chapter-select"]');
  const kpSel = document.querySelector('[data-role="kp-select"]');
  if (!courseSel) return;
  const courseId = courseSel.value;
  if (!courseId) return;
  const detail = await api('GET', `/courses/${courseId}`);
  chapterSel.innerHTML = '<option value="">（不关联）</option>' + detail.chapters.map((ch) => `<option value="${ch.id}">${esc(ch.title)}</option>`).join('');
  kpSel.innerHTML = '<option value="">（不关联）</option>' + detail.knowledge_points.map((kp) => `<option value="${kp.id}">${esc(kp.name)}</option>`).join('');
}

async function renderSettings() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const isAndroidApp = /ScienceOSAndroid|;\s*wv\)/i.test(navigator.userAgent);
  let notifStatus = '';
  if (isAndroidApp && window.ScienceOSNative) {
    try { notifStatus = String(window.ScienceOSNative.notificationStatus() || ''); } catch { notifStatus = ''; }
  }
  const notifLabel = notifStatus === 'granted' ? '已开启' : notifStatus === 'denied' ? '未开启' : '未知';
  view.innerHTML = `
    <h1>设置</h1>
    <p class="section-sub">个性化与系统信息</p>
    <div class="card">
      <h3>外观</h3>
      <div class="form-row">
        <button class="btn ${current === 'dark' ? 'primary' : ''}" data-action="theme" data-theme="dark">深色</button>
        <button class="btn ${current === 'light' ? 'primary' : ''}" data-action="theme" data-theme="light">浅色</button>
      </div>
    </div>
    ${isAndroidApp ? `<div class="card" style="margin-top:16px">
      <h3>番茄钟通知</h3>
      <p class="muted">开启通知权限后，进行中的番茄钟会在系统通知栏显示任务与剩余时间；暂停、中断和完成时同步更新。</p>
      <div class="kv"><b>通知权限</b> ${esc(notifLabel)}</div>
      <div class="actions" style="justify-content:flex-start;margin-top:10px">
        <button class="btn primary" data-action="request-notification">请求通知权限</button>
        <button class="btn" data-action="open-notification-settings">系统通知设置</button>
      </div>
    </div>` : ''}
    <div class="card" style="margin-top:16px">
      <h3>关于 ScienceOS</h3>
      <div class="kv"><b>版本</b> 0.1.0（可运行 MVP）</div>
      <div class="kv"><b>当前实现</b> Node.js + TypeScript + Express + SQLite（替代 KMP/Ktor/PostgreSQL，详见 README）</div>
      <div class="kv"><b>数据</b> 本地 SQLite，学习事件追加式记录，支持重启恢复</div>
    </div>`;
}

function renderNotFound() {
  view.innerHTML = `<div class="empty">页面不存在。</div>`;
}

// ---------- helpers ----------
function tryParse(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

// ---------- form/action delegation ----------
view.addEventListener('submit', async (e) => {
  const form = e.target.closest('form');
  if (!form || !form.dataset.form) return;
  e.preventDefault();
  const fd = new FormData(form);
  const obj = Object.fromEntries(fd.entries());
  try {
    if (form.dataset.form === 'search') {
      renderSearchResults(typeof obj.q === 'string' ? obj.q.trim() : '');
      return;
    }
    if (form.dataset.form === 'create-course') {
      await api('POST', '/courses', {
        title: obj.title, subject: obj.subject || undefined,
        academic_level: obj.academic_level || undefined, description: obj.description || undefined,
        difficulty: obj.difficulty !== '' ? Number(obj.difficulty) : undefined,
      });
      toast('课程已创建');
    } else if (form.dataset.form === 'add-chapter') {
      await api('POST', `/courses/${form.dataset.course}/chapters`, { title: obj.title });
      toast('章节已添加');
    } else if (form.dataset.form === 'add-kp') {
      await api('POST', `/courses/${form.dataset.course}/knowledge-points`, {
        chapter_id: obj.chapter_id || undefined,
        name: obj.name,
        difficulty: obj.difficulty ? Number(obj.difficulty) : undefined,
        definition: obj.definition || undefined,
        formula_latex: obj.formula_latex || undefined,
      });
      toast('知识点已添加');
    } else if (form.dataset.form === 'edit-course') {
      const patch = {};
      if (obj.difficulty !== '') patch.difficulty = Number(obj.difficulty);
      if (obj.estimated_hours !== '') patch.estimated_hours = Number(obj.estimated_hours);
      if (obj.objectives !== undefined) patch.objectives = obj.objectives;
      await api('PATCH', `/courses/${form.dataset.course}`, patch);
      toast('课程信息已更新');
    } else if (form.dataset.form === 'import-course') {
      const res = await api('POST', '/imports', { url: obj.url });
      toast(res.isNew ? '课程已导入' : '该课程已存在，已为你返回');
    } else if (form.dataset.form === 'tutor') {
      const res = await api('POST', '/tutor', { question: obj.question, level: obj.level });
      renderTutorResult(res);
      return;
    } else if (form.dataset.form === 'generate-plan') {
      await api('POST', '/planner/generate', {
        available_minutes: Number(obj.available_minutes || 0),
        target_course_id: obj.target_course_id || undefined,
      });
      toast('计划已生成');
    } else if (form.dataset.form === 'add-review') {
      await api('POST', '/reviews', { knowledge_point_id: obj.knowledge_point_id });
      toast('已加入复习');
    } else if (form.dataset.form === 'create-card') {
      await api('POST', '/cards', {
        front: obj.front,
        back: obj.back,
        tags: splitTags(obj.tags),
        knowledge_point_id: obj.knowledge_point_id || undefined,
      });
      toast('卡片已创建');
    } else if (form.dataset.form === 'from-kp-card') {
      if (!obj.knowledge_point_id) { toast('请选择知识点', true); return; }
      await api('POST', `/cards/from-kp/${obj.knowledge_point_id}`);
      toast('已从知识点生成卡片');
    } else if (form.dataset.form === 'create-note') {
      await api('POST', '/notes', {
        title: obj.title,
        content: obj.content || '',
        tags: splitTags(obj.tags),
        knowledge_point_id: obj.knowledge_point_id || undefined,
      });
      toast('笔记已创建');
    } else if (form.dataset.form === 'edit-note') {
      await api('PATCH', `/notes/${form.dataset.id}`, {
        title: obj.title,
        content: obj.content || '',
        tags: splitTags(obj.tags),
        knowledge_point_id: obj.knowledge_point_id || null,
      });
      toast('笔记已更新');
    } else if (form.dataset.form === 'create-project') {
      await api('POST', '/research/projects', {
        title: obj.title,
        research_question: obj.research_question || undefined,
        subject_ids: fd.getAll('subject'),
        knowledge_point_ids: fd.getAll('knowledge_point'),
      });
      toast('项目已创建');
    } else if (form.dataset.form === 'add-paper') {
      await api('POST', `/research/projects/${form.dataset.id}/papers`, {
        title: obj.title, authors: obj.authors || undefined,
        year: obj.year ? Number(obj.year) : undefined,
        journal: obj.journal || undefined, doi: obj.doi || undefined,
      });
      toast('文献已添加');
    } else if (form.dataset.form === 'add-paper-openalex') {
      await api('POST', `/research/projects/${form.dataset.id}/papers/openalex`, { doi: obj.doi });
      toast('已从 OpenAlex 导入文献');
    } else if (form.dataset.form === 'add-record') {
      await api('POST', `/research/projects/${form.dataset.id}/records`, {
        title: obj.title, record_type: obj.record_type,
        content: obj.content || undefined, formula_latex: obj.formula_latex || undefined,
      });
      toast('记录已添加');
    } else if (form.dataset.form === 'edit-project') {
      await api('PATCH', `/research/projects/${form.dataset.id}`, {
        progress: obj.progress !== '' ? Number(obj.progress) / 100 : undefined,
        status: obj.status,
      });
      toast('项目已更新');
    } else if (form.dataset.form === 'create-task') {
      await api('POST', '/focus-tasks', {
        title: obj.title,
        planned_duration_seconds: Math.round(Number(obj.minutes || 25) * 60),
        task_type: obj.task_type || undefined,
        course_id: obj.course_id || undefined,
        chapter_id: obj.chapter_id || undefined,
        knowledge_point_id: obj.knowledge_point_id || undefined,
      });
      toast('番茄任务已创建');
    }
    render();
  } catch (err) {
    toast(err.message, true);
  }
});

view.addEventListener('change', (e) => {
  if (e.target.matches('[data-role="course-select"]')) {
    refreshDependentSelects().catch((err) => toast(err.message, true));
  } else if (e.target.matches('#bili-page')) {
    const page = Number(e.target.value);
    const found = biliEmbedUrls.find((u) => u.page === page);
    const iframe = document.getElementById('bili-player');
    if (found && found.url && iframe) iframe.src = found.url;
  }
});

view.addEventListener('click', async (e) => {
  const nav = e.target.closest('[data-nav]');
  if (nav) { location.hash = '#' + nav.dataset.nav; return; }

  const themeBtn = e.target.closest('[data-action="theme"]');
  if (themeBtn) { applyTheme(themeBtn.dataset.theme); render(); return; }

  const taskRow = e.target.closest('[data-task]');
  if (taskRow) { selectTask(taskRow.dataset.task); return; }

  const actionBtn = e.target.closest('[data-action]');
  if (actionBtn) {
    const id = actionBtn.dataset.id;
    const action = actionBtn.dataset.action;
    if (action === 'graph-node' || action === 'graph-path') {
      const sel = document.getElementById('graph-course');
      const vid = sel ? sel.value : null;
      if (vid) {
        location.hash = action === 'graph-node' ? `#/graph/node/course/${vid}` : `#/graph/path/${vid}`;
      }
      return;
    }
    try {
      if (action === 'request-notification') {
        const bridge = window.ScienceOSNative;
        if (!bridge || typeof bridge.requestNotificationPermission !== 'function') {
          toast('当前环境不支持原生通知', true);
          return;
        }
        bridge.requestNotificationPermission();
        toast('已请求通知权限，请在系统弹窗中允许');
        setTimeout(() => { if (location.hash === '#/settings') render(); }, 900);
        return;
      }
      if (action === 'open-notification-settings') {
        const bridge = window.ScienceOSNative;
        if (!bridge || typeof bridge.openNotificationSettings !== 'function') {
          toast('当前环境不支持原生通知设置', true);
          return;
        }
        bridge.openNotificationSettings();
        return;
      }
      if (action === 'analyze-course') {
        const job = await api('POST', `/imports/${id}/analyze`);
        location.hash = '#/analyze/' + job.id;
        return;
      }
      if (action === 'match-accept') { await api('PATCH', `/knowledge-matches/${id}`, { status: 'ACCEPTED' }); render(); return; }
      if (action === 'match-reject') { await api('PATCH', `/knowledge-matches/${id}`, { status: 'REJECTED' }); render(); return; }
      if (action === 'task-done') { await api('POST', `/planner/tasks/${id}/complete`); render(); return; }
      if (action === 'review-rate') {
        const kp = actionBtn.dataset.kp;
        const rating = Number(actionBtn.dataset.r);
        await api('POST', `/reviews/${kp}/review`, { rating });
        render();
        return;
      }
      if (action === 'set-goal') {
        const goal = Number((document.getElementById('goal-input') || {}).value || 30);
        await api('PATCH', '/gamification/settings', { daily_goal_minutes: goal });
        toast('每日目标已更新');
        render();
        return;
      }
      if (action === 'streak-freeze') { await api('POST', '/gamification/streak-freeze'); toast('已冻结连续学习（保护）'); render(); return; }
      if (action === 'gamify-toggle') {
        const ov = await api('GET', '/gamification/overview');
        await api('PATCH', '/gamification/settings', { gamification_enabled: !ov.stats.gamification_enabled });
        render();
        return;
      }
      if (action === 'gen-notifications') { await api('GET', '/notifications/due'); toast('已生成到期提醒'); render(); return; }
      if (action === 'notif-read') { await api('PATCH', `/notifications/${id}`, { status: 'READ' }); render(); return; }
      if (action === 'notif-dismiss') { await api('PATCH', `/notifications/${id}`, { status: 'DISMISSED' }); render(); return; }
      if (action === 'paper-bibtex') {
        const r = await api('GET', `/research/papers/${id}/bibtex`);
        downloadText('scienceos-paper.bib', r.bibtex || '', 'text/plain;charset=utf-8');
        toast('已生成 BibTeX');
        return;
      }
      if (action === 'bibtex-all') {
        const r = await api('GET', '/research/biblio');
        downloadText('scienceos-library.bib', r.bibtex || '', 'text/plain;charset=utf-8');
        toast(`已准备 ${r.count} 条 BibTeX`);
        return;
      }
      if (action === 'card-rate') {
        await api('POST', `/cards/${id}/review`, { rating: Number(actionBtn.dataset.rating) });
        render();
        return;
      }
      if (action === 'card-delete') {
        await api('DELETE', `/cards/${id}`);
        toast('卡片已删除');
        render();
        return;
      }
      if (action === 'export-notes') {
        const res = await fetch(API + '/notes/export/markdown');
        if (!res.ok) throw new Error('导出失败');
        const text = await res.text();
        downloadText('scienceos-notes.md', text, 'text/markdown;charset=utf-8');
        toast('已准备 Markdown 导出');
        return;
      }
      if (action === 'note-delete') {
        if (!confirm('确定删除这篇笔记？删除后其他笔记中的链接会变为未解析。')) return;
        await api('DELETE', `/notes/${id}`);
        toast('笔记已删除');
        location.hash = '#/notes';
        return;
      }
      if (action === 'start') await api('POST', `/focus-tasks/${id}/start`);
      else if (action === 'pause') await api('POST', `/focus-tasks/${id}/pause`);
      else if (action === 'resume') await api('POST', `/focus-tasks/${id}/resume`);
      else if (action === 'complete') await api('POST', `/focus-tasks/${id}/complete`, {});
      else if (action === 'interrupt') await api('POST', `/focus-tasks/${id}/interrupt`, { reason: 'manual' });
      else if (action === 'abandon') await api('POST', `/focus-tasks/${id}/abandon`);
      render();
    } catch (err) {
      toast(err.message, true);
    }
  }
});

async function selectTask(id) {
  // Clicking a task row starts/resumes it for convenience.
  try {
    const t = await api('GET', `/focus-tasks/${id}`);
    if (t.status === 'NOT_STARTED') await api('POST', `/focus-tasks/${id}/start`);
    else if (t.status === 'PAUSED' || t.status === 'INTERRUPTED') await api('POST', `/focus-tasks/${id}/resume`);
    render();
  } catch (err) {
    toast(err.message, true);
  }
}

// ---------- boot ----------
async function boot() {
  initTheme();
  initMobileNav();
  try {
    await api('GET', '/health');
    connStatus.textContent = '已连接';
    connStatus.classList.add('ok');
  } catch {
    connStatus.textContent = '连接失败';
  }
  window.addEventListener('hashchange', render);
  await render();
}

// 移动端抽屉导航：汉堡开合、点链接/遮罩关闭
function initMobileNav() {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('backdrop');
  const menuBtn = document.getElementById('menu-btn');
  if (!sidebar || !backdrop || !menuBtn) return;
  const close = () => { sidebar.classList.remove('open'); backdrop.hidden = true; };
  const open = () => { sidebar.classList.add('open'); backdrop.hidden = false; };
  menuBtn.addEventListener('click', () => { sidebar.classList.contains('open') ? close() : open(); });
  backdrop.addEventListener('click', close);
  sidebar.querySelectorAll('a').forEach((a) => a.addEventListener('click', close));
}

boot();
