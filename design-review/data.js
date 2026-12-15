/* =============================================================
   PIMS 平台架构设计评审 — 数据模型
   来源：最简目录树.docx（10 个单元）+ PIMS-architecture-design.md
        + PIMS-deepseek-planform 现有代码（v0.2.0）
   ============================================================= */

const STATUS = {
  pending: { label: '待确认', cls: 's-pending' },
  ok:      { label: '已确认', cls: 's-ok' },
  revise:  { label: '需修改', cls: 's-revise' },
  discuss: { label: '待讨论', cls: 's-discuss' },
  na:      { label: '不适用', cls: 's-na' },
};

const DESIGN = {
  title: 'PIMS 数据处理管线与平台',
  subtitle: '架构设计评审 · 最简目录树 v1（10 单元）',
  tree: [
    {
      id: 'root', name: 'sci_platform/', kind: 'dir', unit: 0, review: true,
      title: '平台根目录 / 打包骨架',
      status: 'pending',
      role:
        '整个平台的可安装包根目录：pyproject.toml 管理依赖，Dockerfile 负责 V1 上云。' +
        '目标形态是「单机 Docker 起一个服务，浏览器访问 NiceGUI」，不引入 K8s / 中间件。',
      params: [
        { key: '包名', value: 'sci_platform', note: '与现有 pims 包的关系：并存 / 重命名 / 仅作为发布名' },
        { key: 'Python 版本', value: '>=3.10', note: '现网代码 3.10+ 验证' },
        { key: '入口形态', value: 'CLI + Web(单服务)', note: '是否需要一个 pims serve 常驻进程' },
        { key: '部署目标', value: 'Docker 单容器 + 挂载数据盘', note: 'V1 是否云上跑、是否需要 GPU' },
      ],
      questions: [
        { q: '新包名 sci_platform 与现有 pims 是重构替换，还是双包并存（pims 保持向后兼容）？', answer: '', status: 'pending' },
        { q: 'V1 上云的运行环境：实验室服务器 Docker，还是有明确云厂商/域名？', answer: '', status: 'pending' },
      ],
      children: [
        {
          id: 'pyproject', name: 'pyproject.toml', kind: 'file', unit: 0, review: true,
          title: '依赖管理',
          status: 'pending',
          role: '声明运行依赖、可选依赖（extra）、控制台入口 script，以及 pytest / ruff 配置。',
          params: [
            { key: '核心依赖', value: 'numpy, scipy', note: '数值计算底座' },
            { key: '数据处理', value: 'pandas, pyarrow', note: '4D 矩阵落 Parquet 需要；若只用 NPZ 可去掉' },
            { key: '服务层', value: 'pydantic>=2, typer', note: 'schemas.py 的模型 + CLI 出口' },
            { key: 'UI', value: 'nicegui, plotly', note: 'extra: [ui]；是否保留 streamlit 过渡' },
            { key: '报告', value: 'jinja2', note: 'tools/reporting.py 导出 HTML 报告' },
            { key: '绘图(可选)', value: 'matplotlib', note: 'extra: [plot]；仅离线出图用，NiceGUI 不需要' },
            { key: '开发依赖', value: 'pytest, ruff', note: 'extra: [dev]' },
          ],
          plan: {
            chosen: 'A',
            note: '',
            options: [
              { id: 'A', name: '核心极简 + extras 分层', desc: 'numpy/scipy/pydantic 为硬依赖；pandas、plotly、nicegui、matplotlib、jinja2 全部放进 extras，按需安装。', pros: ['CI 装得快，纯算法可单独用', '云上镜像只装 [ui]'], cons: ['用户装错了会在运行时报 ImportError'], tag: '推荐' },
              { id: 'B', name: '全量安装（不分组）', desc: '所有依赖直写 dependencies，一条 pip install 全齐。', pros: ['零心智负担，部署脚本最简单'], cons: ['镜像 ~1.2 GB，matplotlib 等非必需项被强绑'], tag: '' },
              { id: 'C', name: 'uv / lock 文件锁定版本', desc: '用 uv 管理并提交 uv.lock，保证可复现环境。', pros: ['版本可复现，回归问题少'], cons: ['需要团队改用 uv 工作流'], tag: '' },
            ],
          },
          questions: [
            { q: '4D 矩阵是否坚持用 Parquet（pandas+pyarrow），还是允许 NPZ（只依赖 numpy）？', answer: '', status: 'pending' },
            { q: 'NiceGUI 是最终 UI 框架吗？现有 Streamlit GUI 是删除、保留到 V1.5，还是并存？', answer: '', status: 'pending' },
          ],
        },
        {
          id: 'dockerfile', name: 'Dockerfile', kind: 'file', unit: 0, review: true,
          title: 'V1 上云镜像',
          status: 'pending',
          role: '把 CLI + Web 服务打进一个镜像；数据目录通过 volume 挂载，不写进镜像层。',
          params: [
            { key: '基础镜像', value: 'python:3.11-slim', note: 'slim 需补 libgomp1（scipy 运行时）' },
            { key: '构建方式', value: '单阶段', note: '多阶段可减 ~200 MB，但构建脚本更复杂' },
            { key: '服务端口', value: '8080', note: 'NiceGUI 默认 8080' },
            { key: '数据挂载', value: '/data（runs/ 与 raw/）', note: '容器内一律只读原始数据、可写 run 目录' },
            { key: '并发控制', value: 'OMP_NUM_THREADS=4', note: '避免 numpy/scipy 抢占全部核导致 ProcessPool 抖动' },
            { key: '健康检查', value: '/healthz', note: '是否需要给运维留探针' },
          ],
          plan: {
            chosen: 'A',
            note: '',
            options: [
              { id: 'A', name: '单阶段 slim + 非 root 用户', desc: 'python:3.11-slim，apt 只装 libgomp1，创建 app 用户跑服务。', pros: ['镜像 ~450 MB，5 分钟能落地', '权限最小化'], cons: ['编译型依赖需要 wheel 已就绪'], tag: '推荐' },
              { id: 'B', name: '多阶段构建', desc: 'builder 阶段装依赖到 venv，运行阶段只拷 venv。', pros: ['镜像更小、无编译工具链'], cons: ['构建脚本更长，排障更麻烦'], tag: '' },
              { id: 'C', name: '不容器化，直接 venv 部署', desc: '沿用现有 deploy_macos/windows 脚本。', pros: ['最贴近现阶段实际情况'], cons: ['云端无法交付，环境漂移风险'], tag: '' },
            ],
          },
          questions: [
            { q: 'V1 云端的算力：数据 39 MB /116 文件级，是否确实需要上云？还是内网服务器即可？', answer: '', status: 'pending' },
            { q: '镜像是否需要内置一份样例数据（7 个丁烷文件）用于健康自检？', answer: '', status: 'pending' },
          ],
        },
        {
          id: 'config', name: 'config.py', kind: 'file', unit: 1, review: true,
          title: '路径与环境变量配置',
          status: 'pending',
          role: '集中解析数据目录、run 目录、日志级别、并发数等运行期配置；全平台唯一配置来源。',
          params: [
            { key: '配置载体', value: 'pydantic-settings BaseSettings', note: 'env > .env > 默认值' },
            { key: '数据根目录', value: 'PIMS_DATA_DIR', note: '原始谱数据所在，只读' },
            { key: '运行根目录', value: 'PIMS_RUN_DIR', note: '默认 ./runs' },
            { key: '并发数', value: 'PIMS_MAX_WORKERS = cpu-1', note: '与 runner.ProcessPoolExecutor 共用' },
            { key: '日志', value: 'PIMS_LOG_LEVEL = INFO', note: '落盘 runs/<run_id>/run.log' },
          ],
          plan: {
            chosen: 'A',
            note: '',
            options: [
              { id: 'A', name: 'pydantic-settings 单例', desc: '一个 Settings 类，启动时校验，缺目录直接失败。', pros: ['类型安全、可打印、易于测试', '和 schemas.py 同一套模型风格'], cons: ['多一个依赖'], tag: '推荐' },
              { id: 'B', name: '纯 os.environ + dataclass', desc: '不引第三方，手写默认值与校验。', pros: ['零依赖'], cons: ['校验/嵌套/文档要自己写'], tag: '' },
              { id: 'C', name: 'YAML 配置 + env 覆盖', desc: 'config.yaml 描述全部参数，env 只覆盖敏感项。', pros: ['参数多时更直观'], cons: ['两份真相，容易不一致'], tag: '' },
            ],
          },
          questions: [
            { q: '配置优先级定成 CLI 参数 > 环境变量 > 配置文件 > 默认值，可以吗？', answer: '', status: 'pending' },
          ],
        },
        {
          id: 'schemas', name: 'schemas.py', kind: 'file', unit: 2, review: true,
          title: 'ArtifactRef + 三大业务入参/出参模型',
          status: 'pending',
          role: '全平台的「契约层」：所有跨模块传递的数据都必须是这里的 Pydantic 模型，禁止裸 dict。',
          params: [
            { key: 'ArtifactRef 字段', value: 'run_id, name, kind, path, schema_version, sha256, created_at', note: 'kind: spectrum / calibration / peaks / pie / profile / table / figure / report' },
            { key: '三大业务', value: 'ExpDesign / Processing / IdQuant', note: '各有 Request 与 Result 模型' },
            { key: 'Result 包装', value: 'Result[T] {artifact, warnings[], metrics{}}', note: 'warnings 用于承载质量告警' },
            { key: '版本字段', value: 'schema_version = "1.0"', note: '语义化，Artifact 升级时用于兼容判断' },
            { key: '数值数组', value: '列表 + NPZ 文件引用', note: 'Pydantic 不直接持大 numpy 数组' },
          ],
          plan: {
            chosen: 'A',
            note: '',
            options: [
              { id: 'A', name: 'Pydantic v2 全集 + ArtifactRef 引用', desc: '模型内只放标量/小数组，大数组一律通过 ArtifactRef 指向文件。', pros: ['请求/响应可直接序列化给 UI 与 CLI --json', '便于做 schema 版本迁移'], cons: ['每次取数要读文件，多一层 IO'], tag: '推荐' },
              { id: 'B', name: 'Pydantic + 内嵌 numpy（arbitrary_types）', desc: '模型里直接带 ndarray。', pros: ['单进程内零拷贝、写起来顺'], cons: ['不能 JSON 序列化，进程间/CLI 传递要额外处理'], tag: '' },
              { id: 'C', name: 'dataclass + 手写 to_dict', desc: '不依赖 pydantic。', pros: ['启动快、依赖少'], cons: ['校验全靠自觉，接口边界容易漏'], tag: '' },
            ],
          },
          questions: [
            { q: '大数组走 ArtifactRef 文件引用（方案 A）会带来额外 IO，你接受吗？', answer: '', status: 'pending' },
            { q: '是否需要从 schemas.py 自动生成 JSON Schema 给前端表单用？', answer: '', status: 'pending' },
          ],
        },
        {
          id: 'storage', name: 'storage.py', kind: 'file', unit: 3, review: true,
          title: '本地 run 目录管理 / Artifact 读写',
          status: 'pending',
          role: '每个 run 一个独立目录，所有产物按 Artifact 落盘；写入原子化（tmp → rename），带内容哈希。',
          params: [
            { key: '目录结构', value: 'runs/<run_id>/{meta.json, artifacts/, run.log}', note: 'run_id = 时间戳 + 4 位随机' },
            { key: '格式', value: 'Parquet / NPZ / JSON', note: '表格 Parquet，数组 NPZ，元数据 JSON' },
            { key: '原子写', value: 'tmpfile + os.replace', note: '中断不产生半截文件' },
            { key: '去重', value: 'sha256 内容寻址', note: '重复产物只存一份（可选）' },
            { key: '生命周期', value: '保留 30 天 / 最大 20 GB', note: '是否需要自动清理' },
          ],
          plan: {
            chosen: 'A',
            note: '',
            options: [
              { id: 'A', name: '本地目录 + 原子写', desc: 'pathlib 实现 run 目录，写时 tmp→rename，meta.json 记录血缘。', pros: ['零外部依赖，Docker volume 直接挂', '出问题能用手直接看'], cons: ['多机共享需自己配 NFS'], tag: '推荐' },
              { id: 'B', name: '抽象 StorageBackend 接口', desc: '定义 put/get/list，V1 实现 LocalBackend，V2 加 S3/OSS。', pros: ['上云不返工'], cons: ['V1 多写一层抽象，收益要 V2 才兑现'], tag: '' },
              { id: 'C', name: 'SQLite 索引 + 文件', desc: '文件落盘，SQLite 存 Artifact 索引便于查询。', pros: ['按 run/物种/能量查询快'], cons: ['并发写要处理锁'], tag: '' },
            ],
          },
          questions: [
            { q: 'V1 是否明确「单机本地盘」就够，S3/OSS 后端留到 V2？', answer: '', status: 'pending' },
            { q: 'run 产物要不要自动清理策略（否则 116 文件 × 多轮重跑会堆满盘）？', answer: '', status: 'pending' },
          ],
        },
        {
          id: 'runner', name: 'runner.py', kind: 'file', unit: 4, review: true,
          title: 'ProcessPoolExecutor 轻量异步任务',
          status: 'pending',
          role: '提交计算任务、查询状态、取回结果；状态机 queued → running → succeeded / failed / cancelled。',
          params: [
            { key: '执行器', value: 'ProcessPoolExecutor(max_workers=N)', note: 'CPU 密集（拟合/矩阵），不用线程' },
            { key: '状态机', value: 'queued/running/succeeded/failed/cancelled', note: 'UI 进度条直接读这个' },
            { key: '进度回报', value: '回调写 run 目录 progress.json', note: '跨进程无法共享内存，只能落盘/队列' },
            { key: '超时', value: '单任务 30 min 上限', note: '超时终止并标记 failed' },
            { key: '结果', value: 'ArtifactRef 列表', note: '不返回大对象' },
          ],
          plan: {
            chosen: 'A',
            note: '',
            options: [
              { id: 'A', name: '进程池 + 文件轮询', desc: 'submit 后把 task 元数据写盘，前端每 1s 轮询 progress.json。', pros: ['无中间件，Docker 单容器足够', '进程崩溃时状态可恢复'], cons: ['1s 粒度，秒级以下进度看不到'], tag: '推荐' },
              { id: 'B', name: '线程 + 共享队列（threading.Queue）', desc: '同进程多线程，直接内存通信。', pros: ['进度实时、实现简单'], cons: ['GIL 下 numpy 之外的部分不能并行，服务会被卡住'], tag: '' },
              { id: 'C', name: 'Celery + Redis', desc: '成熟任务队列，支持分布式与重试。', pros: ['可横向扩容、任务可追踪'], cons: ['多两个中间件，V1 明显过重'], tag: '' },
            ],
          },
          questions: [
            { q: '单任务 30 min 超时上限是否合适？最长的一步（4D 矩阵 / 全曲线拟合）实际耗时多少？', answer: '', status: 'pending' },
            { q: '是否需要「取消正在运行的任务」？进程池取消需要 terminate，实现成本更高。', answer: '', status: 'pending' },
          ],
        },

        /* ───────────── 单元 5：algorithms ───────────── */
        {
          id: 'algorithms', name: 'algorithms/', kind: 'dir', unit: 5, review: true,
          title: '纯计算算子（按功能拆单文件，纯函数）',
          status: 'pending',
          role:
            '平台唯一允许做科学计算的地方。硬约束：纯函数、无状态、幂等；不读文件、不写日志、不弹窗、不 import services/ui。' +
            '输入 numpy 数组或标量，输出 numpy 数组 / dataclass；可被单元测试直接覆盖。',
          params: [
            { key: '函数签名风格', value: '显式参数 + 关键字默认值', note: '不传 config 对象进算子，避免隐式耦合' },
            { key: '数值容差', value: 'rtol=1e-6 / atol=1e-9', note: '单测断言口径' },
            { key: '随机性', value: '禁止无种子随机', note: 'MC 误差传递必须显式 seed' },
            { key: '依赖方向', value: 'algorithms → 仅 numpy/scipy', note: '禁止 import tools / services' },
            { key: '单文件规模', value: '≤ 600 行', note: '超过则拆子模块' },
          ],
          questions: [
            { q: '把现有 pims/modules 的算子整体搬到 algorithms/，是否要求保持原函数名不变（向后兼容）？', answer: '', status: 'pending' },
            { q: 'algorithms 是否允许依赖 tools/plotting 之类做调试出图？（建议禁止，出图交 services）', answer: '', status: 'pending' },
          ],
          children: [
            {
              id: 'algorithms.calibration', name: 'calibration.py', kind: 'file', unit: 5, review: true,
              title: 'TOF 定标 / 质量轴校正',
              status: 'pending',
              role:
                '把 TOF 通道轴映射到 m/z 质量轴。输入：原始 TOF 谱 + 若干已知 m/z 的锚点分子；' +
                '输出：校准系数、R²、残差，以及可直接应用到全部谱的 apply 函数。',
              plan: {
                chosen: 'A', note: '',
                options: [
                  { id: 'A', name: '二次多项式 + 5 锚点（现行 pipeline）', desc: 'm/z = A(t−t₀)² + B(t−t₀) + C。自动检测候选峰→数据库匹配→R²≥0.999 才接受，否则重选锚点（最多 3 轮）。', pros: ['与现有已验证结果一致，可直接复用 fit_tof_calibration', '可解释、可复现，出问题能一眼看出哪个锚点错'], cons: ['对锚点质量敏感，低信号谱需反复迭代', 't₀ 需外部给定或假设为 0'], tag: '推荐' },
                  { id: 'B', name: '稳健网格搜索 + 化学先验（robust.py）', desc: '在 (A,B,C) 空间网格搜索，用物种唯一匹配打分，多个 trial 共识投票决定最优校准。', pros: ['抗噪、锚点可缺失', '不需要人工反复选锚点'], cons: ['计算量 N_trial × 网格，116 文件时明显慢', '搜索边界要专家给'], tag: '' },
                  { id: 'C', name: '分段两段式（低质量线性 + 高质量二次）', desc: '低 m/z 段用线性、高 m/z 段用二次，接缝处做连续约束。', pros: ['低质量分辨率差时更稳'], cons: ['接缝容易产生不连续，实现和调参复杂度最高'], tag: '' },
                ],
              },
              params: [
                { key: '锚点数', value: '5', note: '少于 4 个无法约束二次项' },
                { key: '接受阈值', value: 'R² ≥ 0.999', note: '低于则回到选锚点步骤' },
                { key: '候选峰信噪比', value: '≥ 5σ', note: 'determine robust peak detection' },
                { key: 't₀ 来源', value: '固定 0 / 首峰外推', note: '需要物理确认' },
                { key: '迭代上限', value: '3 轮', note: '超过则回落 Auto 结果并打 warning' },
                { key: '残差告警', value: '|Δm/z| > 0.05', note: '单锚点残差超限即提示' },
                { key: '质量范围', value: '10–200 m/z', note: '覆盖丁烷裂解全部产物' },
              ],
              functions: [
                { name: 'find_calibration_peaks_auto', desc: '从谱中自动检测候选锚点峰（含伪峰过滤）', decision: 'keep' },
                { name: 'fit_tof_calibration', desc: '给定锚点列表 → 拟合 A/B/C + R² + 残差', decision: 'keep' },
                { name: 'apply_calibration', desc: '把校准系数应用到单条谱 / 全项目', decision: 'keep' },
                { name: 'detect_peaks_robust', desc: '稳健峰检测（连续小波/多阈值投票）', decision: 'keep' },
                { name: 'eval_calibration_quality', desc: '新增：残差图 + 单锚点剔除的重拟合诊断', decision: 'add' },
              ],
              questions: [
                { q: '定标方案用 A（二次多项式+5锚点）够不够？需要保留 B 作为低置信度谱的兜底吗？', answer: '', status: 'pending' },
                { q: '锚点分子由谁给：用户手选 / 数据库自动匹配 / 两者结合（自动给建议+人工确认）？', answer: '', status: 'pending' },
                { q: 'R² 阈值 0.999 是否放宽到 0.998？实际数据里 116 条谱有多少条过不了？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'algorithms.deconvolution', name: 'deconvolution.py', kind: 'file', unit: 5, review: true,
              title: '峰识别 / 解卷积 / 4D 矩阵构建',
              status: 'pending',
              role:
                '在已校准的 m/z 轴上定位峰、分离重叠峰、并对每个峰给出物种归属与面积；' +
                '同时把 (光子能量 × m/z × 工况/温度 × 时间) 组织成 4D 矩阵，供 PIE 与定量直接切片。' +
                '注意与「卡峰」的区别：卡峰只定边界，解卷积定组成比例。',
              plan: {
                chosen: 'A', note: '',
                options: [
                  { id: 'A', name: '固定中心多高斯拟合', desc: '峰中心 m/z 由校准+数据库锁定，只拟合幅度与宽度（multi_gaussian + curve_fit）。', pros: ['物理约束强、结果稳定、可复现', '重叠峰不会互相吞并'], cons: ['校准残差 > 0.05 m/z 时系统性偏差'], tag: '推荐' },
                  { id: 'B', name: '自由中心高斯-牛顿/LM', desc: '中心允许 ±0.02 m/z 漂移，同时拟合中心/宽度/幅度。', pros: ['吸收校准残差', '对未入库物种更宽容'], cons: ['重叠严重时解不唯一，需边界与初值约束'], tag: '' },
                  { id: 'C', name: 'NNLS 谱库拟合', desc: '预置物种高斯基函数，非负最小二乘求系数，天然处理严重重叠（如 m/z 58 丙酮/丙醛）。', pros: ['重叠峰定量能力强', '无需逐个指定 n_expected'], cons: ['依赖谱库完整度，谱库缺失会有系统偏差'], tag: '' },
                ],
              },
              params: [
                { key: '峰形', value: 'gaussian', note: '是否引入 Lorentz 混合（eta）' },
                { key: '初始 sigma', value: '0.03 m/z', note: 'fit 窗口 ±0.5 m/z' },
                { key: '重叠判定', value: 'Δm/z < 0.3', note: '进入解卷积分支' },
                { key: '面积口径', value: '拟合积分面积', note: '与直接积分差异需在同一套结果中固定' },
                { key: '4D 矩阵轴', value: 'energy × m/z × T/工况 × time', note: '维度命名与单位必须固定' },
                { key: '4D 存储', value: 'Parquet（长表）/ NPZ', note: '长表利于切片，NPZ 体积小' },
                { key: '中间谱保留', value: '是（runs/<id>/interim/）', note: '便于回看与复算' },
              ],
              functions: [
                { name: 'find_peaks', desc: '峰检测：局部极大 + 显著性 + 最小间距', decision: 'keep' },
                { name: 'remove_fixed_artifacts', desc: '剔除仪器固定伪峰区间', decision: 'keep' },
                { name: 'deconvolve_peak', desc: '单窗口多高斯解卷积，返回面积与物种信号', decision: 'keep' },
                { name: 'multi_gaussian', desc: '多高斯模型函数（curve_fit 目标）', decision: 'keep' },
                { name: 'build_4d_matrix', desc: '新增：组装 energy×m/z×T×time 张量并落盘', decision: 'add' },
                { name: 'assign_overlapping', desc: '新增：重叠峰组的物种归属与比例分配', decision: 'add' },
              ],
              questions: [
                { q: '解卷积用固定中心（A）还是允许中心漂移（B）？这直接影响与论文结果的一致性。', answer: '', status: 'pending' },
                { q: '4D 矩阵的四个轴具体是什么？我按 energy × m/z × 温度 × 时间 设计，请确认或纠正。', answer: '', status: 'pending' },
                { q: '4D 矩阵存 Parquet 长表还是 NPZ 稠密数组？体积与切片效率要权衡。', answer: '', status: 'pending' },
                { q: '重叠峰（如 m/z 58）目前是靠 IE/PIE 差异分离，还是靠峰形拟合？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'algorithms.quantification', name: 'quantification.py', kind: 'file', unit: 5, review: true,
              title: '摩尔分数反演与误差计算',
              status: 'pending',
              role:
                '由峰面积 + PICS + IE 反演各物种摩尔分数，并给出误差。' +
                '核心关系：X_i = X_ref × (S_i/S_ref) × (σ_ref/σ_i) × (m_ref/m_i)^γ × (T/T_ref)。',
              plan: {
                chosen: 'A', note: '',
                options: [
                  { id: 'A', name: '单能量直接比值法', desc: '选定一个安全能量点（≥10.5 eV 减少碎片干扰），用参考物种比值一次算出全部 x_i。', pros: ['快、可解释、与现有 calculate_mole_fraction 一致', '误差来源可逐项列出'], cons: ['只用一个能量点，PICS 误差直接传导', '无法分辨同分异构'], tag: '推荐' },
                  { id: 'B', name: 'PIE 全曲线加权最小二乘', desc: '用 8.0–11.8 eV 多点，按 PIE 形状联合拟合各物种浓度。', pros: ['利用 IE 差异分离同分异构', '多点平均降低随机误差'], cons: ['要求多能量扫描数据完整、IE 一致', '拟合参数多，容易过拟合'], tag: '' },
                  { id: 'C', name: '蒙特卡洛误差传递', desc: '对 PICS(±20%)、IE(±0.05 eV)、信号噪声采样 N 次，输出置信区间。', pros: ['给出真实误差棒而非单点值'], cons: ['计算量 ×1000，建议 V1.5 做'], tag: '' },
                ],
              },
              params: [
                { key: '参考物种', value: '燃料（丁烷）', note: '参考物浓度必须已知且稳定' },
                { key: '能量点', value: '≥10.5 eV', note: 'is_safe_quantification_energy 判定' },
                { key: 'PICS 来源', value: '内置离线库', note: '是否允许用户上传覆盖' },
                { key: '同位素校正', value: '开（13C 贡献剥离）', note: '低浓度物种影响显著' },
                { key: '质量歧视 γ', value: '0.5', note: '需在 tools/kinetics 或校正流程中确认' },
                { key: '元素平衡校验', value: '偏差 > 20% 报警', note: 'C/H/O 守恒自检' },
                { key: '误差口径', value: 'PICS ±20% + 信号重复性', note: '是否给出 1σ' },
              ],
              functions: [
                { name: 'calculate_mole_fraction', desc: '单物种相对摩尔分数（含 γ 与膨胀因子）', decision: 'keep' },
                { name: 'build_pie_curve', desc: '由多能量信号构建 PIE 曲线与 IE 起始点', decision: 'keep' },
                { name: 'normalize_by_io', desc: '光子通量归一化（IO 曲线）', decision: 'keep' },
                { name: 'element_balance', desc: '元素守恒校验，返回偏差百分比', decision: 'keep' },
                { name: 'propagate_uncertainty', desc: '新增：解析/蒙特卡洛误差传递', decision: 'add' },
              ],
              questions: [
                { q: '定量用单能量比值法（A）还是要上 PIE 全曲线拟合（B）？取决于多能量扫描数据是否够全。', answer: '', status: 'pending' },
                { q: '误差必须给置信区间吗？如果只给 ±20% 的 PICS 主导误差，评审能接受吗？', answer: '', status: 'pending' },
                { q: '参考物种固定为燃料，还是允许选 N₂ / Ar 等内标？', answer: '', status: 'pending' },
              ],
            },
          ],
        },

        /* ───────────── 单元 6：tools ───────────── */
        {
          id: 'tools', name: 'tools/', kind: 'dir', unit: 6, review: true,
          title: '共享工具模块',
          status: 'pending',
          role:
            '与 algorithms 相对：允许 I/O、网络、模板渲染、外部库；被 services 调用，不参与核心数值决策。' +
            '本单元的评审重点是「哪些工具是 V1 必需的」，避免把小工具堆成大杂烩。',
          params: [
            { key: '依赖方向', value: 'tools → algorithms（单向）', note: '禁止 algorithms 反向 import tools' },
            { key: '允许副作用', value: '是（文件/网络/模板）', note: '但必须可注入、可 mock' },
            { key: '外部服务', value: '默认离线', note: '有网才启用在线查询' },
          ],
          candidates: [
            { id: 'io', name: 'io/import 文件适配器', desc: 'NSRL TOF 原始文件解析、批量导入、编码/表头兼容', level: 'required', note: '现网已有 pims/io，建议沿用' },
            { id: 'validator', name: 'validator 数据校验器', desc: '各阶段前后校验（元素平衡、峰归属合理性、量程越界）', level: 'required', note: '编排层需要，放 tools 还是 services?' },
            { id: 'provenance', name: 'provenance 血缘日志', desc: '记录每个 Artifact 的输入、参数、代码版本、时间', level: 'required', note: '可追溯性是平台卖点' },
            { id: 'export', name: 'export 导出器', desc: 'CSV / Excel / JSON / 图表批量导出', level: 'optional', note: 'reporting 可覆盖一部分' },
            { id: 'cache', name: 'cache 结果缓存', desc: '按参数哈希缓存中间结果，避免重复拟合', level: 'optional', note: '116 文件重跑时可省大量时间' },
            { id: 'units', name: 'units 单位与量纲校验', desc: '统一 m/z、eV、K、Mb 的单位约定', level: 'optional', note: '可先靠约定+文档' },
            { id: 'project', name: 'project 用户/项目管理', desc: '多用户、项目隔离、权限', level: 'drop', note: 'V1 单用户，建议不做' },
            { id: 'queue', name: 'queue 任务队列封装', desc: '把 runner 的进程池包装成统一任务接口', level: 'optional', note: '与 runner.py 职责重叠，需二选一' },
          ],
          questions: [
            { q: 'tools 里这 4 个（db_query / kinetics / plotting / reporting）是最终清单吗？上面的候选补充工具需要哪些？', answer: '', status: 'pending' },
            { q: 'validator 与 provenance 放 tools 还是独立到 services？它们会被多个 service 共用。', answer: '', status: 'pending' },
          ],
          children: [
            {
              id: 'tools.db_query', name: 'db_query.py', kind: 'file', unit: 6, review: true,
              title: '物化数据库查询封装（PIE/PICS/物性检索）',
              status: 'pending',
              role: '统一查询 IE、PICS、物性（沸点/分子量/结构）的入口；屏蔽底层是本地 JSON 还是在线库。',
              necessity: { level: 'required', alt: '', note: '' },
              params: [
                { key: '数据源', value: '内置 PIE/PICS JSON（随包分发）', note: '现网已有 pims/databases' },
                { key: '在线兜底', value: '关闭（可选开启）', note: 'NIST / PEPICO 需要网络与许可' },
                { key: '查询接口', value: 'by_name / by_mz / by_formula', note: '返回带来源与不确定度的记录' },
                { key: '缓存', value: '进程内 lru_cache', note: '避免重复解析 JSON' },
              ],
              questions: [
                { q: '是否需要在线数据库检索（NIST WebBook / PEPICO），还是离线库够了？', answer: '', status: 'pending' },
                { q: 'PICS 数据允许用户自己上传/覆盖吗？这关系到责任界定（谁的截面数据）。', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'tools.kinetics', name: 'kinetics.py', kind: 'file', unit: 6, review: true,
              title: '动力学计算工具封装（工况预演/机理验证）',
              status: 'pending',
              role: '用机理文件 + 工况（T、P、停留时间）预演产物分布，与实测摩尔分数对比验证。典型实现基于 Cantera。',
              necessity: { level: 'optional', alt: 'V1 先只做「导入机理算平衡/一维预混」的薄封装', note: '若 V1 不含机理验证，可延后' },
              params: [
                { key: '计算引擎', value: 'Cantera（可选依赖）', note: '安装体积大，需单独 extra' },
                { key: '输入', value: '机理 YAML + 工况表', note: '是否要内置丁烷机理' },
                { key: '输出', value: '物种摩尔分数 vs 温度/时间', note: '与实测同轴对比图' },
                { key: '用途', value: '实验设计页的工况预演', note: '还是仅作为独立工具页' },
              ],
              questions: [
                { q: 'kinetics 在 V1 是必需功能吗？Cantera 依赖较重，可以做成可选 extra 吗？', answer: '', status: 'pending' },
                { q: '「机理验证」是要定量对比实验 vs 模拟并出偏差表，还是只要一张趋势对比图？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'tools.plotting', name: 'plotting.py', kind: 'file', unit: 6, review: true,
              title: '统一生成 Plotly Figure 对象',
              status: 'pending',
              role: '所有图（原始谱、校准残差、PIE、物种分布、4D 切片）都从这里生成；返回 Figure 对象，落盘交给调用方。',
              necessity: { level: 'required', alt: '', note: '' },
              params: [
                { key: '图表库', value: 'plotly.graph_objects', note: 'NiceGUI 可直接渲染 Figure' },
                { key: '主题', value: '统一模板（浅/深两套）', note: '与 UI 主题联动' },
                { key: '配色', value: '色盲友好定性色板', note: '物种数量多时按顺序取色' },
                { key: '交互', value: '缩放 / 框选 / hover 显示 m/z+强度', note: '卡峰需要框选回传' },
                { key: '导出', value: 'PNG(scale=2) + SVG', note: '报告用静态图' },
              ],
              questions: [
                { q: '图表统一用 Plotly 还是 ECharts？（ECharts 在超大点数时更流畅，但与 Python 生态耦合弱）', answer: '', status: 'pending' },
                { q: '单张谱图点数规模多大？如果 >50 万点，需要降采样策略。', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'tools.reporting', name: 'reporting.py', kind: 'file', unit: 6, review: true,
              title: 'Jinja2 导出 HTML 实验分析报告',
              status: 'pending',
              role: '把一次 run 的参数、关键图表、定量结果、质量告警渲染成可存档的单文件 HTML（内嵌图）。',
              necessity: { level: 'optional', alt: 'V1 可先支持 PDF 打印，报告模板后置', note: '取决于是否要交付给实验人员归档' },
              params: [
                { key: '模板', value: 'Jinja2（单文件 HTML，内嵌 base64 图）', note: '便于邮件/归档' },
                { key: '内容块', value: '参数 → 谱图 → 校准 → 结果表 → 告警', note: '顺序可按评审意见调整' },
                { key: 'PDF', value: '浏览器打印为 PDF', note: '是否要服务端生成 PDF' },
                { key: '语言', value: '中文模板', note: '是否需要中英双语' },
              ],
              questions: [
                { q: '报告是 V1 交付物吗？谁是读者（实验人员 / 论文附图 / 存档）？', answer: '', status: 'pending' },
                { q: '需要服务端直接出 PDF，还是浏览器打印就够？', answer: '', status: 'pending' },
              ],
            },
          ],
        },

        /* ───────────── 单元 7：services ───────────── */
        {
          id: 'services', name: 'services/', kind: 'dir', unit: 7, review: true,
          title: '三大核心业务编排',
          status: 'pending',
          role:
            '唯一允许「串接 storage + tools + algorithms」的层：读 Artifact、调算子、写 Artifact、产出告警。' +
            '交互点（选锚点、确认峰边界、确认 γ）不写在这里，而是通过 procedures 的交互协议回调。',
          params: [
            { key: '职责边界', value: '编排 + 校验 + 落盘', note: '不做数值计算本身' },
            { key: '交互方式', value: 'InteractionProtocol 注入', note: 'GUI / CLI / Agent / Auto 四种实现' },
            { key: '返回', value: 'Result[T] + ArtifactRef 列表', note: 'UI 只看 Ref，不碰 numpy' },
          ],
          questions: [
            { q: '三个 service 是否要支持「一条 run 串起来」（design → process → id_quant）？还是各自独立 run？', answer: '', status: 'pending' },
            { q: '交互协议（GUIProtocol/CLIProtocol/AutoProtocol）在 V1 就要做，还是先只做 Auto + GUI 两种？', answer: '', status: 'pending' },
          ],
          children: [
            {
              id: 'services.exp_design', name: 'exp_design.py', kind: 'file', unit: 7, review: true,
              title: '实验设计服务',
              status: 'pending',
              role: '输入实验目标（燃料、温度点、能量扫描范围、重复次数）→ 输出可执行的实验方案与参数表，并可调用 kinetics 预演。',
              params: [
                { key: '输入', value: '燃料 / 温度序列 / 光子能量序列 / 重复次数', note: '是否需要从模板导入' },
                { key: '输出', value: '实验方案表（可导出 CSV）+ 预演曲线', note: '' },
                { key: '校验', value: '能量点覆盖 IE、温度不超设备上限', note: '' },
              ],
              questions: [
                { q: '实验设计页的核心产出是什么：一张参数表、一份方案文档，还是直接生成采集脚本？', answer: '', status: 'pending' },
                { q: '是否需要「按已有数据反推最优下一个能量点」这类主动推荐？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'services.processing', name: 'processing.py', kind: 'file', unit: 7, review: true,
              title: '数据处理服务',
              status: 'pending',
              role: '串起完整处理链：导入 → IO 归一化 → TOF→m/z 校准 → 背景扣除 → 质量歧视 → 膨胀校正 → 解卷积 → 建 PIE/4D。每步产出 Artifact 与告警。',
              params: [
                { key: '步骤', value: '8 步固定顺序 + 可跳过', note: '跳过要在 meta 里留痕' },
                { key: '断点续跑', value: '按 step 状态恢复', note: '已完成的 step 不重算' },
                { key: '质量门', value: '每步 validator 校验，失败即停或仅警告', note: '需明确 fatal/warn 分界' },
              ],
              questions: [
                { q: '哪几步必须人工确认才能继续（卡峰边界？校准 R²？），哪几步可以全自动？', answer: '', status: 'pending' },
                { q: '某一步失败时：整条流水线中止，还是标记该步失败继续后续（用上次结果）？', answer: '', status: 'pending' },
                { q: '背景扣除用冷谱法（estimate_background_from_cold）还是固定基线？需要两种都支持吗？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'services.id_quant', name: 'id_quant.py', kind: 'file', unit: 7, review: true,
              title: '物种鉴定与摩尔分数定量服务',
              status: 'pending',
              role: '基于 PIE 曲线与 IE 数据库做物种鉴定（含同分异构判定），再用 PICS 反演摩尔分数并输出误差与元素平衡自检。',
              params: [
                { key: '鉴定依据', value: 'IE 起始点 + PIE 形状 + 质量匹配', note: '是否引入保留时间/其他维度' },
                { key: '歧义处理', value: '多候选 → 交互确认', note: '需 InteractionProtocol' },
                { key: '输出', value: '物种表 + 摩尔分数 + 误差 + 元素平衡偏差', note: '' },
              ],
              questions: [
                { q: '同分异构体（同 m/z、不同 IE）在现有数据里能否可靠区分？需要用户手动裁决吗？', answer: '', status: 'pending' },
                { q: '定量结果需要和论文/文献值做对比栏吗？', answer: '', status: 'pending' },
              ],
            },
          ],
        },

        /* ───────────── 单元 8：cli ───────────── */
        {
          id: 'cli', name: 'cli/', kind: 'dir', unit: 8, review: true,
          title: '极薄 CLI 出口',
          status: 'pending',
          role: 'Typer 命令，只做参数解析与调用 services，不含业务逻辑；所有命令支持 --json 便于脚本与 Agent 调用。',
          params: [
            { key: '框架', value: 'Typer', note: '与 pyproject scripts 入口一致' },
            { key: '输出约定', value: '--json 输出 Result 模型', note: 'stdout 只放结果，日志走 stderr' },
            { key: '退出码', value: '0 成功 / 1 业务失败 / 2 参数错误', note: '' },
          ],
          questions: [
            { q: 'CLI 子命令需要哪些：run / validate / report / serve / recommend？', answer: '', status: 'pending' },
            { q: 'CLI 是否也要支持交互（选锚点等），还是交互只留给 Web，CLI 强制 AutoProtocol？', answer: '', status: 'pending' },
          ],
          children: [
            {
              id: 'cli.main', name: 'main.py', kind: 'file', unit: 8, review: true,
              title: 'Typer 命令入口',
              status: 'pending',
              role: 'pims run / validate / report / serve 等命令注册与参数映射。',
              params: [
                { key: '命令', value: 'run, validate, report, serve', note: 'serve 起 NiceGUI' },
                { key: '公共参数', value: '--data-dir --run-dir --config --json --quiet', note: '' },
                { key: '进度', value: 'tqdm / 纯文本进度行', note: 'CI 里要能关掉' },
              ],
              questions: [
                { q: '是否需要 pims serve 一条命令起 Web 服务（生产用）？', answer: '', status: 'pending' },
              ],
            },
          ],
        },

        /* ───────────── 单元 9：ui ───────────── */
        {
          id: 'ui', name: 'ui/', kind: 'dir', unit: 9, review: true,
          title: '极薄纯 Python 前端（NiceGUI）',
          status: 'pending',
          role:
            'NiceGUI 写界面，业务全部调 services；前端不做任何计算、不直接读原始文件。' +
            '本单元评审重点是「样式与交互范式」，请直接在右侧样式面板选择并看实时预览。',
          style: {
            frame: 'nicegui',
            nav: 'sidebar',
            theme: 'light',
            accent: '#2563eb',
            radius: 10,
            density: 'normal',
            font: 'system',
            chart: 'plotly',
            spectrum: 'single',
          },
          checklist: [
            { text: '左侧边栏导航（4 个业务页 + 工具页）', on: true },
            { text: 'Artifact 选择下拉框（按 run / 类型过滤）', on: true },
            { text: '任务进度条 + 状态色（排队/运行/成功/失败）', on: true },
            { text: '谱图查看器：缩放、框选、峰标注、卡峰拖拽', on: true, note: '拖拽卡峰实现成本较高，需确认是否 V1' },
            { text: '参数表单自动生成（由 schemas 推导）', on: true },
            { text: '结果表格：排序、筛选、导出', on: true },
            { text: '一键导出报告按钮', on: false },
            { text: '深色模式开关', on: true },
            { text: '中英双语切换', on: false },
            { text: '键盘快捷键（⌘K 跳转、方向键切谱）', on: false },
          ],
          questions: [
            { q: '框架定 NiceGUI 吗？现有 Streamlit 界面是废弃还是保留作为过渡？', answer: '', status: 'pending' },
            { q: '样式偏好：请直接在下方「界面样式」里选（导航位置 / 主题 / 主色 / 圆角 / 密度），预览即时生效。', answer: '', status: 'pending' },
            { q: '谱图交互 V1 需要做到哪一步：只查看 / 加缩放框选 / 支持拖拽改峰边界？', answer: '', status: 'pending' },
            { q: '深色模式、中英双语这两个是否 V1 必须？', answer: '', status: 'pending' },
          ],
          children: [
            {
              id: 'ui.app', name: 'app.py', kind: 'file', unit: 9, review: true,
              title: '主入口、侧边栏导航、全局布局',
              status: 'pending',
              role: '创建 NiceGUI app、注册页面路由、全局主题与布局壳、全局错误提示与任务通知。',
              style: { frame: 'nicegui', nav: 'sidebar', theme: 'light', accent: '#2563eb', radius: 10, density: 'normal', font: 'system', chart: 'plotly', spectrum: 'single' },
              questions: [
                { q: '导航放在左侧边栏、顶部标签，还是顶部 + 左侧二级？', answer: '', status: 'pending' },
                { q: '是否需要「项目 / run 选择器」常驻在顶部（当前操作的 run 始终可见）？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'ui.design_page', name: 'pages/design_page.py', kind: 'file', unit: 9, review: true,
              title: '实验设计页',
              status: 'pending',
              role: '填实验目标与参数 → 生成方案表 + 工况预演图（调 kinetics）。表单驱动，结果可导出。',
              params: [
                { key: '表单字段', value: '燃料 / 温度点 / 能量序列 / 重复次数 / 停留时间', note: '' },
                { key: '结果区', value: '方案表 + 预演曲线 + 风险提示', note: '' },
              ],
              questions: [
                { q: '实验设计页是「填表出方案」，还是要有向导式分步（一步一步确认）？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'ui.process_page', name: 'pages/process_page.py', kind: 'file', unit: 9, review: true,
              title: '数据处理与谱图查看页',
              status: 'pending',
              role: '导入数据 → 分步执行 → 每步可视化确认（校准残差、背景、解卷积结果）→ 生成 PIE/4D。',
              params: [
                { key: '布局', value: '左参数 | 中谱图 | 右结果/告警', note: '三栏在 13 寸屏是否够宽' },
                { key: '执行模式', value: '一键全跑 / 分步（科学家在环）', note: '两种都要' },
                { key: '谱图交互', value: '缩放 + 框选 + 峰标注', note: '卡峰拖拽待定' },
              ],
              questions: [
                { q: '这一页是「一键全跑」为主，还是「分步确认」为主？两者都要的话默认哪个？', answer: '', status: 'pending' },
                { q: '三栏布局在笔记本 1440×900 上会不会太挤？是否改成「上谱图 + 下参数/结果」？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'ui.quant_page', name: 'pages/quant_page.py', kind: 'file', unit: 9, review: true,
              title: '物种鉴定与定量页',
              status: 'pending',
              role: '展示 PIE 曲线与 IE 判定、物种歧义裁决、摩尔分数表（带误差棒）与元素平衡自检。',
              params: [
                { key: '主视图', value: 'PIE 曲线网格 + 定量结果表', note: '' },
                { key: '歧义裁决', value: '候选物种卡片，点选确认', note: '需要交互协议支持' },
                { key: '误差展示', value: '误差棒 + 悬停显示来源分解', note: '' },
              ],
              questions: [
                { q: '定量结果表需要和文献/论文值并排对比吗？', answer: '', status: 'pending' },
                { q: 'PIE 曲线一屏展示多少个物种合适（分页 / 滚动 / 网格）？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'ui.tools_page', name: 'pages/tools_page.py', kind: 'file', unit: 9, review: true,
              title: '动力学试算 & 数据库检索独立工具页',
              status: 'pending',
              role: '不依赖 run 的独立小工具：查 IE/PICS/物性；给定工况跑机理预演。适合给不熟悉全流程的人用。',
              checks: [],
              questions: [
                { q: '工具页是放在主导航里，还是折叠到「更多工具」二级菜单？', answer: '', status: 'pending' },
                { q: '数据库检索要支持按 m/z 反查可能物种（含多候选排序）吗？', answer: '', status: 'pending' },
              ],
            },
            {
              id: 'ui.components', name: 'components.py', kind: 'file', unit: 9, review: true,
              title: '复用组件（Artifact 下拉框、任务进度条）',
              status: 'pending',
              role: '跨页复用的 UI 组件集合；组件只依赖 schemas 与 services 的返回模型。',
              checklist: [
                { text: 'ArtifactSelect：按 run / kind 过滤的下拉框', on: true },
                { text: 'TaskProgress：轮询 progress.json，显示步骤与耗时', on: true },
                { text: 'SpectrumViewer：Plotly 谱图 + 峰标注 + 框选回调', on: true },
                { text: 'ParamForm：由 schema 生成表单 + 校验提示', on: true },
                { text: 'ResultTable：排序/筛选/导出 CSV', on: true },
                { text: 'WarningList：质量告警分级（info/warn/fatal）', on: true },
                { text: 'PeakEditor：拖拽调整峰边界', on: false, note: 'V1 是否要做见 ui 问题' },
              ],
              questions: [
                { q: '这些组件里哪些是 V1 必须的？PeakEditor（拖拽卡峰）成本最高，建议 V1.5。', answer: '', status: 'pending' },
              ],
            },
          ],
        },

        /* ───────────── 单元 10：tests ───────────── */
        {
          id: 'tests', name: 'tests/', kind: 'dir', unit: 10, review: true,
          title: '冒烟测试（端到端真实样例）',
          status: 'pending',
          role: '至少跑通一套真实样例数据的端到端流程；同时覆盖三个 algorithms 的数值正确性与 CLI/API 契约。',
          params: [
            { key: '端到端样例', value: '7 个真实丁烷文件（2.4 MB）', note: '随包分发，用于安装自检' },
            { key: '数值测试', value: '已知输入 → 已知输出（golden case）', note: '校准系数、摩尔分数' },
            { key: '契约测试', value: 'schemas 序列化 / CLI --json 结构', note: '' },
            { key: '覆盖率门槛', value: 'algorithms ≥ 85%', note: '其余不设硬门槛' },
          ],
          questions: [
            { q: '测试是否进 CI（每次提交跑）？需要多少分钟以内跑完？', answer: '', status: 'pending' },
            { q: '端到端样例用随包的 7 个文件够不够，还是要包含 116 文件的完整回归（约 39 MB，需另存）？', answer: '', status: 'pending' },
          ],
        },
      ],
    },
  ],
};

/* 还原 docx 中的 src/ 布局：把代码模块收进 src/sci_platform/ */
(function reorganize() {
  const root = DESIGN.tree[0];
  const stayTop = ['pyproject', 'dockerfile', 'tests'];
  const moved = root.children.filter((n) => stayTop.indexOf(n.id) < 0);
  root.children = root.children.filter((n) => stayTop.indexOf(n.id) >= 0);
  root.children.splice(root.children.length - 1, 0, {
    id: 'src', name: 'src/sci_platform/', kind: 'dir', unit: 0, review: true,
    title: '源码根目录（src-layout）',
    status: 'pending',
    role:
      '采用 src-layout：真正的包在 src/sci_platform/ 下，由 pyproject 的 packages.find 定位。' +
      '好处是项目根目录的脚本、output、logs 不会被误当作包内容打进 wheel。',
    params: [
      { key: '布局', value: 'src-layout', note: '现网 pims 是平铺 pims/，迁移到 src/ 会改所有 import 路径' },
      { key: '包名', value: 'sci_platform', note: '是否需要 pims 作为兼容别名（shim）' },
      { key: '__init__.py', value: '暴露 __version__ = "0.1.0"', note: '版本号单一来源：pyproject 读取或反之' },
      { key: '子包初始化', value: '每层都显式 __init__.py', note: '避免依赖隐式命名空间包' },
    ],
    questions: [
      { q: '是否坚持 src-layout？若现网代码是平铺 pims/，迁移成本主要在 import 路径与部署脚本。', answer: '', status: 'pending' },
      { q: '是否保留一个 pims 兼容包（仅 re-export sci_platform）让旧脚本继续能跑？', answer: '', status: 'pending' },
    ],
    children: moved,
  });
})();

/* 界面样式可选值（用于 ui 节点) */
const STYLE_OPTIONS = {
  frame: {
    label: 'UI 框架',
    options: [
      { v: 'nicegui', t: 'NiceGUI', d: '纯 Python 组件，WebSocket 实时更新，与本文档目录树一致' },
      { v: 'streamlit', t: 'Streamlit', d: '现有实现，改造成本最低，但卡峰类交互较弱' },
      { v: 'fastapi', t: 'FastAPI + 前端', d: '最灵活，但需要写 JS，违背「极薄纯 Python」' },
    ],
  },
  nav: {
    label: '导航位置',
    options: [
      { v: 'sidebar', t: '左侧边栏', d: '4 个业务页常驻可见，适合流程型工具' },
      { v: 'tabs', t: '顶部标签', d: '省横向空间，页面切换更像文档' },
      { v: 'rail', t: '左侧图标栏 + 二级', d: '最省空间，但需要记图标含义' },
    ],
  },
  theme: {
    label: '主题',
    options: [
      { v: 'light', t: '浅色（默认）', d: '白底深字，打印/截图友好' },
      { v: 'dark', t: '深色', d: '暗室/长时间看图更舒适，谱图对比度高' },
      { v: 'high', t: '高对比', d: '满足无障碍，适合投影汇报' },
    ],
  },
  accent: {
    label: '主色',
    options: [
      { v: '#2563eb', t: '科研蓝', d: '默认；稳重，与谱图蓝线统一' },
      { v: '#0f766e', t: '青碧', d: '偏生物/化学风格，长时间看不刺眼' },
      { v: '#7c3aed', t: '紫', d: '现代感强，适合演示' },
      { v: '#c2410c', t: '赭橙', d: '警告色同族，需注意与告警色冲突' },
    ],
  },
  radius: { label: '圆角（px）', min: 0, max: 16, step: 2 },
  density: {
    label: '信息密度',
    options: [
      { v: 'compact', t: '紧凑', d: '行高小、表格一屏更多行，适合数据密集页' },
      { v: 'normal', t: '标准', d: '默认' },
      { v: 'loose', t: '宽松', d: '点击目标更大，适合触屏/演示' },
    ],
  },
  font: {
    label: '字体',
    options: [
      { v: 'system', t: '系统无衬线', d: 'PingFang / Segoe UI，加载最快' },
      { v: 'serif', t: '思源宋体', d: '报告感强，长文阅读舒适' },
      { v: 'mono-num', t: '等宽数字', d: '数据表格对齐，适合定量结果页' },
    ],
  },
  chart: {
    label: '图表库',
    options: [
      { v: 'plotly', t: 'Plotly', d: 'Python 生成 Figure，NiceGUI 原生渲染，交互齐全' },
      { v: 'echarts', t: 'ECharts', d: '大数据量更流畅，但需前端胶水代码' },
      { v: 'matplotlib', t: 'matplotlib 静态图', d: '出版级出图，但无交互' },
    ],
  },
  spectrum: {
    label: '谱图配色',
    options: [
      { v: 'single', t: '单色主色线', d: '干净，突出峰位置' },
      { v: 'species', t: '按物种着色', d: '重叠峰归组一眼可见' },
      { v: 'cb', t: '色盲友好序列', d: '多物种时保证可区分' },
    ],
  },
};
