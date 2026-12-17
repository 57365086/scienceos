// ScienceOS database migrations. Versioned, idempotent, applied in order and
// recorded in schema_migrations. Never edit an already-shipped migration; add a new one.

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

// v1: Phase 1 baseline tables + indexes.
const V1_BASELINE: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id           TEXT PRIMARY KEY,
    username     TEXT NOT NULL UNIQUE,
    display_name TEXT,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    version      INTEGER NOT NULL DEFAULT 1
  )`,

  `CREATE TABLE IF NOT EXISTS subjects (
    id      TEXT PRIMARY KEY,
    code    TEXT NOT NULL UNIQUE,
    name    TEXT NOT NULL,
    name_en TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS courses (
    id               TEXT PRIMARY KEY,
    subject_id       TEXT REFERENCES subjects(id) ON DELETE SET NULL,
    title            TEXT NOT NULL,
    description      TEXT,
    academic_level   TEXT,
    status           TEXT NOT NULL DEFAULT 'ACTIVE',
    content_coverage REAL,
    review_status    TEXT NOT NULL DEFAULT 'DRAFT',
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL,
    version          INTEGER NOT NULL DEFAULT 1
  )`,

  `CREATE TABLE IF NOT EXISTS chapters (
    id         TEXT PRIMARY KEY,
    course_id  TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    position   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS knowledge_points (
    id                    TEXT PRIMARY KEY,
    course_id             TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    chapter_id            TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    name                  TEXT NOT NULL,
    name_en               TEXT,
    subject_id            TEXT REFERENCES subjects(id) ON DELETE SET NULL,
    academic_level        TEXT,
    difficulty            INTEGER,
    definition            TEXT,
    formula_latex         TEXT,
    variables_json        TEXT,
    units_json            TEXT,
    derivation            TEXT,
    proof                 TEXT,
    example               TEXT,
    exercise              TEXT,
    application           TEXT,
    prerequisites_json    TEXT,
    next_knowledge_json   TEXT,
    cross_discipline_json TEXT,
    common_mistakes       TEXT,
    references_json       TEXT,
    expected_minutes      INTEGER,
    content_version       INTEGER NOT NULL DEFAULT 1,
    review_status         TEXT NOT NULL DEFAULT 'DRAFT',
    created_at            TEXT NOT NULL,
    updated_at            TEXT NOT NULL,
    version               INTEGER NOT NULL DEFAULT 1
  )`,

  `CREATE TABLE IF NOT EXISTS focus_tasks (
    id                      TEXT PRIMARY KEY,
    user_id                 TEXT NOT NULL REFERENCES users(id),
    course_id               TEXT REFERENCES courses(id) ON DELETE SET NULL,
    chapter_id              TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    knowledge_point_id      TEXT REFERENCES knowledge_points(id) ON DELETE SET NULL,
    task_type               TEXT NOT NULL DEFAULT 'CONCEPT_LEARNING',
    title                   TEXT NOT NULL,
    planned_duration_seconds INTEGER NOT NULL,
    actual_duration_seconds  INTEGER NOT NULL DEFAULT 0,
    status                  TEXT NOT NULL DEFAULT 'NOT_STARTED',
    started_at              TEXT,
    paused_at               TEXT,
    last_resumed_at         TEXT,
    accumulated_seconds     INTEGER NOT NULL DEFAULT 0,
    interrupt_count         INTEGER NOT NULL DEFAULT 0,
    completed_at            TEXT,
    completion_notes        TEXT,
    created_at              TEXT NOT NULL,
    updated_at              TEXT NOT NULL,
    version                 INTEGER NOT NULL DEFAULT 1
  )`,

  `CREATE TABLE IF NOT EXISTS focus_sessions (
    id               TEXT PRIMARY KEY,
    task_id          TEXT NOT NULL REFERENCES focus_tasks(id) ON DELETE CASCADE,
    started_at       TEXT NOT NULL,
    ended_at         TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL,
    outcome          TEXT NOT NULL DEFAULT 'COMPLETED'
  )`,

  `CREATE TABLE IF NOT EXISTS focus_interruptions (
    id         TEXT PRIMARY KEY,
    task_id    TEXT NOT NULL REFERENCES focus_tasks(id) ON DELETE CASCADE,
    reason     TEXT,
    occurred_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS learning_events (
    id                 TEXT PRIMARY KEY,
    user_id            TEXT NOT NULL REFERENCES users(id),
    event_type         TEXT NOT NULL,
    course_id          TEXT,
    chapter_id         TEXT,
    knowledge_point_id TEXT,
    focus_task_id      TEXT,
    duration_seconds   INTEGER,
    xp                 INTEGER NOT NULL DEFAULT 0,
    created_at         TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS app_state (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE INDEX IF NOT EXISTS idx_chapters_course ON chapters(course_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_kp_course ON knowledge_points(course_id)`,
  `CREATE INDEX IF NOT EXISTS idx_kp_chapter ON knowledge_points(chapter_id)`,
  `CREATE INDEX IF NOT EXISTS idx_focus_user_status ON focus_tasks(user_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_focus_sessions_task ON focus_sessions(task_id)`,
  `CREATE INDEX IF NOT EXISTS idx_events_user_time ON learning_events(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_events_type ON learning_events(event_type)`
];

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'phase1-baseline',
    statements: V1_BASELINE,
  },
  {
    version: 2,
    name: 'phase2-curriculum-and-knowledge-standard',
    statements: [
      // --- course curriculum metadata ---
      `ALTER TABLE courses ADD COLUMN category TEXT`,
      `ALTER TABLE courses ADD COLUMN kind TEXT NOT NULL DEFAULT 'USER'`,
      `ALTER TABLE courses ADD COLUMN objectives TEXT`,
      `ALTER TABLE courses ADD COLUMN prerequisites_json TEXT`,
      `ALTER TABLE courses ADD COLUMN estimated_hours INTEGER`,
      `ALTER TABLE courses ADD COLUMN difficulty INTEGER`,

      // --- knowledge point standard structure (PART 4) ---
      `ALTER TABLE knowledge_points ADD COLUMN rigorous_definition TEXT`,
      `ALTER TABLE knowledge_points ADD COLUMN conditions TEXT`,
      `ALTER TABLE knowledge_points ADD COLUMN physics_meaning TEXT`,
      `ALTER TABLE knowledge_points ADD COLUMN chemistry_meaning TEXT`,
      `ALTER TABLE knowledge_points ADD COLUMN dimension TEXT`,
      `ALTER TABLE knowledge_points ADD COLUMN textbooks_json TEXT`,

      `CREATE INDEX IF NOT EXISTS idx_courses_subject ON courses(subject_id)`,
      `CREATE INDEX IF NOT EXISTS idx_courses_category ON courses(category)`
    ],
  },
  {
    version: 3,
    name: 'phase3-knowledge-graph',
    statements: [
      `CREATE TABLE IF NOT EXISTS graph_edges (
        id                  TEXT PRIMARY KEY,
        source_type         TEXT NOT NULL,
        source_id           TEXT NOT NULL,
        target_type         TEXT NOT NULL,
        target_id           TEXT NOT NULL,
        relation_type       TEXT NOT NULL,
        explanation         TEXT,
        confidence          TEXT NOT NULL DEFAULT 'MEDIUM',
        evidence            TEXT,
        verification_status TEXT NOT NULL DEFAULT 'DRAFT',
        created_at          TEXT NOT NULL,
        updated_at          TEXT NOT NULL,
        version             INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE INDEX IF NOT EXISTS idx_graph_source ON graph_edges(source_type, source_id)`,
      `CREATE INDEX IF NOT EXISTS idx_graph_target ON graph_edges(target_type, target_id)`,
      `CREATE INDEX IF NOT EXISTS idx_graph_relation ON graph_edges(relation_type)`
    ],
  },
  {
    version: 4,
    name: 'phase5-external-courses',
    statements: [
      `CREATE TABLE IF NOT EXISTS external_courses (
        id            TEXT PRIMARY KEY,
        provider      TEXT NOT NULL DEFAULT 'bilibili',
        source_url    TEXT NOT NULL,
        external_id   TEXT NOT NULL,
        title         TEXT,
        description   TEXT,
        cover_url     TEXT,
        author        TEXT,
        total_pages   INTEGER NOT NULL DEFAULT 1,
        status        TEXT NOT NULL DEFAULT 'IMPORTED',
        embed_allowed INTEGER NOT NULL DEFAULT 1,
        meta_json     TEXT,
        import_error  TEXT,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL,
        version       INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE TABLE IF NOT EXISTS external_videos (
        id                  TEXT PRIMARY KEY,
        external_course_id  TEXT NOT NULL REFERENCES external_courses(id) ON DELETE CASCADE,
        page                INTEGER NOT NULL DEFAULT 1,
        title               TEXT,
        cid                 TEXT,
        duration_seconds    INTEGER,
        position            INTEGER NOT NULL DEFAULT 0,
        created_at          TEXT NOT NULL,
        updated_at          TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uniq_ext_course ON external_courses(provider, external_id)`,
      `CREATE INDEX IF NOT EXISTS idx_ext_video_course ON external_videos(external_course_id, position)`
    ],
  },
  {
    version: 5,
    name: 'phase6-auto-course-intelligence',
    statements: [
      `CREATE TABLE IF NOT EXISTS course_import_jobs (
        id                   TEXT PRIMARY KEY,
        external_course_id   TEXT REFERENCES external_courses(id) ON DELETE CASCADE,
        status               TEXT NOT NULL DEFAULT 'PENDING',
        current_stage        TEXT,
        error_message        TEXT,
        progress             REAL NOT NULL DEFAULT 0,
        result_json          TEXT,
        created_at           TEXT NOT NULL,
        updated_at           TEXT NOT NULL,
        version              INTEGER NOT NULL DEFAULT 1
      )`,

      `CREATE TABLE IF NOT EXISTS course_import_logs (
        id         TEXT PRIMARY KEY,
        job_id     TEXT NOT NULL REFERENCES course_import_jobs(id) ON DELETE CASCADE,
        stage      TEXT NOT NULL,
        message    TEXT,
        level      TEXT NOT NULL DEFAULT 'INFO',
        created_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS course_content_analyses (
        id         TEXT PRIMARY KEY,
        job_id     TEXT NOT NULL REFERENCES course_import_jobs(id) ON DELETE CASCADE,
        source     TEXT NOT NULL,
        snippet    TEXT,
        created_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS course_concept_extractions (
        id          TEXT PRIMARY KEY,
        job_id      TEXT NOT NULL REFERENCES course_import_jobs(id) ON DELETE CASCADE,
        analysis_id TEXT REFERENCES course_content_analyses(id) ON DELETE CASCADE,
        concept     TEXT NOT NULL,
        evidence    TEXT,
        created_at  TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS course_knowledge_matches (
        id            TEXT PRIMARY KEY,
        job_id        TEXT NOT NULL REFERENCES course_import_jobs(id) ON DELETE CASCADE,
        extraction_id TEXT REFERENCES course_concept_extractions(id) ON DELETE CASCADE,
        matched_type  TEXT NOT NULL,
        matched_id    TEXT,
        matched_name  TEXT NOT NULL,
        confidence    TEXT NOT NULL DEFAULT 'LOW',
        status        TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS course_textbook_matches (
        id            TEXT PRIMARY KEY,
        job_id        TEXT NOT NULL REFERENCES course_import_jobs(id) ON DELETE CASCADE,
        textbook_title TEXT,
        matched_name  TEXT,
        status        TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
        created_at    TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS course_exercise_matches (
        id            TEXT PRIMARY KEY,
        job_id        TEXT NOT NULL REFERENCES course_import_jobs(id) ON DELETE CASCADE,
        exercise_ref  TEXT,
        matched_name  TEXT,
        status        TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
        created_at    TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS course_learning_plans (
        id              TEXT PRIMARY KEY,
        job_id          TEXT NOT NULL REFERENCES course_import_jobs(id) ON DELETE CASCADE,
        target_course_id TEXT,
        steps_json      TEXT,
        created_at      TEXT NOT NULL
      )`,

      `CREATE INDEX IF NOT EXISTS idx_import_jobs_ext ON course_import_jobs(external_course_id)`,
      `CREATE INDEX IF NOT EXISTS idx_import_logs_job ON course_import_logs(job_id)`,
      `CREATE INDEX IF NOT EXISTS idx_knowledge_match_job ON course_knowledge_matches(job_id)`
    ],
  },
  {
    version: 6,
    name: 'phase7-ai-gateway',
    statements: [
      `CREATE TABLE IF NOT EXISTS ai_calls (
        id                 TEXT PRIMARY KEY,
        provider           TEXT NOT NULL,
        model              TEXT,
        status             TEXT NOT NULL,
        input_summary      TEXT,
        output_summary     TEXT,
        prompt_tokens      INTEGER,
        completion_tokens  INTEGER,
        latency_ms         INTEGER,
        error              TEXT,
        created_at         TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ai_calls_time ON ai_calls(created_at)`
    ],
  },
  {
    version: 7,
    name: 'phase8-learning-planner-and-review',
    statements: [
      `CREATE TABLE IF NOT EXISTS review_items (
        id                  TEXT PRIMARY KEY,
        user_id             TEXT NOT NULL REFERENCES users(id),
        knowledge_point_id  TEXT NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
        course_id           TEXT REFERENCES courses(id) ON DELETE SET NULL,
        stability_days      REAL NOT NULL DEFAULT 1,
        difficulty          REAL NOT NULL DEFAULT 5,
        retrievability      REAL NOT NULL DEFAULT 1,
        last_review         TEXT,
        next_review         TEXT,
        review_count        INTEGER NOT NULL DEFAULT 0,
        review_history_json TEXT,
        mastery_json        TEXT,
        created_at          TEXT NOT NULL,
        updated_at          TEXT NOT NULL,
        version             INTEGER NOT NULL DEFAULT 1,
        UNIQUE(user_id, knowledge_point_id)
      )`,

      `CREATE TABLE IF NOT EXISTS learning_plans (
        id                TEXT PRIMARY KEY,
        user_id           TEXT NOT NULL REFERENCES users(id),
        plan_date         TEXT NOT NULL,
        available_minutes INTEGER NOT NULL,
        status            TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at        TEXT NOT NULL,
        updated_at        TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS learning_plan_tasks (
        id                TEXT PRIMARY KEY,
        plan_id           TEXT NOT NULL REFERENCES learning_plans(id) ON DELETE CASCADE,
        task_type         TEXT NOT NULL,
        ref_type          TEXT,
        ref_id            TEXT,
        title             TEXT NOT NULL,
        estimated_minutes INTEGER NOT NULL,
        priority          INTEGER NOT NULL DEFAULT 0,
        priority_reason   TEXT,
        status            TEXT NOT NULL DEFAULT 'PENDING',
        position          INTEGER NOT NULL DEFAULT 0,
        created_at        TEXT NOT NULL
      )`,

      `CREATE INDEX IF NOT EXISTS idx_review_user_next ON review_items(user_id, next_review)`,
      `CREATE INDEX IF NOT EXISTS idx_plan_user_date ON learning_plans(user_id, plan_date)`,
      `CREATE INDEX IF NOT EXISTS idx_plan_task_plan ON learning_plan_tasks(plan_id, position)`
    ],
  },
  {
    version: 8,
    name: 'phase9-gamification-and-notifications',
    statements: [
      `CREATE TABLE IF NOT EXISTS user_stats (
        user_id                 TEXT PRIMARY KEY REFERENCES users(id),
        xp_total                INTEGER NOT NULL DEFAULT 0,
        level                   INTEGER NOT NULL DEFAULT 1,
        streak_current          INTEGER NOT NULL DEFAULT 0,
        streak_best             INTEGER NOT NULL DEFAULT 0,
        streak_protection_used  INTEGER NOT NULL DEFAULT 0,
        streak_frozen_until     TEXT,
        daily_goal_minutes      INTEGER NOT NULL DEFAULT 30,
        gamification_enabled    INTEGER NOT NULL DEFAULT 1,
        busy_until              TEXT,
        vacation_until          TEXT,
        last_activity_date      TEXT,
        heatmap_json            TEXT,
        updated_at              TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS xp_transactions (
        id          TEXT PRIMARY KEY,
        user_id     TEXT NOT NULL REFERENCES users(id),
        amount      INTEGER NOT NULL,
        reason      TEXT NOT NULL,
        source_type TEXT NOT NULL,
        source_id   TEXT NOT NULL,
        created_at  TEXT NOT NULL
      )`,

      `CREATE UNIQUE INDEX IF NOT EXISTS uniq_xp_source ON xp_transactions(user_id, source_type, source_id)`,

      `CREATE TABLE IF NOT EXISTS subject_stats (
        user_id    TEXT NOT NULL REFERENCES users(id),
        subject_id TEXT NOT NULL REFERENCES subjects(id),
        xp         INTEGER NOT NULL DEFAULT 0,
        level      INTEGER NOT NULL DEFAULT 1,
        PRIMARY KEY (user_id, subject_id)
      )`,

      `CREATE TABLE IF NOT EXISTS achievements (
        id          TEXT PRIMARY KEY,
        code        TEXT NOT NULL UNIQUE,
        title       TEXT NOT NULL,
        description TEXT NOT NULL,
        criterion    TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS user_achievements (
        user_id        TEXT NOT NULL REFERENCES users(id),
        achievement_id TEXT NOT NULL REFERENCES achievements(id),
        unlocked_at    TEXT NOT NULL,
        PRIMARY KEY (user_id, achievement_id)
      )`,

      `CREATE TABLE IF NOT EXISTS notifications (
        id          TEXT PRIMARY KEY,
        user_id     TEXT NOT NULL REFERENCES users(id),
        type        TEXT NOT NULL,
        title       TEXT NOT NULL,
        body        TEXT,
        action_type TEXT,
        action_ref  TEXT,
        status      TEXT NOT NULL DEFAULT 'UNREAD',
        created_at  TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS notification_preferences (
        user_id               TEXT PRIMARY KEY REFERENCES users(id),
        daily_reminder        INTEGER NOT NULL DEFAULT 1,
        review_reminder       INTEGER NOT NULL DEFAULT 1,
        streak_reminder       INTEGER NOT NULL DEFAULT 1,
        achievement_reminder  INTEGER NOT NULL DEFAULT 1,
        quiet_start           TEXT,
        quiet_end             TEXT,
        dnd                   INTEGER NOT NULL DEFAULT 0,
        rest_days_json        TEXT
      )`,

      `CREATE INDEX IF NOT EXISTS idx_xp_user_time ON xp_transactions(user_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, status)`
    ],
  },
  {
    version: 9,
    name: 'phase10-research-workspace',
    statements: [
      `CREATE TABLE IF NOT EXISTS research_projects (
        id                      TEXT PRIMARY KEY,
        user_id                 TEXT NOT NULL REFERENCES users(id),
        title                   TEXT NOT NULL,
        description             TEXT,
        research_question       TEXT,
        hypothesis              TEXT,
        method                  TEXT,
        results                 TEXT,
        conclusion              TEXT,
        status                  TEXT NOT NULL DEFAULT 'ACTIVE',
        progress                REAL NOT NULL DEFAULT 0,
        subject_ids_json        TEXT,
        knowledge_point_ids_json TEXT,
        created_at              TEXT NOT NULL,
        updated_at              TEXT NOT NULL,
        version                 INTEGER NOT NULL DEFAULT 1
      )`,

      `CREATE TABLE IF NOT EXISTS research_papers (
        id             TEXT PRIMARY KEY,
        user_id        TEXT NOT NULL REFERENCES users(id),
        project_id     TEXT REFERENCES research_projects(id) ON DELETE SET NULL,
        title          TEXT NOT NULL,
        authors        TEXT,
        year           INTEGER,
        journal        TEXT,
        doi            TEXT,
        url            TEXT,
        bibtex         TEXT,
        abstract       TEXT,
        reading_status TEXT NOT NULL DEFAULT 'TODO',
        tags_json      TEXT,
        created_at     TEXT NOT NULL,
        updated_at     TEXT NOT NULL,
        version        INTEGER NOT NULL DEFAULT 1
      )`,

      `CREATE TABLE IF NOT EXISTS research_records (
        id                      TEXT PRIMARY KEY,
        user_id                 TEXT NOT NULL REFERENCES users(id),
        project_id              TEXT REFERENCES research_projects(id) ON DELETE CASCADE,
        paper_id                TEXT REFERENCES research_papers(id) ON DELETE SET NULL,
        record_type             TEXT NOT NULL DEFAULT 'NOTE',
        title                   TEXT NOT NULL,
        content                 TEXT,
        formula_latex           TEXT,
        data_json               TEXT,
        knowledge_point_ids_json TEXT,
        created_at              TEXT NOT NULL,
        updated_at              TEXT NOT NULL,
        version                 INTEGER NOT NULL DEFAULT 1
      )`,

      `CREATE INDEX IF NOT EXISTS idx_research_project_user ON research_projects(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_research_paper_project ON research_papers(project_id)`,
      `CREATE INDEX IF NOT EXISTS idx_research_record_project ON research_records(project_id)`
    ],
  },
  {
    version: 10,
    name: 'textbook-library',
    statements: [
      `CREATE TABLE IF NOT EXISTS textbooks (
        id          TEXT PRIMARY KEY,
        title       TEXT NOT NULL,
        author      TEXT,
        publisher   TEXT,
        isbn        TEXT,
        official_url TEXT,
        license     TEXT,
        access_type TEXT NOT NULL DEFAULT 'OPEN',
        subject_code TEXT,
        course_title TEXT,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL,
        version     INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE INDEX IF NOT EXISTS idx_textbook_subject ON textbooks(subject_code)`,
      `CREATE INDEX IF NOT EXISTS idx_textbook_course ON textbooks(course_title)`
    ],
  },
  {
    version: 11,
    name: 'flashcards-sm2',
    statements: [
      `CREATE TABLE IF NOT EXISTS flashcards (
        id                  TEXT PRIMARY KEY,
        user_id             TEXT NOT NULL REFERENCES users(id),
        knowledge_point_id  TEXT REFERENCES knowledge_points(id) ON DELETE SET NULL,
        course_id           TEXT REFERENCES courses(id) ON DELETE SET NULL,
        front               TEXT NOT NULL,
        back                TEXT NOT NULL,
        tags_json           TEXT,
        ease_factor         REAL NOT NULL DEFAULT 2.5,
        interval_days       REAL NOT NULL DEFAULT 0,
        repetitions         INTEGER NOT NULL DEFAULT 0,
        lapses              INTEGER NOT NULL DEFAULT 0,
        review_count        INTEGER NOT NULL DEFAULT 0,
        due_at              TEXT NOT NULL,
        last_reviewed_at    TEXT,
        review_history_json TEXT,
        created_at          TEXT NOT NULL,
        updated_at          TEXT NOT NULL,
        version             INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE INDEX IF NOT EXISTS idx_flashcards_user_due ON flashcards(user_id, due_at)`,
      `CREATE INDEX IF NOT EXISTS idx_flashcards_kp ON flashcards(knowledge_point_id)`
    ],
  },
  {
    version: 12,
    name: 'markdown-notes-wikilinks',
    statements: [
      `CREATE TABLE IF NOT EXISTS notes (
        id                  TEXT PRIMARY KEY,
        user_id             TEXT NOT NULL REFERENCES users(id),
        title               TEXT NOT NULL,
        content             TEXT NOT NULL,
        tags_json           TEXT,
        knowledge_point_id  TEXT REFERENCES knowledge_points(id) ON DELETE SET NULL,
        course_id           TEXT REFERENCES courses(id) ON DELETE SET NULL,
        created_at          TEXT NOT NULL,
        updated_at          TEXT NOT NULL,
        version             INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE TABLE IF NOT EXISTS note_links (
        id              TEXT PRIMARY KEY,
        source_note_id  TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        target_note_id  TEXT REFERENCES notes(id) ON DELETE SET NULL,
        target_title    TEXT NOT NULL,
        created_at      TEXT NOT NULL,
        UNIQUE(source_note_id, target_title)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_notes_user_updated ON notes(user_id, updated_at)`,
      `CREATE INDEX IF NOT EXISTS idx_note_links_target ON note_links(target_note_id)`,
      `CREATE INDEX IF NOT EXISTS idx_note_links_title ON note_links(target_title)`
    ],
  },
];
