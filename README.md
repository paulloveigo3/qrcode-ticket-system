# 前場票務（測試版）

全新、獨立的靜態網頁。沒有連到任何既有雲端；網頁安全政策（CSP）也禁止對外連線。

- `index.html`：櫃台用。過票、購票、洄游卡、紀錄、設定。
- `register.html`：民眾用手機掃 QR 後填寫的洄游卡登記頁。

## 洄游卡登記流程（目前，不需後端）
1. 櫃台在「洄游卡 › 登記 QR」顯示或列印 QR，內容只有登記頁網址。
2. 民眾用自己的手機掃身分證（或自己填）：對準就自動讀，正面拿姓名、生日、末四碼，翻面只拿住址，父母與配偶不取。辨識檔在頁面打開時就先下載。文字辨識在手機上跑，照片不儲存、不上傳；證件號碼只留末四碼。核對並填電話，完成後手機顯示「登記憑證」QR。
3. 櫃台掃描憑證、給卡號，資料收進櫃台這台裝置。

個資只在民眾手機畫面的 QR 圖裡，不進網址、不經過網路。憑證沒有加密，任何人掃到都讀得到，所以畫面提醒只給櫃台看。

## 舊卡換新卡
掃舊卡，按結果上的「換新卡」，再掃新卡（或按「用下一張」照連號給）。資料沿用到新卡；舊卡號留在 `oldCards`，每張卡的起訖日留在 `history`。之後掃到舊卡會顯示現在用哪一張。

## 要用網址開
登記頁的相機與辨識要用 https（或本機 http）開，不能直接點檔案。

## 資料層介面
畫面只使用 `createStore()` 傳回的物件（`js/store.js`）。接共用後端時，實作同名方法並把 `shared` 設為 `true`：

`settings / saveSettings / nextSerial`、`addEntry / entries / setVoid`、`addSale / sale / sales / voidSale`、`saveMember / memberByCard / memberByPerson / memberByOldCard / nextCard / memberByRid / members`、`exportAll / importAll`、`submitRegistration`

後端必須保證：同一張票（`entries.id`）只成立一次；同一卡號只屬於一人；`submitRegistration` 對外開放但只能寫入、不能讀取；其餘方法都要員工登入。`submitRegistration` 接上後傳回 `{mode:'saved', ref}`，手機改顯示取件編號。另外要在兩個網頁的 CSP `connect-src` 加上後端網址。

## 公開前要填
`js/config.js`：蒐集機關、聯絡方式、保存期限。個資告知文字需館方確認。

## 第三方
`vendor/qrcode.js`（MIT，Kazuhiko Arase）、`vendor/jsqr.js`（Apache-2.0，Cosmo Wolfe）。、`vendor/ocr/`（tesseract.js 與語言檔，Apache-2.0）。
