# dsh-wallpaper-feed（显示名 dafish-feed / 市场名 laofeipi/dsh-dafish-feed）

大肥鱼 Wallpaper Engine 壁纸的本地联动 feed。**只读、零依赖、匿名路由**。

## 路由

- `GET /x-wallpaper/feed` → `{v,ts,source,state,task,sessions,classes,schedule,countdowns}`
  - `state`: `work`（有会话回合开着）/ `slack`
  - `task`: `{title,running,since}`，标题取会话标题，兜底 JOURNAL 最后标题
  - `sessions`: 最近 3 个会话缓存的 `{title,running,lastPromptAt}`
  - `classes`: 今天课表 `[{period,cls}]`（`小鲸的房间/工作/课表/timetable.json`）
  - `schedule`: 今日活日程 `[{label,start?,end?,state?}]`（`小鲸的房间/工作/日程/schedule.json`，
    对话里让小鲸代写维护；`date` 缺省每天重复、`date=YYYY-MM-DD` 只当天；按 start 排序、坏行跳过）
  - `countdowns`: 重要日期 `[{label,date}]`（`小鲸的房间/工作/日程/countdowns.json`，v0.6.0 起；
    坏行跳过、文件缺失时字段缺省，壁纸回退属性/内置表）
- `GET /x-wallpaper/feed.js` → JSONP：`window.__dshWallpaperFeed&&window.__dshWallpaperFeed(<同 feed 的 JSON>);`
  - 存在理由：DSH 宿主守卫对带异源 `Origin` 的请求一律 403（含 `Origin: null`，
    即 WE 的 file:// 页面）；经典 `<script>` GET 不带 Origin，是跨源页面唯一读得到的通道。
  - 载荷里的 `<` 转义为 `\u003c`，防标题内容闭合 script 标签。
- `GET /x-wallpaper/health` → `{ok:true,name,version}`
- CORS `*`，`Cache-Control: no-store`，支持 HEAD / OPTIONS。

## WE 专用只读口（默认 127.0.0.1:5715）

WE 的 CEF 从 `file://` 页发子资源会带 `Origin: null`，被宿主 5714 的同源守卫 403；
iframe 导航也被 CEF 本地拦（实测请求根本不到服务器）。所以插件另起一个 loopback HTTP 口：

- `GET /feed.js`（JSONP，同 5714 载荷）、`GET /feed`、`GET /health`（带 `lastPortReq` 调试字段）
- **不做 Origin 检查**，改用 Referer 闸门：空 / `file://` / loopback（127.0.0.1、localhost、::1）放行，其余 403。
- 只读、无写方法（POST 等 405）。
- 残留风险（已知、接受）：`referrerpolicy=no-referrer` 的外部网页仍可用 JSONP 读到 feed
  （内容仅任务标题、会话标题、课表、日程 label）。不接受任何写操作，不读凭证类文件。
- 壁纸端 `js/feed.js`：主口 5714 连失败两次自动切 5715；浏览器预览主口能通就不切。
- 端口可用 `DSH_WALLPAPER_PORT` 改；`DSH_WALLPAPER_NO_PORT=1` 关掉真监听（单测用）。

## 测试

`node --test`（零依赖 node:test，13 条：JSONP 包裹/匿名 JSON/OPTIONS·405·404/HEAD/日程过滤排序/日程缺失降级/
5715 口 file:// referer 放行/外部 referer 403 与 loopback 放行/写方法 405 与 404/重要日期坏行跳过与缺省）。

## 数据来源（A 层，全部只读文件）

1. `~/.dsh/storages/session_projcache/sessions/*.json`：按 mtime 取最新 4 个，
   `rows.turnBoundary.val.openTurnStartSeq != null` 判「正在干活」；按 mtime 缓存解析。
2. 课表 json 的 `week[今日]`。
3. 日程 json：按今日 date 过滤后的活日程（空文件/缺文件 = `[]`，壁纸显示「今日无安排」+课表）。
4. `JOURNAL.md` 最后一个二至四级标题（兜底任务名）。

读不到一律降级 null / 空数组；壁纸端 3s 轮询失败退避 30s 并显示静态态。

## 环境_override

- `DSH_WALLPAPER_WS`：工作区根（默认插件目录的上一级）
- `DSH_WALLPAPER_SESSIONS`：会话缓存目录
- `DSH_WALLPAPER_PORT`：WE 只读口端口（默认 5715）
- `DSH_WALLPAPER_NO_PORT`：设 1 不启动只读口（单测假 ctx 用）

## 安装 / 回滚

安装：profile `package.json` 加 `"dsh-wallpaper-feed": "file:<工作区>/dsh-wallpaper-feed"`
并列入 `dsh.profile.bundles`（或由 plugin_manager install_bundle 完成）。
回滚：从 bundles 与 dependencies 移除该条目后重启宿主；路由随之消失，壁纸自动退静态。

市场安装（上架后）：DSH 插件市场搜 `dsh-dafish-feed` 一键安装，或
`dsh plugin add github:laofeipi/dsh-dafish-feed`／Release 页的 tgz。
学校等他机注意：工作区结构不同时设 `DSH_WALLPAPER_WS` 指向实际工作区，否则课表/日程/重要日期为空（壁纸退静态显示，不报错）；
公用机在意 feed 隐私面可设 `DSH_WALLPAPER_NO_PORT=1` 关只读口（WE file:// 页将读不到 feed，浏览器预览主口仍可用）。

English: see [README.en.md](README.en.md).
