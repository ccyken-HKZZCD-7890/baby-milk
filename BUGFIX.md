# BB成長記錄表（v0.6）— 錯誤排查與修正紀錄

> **檔案用途**：記錄 `v0.6` 實測階段出現過嘅錯誤、根本原因同已驗證嘅處理步驟，方便日後自己翻查或交畀 AI 理解之前踩過嘅坑，避免重複排查。本檔案只作紀錄，**不改動任何 App 程式碼，亦不升版至 `v0.7`**。

---

## 1. 換片相片無法上載至 Google Drive／另一部手機按 `📷` 報錯

### 錯誤現象
- 喺電話 A 影完換片相後，電話 A 本機可以暫時睇到，但 Google Drive 搵唔到 `BB成長記錄_換片相片` 資料夾，相片亦未同步上雲端。
- 喺電話 B 按 `📷` 檢視相片時，彈出紅字錯誤：
  - 初期：`You do not have permission to call DriveApp.getFoldersByName. Required permissions: (https://www.googleapis.com/auth/drive.readonly || https://www.googleapis.com/auth/drive)`
  - 後期：`You do not have permission to call DriveApp.createFolder. Required permissions: https://www.googleapis.com/auth/drive`

### 根本原因
1. Google Apps Script 只會為「實際有被執行到嘅服務」申請權限；早期只執行過 `doGet` 或只測過 `getFoldersByName`，未完整取得建立及管理 Google Drive 檔案／資料夾所需嘅 `https://www.googleapis.com/auth/drive` 權限。
2. 更新 `程式碼.gs` 後，必須喺「管理部署作業」揀「新版本」並真正按「部署」令新版本生效，舊版本部署唔會自動套用最新權限同函式。
3. 早期喺尚未完成 Drive 授權前影落嘅記錄，如未成功寫入 `photoId` 或尚未完成補傳，之後再同步時未必會自動補上舊相。

### 處理與驗證步驟
1. **觸發完整 `DriveApp` 權限（包括建立資料夾）**：
   - 喺 Google Apps Script 編輯器加入臨時測試函式：
     ```javascript
     function testDrivePerm() {
       var f = DriveApp.getFoldersByName('BB成長記錄_換片相片');
       if (!f.hasNext()) DriveApp.createFolder('BB成長記錄_換片相片');
     }
     ```
   - 儲存後揀選 `testDrivePerm` 並按「執行」，按指示完成 Google 權限審查與「允許」（存取 Google 雲端硬碟）。
   - 確認執行記錄顯示「執行完畢」無紅字，且 Google Drive 根目錄已建立 `BB成長記錄_換片相片` 資料夾。
2. **清理臨時測試並部署新版本**：
   - 刪走臨時 `testDrivePerm` 函式並按儲存。
   - 按右上角「部署」→「管理部署作業」→ 鉛筆編輯 → 「版本」揀「新版本」→ 按「部署」及「完成」，確認版本號更新並已成功更新部署作業。
3. **跨機驗證與早期未同步舊相處理**：
   - 喺影相嗰部手機按「多人同步」→「🔄 立即同步」，再喺另一部手機按「🔄 立即同步」並點 `📷` 確認可正常顯示相片。
   - 若屬授權前影落而未帶 `photoId` 嘅舊記錄，可直接喺換片頁重新揀相／補錄一筆新換片記錄作驗證，確認新相順利存入 `BB成長記錄_換片相片` 資料夾。

---

## 2. `tests.html` 第 15 項測試顯示紅字錯誤

### 錯誤現象
- 開啟 `tests.html` 後，即使按 `Ctrl + F5` 或開無痕視窗，第 15 項測試仍然顯示紅字（例如 `Expected "v0.5", got "v0.6"` 或 `Expected "v0.5", got undefined`）。

### 根本原因
1. `core.js` 已經更新為 `v0.6`，但 `tests.js` 第 15 條測試仍然寫死檢查 `v0.5`，導致版本號斷言唔一致。
2. 瀏覽器或 Service Worker（`sw.js`）快取未刷新，令 `core.js` 或 `tests.js` 暫時讀到舊版本。

### 處理與驗證步驟
1. 確認 GitHub 上嘅 `tests.js` 第 15 條測試已更新為檢查 `v0.6`（`assertEqual(Core.APP_VERSION, 'v0.6', ...)`），並已包含 `v0.6` 相關測試項目。
2. 確認 GitHub「Actions」工作流程已顯示綠色剔號（部署完成）。
3. 喺瀏覽器重新整理 `tests.html`（或開無痕視窗開啟），確認測試結果全部通過且無紅字。

---

## 3. 日後再遇到同類問題嘅快速排查清單
- **改完 `Code.gs` 涉及 Drive 權限**：一定要執行過實際呼叫 `DriveApp`（含 `createFolder`）嘅函式完成授權，再去「管理部署作業」揀「新版本」並**真正按「部署」**。
- **改完前端檔或測試檔後畫面／測試未變**：先睇 GitHub「Actions」係咪已經綠剔，再重新整理或開無痕視窗核對，並留意保留 `FAMILY_SECRET` 密碼唔好外洩。