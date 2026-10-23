# 온코런 2026 (oncorun-pace-pwa)

제2회 온코런(2026-11-07, 연세대 신촌캠퍼스) 참가자용 PWA. 정적 HTML/CSS/JS로 만들었고 빌드 단계가 없습니다. **PWA 전용입니다 (2026-10-23 사용자 결정): 아이폰(Safari)과 안드로이드(크롬) 모두 이 웹앱을 홈 화면에 추가해 씁니다. 플레이스토어 출시는 취소했습니다.** 안드로이드 브라우저로 열면 크롬 ‘홈 화면에 추가’ 안내(`#androidGuide`, 가능하면 설치 버튼)가 나오고, 화면이 꺼지면 아이폰과 같은 잠금 모드(시간은 계속, 짐작 위치를 흐리게 표시, 결승선에서 ‘🏁 완주’)로 동작합니다. 워치(애플워치·갤럭시 워치 등) 심박수는 자동으로 연결하지 않습니다(사용자 결정): 직접 입력 또는 말하기 테스트. 예전 Web Bluetooth 심박 연결 코드는 지웠고 `_headers`에서 `bluetooth=()`로 막았습니다.

- `index.html`, `style.css`, `app.js` (UI·GPS·심박·기록), `intensity.js` (Compendium 2011 MET 보간, 강도 구간, 환산 분)
- `manifest.json` (id, start_url, scope, standalone, 테마·배경 색, 192/512 + maskable 아이콘, screenshots), `sw.js` (버전별 캐시, 같은 출처 파일만 저장)
- `privacy.html` 개인정보 처리방침(한국어), `_headers` Cloudflare Pages 보안 헤더
- `.well-known/assetlinks.json`: **더 이상 쓰지 않음(플레이스토어 출시 취소).** 예전 TWA 템플릿: `package_name`(`com.oncorun.pace`은 임시값)과 `sha256_cert_fingerprints`를 Play App Signing 키의 SHA-256 값으로 바꿔야 합니다(Play Console → 앱 무결성). 최종 도메인 루트(`https://<domain>/.well-known/assetlinks.json`)에서 제공돼야 하고, 하위 경로에 두면 인식되지 않습니다.
- `icons/` (`tools/make_icons.py`, Pillow로 생성), `screenshots/`, `tests/e2e.cjs`

