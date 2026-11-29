# 《폐교 동창회》

텍스트 미스터리 게임. 7챕터, 엔딩 4개와 숨김 엔딩 1개. 빌드 도구 없이 HTML·CSS·JS만으로 돌아가므로 GitHub Pages에 그대로 올리면 된다.

## 파일

| 위치 | 내용 |
| --- | --- |
| `index.html` | 화면 뼈대 |
| `css/style.css` | 화면 디자인 |
| `js/story.js` | 대사·장면 데이터 (자동 생성, 직접 고치지 않음) |
| `js/core.js` | 진행 엔진: 단서·가방·저장·힌트·엔딩 판정 |
| `js/ui.js` | 화면 표시 |
| `js/config.js` | Firebase 주소 설정 |
| `js/counter.js` | 동창회가 열린 횟수 집계 |
| `assets/img/` | 그림 파일 34개를 넣는 곳 |
| `tools/validate.js` | 자동 검증 |
| `tools/build_story.py` | 대사 문서 → `js/story.js` 변환 |
| `tools/optimize_images.py` | 그림 PNG → 화면용 WebP 만들기 |

## 그림 넣기

`assets/img/`에 그림 목록의 파일명 그대로 넣으면 된다 (`s01_title.png` ~ `s28_end_hidden.png`, `i01_attendance.png` ~ `i06_key.png`).
파일이 없는 그림은 장면 이름과 파일명이 적힌 자리표시로 보인다. 칠판·출석부·수첩·라벨의 글자는 게임이 그림 위에 얹으므로 그림에는 글자가 없어도 된다.

게임은 화면용으로 가볍게 만든 `assets/img/web/*.webp`(장당 약 60KB)를 먼저 불러오고, 없으면 PNG를 쓴다. 그림을 바꾸거나 새로 넣은 뒤에는 아래를 실행해 WebP를 다시 만든다 (Pillow 필요).

```
python3 tools/optimize_images.py
```

챕터가 시작될 때 그 챕터와 다음 챕터 첫 장면의 그림을 미리 받아 두므로, 장면이 바뀔 때 바로 뜬다.

## 자동 검증

```
node tools/validate.js
```

다음을 검사한다.

- 데이터: 장면 연결, 단서 K1~K17 모두 얻을 수 있는지, 퍼즐 힌트 3단계, 그림 34개 사용 여부, `assets/img`의 파일명이 목록과 맞는지
- 플레이: 봇이 실제 엔진으로 16가지 경로를 끝까지 플레이해 엔딩 5개 도달, 잠금 조건, 저장 후 이어하기를 확인

## 동창회가 열린 횟수 (Firebase)

'시작하기'를 누를 때마다 1씩 세고, 시작 화면에 "지금까지 열린 동창회 N번"으로 보여 준다. 주소를 넣기 전에는 꺼져 있다.

1. Firebase 콘솔에서 프로젝트를 만들고 Realtime Database를 만든다.
2. 데이터베이스 규칙에 아래를 넣는다. 읽기는 누구나, 쓰기는 1 늘리는 것만 된다.
   ```json
   {
     "rules": {
       "closed-school-reunion": {
         "reunions": {
           ".read": true,
           ".write": "newData.isNumber() && newData.val() === (data.exists() ? data.val() : 0) + 1"
         }
       }
     }
   }
   ```
3. 데이터베이스 주소(`https://….firebasedatabase.app`)를 `js/config.js`의 `firebaseDbUrl`에 넣는다.

## 대사를 고친 뒤

대사 문서를 markdown으로 내보낸 파일을 저장소 밖에 두고 실행한다. 문서의 줄이 바뀌면 `tools/build_story.py`의 줄 번호도 맞춰야 한다. 실행하면 쓰이지 않은 대사 줄을 알려 준다.

```
python3 tools/build_story.py <대사.md> js/story.js
node tools/validate.js
```
