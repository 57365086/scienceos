// ScienceOS shared domain types (Phase 1 MVP).
// These mirror the SQL schema; JSON columns are stored as text and parsed here.

export type AcademicLevel =
  | 'BASIC'
  | 'HIGH_SCHOOL'
  | 'UNDERGRAD'
  | 'ADVANCED_UNDERGRAD'
  | 'MASTER'
  | 'PHD'
  | 'FRONTIER';

export type ReviewStatus = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export type CourseKind = 'USER' | 'CURRICULUM' | 'EXTERNAL';

export type FocusTaskStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'INTERRUPTED'
  | 'COMPLETED'
  | 'ABANDONED';

export type FocusTaskType =
  | 'READING'
  | 'CONCEPT_LEARNING'
  | 'PROBLEM_SOLVING'
  | 'MATHEMATICAL_PROOF'
  | 'PHYSICAL_DERIVATION'
  | 'CHEMICAL_MECHANISM'
  | 'EXAMINATION'
  | 'RESEARCH'
  | 'REVIEW'
  | 'SUMMARY';

export interface User {
  id: string;
  username: string;
  display_name: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  name_en: string | null;
}

export interface Course {
  id: string;
  subject_id: string | null;
  title: string;
  description: string | null;
  academic_level: AcademicLevel | null;
  status: string;
  content_coverage: number | null;
  review_status: ReviewStatus;
  category: string | null;
  kind: CourseKind;
  objectives: string | null;
  prerequisites_json: string | null;
  estimated_hours: number | null;
  difficulty: number | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface Chapter {
  id: string;
  course_id: string;
  title: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface KnowledgePoint {
  id: string;
  course_id: string;
  chapter_id: string | null;
  name: string;
  name_en: string | null;
  subject_id: string | null;
  academic_level: AcademicLevel | null;
  difficulty: number | null;
  definition: string | null;
  formula_latex: string | null;
  variables_json: string | null;
  units_json: string | null;
  derivation: string | null;
  proof: string | null;
  example: string | null;
  exercise: string | null;
  application: string | null;
  prerequisites_json: string | null;
  next_knowledge_json: string | null;
  cross_discipline_json: string | null;
  common_mistakes: string | null;
  references_json: string | null;
  rigorous_definition: string | null;
  conditions: string | null;
  physics_meaning: string | null;
  chemistry_meaning: string | null;
  dimension: string | null;
  textbooks_json: string | null;
  expected_minutes: number | null;
  content_version: number;
  review_status: ReviewStatus;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface FocusTask {
  id: string;
  user_id: string;
  course_id: string | null;
  chapter_id: string | null;
  knowledge_point_id: string | null;
  task_type: FocusTaskType;
  title: string;
  planned_duration_seconds: number;
  actual_duration_seconds: number;
  status: FocusTaskStatus;
  started_at: string | null;
  paused_at: string | null;
  last_resumed_at: string | null;
  accumulated_seconds: number;
  interrupt_count: number;
  completed_at: string | null;
  completion_notes: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface FocusSession {
  id: string;
  task_id: string;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  outcome: string;
}

export interface FocusInterruption {
  id: string;
  task_id: string;
  reason: string | null;
  occurred_at: string;
}

export interface LearningEvent {
  id: string;
  user_id: string;
  event_type: string;
  course_id: string | null;
  chapter_id: string | null;
  knowledge_point_id: string | null;
  focus_task_id: string | null;
  duration_seconds: number | null;
  xp: number;
  created_at: string;
}

// --- API-facing view models (add computed fields) ---

export interface FocusTaskView extends FocusTask {
  remaining_seconds: number;
  elapsed_seconds: number;
}

export interface DashboardData {
  user: User;
  today: {
    focused_seconds: number;
    completed_tasks: number;
    xp_earned: number;
  };
  streak_days: number;
  total_focused_seconds: number;
  total_completed_tasks: number;
  course_count: number;
  knowledge_point_count: number;
  active_task: FocusTaskView | null;
  current_course: Course | null;
  recent_events: LearningEvent[];
  course_progress: { course_id: string; title: string; chapters: number; knowledge_points: number }[];
}

export interface CourseDetail extends Course {
  subject: Subject | null;
  chapters: Chapter[];
  knowledge_points: KnowledgePoint[];
  prerequisites: { id: string; title: string; subject_code: string | null }[];
  textbooks: Textbook[];
}

export interface CurriculumCategory {
  category: string;
  academic_level: AcademicLevel | null;
  courses: Course[];
}

export interface CurriculumSubjectNode {
  subject: Subject;
  categories: CurriculumCategory[];
}

export interface SearchResult {
  courses: Course[];
  knowledge_points: KnowledgePoint[];
}

// ---------- Knowledge Graph (Phase 3) ----------

export type GraphNodeType = 'subject' | 'course' | 'knowledge_point';

export type RelationType =
  | 'PREREQUISITE_OF'
  | 'PART_OF'
  | 'DERIVED_FROM'
  | 'RELATED_TO'
  | 'APPLIED_IN'
  | 'USES_METHOD'
  | 'PROVES'
  | 'CONTRASTS_WITH'
  | 'EXPANDS_TO'
  | 'EXPERIMENTALLY_VERIFIED_BY'
  | 'RESEARCHED_IN'
  | 'EXPLAINED_BY'
  | 'TAUGHT_IN'
  | 'REFERENCED_BY';

export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface GraphEdge {
  id: string;
  source_type: GraphNodeType;
  source_id: string;
  target_type: GraphNodeType;
  target_id: string;
  relation_type: RelationType;
  explanation: string | null;
  confidence: Confidence;
  evidence: string | null;
  verification_status: ReviewStatus;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface GraphNodeRef {
  type: GraphNodeType;
  id: string;
  name: string;
  subject_code: string | null;
  subject_name: string | null;
  academic_level: AcademicLevel | null;
}

export interface GraphNeighbor {
  edge: GraphEdge;
  /** The node on the other side of the edge relative to the queried node. */
  neighbor: GraphNodeRef;
  direction: 'out' | 'in';
}

export interface GraphNodeDetail {
  node: GraphNodeRef;
  neighbors: GraphNeighbor[];
  mastery: null; // mastery tracking lands in Phase 8 (review system)
}

export interface GraphPathStep {
  course: GraphNodeRef;
  /** 0-based depth from the target (0 = the target itself). */
  depth: number;
}

export interface GraphOverview {
  node_counts: { subjects: number; courses: number; knowledge_points: number };
  edge_counts: { total: number; prerequisite: number; part_of: number; cross_disciplinary: number };
  cross_disciplinary_edges: GraphEdge[];
}

// ---------- External courses (Phase 5: Bilibili integration) ----------

export interface ExternalCourse {
  id: string;
  provider: string;
  source_url: string;
  external_id: string;
  title: string | null;
  description: string | null;
  cover_url: string | null;
  author: string | null;
  total_pages: number;
  status: string;
  embed_allowed: number;
  meta_json: string | null;
  import_error: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface ExternalVideo {
  id: string;
  external_course_id: string;
  page: number;
  title: string | null;
  cid: string | null;
  duration_seconds: number | null;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface ExternalCourseDetail extends ExternalCourse {
  videos: ExternalVideo[];
}

// ---------- Auto course intelligence (Phase 6) ----------

export type ImportJobStatus =
  | 'PENDING'
  | 'FETCHING_METADATA'
  | 'BUILDING_CURRICULUM'
  | 'ANALYZING_CONTENT'
  | 'MATCHING_KNOWLEDGE'
  | 'DISCOVERING_TEXTBOOKS'
  | 'MATCHING_EXERCISES'
  | 'GENERATING_PLAN'
  | 'AWAITING_REVIEW'
  | 'COMPLETED'
  | 'PARTIALLY_COMPLETED'
  | 'FAILED';

export interface CourseImportJob {
  id: string;
  external_course_id: string;
  status: ImportJobStatus;
  current_stage: string | null;
  error_message: string | null;
  progress: number;
  result_json: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface CourseImportLog {
  id: string;
  job_id: string;
  stage: string;
  message: string | null;
  level: string;
  created_at: string;
}

export interface CourseContentAnalysis {
  id: string;
  job_id: string;
  source: string;
  snippet: string | null;
  created_at: string;
}

export interface CourseConceptExtraction {
  id: string;
  job_id: string;
  analysis_id: string | null;
  concept: string;
  evidence: string | null;
  created_at: string;
}

export interface CourseKnowledgeMatch {
  id: string;
  job_id: string;
  extraction_id: string | null;
  matched_type: 'course' | 'knowledge_point';
  matched_id: string | null;
  matched_name: string;
  confidence: Confidence;
  status: ReviewStatus;
  created_at: string;
  updated_at: string;
}

export interface CourseLearningPlan {
  id: string;
  job_id: string;
  target_course_id: string | null;
  steps_json: string | null;
  created_at: string;
}

export interface ImportJobDetail extends CourseImportJob {
  logs: CourseImportLog[];
  analyses: CourseContentAnalysis[];
  extractions: CourseConceptExtraction[];
  matches: CourseKnowledgeMatch[];
  plan: CourseLearningPlan | null;
}

export interface AnalyzeTextMatch {
  concept: string;
  matched_type: 'course' | 'knowledge_point';
  matched_id: string | null;
  matched_name: string;
  confidence: Confidence;
  explanation: string;
}

export interface AnalyzeTextResult {
  source: string;
  low_confidence: boolean;
  note: string;
  matches: AnalyzeTextMatch[];
}

// ---------- AI Science Tutor (Phase 7) ----------

export interface AiCall {
  id: string;
  provider: string;
  model: string | null;
  status: 'SUCCESS' | 'FALLBACK' | 'ERROR';
  input_summary: string | null;
  output_summary: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  latency_ms: number | null;
  error: string | null;
  created_at: string;
}

export interface TutorContextCourse {
  id: string;
  name: string;
  subject_code: string | null;
  academic_level: AcademicLevel | null;
  category: string | null;
  prerequisites: string[];
  next_knowledge: string[];
}

export interface TutorContextKnowledgePoint {
  id: string;
  name: string;
  definition: string | null;
  formula_latex: string | null;
  course_name: string | null;
}

export interface TutorCrossLink {
  source_name: string;
  target_name: string;
  relation_type: RelationType;
  explanation: string | null;
}

export interface TutorAnswerTypeNote {
  kind: 'verified_fact' | 'mathematical_deduction' | 'model_assumption' | 'reasonable_inference' | 'open_question';
  label: string;
  detail: string;
}

export interface TutorResponse {
  question: string;
  level: string;
  provider: string;
  llm_used: boolean;
  answer_text: string;
  knowledge_points: TutorContextKnowledgePoint[];
  courses: TutorContextCourse[];
  cross_links: TutorCrossLink[];
  answer_type_notes: TutorAnswerTypeNote[];
  disclaimer: string;
}

// ---------- Learning planner & review (Phase 8) ----------

export type ReviewRating = 1 | 2 | 3 | 4; // Again / Hard / Good / Easy

export interface ReviewItem {
  id: string;
  user_id: string;
  knowledge_point_id: string;
  course_id: string | null;
  stability_days: number;
  difficulty: number;
  retrievability: number;
  last_review: string | null;
  next_review: string | null;
  review_count: number;
  review_history_json: string | null;
  mastery_json: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface MasteryDimensions {
  concept_understanding: number;
  recall: number;
  computation: number;
  derivation: number;
  application: number;
  transfer: number;
  retention: number;
}

export interface ReviewItemView extends ReviewItem {
  knowledge_point_name: string;
  definition: string | null;
  formula_latex: string | null;
  mastery: MasteryDimensions & { overall: number };
  current_retrievability: number;
  is_due: boolean;
}

export interface LearningPlanTask {
  id: string;
  plan_id: string;
  task_type: 'REVIEW' | 'LEARN' | 'PRACTICE' | 'READING';
  ref_type: 'knowledge_point' | 'course' | null;
  ref_id: string | null;
  title: string;
  estimated_minutes: number;
  priority: number;
  priority_reason: string | null;
  status: 'PENDING' | 'DONE' | 'SKIPPED';
  position: number;
  created_at: string;
}

export interface LearningPlan {
  id: string;
  user_id: string;
  plan_date: string;
  available_minutes: number;
  status: string;
  created_at: string;
  updated_at: string;
  tasks: LearningPlanTask[];
}

export interface GeneratePlanInput {
  available_minutes: number;
  target_course_id?: string;
}

// ---------- Learning companion & notifications (Phase 9) ----------

export interface UserStats {
  user_id: string;
  xp_total: number;
  level: number;
  streak_current: number;
  streak_best: number;
  streak_protection_used: number;
  streak_frozen_until: string | null;
  daily_goal_minutes: number;
  gamification_enabled: number;
  busy_until: string | null;
  vacation_until: string | null;
  last_activity_date: string | null;
  heatmap_json: string | null;
  updated_at: string;
}

export interface XpTransaction {
  id: string;
  user_id: string;
  amount: number;
  reason: string;
  source_type: string;
  source_id: string;
  created_at: string;
}

export interface SubjectStats {
  user_id: string;
  subject_id: string;
  xp: number;
  level: number;
}

export interface Achievement {
  id: string;
  code: string;
  title: string;
  description: string;
  criterion: string;
}

export interface UserAchievement {
  user_id: string;
  achievement_id: string;
  unlocked_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  action_type: string | null;
  action_ref: string | null;
  status: 'UNREAD' | 'READ' | 'DISMISSED';
  created_at: string;
}

export interface NotificationPreferences {
  user_id: string;
  daily_reminder: number;
  review_reminder: number;
  streak_reminder: number;
  achievement_reminder: number;
  quiet_start: string | null;
  quiet_end: string | null;
  dnd: number;
  rest_days_json: string | null;
}

export interface GamificationOverview {
  stats: UserStats;
  progress_to_next_level: { current_xp: number; next_level_xp: number; percent: number };
  subject_stats: (SubjectStats & { subject_name: string; subject_code: string })[];
  achievements: { unlocked: Achievement[]; locked: Achievement[] };
  streak_milestones: number[];
  weekly_challenge: { target_xp: number; earned_xp: number; percent: number };
  monthly_challenge: { target_xp: number; earned_xp: number; percent: number };
  heatmap: Record<string, number>;
}

// ---------- Research workspace (Phase 10) ----------

export type ResearchProjectStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
export type ResearchRecordType = 'NOTE' | 'EXPERIMENT' | 'KNOWLEDGE_CARD' | 'DATASET' | 'PROBLEM';
export type ReadingStatus = 'TODO' | 'READING' | 'SKIMMED' | 'READ';

export interface ResearchProject {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  research_question: string | null;
  hypothesis: string | null;
  method: string | null;
  results: string | null;
  conclusion: string | null;
  status: ResearchProjectStatus;
  progress: number;
  subject_ids_json: string | null;
  knowledge_point_ids_json: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface ResearchPaper {
  id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  authors: string | null;
  year: number | null;
  journal: string | null;
  doi: string | null;
  url: string | null;
  bibtex: string | null;
  abstract: string | null;
  reading_status: ReadingStatus;
  tags_json: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface ResearchRecord {
  id: string;
  user_id: string;
  project_id: string;
  paper_id: string | null;
  record_type: ResearchRecordType;
  title: string;
  content: string | null;
  formula_latex: string | null;
  data_json: string | null;
  knowledge_point_ids_json: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface ResearchProjectDetail extends ResearchProject {
  subjects: { id: string; name: string; code: string }[];
  knowledge_points: { id: string; name: string }[];
  papers: ResearchPaper[];
  records: ResearchRecord[];
}

// ---------- Textbook library (PART 7: legal open resources only) ----------

export type TextbookAccessType = 'OPEN' | 'FREE_ONLINE' | 'PAID' | 'BIBLIO_ONLY';

export interface Textbook {
  id: string;
  title: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  official_url: string | null;
  license: string | null;
  access_type: TextbookAccessType;
  subject_code: string | null;
  course_title: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

// ---------- Flashcards (Anki/Mochi-inspired SM-2) ----------

export interface Flashcard {
  id: string;
  user_id: string;
  knowledge_point_id: string | null;
  course_id: string | null;
  front: string;
  back: string;
  tags_json: string | null;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  review_count: number;
  due_at: string;
  last_reviewed_at: string | null;
  review_history_json: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface FlashcardView extends Flashcard {
  tags: string[];
  knowledge_point_name: string | null;
  is_due: boolean;
}

// ---------- Markdown notes & bidirectional links (Obsidian/Logseq/Joplin/HedgeDoc-inspired) ----------

export interface Note {
  id: string;
  user_id: string;
  title: string;
  content: string;
  tags_json: string | null;
  knowledge_point_id: string | null;
  course_id: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

export interface NoteLinkView {
  target_title: string;
  target_note_id: string | null;
  resolved: boolean;
}

export interface NoteBacklinkView {
  source_note_id: string;
  source_title: string;
}

export interface NoteDetail extends Note {
  tags: string[];
  knowledge_point_name: string | null;
  outgoing: NoteLinkView[];
  backlinks: NoteBacklinkView[];
}

export interface NoteListItem extends Note {
  tags: string[];
  knowledge_point_name: string | null;
  backlink_count: number;
  link_count: number;
}

// ---------- OpenAlex literature metadata (Zotero/OpenAlex-inspired) ----------

export interface OpenAlexPaper {
  title: string;
  authors: string | null;
  year: number | null;
  journal: string | null;
  doi: string | null;
  url: string | null;
  abstract: string | null;
  openalex_id: string | null;
  cited_by_count: number | null;
}