## 화면 구성 (v20 — 운동 설정 탭 + 홈 아바타 미리보기)
- 위: 고정 앱 바(#00215D, 로고·대회명·`?` 도움말). 측정 중이면 바로 아래 ‘● 측정 중’ 배너(모든 탭에서 보임, 탭을 바꿔도 측정은 계속).
- 아래: 탭 바 **홈 / 운동 설정 / 기록 / 설정** (측정·결과 화면에선 숨김). 기록 = 이번 주 중강도 합계 + 기록 목록, 설정 = 홈 화면에 추가·말하기 테스트·화면 꺼짐·FAQ·개인정보·출처.
- 홈: 코스 타일(걷기 3.2km / 뛰기 5km) → 코스 지도 카드(‘미리보기’: 배번 아바타가 코스를 한 바퀴 약 13초에 돌고 FINISH에서 잠깐 멈춤, 배번이 없으면 회색 ‘배번’) → 요약 한 줄(‘🎯 목표 30~43분 · 📱 휴대폰만 · 배번 1234 ›’, 누르면 운동 설정) → ▶ 시작(390x844에서 스크롤 없이 보임, 탭 바 위에 고정).
  - 미리보기는 화면 밖·앱이 숨겨지면 멈추고, ‘움직임 줄이기’면 START에 가만히 있음. 측정 중에는 실제(또는 추정) 내 위치를 보여 주고 칩이 ‘● 내 위치’로 바뀜.
- 운동 설정: 워치 선택(세그먼트 + 워치 안내 + 심박수 범위), 내 정보(나이·몸무게·배번, 선택), GPS로 속도 보기, 말하기 테스트, 중강도 목표. 모두 이 휴대폰에만 저장.
- 아바타(v21): 밝은 색, 참가자가 직접 골라요 — 운동 설정 › 내 정보 ‘🎨 아바타 색’ (노랑 #FFD60A 기본 · 라임 #B5F23D · 코랄 #FF7A45; 숫자·테두리 #00215D, 흰 빛 테두리). 이 휴대폰에만 저장(`oncorun.prefs.v1.avatar`), 홈 미리보기·측정 지도에 바로 적용. 기본값은 `map.js`의 `AVATAR_THEME`. 지나온 길은 원래 코스 위에 점선(어두운 테두리 + 밝은 점선), 배번 밑에 현재 거리(예: 1.2km; 화면 잠금 뒤 추정이면 흐린 ‘약 1.2km’ + 점선 테두리). 홈 미리보기에선 코스를 따라 0.0→3.2km / 0.0→5.0km.
- 측정: 대시보드(큰 시간, 속도, 강도 알약, 거리·페이스·MET, 큰 말하기 테스트 버튼, 지도 카드).
- 긴 설명은 화면에 두지 않고 `?`/‘자세히’ 바텀 시트(`#helpSheet`)로 옮겼습니다. 글자 크기 28/20/16/14, 시스템 글꼴, 8px 격자, 누르는 곳 44px 이상, safe-area 대응, 움직임 줄이기 설정 존중.

## 로컬 실행·테스트
    python3 -m http.server 8473 --bind 127.0.0.1
    node tests/e2e.cjs http://127.0.0.1:8473/     # playwright-core + /usr/bin/google-chrome, 412x915 화면

## TWA / 플레이스토어 (취소됨 — PWA 전용으로 결정, 참고용으로만 남김)
배포 → `npx @bubblewrap/cli init --manifest https://<domain>/manifest.json` → 생성된 키의 SHA-256을 assetlinks에 입력 → 다시 배포.
Play 등록용 개인정보 처리방침 URL: `https://oncorun.pages.dev/privacy`

## 배포 (Cloudflare Pages, 프로젝트 `oncorun`)
- 주소: https://oncorun.pages.dev (Pages는 `/x.html`을 `/x`로 308 이동시킴. sw.js는 이동된 응답을 깨끗한 사본으로 저장)
- 배포 폴더에는 실행 파일만 넣음: `_headers index.html privacy.html app.js map.js courses.js intensity.js config.js style.css manifest.json sw.js icons/ img/`
- 다시 배포: `wrangler pages deploy <배포폴더> --project-name oncorun --branch main` (Node 22 이상)
- 내리기: Cloudflare 대시보드 → Workers & Pages → oncorun → Settings → Delete project (또는 `wrangler pages project delete oncorun`)

## 화면 잠금 · 절전 화면 · 배번
- **아이폰·안드로이드 브라우저(웹) = ‘잠금 모드’가 기본**: 시작하면 “휴대폰을 잠그고 주머니에 넣어도 돼요” 안내. Wake Lock은 기본으로 요청하지 않음(배터리). 시간은 벽시계 기준이라 잠겨도 정확하고, 결과는 **공식 거리 ÷ 걸린 시간**으로 계산. 잠금 해제 후 “화면이 잠겨 있던 약 N분 동안은 … 전체 시간으로 강도를 계산해요” 안내. GPS가 20초 넘게 끊기면 직선 거리를 더하지 않고 기준점을 다시 잡음(결과 ‘GPS로 잰 거리(잠금 중 제외)’).
- **안드로이드 앱**: 위치 포그라운드 서비스로 화면이 잠겨도 GPS가 계속됨(“화면이 잠겨도 측정이 계속돼요”). 화면 켜짐 유지(keep-awake)도 함께 사용.
- **🌙 절전 화면(선택, 모든 기기)**: 검은 전체 화면에 큰 글씨(속도·강도·말하기 한 줄·시간·km), 약 3초마다만 갱신, 누르면 돌아감. 이때만 Wake Lock 요청, 지원하지 않으면 “자동 잠금으로 화면이 꺼질 수 있어요” 안내.
- **등록번호(배번)**: 선택 입력, 숫자·영문·하이픈 12자까지. `oncorun.prefs.v1`과 기록에만 저장(전송 없음), 결과 화면·기록에 표시, ‘기록 모두 지우기’로 삭제.

## 코스 지도 (공식 코스 지도)
- 화면의 지도는 **공식 코스 그림 그대로**입니다: `img/course-walk.jpg`, `img/course-run.jpg` (원본 `ref/course-*.jpg`를 가로 900px·JPEG 80으로 줄임, 각 약 165KB, `sw.js`에서 캐시). 지도 서버·외부 요청 없음 (CSP `img-src 'self' data:` 그대로).
- `courses.js` 필드: `img.px` = 공식 그림 위 코스 선(픽셀, 공식 진행 방향), `path` = 같은 코스를 실제 보행로에 맞춘 GPS용 위경도 선, `anchors` = GPS 경로 m ↔ 그림 선 px 대응(이름 있는 지점마다), `steps` = 공식 순서 문구, 달리기는 `turn`/`img.turnPx`(반환점).
- 아바타는 GPS 위치를 `path`에 붙인(snap) 진행 거리로 그림 선 위를 움직이고, 지나온 부분은 노란색으로 칠합니다. 반환점 이후 같은 길을 돌아올 때는 앞으로 가는 쪽을 우선합니다.
- 다시 만들기 (네트워크 불필요):
  1. `python3 tools/trace_official.py` — 그림에서 남색(걷기)/빨간색(달리기) 선을 색으로 분리하고 안내점(GUIDE) 사이 최소 비용 경로로 추적 → `tools/official_trace.json`, 확인 그림 `/workspace/qa-oncorun/map/overlay-*.png`
  2. `python3 tools/build_official_geo.py` — 랜드마크 10곳으로 그림↔위경도 아핀 변환(`tools/georef.py`, 오차 RMS 약 20m) 후 `ref/osm.json` 보행로에 맞춰 `courses.js` 작성
  3. `sw.js`의 CACHE 버전 올리기
- **주의(공식 그림은 축척이 정확하지 않음)**: 그림을 따라 맞춘 길이는 걷기 약 3.6km, 뛰기 약 4.0km입니다(공식 3.2 / 5km). 화면의 km는 진행 비율 × 공식 거리로 보여 줍니다. 그림의 반환점(약 37.5732, 126.9410, 안산자락길 ‘용천약수터·자연학습장’ 이정표 근처)보다 실제 반환점이 더 위라면 공식 GPX로 바꾸세요.
- **공식 GPX로 바꾸기**: `python3 tools/gpx_to_course.py walk 공식-걷기.gpx` / `python3 tools/gpx_to_course.py run 공식-뛰기.gpx [--turn-lat .. --turn-lon ..]` → `path`만 바뀌고 공식 그림·문구는 유지, `anchors`는 새 경로에 다시 맞춥니다. 그다음 `sw.js` CACHE 버전을 올리세요.
- 지도 데이터(GPS 경로): © OpenStreetMap contributors (ODbL).
- 지나온 코스 표시는 측정하는 동안 화면(메모리)에만 있고 저장하지 않습니다. 기록에는 좌표가 들어가지 않습니다. 심박수도 평균만 남깁니다.
- 배포할 때 `ref/`, `tools/`, `tests/`, `screenshots/` 폴더는 올리지 마세요(`img/`는 꼭 올려야 합니다).

## iPhone (Safari)
- Safari에서 열면 ‘홈 화면에 추가’ 3단계 안내 카드가 나옵니다. 홈 화면에서 실행 중이면 나오지 않습니다.
- 카카오톡 등 앱 안 브라우저에서 열면 ‘Safari에서 열어 주세요’ 안내와 주소 복사 버튼이 나옵니다. 카카오톡에서는 `kakaotalk://web/openExternal`로 여는 ‘Safari로 열기’ 버튼도 나옵니다.
- 측정 중에는 ‘화면을 켜 둔 채 들고 다니세요’ 안내가 나오고, 화면 꺼짐 방지(Wake Lock)를 시도합니다.
- 상태 표시줄은 `black-translucent`이고, 노치·홈 바 영역(safe-area)만큼 여백을 둡니다.
