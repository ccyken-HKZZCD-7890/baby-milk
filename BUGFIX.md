# BB成長記錄表 — 問題排查與修復紀錄 (BUGFIX)

> **用途**：記錄專案實測期間曾經出現嘅問題、真正成因同已驗證嘅解決方案，方便日後自己同協助維護嘅 AI 快速翻查，避免重覆踩坑。

---

## 1. 編輯換片記錄後相片連結消失＋補錄換片未支援影相與小便顏色（v0.6 → v0.7 已修復）
- **現象**：
  1. 喺主頁即時記錄換片並附上相片（已成功上傳 Google Drive）後，只要去「過往清單」或「24H 時間線」按「改」修改時間或備註，儲存後筆記錄嘅 `📷` 按鈕就會消失（Drive 入面張相仲喺度，但記錄表搵唔返）。
  2. 按「補錄換片」時介面仍係舊版下拉選單，冇小便顏色／深黃 🚨 警報，亦冇得影相／揀相。
- **真正成因**：`v0.6` 升級時只改咗分頁一 `page-record.js`，漏咗同步升級 `page-history.js` 嘅編輯／補錄表單，導致送出 `draft` 時冇帶返 `existing.photoId` 同 `urineColor`，儲存時被 `Core.normalizeRecord()` 洗走或重置。
- **修復方法（v0.7）**：
  - 全面升級 `page-history.js` 換片編輯／補錄區塊，與主頁即時記錄 100% 一致（大掣尿片狀況、小便顏色＋深黃 🚨、大便顏色＋異常 🚨、相片預覽／新增／更換／移除），並預設 100% 保留原本 `photoId`。
  - 於 `app.js` 抽出共用 `loadPhotoDataUrl(photoId)` 同時支援清單睇相與編輯視窗縮圖預覽；**無須改動 `Code.gs`**。

---

## 2. Google Drive 影相上傳及跨機睇相報錯：`DriveApp.getFoldersByName` / `DriveApp.createFolder` 權限不足（v0.6 實測）
- **現象**：電話 A 影完相本機睇到（讀本機 `IndexedDB`），但 Google Drive 見唔到 `BB成長記錄_換片相片` 資料夾；電話 B 按 `📷` 彈紅字 `You do not have permission to call DriveApp.getFoldersByName` 或 `DriveApp.createFolder. Required permissions: https://www.googleapis.com/auth/drive`。
- **真正成因**：
  1. 早期部署 `Code.gs` 只授權過 Google 試算表權限；後來貼入新版 `Code.gs` 並只執行 `doGet` 時，因 `doGet` 冇呼叫 `DriveApp`，Google 唔會主動彈出完整 Drive 權限審查視窗。
  2. 只執行 `DriveApp.getFoldersByName` 亦只會觸發唯讀權限，未涵蓋建立資料夾同寫入檔案嘅 `DriveApp.createFolder` 完整權限。
  3. 喺「管理部署作業」揀完「新版本」後，必須拉落最底按藍色 **「部署」** 掣先會真正發佈生效。
- **解決方法（已驗證成功）**：
  1. 喺 Apps Script 臨時加入並執行一次包含 `DriveApp.createFolder('BB成長記錄_換片相片')` 嘅測試函式，完成「進階 → 前往……（不安全）→ 允許」完整 Drive 權限授權。
  2. 刪走臨時測試函式、儲存，喺「管理部署作業」→ 編輯 → 揀「新版本」→ 按最底藍色 **「部署」** 完成發佈。
  3. 喺電話 A 按「🔄 立即同步」補傳，再到電話 B 按「🔄 立即同步」即正常跨機睇相。

---

## 3. `tests.html` 第 15 項測試紅字：`APP_VERSION must be v0.5 — Expected "v0.5", got "v0.6"`（v0.6 實測 → v0.7 已修復）
- **現象**：升級至 `v0.6` 後開 `tests.html`（就算開無痕視窗），第 15 項測試依然顯示紅字。
- **真正成因**：打包 `v0.6` 時忘記同步更新 `tests.js` 第 15 條嘅預期字串（仍寫死 `'v0.5'`），但 `core.js` 已升為 `'v0.6'`。
- **修復與預防措施**：
  - 於 `v0.7` 修正 `tests.js` 第 15 條為 `'v0.7'`，並於打包自動化驗證加入**強制比對 `core.js`、`index.html`、`sw.js`、`tests.html`、`tests.js` 五個檔案版本號完全一致**嘅檢查，杜絕同類遺漏。

---

## 4. Service Worker 舊快取導致新舊檔案混載（v0.5 → v0.6 已修復）
- **現象**：更新 GitHub Pages 後即刻開網頁，有機會出現 `tests.js` 係新版但 `core.js` 仲讀緊舊快取（顯示 `Expected "v0.5", got undefined`）。
- **修復方法**：由 `v0.6` 起將 `sw.js` 改為 **Network-First（有網優先下載最新檔案，斷網先回退離線快取）**，並於每次改版遞增 `CACHE_NAME`（目前 `baby-tracker-shell-v0.9`）。
