// 雲端同步設定。三個值都是公開的識別碼，不是密碼，可以放在公開的專案裡；能不能讀寫由 firebase/firestore.rules 決定。
// 留空就是不使用登入，所有資料只存在瀏覽器。取得方式見 README「Google 登入與同步」或網頁的「帳號與同步」
export const CLOUD = {
  apiKey: '',
  projectId: '',
  clientId: '',
};
