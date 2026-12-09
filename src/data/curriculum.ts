// ScienceOS 课程体系目录（Phase 2）。
// 课程名来自 Master Prompt PART 2 的标准课程清单（真实课程名，非编造）。
// 仅录入「课程名 + 分类 + 层级 + 先修关系」，不编造章节/知识点/公式等具体内容；
// 内容覆盖率 content_coverage=0，审核状态 DRAFT，待后续人工/来源审核。
// 层级采用「分类粒度」的粗略映射，需人工复核。
import type { AcademicLevel } from '../models/types.js';

export interface CurriculumCourseDef {
  name: string;
  en?: string;
  /** 先修课程名（跨学科均可引用，必须存在于本目录中） */
  prerequisites?: string[];
}

export interface CurriculumCategoryDef {
  name: string;
  level: AcademicLevel;
  courses: CurriculumCourseDef[];
}

export interface CurriculumSubjectDef {
  code: 'MATH' | 'PHYSICS' | 'CHEMISTRY';
  categories: CurriculumCategoryDef[];
}

const MATH_BASIC: CurriculumCourseDef[] = [
  { name: '数学逻辑', en: 'Mathematical Logic' },
  { name: '集合论基础', en: 'Set Theory' },
  { name: '命题逻辑', en: 'Propositional Logic' },
  { name: '数学证明', en: 'Mathematical Proof', prerequisites: ['命题逻辑', '数学逻辑'] },
  { name: '函数', en: 'Functions' },
  { name: '数列', en: 'Sequences' },
  { name: '不等式', en: 'Inequalities' },
  { name: '初等代数', en: 'Elementary Algebra' },
  { name: '三角函数', en: 'Trigonometry' },
];

const MATH_CALCULUS: CurriculumCourseDef[] = [
  { name: '极限', en: 'Limits', prerequisites: ['函数', '初等代数'] },
  { name: '连续性', en: 'Continuity', prerequisites: ['极限'] },
  { name: '微分', en: 'Differentiation', prerequisites: ['极限'] },
  { name: '积分', en: 'Integration', prerequisites: ['极限', '微分'] },
  { name: '多元微积分', en: 'Multivariable Calculus', prerequisites: ['微分', '积分'] },
  { name: '重积分', en: 'Multiple Integrals', prerequisites: ['多元微积分'] },
  { name: '曲线积分', en: 'Line Integrals', prerequisites: ['多元微积分'] },
  { name: '曲面积分', en: 'Surface Integrals', prerequisites: ['多元微积分', '曲线积分'] },
  { name: '向量分析', en: 'Vector Analysis', prerequisites: ['多元微积分', '曲面积分'] },
  { name: '微积分基本定理', en: 'Fundamental Theorem of Calculus', prerequisites: ['微分', '积分'] },
];

const MATH_LINEAR_ALGEBRA: CurriculumCourseDef[] = [
  { name: '向量空间', en: 'Vector Spaces', prerequisites: ['初等代数'] },
  { name: '矩阵', en: 'Matrices', prerequisites: ['初等代数'] },
  { name: '线性映射', en: 'Linear Maps', prerequisites: ['向量空间', '矩阵'] },
  { name: '行列式', en: 'Determinants', prerequisites: ['矩阵'] },
  { name: '特征值', en: 'Eigenvalues', prerequisites: ['行列式', '线性映射'] },
  { name: '特征向量', en: 'Eigenvectors', prerequisites: ['特征值'] },
  { name: '对角化', en: 'Diagonalization', prerequisites: ['特征值', '特征向量'] },
  { name: '内积空间', en: 'Inner Product Spaces', prerequisites: ['向量空间'] },
  { name: '正交性', en: 'Orthogonality', prerequisites: ['内积空间'] },
  { name: '谱定理', en: 'Spectral Theorem', prerequisites: ['正交性', '对角化'] },
  { name: '张量代数', en: 'Tensor Algebra', prerequisites: ['向量空间', '线性映射'] },
];

const MATH_ANALYSIS: CurriculumCourseDef[] = [
  { name: '实数理论', en: 'Theory of Real Numbers', prerequisites: ['极限', '微积分基本定理'] },
  { name: '数列与级数', en: 'Sequences and Series', prerequisites: ['实数理论'] },
  { name: '一致收敛', en: 'Uniform Convergence', prerequisites: ['数列与级数'] },
  { name: '函数列', en: 'Function Sequences', prerequisites: ['一致收敛'] },
  { name: '多元分析', en: 'Multivariable Analysis', prerequisites: ['实数理论', '多元微积分'] },
  { name: '度量空间', en: 'Metric Spaces', prerequisites: ['实数理论'] },
  { name: '实分析', en: 'Real Analysis', prerequisites: ['实数理论', '数列与级数'] },
  { name: '复分析', en: 'Complex Analysis', prerequisites: ['实分析', '多元分析'] },
];

