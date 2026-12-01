# Research Radar · UKRI + 欧盟 + ARIA

中文 / English 研究资助工作台。使用英国 UKRI Gateway to Research、欧盟 CORDIS 和英国 ARIA 的公开项目记录，支持检索与复制证据到 ChatGPT 分析。

## 打开网页

在此文件夹运行 `npm run dev -- --host 127.0.0.1 --port 3109`，然后用浏览器打开 <http://127.0.0.1:3109>。本地副本与原 EPSRC 版本共用同级 `epsrc-explorer/node_modules` 的现有依赖，运行时需要联网读取各来源的公开记录。

从 GitHub 克隆后请使用 Node.js 22.13 或更新版本，在项目目录执行 `npm run install:ci` 安装依赖，再运行上面的启动命令。实时检索、项目详情及证据包需要应用服务端运行。

## 使用流程

1. 选择英国 UKRI、欧盟 CORDIS 或英国 ARIA，输入英文关键词或使用主题按钮。
2. UKRI 可联合检索或单独筛选 AHRC、BBSRC、EPSRC、ESRC、MRC、NERC、STFC 和 Innovate UK。Research England 的入口链接到官方拨款及项目清单。
3. 按当前来源提供的类型、状态和计划筛选。UKRI 和欧盟支持开题年份，ARIA 支持按公开计划或机会领域筛选。
4. 查看真实摘要、公开成果和官方来源，将最多 8 个项目加入分析篮。
5. 进入“ChatGPT 分析”，填写可选问题并点击“复制到 ChatGPT 分析”。
6. 点击“打开 ChatGPT”，粘贴提示词与证据继续分析。剪贴板不可用时会下载提示词文件。

支持当前页 CSV 和完整证据包导出。UKRI 和欧盟还支持年度统计 JSON。UKRI 导出记录注明各项目的资助机构。语言选择与分析篮保存在当前浏览器。项目标题、机构、摘要和成果保留官方原文。

## 按人名和大学搜索

- 英国 UKRI：在“按人名查找”或“按大学 / 机构查找”中输入英文名称，点击“查找”，再选择官方记录。研究者和大学可以同时选择，与资助机构、关键词、年份、类型和状态共同筛选。
- 同名或重复的官方记录按各自编号保留，可翻页并打开官方记录核对。大学记录优先展示有注册编号或地区资料的候选。项目结果取决于当前资助机构筛选与 GTR 公开覆盖。
- 欧盟：输入大学或机构的官方名称，点击“搜索机构项目”，包含该机构协调和参与的公开项目。CORDIS 没有稳定的个人负责人目录，暂不提供欧盟人名筛选。
- ARIA：可在项目关键词框搜索公开目录中的团队成员和机构名称。
- 新增筛选保留当前项目范围；要查看更完整的历史，可点击“扩大到全部年份、类型和状态”。点击已选名称旁的 × 可取消筛选。

## 数据口径

- ARIA 索引来自官网的 funded projects 和 opportunity seeds 页面，读取后缓存约 30 分钟。检索数量覆盖本站读取的公开页面。项目金额仅在官网项目条目明确列出时收录，币种为 GBP。官网目录没有统一的开题日期，年度趋势仅适用于 UKRI 和欧盟。项目及申请机会都可从页面链接回 ARIA 官网。
- UKRI 年度计数使用 GTR API 的 year facet；欧盟逐年查询完整匹配总数，与分页无关。UKRI 统计覆盖选定资助机构在 GTR 中的公开项目。
- 分母保留同资助机构、同类型、同状态、同年份及欧盟框架条件，移除关键词、研究者及大学或协调机构筛选。
- 年份是项目开题年，当前年不完整；统计不能代表资助决策年份、实际支出或申请成功率。
- UKRI 按人员编号归组，保留牵头和共同参与角色。同名不同编号保持分开，缺失编号不合并。
- 欧盟按 CORDIS 协调机构编号归组，可查看跨年份协调项目；机构组合不代表同一位个人 PI。
- UKRI 和 ARIA 金额为 GBP，EU contribution 为 EUR。仅汇总当前页已公开的金额，转移项目可能重复。
- CORDIS SIGNED 是签约状态，不等于当前在研；顶部日期为本页最近记录更新，成果日期为记录更新日。
- 摘要表示计划开展的研究；关联论文标题和元数据不能证明科学结论。未读取论文全文，缺少记录不代表没有产出。
- 每次最多 8 项，每项复制前 18 条成果；服务器重新获取证据，不信任浏览器传入的摘要。
- 手选项目可能跨来源，不是代表性样本。证据包的年度统计只覆盖当前数据源和当前检索条件。
- 关键词检索不提供语义索引或自由输入自动翻译；使用英文同义词交叉检查覆盖。
- UKRI 和欧盟检索短时缓存约 10 分钟，无全库持久化或定时监控。最多浏览前 10,000 条，年度计数不依赖当前页。
- 研究机会是待验证假设，申请前还需核对当前战略、开放 call 和领域论文。

## 开发维护

以下命令仅供修改源码时使用：

    npm run dev -- --host 127.0.0.1 --port 3109
    node node_modules/typescript/bin/tsc --noEmit
    node --test tests/investigators.test.mjs tests/language.test.mjs tests/entities.test.mjs
    RADAR_TEST_BASE_URL=http://127.0.0.1:3109 node --test tests/catalogues-live.test.mjs

真实 API 集成测试需先启动开发服务。

已移除模型生成接口、API 配置入口和本机 AI 启动脚本。分析提示词和证据由 /api/brief 提供，模型分析在用户打开的 ChatGPT 对话中进行。

## 官方来源

- UKRI：https://gtr.ukri.org/
- UKRI API：https://gtr.ukri.org/swagger
- UKRI 理事会：https://www.ukri.org/councils/
- Research England 拨款及项目：https://www.ukri.org/what-we-do/what-we-have-funded/research-england/
- CORDIS 检索说明：https://cordis.europa.eu/about/search
- CORDIS 数据服务：https://cordis.europa.eu/about/services
- 欧盟 Funding & Tenders：https://ec.europa.eu/info/funding-tenders/opportunities/portal/
- ARIA 研究领域和项目：https://aria.org.uk/opportunity-spaces
- ARIA 资助机会：https://aria.org.uk/funding-opportunities

原始来源随项目及导出保留。
