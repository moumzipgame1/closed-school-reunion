/* 동창회가 열린 횟수 — 새 게임을 시작할 때마다 1씩 센다.
   다른 moumzip 게임과 같은 Firestore(REST, SDK 없음)를 쓴다: 문서 stats/<counterDoc>, 필드 n. */
(function () {
  var cfg = window.CSR_CONFIG || {};
  var on = !!(cfg.projectId && cfg.apiKey && cfg.counterDoc);
  var root = 'https://firestore.googleapis.com/v1/';
  var doc = 'projects/' + cfg.projectId + '/databases/(default)/documents/stats/' + cfg.counterDoc;
  window.ReunionCounter = {
    enabled: on,
    get: function () {
      if (!on) return Promise.resolve(null);
      return fetch(root + doc + '?key=' + cfg.apiKey)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { return j ? +((j.fields && j.fields.n && j.fields.n.integerValue) || 0) : null; })
        .catch(function () { return null; });
    },
    add: function () {
      if (!on) return Promise.resolve(null);
      return fetch(root + 'projects/' + cfg.projectId + '/databases/(default)/documents:commit?key=' + cfg.apiKey, {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ writes: [{ transform: { document: doc,
          fieldTransforms: [{ fieldPath: 'n', increment: { integerValue: '1' } }] } }] })
      }).then(function (r) { return r.ok; }).catch(function () { return null; });
    }
  };
})();
