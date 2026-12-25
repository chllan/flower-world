# 花花小世界

這是原好友花庫的完整獨立副本（資料截點：2026-12-24 23:04 台灣時間，原專案 commit 814d7eb）。新版以花園風格重新設計，保留原有花庫、好友資料、圖卡、倉庫辨識與管理員功能。

## 建立新網站

1. 在 GitHub 建立新的 repository：**chllan/flower-world**。若要用 GitHub 免費版 Pages，選擇 Public（此舉會公開花庫資料與程式，與原公開專案相同）。不要修改或刪除原本的 repository。
2. 解壓縮本 ZIP，把其中**所有檔案及 flower-card-images 資料夾**上傳至新 repository 根目錄，保留資料夾結構。不是把 ZIP 本身上傳，也不要把整個外層 flower-world 資料夾放進去。
3. Commit changes，並確認主要分支是 main。
4. 進入 Settings → Pages → Build and deployment，選擇 Deploy from a branch，再選 main 與 /(root)，Save。
5. 發布完成後開啟 https://chllan.github.io/flower-world/ 。

## 管理員
本版本所有讀取及發布目的地均為新 repository（見 repo-config.js），不會更新原本的花庫。
如果 GitHub 權杖原本只授權舊專案，須在 GitHub 將新 repository 加入允許範圍，或為新專案建立有 Contents: Read and write 權限的權杖。請勿把權杖寫進程式或公開上傳。
如果你選擇其他專案名稱，部署前先更改 repo-config.js 的 FLOWER_REPO 字串。

## 資料
好友紀錄、seed、辨識修正及 28 個自訂花卡皆保留原始完整檔案。
未儲存至 GitHub、僅留在舊瀏覽器 localStorage 的紀錄不會隨專案搬移；如有需要，請先從原網站匯出好友備份，再登入新站匯入。
新舊站獨立更新，各自寫入各自的專案。
