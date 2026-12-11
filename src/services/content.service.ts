import type { Database } from '../db/database.js';
import { row } from '../db/database.js';
import { addChapter, addKnowledgePoint } from '../repos/course.repo.js';
import { CALCULUS_COURSE_CONTENT, type CalculusChapter } from '../data/calculus.js';

/** 幂等地为指定课程生成章节 + 知识点内容（匹配课程标题）。 */
export function seedCourseContent(db: Database, courseTitle: string, chapters: CalculusChapter[]): {
  chapters: number;
  knowledge_points: number;
} {
  const course = row<{ id: string }>(db, `SELECT id FROM courses WHERE title = ? LIMIT 1`, courseTitle);
  if (!course) {
    console.log(`[scienceos] content seed: course "${courseTitle}" not found`);
    return { chapters: 0, knowledge_points: 0 };
  }

  let createdChapters = 0;
  let createdKps = 0;
  let position = 1;
  for (const ch of chapters) {
    let chapterId = row<{ id: string }>(
      db,
      `SELECT id FROM chapters WHERE course_id = ? AND title = ? LIMIT 1`,
      course.id,
      ch.title
    )?.id;
    if (!chapterId) {
      chapterId = addChapter(db, course.id, { title: ch.title, position }).id;
      createdChapters++;
    }

    for (const kp of ch.knowledge_points) {
      const exists = row<{ id: string }>(
        db,
        `SELECT id FROM knowledge_points WHERE course_id = ? AND name = ? LIMIT 1`,
        course.id,
        kp.name
      );
      if (exists) continue;
      addKnowledgePoint(db, course.id, {
        chapter_id: chapterId,
        name: kp.name,
        name_en: kp.name_en,
        difficulty: kp.difficulty,
        definition: kp.definition,
        formula_latex: kp.formula_latex,
        common_mistakes: kp.common_mistakes,
      });
      createdKps++;
    }
    position++;
  }
  return { chapters: createdChapters, knowledge_points: createdKps };
}

export function seedCalculus(db: Database) {
  let chapters = 0;
  let kps = 0;
  for (const c of CALCULUS_COURSE_CONTENT) {
    const r = seedCourseContent(db, c.course, c.chapters);
    chapters += r.chapters;
    kps += r.knowledge_points;
  }
  return { chapters, knowledge_points: kps };
}