const MATH_ADVANCED: CurriculumCourseDef[] = [
  { name: '测度论', en: 'Measure Theory', prerequisites: ['实分析'] },
  { name: '勒贝格积分', en: 'Lebesgue Integration', prerequisites: ['测度论'] },
  { name: '泛函分析', en: 'Functional Analysis', prerequisites: ['勒贝格积分', '向量空间'] },
  { name: '算子理论', en: 'Operator Theory', prerequisites: ['泛函分析'] },
  { name: '谱理论', en: 'Spectral Theory', prerequisites: ['泛函分析', '算子理论'] },
  { name: '调和分析', en: 'Harmonic Analysis', prerequisites: ['勒贝格积分', '实分析'] },
  { name: '微分几何', en: 'Differential Geometry', prerequisites: ['多元分析', '拓扑学'] },
  { name: '黎曼几何', en: 'Riemannian Geometry', prerequisites: ['微分几何'] },
  { name: '代数几何', en: 'Algebraic Geometry', prerequisites: ['复分析', '同调代数'] },
  { name: '代数拓扑', en: 'Algebraic Topology', prerequisites: ['拓扑学', '同调代数'] },
  { name: '同调代数', en: 'Homological Algebra', prerequisites: ['向量空间', '张量代数'] },
  { name: '李群与李代数', en: 'Lie Groups and Lie Algebras', prerequisites: ['微分几何', '向量空间'] },
  { name: '表示论', en: 'Representation Theory', prerequisites: ['李群与李代数', '向量空间'] },
  { name: '拓扑学', en: 'Topology', prerequisites: ['度量空间', '实分析'] },
];

const MATH_OTHER: CurriculumCourseDef[] = [
  { name: '常微分方程', en: 'Ordinary Differential Equations', prerequisites: ['微分', '积分'] },
  { name: '偏微分方程', en: 'Partial Differential Equations', prerequisites: ['多元微积分', '常微分方程'] },
  { name: '概率论', en: 'Probability Theory', prerequisites: ['微积分基本定理', '极限'] },
  { name: '数理统计', en: 'Mathematical Statistics', prerequisites: ['概率论'] },
  { name: '随机过程', en: 'Stochastic Processes', prerequisites: ['概率论', '测度论'] },
  { name: '随机分析', en: 'Stochastic Analysis', prerequisites: ['随机过程', '测度论'] },
  { name: '数值分析', en: 'Numerical Analysis', prerequisites: ['矩阵', '微积分基本定理'] },
  { name: '优化理论', en: 'Optimization Theory', prerequisites: ['数值分析', '矩阵'] },
  { name: '运筹学', en: 'Operations Research', prerequisites: ['优化理论', '矩阵'] },
  { name: '离散数学', en: 'Discrete Mathematics', prerequisites: ['数学逻辑', '集合论基础'] },
  { name: '图论', en: 'Graph Theory', prerequisites: ['离散数学', '矩阵'] },
  { name: '信息论', en: 'Information Theory', prerequisites: ['概率论'] },
  { name: '数学物理', en: 'Mathematical Physics', prerequisites: ['偏微分方程', '微分几何'] },
];

