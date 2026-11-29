/* 동창회가 열린 횟수 — '시작하기'를 누를 때마다 1씩 센다 (Firebase Realtime Database REST, SDK 없음). */
(function () {
  var cfg = window.CSR_CONFIG || {};
  var base = (cfg.firebaseDbUrl || '').replace(/\/+$/, '');
  var url = base ? base + '/' + cfg.counterPath + '.json' : '';
  window.ReunionCounter = {
    enabled: !!url,
    get: function () {
      if (!url) return Promise.resolve(null);
      return fetch(url).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    },
    add: function () {
      if (!url) return Promise.resolve(null);
      return fetch(url, { method: 'PUT', body: JSON.stringify({ '.sv': { increment: 1 } }) })
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    }
  };
})();
