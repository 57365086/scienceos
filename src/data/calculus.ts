// 「微积分」分类内容（单变量微积分）。按课程映射：极限 / 连续性 / 微分 / 积分。
// 内容为教科书级标准定义与公式，非编造。
export interface CalculusKp {
  name: string;
  name_en: string;
  difficulty: number; // 1-5
  definition: string;
  formula_latex: string | null;
  common_mistakes?: string;
}

export interface CalculusChapter {
  title: string;
  knowledge_points: CalculusKp[];
}

export interface CalculusCourseContent {
  course: string;
  chapters: CalculusChapter[];
}

export const CALCULUS_COURSE_CONTENT: CalculusCourseContent[] = [
  {
    course: '极限',
    chapters: [
      {
        title: '第一章 · 函数与极限',
        knowledge_points: [
          {
            name: '函数的概念',
            name_en: 'Function',
            difficulty: 1,
            definition: '设 D 是一个非空实数集，若存在对应规则 f，使得对每个 x∈D，都有唯一确定的实数 y 与之对应，则称 f 为定义在 D 上的函数，记作 y=f(x)，D 称为定义域。',
            formula_latex: 'y = f(x),\\quad x \\in D',
          },
          {
            name: '极限的定义',
            name_en: 'Limit',
            difficulty: 2,
            definition: '设函数 f 在点 x₀ 的某去心邻域内有定义，若存在常数 A，当自变量 x 无限趋近 x₀ 时，函数值 f(x) 无限趋近于 A，则称 A 为 f(x) 当 x→x₀ 时的极限。',
            formula_latex: '\\lim_{x\\to x_0} f(x) = A',
          },
          {
            name: '极限的四则运算法则',
            name_en: 'Limit Laws',
            difficulty: 2,
            definition: '若 lim f(x) 与 lim g(x) 均存在，则 lim[f(x)±g(x)] = lim f(x) ± lim g(x)，lim[f(x)g(x)] = lim f(x) · lim g(x)，且当 lim g(x)≠0 时 lim[f(x)/g(x)] = lim f(x)/lim g(x)。',
            formula_latex: '\\lim(fg) = \\lim f \\cdot \\lim g',
          },
          {
            name: '两个重要极限',
            name_en: 'Two Fundamental Limits',
            difficulty: 2,
            definition: '第一个重要极限刻画 sin x 与 x 在零点附近的等价性；第二个重要极限给出自然常数 e 的定义。',
            formula_latex: '\\lim_{x\\to 0}\\frac{\\sin x}{x}=1,\\qquad \\lim_{x\\to\\infty}\\left(1+\\frac{1}{x}\\right)^{x}=e',
          },
          {
            name: '无穷小与无穷大',
            name_en: 'Infinitesimals and Infinities',
            difficulty: 2,
            definition: '当 x→x₀ 时极限为 0 的变量称为无穷小；绝对值无限增大的变量称为无穷大。无穷小可比较阶：若 lim β/α = 0 称 β 是 α 的高阶无穷小，记 β=o(α)。',
            formula_latex: '\\beta = o(\\alpha) \\iff \\lim\\frac{\\beta}{\\alpha}=0',
          },
        ],
      },
    ],
  },
  {
    course: '连续性',
    chapters: [
      {
        title: '第一章 · 函数的连续性',
        knowledge_points: [
          {
            name: '函数的连续性',
            name_en: 'Continuity',
            difficulty: 2,
            definition: '若函数 f 在点 x₀ 的某邻域内有定义，且 lim_{x→x₀} f(x) = f(x₀)，则称 f 在 x₀ 处连续；在区间内每点都连续则称在该区间连续。',
            formula_latex: '\\lim_{x\\to x_0} f(x) = f(x_0)',
          },
          {
            name: '间断点及其分类',
            name_en: 'Discontinuities',
            difficulty: 2,
            definition: '函数不连续的点称为间断点。左右极限都存在者为第一类间断点（相等为可去，不等为跳跃）；左右极限至少一个不存在为第二类间断点。',
            formula_latex: null,
            common_mistakes: '误认为可去间断点处函数值改变后一定连续——还需重新定义后极限等于新函数值。',
          },
        ],
      },
    ],
  },
  {
    course: '微分',
    chapters: [
      {
        title: '第一章 · 导数与微分',
        knowledge_points: [
          {
            name: '导数的定义',
            name_en: 'Derivative',
            difficulty: 2,
            definition: '函数 f 在点 x₀ 处的导数定义为差商的极限，若该极限存在则称 f 在 x₀ 可导。几何上导数等于曲线在该点切线的斜率。',
            formula_latex: "f'(x_0)=\\lim_{\\Delta x\\to 0}\\frac{f(x_0+\\Delta x)-f(x_0)}{\\Delta x}",
          },
          {
            name: '导数的四则运算与链式法则',
            name_en: 'Differentiation Rules',
            difficulty: 2,
            definition: '可导函数的和、差、积、商均可导；复合函数求导遵循链式法则：外层导数乘以内层导数。',
            formula_latex: '(uv)\'=u\'v+uv\',\\qquad \\frac{d}{dx}f(g(x))=f\'(g(x))\\,g\'(x)',
          },
          {
            name: '基本初等函数的导数公式',
            name_en: 'Derivatives of Elementary Functions',
            difficulty: 1,
            definition: '幂函数、指数函数、对数函数、三角函数与反三角函数的导数构成求导的基础公式表。',
            formula_latex: '(x^n)\'=nx^{n-1},\\; (\\sin x)\'=\\cos x,\\; (e^x)\'=e^x,\\; (\\ln x)\'=\\frac{1}{x}',
          },
          {
            name: '高阶导数',
            name_en: 'Higher-Order Derivatives',
            difficulty: 2,
            definition: '导函数的导数称为二阶导数，依此类推得到 n 阶导数。两个函数乘积的 n 阶导数由莱布尼茨公式给出。',
            formula_latex: '(uv)^{(n)}=\\sum_{k=0}^{n}\\binom{n}{k}u^{(n-k)}v^{(k)}',
          },
          {
            name: '微分',
            name_en: 'Differential',
            difficulty: 2,
            definition: '若函数 y=f(x) 在 x₀ 可导，则称 f\'(x₀)Δx 为函数在 x₀ 的微分，记 dy。自变量微分 dx=Δx，故 dy=f\'(x)dx。',
            formula_latex: 'dy = f\'(x)\\,dx',
          },
          {
            name: '隐函数与参数方程求导',
            name_en: 'Implicit and Parametric Differentiation',
            difficulty: 3,
            definition: '由方程 F(x,y)=0 确定的隐函数，可对等式两边关于 x 求导并解出 y\'；参数方程 y=y(t), x=x(t) 满足 dy/dx=(dy/dt)/(dx/dt)。',
            formula_latex: '\\frac{dy}{dx}=\\frac{dy/dt}{dx/dt}',
          },
        ],
      },
      {
        title: '第二章 · 微分中值定理与导数的应用',
        knowledge_points: [
          {
            name: '罗尔定理',
            name_en: "Rolle's Theorem",
            difficulty: 3,
            definition: '若 f 在 [a,b] 上连续、在 (a,b) 内可导且 f(a)=f(b)，则存在 ξ∈(a,b) 使 f\'(ξ)=0。',
            formula_latex: '\\exists\\,\\xi\\in(a,b),\\quad f\'(\\xi)=0',
          },
          {
            name: '拉格朗日中值定理',
            name_en: 'Mean Value Theorem',
            difficulty: 3,
            definition: '若 f 在 [a,b] 上连续、在 (a,b) 内可导，则存在 ξ∈(a,b) 使得函数值的增量等于导数与区间长度之积。',
            formula_latex: 'f(b)-f(a)=f\'(\\xi)(b-a)',
          },
          {
            name: '柯西中值定理',
            name_en: "Cauchy's Mean Value Theorem",
            difficulty: 3,
            definition: '若 f、g 在 [a,b] 连续、在 (a,b) 可导且 g\'(x)≠0，则存在 ξ∈(a,b) 使得两函数增量之比等于其导数之比。',
            formula_latex: '\\frac{f(b)-f(a)}{g(b)-g(a)}=\\frac{f\'(\\xi)}{g\'(\\xi)}',
          },
          {
            name: '洛必达法则',
            name_en: "L'Hôpital's Rule",
            difficulty: 2,
            definition: '当 f(x)/g(x) 为 0/0 型或 ∞/∞ 型未定式，且分子分母均可导时，可用导数之比求极限（需验证条件并注意可多次使用）。',
            formula_latex: '\\lim\\frac{f(x)}{g(x)}=\\lim\\frac{f\'(x)}{g\'(x)}',
            common_mistakes: '对非 0/0 或 ∞/∞ 型未定式直接套用洛必达法则；未检验使用后极限是否存在。',
          },
          {
            name: '函数的单调性与极值',
            name_en: 'Monotonicity and Extrema',
            difficulty: 2,
            definition: '区间内 f\'(x)>0 则 f 单调递增、f\'(x)<0 则单调递减；可导函数在极值点满足 f\'(x)=0（必要条件），驻点两侧导数变号则为极值点。',
            formula_latex: 'f\'(x)>0 \\Rightarrow f \\uparrow',
          },
          {
            name: '曲线的凹凸性与拐点',
            name_en: 'Concavity and Inflection Points',
            difficulty: 2,
            definition: '区间内 f\'\'(x)>0 时曲线为凹（上凹）、f\'\'(x)<0 时为凸（下凹）；二阶导数在点两侧变号则该点为拐点。',
            formula_latex: 'f\'\'(x)>0 \\Rightarrow \\text{凹}',
          },
          {
            name: '泰勒公式',
            name_en: "Taylor's Formula",
            difficulty: 4,
            definition: '若 f 在 x₀ 的某邻域内具有 n+1 阶导数，则 f(x) 可展开为 x-x₀ 的 n 次多项式与余项之和；余项可用拉格朗日余项表示。',
            formula_latex: 'f(x)=\\sum_{k=0}^{n}\\frac{f^{(k)}(x_0)}{k!}(x-x_0)^k+R_n(x)',
          },
        ],
      },
    ],
  },
  {
    course: '积分',
    chapters: [
      {
        title: '第一章 · 不定积分',
        knowledge_points: [
          {
            name: '原函数与不定积分',
            name_en: 'Antiderivatives and Indefinite Integrals',
            difficulty: 1,
            definition: '若 F\'(x)=f(x)，则称 F 为 f 的一个原函数；f 的全体原函数称为 f 的不定积分，记 ∫f(x)dx = F(x)+C。',
            formula_latex: '\\int f(x)\\,dx = F(x)+C',
          },
          {
            name: '基本积分公式',
            name_en: 'Basic Integration Formulas',
            difficulty: 1,
            definition: '由基本求导公式反推得到的基本积分表，是换元与分部积分的基础。',
            formula_latex: '\\int x^n dx=\\frac{x^{n+1}}{n+1}+C,\\quad \\int \\frac{dx}{x}=\\ln|x|+C',
          },
          {
            name: '换元积分法',
            name_en: 'Integration by Substitution',
            difficulty: 2,
            definition: '第一类换元（凑微分）：将被积函数凑成 g\'(x)·f(g(x)) 形式后令 u=g(x)；第二类换元：令 x=φ(t) 直接代换。',
            formula_latex: '\\int f(g(x))g\'(x)\\,dx=\\int f(u)\\,du',
          },
          {
            name: '分部积分法',
            name_en: 'Integration by Parts',
            difficulty: 2,
            definition: '由乘积求导公式反推得到。选取 u、dv 时通常按“反对幂指三”顺序优先选 u，使积分更易计算。',
            formula_latex: '\\int u\\,dv = uv - \\int v\\,du',
          },
          {
            name: '有理函数的积分',
            name_en: 'Integration of Rational Functions',
            difficulty: 3,
            definition: '有理函数可分解为多项式与若干简单分式（部分分式）之和，再逐项积分。',
            formula_latex: '\\frac{P(x)}{Q(x)}=\\text{多项式}+\\sum\\text{部分分式}',
          },
        ],
      },
      {
        title: '第二章 · 定积分',
        knowledge_points: [
          {
            name: '定积分的定义',
            name_en: 'Definite Integral',
            difficulty: 2,
            definition: '函数 f 在 [a,b] 上的定积分定义为分割后黎曼和的极限；当该极限存在时称 f 在 [a,b] 上可积。几何上表示曲边梯形面积的代数和。',
            formula_latex: '\\int_a^b f(x)\\,dx=\\lim_{\\lambda\\to 0}\\sum_{i=1}^{n}f(\\xi_i)\\Delta x_i',
          },
          {
            name: '微积分基本定理（牛顿-莱布尼茨公式）',
            name_en: 'Fundamental Theorem of Calculus',
            difficulty: 2,
            definition: '若 F 是 f 在 [a,b] 上的一个原函数，则 f 在 [a,b] 上的定积分等于 F 在端点处函数值之差，从而沟通了微分与积分。',
            formula_latex: '\\int_a^b f(x)\\,dx = F(b)-F(a)',
          },
          {
            name: '定积分的换元与分部积分',
            name_en: 'Substitution and Parts for Definite Integrals',
            difficulty: 2,
            definition: '定积分换元时须同时变换积分上下限；分部积分法对定积分同样适用，边界项直接代入上下限计算。',
            formula_latex: '\\int_a^b u\\,dv = \\left.uv\\right|_a^b - \\int_a^b v\\,du',
          },
          {
            name: '反常积分',
            name_en: 'Improper Integrals',
            difficulty: 3,
            definition: '积分区间无限或被积函数在区间内无界的积分称为反常积分，定义为相应正常积分的极限；极限存在则收敛，否则发散。',
            formula_latex: '\\int_a^{+\\infty} f(x)\\,dx = \\lim_{b\\to+\\infty}\\int_a^b f(x)\\,dx',
          },
          {
            name: '定积分的应用',
            name_en: 'Applications of Definite Integrals',
            difficulty: 3,
            definition: '定积分可求平面图形面积、旋转体体积与曲线弧长等几何量。',
            formula_latex: 'A=\\int_a^b f(x)\\,dx,\\quad V=\\pi\\int_a^b [f(x)]^2\\,dx',
          },
        ],
      },
    ],
  },
];