const PHYSICS_CORE: CurriculumCourseDef[] = [
  { name: '经典力学', en: 'Classical Mechanics', prerequisites: ['微积分基本定理', '向量分析'] },
  { name: '分析力学', en: 'Analytical Mechanics', prerequisites: ['经典力学', '常微分方程'] },
  { name: '牛顿力学', en: 'Newtonian Mechanics', prerequisites: ['微积分基本定理'] },
  { name: '拉格朗日力学', en: 'Lagrangian Mechanics', prerequisites: ['分析力学'] },
  { name: '哈密顿力学', en: 'Hamiltonian Mechanics', prerequisites: ['分析力学'] },
  { name: '电磁学', en: 'Electromagnetism', prerequisites: ['微积分基本定理', '向量分析'] },
  { name: '电动力学', en: 'Electrodynamics', prerequisites: ['电磁学', '偏微分方程'] },
  { name: '热学', en: 'Thermal Physics', prerequisites: ['微积分基本定理'] },
  { name: '热力学', en: 'Thermodynamics', prerequisites: ['热学'] },
  { name: '统计物理', en: 'Statistical Physics', prerequisites: ['热力学', '概率论'] },
  { name: '波动学', en: 'Wave Physics', prerequisites: ['微积分基本定理', '常微分方程'] },
  { name: '光学', en: 'Optics', prerequisites: ['波动学', '电磁学'] },
  { name: '狭义相对论', en: 'Special Relativity', prerequisites: ['经典力学', '电磁学'] },
  { name: '广义相对论', en: 'General Relativity', prerequisites: ['狭义相对论', '微分几何'] },
  { name: '量子力学', en: 'Quantum Mechanics', prerequisites: ['向量空间', '偏微分方程', '分析力学'] },
  { name: '原子物理', en: 'Atomic Physics', prerequisites: ['量子力学'] },
  { name: '原子核物理', en: 'Nuclear Physics', prerequisites: ['量子力学', '原子物理'] },
  { name: '粒子物理', en: 'Particle Physics', prerequisites: ['量子力学', '狭义相对论'] },
  { name: '凝聚态物理', en: 'Condensed Matter Physics', prerequisites: ['量子力学', '统计物理'] },
  { name: '固体物理', en: 'Solid State Physics', prerequisites: ['凝聚态物理'] },
  { name: '流体力学', en: 'Fluid Mechanics', prerequisites: ['微积分基本定理', '偏微分方程'] },
  { name: '等离子体物理', en: 'Plasma Physics', prerequisites: ['电磁学', '流体力学'] },
  { name: '计算物理', en: 'Computational Physics', prerequisites: ['数值分析', '经典力学'] },
];

const PHYSICS_GRAD: CurriculumCourseDef[] = [
  { name: '量子场论', en: 'Quantum Field Theory', prerequisites: ['量子力学', '狭义相对论'] },
  { name: '规范场论', en: 'Gauge Theory', prerequisites: ['量子场论'] },
  { name: '量子电动力学', en: 'Quantum Electrodynamics', prerequisites: ['量子场论'] },
  { name: '量子色动力学', en: 'Quantum Chromodynamics', prerequisites: ['量子场论', '规范场论'] },
  { name: '标准模型', en: 'Standard Model', prerequisites: ['量子场论', '粒子物理'] },
  { name: '广义相对论高级专题', en: 'Advanced Topics in General Relativity', prerequisites: ['广义相对论'] },
  { name: '黑洞物理', en: 'Black Hole Physics', prerequisites: ['广义相对论'] },
  { name: '宇宙学', en: 'Cosmology', prerequisites: ['广义相对论', '粒子物理'] },
  { name: '量子信息', en: 'Quantum Information', prerequisites: ['量子力学', '信息论'] },
  { name: '量子计算', en: 'Quantum Computing', prerequisites: ['量子信息'] },
  { name: '量子多体理论', en: 'Quantum Many-Body Theory', prerequisites: ['量子力学', '统计物理'] },
  { name: '强关联体系', en: 'Strongly Correlated Systems', prerequisites: ['量子多体理论'] },
  { name: '拓扑物态', en: 'Topological States of Matter', prerequisites: ['凝聚态物理', '代数拓扑'] },
  { name: '非平衡统计物理', en: 'Non-equilibrium Statistical Physics', prerequisites: ['统计物理'] },
  { name: '软物质物理', en: 'Soft Matter Physics', prerequisites: ['统计物理'] },
  { name: '高能物理', en: 'High Energy Physics', prerequisites: ['粒子物理', '量子场论'] },
  { name: '计算凝聚态物理', en: 'Computational Condensed Matter Physics', prerequisites: ['凝聚态物理', '计算物理'] },
  { name: '非线性动力学', en: 'Nonlinear Dynamics', prerequisites: ['常微分方程', '分析力学'] },
];

