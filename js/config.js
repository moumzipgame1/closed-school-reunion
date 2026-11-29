/* 설정 — 여기만 고치면 된다.
   다른 moumzip 게임과 같은 Firebase(Firestore) 프로젝트를 쓴다.
   counterDoc: 숫자를 쌓는 문서 이름 (stats/closed-school-reunion, 필드 n).
   projectId나 apiKey를 비우면 '동창회가 열린 횟수' 집계가 꺼진다. */
window.CSR_CONFIG = {
  projectId: 'seryn-onboarding',
  apiKey: 'AIzaSyA8-MGweBNch69FOFpxgpK2CxsLuvaIfl4',
  counterDoc: 'closed-school-reunion'
};
