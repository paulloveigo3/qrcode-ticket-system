# 前場票務（測試版）

全新、獨立的靜態網頁。沒有連到任何既有雲端；網頁安全政策（CSP）也禁止對外連線。

- `index.html`：前台過票，只有手機版，打開就能掃。查詢與管理都在 alphaUMa。畫面是原本「前台過票系統」的（`css/front.css` 一字未改），程式 `js/front.js` 由原本的 app.js 改接新的雲端。
- `register.html`：民眾用手機掃 QR 後填寫的洄游卡登記頁。

## 洄游卡登記流程
1. 館方張貼登記頁網址的 QR。
2. 民眾先掃新卡上的 QR，再掃身分證正反面，補電話後送出。
3. 海報網址帶有雲端位置（`#c=…`，由網頁中控台的「登記頁 QR」產生）時，登記完直接進雲端並算一次入館，前台約 20 秒內自動跑出卡號；連不上才改出示 QR 給前台掃。
4. 掃卡片 QR 那步下面的「查詢」只比對、不登記。

個資只在民眾手機畫面的 QR 圖裡，不進網址、不經過網路。憑證沒有加密，任何人掃到都讀得到，所以畫面提醒只給櫃台看。

## 多支手機與雲端
- 掃完先存手機，約 1.5 秒後上傳；另外每 5 分鐘（雲端「參數設置」可改）再同步一次。
- 雲端一次只處理一支手機，其他的會收到「排隊中」，隔幾秒自己再傳。雲端確認收到的才移出佇列；同一筆重傳不會變兩筆；換日不會丟掉沒傳完的。
- 不同手機掃到同一張票：第二支會響重複聲並記在畫面上，雲端只算一次。
- 雲端程式不放在網頁資料夾：`tools/front-ticketing/後端.gs`，由 alphaUMa 網頁中控台的「部署雲端」裝到自己的 Google 帳號。網址與通行碼用「連線碼」掃進手機，不寫進網頁。
- 掃票後五秒內、或連號還沒掃完，不把別台與登記的資料排進畫面；自己掃的照樣先上傳。
- 沒接雲端時照樣能掃，資料留在那支手機。

## 資料層介面
畫面只使用 `createStore()` 傳回的物件（`js/store.js`）。接共用後端時，實作同名方法並把 `shared` 設為 `true`：

`settings / saveSettings / nextSerial`、`addEntry / entries / setVoid`、`addSale / sale / sales / voidSale`、`saveMember / memberByCard / memberById / memberByRid / members`、`exportAll / importAll`、`submitRegistration`

後端必須保證：同一張票（`entries.id`）只成立一次；同一卡號只屬於一人；`submitRegistration` 對外開放但只能寫入、不能讀取；其餘方法都要員工登入。`submitRegistration` 接上後傳回 `{mode:'saved', ref}`，手機改顯示取件編號。另外要在兩個網頁的 CSP `connect-src` 加上後端網址。

## 公開前要填
`js/config.js`：蒐集機關、聯絡方式、保存期限。個資告知文字需館方確認。

## 掃證件
`js/idcard.js` 用 `vendor/ocr2`（PP-OCRv6 小模型，約 17 MB，第一次打開時在背景下載，之後留在手機）。圖片不離開手機。很有把握就直接收，沒把握要兩張畫面讀到一樣才收。職業、學歷的選項在 `js/rules.js` 的 `JOBS`、`EDUS`。

## 第三方
`vendor/ocr2`：授權見資料夾內 `LICENSE.txt`。
`vendor/qrcode.js`（MIT，Kazuhiko Arase）。

## 主管模式
主管碼由網頁中控台產生（`js/front-boss.js`）。前台手機掃了就能改票種、叫聲、同步分鐘、洄游卡天數，並對被擋下的票「強制放行」；雲端會記下改前內容與放行原因。只放在記憶體，閒置十分鐘、重整或按離開就結束。