const CHEMISTRY_CORE: CurriculumCourseDef[] = [
  { name: '普通化学', en: 'General Chemistry', prerequisites: ['初等代数'] },
  { name: '无机化学', en: 'Inorganic Chemistry', prerequisites: ['普通化学'] },
  { name: '有机化学', en: 'Organic Chemistry', prerequisites: ['普通化学'] },
  { name: '分析化学', en: 'Analytical Chemistry', prerequisites: ['普通化学'] },
  { name: '物理化学', en: 'Physical Chemistry', prerequisites: ['普通化学', '微积分基本定理'] },
  { name: '结构化学', en: 'Structural Chemistry', prerequisites: ['物理化学', '量子力学'] },
  { name: '量子化学', en: 'Quantum Chemistry', prerequisites: ['结构化学', '量子力学'] },
  { name: '理论化学', en: 'Theoretical Chemistry', prerequisites: ['量子化学'] },
  { name: '计算化学', en: 'Computational Chemistry', prerequisites: ['量子化学', '数值分析'] },
  { name: '生物化学', en: 'Biochemistry', prerequisites: ['有机化学'] },
  { name: '高分子化学', en: 'Polymer Chemistry', prerequisites: ['有机化学'] },
  { name: '材料化学', en: 'Materials Chemistry', prerequisites: ['无机化学', '物理化学'] },
  { name: '电化学', en: 'Electrochemistry', prerequisites: ['物理化学'] },
  { name: '光谱学', en: 'Spectroscopy', prerequisites: ['结构化学', '光学'] },
  { name: '催化化学', en: 'Catalysis', prerequisites: ['物理化学'] },
  { name: '环境化学', en: 'Environmental Chemistry', prerequisites: ['分析化学'] },
];

const CHEMISTRY_GRAD: CurriculumCourseDef[] = [
  { name: '分子电子结构理论', en: 'Molecular Electronic Structure Theory', prerequisites: ['量子化学'] },
  { name: '密度泛函理论', en: 'Density Functional Theory', prerequisites: ['量子化学', '计算化学'] },
  { name: '波函数方法', en: 'Wavefunction Methods', prerequisites: ['量子化学'] },
  { name: '分子动力学', en: 'Molecular Dynamics', prerequisites: ['计算化学', '统计物理'] },
  { name: '第一性原理计算', en: 'First-Principles Calculations', prerequisites: ['密度泛函理论', '计算化学'] },
  { name: '表面化学', en: 'Surface Chemistry', prerequisites: ['物理化学'] },
  { name: '计算催化', en: 'Computational Catalysis', prerequisites: ['催化化学', '计算化学'] },
  { name: '反应动力学', en: 'Reaction Kinetics', prerequisites: ['物理化学'] },
  { name: '超分子化学', en: 'Supramolecular Chemistry', prerequisites: ['有机化学'] },
  { name: '配位化学', en: 'Coordination Chemistry', prerequisites: ['无机化学', '结构化学'] },
  { name: '有机金属化学', en: 'Organometallic Chemistry', prerequisites: ['有机化学', '无机化学'] },
  { name: '理论光谱学', en: 'Theoretical Spectroscopy', prerequisites: ['量子化学', '光谱学'] },
  { name: '能源材料', en: 'Energy Materials', prerequisites: ['材料化学', '电化学'] },
  { name: '纳米材料', en: 'Nanomaterials', prerequisites: ['材料化学'] },
  { name: '高分子物理化学', en: 'Polymer Physical Chemistry', prerequisites: ['高分子化学', '物理化学'] },
  { name: '化学信息学', en: 'Cheminformatics', prerequisites: ['计算化学', '信息论'] },
];

export const CURRICULUM: CurriculumSubjectDef[] = [
  {
    code: 'MATH',
    categories: [
      { name: '数学基础', level: 'HIGH_SCHOOL', courses: MATH_BASIC },
      { name: '微积分', level: 'UNDERGRAD', courses: MATH_CALCULUS },
      { name: '线性代数', level: 'UNDERGRAD', courses: MATH_LINEAR_ALGEBRA },
      { name: '数学分析', level: 'ADVANCED_UNDERGRAD', courses: MATH_ANALYSIS },
      { name: '高级数学', level: 'MASTER', courses: MATH_ADVANCED },
      { name: '其他数学', level: 'UNDERGRAD', courses: MATH_OTHER },
    ],
  },
  {
    code: 'PHYSICS',
    categories: [
      { name: '基础与本科核心', level: 'UNDERGRAD', courses: PHYSICS_CORE },
      { name: '硕士与博士拓展', level: 'MASTER', courses: PHYSICS_GRAD },
    ],
  },
  {
    code: 'CHEMISTRY',
    categories: [
      { name: '基础与本科核心', level: 'UNDERGRAD', courses: CHEMISTRY_CORE },
      { name: '硕士与博士拓展', level: 'MASTER', courses: CHEMISTRY_GRAD },
    ],
  },
];
