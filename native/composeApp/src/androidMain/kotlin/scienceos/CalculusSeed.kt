package scienceos

// 内置「微积分」分类内容种子（编译进 APK）。由 data 生成，勿手改。
internal data class KpSeed(val name: String, val nameEn: String?, val difficulty: Int, val definition: String?, val formulaLatex: String?, val commonMistakes: String?)
internal data class ChapterSeed(val title: String, val kps: List<KpSeed>)
internal data class CourseContentSeed(val course: String, val chapters: List<ChapterSeed>)

internal val CALCULUS_SEEDS: List<CourseContentSeed> = listOf(
  CourseContentSeed("极限", listOf(
    ChapterSeed("第一章 · 函数与极限", listOf(
      KpSeed("函数的概念", "Function", 1, "设 D 是一个非空实数集，若存在对应规则 f，使得对每个 x∈D，都有唯一确定的实数 y 与之对应，则称 f 为定义在 D 上的函数，记作 y=f(x)，D 称为定义域。", "y = f(x),\\quad x \\in D", null),
      KpSeed("极限的定义", "Limit", 2, "设函数 f 在点 x₀ 的某去心邻域内有定义，若存在常数 A，当自变量 x 无限趋近 x₀ 时，函数值 f(x) 无限趋近于 A，则称 A 为 f(x) 当 x→x₀ 时的极限。", "\\lim_{x\\to x_0} f(x) = A", null),
      KpSeed("极限的四则运算法则", "Limit Laws", 2, "若 lim f(x) 与 lim g(x) 均存在，则 lim[f(x)±g(x)] = lim f(x) ± lim g(x)，lim[f(x)g(x)] = lim f(x) · lim g(x)，且当 lim g(x)≠0 时 lim[f(x)/g(x)] = lim f(x)/lim g(x)。", "\\lim(fg) = \\lim f \\cdot \\lim g", null),
      KpSeed("两个重要极限", "Two Fundamental Limits", 2, "第一个重要极限刻画 sin x 与 x 在零点附近的等价性；第二个重要极限给出自然常数 e 的定义。", "\\lim_{x\\to 0}\\frac{\\sin x}{x}=1,\\qquad \\lim_{x\\to\\infty}\\left(1+\\frac{1}{x}\\right)^{x}=e", null),
      KpSeed("无穷小与无穷大", "Infinitesimals and Infinities", 2, "当 x→x₀ 时极限为 0 的变量称为无穷小；绝对值无限增大的变量称为无穷大。无穷小可比较阶：若 lim β/α = 0 称 β 是 α 的高阶无穷小，记 β=o(α)。", "\\beta = o(\\alpha) \\iff \\lim\\frac{\\beta}{\\alpha}=0", null),
    )),
  )),
  CourseContentSeed("连续性", listOf(
    ChapterSeed("第一章 · 函数的连续性", listOf(
      KpSeed("函数的连续性", "Continuity", 2, "若函数 f 在点 x₀ 的某邻域内有定义，且 lim_{x→x₀} f(x) = f(x₀)，则称 f 在 x₀ 处连续；在区间内每点都连续则称在该区间连续。", "\\lim_{x\\to x_0} f(x) = f(x_0)", null),
      KpSeed("间断点及其分类", "Discontinuities", 2, "函数不连续的点称为间断点。左右极限都存在者为第一类间断点（相等为可去，不等为跳跃）；左右极限至少一个不存在为第二类间断点。", null, "误认为可去间断点处函数值改变后一定连续——还需重新定义后极限等于新函数值。"),
    )),
  )),
  CourseContentSeed("微分", listOf(
    ChapterSeed("第一章 · 导数与微分", listOf(
      KpSeed("导数的定义", "Derivative", 2, "函数 f 在点 x₀ 处的导数定义为差商的极限，若该极限存在则称 f 在 x₀ 可导。几何上导数等于曲线在该点切线的斜率。", "f'(x_0)=\\lim_{\\Delta x\\to 0}\\frac{f(x_0+\\Delta x)-f(x_0)}{\\Delta x}", null),
      KpSeed("导数的四则运算与链式法则", "Differentiation Rules", 2, "可导函数的和、差、积、商均可导；复合函数求导遵循链式法则：外层导数乘以内层导数。", "(uv)'=u'v+uv',\\qquad \\frac{d}{dx}f(g(x))=f'(g(x))\\,g'(x)", null),
      KpSeed("基本初等函数的导数公式", "Derivatives of Elementary Functions", 1, "幂函数、指数函数、对数函数、三角函数与反三角函数的导数构成求导的基础公式表。", "(x^n)'=nx^{n-1},\\; (\\sin x)'=\\cos x,\\; (e^x)'=e^x,\\; (\\ln x)'=\\frac{1}{x}", null),
      KpSeed("高阶导数", "Higher-Order Derivatives", 2, "导函数的导数称为二阶导数，依此类推得到 n 阶导数。两个函数乘积的 n 阶导数由莱布尼茨公式给出。", "(uv)^{(n)}=\\sum_{k=0}^{n}\\binom{n}{k}u^{(n-k)}v^{(k)}", null),
      KpSeed("微分", "Differential", 2, "若函数 y=f(x) 在 x₀ 可导，则称 f'(x₀)Δx 为函数在 x₀ 的微分，记 dy。自变量微分 dx=Δx，故 dy=f'(x)dx。", "dy = f'(x)\\,dx", null),
      KpSeed("隐函数与参数方程求导", "Implicit and Parametric Differentiation", 3, "由方程 F(x,y)=0 确定的隐函数，可对等式两边关于 x 求导并解出 y'；参数方程 y=y(t), x=x(t) 满足 dy/dx=(dy/dt)/(dx/dt)。", "\\frac{dy}{dx}=\\frac{dy/dt}{dx/dt}", null),
    )),
    ChapterSeed("第二章 · 微分中值定理与导数的应用", listOf(
      KpSeed("罗尔定理", "Rolle's Theorem", 3, "若 f 在 [a,b] 上连续、在 (a,b) 内可导且 f(a)=f(b)，则存在 ξ∈(a,b) 使 f'(ξ)=0。", "\\exists\\,\\xi\\in(a,b),\\quad f'(\\xi)=0", null),
      KpSeed("拉格朗日中值定理", "Mean Value Theorem", 3, "若 f 在 [a,b] 上连续、在 (a,b) 内可导，则存在 ξ∈(a,b) 使得函数值的增量等于导数与区间长度之积。", "f(b)-f(a)=f'(\\xi)(b-a)", null),
      KpSeed("柯西中值定理", "Cauchy's Mean Value Theorem", 3, "若 f、g 在 [a,b] 连续、在 (a,b) 可导且 g'(x)≠0，则存在 ξ∈(a,b) 使得两函数增量之比等于其导数之比。", "\\frac{f(b)-f(a)}{g(b)-g(a)}=\\frac{f'(\\xi)}{g'(\\xi)}", null),
      KpSeed("洛必达法则", "L'Hôpital's Rule", 2, "当 f(x)/g(x) 为 0/0 型或 ∞/∞ 型未定式，且分子分母均可导时，可用导数之比求极限（需验证条件并注意可多次使用）。", "\\lim\\frac{f(x)}{g(x)}=\\lim\\frac{f'(x)}{g'(x)}", "对非 0/0 或 ∞/∞ 型未定式直接套用洛必达法则；未检验使用后极限是否存在。"),
      KpSeed("函数的单调性与极值", "Monotonicity and Extrema", 2, "区间内 f'(x)>0 则 f 单调递增、f'(x)<0 则单调递减；可导函数在极值点满足 f'(x)=0（必要条件），驻点两侧导数变号则为极值点。", "f'(x)>0 \\Rightarrow f \\uparrow", null),
      KpSeed("曲线的凹凸性与拐点", "Concavity and Inflection Points", 2, "区间内 f''(x)>0 时曲线为凹（上凹）、f''(x)<0 时为凸（下凹）；二阶导数在点两侧变号则该点为拐点。", "f''(x)>0 \\Rightarrow \\text{凹}", null),
      KpSeed("泰勒公式", "Taylor's Formula", 4, "若 f 在 x₀ 的某邻域内具有 n+1 阶导数，则 f(x) 可展开为 x-x₀ 的 n 次多项式与余项之和；余项可用拉格朗日余项表示。", "f(x)=\\sum_{k=0}^{n}\\frac{f^{(k)}(x_0)}{k!}(x-x_0)^k+R_n(x)", null),
    )),
  )),
  CourseContentSeed("积分", listOf(
    ChapterSeed("第一章 · 不定积分", listOf(
      KpSeed("原函数与不定积分", "Antiderivatives and Indefinite Integrals", 1, "若 F'(x)=f(x)，则称 F 为 f 的一个原函数；f 的全体原函数称为 f 的不定积分，记 ∫f(x)dx = F(x)+C。", "\\int f(x)\\,dx = F(x)+C", null),
      KpSeed("基本积分公式", "Basic Integration Formulas", 1, "由基本求导公式反推得到的基本积分表，是换元与分部积分的基础。", "\\int x^n dx=\\frac{x^{n+1}}{n+1}+C,\\quad \\int \\frac{dx}{x}=\\ln|x|+C", null),
      KpSeed("换元积分法", "Integration by Substitution", 2, "第一类换元（凑微分）：将被积函数凑成 g'(x)·f(g(x)) 形式后令 u=g(x)；第二类换元：令 x=φ(t) 直接代换。", "\\int f(g(x))g'(x)\\,dx=\\int f(u)\\,du", null),
      KpSeed("分部积分法", "Integration by Parts", 2, "由乘积求导公式反推得到。选取 u、dv 时通常按“反对幂指三”顺序优先选 u，使积分更易计算。", "\\int u\\,dv = uv - \\int v\\,du", null),
      KpSeed("有理函数的积分", "Integration of Rational Functions", 3, "有理函数可分解为多项式与若干简单分式（部分分式）之和，再逐项积分。", "\\frac{P(x)}{Q(x)}=\\text{多项式}+\\sum\\text{部分分式}", null),
    )),
    ChapterSeed("第二章 · 定积分", listOf(
      KpSeed("定积分的定义", "Definite Integral", 2, "函数 f 在 [a,b] 上的定积分定义为分割后黎曼和的极限；当该极限存在时称 f 在 [a,b] 上可积。几何上表示曲边梯形面积的代数和。", "\\int_a^b f(x)\\,dx=\\lim_{\\lambda\\to 0}\\sum_{i=1}^{n}f(\\xi_i)\\Delta x_i", null),
      KpSeed("微积分基本定理（牛顿-莱布尼茨公式）", "Fundamental Theorem of Calculus", 2, "若 F 是 f 在 [a,b] 上的一个原函数，则 f 在 [a,b] 上的定积分等于 F 在端点处函数值之差，从而沟通了微分与积分。", "\\int_a^b f(x)\\,dx = F(b)-F(a)", null),
      KpSeed("定积分的换元与分部积分", "Substitution and Parts for Definite Integrals", 2, "定积分换元时须同时变换积分上下限；分部积分法对定积分同样适用，边界项直接代入上下限计算。", "\\int_a^b u\\,dv = \\left.uv\\right|_a^b - \\int_a^b v\\,du", null),
      KpSeed("反常积分", "Improper Integrals", 3, "积分区间无限或被积函数在区间内无界的积分称为反常积分，定义为相应正常积分的极限；极限存在则收敛，否则发散。", "\\int_a^{+\\infty} f(x)\\,dx = \\lim_{b\\to+\\infty}\\int_a^b f(x)\\,dx", null),
      KpSeed("定积分的应用", "Applications of Definite Integrals", 3, "定积分可求平面图形面积、旋转体体积与曲线弧长等几何量。", "A=\\int_a^b f(x)\\,dx,\\quad V=\\pi\\int_a^b [f(x)]^2\\,dx", null),
    )),
  )),
)
