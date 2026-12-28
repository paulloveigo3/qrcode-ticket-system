# 前場票務（測試版）

全新、獨立的靜態網頁。沒有連到任何既有雲端；網頁安全政策（CSP）也禁止對外連線。

- `index.html`：櫃台用。過票、購票、洄游卡、紀錄、設定。
- `register.html`：民眾用手機掃 QR 後填寫的洄游卡登記頁。

## 洄游卡登記流程（目前，不需後端）
1. 櫃台在「洄游卡 › 登記 QR」顯示或列印 QR，內容只有登記頁網址。
2. 民眾用自己的手機填寫，完成後手機顯示「登記憑證」QR。
3. 櫃台掃描憑證、給卡號，資料收進櫃台這台裝置。

個資只在民眾手機畫面的 QR 圖裡，不進網址、不經過網路。憑證沒有加密，任何人掃到都讀得到，所以畫面提醒只給櫃台看。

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
`vendor/qrcode.js`（MIT，Kazuhiko Arase）、`vendor/jsqr.js`（Apache-2.0，Cosmo Wolfe）。
